# physicsEnemies.ts — Pilnas Kodas su Subalansuotu Sunkumu ir Spitter Priešais

import * as THREE from 'three';import {
  Bullet,
  EnemyHitCandidate,
  PhysicsFx,
  PhysicsPlayer
} from './physicsCombat';import { PhysicsWorld } from './physicsWorld';
export type HordeEnemyKind = 'swarm' | 'shield' | 'ram' | 'spitter' | 'boss';export type BodyState = 'ALIVE' | 'CORPSE_SLIDE' | 'CORPSE_PILE';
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
interface EnemyProjectile {
  active: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  damage: number;
  life: number;
  maxLife: number;
}
export interface EnemyCallbacks {
  onPlayerDamaged: (dmg: number, dirX: number, dirZ: number) => void;
  onEnemyKilled: (enemy: HordeEnemy, viaPhysics: boolean) => void;
  onBossBanner: (text: string) => void;
  onHeavyImpact: (strength: number, dirX: number, dirZ: number, hitstopSec: number) => void;
}
const MAX_SWARM_INST = 2800;const MAX_SHIELD_INST = 280;const MAX_RAM_INST = 48;const MAX_SPITTER_INST = 140;const MAX_ENEMY_PROJ = 160;const MAX_TOTAL_ENEMIES = MAX_SWARM_INST + MAX_SHIELD_INST + MAX_RAM_INST + MAX_SPITTER_INST + 8;
// 1.0m x 1.0m Hydrodynamic Spatial Hash Grid (96x96m centered on player, ZERO GC!)const GRID_DIM = 96;const GRID_HALF = GRID_DIM >> 1;const GRID_CELL_SIZE = 1.0;const GRID_CELLS = GRID_DIM * GRID_DIM;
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

  // Ranged Spitter Projectiles (1 InstancedMesh draw call)
  private readonly enemyProjs: EnemyProjectile[] = [];
  private readonly enemyProjMesh: THREE.InstancedMesh;
  private prevProjCount = 0;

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

    this.eliteShadowMesh = makeInst(shGeo, shMat, MAX_SHIELD_INST + MAX_RAM_INST + MAX_SPITTER_INST, false);
    this.swarmBodyMesh = makeInst(
      new THREE.BoxGeometry(0.46, 0.96, 0.32),
      bodyMat,
      MAX_SWARM_INST + MAX_SHIELD_INST + MAX_SPITTER_INST,
      false
    );
    this.swarmHeadMesh = makeInst(
      new THREE.BoxGeometry(0.26, 0.26, 0.26),
      headMat,
      MAX_SWARM_INST + MAX_SHIELD_INST + MAX_SPITTER_INST,
      false
    );

    this.shieldStageMeshes = [
      makeInst(createShieldStageGeometry(0), shieldMat, MAX_SHIELD_INST, true),
      makeInst(createShieldStageGeometry(1), shieldMat, MAX_SHIELD_INST, true),
      makeInst(createShieldStageGeometry(2), shieldMat, MAX_SHIELD_INST, false),
      makeInst(createShieldStageGeometry(3), shieldMat, MAX_SHIELD_INST, false)
    ];

    this.ramBodyMesh = makeInst(new THREE.BoxGeometry(1.04, 1.45, 0.78), bodyMat, MAX_RAM_INST, true);
    this.ramHeadMesh = makeInst(new THREE.BoxGeometry(0.44, 0.38, 0.4), headMat, MAX_RAM_INST, false);

    // Acid / Plasma Spitter Projectiles
    const projGeo = new THREE.OctahedronGeometry(0.22, 0);
    const projMat = new THREE.MeshBasicMaterial({ color: 0x7eff6e });
    this.enemyProjMesh = makeInst(projGeo, projMat, MAX_ENEMY_PROJ, false);
    for (let i = 0; i < MAX_ENEMY_PROJ; i++) {
      this.enemyProjs.push({ active: false, x: 0, z: 0, vx: 0, vz: 0, damage: 14, life: 0, maxLife: 2.6 });
    }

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
    for (const p of this.enemyProjs) p.active = false;
    this.enemyProjMesh.count = 0;
    this.prevProjCount = 0;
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

  private spawnEnemyProjectile(x: number, z: number, dirX: number, dirZ: number, speed: number, damage: number): void {
    const slot = this.enemyProjs.find((p) => !p.active) ?? this.enemyProjs[0];
    slot.active = true;
    slot.x = x;
    slot.z = z;
    slot.vx = dirX * speed;
    slot.vz = dirZ * speed;
    slot.damage = damage;
    slot.life = 0;
    slot.maxLife = 2.6;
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

  /**
   * Tougher early-game HP and heavier elite mass so upgrades feel genuinely impactful!
   */
  spawn(kind: HordeEnemyKind, x: number, z: number, diffMul = 1.0): HordeEnemy | null {
    if (this.enemies.length >= MAX_TOTAL_ENEMIES - 1) return null;
    const id = this.nextId++;
    let maxHp = Math.round(40 * diffMul); // Takes 3 shots with starter 15-DMG Pistol
    let radius = 0.39;
    let mass = 1.15;
    let shieldMaxHp = 0;

    if (kind === 'spitter') {
      maxHp = Math.round(52 * diffMul);
      radius = 0.44;
      mass = 1.3;
    } else if (kind === 'shield') {
      maxHp = Math.round(95 * diffMul);
      shieldMaxHp = Math.round(175 * diffMul); // Heavy frontal barrier until Shield Break / Heavy Caliber
      radius = 0.52;
      mass = 2.6;
    } else if (kind === 'ram') {
      maxHp = Math.round(340 * diffMul);
      radius = 0.82;
      mass = 6.8; // Resists small corpse bowling impacts
    } else if (kind === 'boss') {
      maxHp = Math.round(2200 * diffMul);
      radius = 1.35;
      mass = 22.0;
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
      attackCd: kind === 'spitter' ? 1.4 + Math.random() * 1.0 : 0.4 + Math.random() * 0.6,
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
          this.spawn(b === 2 && Math.random() < 0.35 ? 'spitter' : 'swarm', bx, bz, diffMul);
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
      const kind: HordeEnemyKind = i % 11 === 0 ? 'spitter' : 'swarm';
      this.spawn(kind, sx, sz, diffMul);
    }
  }

  applyKineticBlast(player: PhysicsPlayer, fx: PhysicsFx, cbs: EnemyCallbacks, powerMul: number): number {
    const dirX = Math.sin(player.yaw);
    const dirZ = Math.cos(player.yaw);
    const range = 8.5 + (powerMul - 1) * 3.2;
    const cosHalf = 0.45;
    const kbMul = (1 + player.getRank('knockback') * 0.25) * powerMul;
    const shieldMul = 1 + player.getRank('shield_break') * 0.45;
    const dominoMax = 1 + player.getRank('domino');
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
      const launchSpd = ((21.0 * kbMul) / Math.max(1, e.mass * 0.78)) * fall;
      e.knockVx += nx * launchSpd;
      e.knockVz += nz * launchSpd;
      if (e.kind !== 'boss') {
        e.bowling = true;
        e.dominoDepth = Math.max(e.dominoDepth, dominoMax);
        e.airVy = Math.max(e.airVy, (5.0 + Math.random() * 2.2) * fall * powerMul);
      }
      e.hitFlash = 0.1;

      if (e.kind === 'shield' && !e.shieldBroken) {
        this.damageShield(e, 55 * shieldMul * powerMul, e.x, e.z, nx, nz, fx);
      } else if (e.kind === 'ram' && e.ramState === 'windup') {
        e.ramState = 'stunned';
        e.ramTimer = 1.8;
      }

      this.applyDirectDamage(e, 24 * powerMul * fall, 0, 0, fx, cbs, true);
    }
    return hits;
  }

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

    const shieldMul = 1 + player.getRank('shield_break') * 0.45;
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
        if (e.kind !== 'boss') {
          const carryDist = Math.min(8.0, Math.max(2.0, length - proj - 2.0));
          const tx = e.x + dirX * carryDist;
          const tz = e.z + dirZ * carryDist;
          const mv = world.resolveCircleMove(e.x, e.z, tx, tz, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
          e.bowling = true;
          e.dominoDepth = Math.max(e.dominoDepth, 2 + player.getRank('domino'));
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
        const shieldMul = 1 + player.getRank('shield_break') * 0.45;
        const shattered = this.damageShield(
          e,
          bullet.damage * (bullet.isOvercharged ? 1.8 : 1.0) * shieldMul,
          hitX,
          hitZ,
          dirX,
          dirZ,
          fx
        );
        e.knockVx += (dirX * bullet.knockback * 0.42) / e.mass;
        e.knockVz += (dirZ * bullet.knockback * 0.42) / e.mass;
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

    const kbMul = 1 + player.getRank('knockback') * 0.25;
    const impSpd = (bullet.knockback * kbMul) / e.mass;
    const impX = dirX * impSpd;
    const impZ = dirZ * impSpd;
    if (impSpd >= 5.2 && e.kind !== 'boss') {
      e.bowling = true;
      e.dominoDepth = Math.max(e.dominoDepth, 1 + player.getRank('domino'));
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

      e.bodyState = 'CORPSE_SLIDE';
      e.stateTimer = 0.36;
      const curSpd = Math.hypot(e.knockVx, e.knockVz);
      if (curSpd >= 5.2) {
        e.bowling = true;
      } else {
        // Modest knockback on starter pistol: body drops naturally without bowling half the screen
        const bx = curSpd > 0.1 ? e.knockVx / curSpd : -Math.sin(e.yaw);
        const bz = curSpd > 0.1 ? e.knockVz / curSpd : -Math.cos(e.yaw);
        e.knockVx = bx * 4.5;
        e.knockVz = bz * 4.5;
        e.bowling = false;
      }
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
    const shieldMul = player ? 1 + player.getRank('shield_break') * 0.45 : 1.0;
    const dominoMax = player ? 1 + player.getRank('domino') : 1;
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
      const pushSpd = (force * fall) / Math.max(1, e.mass * 0.78);
      if (e.kind !== 'boss') {
        e.bowling = true;
        e.dominoDepth = Math.max(e.dominoDepth, dominoMax);
        if (airLift > 0) e.airVy = Math.max(e.airVy, airLift * fall);
      }
      if (e.kind === 'shield' && !e.shieldBroken) {
        this.damageShield(e, damage * 1.3 * shieldMul * fall, e.x, e.z, nx, nz, fx);
      }
      if (this.applyDirectDamage(e, damage * fall, nx * pushSpd, nz * pushSpd, fx, cbs, true)) {
        kills++;
      }
    }
    return kills;
  }

  update(
    dt: number,
    player: PhysicsPlayer,
    world: PhysicsWorld,
    fx: PhysicsFx,
    cbs: EnemyCallbacks
  ): void {
    this.rebuildSpatialGrid(player.x, player.z);

    // 1. Update Ranged Spitter Projectiles (blocked by Vilnius columns & concrete cover!)
    let activeProjs = 0;
    for (let i = 0; i < this.enemyProjs.length; i++) {
      const p = this.enemyProjs[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }

      const spd = Math.hypot(p.vx, p.vz);
      const dirX = p.vx / (spd || 1);
      const dirZ = p.vz / (spd || 1);
      const step = spd * dt;

      const hitWall = world.raycastBoxes(p.x, p.z, dirX, dirZ, step, -1);
      if (hitWall) {
        if (hitWall.box.isPorticoColumn) world.stampPorticoChip(hitWall.box, hitWall.x, hitWall.z);
        fx.spawnChips(hitWall.x, 1.0, hitWall.z, hitWall.nx, hitWall.nz, 5, 0x7eff6e, 4.8, 0.8);
        p.active = false;
        continue;
      }

      p.x += p.vx * dt;
      p.z += p.vz * dt;

      const pdx = player.x - p.x;
      const pdz = player.z - p.z;
      const hitR = player.radius + 0.22;
      if (pdx * pdx + pdz * pdz <= hitR * hitR) {
        p.active = false;
        fx.spawnChips(p.x, 1.05, p.z, dirX, dirZ, 7, 0x7eff6e, 5.5, 0.9);
        cbs.onPlayerDamaged(p.damage, dirX, dirZ);
        continue;
      }

      this.tmpPos.set(p.x, 1.05, p.z);
      this.tmpEuler.set(p.life * 6, p.life * 8, 0);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.setScalar(1);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.enemyProjMesh.setMatrixAt(activeProjs, this.tmpMat);
      activeProjs++;
    }
    this.enemyProjMesh.count = activeProjs;
    if (activeProjs > 0 || this.prevProjCount > 0) {
      this.enemyProjMesh.instanceMatrix.needsUpdate = true;
    }
    this.prevProjCount = activeProjs;

    // 2. Update Enemies & Corpse Ragdoll Physics
    const wallKnockRank = player.getRank('knockback');
    let swarmIdx = 0;
    let ramIdx = 0;
    let shadowIdx = 0;
    const sCounts = [0, 0, 0, 0];

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.shieldRecoil > 0) e.shieldRecoil = Math.max(0, e.shieldRecoil - dt * 5);

      // Despawn very far stragglers
      if (Math.hypot(e.x - player.x, e.z - player.z) > 68 && e.kind !== 'boss') {
        this.enemyById.delete(e.id);
        this.enemies.splice(i, 1);
        continue;
      }

      if (e.bodyState === 'CORPSE_PILE') {
        e.stateTimer += dt;
        if (e.stateTimer > 14.0) {
          this.enemyById.delete(e.id);
          this.enemies.splice(i, 1);
          continue;
        }
      } else if (e.bodyState === 'CORPSE_SLIDE') {
        e.stateTimer -= dt;
        const spd = Math.hypot(e.knockVx, e.knockVz);
        if (spd > 0.2) {
          const tx = e.x + e.knockVx * dt;
          const tz = e.z + e.knockVz * dt;
          const mv = world.resolveCircleMove(e.x, e.z, tx, tz, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;

          if (mv.hitWall) {
            if (wallKnockRank > 0 && e.bowling && spd > 6.5) {
              fx.spawnShockRing(e.x, e.z, 2.4 + wallKnockRank * 0.4, 0xff8c42, 0.22);
              this.applyExplosion(e.x, e.z, 2.4 + wallKnockRank * 0.4, 14, 24 * wallKnockRank, fx, cbs, player);
            }
            e.knockVx *= -0.25;
            e.knockVz *= -0.25;
            e.bowling = false;
          } else {
            world.pushDynamicFuelFromBody(e.x, e.z, e.radius, e.knockVx, e.knockVz, e.mass);
            if (e.bowling && e.dominoDepth > 0 && spd > 5.0) {
              this.propagateDomino(e, fx, cbs);
            }
          }
          const drag = Math.max(0, 1 - dt * 6.5);
          e.knockVx *= drag;
          e.knockVz *= drag;
        }

        if (e.stateTimer <= 0 || spd <= 0.45) {
          e.bodyState = 'CORPSE_PILE';
          e.stateTimer = 0;
          e.bowling = false;
          world.stampDecal(e.x, e.z, 0.72, 0.92, e.yaw, 0x4a1818, 0.022);
        }
      } else {
        // ALIVE ENEMY LOGIC
        const toPx = player.x - e.x;
        const toPz = player.z - e.z;
        const distP = Math.hypot(toPx, toPz) || 0.01;
        const dirPx = toPx / distP;
        const dirPz = toPz / distP;

        if (e.airY > 0 || e.airVy !== 0) {
          e.airVy -= 19.5 * dt;
          e.airY += e.airVy * dt;
          if (e.airY <= 0) {
            e.airY = 0;
            e.airVy = 0;
          }
        }

        // Apply active knockback velocity
        const kSpd = Math.hypot(e.knockVx, e.knockVz);
        if (kSpd > 0.15) {
          const kx = e.x + e.knockVx * dt;
          const kz = e.z + e.knockVz * dt;
          const kmv = world.resolveCircleMove(e.x, e.z, kx, kz, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
          if (kmv.hitWall) {
            if (wallKnockRank > 0 && e.bowling && kSpd > 7.5 && e.kind !== 'boss') {
              this.applyDirectDamage(e, 28 * wallKnockRank, 0, 0, fx, cbs, true);
              fx.spawnChips(e.x, 1.0, e.z, -e.knockVx, -e.knockVz, 7, 0xff9e42, 6.0, 0.95);
            }
            e.knockVx = 0;
            e.knockVz = 0;
            e.bowling = false;
          } else if (e.bowling && e.dominoDepth > 0 && kSpd > 5.2) {
            this.propagateDomino(e, fx, cbs);
          }
          const kDrag = Math.max(0, 1 - dt * 7.8);
          e.knockVx *= kDrag;
          e.knockVz *= kDrag;
          if (kSpd < 4.5) e.bowling = false;
        }

        // Archetype AI Movement & Attacks
        if (e.kind === 'boss') {
          this.updateBoss(dt, e, player, dirPx, dirPz, distP, world, fx, cbs);
        } else if (e.kind === 'ram') {
          this.updateRam(dt, e, player, dirPx, dirPz, distP, world, fx, cbs);
        } else if (e.kind === 'spitter') {
          e.yaw = wrapAngle(Math.atan2(dirPx, dirPz));
          const preferredDist = 14.5;
          let moveSpd = 0;
          if (distP > preferredDist + 1.5) moveSpd = 3.1;
          else if (distP < preferredDist - 2.5) moveSpd = -2.4;

          if (moveSpd !== 0) {
            e.walkPhase += dt * 7.5;
            const mx = e.x + dirPx * moveSpd * dt;
            const mz = e.z + dirPz * moveSpd * dt;
            world.resolveCircleMove(e.x, e.z, mx, mz, e.radius, this.moveOut);
            e.x = this.moveOut.x;
            e.z = this.moveOut.z;
          }

          e.attackCd -= dt;
          if (e.attackCd <= 0 && distP < 24) {
            e.attackCd = 2.6 + Math.random() * 0.7;
            this.spawnEnemyProjectile(e.x + dirPx * 0.6, e.z + dirPz * 0.6, dirPx, dirPz, 13.5, 16);
            fx.spawnChips(e.x + dirPx * 0.6, 1.2, e.z + dirPz * 0.6, dirPx, dirPz, 4, 0x7eff6e, 3.8, 0.75);
          }
        } else {
          // Swarm & Shield march with local spatial grid separation
          const baseSpd = e.kind === 'shield' ? 2.55 : 3.55;
          const turnRate = e.kind === 'shield' ? 3.2 : 8.5;
          const targetYaw = Math.atan2(dirPx, dirPz);
          e.yaw = wrapAngle(e.yaw + wrapAngle(targetYaw - e.yaw) * Math.min(1, dt * turnRate));

          let sepX = 0;
          let sepZ = 0;
          const gx = Math.floor((e.x - this.gridOriginX) / GRID_CELL_SIZE) + GRID_HALF;
          const gz = Math.floor((e.z - this.gridOriginZ) / GRID_CELL_SIZE) + GRID_HALF;
          if (gx >= 1 && gx < GRID_DIM - 1 && gz >= 1 && gz < GRID_DIM - 1) {
            const idx = gz * GRID_DIM + gx;
            const press = this.cellPressure[idx];
            if (press > 0) {
              sepX += (Math.random() - 0.5) * press * 0.65;
              sepZ += (Math.random() - 0.5) * press * 0.65;
            }
          }

          e.moveVx = Math.sin(e.yaw) * baseSpd + sepX;
          e.moveVz = Math.cos(e.yaw) * baseSpd + sepZ;
          e.walkPhase += dt * (baseSpd * 2.6);

          const mx = e.x + e.moveVx * dt;
          const mz = e.z + e.moveVz * dt;
          world.resolveCircleMove(e.x, e.z, mx, mz, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;

          if (e.attackCd > 0) e.attackCd -= dt;
          const reach = e.radius + player.radius + 0.25;
          if (distP <= reach && e.attackCd <= 0) {
            e.attackCd = 0.85;
            cbs.onPlayerDamaged(e.kind === 'shield' ? 18 : 12, dirPx, dirPz);
          }
        }
      }

      // Render Instance Transforms
      if (e.kind === 'boss') {
        this.bossGroup.visible = e.bodyState === 'ALIVE';
        this.bossGroup.position.set(e.x, 0, e.z);
        this.bossGroup.rotation.y = e.yaw;
        this.bossHalo.rotation.z += dt * 1.4;
        continue;
      }

      const isDead = e.bodyState !== 'ALIVE';
      const bob = isDead ? 0 : Math.abs(Math.sin(e.walkPhase)) * 0.08;

      if (e.kind === 'ram') {
        this.tmpPos.set(e.x, (isDead ? 0.35 : 0.72 + bob) + e.airY, e.z);
        this.tmpEuler.set(isDead ? Math.PI * 0.5 : 0, e.yaw, 0);
        this.tmpQuat.setFromEuler(this.tmpEuler);
        this.tmpScale.setScalar(1);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.ramBodyMesh.setMatrixAt(ramIdx, this.tmpMat);
        this.ramBodyMesh.setColorAt(
          ramIdx,
          this.tmpColor.setHex(e.hitFlash > 0 ? 0xffffff : e.ramState === 'windup' ? 0xff7838 : 0x5c3632)
        );

        this.tmpPos.set(e.x + Math.sin(e.yaw) * 0.28, (isDead ? 0.25 : 1.56 + bob) + e.airY, e.z + Math.cos(e.yaw) * 0.28);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.ramHeadMesh.setMatrixAt(ramIdx, this.tmpMat);
        this.ramHeadMesh.setColorAt(ramIdx, this.tmpColor.setHex(e.hitFlash > 0 ? 0xffffff : 0xd49c46));
        ramIdx++;

        if (!isDead) {
          this.tmpPos.set(e.x, 0.03, e.z);
          this.tmpEuler.set(0, 0, 0);
          this.tmpQuat.setFromEuler(this.tmpEuler);
          this.tmpScale.setScalar(1.55);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          this.eliteShadowMesh.setMatrixAt(shadowIdx++, this.tmpMat);
        }
        continue;
      }

      // Swarm, Shield & Spitter humanoid mesh
      this.tmpPos.set(e.x, (isDead ? 0.18 : 0.48 + bob) + e.airY, e.z);
      this.tmpEuler.set(isDead ? Math.PI * 0.5 : 0, e.yaw, 0);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.setScalar(e.kind === 'shield' ? 1.12 : 1.0);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.swarmBodyMesh.setMatrixAt(swarmIdx, this.tmpMat);

      let bodyHex = 0x586256;
      if (e.hitFlash > 0) bodyHex = 0xffffff;
      else if (isDead) bodyHex = 0x3b2c2c;
      else if (e.kind === 'shield') bodyHex = 0x3c4d63;
      else if (e.kind === 'spitter') bodyHex = 0x3e6b44;
      this.swarmBodyMesh.setColorAt(swarmIdx, this.tmpColor.setHex(bodyHex));

      this.tmpPos.set(e.x, (isDead ? 0.16 : 1.1 + bob) + e.airY, e.z);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.swarmHeadMesh.setMatrixAt(swarmIdx, this.tmpMat);
      this.swarmHeadMesh.setColorAt(
        swarmIdx,
        this.tmpColor.setHex(e.hitFlash > 0 ? 0xffffff : e.kind === 'spitter' ? 0x8cff7a : 0x8f9c88)
      );
      swarmIdx++;

      if (!isDead && (e.kind === 'shield' || e.kind === 'spitter')) {
        this.tmpPos.set(e.x, 0.03, e.z);
        this.tmpEuler.set(0, 0, 0);
        this.tmpQuat.setFromEuler(this.tmpEuler);
        this.tmpScale.setScalar(1.0);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.eliteShadowMesh.setMatrixAt(shadowIdx++, this.tmpMat);
      }

      if (!isDead && e.kind === 'shield' && !e.shieldBroken && e.shieldStage >= 0 && e.shieldStage <= 3) {
        const st = e.shieldStage as 0 | 1 | 2 | 3;
        const off = 0.44 - e.shieldRecoil * 0.12;
        this.tmpPos.set(e.x + Math.sin(e.yaw) * off, 0.68 + bob + e.airY, e.z + Math.cos(e.yaw) * off);
        this.tmpEuler.set(0, e.yaw, 0);
        this.tmpQuat.setFromEuler(this.tmpEuler);
        this.tmpScale.setScalar(1.0);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        const sIdx = sCounts[st]++;
        this.shieldStageMeshes[st].setMatrixAt(sIdx, this.tmpMat);
      }
    }

    this.swarmBodyMesh.count = swarmIdx;
    this.swarmHeadMesh.count = swarmIdx;
    this.ramBodyMesh.count = ramIdx;
    this.ramHeadMesh.count = ramIdx;
    this.eliteShadowMesh.count = shadowIdx;

    if (swarmIdx > 0) {
      this.swarmBodyMesh.instanceMatrix.needsUpdate = true;
      this.swarmHeadMesh.instanceMatrix.needsUpdate = true;
      if (this.swarmBodyMesh.instanceColor) this.swarmBodyMesh.instanceColor.needsUpdate = true;
      if (this.swarmHeadMesh.instanceColor) this.swarmHeadMesh.instanceColor.needsUpdate = true;
    }
    if (ramIdx > 0) {
      this.ramBodyMesh.instanceMatrix.needsUpdate = true;
      this.ramHeadMesh.instanceMatrix.needsUpdate = true;
      if (this.ramBodyMesh.instanceColor) this.ramBodyMesh.instanceColor.needsUpdate = true;
      if (this.ramHeadMesh.instanceColor) this.ramHeadMesh.instanceColor.needsUpdate = true;
    }
    if (shadowIdx > 0) this.eliteShadowMesh.instanceMatrix.needsUpdate = true;

    for (let st = 0; st < 4; st++) {
      this.shieldStageMeshes[st].count = sCounts[st];
      if (sCounts[st] > 0) this.shieldStageMeshes[st].instanceMatrix.needsUpdate = true;
    }
  }

  private propagateDomino(source: HordeEnemy, fx: PhysicsFx, cbs: EnemyCallbacks): void {
    const gx = Math.floor((source.x - this.gridOriginX) / GRID_CELL_SIZE) + GRID_HALF;
    const gz = Math.floor((source.z - this.gridOriginZ) / GRID_CELL_SIZE) + GRID_HALF;
    if (gx < 1 || gx >= GRID_DIM - 1 || gz < 1 || gz >= GRID_DIM - 1) return;

    for (let dz = -1; dz <= 1; dz++) {
      const row = (gz + dz) * GRID_DIM;
      for (let dx = -1; dx <= 1; dx++) {
        let idx = this.cellHead[row + gx + dx];
        while (idx !== -1) {
          const other = this.enemies[idx];
          if (other && other.id !== source.id && other.bodyState === 'ALIVE' && other.kind !== 'boss') {
            const minD = source.radius + other.radius + 0.08;
            const ddx = other.x - source.x;
            const ddz = other.z - source.z;
            if (ddx * ddx + ddz * ddz < minD * minD) {
              // Heavy enemies (like Ram) absorb light corpse impacts unless hit by a heavy body
              if (other.mass > source.mass * 2.2) {
                source.bowling = false;
                source.knockVx *= 0.25;
                source.knockVz *= 0.25;
                return;
              }
              other.bowling = true;
              other.dominoDepth = source.dominoDepth - 1;
              this.applyDirectDamage(other, 14, source.knockVx * 0.78, source.knockVz * 0.78, fx, cbs, true);
              source.dominoDepth = Math.max(0, source.dominoDepth - 1);
            }
          }
          idx = this.nextInCell[idx];
        }
      }
    }
  }

  private updateRam(
    dt: number,
    e: HordeEnemy,
    player: PhysicsPlayer,
    dirPx: number,
    dirPz: number,
    distP: number,
    world: PhysicsWorld,
    fx: PhysicsFx,
    cbs: EnemyCallbacks
  ): void {
    e.ramTimer -= dt;
    if (e.ramState === 'march') {
      e.yaw = wrapAngle(Math.atan2(dirPx, dirPz));
      e.walkPhase += dt * 5.2;
      const mx = e.x + dirPx * 2.4 * dt;
      const mz = e.z + dirPz * 2.4 * dt;
      world.resolveCircleMove(e.x, e.z, mx, mz, e.radius, this.moveOut);
      e.x = this.moveOut.x;
      e.z = this.moveOut.z;
      if (distP < 14 && e.ramTimer <= 0) {
        e.ramState = 'windup';
        e.ramTimer = 0.75;
        e.ramDirX = dirPx;
        e.ramDirZ = dirPz;
        e.ramHitPlayer = false;
      }
    } else if (e.ramState === 'windup') {
      e.yaw = Math.atan2(e.ramDirX, e.ramDirZ);
      if (e.ramTimer <= 0) {
        e.ramState = 'charge';
        e.ramTimer = 0.85;
      }
    } else if (e.ramState === 'charge') {
      const cx = e.x + e.ramDirX * 14.5 * dt;
      const cz = e.z + e.ramDirZ * 14.5 * dt;
      const mv = world.resolveCircleMove(e.x, e.z, cx, cz, e.radius, this.moveOut);
      e.x = this.moveOut.x;
      e.z = this.moveOut.z;
      world.damagePropsInArea(e.x, e.z, 1.3, e.ramDirX, e.ramDirZ);
      world.pushDynamicFuelFromBody(e.x, e.z, e.radius, e.ramDirX * 14.5, e.ramDirZ * 14.5, e.mass);

      if (!e.ramHitPlayer && distP <= e.radius + player.radius + 0.25) {
        e.ramHitPlayer = true;
        cbs.onPlayerDamaged(26, e.ramDirX, e.ramDirZ);
        cbs.onHeavyImpact(1.2, e.ramDirX, e.ramDirZ, 0.035);
      }

      if (mv.hitWall) {
        e.ramState = 'stunned';
        e.ramTimer = 1.6;
        fx.spawnShockRing(e.x, e.z, 2.8, 0xff9e42, 0.25);
        cbs.onHeavyImpact(0.9, -e.ramDirX, -e.ramDirZ, 0.025);
      } else if (e.ramTimer <= 0) {
        e.ramState = 'march';
        e.ramTimer = 2.4;
      }
    } else {
      // Stunned after hitting a wall
      if (e.ramTimer <= 0) {
        e.ramState = 'march';
        e.ramTimer = 2.0;
      }
    }
  }

  private updateBoss(
    dt: number,
    e: HordeEnemy,
    player: PhysicsPlayer,
    dirPx: number,
    dirPz: number,
    distP: number,
    world: PhysicsWorld,
    fx: PhysicsFx,
    cbs: EnemyCallbacks
  ): void {
    e.yaw = wrapAngle(Math.atan2(dirPx, dirPz));
    if (e.hp < e.maxHp * 0.5 && e.bossPhase === 1) {
      e.bossPhase = 2;
      cbs.onBossBanner('ARCHITEKTAS · II FAZĖ');
      fx.spawnShockRing(e.x, e.z, 6.5, 0xff5a36, 0.4);
    }

    if (e.bossSlamCharging) {
      e.bossSlamChargeTime -= dt;
      const prog = Math.min(1, 1 - e.bossSlamChargeTime / 1.15);
      this.bossSlamFill.scale.setScalar(Math.max(0.05, prog));
      if (e.bossSlamChargeTime <= 0) {
        e.bossSlamCharging = false;
        this.bossSlamGroup.visible = false;
        fx.spawnShockRing(e.bossSlamX, e.bossSlamZ, 5.2, 0xff5a36, 0.35);
        world.stampCrater(e.bossSlamX, e.bossSlamZ, 3.8);
        cbs.onHeavyImpact(1.5, dirPx, dirPz, 0.04);
        if (Math.hypot(player.x - e.bossSlamX, player.z - e.bossSlamZ) <= 5.2) {
          cbs.onPlayerDamaged(32, dirPx, dirPz);
        }
      }
      return;
    }

    const spd = e.bossPhase === 2 ? 3.2 : 2.3;
    const mx = e.x + dirPx * spd * dt;
    const mz = e.z + dirPz * spd * dt;
    world.resolveCircleMove(e.x, e.z, mx, mz, e.radius, this.moveOut);
    e.x = this.moveOut.x;
    e.z = this.moveOut.z;

    e.bossSlamTimer -= dt;
    if (e.bossSlamTimer <= 0 && distP < 12) {
      e.bossSlamTimer = e.bossPhase === 2 ? 3.4 : 4.6;
      e.bossSlamCharging = true;
      e.bossSlamChargeTime = 1.15;
      e.bossSlamX = player.x;
      e.bossSlamZ = player.z;
      this.bossSlamGroup.position.set(e.bossSlamX, 0, e.bossSlamZ);
      this.bossSlamGroup.scale.setScalar(5.2);
      this.bossSlamFill.scale.setScalar(0.05);
      this.bossSlamGroup.visible = true;
    }

    e.bossPhalanxTimer -= dt;
    if (e.bossPhalanxTimer <= 0) {
      e.bossPhalanxTimer = e.bossPhase === 2 ? 9.5 : 13.0;
      this.spawnShieldPhalanx(e.x - dirPx * 3, e.z - dirPz * 3, player.x, player.z, 4, 1.25, world);
    }
  }
}


