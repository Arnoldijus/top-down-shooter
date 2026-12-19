import * as THREE from 'three';
import {
  Bullet,
  EnemyHitCandidate,
  PhysicsFx,
  PhysicsPlayer
} from './physicsCombat';
import { PhysicsWorld } from './physicsWorld';

export type HordeEnemyKind = 'swarm' | 'shield' | 'ram' | 'boss';

export interface HordeEnemy {
  id: number;
  kind: HordeEnemyKind;
  alive: boolean;
  dissolveProgress: number;
  x: number;
  z: number;
  knockVx: number;
  knockVz: number;
  bowling: boolean;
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

  bossPhase: number;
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
}

const MAX_SWARM_INST = 620;
const MAX_SHIELD_INST = 140;
const MAX_RAM_INST = 28;
const MAX_TOTAL_ENEMIES = MAX_SWARM_INST + MAX_SHIELD_INST + MAX_RAM_INST + 8;

const GRID_DIM = 64;
const GRID_HALF = GRID_DIM >> 1;
const GRID_CELL_SIZE = 1.8;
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

  private readonly cellHead = new Int32Array(GRID_CELLS);
  private readonly cellCount = new Int32Array(GRID_CELLS);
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

  // Towering unmistakable Boss Architektas + Filling Ground Slam Telegraph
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

    // Towering Obsidian & Molten-Gold ARCHITEKTAS Boss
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

    // Filling Ground Telegraph Ring for Boss Slam (radius 5.8m)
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
    for (let i = 0; i < this.enemies.length; i++) if (this.enemies[i].alive) n++;
    return n;
  }

  getActiveBoss(): HordeEnemy | null {
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].alive && this.enemies[i].kind === 'boss') return this.enemies[i];
    }
    return null;
  }

  private rebuildSpatialGrid(centerX: number, centerZ: number): void {
    this.gridOriginX = centerX;
    this.gridOriginZ = centerZ;
    this.cellHead.fill(-1);
    this.cellCount.fill(0);

    const len = Math.min(this.enemies.length, MAX_TOTAL_ENEMIES);
    for (let i = 0; i < len; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      const gx = Math.floor((e.x - centerX) / GRID_CELL_SIZE) + GRID_HALF;
      const gz = Math.floor((e.z - centerZ) / GRID_CELL_SIZE) + GRID_HALF;
      if (gx < 0 || gx >= GRID_DIM || gz < 0 || gz >= GRID_DIM) continue;
      const idx = gz * GRID_DIM + gx;
      this.nextInCell[i] = this.cellHead[idx];
      this.cellHead[idx] = i;
      this.cellCount[idx]++;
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
          if (e && e.alive) {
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

  findDensestCluster(px: number, pz: number, maxRange: number): { x: number; z: number; count: number } | null {
    const rCells = Math.min(GRID_HALF - 2, Math.ceil(maxRange / GRID_CELL_SIZE));
    let bestScore = 0;
    let bestGx = -1;
    let bestGz = -1;

    for (let gz = GRID_HALF - rCells; gz <= GRID_HALF + rCells; gz += 2) {
      if (gz < 1 || gz >= GRID_DIM - 1) continue;
      for (let gx = GRID_HALF - rCells; gx <= GRID_HALF + rCells; gx += 2) {
        if (gx < 1 || gx >= GRID_DIM - 1) continue;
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
          if (e && e.alive) {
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
    let shieldMaxHp = 0;

    if (kind === 'shield') {
      maxHp = Math.round(46 * diffMul);
      shieldMaxHp = Math.round(82 * diffMul);
      radius = 0.5;
    } else if (kind === 'ram') {
      maxHp = Math.round(165 * diffMul);
      radius = 0.8;
    } else if (kind === 'boss') {
      maxHp = Math.round(1350 * diffMul);
      radius = 1.35;
    }

    const e: HordeEnemy = {
      id,
      kind,
      alive: true,
      dissolveProgress: 0,
      x,
      z,
      knockVx: 0,
      knockVz: 0,
      bowling: false,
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
      bossPhase: 1,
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

  applyKineticBlast(player: PhysicsPlayer, fx: PhysicsFx, cbs: EnemyCallbacks): number {
    const dirX = Math.sin(player.yaw);
    const dirZ = Math.cos(player.yaw);
    const range = 8.8;
    const cosHalf = 0.55;
    const kbMul = 1 + player.getRank('knockback') * 0.28;
    const shieldMul = 1 + player.getRank('shield_break') * 0.4;
    let hits = 0;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      const dx = e.x - player.x;
      const dz = e.z - player.z;
      const d = Math.hypot(dx, dz);
      if (d > range + e.radius) continue;
      const nx = d > 0.01 ? dx / d : dirX;
      const nz = d > 0.01 ? dz / d : dirZ;
      if (d > 1.4 && nx * dirX + nz * dirZ < cosHalf) continue;

      hits++;
      const fall = Math.max(0.45, 1 - d / (range + 1.5));
      const launchSpd = (e.kind === 'boss' ? 4.5 : e.kind === 'ram' ? 9.5 : 22.0) * kbMul * fall;
      e.knockVx += nx * launchSpd;
      e.knockVz += nz * launchSpd;
      e.bowling = e.kind !== 'boss';
      e.hitFlash = 0.1;

      if (e.kind === 'shield' && !e.shieldBroken) {
        this.damageShield(e, 55 * shieldMul, e.x, e.z, nx, nz, fx);
      } else if (e.kind === 'ram' && e.ramState === 'windup') {
        e.ramState = 'stunned';
        e.ramTimer = 1.6;
      }

      this.applyDirectDamage(e, 28 * fall, 0, 0, fx, cbs, true);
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
    fx: PhysicsFx,
    cbs: EnemyCallbacks
  ): number {
    const endX = ox + dirX * length;
    const endZ = oz + dirZ * length;
    fx.spawnTracer(ox, 1.12, oz, endX, 1.12, endZ, 0xffe8a6, 2.8, 0.16);
    fx.triggerFlash(ox + dirX * 1.2, 1.15, oz + dirZ * 1.2, 0xffe8a6, 8.0, 0.09);

    const shieldMul = 1 + player.getRank('shield_break') * 0.4;
    let hits = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      const fxE = e.x - ox;
      const fzE = e.z - oz;
      const proj = fxE * dirX + fzE * dirZ;
      if (proj < 0 || proj > length) continue;
      const perpSq = fxE * fxE + fzE * fzE - proj * proj;
      const hr = e.radius + 0.62;
      if (perpSq <= hr * hr) {
        hits++;
        if (e.kind === 'shield' && !e.shieldBroken) {
          this.damageShield(e, damage * 1.5 * shieldMul, e.x, e.z, dirX, dirZ, fx);
        }
        e.bowling = e.kind !== 'boss';
        this.applyDirectDamage(
          e,
          damage,
          dirX * (e.kind === 'boss' ? 2 : 13),
          dirZ * (e.kind === 'boss' ? 2 : 13),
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
    if (!e || !e.alive) return { reflected: false, nx: 0, nz: 1, shieldShattered: false, killed: false };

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
        e.knockVx += dirX * bullet.knockback * 0.45;
        e.knockVz += dirZ * bullet.knockback * 0.45;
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

    const kbMul = 1 + player.getRank('knockback') * 0.28;
    const kbScale = e.kind === 'boss' ? 0.15 : e.kind === 'ram' ? 0.45 : 1.0;
    const impX = dirX * bullet.knockback * kbMul * kbScale;
    const impZ = dirZ * bullet.knockback * kbMul * kbScale;
    if (Math.hypot(impX, impZ) >= 5.5 && e.kind !== 'boss') e.bowling = true;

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
    if (!e.alive) return false;
    e.hp -= dmg;
    // Crisp 2-frame pure-white hit flash!
    e.hitFlash = 0.085;
    e.knockVx += impVx;
    e.knockVz += impVz;

    // Directional sparks + blood chips on impact!
    fx.spawnChips(e.x, 1.0, e.z, impVx, impVz, e.kind === 'swarm' ? 3 : 5, 0xffd27a, 6.2, 0.9);

    if (e.hp <= 0) {
      e.alive = false;
      e.dissolveProgress = 0;
      if (e.kind === 'boss') this.bossSlamGroup.visible = false;
      fx.spawnChips(e.x, 0.9, e.z, impVx, impVz, e.kind === 'swarm' ? 5 : 14, 0xc43c36, 7.4, 1.05);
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
    player?: PhysicsPlayer
  ): number {
    const rSq = radius * radius;
    const shieldMul = player ? 1 + player.getRank('shield_break') * 0.4 : 1.0;
    let kills = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      const dx = e.x - cx;
      const dz = e.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq > rSq) continue;
      const d = Math.sqrt(dSq) || 0.01;
      const fall = Math.max(0.35, 1 - d / radius);
      const scale = e.kind === 'boss' ? 0.18 : e.kind === 'ram' ? 0.5 : 1.0;
      const nx = dx / d;
      const nz = dz / d;
      e.bowling = e.kind !== 'boss';
      if (e.kind === 'shield' && !e.shieldBroken) {
        this.damageShield(e, damage * 1.15 * shieldMul * fall, e.x, e.z, nx, nz, fx);
      }
      if (this.applyDirectDamage(e, damage * fall, nx * force * fall * scale, nz * force * fall * scale, fx, cbs, true)) {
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
    const dominoDmg = 22 + player.getRank('domino') * 25;
    const wallDmg = 26 + player.getRank('domino') * 20;
    const playerSliding = player.slideTimer > 0;

    this.rebuildSpatialGrid(player.x, player.z);

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];

      if (!e.alive) {
        e.dissolveProgress += dt / 0.22;
        if (e.dissolveProgress >= 1) {
          this.enemyById.delete(e.id);
          const last = this.enemies.pop()!;
          if (i < this.enemies.length) this.enemies[i] = last;
        }
        continue;
      }

      const toPX = player.x - e.x;
      const toPZ = player.z - e.z;
      const distP = Math.hypot(toPX, toPZ) || 0.001;
      if (e.kind !== 'boss' && distP > 56) {
        this.enemyById.delete(e.id);
        const last = this.enemies.pop()!;
        if (i < this.enemies.length) this.enemies[i] = last;
        continue;
      }

      // Risk-Reward: Dashing closely through enemies triggers OVERCHARGE!
      if (playerSliding && !player.dashChargedThisSlide && distP <= e.radius + 1.15) {
        player.triggerOvercharge(fx);
      }

      const dirPX = toPX / distP;
      const dirPZ = toPZ / distP;

      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.attackCd = Math.max(0, e.attackCd - dt);
      if (e.shieldRecoil > 0) e.shieldRecoil = Math.max(0, e.shieldRecoil - dt * 9);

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

        if (mv.hitWall && kbSpd > 6.4) {
          fx.spawnChips(e.x, 1.0, e.z, -e.knockVx, -e.knockVz, 6, 0xe6dfd3, 5.8, 0.95);
          e.knockVx *= -0.22;
          e.knockVz *= -0.22;
          e.bowling = false;
          this.applyDirectDamage(e, wallDmg, 0, 0, fx, cbs, true);
          if (!e.alive) continue;
        }

        const drag = Math.max(0, 1 - dt * 6.5);
        e.knockVx *= drag;
        e.knockVz *= drag;
        if (kbSpd < 4.8) e.bowling = false;
      } else {
        e.bowling = false;
      }

      if (e.kind === 'swarm') {
        const spd = 4.45;
        e.yaw = Math.atan2(dirPX, dirPZ);
        if (distP > 0.95) {
          world.resolveCircleMove(e.x, e.z, e.x + dirPX * spd * dt, e.z + dirPZ * spd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
          e.walkPhase += dt * 11;
        } else if (e.attackCd <= 0) {
          e.attackCd = 0.85;
          cbs.onPlayerDamaged(7, dirPX, dirPZ);
        }
      } else if (e.kind === 'shield') {
        const targetYaw = Math.atan2(dirPX, dirPZ);
        const maxTurn = (e.shieldBroken ? 6.5 : 2.5) * dt;
        e.yaw = wrapAngle(e.yaw + Math.max(-maxTurn, Math.min(maxTurn, wrapAngle(targetYaw - e.yaw))));
        const spd = e.shieldBroken ? 4.4 : 3.0;
        if (distP > 1.35) {
          world.resolveCircleMove(e.x, e.z, e.x + dirPX * spd * dt, e.z + dirPZ * spd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
          e.walkPhase += dt * (e.shieldBroken ? 10 : 7);
        } else if (e.attackCd <= 0) {
          e.attackCd = 1.05;
          cbs.onPlayerDamaged(12, dirPX, dirPZ);
        }
      } else if (e.kind === 'ram') {
        if (e.ramState === 'stunned') {
          e.ramTimer -= dt;
          if (e.ramTimer <= 0) e.ramState = 'march';
        } else if (e.ramState === 'windup') {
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

          if (mv.hitWall) {
            e.ramState = 'stunned';
            e.ramTimer = 2.0;
            fx.spawnShockRing(e.x, e.z, 3.4, 0xd8c6a8, 0.28);
            fx.spawnChips(e.x, 1.1, e.z, -e.ramDirX, -e.ramDirZ, 12, 0xb8b2a8, 6.5, 1.1);
            this.applyDirectDamage(e, 38, 0, 0, fx, cbs, true);
            if (!e.alive) continue;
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
        } else {
          const spd = 2.65;
          e.yaw = wrapAngle(e.yaw + wrapAngle(Math.atan2(dirPX, dirPZ) - e.yaw) * Math.min(1, dt * 4));
          world.resolveCircleMove(e.x, e.z, e.x + dirPX * spd * dt, e.z + dirPZ * spd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
          e.walkPhase += dt * 5.5;
          e.ramTimer -= dt;
          if (distP <= 12.5 && e.ramTimer <= 0) {
            e.ramState = 'windup';
            e.ramTimer = 0.56;
          }
        }
      } else {
        // ARCHITEKTAS BOSS WITH FILLING SLAM TELEGRAPH & COLUMN SHIFT
        if (e.bossPhase === 1 && e.hp <= e.maxHp * 0.5) {
          e.bossPhase = 2;
          cbs.onBossBanner('ARCHITEKTAS · 2 FAZĖ');
          const shattered = world.clearTemporaryWalls();
          for (const b of shattered) {
            fx.spawnShockRing(b.x, b.z, 4.2, 0xff9842, 0.35);
            fx.spawnChips(b.x, 1.2, b.z, 0, 1, 14, 0x9fb4c8, 7.8, 1.2);
          }
          e.bossWallTimer = 0.2;
        }

        e.yaw = Math.atan2(dirPX, dirPZ);
        const spd = e.bossSlamCharging ? 0.6 : e.bossPhase === 2 ? 3.8 : 2.6;
        if (distP > 2.8) {
          world.resolveCircleMove(e.x, e.z, e.x + dirPX * spd * dt, e.z + dirPZ * spd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
        }

        // Boss shifts steel columns around the arena
        e.bossWallTimer -= dt;
        if (e.bossWallTimer <= 0) {
          e.bossWallTimer = e.bossPhase === 2 ? 6.5 : 9.0;
          world.clearTemporaryWalls();
          const ang = Math.atan2(dirPX, dirPZ);
          const wallCount = e.bossPhase === 2 ? 4 : 3;
          for (let k = 0; k < wallCount; k++) {
            const wa = ang + (k / wallCount) * Math.PI * 2;
            const wx = e.x + Math.sin(wa) * 8.2;
            const wz = e.z + Math.cos(wa) * 8.2;
            const horiz = Math.abs(Math.sin(wa)) < 0.7;
            world.spawnTemporarySteelWall(wx, wz, horiz ? 2.4 : 0.45, horiz ? 0.45 : 2.4, 2.8);
            fx.spawnShockRing(wx, wz, 2.6, 0x8ac6e8, 0.3);
          }
        }

        // Filling Boss Ground Slam Telegraph!
        const slamR = e.bossPhase === 2 ? 6.4 : 5.4;
        if (e.bossSlamCharging) {
          e.bossSlamChargeTime += dt;
          const dur = e.bossPhase === 2 ? 0.65 : 0.78;
          const prog = Math.min(1, e.bossSlamChargeTime / dur);
          this.bossSlamGroup.visible = true;
          this.bossSlamGroup.position.set(e.bossSlamX, 0, e.bossSlamZ);
          this.bossSlamGroup.scale.setScalar(slamR);
          this.bossSlamFill.scale.setScalar(Math.max(0.05, prog));

          // Risk-Reward: Dashing through the Boss's red slam zone triggers Overcharge!
          if (playerSliding && !player.dashChargedThisSlide) {
            if (Math.hypot(player.x - e.bossSlamX, player.z - e.bossSlamZ) <= slamR) {
              player.triggerOvercharge(fx);
            }
          }

          if (prog >= 1) {
            e.bossSlamCharging = false;
            this.bossSlamGroup.visible = false;
            e.bossSlamTimer = e.bossPhase === 2 ? 2.0 : 2.8;
            fx.spawnShockRing(e.bossSlamX, e.bossSlamZ, slamR, 0xff6b38, 0.34);
            fx.spawnChips(e.bossSlamX, 0.5, e.bossSlamZ, 0, 1, 20, 0xff9842, 9.2, 1.25);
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

      // O(1) Local 3x3 Spatial-Grid Crowd Separation & Domino Bowling
      const gx = Math.floor((e.x - this.gridOriginX) / GRID_CELL_SIZE) + GRID_HALF;
      const gz = Math.floor((e.z - this.gridOriginZ) / GRID_CELL_SIZE) + GRID_HALF;
      if (gx >= 1 && gx < GRID_DIM - 1 && gz >= 1 && gz < GRID_DIM - 1) {
        const isChargingRam = e.kind === 'ram' && e.ramState === 'charge';
        for (let dz = -1; dz <= 1; dz++) {
          const row = (gz + dz) * GRID_DIM;
          for (let dx = -1; dx <= 1; dx++) {
            let j = this.cellHead[row + gx + dx];
            while (j !== -1) {
              if (j > i) {
                const o = this.enemies[j];
                if (o && o.alive) {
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
                      o.knockVx += nx * 13;
                      o.knockVz += nz * 13;
                      o.bowling = true;
                      this.applyDirectDamage(o, 22, 0, 0, fx, cbs, true);
                    } else if (e.bowling && !o.bowling && o.kind !== 'boss') {
                      const spd = Math.hypot(e.knockVx, e.knockVz);
                      if (spd > 5.8) {
                        o.knockVx += e.knockVx * 0.72;
                        o.knockVz += e.knockVz * 0.72;
                        o.bowling = true;
                        e.knockVx *= 0.45;
                        e.knockVz *= 0.45;
                        e.bowling = false;
                        this.applyDirectDamage(o, dominoDmg, 0, 0, fx, cbs, true);
                      }
                    } else if (o.bowling && !e.bowling && e.kind !== 'boss') {
                      const spd = Math.hypot(o.knockVx, o.knockVz);
                      if (spd > 5.8) {
                        e.knockVx += o.knockVx * 0.72;
                        e.knockVz += o.knockVz * 0.72;
                        e.bowling = true;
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

    // 3. Batch-write InstancedMesh buffers with crisp white hit-flash & scale pop
    let swIdx = 0;
    let ramIdx = 0;
    let shIdx = 0;
    const shieldCounts = [0, 0, 0, 0];
    let bossVisible = false;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      const aliveScale = e.alive ? 1.0 : Math.max(0.02, 1 - e.dissolveProgress * e.dissolveProgress);
      const hitPop = e.hitFlash > 0 ? 1.16 : 1.0;

      if (e.kind === 'boss') {
        bossVisible = true;
        this.bossGroup.visible = true;
        this.bossGroup.position.set(e.x, 0, e.z);
        this.bossGroup.rotation.y = e.yaw;
        this.bossGroup.scale.setScalar(aliveScale * (e.hitFlash > 0 ? 1.04 : 1.0));
        this.bossHalo.rotation.z += dt * (e.bossPhase === 2 ? 3.8 : 1.8);
        this.bossBodyMat.emissive.setHex(e.hitFlash > 0 ? 0xffffff : 0x0c0f14);
        this.bossCoreMat.color.setHex(e.bossPhase === 2 ? 0xff4c24 : 0xff9838);
        continue;
      }

      if (e.kind === 'ram') {
        if (ramIdx >= MAX_RAM_INST) continue;
        if (e.alive && shIdx < MAX_SHIELD_INST + MAX_RAM_INST) {
          this.tmpPos.set(e.x, 0.025, e.z);
          this.tmpQuat.identity();
          this.tmpScale.setScalar(1.65);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          this.eliteShadowMesh.setMatrixAt(shIdx++, this.tmpMat);
        }
        const bob = e.alive ? Math.abs(Math.sin(e.walkPhase)) * 0.06 : 0;
        const lean = e.ramState === 'charge' ? 0.34 : e.ramState === 'windup' ? -0.18 : 0;
        this.tmpPos.set(e.x, (0.98 + bob) * aliveScale, e.z);
        this.tmpEuler.set(lean, e.yaw, 0);
        this.tmpQuat.setFromEuler(this.tmpEuler);
        this.tmpScale.setScalar(aliveScale * hitPop);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.ramBodyMesh.setMatrixAt(ramIdx, this.tmpMat);

        const col = e.hitFlash > 0 ? 0xffffff : e.ramState === 'windup' || e.ramState === 'charge' ? 0xff6b38 : e.ramState === 'stunned' ? 0x627080 : 0xd46a34;
        this.ramBodyMesh.setColorAt(ramIdx, this.tmpColor.setHex(col));

        this.tmpPos.set(e.x, (1.84 + bob) * aliveScale, e.z);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.ramHeadMesh.setMatrixAt(ramIdx, this.tmpMat);
        this.ramHeadMesh.setColorAt(ramIdx, this.tmpColor.setHex(e.hitFlash > 0 ? 0xffffff : 0x262930));
        ramIdx++;
        continue;
      }

      if (swIdx >= MAX_SWARM_INST + MAX_SHIELD_INST) continue;
      const isShield = e.kind === 'shield';
      if (isShield && e.alive && shIdx < MAX_SHIELD_INST + MAX_RAM_INST) {
        this.tmpPos.set(e.x, 0.025, e.z);
        this.tmpQuat.identity();
        this.tmpScale.setScalar(1.0);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.eliteShadowMesh.setMatrixAt(shIdx++, this.tmpMat);
      }

      const bob = e.alive ? Math.abs(Math.sin(e.walkPhase)) * 0.06 : 0;
      const bodyTilt = e.bowling ? -0.45 : isShield ? 0.06 : 0.16;

      this.tmpPos.set(e.x, (0.7 + bob) * aliveScale, e.z);
      this.tmpEuler.set(bodyTilt, e.yaw, 0);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.set(
        (isShield ? 1.15 : 1.0) * aliveScale * hitPop,
        aliveScale * hitPop,
        (isShield ? 1.1 : 1.0) * aliveScale * hitPop
      );
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.swarmBodyMesh.setMatrixAt(swIdx, this.tmpMat);

      // High-contrast silhouettes against warm matte-grey limestone plaza!
      const bCol = e.hitFlash > 0 ? 0xffffff : isShield ? 0x2d4863 : 0xc43c36;
      this.swarmBodyMesh.setColorAt(swIdx, this.tmpColor.setHex(bCol));

      this.tmpPos.set(e.x, (1.3 + bob) * aliveScale, e.z);
      this.tmpScale.setScalar(aliveScale * hitPop);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.swarmHeadMesh.setMatrixAt(swIdx, this.tmpMat);
      this.swarmHeadMesh.setColorAt(swIdx, this.tmpColor.setHex(e.hitFlash > 0 ? 0xffffff : 0xefe2d0));
      swIdx++;

      if (isShield && e.alive && !e.shieldBroken && e.shieldStage >= 0 && e.shieldStage <= 3) {
        const st = e.shieldStage as 0 | 1 | 2 | 3;
        const idx = shieldCounts[st];
        if (idx < MAX_SHIELD_INST) {
          const fwdX = Math.sin(e.yaw);
          const fwdZ = Math.cos(e.yaw);
          const reach = 0.46 - e.shieldRecoil * 0.14;
          this.tmpPos.set(e.x + fwdX * reach, 0.84 + bob, e.z + fwdZ * reach);
          this.tmpEuler.set(0, e.yaw + 0.18, Math.sin(e.shieldRecoil * 14) * 0.12);
          this.tmpQuat.setFromEuler(this.tmpEuler);
          this.tmpScale.set(1, 1, 1);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          this.shieldStageMeshes[st].setMatrixAt(idx, this.tmpMat);
          shieldCounts[st]++;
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
      this.shieldStageMeshes[st].count = shieldCounts[st];
      this.shieldStageMeshes[st].instanceMatrix.needsUpdate = true;
    }
  }
}
