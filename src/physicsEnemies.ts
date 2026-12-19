import * as THREE from 'three';
import {
  Bullet,
  EnemyHitQuery,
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

  // Ram charge state
  ramState: 'march' | 'windup' | 'charge' | 'stunned';
  ramTimer: number;
  ramDirX: number;
  ramDirZ: number;
  ramHitPlayer: boolean;

  // 5-stage deforming steel shield (0..3 visible, 4 = shattered)
  shieldHp: number;
  shieldMaxHp: number;
  shieldStage: number;
  shieldBroken: boolean;
  shieldRecoil: number;

  // Boss timers
  bossPhase: number;
  bossWallTimer: number;
  bossSlamTimer: number;
  bossPhalanxTimer: number;
}

export interface EnemyCallbacks {
  onPlayerDamaged: (dmg: number, dirX: number, dirZ: number) => void;
  onEnemyKilled: (enemy: HordeEnemy, viaPhysics: boolean) => void;
  onBossBanner: (text: string) => void;
}

const MAX_SWARM_INST = 150;
const MAX_SHIELD_INST = 90;
const MAX_RAM_INST = 24;

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * 4 progressively crumpled/dented steel shield meshes (Stage 5 = shattered)
 */
function createShieldStageGeometry(stage: 0 | 1 | 2 | 3): THREE.BufferGeometry {
  if (stage === 0) {
    return new THREE.BoxGeometry(0.98, 1.28, 0.11);
  }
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
    const warp = Math.sin(vx * 6.5 + stage * 1.9) * Math.cos(vy * 5.2 + stage) * (0.045 * stage);
    pos.setZ(i, vz + warp);
  }
  geo.computeVertexNormals();
  return geo;
}

export class HordeEnemyManager {
  readonly group = new THREE.Group();
  readonly enemies: HordeEnemy[] = [];
  private nextId = 1;
  private readonly moveOut = { x: 0, z: 0 };
  private readonly hitQueryScratch: EnemyHitQuery[] = [];

  // Ultra-fast InstancedMesh horde rendering (<10 draw calls for 140+ enemies!)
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
  private readonly shadowMesh: THREE.InstancedMesh;

  // Dedicated 3D model for the 10:00 Boss
  private readonly bossGroup = new THREE.Group();
  private readonly bossMat: THREE.MeshLambertMaterial;

  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpColor = new THREE.Color();

  constructor() {
    const makeInst = (geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, castShadow = true) => {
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
    const shieldMat = new THREE.MeshLambertMaterial({ color: 0x8ea4ba, flatShading: true });
    const shGeo = new THREE.CircleGeometry(0.46, 8);
    shGeo.rotateX(-Math.PI * 0.5);
    const shMat = new THREE.MeshBasicMaterial({
      color: 0x05070a,
      transparent: true,
      opacity: 0.44,
      depthWrite: false
    });

    this.shadowMesh = makeInst(shGeo, shMat, MAX_SWARM_INST + MAX_RAM_INST, false);
    this.swarmBodyMesh = makeInst(new THREE.BoxGeometry(0.44, 0.94, 0.3), bodyMat, MAX_SWARM_INST);
    this.swarmHeadMesh = makeInst(new THREE.SphereGeometry(0.15, 6, 5), headMat, MAX_SWARM_INST, false);

    this.shieldStageMeshes = [
      makeInst(createShieldStageGeometry(0), shieldMat, MAX_SHIELD_INST),
      makeInst(createShieldStageGeometry(1), shieldMat, MAX_SHIELD_INST),
      makeInst(createShieldStageGeometry(2), shieldMat, MAX_SHIELD_INST),
      makeInst(createShieldStageGeometry(3), shieldMat, MAX_SHIELD_INST)
    ];

    this.ramBodyMesh = makeInst(new THREE.BoxGeometry(0.96, 1.38, 0.72), bodyMat, MAX_RAM_INST);
    this.ramHeadMesh = makeInst(new THREE.BoxGeometry(0.4, 0.36, 0.38), headMat, MAX_RAM_INST, false);

    // Boss mesh
    this.bossMat = new THREE.MeshLambertMaterial({ color: 0x2c3440, flatShading: true });
    const bHull = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.82, 2.25, 8), this.bossMat);
    bHull.position.y = 1.15;
    bHull.castShadow = true;
    const bCrown = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.45, 0),
      new THREE.MeshLambertMaterial({ color: 0xe89b4a, emissive: 0x6e3a10, flatShading: true })
    );
    bCrown.position.y = 2.6;
    this.bossGroup.add(bHull, bCrown);
    this.bossGroup.visible = false;
    this.group.add(this.bossGroup);
  }

  clear(): void {
    this.enemies.length = 0;
    this.swarmBodyMesh.count = 0;
    this.swarmHeadMesh.count = 0;
    this.ramBodyMesh.count = 0;
    this.ramHeadMesh.count = 0;
    this.shadowMesh.count = 0;
    for (const sm of this.shieldStageMeshes) sm.count = 0;
    this.bossGroup.visible = false;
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

  getHitQueries(): EnemyHitQuery[] {
    let count = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      if (count >= this.hitQueryScratch.length) {
        this.hitQueryScratch.push({ id: e.id, x: e.x, z: e.z, radius: e.radius });
      } else {
        const q = this.hitQueryScratch[count];
        q.id = e.id;
        q.x = e.x;
        q.z = e.z;
        q.radius = e.radius;
      }
      count++;
    }
    this.hitQueryScratch.length = count;
    return this.hitQueryScratch;
  }

  spawn(kind: HordeEnemyKind, x: number, z: number, diffMul = 1.0): HordeEnemy {
    const id = this.nextId++;
    let maxHp = Math.round(24 * diffMul);
    let radius = 0.4;
    let shieldMaxHp = 0;

    if (kind === 'shield') {
      maxHp = Math.round(48 * diffMul);
      shieldMaxHp = Math.round(85 * diffMul);
      radius = 0.5;
    } else if (kind === 'ram') {
      maxHp = Math.round(160 * diffMul);
      radius = 0.78;
    } else if (kind === 'boss') {
      maxHp = Math.round(1100 * diffMul);
      radius = 1.05;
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
      bossSlamTimer: 3.4,
      bossPhalanxTimer: 6.5
    };
    this.enemies.push(e);
    return e;
  }

  /**
   * Spawns a tight horizontal Shield Phalanx (3..6 shields abreast) marching toward player!
   */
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
    const rightX = -dz / len;
    const rightZ = dx / len;
    const yaw = Math.atan2(dx, dz);

    for (let i = 0; i < count; i++) {
      const off = (i - (count - 1) * 0.5) * 1.18;
      const sx = centerX + rightX * off;
      const sz = centerZ + rightZ * off;
      if (world.isPointBlocked(sx, sz, 0.55)) continue;
      const u = this.spawn('shield', sx, sz, diffMul);
      u.yaw = yaw;
    }
  }

  /**
   * RMB Kinetic Blast: heavy physics wave that launches a whole lane of enemies into the crowd behind them!
   */
  applyKineticBlast(
    player: PhysicsPlayer,
    fx: PhysicsFx,
    cbs: EnemyCallbacks
  ): number {
    const dirX = Math.sin(player.yaw);
    const dirZ = Math.cos(player.yaw);
    const widthRank = player.getRank('blast_cd');
    const range = 7.8 + widthRank * 0.7;
    const cosHalf = Math.max(0.45, 0.66 - widthRank * 0.05);
    const kbMul = 1 + player.getRank('knockback') * 0.25;
    const shieldMul = 1 + player.getRank('shield_break') * 0.35;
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
      if (d > 1.3 && nx * dirX + nz * dirZ < cosHalf) continue;

      hits++;
      const fall = Math.max(0.45, 1 - d / (range + 1.5));
      const launchSpd = (e.kind === 'boss' ? 4.5 : e.kind === 'ram' ? 9.5 : 19.5) * kbMul * fall;
      e.knockVx += nx * launchSpd;
      e.knockVz += nz * launchSpd;
      e.bowling = e.kind !== 'boss';
      e.hitFlash = 0.1;

      // Cracks shields hard & staggers charging Rams
      if (e.kind === 'shield' && !e.shieldBroken) {
        this.damageShield(e, 48 * shieldMul, e.x, e.z, nx, nz, fx);
      } else if (e.kind === 'ram' && e.ramState === 'windup') {
        e.ramState = 'stunned';
        e.ramTimer = 1.6;
      }

      this.applyDirectDamage(e, 24 * fall, 0, 0, fx, cbs, true);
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
      fx.spawnChips(hitX, 1.0, hitZ, -dirX, -dirZ, 16, 0x9fb4c8, 8.2, 1.2);
      fx.spawnShockRing(e.x, e.z, 2.3, 0xffd78a, 0.22);
      return true;
    }

    const frac = e.shieldHp / Math.max(1, e.shieldMaxHp);
    const nextStage: 0 | 1 | 2 | 3 = frac <= 0.25 ? 3 : frac <= 0.52 ? 2 : frac <= 0.78 ? 1 : 0;
    if (nextStage !== e.shieldStage) {
      e.shieldStage = nextStage;
      fx.spawnChips(hitX, 1.05, hitZ, -dirX, -dirZ, 9, 0x9fb4c8, 6.8, 1.05);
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
    const e = this.enemies.find((u) => u.id === enemyId);
    if (!e || !e.alive) return { reflected: false, nx: 0, nz: 1, shieldShattered: false, killed: false };

    const fwdX = Math.sin(e.yaw);
    const fwdZ = Math.cos(e.yaw);

    // 5-stage denting steel shield
    if (e.kind === 'shield' && !e.shieldBroken) {
      const dot = dirX * fwdX + dirZ * fwdZ;
      const blockDot = e.shieldStage === 0 ? -0.22 : e.shieldStage === 1 ? -0.32 : e.shieldStage === 2 ? -0.46 : -0.62;
      if (dot < blockDot) {
        const shieldMul = 1 + player.getRank('shield_break') * 0.35;
        const shattered = this.damageShield(e, bullet.damage * shieldMul, hitX, hitZ, dirX, dirZ, fx);
        e.knockVx += dirX * bullet.knockback * 0.4;
        e.knockVz += dirZ * bullet.knockback * 0.4;
        const sYaw = e.yaw + 0.18 + e.shieldStage * 0.08 * (e.id % 2 === 0 ? 1 : -1);
        return {
          reflected: !shattered,
          nx: Math.sin(sYaw),
          nz: Math.cos(sYaw),
          shieldShattered: shattered,
          killed: false
        };
      }
    }

    const kbMul = 1 + player.getRank('knockback') * 0.25;
    const kbScale = e.kind === 'boss' ? 0.16 : e.kind === 'ram' ? 0.42 : 1.0;
    const impX = dirX * bullet.knockback * kbMul * kbScale;
    const impZ = dirZ * bullet.knockback * kbMul * kbScale;
    if (Math.hypot(impX, impZ) >= 6.0 && e.kind !== 'boss') {
      e.bowling = true;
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
    if (!e.alive) return false;
    e.hp -= dmg;
    e.hitFlash = 0.08;
    e.knockVx += impVx;
    e.knockVz += impVz;
    fx.spawnChips(e.x, 0.95, e.z, impVx, impVz, 3, 0x9e2228, 4.6, 0.85);

    if (e.hp <= 0) {
      e.alive = false;
      e.dissolveProgress = 0;
      cbs.onEnemyKilled(e, viaPhysics);
      return true;
    }
    return false;
  }

  applyPulsePush(
    cx: number,
    cz: number,
    radius: number,
    force: number,
    damage: number,
    fx: PhysicsFx,
    cbs: EnemyCallbacks
  ): void {
    const rSq = radius * radius;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      const dx = e.x - cx;
      const dz = e.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq > rSq) continue;
      const d = Math.sqrt(dSq) || 0.01;
      const fall = Math.max(0.4, 1 - d / radius);
      const scale = e.kind === 'boss' ? 0.2 : e.kind === 'ram' ? 0.5 : 1.0;
      e.bowling = e.kind !== 'boss';
      this.applyDirectDamage(
        e,
        damage * fall,
        (dx / d) * force * fall * scale,
        (dz / d) * force * fall * scale,
        fx,
        cbs,
        true
      );
    }
  }

  update(
    dt: number,
    player: PhysicsPlayer,
    world: PhysicsWorld,
    fx: PhysicsFx,
    cbs: EnemyCallbacks
  ): void {
    const dominoDmg = 18 + player.getRank('domino') * 22;
    const wallDmg = 22 + player.getRank('domino') * 18;
    const n = this.enemies.length;

    // 1. Physics & AI Step
    for (let i = n - 1; i >= 0; i--) {
      const e = this.enemies[i];

      if (!e.alive) {
        e.dissolveProgress += dt / 0.26;
        if (e.dissolveProgress >= 1) {
          this.enemies.splice(i, 1);
        }
        continue;
      }

      const toPX = player.x - e.x;
      const toPZ = player.z - e.z;
      const distP = Math.hypot(toPX, toPZ) || 0.001;
      if (e.kind !== 'boss' && distP > 54) {
        this.enemies.splice(i, 1);
        continue;
      }
      const dirPX = toPX / distP;
      const dirPZ = toPZ / distP;

      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.attackCd = Math.max(0, e.attackCd - dt);
      if (e.shieldRecoil > 0) e.shieldRecoil = Math.max(0, e.shieldRecoil - dt * 9);

      // Knockback + Wall Crush + Domino Crowd Bowling!
      const kbSpd = Math.hypot(e.knockVx, e.knockVz);
      if (kbSpd > 0.2) {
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
          fx.spawnChips(e.x, 1.0, e.z, -e.knockVx, -e.knockVz, 6, 0xd8d2c8, 5.2, 0.9);
          e.knockVx *= -0.25;
          e.knockVz *= -0.25;
          e.bowling = false;
          this.applyDirectDamage(e, wallDmg, 0, 0, fx, cbs, true);
          if (!e.alive) continue;
        }

        const drag = Math.max(0, 1 - dt * 6.8);
        e.knockVx *= drag;
        e.knockVz *= drag;
        if (kbSpd < 4.5) e.bowling = false;
      } else {
        e.bowling = false;
      }

      // Movement & Melee AI (ZERO ranged shooters!)
      if (e.kind === 'swarm') {
        const spd = 4.35;
        e.yaw = Math.atan2(dirPX, dirPZ);
        if (distP > 0.95) {
          world.resolveCircleMove(e.x, e.z, e.x + dirPX * spd * dt, e.z + dirPZ * spd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
          e.walkPhase += dt * 11;
        } else if (e.attackCd <= 0) {
          e.attackCd = 0.85;
          cbs.onPlayerDamaged(8, dirPX, dirPZ);
        }
      } else if (e.kind === 'shield') {
        const targetYaw = Math.atan2(dirPX, dirPZ);
        const maxTurn = (e.shieldBroken ? 6.5 : 2.5) * dt;
        e.yaw = wrapAngle(e.yaw + Math.max(-maxTurn, Math.min(maxTurn, wrapAngle(targetYaw - e.yaw))));
        const spd = e.shieldBroken ? 4.4 : 2.95;
        if (distP > 1.35) {
          world.resolveCircleMove(e.x, e.z, e.x + dirPX * spd * dt, e.z + dirPZ * spd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
          e.walkPhase += dt * (e.shieldBroken ? 10 : 7);
        } else if (e.attackCd <= 0) {
          e.attackCd = 1.05;
          cbs.onPlayerDamaged(13, dirPX, dirPZ);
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
            e.ramTimer = 0.85;
            e.ramHitPlayer = false;
            fx.spawnShockRing(e.x, e.z, 2.2, 0xe89b4a, 0.22);
          }
        } else if (e.ramState === 'charge') {
          e.ramTimer -= dt;
          const cSpd = 13.8;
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

          // Slam into wall -> self-stun!
          if (mv.hitWall) {
            e.ramState = 'stunned';
            e.ramTimer = 2.0;
            fx.spawnShockRing(e.x, e.z, 3.0, 0xd8c6a8, 0.28);
            fx.spawnChips(e.x, 1.1, e.z, -e.ramDirX, -e.ramDirZ, 12, 0xb8b2a8, 6.5, 1.1);
            this.applyDirectDamage(e, 35, 0, 0, fx, cbs, true);
            if (!e.alive) continue;
          } else {
            // Plow right through smaller enemies in its path!
            for (let j = 0; j < this.enemies.length; j++) {
              const o = this.enemies[j];
              if (!o.alive || o.id === e.id || o.kind === 'ram' || o.kind === 'boss') continue;
              const od = Math.hypot(o.x - e.x, o.z - e.z);
              if (od < e.radius + o.radius + 0.2) {
                const side = (o.id % 2 === 0 ? 1 : -1);
                o.knockVx += (-e.ramDirZ * side + e.ramDirX * 0.6) * 12;
                o.knockVz += (e.ramDirX * side + e.ramDirZ * 0.6) * 12;
                o.bowling = true;
                this.applyDirectDamage(o, 22, 0, 0, fx, cbs, true);
              }
            }
            if (!e.ramHitPlayer && Math.hypot(player.x - e.x, player.z - e.z) <= 1.35) {
              e.ramHitPlayer = true;
              cbs.onPlayerDamaged(24, e.ramDirX, e.ramDirZ);
            }
            if (e.ramTimer <= 0) {
              e.ramState = 'march';
              e.ramTimer = 2.2;
            }
          }
        } else {
          const spd = 2.6;
          e.yaw = wrapAngle(e.yaw + wrapAngle(Math.atan2(dirPX, dirPZ) - e.yaw) * Math.min(1, dt * 4));
          world.resolveCircleMove(e.x, e.z, e.x + dirPX * spd * dt, e.z + dirPZ * spd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
          e.walkPhase += dt * 5.5;
          e.ramTimer -= dt;
          if (distP <= 11.5 && e.ramTimer <= 0) {
            e.ramState = 'windup';
            e.ramTimer = 0.58;
          }
        }
      } else {
        // 10:00 MELEE SIEGE BOSS: ARCHITEKTAS (Zero bullet spam!)
        if (e.bossPhase === 1 && e.hp <= e.maxHp * 0.5) {
          e.bossPhase = 2;
          cbs.onBossBanner('ARCHITEKTAS · 2 FAZĖ');
          const shattered = world.clearTemporaryWalls();
          for (const b of shattered) {
            fx.spawnShockRing(b.x, b.z, 3.8, 0xe89b4a, 0.35);
            fx.spawnChips(b.x, 1.2, b.z, 0, 1, 14, 0x8fa4b8, 7.5, 1.2);
          }
        }

        e.yaw = Math.atan2(dirPX, dirPZ);
        const spd = e.bossPhase === 2 ? 3.5 : 2.5;
        if (distP > 2.6) {
          world.resolveCircleMove(e.x, e.z, e.x + dirPX * spd * dt, e.z + dirPZ * spd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
        }

        e.bossWallTimer -= dt;
        if (e.bossWallTimer <= 0) {
          e.bossWallTimer = 8.5;
          world.clearTemporaryWalls();
          const ang = Math.atan2(dirPX, dirPZ);
          for (let k = 0; k < 3; k++) {
            const wa = ang + (k - 1) * 1.45;
            const wx = e.x + Math.sin(wa) * 7.5;
            const wz = e.z + Math.cos(wa) * 7.5;
            const horiz = Math.abs(Math.sin(wa)) < 0.7;
            world.spawnTemporarySteelWall(wx, wz, horiz ? 2.4 : 0.45, horiz ? 0.45 : 2.4, 2.6);
            fx.spawnShockRing(wx, wz, 2.4, 0x8ac6e8, 0.3);
          }
        }

        e.bossSlamTimer -= dt;
        if (e.bossSlamTimer <= 0 && distP <= 5.2) {
          e.bossSlamTimer = e.bossPhase === 2 ? 2.2 : 3.0;
          fx.spawnShockRing(e.x, e.z, 4.6, 0xe89b4a, 0.32);
          if (distP <= 4.6) cbs.onPlayerDamaged(22, dirPX, dirPZ);
        }

        e.bossPhalanxTimer -= dt;
        if (e.bossPhalanxTimer <= 0 && this.getLivingCount() < 45) {
          e.bossPhalanxTimer = e.bossPhase === 2 ? 6.5 : 9.0;
          this.spawnShieldPhalanx(
            e.x - dirPX * 3.5,
            e.z - dirPZ * 3.5,
            player.x,
            player.z,
            e.bossPhase === 2 ? 5 : 3,
            1.25,
            world
          );
        }
      }
    }

    // 2. Pairwise Crowd Separation + Domino Crowd Bowling Collisions!
    const len = this.enemies.length;
    for (let i = 0; i < len; i++) {
      const a = this.enemies[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < len; j++) {
        const b = this.enemies[j];
        if (!b.alive) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const minD = a.radius + b.radius;
        const dSq = dx * dx + dz * dz;
        if (dSq <= 0.0001 || dSq >= minD * minD) continue;

        const d = Math.sqrt(dSq);
        const nx = dx / d;
        const nz = dz / d;
        const push = (minD - d) * 0.42;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;

        // Domino bowling momentum transfer!
        if (a.bowling && !b.bowling && b.kind !== 'boss') {
          const spd = Math.hypot(a.knockVx, a.knockVz);
          if (spd > 5.8) {
            b.knockVx += a.knockVx * 0.72;
            b.knockVz += a.knockVz * 0.72;
            b.bowling = true;
            a.knockVx *= 0.45;
            a.knockVz *= 0.45;
            a.bowling = false;
            fx.spawnChips(b.x, 0.95, b.z, nx, nz, 5, 0xf2d99b, 5.2, 0.9);
            this.applyDirectDamage(b, dominoDmg, 0, 0, fx, cbs, true);
          }
        } else if (b.bowling && !a.bowling && a.kind !== 'boss') {
          const spd = Math.hypot(b.knockVx, b.knockVz);
          if (spd > 5.8) {
            a.knockVx += b.knockVx * 0.72;
            a.knockVz += b.knockVz * 0.72;
            a.bowling = true;
            b.knockVx *= 0.45;
            b.knockVz *= 0.45;
            b.bowling = false;
            fx.spawnChips(a.x, 0.95, a.z, -nx, -nz, 5, 0xf2d99b, 5.2, 0.9);
            this.applyDirectDamage(a, dominoDmg, 0, 0, fx, cbs, true);
          }
        }
      }
    }

    // 3. Batch-write all InstancedMesh matrices (under 10 draw calls total!)
    let swIdx = 0;
    let ramIdx = 0;
    let shIdx = 0;
    const shieldCounts = [0, 0, 0, 0];
    let bossVisible = false;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      const aliveScale = e.alive ? 1.0 : Math.max(0.02, 1 - e.dissolveProgress * e.dissolveProgress);

      if (e.kind === 'boss') {
        bossVisible = true;
        this.bossGroup.visible = true;
        this.bossGroup.position.set(e.x, 0, e.z);
        this.bossGroup.rotation.y = e.yaw;
        this.bossGroup.scale.setScalar(aliveScale);
        this.bossMat.emissive.setHex(e.hitFlash > 0 ? 0xa8b2bc : 0x0c0f14);
        continue;
      }

      if (shIdx < MAX_SWARM_INST + MAX_RAM_INST && e.alive) {
        this.tmpPos.set(e.x, 0.025, e.z);
        this.tmpQuat.identity();
        this.tmpScale.setScalar(e.kind === 'ram' ? 1.7 : 1.0);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.shadowMesh.setMatrixAt(shIdx++, this.tmpMat);
      }

      if (e.kind === 'ram') {
        if (ramIdx >= MAX_RAM_INST) continue;
        const bob = e.alive ? Math.abs(Math.sin(e.walkPhase)) * 0.06 : 0;
        const lean = e.ramState === 'charge' ? 0.34 : e.ramState === 'windup' ? -0.18 : 0;
        this.tmpPos.set(e.x, (0.98 + bob) * aliveScale, e.z);
        this.tmpEuler.set(lean, e.yaw, 0);
        this.tmpQuat.setFromEuler(this.tmpEuler);
        this.tmpScale.setScalar(aliveScale);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.ramBodyMesh.setMatrixAt(ramIdx, this.tmpMat);

        const col = e.hitFlash > 0 ? 0xdde4ec : e.ramState === 'windup' || e.ramState === 'charge' ? 0xc85838 : e.ramState === 'stunned' ? 0x5c6672 : 0x484e58;
        this.ramBodyMesh.setColorAt(ramIdx, this.tmpColor.setHex(col));

        this.tmpPos.set(e.x, (1.82 + bob) * aliveScale, e.z);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.ramHeadMesh.setMatrixAt(ramIdx, this.tmpMat);
        this.ramHeadMesh.setColorAt(ramIdx, this.tmpColor.setHex(e.hitFlash > 0 ? 0xffffff : 0x7c5c54));
        ramIdx++;
        continue;
      }

      // Swarm & Shield-Bearer bodies share the same 2 InstancedMeshes
      if (swIdx >= MAX_SWARM_INST) continue;
      const bob = e.alive ? Math.abs(Math.sin(e.walkPhase)) * 0.06 : 0;
      const isShield = e.kind === 'shield';
      const bodyTilt = e.bowling ? -0.45 : isShield ? 0.06 : 0.16;

      this.tmpPos.set(e.x, (0.72 + bob) * aliveScale, e.z);
      this.tmpEuler.set(bodyTilt, e.yaw, 0);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.set(isShield ? 1.15 * aliveScale : aliveScale, aliveScale, isShield ? 1.1 * aliveScale : aliveScale);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.swarmBodyMesh.setMatrixAt(swIdx, this.tmpMat);

      const bCol = e.hitFlash > 0 ? 0xe0e6ec : isShield ? 0x333f4d : 0x6e3130;
      this.swarmBodyMesh.setColorAt(swIdx, this.tmpColor.setHex(bCol));

      this.tmpPos.set(e.x, (1.32 + bob) * aliveScale, e.z);
      this.tmpScale.setScalar(aliveScale);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.swarmHeadMesh.setMatrixAt(swIdx, this.tmpMat);
      this.swarmHeadMesh.setColorAt(swIdx, this.tmpColor.setHex(e.hitFlash > 0 ? 0xffffff : 0xc8b8a4));
      swIdx++;

      // 5-stage denting steel shield instance
      if (isShield && e.alive && !e.shieldBroken && e.shieldStage >= 0 && e.shieldStage <= 3) {
        const st = e.shieldStage as 0 | 1 | 2 | 3;
        const idx = shieldCounts[st];
        if (idx < MAX_SHIELD_INST) {
          const fwdX = Math.sin(e.yaw);
          const fwdZ = Math.cos(e.yaw);
          const reach = 0.44 - e.shieldRecoil * 0.14;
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

    if (!bossVisible) this.bossGroup.visible = false;

    this.shadowMesh.count = shIdx;
    this.shadowMesh.instanceMatrix.needsUpdate = true;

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
