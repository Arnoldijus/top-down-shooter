import * as THREE from 'three';
import {
  Bullet,
  EnemyHitCandidate,
  PhysicsFx,
  PhysicsPlayer
} from './physicsCombat';
import { PhysicsWorld } from './physicsWorld';

export type HordeEnemyKind = 'swarm' | 'shield' | 'ram' | 'boss';
export type BodyState = 'ALIVE' | 'CORPSE_SLIDE' | 'CORPSE_PILE';

export interface HordeEnemy {
  id: number;
  kind: HordeEnemyKind;
  bodyState: BodyState;
  stateTimer: number;
  x: number;
  z: number;
  airY: number;
  airVy: number;
  mass: number;
  knockVx: number;
  knockVz: number;
  bowling: boolean;
  dominoDepth: number;
  yaw: number;
  hp: number;
  maxHp: number;
  radius: number;
  hitFlash: number;
  walkPhase: number;
  attackCd: number;

  ramState: 'march' | 'windup' | 'charge' | 'stunned';
  ramTimer: number;
  ramDirX: number;
  ramDirZ: number;
  ramHitPlayer: boolean;

  shieldHp: number;
  shieldMaxHp: number;
  shieldStage: number;
  shieldBroken: boolean;
  shieldRecoil: number;

  moveVx: number;
  moveVz: number;
  pileLiftY: number;
  crushDmgTimer: number;

  bossPhase: number;
  bossStepTimer: number;
  bossWallTimer: number;
  bossSlamTimer: number;
  bossSlamCharging: boolean;
  bossSlamChargeTime: number;
  bossSlamX: number;
  bossSlamZ: number;
  bossPhalanxTimer: number;
}

export interface EnemyCallbacks {
  onPlayerDamaged: (dmg: number, dirX: number, dirZ: number) => void;
  onEnemyKilled: (enemy: HordeEnemy, viaPhysics: boolean) => void;
  onBossBanner: (text: string) => void;
  onHeavyImpact: (strength: number, dirX: number, dirZ: number, hitstopSec: number) => void;
}

const MAX_SWARM_INST = 2800;
const MAX_SHIELD_INST = 280;
const MAX_RAM_INST = 48;
const MAX_TOTAL_ENEMIES = MAX_SWARM_INST + MAX_SHIELD_INST + MAX_RAM_INST + 8;

// 1.0m x 1.0m Hydrodynamic Spatial Hash Grid (96x96m centered on player, ZERO GC!)
const GRID_DIM = 96;
const GRID_HALF = GRID_DIM >> 1;
const GRID_CELL_SIZE = 1.0;
const GRID_CELLS = GRID_DIM * GRID_DIM;

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function createShieldStageGeometry(stage: 0 | 1 | 2 | 3): THREE.BufferGeometry {
  if (stage === 0) return new THREE.BoxGeometry(0.98, 1.28, 0.11);
  const shape = new THREE.Shape();
  if (stage === 1) {
    shape.moveTo(-0.46, -0.60);
    shape.lineTo(0.42, -0.58);
    shape.lineTo(0.46, -0.10);
    shape.lineTo(0.32, 0.16);
    shape.lineTo(0.42, 0.44);
    shape.lineTo(0.18, 0.60);
    shape.lineTo(-0.36, 0.56);
    shape.lineTo(-0.48, 0.12);
    shape.lineTo(-0.38, -0.22);
    shape.closePath();
  } else if (stage === 2) {
    shape.moveTo(-0.34, -0.46);
    shape.lineTo(0.24, -0.42);
    shape.lineTo(0.36, -0.06);
    shape.lineTo(0.18, 0.14);
    shape.lineTo(0.28, 0.40);
    shape.lineTo(-0.04, 0.46);
    shape.lineTo(-0.28, 0.30);
    shape.lineTo(-0.18, 0.04);
    shape.lineTo(-0.36, -0.16);
    shape.closePath();
  } else {
    shape.moveTo(-0.18, -0.32);
    shape.lineTo(0.15, -0.24);
    shape.lineTo(0.20, 0.08);
    shape.lineTo(0.06, 0.30);
    shape.lineTo(-0.16, 0.20);
    shape.lineTo(-0.10, -0.04);
    shape.closePath();
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: false, curveSegments: 1 });
  geo.translate(0, 0, -0.05);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    pos.setZ(i, vz + Math.sin(vx * 6.5 + stage * 1.9) * Math.cos(vy * 5.2 + stage) * (0.045 * stage));
  }
  geo.computeVertexNormals();
  return geo;
}

export class HordeEnemyManager {
  readonly group = new THREE.Group();
  readonly enemies: HordeEnemy[] = [];
  private readonly enemyById = new Map<number, HordeEnemy>();
  private nextId = 1;
  private readonly moveOut = { x: 0, z: 0 };

  // Flat 1.0m Spatial Hash Grid
  private readonly cellHead = new Int32Array(GRID_CELLS);
  private readonly cellCount = new Int32Array(GRID_CELLS);
  private readonly cellCorpseCount = new Int32Array(GRID_CELLS);
  private readonly cellFlowX = new Float32Array(GRID_CELLS);
  private readonly cellFlowZ = new Float32Array(GRID_CELLS);
  private readonly cellPressure = new Float32Array(GRID_CELLS);
  private readonly nextInCell = new Int32Array(MAX_TOTAL_ENEMIES);
  private readonly shieldCounts = new Int32Array(4);
  private gridOriginX = 0;
  private gridOriginZ = 0;

  private readonly swarmBodyMesh: THREE.InstancedMesh;
  private readonly swarmHeadMesh: THREE.InstancedMesh;
  private readonly shieldStageMeshes: [
    THREE.InstancedMesh,
    THREE.InstancedMesh,
    THREE.InstancedMesh,
    THREE.InstancedMesh
  ];
  private readonly ramBodyMesh: THREE.InstancedMesh;
  private readonly ramHeadMesh: THREE.InstancedMesh;
  private readonly eliteShadowMesh: THREE.InstancedMesh;

  // Towering ARCHITEKTAS Colossus + Slam Telegraph
  private readonly bossGroup = new THREE.Group();
  private readonly bossHalo: THREE.Mesh;
  private readonly bossBodyMat: THREE.MeshLambertMaterial;
  private readonly bossCoreMat: THREE.MeshBasicMaterial;
  private readonly bossSlamGroup = new THREE.Group();
  private readonly bossSlamFill: THREE.Mesh;

  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpColor = new THREE.Color();

  constructor() {
    const makeInst = (geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, castShadow: boolean) => {
      const im = new THREE.InstancedMesh(geo, mat, cap);
      im.frustumCulled = false;
      im.count = 0;
      im.castShadow = castShadow;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(im);
      return im;
    };

    const bodyMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
    const headMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
    const shieldMat = new THREE.MeshLambertMaterial({ color: 0xc5d6e6, flatShading: true });
    const shGeo = new THREE.CircleGeometry(0.54, 8);
    shGeo.rotateX(-Math.PI * 0.5);
    const shMat = new THREE.MeshBasicMaterial({
      color: 0x05070a,
      transparent: true,
      opacity: 0.44,
      depthWrite: false
    });

    this.eliteShadowMesh = makeInst(shGeo, shMat, MAX_SHIELD_INST + MAX_RAM_INST, false);
    this.swarmBodyMesh = makeInst(new THREE.BoxGeometry(0.46, 0.96, 0.32), bodyMat, MAX_SWARM_INST + MAX_SHIELD_INST, false);
    this.swarmHeadMesh = makeInst(new THREE.BoxGeometry(0.26, 0.26, 0.26), headMat, MAX_SWARM_INST + MAX_SHIELD_INST, false);

    this.shieldStageMeshes = [
      makeInst(createShieldStageGeometry(0), shieldMat, MAX_SHIELD_INST, true),
      makeInst(createShieldStageGeometry(1), shieldMat, MAX_SHIELD_INST, true),
      makeInst(createShieldStageGeometry(2), shieldMat, MAX_SHIELD_INST, false),
      makeInst(createShieldStageGeometry(3), shieldMat, MAX_SHIELD_INST, false)
    ];

    this.ramBodyMesh = makeInst(new THREE.BoxGeometry(1.04, 1.45, 0.78), bodyMat, MAX_RAM_INST, true);
    this.ramHeadMesh = makeInst(new THREE.BoxGeometry(0.44, 0.38, 0.4), headMat, MAX_RAM_INST, false);

    // Towering Obsidian & Molten-Gold ARCHITEKTAS
    this.bossBodyMat = new THREE.MeshLambertMaterial({ color: 0x1e232c, flatShading: true });
    this.bossCoreMat = new THREE.MeshBasicMaterial({ color: 0xff8c38 });
    const goldArmorMat = new THREE.MeshLambertMaterial({ color: 0xd49c46, flatShading: true });

    const bBase = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.25, 2.9, 8), this.bossBodyMat);
    bBase.position.y = 1.45;
    bBase.castShadow = true;

    const bShoulders = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.9, 1.2), goldArmorMat);
    bShoulders.position.y = 2.65;
    bShoulders.castShadow = true;

    const bCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 0), this.bossCoreMat);
    bCore.position.set(0, 2.2, 0.65);

    const bCrown = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), goldArmorMat);
    bCrown.position.y = 3.65;

    const haloGeo = new THREE.TorusGeometry(1.75, 0.1, 6, 20);
    haloGeo.rotateX(Math.PI * 0.5);
    this.bossHalo = new THREE.Mesh(haloGeo, this.bossCoreMat);
    this.bossHalo.position.y = 3.2;

    const bLight = new THREE.PointLight(0xff8c38, 2.6, 16, 1.5);
    bLight.position.set(0, 3.0, 0);

    this.bossGroup.add(bBase, bShoulders, bCore, bCrown, this.bossHalo, bLight);
    this.bossGroup.visible = false;
    this.group.add(this.bossGroup);

    const sOuterGeo = new THREE.RingGeometry(0.93, 1.0, 36);
    sOuterGeo.rotateX(-Math.PI * 0.5);
    const sFillGeo = new THREE.CircleGeometry(0.94, 36);
    sFillGeo.rotateX(-Math.PI * 0.5);
    const sOuter = new THREE.Mesh(
      sOuterGeo,
      new THREE.MeshBasicMaterial({ color: 0xff5a36, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false })
    );
    sOuter.position.y = 0.09;
    this.bossSlamFill = new THREE.Mesh(
      sFillGeo,
      new THREE.MeshBasicMaterial({ color: 0xff4824, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false })
    );
    this.bossSlamFill.position.y = 0.07;
    this.bossSlamGroup.add(sOuter, this.bossSlamFill);
    this.bossSlamGroup.visible = false;
    this.group.add(this.bossSlamGroup);
  }

  clear(): void {
    this.enemies.length = 0;
    this.enemyById.clear();
    this.cellHead.fill(-1);
    this.cellCount.fill(0);
    this.cellCorpseCount.fill(0);
    this.cellFlowX.fill(0);
    this.cellFlowZ.fill(0);
    this.cellPressure.fill(0);
    this.swarmBodyMesh.count = 0;
    this.swarmHeadMesh.count = 0;
    this.ramBodyMesh.count = 0;
    this.ramHeadMesh.count = 0;
    this.eliteShadowMesh.count = 0;
    for (const sm of this.shieldStageMeshes) sm.count = 0;
    this.bossGroup.visible = false;
    this.bossSlamGroup.visible = false;
  }

  getLivingCount(): number {
    let n = 0;
    for (let i = 0; i < this.enemies.length; i++) if (this.enemies[i].bodyState === 'ALIVE') n++;
    return n;
  }

  getActiveBoss(): HordeEnemy | null {
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].bodyState === 'ALIVE' && this.enemies[i].kind === 'boss') return this.enemies[i];
    }
    return null;
  }

  private rebuildSpatialGrid(centerX: number, centerZ: number): void {
    this.gridOriginX = centerX;
    this.gridOriginZ = centerZ;
    this.cellHead.fill(-1);
    this.cellCount.fill(0);
    this.cellCorpseCount.fill(0);
    this.cellFlowX.fill(0);
    this.cellFlowZ.fill(0);
    this.cellPressure.fill(0);

    const len = Math.min(this.enemies.length, MAX_TOTAL_ENEMIES);
    for (let i = 0; i < len; i++) {
      const e = this.enemies[i];
      const gx = Math.floor((e.x - centerX) / GRID_CELL_SIZE) + GRID_HALF;
      const gz = Math.floor((e.z - centerZ) / GRID_CELL_SIZE) + GRID_HALF;
      if (gx < 0 || gx >= GRID_DIM || gz < 0 || gz >= GRID_DIM) continue;
      const idx = gz * GRID_DIM + gx;
      if (e.bodyState === 'CORPSE_PILE') {
        this.cellCorpseCount[idx]++;
      } else {
        this.nextInCell[i] = this.cellHead[idx];
        this.cellHead[idx] = i;
        if (e.bodyState === 'ALIVE') {
          this.cellCount[idx]++;
          this.cellFlowX[idx] += e.moveVx;
          this.cellFlowZ[idx] += e.moveVz;
        }
      }
    }

    for (let c = 0; c < GRID_CELLS; c++) {
      const cnt = this.cellCount[c];
      if (cnt > 0) {
        const inv = 1 / cnt;
        this.cellFlowX[c] *= inv;
        this.cellFlowZ[c] *= inv;
        this.cellPressure[c] = cnt > 4 ? cnt - 4 : 0;
      }
    }
  }

  queryCandidates(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    out: EnemyHitCandidate[]
  ): number {
    const gx0 = Math.max(0, Math.floor((minX - this.gridOriginX) / GRID_CELL_SIZE) + GRID_HALF);
    const gx1 = Math.min(GRID_DIM - 1, Math.floor((maxX - this.gridOriginX) / GRID_CELL_SIZE) + GRID_HALF);
    const gz0 = Math.max(0, Math.floor((minZ - this.gridOriginZ) / GRID_CELL_SIZE) + GRID_HALF);
    const gz1 = Math.min(GRID_DIM - 1, Math.floor((maxZ - this.gridOriginZ) / GRID_CELL_SIZE) + GRID_HALF);

    let count = 0;
    for (let gz = gz0; gz <= gz1; gz++) {
      const row = gz * GRID_DIM;
      for (let gx = gx0; gx <= gx1; gx++) {
        let idx = this.cellHead[row + gx];
        while (idx !== -1) {
          const e = this.enemies[idx];
          if (e && e.bodyState === 'ALIVE') {
            if (count >= out.length) out.push({ id: e.id, x: e.x, z: e.z, radius: e.radius });
            else {
              out[count].id = e.id;
              out[count].x = e.x;
              out[count].z = e.z;
              out[count].radius = e.radius;
            }
            count++;
          }
          idx = this.nextInCell[idx];
        }
      }
    }
    return count;
  }

  countNearbyLiving(cx: number, cz: number, radius: number): number {
    const rCells = Math.min(GRID_HALF - 1, Math.ceil(radius / GRID_CELL_SIZE));
    const gxC = Math.floor((cx - this.gridOriginX) / GRID_CELL_SIZE) + GRID_HALF;
    const gzC = Math.floor((cz - this.gridOriginZ) / GRID_CELL_SIZE) + GRID_HALF;
    let total = 0;
    for (let gz = Math.max(0, gzC - rCells); gz <= Math.min(GRID_DIM - 1, gzC + rCells); gz++) {
      const row = gz * GRID_DIM;
      for (let gx = Math.max(0, gxC - rCells); gx <= Math.min(GRID_DIM - 1, gxC + rCells); gx++) {
        total += this.cellCount[row + gx];
      }
    }
    return total;
  }

  findDensestCluster(px: number, pz: number, maxRange: number): { x: number; z: number; count: number } | null {
    const rCells = Math.min(GRID_HALF - 3, Math.ceil(maxRange / GRID_CELL_SIZE));
    let bestScore = 0;
    let bestGx = -1;
    let bestGz = -1;

    for (let gz = GRID_HALF - rCells; gz <= GRID_HALF + rCells; gz += 3) {
      if (gz < 2 || gz >= GRID_DIM - 2) continue;
      for (let gx = GRID_HALF - rCells; gx <= GRID_HALF + rCells; gx += 3) {
        if (gx < 2 || gx >= GRID_DIM - 2) continue;
        let sum = 0;
        for (let dz = -1; dz <= 1; dz++) {
          const row = (gz + dz) * GRID_DIM;
          sum += this.cellCount[row + gx - 1] + this.cellCount[row + gx] + this.cellCount[row + gx + 1];
        }
        if (sum > bestScore) {
          bestScore = sum;
          bestGx = gx;
          bestGz = gz;
        }
      }
    }

    if (bestScore < 2 || bestGx < 0) return null;
    const wx = this.gridOriginX + (bestGx - GRID_HALF + 0.5) * GRID_CELL_SIZE;
    const wz = this.gridOriginZ + (bestGz - GRID_HALF + 0.5) * GRID_CELL_SIZE;
    if (Math.hypot(wx - px, wz - pz) > maxRange + 2) return null;
    return { x: wx, z: wz, count: bestScore };
  }

  findNearestEnemy(px: number, pz: number, maxRange: number): HordeEnemy | null {
    let best: HordeEnemy | null = null;
    let bestD = maxRange * maxRange;
    const rCells = Math.min(GRID_HALF - 1, Math.ceil(maxRange / GRID_CELL_SIZE));
    for (let gz = GRID_HALF - rCells; gz <= GRID_HALF + rCells; gz++) {
      if (gz < 0 || gz >= GRID_DIM) continue;
      const row = gz * GRID_DIM;
      for (let gx = GRID_HALF - rCells; gx <= GRID_HALF + rCells; gx++) {
        if (gx < 0 || gx >= GRID_DIM) continue;
        let idx = this.cellHead[row + gx];
        while (idx !== -1) {
          const e = this.enemies[idx];
          if (e && e.bodyState === 'ALIVE') {
            const dSq = (e.x - px) ** 2 + (e.z - pz) ** 2;
            if (dSq < bestD) {
              bestD = dSq;
              best = e;
            }
          }
          idx = this.nextInCell[idx];
        }
      }
    }
    return best;
  }

  spawn(kind: HordeEnemyKind, x: number, z: number, diffMul = 1.0): HordeEnemy | null {
    if (this.enemies.length >= MAX_TOTAL_ENEMIES - 1) return null;
    const id = this.nextId++;
    let maxHp = Math.round(20 * diffMul);
    let radius = 0.39;
    let mass = 1.0;
    let shieldMaxHp = 0;

    if (kind === 'shield') {
      maxHp = Math.round(46 * diffMul);
      shieldMaxHp = Math.round(82 * diffMul);
      radius = 0.5;
      mass = 1.8;
    } else if (kind === 'ram') {
      maxHp = Math.round(165 * diffMul);
      radius = 0.8;
      mass = 4.2;
    } else if (kind === 'boss') {
      maxHp = Math.round(1350 * diffMul);
      radius = 1.35;
      mass = 18.0;
    }

    const e: HordeEnemy = {
      id,
      kind,
      bodyState: 'ALIVE',
      stateTimer: 0,
      x,
      z,
      airY: 0,
      airVy: 0,
      mass,
      knockVx: 0,
      knockVz: 0,
      bowling: false,
      dominoDepth: 0,
      yaw: 0,
      hp: maxHp,
      maxHp,
      radius,
      hitFlash: 0,
      walkPhase: Math.random() * 6.28,
      attackCd: 0.4 + Math.random() * 0.6,
      ramState: 'march',
      ramTimer: 1.5 + Math.random() * 1.2,
      ramDirX: 0,
      ramDirZ: 1,
      ramHitPlayer: false,
      shieldHp: shieldMaxHp,
      shieldMaxHp,
      shieldStage: 0,
      shieldBroken: kind !== 'shield',
      shieldRecoil: 0,
      moveVx: 0,
      moveVz: 0,
      pileLiftY: 0,
      crushDmgTimer: 0,
      bossPhase: 1,
      bossStepTimer: 0.55,
      bossWallTimer: 2.0,
      bossSlamTimer: 2.6,
      bossSlamCharging: false,
      bossSlamChargeTime: 0,
      bossSlamX: x,
      bossSlamZ: z,
      bossPhalanxTimer: 6.5
    };
    this.enemies.push(e);
    this.enemyById.set(id, e);
    return e;
  }

  spawnShieldPhalanx(
    centerX: number,
    centerZ: number,
    targetX: number,
    targetZ: number,
    count: number,
    diffMul: number,
    world: PhysicsWorld
  ): void {
    const dx = targetX - centerX;
    const dz = targetZ - centerZ;
    const len = Math.hypot(dx, dz) || 1;
    const fwdX = dx / len;
    const fwdZ = dz / len;
    const rightX = -fwdZ;
    const rightZ = fwdX;
    const yaw = Math.atan2(dx, dz);

    for (let i = 0; i < count; i++) {
      const off = (i - (count - 1) * 0.5) * 1.15;
      const sx = centerX + rightX * off;
      const sz = centerZ + rightZ * off;
      if (world.isPointBlocked(sx, sz, 0.55)) continue;
      const u = this.spawn('shield', sx, sz, diffMul);
      if (u) u.yaw = yaw;
      for (let b = 1; b <= 2; b++) {
        const bx = sx - fwdX * (1.05 * b) + (Math.random() - 0.5) * 0.5;
        const bz = sz - fwdZ * (1.05 * b) + (Math.random() - 0.5) * 0.5;
        if (!world.isPointBlocked(bx, bz, 0.42)) {
          this.spawn('swarm', bx, bz, diffMul);
        }
      }
    }
  }

  spawnShieldRing(px: number, pz: number, count: number, radius: number, diffMul: number, world: PhysicsWorld): void {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const sx = px + Math.sin(a) * radius;
      const sz = pz + Math.cos(a) * radius;
      if (world.isPointBlocked(sx, sz, 0.55)) continue;
      const u = this.spawn('shield', sx, sz, diffMul);
      if (u) u.yaw = Math.atan2(px - sx, pz - sz);
    }
  }

  spawnAvalanche(
    px: number,
    pz: number,
    angle: number,
    count: number,
    diffMul: number,
    world: PhysicsWorld
  ): void {
    const dirX = Math.sin(angle);
    const dirZ = Math.cos(angle);
    const rightX = -dirZ;
    const rightZ = dirX;
    for (let i = 0; i < count; i++) {
      const depth = 25 + Math.random() * 14;
      const spread = (Math.random() - 0.5) * 18;
      const sx = px + dirX * depth + rightX * spread;
      const sz = pz + dirZ * depth + rightZ * spread;
      if (world.isPointBlocked(sx, sz, 0.42)) continue;
      this.spawn('swarm', sx, sz, diffMul);
    }
  }

  /**
   * Hydraulic Crater Blast [RMB]: scales with TVERKMĖ + lifts ~50 nearby enemies into the air!
   */
  applyKineticBlast(player: PhysicsPlayer, fx: PhysicsFx, cbs: EnemyCallbacks, powerMul: number): number {
    const dirX = Math.sin(player.yaw);
    const dirZ = Math.cos(player.yaw);
    const range = 9.0 + (powerMul - 1) * 3.5;
    const cosHalf = 0.45;
    const kbMul = (1 + player.getRank('knockback') * 0.25) * powerMul;
    const shieldMul = 1 + player.getRank('shield_break') * 0.4;
    const dominoMax = 1 + player.getRank('domino') * 2;
    let hits = 0;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.bodyState !== 'ALIVE') continue;
      const dx = e.x - player.x;
      const dz = e.z - player.z;
      const d = Math.hypot(dx, dz);
      if (d > range + e.radius) continue;
      const nx = d > 0.01 ? dx / d : dirX;
      const nz = d > 0.01 ? dz / d : dirZ;
      if (d > 2.4 && nx * dirX + nz * dirZ < cosHalf) continue;

      hits++;
      const fall = Math.max(0.45, 1 - d / (range + 1.5));
      const launchSpd = ((24.0 * kbMul) / Math.max(1, e.mass * 0.7)) * fall;
      e.knockVx += nx * launchSpd;
      e.knockVz += nz * launchSpd;
      if (e.kind !== 'boss') {
        e.bowling = true;
        e.dominoDepth = Math.max(e.dominoDepth, dominoMax);
        e.airVy = Math.max(e.airVy, (5.5 + Math.random() * 2.5) * fall * powerMul);
      }
      e.hitFlash = 0.1;

      if (e.kind === 'shield' && !e.shieldBroken) {
        this.damageShield(e, 58 * shieldMul * powerMul, e.x, e.z, nx, nz, fx);
      } else if (e.kind === 'ram' && e.ramState === 'windup') {
        e.ramState = 'stunned';
        e.ramTimer = 1.8;
      }

      this.applyDirectDamage(e, 30 * powerMul * fall, 0, 0, fx, cbs, true);
    }
    return hits;
  }

  /**
   * LINIJINIS SMŪGIS (Rail-Slug Skewer): pierces a line and physically carries/drags enemies 8m back into one crushed pile!
   */
  applyRailLine(
    ox: number,
    oz: number,
    dirX: number,
    dirZ: number,
    length: number,
    damage: number,
    player: PhysicsPlayer,
    world: PhysicsWorld,
    fx: PhysicsFx,
    cbs: EnemyCallbacks
  ): number {
    const endX = ox + dirX * length;
    const endZ = oz + dirZ * length;
    fx.spawnTracer(ox, 1.12, oz, endX, 1.12, endZ, 0xffe8a6, 3.2, 0.18);
    fx.triggerFlash(ox + dirX * 1.2, 1.15, oz + dirZ * 1.2, 0xffe8a6, 8.5, 0.1);

    const shieldMul = 1 + player.getRank('shield_break') * 0.4;
    let hits = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.bodyState !== 'ALIVE') continue;
      const fxE = e.x - ox;
      const fzE = e.z - oz;
      const proj = fxE * dirX + fzE * dirZ;
      if (proj < 0 || proj > length) continue;
      const perpSq = fxE * fxE + fzE * fzE - proj * proj;
      const hr = e.radius + 0.72;
      if (perpSq <= hr * hr) {
        hits++;
        if (e.kind === 'shield' && !e.shieldBroken) {
          this.damageShield(e, damage * 1.6 * shieldMul, e.x, e.z, dirX, dirZ, fx);
        }
        // Physically skewer & drag non-boss enemies up to 8m backward along the rail line!
        if (e.kind !== 'boss') {
          const carryDist = Math.min(8.0, Math.max(2.0, length - proj - 2.0));
          const tx = e.x + dirX * carryDist;
          const tz = e.z + dirZ * carryDist;
          const mv = world.resolveCircleMove(e.x, e.z, tx, tz, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
          e.bowling = true;
          e.dominoDepth = Math.max(e.dominoDepth, 3);
          if (mv.hitWall) {
            fx.spawnChips(e.x, 1.0, e.z, -dirX, -dirZ, 8, 0xe6dfd3, 6.8, 1.0);
            this.applyDirectDamage(e, 45, 0, 0, fx, cbs, true);
          }
        }
        this.applyDirectDamage(
          e,
          damage,
          dirX * (e.kind === 'boss' ? 2.5 : 18.0),
          dirZ * (e.kind === 'boss' ? 2.5 : 18.0),
          fx,
          cbs,
          true
        );
      }
    }
    return hits;
  }

  private damageShield(
    e: HordeEnemy,
    dmg: number,
    hitX: number,
    hitZ: number,
    dirX: number,
    dirZ: number,
    fx: PhysicsFx
  ): boolean {
    if (e.shieldBroken) return false;
    e.shieldHp -= dmg;
    e.shieldRecoil = 1.0;

    if (e.shieldHp <= 0) {
      e.shieldHp = 0;
      e.shieldStage = 4;
      e.shieldBroken = true;
      fx.spawnChips(hitX, 1.0, hitZ, -dirX, -dirZ, 18, 0xc5d6e6, 8.8, 1.25);
      fx.spawnShockRing(e.x, e.z, 2.5, 0xffd78a, 0.22);
      return true;
    }

    const frac = e.shieldHp / Math.max(1, e.shieldMaxHp);
    const nextStage: 0 | 1 | 2 | 3 = frac <= 0.25 ? 3 : frac <= 0.52 ? 2 : frac <= 0.78 ? 1 : 0;
    if (nextStage !== e.shieldStage) {
      e.shieldStage = nextStage;
      fx.spawnChips(hitX, 1.05, hitZ, -dirX, -dirZ, 10, 0xc5d6e6, 7.2, 1.1);
    }
    return false;
  }

  handleBulletHit(
    enemyId: number,
    bullet: Bullet,
    hitX: number,
    hitZ: number,
    dirX: number,
    dirZ: number,
    player: PhysicsPlayer,
    fx: PhysicsFx,
    cbs: EnemyCallbacks
  ): { reflected: boolean; nx: number; nz: number; shieldShattered: boolean; killed: boolean } {
    const e = this.enemyById.get(enemyId);
    if (!e || e.bodyState !== 'ALIVE') return { reflected: false, nx: 0, nz: 1, shieldShattered: false, killed: false };

    const fwdX = Math.sin(e.yaw);
    const fwdZ = Math.cos(e.yaw);

    if (e.kind === 'shield' && !e.shieldBroken) {
      const dot = dirX * fwdX + dirZ * fwdZ;
      const blockDot = e.shieldStage === 0 ? -0.22 : e.shieldStage === 1 ? -0.32 : e.shieldStage === 2 ? -0.46 : -0.62;
      if (dot < blockDot) {
        const shieldMul = 1 + player.getRank('shield_break') * 0.4;
        const shattered = this.damageShield(
          e,
          bullet.damage * (bullet.isOvercharged ? 1.8 : 1.0) * shieldMul,
          hitX,
          hitZ,
          dirX,
          dirZ,
          fx
        );
        e.knockVx += (dirX * bullet.knockback * 0.45) / e.mass;
        e.knockVz += (dirZ * bullet.knockback * 0.45) / e.mass;
        const sYaw = e.yaw + 0.18 + e.shieldStage * 0.08 * (e.id % 2 === 0 ? 1 : -1);
        return {
          reflected: !shattered && !bullet.isOvercharged,
          nx: Math.sin(sYaw),
          nz: Math.cos(sYaw),
          shieldShattered: shattered,
          killed: false
        };
      }
    }

    // Momentum formula: enemy.vel += bulletDir * (weaponForce / enemy.mass)
    const kbMul = 1 + player.getRank('knockback') * 0.25;
    const impSpd = (bullet.knockback * kbMul) / e.mass;
    const impX = dirX * impSpd;
    const impZ = dirZ * impSpd;
    if (impSpd >= 5.2 && e.kind !== 'boss') {
      e.bowling = true;
      e.dominoDepth = Math.max(e.dominoDepth, 1 + player.getRank('domino') * 2);
    }

    const killed = this.applyDirectDamage(e, bullet.damage, impX, impZ, fx, cbs, bullet.bounceCount > 0);
    return { reflected: false, nx: -dirX, nz: -dirZ, shieldShattered: false, killed };
  }

  applyDirectDamage(
    e: HordeEnemy,
    dmg: number,
    impVx: number,
    impVz: number,
    fx: PhysicsFx,
    cbs: EnemyCallbacks,
    viaPhysics: boolean
  ): boolean {
    if (e.bodyState !== 'ALIVE') return false;
    e.hp -= dmg;
    e.hitFlash = 0.085;
    e.knockVx += impVx;
    e.knockVz += impVz;

    fx.spawnChips(e.x, 1.0, e.z, impVx, impVz, e.kind === 'swarm' ? 2 : 5, 0xffd27a, 6.0, 0.88);

    if (e.hp <= 0) {
      if (e.kind === 'boss') {
        this.bossSlamGroup.visible = false;
        e.bodyState = 'CORPSE_PILE';
        e.stateTimer = 0.1;
        fx.spawnChips(e.x, 1.2, e.z, impVx, impVz, 28, 0xff9842, 9.5, 1.3);
        cbs.onEnemyKilled(e, viaPhysics);
        return true;
      }

      // RAGDOLL BOWLING: Transition into CORPSE_SLIDE (0.38s physical corpse projectile!)
      e.bodyState = 'CORPSE_SLIDE';
      e.stateTimer = 0.38;
      // Ensure dead body slides meaningfully backward 3-6m!
      const curSpd = Math.hypot(e.knockVx, e.knockVz);
      if (curSpd < 9.5) {
        const bx = curSpd > 0.1 ? e.knockVx / curSpd : -Math.sin(e.yaw);
        const bz = curSpd > 0.1 ? e.knockVz / curSpd : -Math.cos(e.yaw);
        e.knockVx = bx * 11.5;
        e.knockVz = bz * 11.5;
      }
      e.bowling = true;
      fx.spawnChips(e.x, 0.9, e.z, e.knockVx, e.knockVz, e.kind === 'swarm' ? 4 : 12, 0xc43c36, 7.2, 1.0);
      cbs.onEnemyKilled(e, viaPhysics);
      return true;
    }
    return false;
  }

  applyExplosion(
    cx: number,
    cz: number,
    radius: number,
    force: number,
    damage: number,
    fx: PhysicsFx,
    cbs: EnemyCallbacks,
    player?: PhysicsPlayer,
    airLift = 0
  ): number {
    const rSq = radius * radius;
    const shieldMul = player ? 1 + player.getRank('shield_break') * 0.4 : 1.0;
    const dominoMax = player ? 1 + player.getRank('domino') * 2 : 1;
    let kills = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.bodyState !== 'ALIVE') continue;
      const dx = e.x - cx;
      const dz = e.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq > rSq) continue;
      const d = Math.sqrt(dSq) || 0.01;
      const fall = Math.max(0.35, 1 - d / radius);
      const nx = dx / d;
      const nz = dz / d;
      const pushSpd = (force * fall) / Math.max(1, e.mass * 0.75);
      if (e.kind !== 'boss') {
        e.bowling = true;
        e.dominoDepth = Math.max(e.dominoDepth, dominoMax);
        if (airLift > 0) e.airVy = Math.max(e.airVy, airLift * fall);
      }
      if (e.kind === 'shield' && !e.shieldBroken) {
        this.damageShield(e, damage * 1.15 * shieldMul * fall, e.x, e.z, nx, nz, fx);
      }
      if (this.applyDirectDamage(e, damage * fall, nx * pushSpd, nz * pushSpd, fx, cbs, true)) {
        kills++;
      }
    }
    return kills;
  }

  private removeAt(i: number): void {
    const e = this.enemies[i];
    this.enemyById.delete(e.id);
    const last = this.enemies.pop()!;
    if (i < this.enemies.length) this.enemies[i] = last;
  }

  update(
    dt: number,
    player: PhysicsPlayer,
    world: PhysicsWorld,
    fx: PhysicsFx,
    cbs: EnemyCallbacks
  ): void {
    const dominoRank = player.getRank('domino');
    const impulseRank = player.getRank('knockback');
    const dominoDmg = 20 + dominoRank * 24;
    const dominoTransfer = dominoRank > 0 ? 1.0 : 0.72; // 100% momentum transfer with DOMINO!
    const tarR = player.getTarRadius();
    const tarRSq = tarR * tarR;
    const tarSlow = tarR > 0 ? Math.max(0.28, 0.48 - player.getRank('shock_ring') * 0.05) : 1.0;
    const playerSliding = player.slideTimer > 0;

    let wallSlamSwarmCount = 0;
    let wallSlamDirX = 0;
    let wallSlamDirZ = 0;
    let impulseExplodedThisFrame = false;

    // 1. Rebuild 1.0m Spatial Hash Grid in O(N) (with flow & excess pressure!)
    this.rebuildSpatialGrid(player.x, player.z);

    // 2. Check Rolling Fuel Cisterns slamming into dense horde clusters!
    for (let fi = 0; fi < world.dynamicFuelBoxes.length; fi++) {
      const fb = world.dynamicFuelBoxes[fi];
      if (fb.destroyed || !fb.rolling) continue;
      if (this.countNearbyLiving(fb.x, fb.z, 2.2) >= 5) {
        fb.fuseTimer = Math.min(fb.fuseTimer, 0.02); // Slamming into dense mass detonates immediately!
      }
    }

    // 2b. Boss Phase-2 Bulldozed Moving Monoliths push & crush player and enemies!
    for (let mi = 0; mi < world.tempBoxes.length; mi++) {
      const mb = world.tempBoxes[mi];
      if (mb.destroyed || !mb.isBossMonolith) continue;
      const mSpd = Math.hypot(mb.vx, mb.vz);
      const mDirX = mSpd > 0.05 ? mb.vx / mSpd : 0;
      const mDirZ = mSpd > 0.05 ? mb.vz / mSpd : 0;

      // Push/crush player if swept by moving monolith
      const pR = 0.42;
      const pclX = Math.max(mb.x - mb.halfW, Math.min(mb.x + mb.halfW, player.x));
      const pclZ = Math.max(mb.z - mb.halfD, Math.min(mb.z + mb.halfD, player.z));
      const pdx = player.x - pclX;
      const pdz = player.z - pclZ;
      if (pdx * pdx + pdz * pdz < pR * pR) {
        const pushDx = mSpd > 0.05 ? mDirX : pdx >= 0 ? 1 : -1;
        const pushDz = mSpd > 0.05 ? mDirZ : pdz >= 0 ? 1 : -1;
        world.resolveCircleMove(player.x, player.z, player.x + pushDx * 0.6, player.z + pushDz * 0.6, pR, this.moveOut);
        player.x = this.moveOut.x;
        player.z = this.moveOut.z;
        if (mSpd > 0.1 && world.isPointBlocked(player.x + pushDx * 0.55, player.z + pushDz * 0.55, pR * 0.65)) {
          cbs.onPlayerDamaged(18, mb.vx, mb.vz);
        }
      }

      // Push & crush living enemies in the monolith's swept footprint
      const gx0 = Math.max(0, Math.floor((mb.x - mb.halfW - 1.0 - this.gridOriginX) / GRID_CELL_SIZE) + GRID_HALF);
      const gx1 = Math.min(GRID_DIM - 1, Math.floor((mb.x + mb.halfW + 1.0 - this.gridOriginX) / GRID_CELL_SIZE) + GRID_HALF);
      const gz0 = Math.max(0, Math.floor((mb.z - mb.halfD - 1.0 - this.gridOriginZ) / GRID_CELL_SIZE) + GRID_HALF);
      const gz1 = Math.min(GRID_DIM - 1, Math.floor((mb.z + mb.halfD + 1.0 - this.gridOriginZ) / GRID_CELL_SIZE) + GRID_HALF);
      for (let gz = gz0; gz <= gz1; gz++) {
        const row = gz * GRID_DIM;
        for (let gx = gx0; gx <= gx1; gx++) {
          let idx = this.cellHead[row + gx];
          while (idx !== -1) {
            const o = this.enemies[idx];
            if (o && o.bodyState === 'ALIVE' && o.kind !== 'boss') {
              const clX = Math.max(mb.x - mb.halfW, Math.min(mb.x + mb.halfW, o.x));
              const clZ = Math.max(mb.z - mb.halfD, Math.min(mb.z + mb.halfD, o.z));
              const dx = o.x - clX;
              const dz = o.z - clZ;
              const dSq = dx * dx + dz * dz;
              if (dSq < o.radius * o.radius) {
                let pDirX = mDirX;
                let pDirZ = mDirZ;
                if (mSpd <= 0.05) {
                  if (dSq > 1e-6) {
                    const d = Math.sqrt(dSq);
                    pDirX = dx / d;
                    pDirZ = dz / d;
                  } else {
                    const oxPen = mb.halfW - Math.abs(o.x - mb.x);
                    const ozPen = mb.halfD - Math.abs(o.z - mb.z);
                    if (oxPen < ozPen) {
                      pDirX = o.x >= mb.x ? 1 : -1;
                      pDirZ = 0;
                    } else {
                      pDirX = 0;
                      pDirZ = o.z >= mb.z ? 1 : -1;
                    }
                  }
                }
                const pen = o.radius - Math.sqrt(dSq);
                o.x += pDirX * (pen + 0.08);
                o.z += pDirZ * (pen + 0.08);
                o.knockVx += mb.vx * 2.2;
                o.knockVz += mb.vz * 2.2;
                if (world.isPointBlocked(o.x + pDirX * 0.65, o.z + pDirZ * 0.65, o.radius * 0.65)) {
                  fx.spawnChips(o.x, 0.9, o.z, mb.vx, mb.vz, 12, 0xc43c36, 9.0, 1.15);
                  world.stampDecal(o.x, o.z, 0.85, 0.85, Math.random() * 3.14, 0x3b1514, 0.02);
                  this.applyDirectDamage(o, 9999, mb.vx * 3, mb.vz * 3, fx, cbs, true);
                }
              }
            }
            idx = this.nextInCell[idx];
          }
        }
      }
    }

    // 3. Step All Bodies (ALIVE, CORPSE_SLIDE, CORPSE_PILE)
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];

      // --- STATE 3: CORPSE_PILE (4.8s static low barricade slowing waves!) ---
      if (e.bodyState === 'CORPSE_PILE') {
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          this.removeAt(i);
        }
        continue;
      }

      // Airborne arc physics (from RMB Hydraulic Crater Blast & Mortar!)
      if (e.airY > 0 || e.airVy > 0) {
        e.airVy -= 22.0 * dt;
        e.airY += e.airVy * dt;
        if (e.airY <= 0) {
          e.airY = 0;
          e.airVy = 0;
        }
      }

      // --- STATE 2: CORPSE_SLIDE (0.38s sliding ragdoll projectile!) ---
      if (e.bodyState === 'CORPSE_SLIDE') {
        e.stateTimer -= dt;
        const spd = Math.hypot(e.knockVx, e.knockVz);
        if (spd > 0.3) {
          const mv = world.resolveCircleMove(
            e.x,
            e.z,
            e.x + e.knockVx * dt,
            e.z + e.knockVz * dt,
            e.radius,
            this.moveOut
          );
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
          if (mv.hitWall && spd > 6.0) {
            if (mv.hitBox?.isPorticoColumn) world.stampPorticoChip(mv.hitBox, e.x, e.z);
            fx.spawnChips(e.x, 0.7, e.z, -e.knockVx, -e.knockVz, 6, 0xd8cfc2, 6.0, 0.95);
            e.knockVx *= -0.2;
            e.knockVz *= -0.2;
          }
          if (spd > 4.5) {
            world.pushDynamicFuelFromBody(e.x, e.z, e.radius + 0.15, e.knockVx, e.knockVz, e.mass);
          }
          const drag = Math.max(0, 1 - dt * 3.8);
          e.knockVx *= drag;
          e.knockVz *= drag;
        }

        // Bowling check: sliding corpse slams into living enemies and carves a visible corridor!
        const gx = Math.floor((e.x - this.gridOriginX) / GRID_CELL_SIZE) + GRID_HALF;
        const gz = Math.floor((e.z - this.gridOriginZ) / GRID_CELL_SIZE) + GRID_HALF;
        if (spd > 4.5 && gx >= 1 && gx < GRID_DIM - 1 && gz >= 1 && gz < GRID_DIM - 1) {
          for (let dz = -1; dz <= 1; dz++) {
            const row = (gz + dz) * GRID_DIM;
            for (let dx = -1; dx <= 1; dx++) {
              let j = this.cellHead[row + gx + dx];
              while (j !== -1) {
                const o = this.enemies[j];
                if (o && o.bodyState === 'ALIVE' && o.kind !== 'boss') {
                  const sdx = o.x - e.x;
                  const sdz = o.z - e.z;
                  const minD = e.radius + o.radius + 0.12;
                  if (sdx * sdx + sdz * sdz < minD * minD) {
                    const curSpd = Math.hypot(e.knockVx, e.knockVz);
                    if (curSpd > 0.1) {
                      const svx = e.knockVx / curSpd;
                      const svz = e.knockVz / curSpd;
                      const perpX = -svz;
                      const perpZ = svx;
                      const side = sdx * perpX + sdz * perpZ >= 0 ? 1 : -1;
                      o.knockVx += e.knockVx * 0.55 + perpX * side * (curSpd * 0.62);
                      o.knockVz += e.knockVz * 0.55 + perpZ * side * (curSpd * 0.62);
                      const loss = Math.max(0.55, 1.0 - (o.mass / (e.mass + o.mass)) * 0.34);
                      e.knockVx *= loss;
                      e.knockVz *= loss;
                    }
                    o.bowling = true;
                    o.dominoDepth = Math.max(o.dominoDepth, 1 + dominoRank * 2);
                    this.applyDirectDamage(o, dominoDmg * 0.8, 0, 0, fx, cbs, true);
                  }
                }
                j = this.nextInCell[j];
              }
            }
          }
        }

        if (e.stateTimer <= 0 && e.airY <= 0.05) {
          e.bodyState = 'CORPSE_PILE';
          e.stateTimer = 4.8;
          e.knockVx = 0;
          e.knockVz = 0;
          e.moveVx = 0;
          e.moveVz = 0;
          e.bowling = false;
          // Stamp subtle dark blood stain on the plaza
          if (Math.random() < 0.35) {
            world.stampDecal(e.x, e.z, 0.65, 0.65, Math.random() * 3.14, 0x3b1514, 0.018);
          }
        }
        continue;
      }

      // --- STATE 1: ALIVE ---
      const toPX = player.x - e.x;
      const toPZ = player.z - e.z;
      const distP = Math.hypot(toPX, toPZ) || 0.001;
      if (e.kind !== 'boss' && distP > 56) {
        this.removeAt(i);
        continue;
      }

      if (playerSliding && !player.dashChargedThisSlide && distP <= e.radius + 1.15) {
        player.triggerOvercharge(fx);
      }

      const dirPX = toPX / distP;
      const dirPZ = toPZ / distP;

      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.attackCd = Math.max(0, e.attackCd - dt);
      e.crushDmgTimer = Math.max(0, e.crushDmgTimer - dt);
      if (e.shieldRecoil > 0) e.shieldRecoil = Math.max(0, e.shieldRecoil - dt * 9);

      // Local grid cell lookup for Crowd Crush & Corpse Pile climb/slow!
      const gx = Math.floor((e.x - this.gridOriginX) / GRID_CELL_SIZE) + GRID_HALF;
      const gz = Math.floor((e.z - this.gridOriginZ) / GRID_CELL_SIZE) + GRID_HALF;
      const validCell = gx >= 1 && gx < GRID_DIM - 1 && gz >= 1 && gz < GRID_DIM - 1;
      const cellIdx = validCell ? gz * GRID_DIM + gx : -1;

      // Corpse Pile Barricade Slow, Visual Climb & Lateral Avoidance
      let pileSlow = 1.0;
      let targetLift = 0;
      let pileAvoidX = 0;
      let pileAvoidZ = 0;
      if (validCell && e.kind !== 'boss') {
        const piles = this.cellCorpseCount[cellIdx];
        if (piles >= 3) {
          pileSlow = 0.32;
          targetLift = Math.min(0.55, piles * 0.14);
          const perpX = -dirPZ;
          const perpZ = dirPX;
          const lx = Math.max(0, Math.min(GRID_DIM - 1, gx + Math.round(perpX)));
          const lz = Math.max(0, Math.min(GRID_DIM - 1, gz + Math.round(perpZ)));
          const rx = Math.max(0, Math.min(GRID_DIM - 1, gx - Math.round(perpX)));
          const rz = Math.max(0, Math.min(GRID_DIM - 1, gz - Math.round(perpZ)));
          const lCount = this.cellCorpseCount[lz * GRID_DIM + lx];
          const rCount = this.cellCorpseCount[rz * GRID_DIM + rx];
          const steer = lCount < rCount ? 1 : rCount < lCount ? -1 : e.id % 2 === 0 ? 1 : -1;
          pileAvoidX = perpX * steer * 1.9;
          pileAvoidZ = perpZ * steer * 1.9;
        } else if (piles > 0) {
          pileSlow = Math.max(0.45, 1.0 - piles * 0.22);
          targetLift = Math.min(0.28, piles * 0.1);
        }
      }
      e.pileLiftY += (targetLift - e.pileLiftY) * Math.min(1, dt * 10);

      // Gravitational Tar Press Slow (TVIRTOVĖS ŽIEDAS)
      const inTar = tarR > 0 && e.kind !== 'boss' && distP * distP <= tarRSq;
      const speedMod = pileSlow * (inTar ? tarSlow : 1.0);

      // Knockback + Wall Slam (speed * mass * 2.5) + IMPULSAS Impact Explosion!
      const kbSpd = Math.hypot(e.knockVx, e.knockVz);
      if (kbSpd > 0.22) {
        const mv = world.resolveCircleMove(
          e.x,
          e.z,
          e.x + e.knockVx * dt,
          e.z + e.knockVz * dt,
          e.radius,
          this.moveOut
        );
        e.x = this.moveOut.x;
        e.z = this.moveOut.z;

        if (mv.hitWall && kbSpd > 6.2) {
          const impDx = e.knockVx / kbSpd;
          const impDz = e.knockVz / kbSpd;
          const wallSlamDmg = kbSpd * e.mass * 2.5 + dominoRank * 14;
          if (mv.hitBox?.isPorticoColumn) world.stampPorticoChip(mv.hitBox, e.x, e.z);
          fx.spawnChips(e.x, 1.0, e.z, -e.knockVx, -e.knockVz, 8, 0xe6dfd3, 6.4, 1.0);
          world.stampDecal(e.x, e.z, 0.55, 0.55, Math.random() * 3.14, 0x7c766c, 0.022);
          e.knockVx *= -0.22;
          e.knockVz *= -0.22;
          e.bowling = false;

          if (e.kind === 'ram') {
            cbs.onHeavyImpact(0.85, impDx, impDz, 0.03);
          } else if (e.kind === 'swarm' || e.kind === 'shield') {
            wallSlamSwarmCount++;
            wallSlamDirX += impDx;
            wallSlamDirZ += impDz;
          }

          // IMPULSAS Card: Enemies slammed into a column, block, or cistern EXPLODE on impact!
          if (impulseRank > 0 && e.kind !== 'boss') {
            const expR = 3.2 + impulseRank * 0.65;
            fx.spawnShockRing(e.x, e.z, expR, 0xff9e3d, 0.26);
            this.applyExplosion(e.x, e.z, expR, 14, 28 + impulseRank * 14, fx, cbs, player, 2.5);
            if (!impulseExplodedThisFrame) {
              impulseExplodedThisFrame = true;
              cbs.onHeavyImpact(0.7 + impulseRank * 0.1, impDx, impDz, 0.028);
            }
          }

          this.applyDirectDamage(e, wallSlamDmg, 0, 0, fx, cbs, true);
          if (e.bodyState !== 'ALIVE') continue;
        }

        const drag = Math.max(0, 1 - dt * 6.0);
        e.knockVx *= drag;
        e.knockVz *= drag;
        if (kbSpd < 4.8) e.bowling = false;
      } else {
        e.bowling = false;
      }

      // Movement & AI (Mass-weighted inertia + Hydrodynamic Crowd Crush & Lateral Squeeze!)
      if (e.kind === 'swarm' || e.kind === 'shield' || (e.kind === 'ram' && e.ramState === 'march')) {
        const baseSpd = (e.kind === 'swarm' ? 4.45 : e.kind === 'shield' ? (e.shieldBroken ? 4.4 : 3.0) : 2.65) * speedMod;
        let desVx = dirPX * baseSpd + pileAvoidX;
        let desVz = dirPZ * baseSpd + pileAvoidZ;

        if (validCell) {
          const localP = this.cellPressure[cellIdx];
          const bGx = Math.max(0, Math.min(GRID_DIM - 1, gx - Math.round(dirPX)));
          const bGz = Math.max(0, Math.min(GRID_DIM - 1, gz - Math.round(dirPZ)));
          const backIdx = bGz * GRID_DIM + bGx;
          const backP = this.cellPressure[backIdx];
          const press = localP + backP * 0.85;

          if (press > 0) {
            const crushPush = Math.min(3.8, press * 0.65);
            desVx += dirPX * crushPush + this.cellFlowX[backIdx] * 0.22;
            desVz += dirPZ * crushPush + this.cellFlowZ[backIdx] * 0.22;

            // If blocked ahead by a wall or column, squeeze sideways like fluid into freer cells!
            if (world.isPointBlocked(e.x + dirPX * (e.radius + 0.55), e.z + dirPZ * (e.radius + 0.55), e.radius * 0.7)) {
              const perpX = -dirPZ;
              const perpZ = dirPX;
              const lGx = Math.max(0, Math.min(GRID_DIM - 1, gx + Math.round(perpX)));
              const lGz = Math.max(0, Math.min(GRID_DIM - 1, gz + Math.round(perpZ)));
              const rGx = Math.max(0, Math.min(GRID_DIM - 1, gx - Math.round(perpX)));
              const rGz = Math.max(0, Math.min(GRID_DIM - 1, gz - Math.round(perpZ)));
              const lCnt = this.cellCount[lGz * GRID_DIM + lGx];
              const rCnt = this.cellCount[rGz * GRID_DIM + rGx];
              const squeezeDir = lCnt < rCnt ? 1 : rCnt < lCnt ? -1 : e.id % 2 === 0 ? 1 : -1;
              const squeezeSpd = 2.6 + Math.min(4.0, press * 0.8);
              desVx += perpX * squeezeDir * squeezeSpd;
              desVz += perpZ * squeezeDir * squeezeSpd;
            }
          }
        }

        const accel = (e.kind === 'swarm' ? 11.5 : e.kind === 'shield' ? 7.5 : 6.0) / Math.sqrt(e.mass);
        const blend = Math.min(1, accel * dt);
        e.moveVx += (desVx - e.moveVx) * blend;
        e.moveVz += (desVz - e.moveVz) * blend;

        const targetYaw = Math.atan2(dirPX, dirPZ);
        if (e.kind === 'swarm') {
          e.yaw = targetYaw;
        } else if (e.kind === 'shield') {
          const maxTurn = (e.shieldBroken ? 6.5 : 2.5) * dt;
          e.yaw = wrapAngle(e.yaw + Math.max(-maxTurn, Math.min(maxTurn, wrapAngle(targetYaw - e.yaw))));
        } else {
          e.yaw = wrapAngle(e.yaw + wrapAngle(targetYaw - e.yaw) * Math.min(1, dt * 4));
        }

        const stopDist = e.kind === 'swarm' ? 0.95 : e.kind === 'shield' ? 1.35 : 0;
        if (distP > stopDist) {
          const mv = world.resolveCircleMove(
            e.x,
            e.z,
            e.x + e.moveVx * dt,
            e.z + e.moveVz * dt,
            e.radius,
            this.moveOut
          );
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
          const stepRate = e.kind === 'swarm' ? 11 : e.kind === 'shield' ? (e.shieldBroken ? 10 : 7) : 5.5;
          e.walkPhase += dt * stepRate * speedMod;

          if (mv.hitWall) {
            e.moveVx *= 0.65;
            e.moveVz *= 0.65;
            // True Crowd Crush damage when pinned against a wall/column/monolith by high pressure!
            if (validCell && this.cellPressure[cellIdx] >= 5 && e.crushDmgTimer <= 0) {
              e.crushDmgTimer = 0.28;
              fx.spawnChips(e.x, 0.75, e.z, -dirPX, -dirPZ, 4, 0x9e2a28, 4.8, 0.85);
              this.applyDirectDamage(e, 9 + this.cellPressure[cellIdx] * 2.5, 0, 0, fx, cbs, true);
              if (e.bodyState !== 'ALIVE') continue;
            }
          }
        } else if (e.attackCd <= 0) {
          if (e.kind === 'swarm') {
            e.attackCd = 0.85;
            cbs.onPlayerDamaged(7, dirPX, dirPZ);
          } else if (e.kind === 'shield') {
            e.attackCd = 1.05;
            cbs.onPlayerDamaged(12, dirPX, dirPZ);
          }
        }

        if (e.kind === 'swarm' && validCell && this.cellCount[cellIdx] >= 6) {
          world.damagePropsInArea(e.x, e.z, 1.4, dirPX, dirPZ);
        }
        if (e.kind === 'ram') {
          e.ramTimer -= dt;
          if (distP <= 12.5 && e.ramTimer <= 0) {
            e.ramState = 'windup';
            e.ramTimer = 0.56;
          }
        }
      } else if (e.kind === 'ram') {
        if (e.ramState === 'stunned') {
          e.moveVx *= Math.max(0, 1 - dt * 8);
          e.moveVz *= Math.max(0, 1 - dt * 8);
          e.ramTimer -= dt;
          if (e.ramTimer <= 0) e.ramState = 'march';
        } else if (e.ramState === 'windup') {
          e.moveVx *= Math.max(0, 1 - dt * 10);
          e.moveVz *= Math.max(0, 1 - dt * 10);
          e.ramTimer -= dt;
          e.ramDirX = dirPX;
          e.ramDirZ = dirPZ;
          e.yaw = Math.atan2(dirPX, dirPZ);
          if (e.ramTimer <= 0) {
            e.ramState = 'charge';
            e.ramTimer = 0.9;
            e.ramHitPlayer = false;
            fx.spawnShockRing(e.x, e.z, 2.5, 0xff8c42, 0.24);
          }
        } else if (e.ramState === 'charge') {
          e.ramTimer -= dt;
          const cSpd = 14.2;
          e.moveVx = e.ramDirX * cSpd;
          e.moveVz = e.ramDirZ * cSpd;
          const mv = world.resolveCircleMove(
            e.x,
            e.z,
            e.x + e.ramDirX * cSpd * dt,
            e.z + e.ramDirZ * cSpd * dt,
            e.radius,
            this.moveOut
          );
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
          world.damagePropsInArea(e.x, e.z, 1.8, e.ramDirX, e.ramDirZ);
          world.pushDynamicFuelFromBody(e.x, e.z, e.radius + 0.25, e.ramDirX * cSpd, e.ramDirZ * cSpd, e.mass);

          if (mv.hitWall) {
            e.ramState = 'stunned';
            e.ramTimer = 2.0;
            e.moveVx = 0;
            e.moveVz = 0;
            if (mv.hitBox?.isPorticoColumn) world.stampPorticoChip(mv.hitBox, e.x, e.z);
            fx.spawnShockRing(e.x, e.z, 3.4, 0xd8c6a8, 0.28);
            fx.spawnChips(e.x, 1.1, e.z, -e.ramDirX, -e.ramDirZ, 12, 0xb8b2a8, 6.5, 1.1);
            cbs.onHeavyImpact(0.9, e.ramDirX, e.ramDirZ, 0.03);
            this.applyDirectDamage(e, 38, 0, 0, fx, cbs, true);
            if (e.bodyState !== 'ALIVE') continue;
          } else {
            if (!e.ramHitPlayer && Math.hypot(player.x - e.x, player.z - e.z) <= 1.35) {
              e.ramHitPlayer = true;
              cbs.onPlayerDamaged(22, e.ramDirX, e.ramDirZ);
            }
            if (e.ramTimer <= 0) {
              e.ramState = 'march';
              e.ramTimer = 2.2;
            }
          }
        }
      } else {
        // ARCHITEKTAS COLOSSUS: Crushes own swarm & benches, heavy dust footsteps, Phase 2 bulldozed monolith walls!
        if (e.bossPhase === 1 && e.hp <= e.maxHp * 0.5) {
          e.bossPhase = 2;
          cbs.onBossBanner('ARCHITEKTAS · 2 FAZĖ · JUDANČIOS SIENOS');
          const shattered = world.clearTemporaryWalls();
          for (const b of shattered) {
            fx.spawnShockRing(b.x, b.z, 4.2, 0xff9842, 0.35);
            fx.spawnChips(b.x, 1.2, b.z, 0, 1, 14, 0x9fb4c8, 7.8, 1.2);
          }
          e.bossWallTimer = 0.2;
        }

        e.yaw = Math.atan2(dirPX, dirPZ);
        const spd = e.bossSlamCharging ? 0.6 : e.bossPhase === 2 ? 3.8 : 2.7;
        if (distP > 2.8) {
          world.resolveCircleMove(e.x, e.z, e.x + dirPX * spd * dt, e.z + dirPZ * spd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;

          // Heavy Colossus Footsteps -> dust ring + cobblestone mark + directional camera thump!
          e.bossStepTimer -= dt;
          if (e.bossStepTimer <= 0) {
            e.bossStepTimer = e.bossPhase === 2 ? 0.42 : 0.58;
            fx.spawnShockRing(e.x, e.z, 2.3, 0xb8b2a6, 0.24);
            world.stampDecal(e.x, e.z, 0.9, 0.9, e.yaw, 0x2a2b2f, 0.02);
            cbs.onHeavyImpact(0.35, dirPX, dirPZ, 0);
          }
        }

        // Boss physically smashes benches/lamps & tramples his own swarm!
        world.damagePropsInArea(e.x, e.z, 2.4, dirPX, dirPZ);
        for (let k = 0; k < this.enemies.length; k++) {
          const o = this.enemies[k];
          if (o.id === e.id || o.bodyState !== 'ALIVE') continue;
          const odx = o.x - e.x;
          const odz = o.z - e.z;
          const minD = e.radius + o.radius + 0.45;
          const dSq = odx * odx + odz * odz;
          if (dSq > 0.001 && dSq < minD * minD) {
            const d = Math.sqrt(dSq);
            o.knockVx += (odx / d) * 16.0;
            o.knockVz += (odz / d) * 16.0;
            o.airVy = Math.max(o.airVy, 4.2);
            o.bowling = true;
            this.applyDirectDamage(o, 18, 0, 0, fx, cbs, true);
          }
        }

        // Phase 2: Bulldozes 2 massive moving monoliths toward the player to sandwich them!
        e.bossWallTimer -= dt;
        if (e.bossWallTimer <= 0) {
          world.clearTemporaryWalls();
          if (e.bossPhase === 2) {
            e.bossWallTimer = 7.2;
            const perpX = -dirPZ;
            const perpZ = dirPX;
            const horiz = Math.abs(dirPX) < 0.7;
            // Two flanking monoliths sweeping inward toward the player!
            for (const side of [-1, 1]) {
              const wx = player.x + perpX * side * 14.5;
              const wz = player.z + perpZ * side * 14.5;
              world.spawnTemporarySteelWall(
                wx,
                wz,
                horiz ? 0.65 : 3.4,
                horiz ? 3.4 : 0.65,
                3.0,
                true,
                -perpX * side * 2.1,
                -perpZ * side * 2.1
              );
              fx.spawnShockRing(wx, wz, 3.2, 0xff9842, 0.34);
            }
          } else {
            e.bossWallTimer = 9.0;
            const ang = Math.atan2(dirPX, dirPZ);
            for (let k = 0; k < 3; k++) {
              const wa = ang + (k / 3) * Math.PI * 2;
              const wx = e.x + Math.sin(wa) * 8.2;
              const wz = e.z + Math.cos(wa) * 8.2;
              const horiz = Math.abs(Math.sin(wa)) < 0.7;
              world.spawnTemporarySteelWall(wx, wz, horiz ? 2.4 : 0.45, horiz ? 0.45 : 2.4, 2.8);
              fx.spawnShockRing(wx, wz, 2.6, 0x8ac6e8, 0.3);
            }
          }
        }

        const slamR = e.bossPhase === 2 ? 6.4 : 5.4;
        if (e.bossSlamCharging) {
          e.bossSlamChargeTime += dt;
          const dur = e.bossPhase === 2 ? 0.65 : 0.78;
          const prog = Math.min(1, e.bossSlamChargeTime / dur);
          this.bossSlamGroup.visible = true;
          this.bossSlamGroup.position.set(e.bossSlamX, 0, e.bossSlamZ);
          this.bossSlamGroup.scale.setScalar(slamR);
          this.bossSlamFill.scale.setScalar(Math.max(0.05, prog));

          if (playerSliding && !player.dashChargedThisSlide) {
            if (Math.hypot(player.x - e.bossSlamX, player.z - e.bossSlamZ) <= slamR) {
              player.triggerOvercharge(fx);
            }
          }

          if (prog >= 1) {
            e.bossSlamCharging = false;
            this.bossSlamGroup.visible = false;
            e.bossSlamTimer = e.bossPhase === 2 ? 2.0 : 2.8;
            world.stampCrater(e.bossSlamX, e.bossSlamZ, slamR * 0.55);
            fx.spawnShockRing(e.bossSlamX, e.bossSlamZ, slamR, 0xff6b38, 0.34);
            fx.spawnChips(e.bossSlamX, 0.5, e.bossSlamZ, 0, 1, 20, 0xff9842, 9.2, 1.25);
            cbs.onHeavyImpact(1.45, player.x - e.bossSlamX, player.z - e.bossSlamZ, 0.042);
            const pd = Math.hypot(player.x - e.bossSlamX, player.z - e.bossSlamZ);
            if (pd <= slamR) {
              const inv = pd > 0.01 ? 1 / pd : 1;
              cbs.onPlayerDamaged(24, (player.x - e.bossSlamX) * inv, (player.z - e.bossSlamZ) * inv);
            }
          }
        } else {
          e.bossSlamTimer -= dt;
          if (e.bossSlamTimer <= 0 && distP <= 9.5) {
            e.bossSlamCharging = true;
            e.bossSlamChargeTime = 0;
            e.bossSlamX = player.x;
            e.bossSlamZ = player.z;
          }
        }

        e.bossPhalanxTimer -= dt;
        if (e.bossPhalanxTimer <= 0 && this.getLivingCount() < 260) {
          e.bossPhalanxTimer = e.bossPhase === 2 ? 6.5 : 9.0;
          this.spawnShieldPhalanx(
            e.x - dirPX * 3.5,
            e.z - dirPZ * 3.5,
            player.x,
            player.z,
            e.bossPhase === 2 ? 6 : 4,
            1.25,
            world
          );
        }
      }

      // O(1) Local 3x3 Spatial-Grid Crowd Separation & 5-Row DOMINO Cascade!
      if (validCell) {
        const isChargingRam = e.kind === 'ram' && e.ramState === 'charge';
        for (let dz = -1; dz <= 1; dz++) {
          const row = (gz + dz) * GRID_DIM;
          for (let dx = -1; dx <= 1; dx++) {
            let j = this.cellHead[row + gx + dx];
            while (j !== -1) {
              if (j > i) {
                const o = this.enemies[j];
                if (o && o.bodyState === 'ALIVE') {
                  const sdx = o.x - e.x;
                  const sdz = o.z - e.z;
                  const minD = e.radius + o.radius;
                  const dSq = sdx * sdx + sdz * sdz;
                  if (dSq > 0.0001 && dSq < minD * minD) {
                    const d = Math.sqrt(dSq);
                    const nx = sdx / d;
                    const nz = sdz / d;
                    const push = (minD - d) * 0.44;
                    e.x -= nx * push;
                    e.z -= nz * push;
                    o.x += nx * push;
                    o.z += nz * push;

                    if (isChargingRam && o.kind === 'swarm') {
                      o.knockVx += nx * 14;
                      o.knockVz += nz * 14;
                      o.bowling = true;
                      this.applyDirectDamage(o, 22, 0, 0, fx, cbs, true);
                    } else if (e.bowling && !o.bowling && o.kind !== 'boss' && e.dominoDepth > 0) {
                      const spd = Math.hypot(e.knockVx, e.knockVz);
                      if (spd > 5.5) {
                        o.knockVx += e.knockVx * dominoTransfer;
                        o.knockVz += e.knockVz * dominoTransfer;
                        o.bowling = true;
                        o.dominoDepth = Math.max(0, e.dominoDepth - 1);
                        e.knockVx *= 0.45;
                        e.knockVz *= 0.45;
                        e.bowling = false;
                        this.applyDirectDamage(o, dominoDmg, 0, 0, fx, cbs, true);
                      }
                    } else if (o.bowling && !e.bowling && e.kind !== 'boss' && o.dominoDepth > 0) {
                      const spd = Math.hypot(o.knockVx, o.knockVz);
                      if (spd > 5.5) {
                        e.knockVx += o.knockVx * dominoTransfer;
                        e.knockVz += o.knockVz * dominoTransfer;
                        e.bowling = true;
                        e.dominoDepth = Math.max(0, o.dominoDepth - 1);
                        o.knockVx *= 0.45;
                        o.knockVz *= 0.45;
                        o.bowling = false;
                        this.applyDirectDamage(e, dominoDmg, 0, 0, fx, cbs, true);
                      }
                    }
                  }
                }
              }
              j = this.nextInCell[j];
            }
          }
        }
      }
    }

    if (wallSlamSwarmCount >= 4) {
      cbs.onHeavyImpact(
        Math.min(1.1, 0.55 + wallSlamSwarmCount * 0.06),
        wallSlamDirX,
        wallSlamDirZ,
        wallSlamSwarmCount >= 6 ? 0.032 : 0
      );
    }

    // 4. Batch-write InstancedMesh buffers (ALIVE + sliding ragdolls + low CORPSE_PILE mounds)
    let swIdx = 0;
    let ramIdx = 0;
    let shIdx = 0;
    this.shieldCounts.fill(0);
    let bossVisible = false;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      const isAlive = e.bodyState === 'ALIVE';
      const isSlide = e.bodyState === 'CORPSE_SLIDE';
      const isPile = e.bodyState === 'CORPSE_PILE';
      const hitPop = isAlive && e.hitFlash > 0 ? 1.16 : 1.0;

      if (e.kind === 'boss') {
        if (!isAlive) continue;
        bossVisible = true;
        this.bossGroup.visible = true;
        this.bossGroup.position.set(e.x, 0, e.z);
        this.bossGroup.rotation.y = e.yaw;
        this.bossGroup.scale.setScalar(e.hitFlash > 0 ? 1.04 : 1.0);
        this.bossHalo.rotation.z += dt * (e.bossPhase === 2 ? 3.8 : 1.8);
        this.bossBodyMat.emissive.setHex(e.hitFlash > 0 ? 0xffffff : 0x0c0f14);
        this.bossCoreMat.color.setHex(e.bossPhase === 2 ? 0xff4c24 : 0xff9838);
        continue;
      }

      if (e.kind === 'ram') {
        if (ramIdx >= MAX_RAM_INST) continue;
        if (isAlive && shIdx < MAX_SHIELD_INST + MAX_RAM_INST) {
          this.tmpPos.set(e.x, 0.025, e.z);
          this.tmpQuat.identity();
          this.tmpScale.setScalar(1.65);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          this.eliteShadowMesh.setMatrixAt(shIdx++, this.tmpMat);
        }
        const bob = isAlive ? Math.abs(Math.sin(e.walkPhase)) * 0.06 : 0;
        const lift = isAlive ? e.pileLiftY : 0;
        const lean = isPile ? -1.45 : isSlide ? -1.1 : e.ramState === 'charge' ? 0.34 : e.ramState === 'windup' ? -0.18 : 0;
        const yPos = isPile ? 0.28 : isSlide ? 0.42 + e.airY : 0.98 + bob + e.airY + lift;
        const pScale = isPile ? Math.min(1, e.stateTimer / 0.8) : 1.0;

        this.tmpPos.set(e.x, yPos, e.z);
        this.tmpEuler.set(lean, e.yaw, 0);
        this.tmpQuat.setFromEuler(this.tmpEuler);
        this.tmpScale.set(hitPop * pScale, (isPile ? 0.5 : 1.0) * hitPop * pScale, hitPop * pScale);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.ramBodyMesh.setMatrixAt(ramIdx, this.tmpMat);

        const col = isPile
          ? 0x3b2d2a
          : e.hitFlash > 0
            ? 0xffffff
            : e.ramState === 'windup' || e.ramState === 'charge'
              ? 0xff6b38
              : e.ramState === 'stunned'
                ? 0x627080
                : 0xd46a34;
        this.ramBodyMesh.setColorAt(ramIdx, this.tmpColor.setHex(col));

        this.tmpPos.set(e.x, isPile ? 0.35 : 1.84 + bob + e.airY + lift, e.z);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.ramHeadMesh.setMatrixAt(ramIdx, this.tmpMat);
        this.ramHeadMesh.setColorAt(ramIdx, this.tmpColor.setHex(isPile ? 0x2a2422 : e.hitFlash > 0 ? 0xffffff : 0x262930));
        ramIdx++;
        continue;
      }

      if (swIdx >= MAX_SWARM_INST + MAX_SHIELD_INST) continue;
      const isShield = e.kind === 'shield';
      if (isShield && isAlive && shIdx < MAX_SHIELD_INST + MAX_RAM_INST) {
        this.tmpPos.set(e.x, 0.025, e.z);
        this.tmpQuat.identity();
        this.tmpScale.setScalar(1.0);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.eliteShadowMesh.setMatrixAt(shIdx++, this.tmpMat);
      }

      const bob = isAlive ? Math.abs(Math.sin(e.walkPhase)) * 0.06 : 0;
      const lift = isAlive ? e.pileLiftY : 0;
      const bodyTilt = isPile ? -1.48 : isSlide ? -1.18 : e.bowling ? -0.48 : isShield ? 0.06 : 0.16;
      const yPos = isPile ? 0.16 : isSlide ? 0.34 + e.airY : 0.7 + bob + e.airY + lift;
      const fade = isPile ? Math.min(1, e.stateTimer / 0.7) : 1.0;

      this.tmpPos.set(e.x, yPos, e.z);
      this.tmpEuler.set(bodyTilt, e.yaw, 0);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.set(
        (isShield ? 1.15 : 1.0) * hitPop * fade,
        (isPile ? 0.55 : 1.0) * hitPop * fade,
        (isShield ? 1.1 : 1.0) * hitPop * fade
      );
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.swarmBodyMesh.setMatrixAt(swIdx, this.tmpMat);

      const bCol = isPile
        ? 0x452424
        : isSlide
          ? 0x8a2c28
          : e.hitFlash > 0
            ? 0xffffff
            : isShield
              ? 0x2d4863
              : 0xc43c36;
      this.swarmBodyMesh.setColorAt(swIdx, this.tmpColor.setHex(bCol));

      // Hide head on settled flat piles for cleaner silhouette
      this.tmpPos.set(e.x, isPile ? -5 : isSlide ? 0.45 + e.airY : 1.3 + bob + e.airY + lift, e.z);
      this.tmpScale.setScalar(isPile ? 0.01 : hitPop);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.swarmHeadMesh.setMatrixAt(swIdx, this.tmpMat);
      this.swarmHeadMesh.setColorAt(swIdx, this.tmpColor.setHex(e.hitFlash > 0 ? 0xffffff : 0xefe2d0));
      swIdx++;

      if (isShield && isAlive && !e.shieldBroken && e.shieldStage >= 0 && e.shieldStage <= 3) {
        const st = e.shieldStage as 0 | 1 | 2 | 3;
        const idx = this.shieldCounts[st];
        if (idx < MAX_SHIELD_INST) {
          const fwdX = Math.sin(e.yaw);
          const fwdZ = Math.cos(e.yaw);
          const reach = 0.46 - e.shieldRecoil * 0.14;
          this.tmpPos.set(e.x + fwdX * reach, 0.84 + bob + e.airY + lift, e.z + fwdZ * reach);
          this.tmpEuler.set(0, e.yaw + 0.18, Math.sin(e.shieldRecoil * 14) * 0.12);
          this.tmpQuat.setFromEuler(this.tmpEuler);
          this.tmpScale.set(1, 1, 1);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          this.shieldStageMeshes[st].setMatrixAt(idx, this.tmpMat);
          this.shieldCounts[st]++;
        }
      }
    }

    if (!bossVisible) {
      this.bossGroup.visible = false;
      this.bossSlamGroup.visible = false;
    }

    this.eliteShadowMesh.count = shIdx;
    this.eliteShadowMesh.instanceMatrix.needsUpdate = true;

    this.swarmBodyMesh.count = swIdx;
    this.swarmBodyMesh.instanceMatrix.needsUpdate = true;
    if (this.swarmBodyMesh.instanceColor) this.swarmBodyMesh.instanceColor.needsUpdate = true;

    this.swarmHeadMesh.count = swIdx;
    this.swarmHeadMesh.instanceMatrix.needsUpdate = true;
    if (this.swarmHeadMesh.instanceColor) this.swarmHeadMesh.instanceColor.needsUpdate = true;

    this.ramBodyMesh.count = ramIdx;
    this.ramBodyMesh.instanceMatrix.needsUpdate = true;
    if (this.ramBodyMesh.instanceColor) this.ramBodyMesh.instanceColor.needsUpdate = true;

    this.ramHeadMesh.count = ramIdx;
    this.ramHeadMesh.instanceMatrix.needsUpdate = true;
    if (this.ramHeadMesh.instanceColor) this.ramHeadMesh.instanceColor.needsUpdate = true;

    for (let st = 0; st < 4; st++) {
      this.shieldStageMeshes[st].count = this.shieldCounts[st];
      this.shieldStageMeshes[st].instanceMatrix.needsUpdate = true;
    }
  }
}
