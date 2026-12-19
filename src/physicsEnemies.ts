import * as THREE from 'three';
import {
  BallisticSystem,
  Bullet,
  EnemyHitQuery,
  PhysicsFx,
  PhysicsPlayer
} from './physicsCombat';
import { PhysicsWorld } from './physicsWorld';

export type PhysicsEnemyKind = 'raider' | 'skirmisher' | 'riot' | 'tether' | 'juggernaut' | 'boss';

interface ArmorPlates4 {
  hp: [number, number, number, number]; // 0: front, 1: back, 2: right, 3: left
  meshes: [THREE.Mesh, THREE.Mesh, THREE.Mesh, THREE.Mesh];
}

export interface PhysicsEnemy {
  id: number;
  kind: PhysicsEnemyKind;
  alive: boolean;
  dissolveProgress: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  knockVx: number;
  knockVz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  radius: number;
  hitFlash: number;
  burnTimer: number;
  burnTick: number;
  walkPhase: number;
  flankSign: number;
  actionTimer: number;

  // Raider lunge state
  subState: 'hunt' | 'windup' | 'lunge';
  subTimer: number;
  lungeDirX: number;
  lungeDirZ: number;
  lungeHitDone: boolean;

  // 5-Stage Deforming Riot Shield (stages 1,2,3,4 -> 5 destroyed)
  shieldHp: number;
  shieldMaxHp: number;
  shieldStage: number; // 0..3 visible, 4 = shattered/gone
  shieldBroken: boolean;
  shieldRecoil: number;

  // Boss timers
  bossPhase: number;
  bossWallTimer: number;
  bossShockTimer: number;
  bossSummonTimer: number;

  root: THREE.Group;
  body: THREE.Group;
  shieldMesh: THREE.Mesh | null;
  gravityRing: THREE.Mesh | null;
  plates: ArmorPlates4 | null;
  mats: THREE.MeshLambertMaterial[];
  baseHex: number[];
}

export interface EnemyCallbacks {
  onPlayerDamaged: (dmg: number, dirX: number, dirZ: number) => void;
  onEnemyKilled: (enemy: PhysicsEnemy, viaRicochet: boolean) => void;
  onShockwave: (x: number, z: number, radius: number, force: number, damage: number, color: number, ignites: boolean) => void;
  onBossBanner: (text: string) => void;
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Generates 4 progressively dented, crumpled, jagged shield geometries matching the 5-stage sketch:
 * Stage 0 (1): Clean tall steel rectangle
 * Stage 1 (2): Dented edges & warped top-right corner
 * Stage 2 (3): Heavily battered, torn silhouette, narrower
 * Stage 3 (4): Tiny mangled scrap of metal
 * (Stage 4 / 5 = shattered & invisible)
 */
function createShieldStageGeometry(stage: 0 | 1 | 2 | 3): THREE.BufferGeometry {
  if (stage === 0) {
    return new THREE.BoxGeometry(0.98, 1.28, 0.11);
  }
  const shape = new THREE.Shape();
  if (stage === 1) {
    // Stage 2: first big dents & bent corner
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
    // Stage 3: heavily crumpled & torn jagged steel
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
    // Stage 4: small battered scrap barely covering chest
    shape.moveTo(-0.18, -0.32);
    shape.lineTo(0.15, -0.24);
    shape.lineTo(0.20, 0.08);
    shape.lineTo(0.06, 0.30);
    shape.lineTo(-0.16, 0.20);
    shape.lineTo(-0.10, -0.04);
    shape.closePath();
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.1,
    bevelEnabled: false,
    curveSegments: 1
  });
  geo.translate(0, 0, -0.05);

  // Add subtle 3D crumple bend along Z so light catches the dents!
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

export class PhysicsEnemyManager {
  readonly group = new THREE.Group();
  readonly enemies: PhysicsEnemy[] = [];
  private nextId = 1;
  private readonly moveOut = { x: 0, z: 0 };
  private readonly hitQueryScratch: EnemyHitQuery[] = [];

  // Shared geometries (120 FPS Chromebook-safe even with 35+ enemies)
  private readonly shadowGeo: THREE.CircleGeometry;
  private readonly shadowMat: THREE.MeshBasicMaterial;

  private readonly raiderBodyGeo = new THREE.BoxGeometry(0.42, 0.9, 0.28);
  private readonly raiderHeadGeo = new THREE.SphereGeometry(0.15, 6, 5);

  private readonly skirmBodyGeo = new THREE.BoxGeometry(0.44, 0.96, 0.28);
  private readonly skirmGunGeo = new THREE.BoxGeometry(0.08, 0.09, 0.56);

  private readonly riotBodyGeo = new THREE.BoxGeometry(0.54, 1.08, 0.34);
  private readonly riotHeadGeo = new THREE.SphereGeometry(0.16, 7, 5);
  private readonly shieldStageGeos: [
    THREE.BufferGeometry,
    THREE.BufferGeometry,
    THREE.BufferGeometry,
    THREE.BufferGeometry
  ];

  private readonly tetherBodyGeo = new THREE.CylinderGeometry(0.24, 0.34, 1.45, 6);
  private readonly tetherCoreGeo = new THREE.OctahedronGeometry(0.28, 0);
  private readonly gravityRingGeo: THREE.RingGeometry;

  private readonly jugBodyGeo = new THREE.BoxGeometry(0.86, 1.32, 0.62);
  private readonly jugHeadGeo = new THREE.BoxGeometry(0.36, 0.32, 0.34);
  private readonly plateFBGeo = new THREE.BoxGeometry(0.92, 1.02, 0.14);
  private readonly plateLRGeo = new THREE.BoxGeometry(0.14, 1.02, 0.68);

  private readonly bossBodyGeo = new THREE.CylinderGeometry(0.58, 0.72, 2.05, 8);
  private readonly bossCrownGeo = new THREE.OctahedronGeometry(0.42, 0);

  constructor() {
    this.shadowGeo = new THREE.CircleGeometry(0.48, 8);
    this.shadowGeo.rotateX(-Math.PI * 0.5);
    this.shadowMat = new THREE.MeshBasicMaterial({
      color: 0x05070a,
      transparent: true,
      opacity: 0.48,
      depthWrite: false
    });
    this.shieldStageGeos = [
      createShieldStageGeometry(0),
      createShieldStageGeometry(1),
      createShieldStageGeometry(2),
      createShieldStageGeometry(3)
    ];
    this.gravityRingGeo = new THREE.RingGeometry(4.1, 4.3, 28);
    this.gravityRingGeo.rotateX(-Math.PI * 0.5);
  }

  clear(): void {
    for (const e of this.enemies) {
      this.group.remove(e.root);
      for (const m of e.mats) m.dispose();
    }
    this.enemies.length = 0;
  }

  getLivingCount(): number {
    let n = 0;
    for (let i = 0; i < this.enemies.length; i++) if (this.enemies[i].alive) n++;
    return n;
  }

  getActiveBoss(): PhysicsEnemy | null {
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
        this.hitQueryScratch.push({
          id: e.id,
          x: e.x,
          z: e.z,
          radius: e.radius,
          hasFrontShield: e.kind === 'riot' && !e.shieldBroken,
          yaw: e.yaw,
          isArmored: e.kind === 'juggernaut',
          gravityPullRadius: e.kind === 'tether' ? 4.4 : 0
        });
      } else {
        const q = this.hitQueryScratch[count];
        q.id = e.id;
        q.x = e.x;
        q.z = e.z;
        q.radius = e.radius;
        q.hasFrontShield = e.kind === 'riot' && !e.shieldBroken;
        q.yaw = e.yaw;
        q.isArmored = e.kind === 'juggernaut';
        q.gravityPullRadius = e.kind === 'tether' ? 4.4 : 0;
      }
      count++;
    }
    this.hitQueryScratch.length = count;
    return this.hitQueryScratch;
  }

  spawn(kind: PhysicsEnemyKind, x: number, z: number, diffMul = 1.0): PhysicsEnemy {
    const id = this.nextId++;
    const root = new THREE.Group();
    root.position.set(x, 0, z);

    const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    shadow.position.y = 0.025;
    if (kind === 'juggernaut') shadow.scale.setScalar(1.65);
    else if (kind === 'boss') shadow.scale.setScalar(2.1);
    root.add(shadow);

    const body = new THREE.Group();
    root.add(body);

    const mats: THREE.MeshLambertMaterial[] = [];
    const baseHex: number[] = [];
    const makeMat = (hex: number) => {
      const m = new THREE.MeshLambertMaterial({ color: hex, flatShading: true });
      mats.push(m);
      baseHex.push(hex);
      return m;
    };

    let shieldMesh: THREE.Mesh | null = null;
    let gravityRing: THREE.Mesh | null = null;
    let plates: ArmorPlates4 | null = null;
    let maxHp = 34;
    let radius = 0.42;
    let shieldMaxHp = 0;

    if (kind === 'raider') {
      // Unarmored, fast, aggressive flanker-lunger
      maxHp = Math.round(30 * diffMul);
      radius = 0.41;
      const mBody = makeMat(0x6e3130);
      const mHead = makeMat(0xcbb9a6);
      const torso = new THREE.Mesh(this.raiderBodyGeo, mBody);
      torso.position.y = 0.68;
      torso.castShadow = true;
      const head = new THREE.Mesh(this.raiderHeadGeo, mHead);
      head.position.set(0, 1.24, 0.06);
      body.add(torso, head);
    } else if (kind === 'skirmisher') {
      // Unarmored agile ranged shooter
      maxHp = Math.round(36 * diffMul);
      radius = 0.42;
      const mBody = makeMat(0x525d4c);
      const mHead = makeMat(0xc8b8a4);
      const mGun = makeMat(0x23272c);
      const torso = new THREE.Mesh(this.skirmBodyGeo, mBody);
      torso.position.y = 0.72;
      torso.castShadow = true;
      const head = new THREE.Mesh(this.raiderHeadGeo, mHead);
      head.position.set(0, 1.32, 0.04);
      const gun = new THREE.Mesh(this.skirmGunGeo, mGun);
      gun.position.set(-0.24, 0.88, 0.28);
      body.add(torso, head, gun);
    } else if (kind === 'riot') {
      // Rare Elite with 5-Stage Deforming / Denting Steel Shield!
      maxHp = Math.round(68 * diffMul);
      shieldMaxHp = Math.round(95 * diffMul);
      radius = 0.52;
      const mBody = makeMat(0x2f3742);
      const mHead = makeMat(0xc4b6a4);
      const mShield = makeMat(0x889cb0);
      const torso = new THREE.Mesh(this.riotBodyGeo, mBody);
      torso.position.y = 0.78;
      torso.castShadow = true;
      const head = new THREE.Mesh(this.riotHeadGeo, mHead);
      head.position.set(0, 1.46, 0.04);
      shieldMesh = new THREE.Mesh(this.shieldStageGeos[0], mShield);
      shieldMesh.position.set(0.06, 0.84, 0.44);
      shieldMesh.rotation.y = 0.22;
      shieldMesh.castShadow = true;
      body.add(torso, head, shieldMesh);
    } else if (kind === 'tether') {
      maxHp = Math.round(78 * diffMul);
      radius = 0.48;
      const mHull = makeMat(0x2d2b3d);
      const mCore = makeMat(0x9b8ce8);
      mCore.emissive.setHex(0x3a2d75);
      const hull = new THREE.Mesh(this.tetherBodyGeo, mHull);
      hull.position.y = 1.15;
      hull.castShadow = true;
      const core = new THREE.Mesh(this.tetherCoreGeo, mCore);
      core.position.y = 2.08;
      gravityRing = new THREE.Mesh(
        this.gravityRingGeo,
        new THREE.MeshBasicMaterial({
          color: 0x9b8ce8,
          transparent: true,
          opacity: 0.2,
          side: THREE.DoubleSide,
          depthWrite: false
        })
      );
      gravityRing.position.y = 0.06;
      root.add(gravityRing);
      body.add(hull, core);
    } else if (kind === 'juggernaut') {
      maxHp = Math.round(145 * diffMul);
      radius = 0.78;
      const mCore = makeMat(0x6e3634);
      const mHead = makeMat(0x42464e);
      const torso = new THREE.Mesh(this.jugBodyGeo, mCore);
      torso.position.y = 0.98;
      torso.castShadow = true;
      const head = new THREE.Mesh(this.jugHeadGeo, mHead);
      head.position.set(0, 1.78, 0.04);
      body.add(torso, head);

      const pMatF = makeMat(0x7d8690);
      const pMatB = makeMat(0x7d8690);
      const pMatR = makeMat(0x7d8690);
      const pMatL = makeMat(0x7d8690);
      const pF = new THREE.Mesh(this.plateFBGeo, pMatF);
      pF.position.set(0, 0.98, 0.41);
      const pB = new THREE.Mesh(this.plateFBGeo, pMatB);
      pB.position.set(0, 0.98, -0.41);
      const pR = new THREE.Mesh(this.plateLRGeo, pMatR);
      pR.position.set(-0.52, 0.98, 0);
      const pL = new THREE.Mesh(this.plateLRGeo, pMatL);
      pL.position.set(0.52, 0.98, 0);
      body.add(pF, pB, pR, pL);

      const plateHp = Math.round(55 * diffMul);
      plates = {
        hp: [plateHp, plateHp, plateHp, plateHp],
        meshes: [pF, pB, pR, pL]
      };
    } else {
      // 10-MINUTE CLIMAX BOSS: ARCHITEKTAS
      maxHp = Math.round(920 * diffMul);
      radius = 0.98;
      const mBody = makeMat(0x282f3a);
      const mCrown = makeMat(0xe89b4a);
      mCrown.emissive.setHex(0x6e3a10);
      const hull = new THREE.Mesh(this.bossBodyGeo, mBody);
      hull.position.y = 1.15;
      hull.castShadow = true;
      const crown = new THREE.Mesh(this.bossCrownGeo, mCrown);
      crown.position.y = 2.48;
      body.add(hull, crown);
    }

    this.group.add(root);

    const e: PhysicsEnemy = {
      id,
      kind,
      alive: true,
      dissolveProgress: 0,
      x,
      z,
      vx: 0,
      vz: 0,
      knockVx: 0,
      knockVz: 0,
      yaw: Math.random() * Math.PI * 2,
      hp: maxHp,
      maxHp,
      radius,
      hitFlash: 0,
      burnTimer: 0,
      burnTick: 0,
      walkPhase: Math.random() * 6.28,
      flankSign: id % 2 === 0 ? 1 : -1,
      actionTimer: 0.9 + Math.random() * 1.1,
      subState: 'hunt',
      subTimer: 0,
      lungeDirX: 0,
      lungeDirZ: 1,
      lungeHitDone: false,
      shieldHp: shieldMaxHp,
      shieldMaxHp,
      shieldStage: 0,
      shieldBroken: kind !== 'riot',
      shieldRecoil: 0,
      bossPhase: 1,
      bossWallTimer: 2.0,
      bossShockTimer: 3.4,
      bossSummonTimer: 7.0,
      root,
      body,
      shieldMesh,
      gravityRing,
      plates,
      mats,
      baseHex
    };
    this.enemies.push(e);
    return e;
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
    cbs: EnemyCallbacks,
    straightDamageMul: number
  ): { reflected: boolean; nx: number; nz: number; armorHit: boolean; killed: boolean } {
    const e = this.enemies.find((u) => u.id === enemyId);
    if (!e || !e.alive) return { reflected: false, nx: 0, nz: 1, armorHit: false, killed: false };

    const fwdX = Math.sin(e.yaw);
    const fwdZ = Math.cos(e.yaw);
    const rightX = -Math.cos(e.yaw);
    const rightZ = Math.sin(e.yaw);

    // 1. 5-STAGE DEFORMING / DENTING RIOT SHIELD
    if (e.kind === 'riot' && !e.shieldBroken && e.shieldMesh) {
      const dot = dirX * fwdX + dirZ * fwdZ;
      // As the shield crumples & shrinks (stages 0..3), its blocking cone narrows so side shots slip past!
      const blockDotThreshold = e.shieldStage === 0 ? -0.22 : e.shieldStage === 1 ? -0.32 : e.shieldStage === 2 ? -0.46 : -0.62;
      if (dot < blockDotThreshold) {
        const shredMul = 1 + player.getModRank('skv_armor_shred') * 0.5;
        const shieldDmg = bullet.damage * (bullet.isOmega ? 2.4 : 1.0) * shredMul;
        e.shieldHp -= shieldDmg;
        e.shieldRecoil = 1.0;
        e.knockVx += dirX * bullet.knockback * 0.35;
        e.knockVz += dirZ * bullet.knockback * 0.35;

        if (e.shieldHp <= 0) {
          // STAGE 5: Shield completely shatters & disappears!
          e.shieldHp = 0;
          e.shieldStage = 4;
          e.shieldBroken = true;
          e.shieldMesh.visible = false;
          fx.spawnChips(hitX, 1.0, hitZ, -dirX, -dirZ, 16, 0x9fb4c8, 8.2, 1.2);
          fx.spawnShockRing(e.x, e.z, 2.4, 0xffd78a, 0.22);
        } else {
          const frac = e.shieldHp / Math.max(1, e.shieldMaxHp);
          const nextStage: 0 | 1 | 2 | 3 =
            frac <= 0.25 ? 3 : frac <= 0.52 ? 2 : frac <= 0.78 ? 1 : 0;
          if (nextStage !== e.shieldStage) {
            e.shieldStage = nextStage;
            e.shieldMesh.geometry = this.shieldStageGeos[nextStage];
            fx.spawnChips(hitX, 1.05, hitZ, -dirX, -dirZ, 10, 0x9fb4c8, 6.8, 1.05);
          }
        }

        // Deflect regular bullets off the dented shield angle; Omega punches straight through on break
        if (!bullet.isOmega) {
          const sYaw = e.yaw + 0.22 + (e.shieldStage * 0.08 * (e.id % 2 === 0 ? 1 : -1));
          return {
            reflected: true,
            nx: Math.sin(sYaw),
            nz: Math.cos(sYaw),
            armorHit: true,
            killed: false
          };
        }
      }
    }

    const effectiveMul = bullet.bounceCount > 0 ? 1.0 : straightDamageMul;
    let dmg = bullet.damage * effectiveMul;
    let armorHit = false;

    // 2. ABLATIVE JUGGERNAUT: 4 Directional Destructible Armor Plates
    if (e.kind === 'juggernaut' && e.plates) {
      const toHitX = hitX - e.x;
      const toHitZ = hitZ - e.z;
      const localF = toHitX * fwdX + toHitZ * fwdZ;
      const localR = toHitX * rightX + toHitZ * rightZ;
      let sideIdx: 0 | 1 | 2 | 3 = 0;
      if (Math.abs(localF) >= Math.abs(localR)) sideIdx = localF >= 0 ? 0 : 1;
      else sideIdx = localR >= 0 ? 2 : 3;

      if (e.plates.hp[sideIdx] > 0) {
        armorHit = true;
        const shredMul = 1 + player.getModRank('skv_armor_shred') * 0.5;
        e.plates.hp[sideIdx] -= dmg * shredMul;
        dmg *= 0.25;
        fx.spawnChips(hitX, 1.05, hitZ, -dirX, -dirZ, 6, 0xffd78a, 5.8, 0.9);

        if (e.plates.hp[sideIdx] <= 0) {
          e.plates.hp[sideIdx] = 0;
          e.plates.meshes[sideIdx].visible = false;
          fx.spawnChips(hitX, 1.1, hitZ, -dirX, -dirZ, 14, 0x9aa4b0, 8.2, 1.25);
          for (const o of this.enemies) {
            if (!o.alive || o.id === e.id) continue;
            if (Math.hypot(o.x - e.x, o.z - e.z) <= 3.2) {
              this.applyDirectDamage(o, 28, (o.x - e.x) * 2, (o.z - e.z) * 2, fx, cbs, false);
            }
          }
        }
      }
    }

    // Interrupt Raider windup/lunge if hit by high knockback
    if (e.kind === 'raider' && e.subState !== 'hunt' && bullet.knockback >= 5.0) {
      e.subState = 'hunt';
      e.actionTimer = 1.1;
    }

    const kinMul = 1 + player.getModRank('kin_impact') * 0.35;
    const kbScale = e.kind === 'boss' ? 0.2 : e.kind === 'juggernaut' ? 0.45 : 1.0;
    const killed = this.applyDirectDamage(
      e,
      dmg,
      dirX * bullet.knockback * kinMul * kbScale,
      dirZ * bullet.knockback * kinMul * kbScale,
      fx,
      cbs,
      bullet.bounceCount > 0
    );

    return { reflected: false, nx: -dirX, nz: -dirZ, armorHit, killed };
  }

  applyDirectDamage(
    e: PhysicsEnemy,
    dmg: number,
    impVx: number,
    impVz: number,
    fx: PhysicsFx,
    cbs: EnemyCallbacks,
    viaRicochet: boolean
  ): boolean {
    if (!e.alive) return false;
    e.hp -= dmg;
    e.hitFlash = 0.085;
    e.knockVx += impVx;
    e.knockVz += impVz;
    fx.spawnChips(e.x, 1.0, e.z, impVx, impVz, 4, 0x9e2228, 4.8, 0.85);

    if (e.hp <= 0) {
      e.alive = false;
      e.dissolveProgress = 0;
      if (e.gravityRing) e.gravityRing.visible = false;

      if (e.kind === 'tether') {
        fx.spawnShockRing(e.x, e.z, 5.2, 0x9b8ce8, 0.32);
        fx.spawnChips(e.x, 1.1, e.z, 0, 1, 14, 0x9b8ce8, 6.2, 1.05);
        for (const o of this.enemies) {
          if (!o.alive || o.id === e.id) continue;
          const dx = e.x - o.x;
          const dz = e.z - o.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.3 && d <= 5.6) {
            o.knockVx += (dx / d) * 11.0;
            o.knockVz += (dz / d) * 11.0;
          }
        }
      }

      cbs.onEnemyKilled(e, viaRicochet);
      return true;
    }
    return false;
  }

  applyShockwaveToEnemies(
    cx: number,
    cz: number,
    radius: number,
    force: number,
    damage: number,
    ignites: boolean,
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
      const fall = Math.max(0.35, 1 - d / radius);
      const scale = e.kind === 'boss' ? 0.22 : e.kind === 'juggernaut' ? 0.55 : 1.0;
      if (ignites) e.burnTimer = Math.max(e.burnTimer, 3.2);
      if (e.kind === 'raider') e.subState = 'hunt';
      this.applyDirectDamage(
        e,
        damage * fall,
        (dx / d) * force * fall * scale,
        (dz / d) * force * fall * scale,
        fx,
        cbs,
        false
      );
    }
  }

  update(
    dt: number,
    player: PhysicsPlayer,
    world: PhysicsWorld,
    ballistics: BallisticSystem,
    fx: PhysicsFx,
    cbs: EnemyCallbacks
  ): void {
    const wallSlamBonus = player.getModRank('kin_impact') * 28;
    const vacuumRank = player.getModRank('sleg_vacuum');
    const hotCasingRank = player.getModRank('term_hot_casings');
    const now = performance.now() * 0.001;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];

      if (!e.alive) {
        e.dissolveProgress += dt / 0.3;
        const s = Math.max(0.01, 1 - e.dissolveProgress * e.dissolveProgress);
        e.body.scale.set(s, s * 0.72, s);
        if (e.dissolveProgress >= 1) {
          fx.spawnChips(e.x, 0.45, e.z, 0, 1, 4, e.baseHex[0] ?? 0x454d58, 3.8, 0.8);
          this.group.remove(e.root);
          for (const m of e.mats) m.dispose();
          this.enemies.splice(i, 1);
        }
        continue;
      }

      const toPX = player.x - e.x;
      const toPZ = player.z - e.z;
      const distP = Math.hypot(toPX, toPZ) || 0.001;
      if (e.kind !== 'boss' && distP > 48) {
        this.group.remove(e.root);
        for (const m of e.mats) m.dispose();
        this.enemies.splice(i, 1);
        continue;
      }
      const dirPX = toPX / distP;
      const dirPZ = toPZ / distP;

      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.actionTimer = Math.max(0, e.actionTimer - dt);
      if (e.shieldRecoil > 0) {
        e.shieldRecoil = Math.max(0, e.shieldRecoil - dt * 8.5);
        if (e.shieldMesh && !e.shieldBroken) {
          e.shieldMesh.position.z = 0.44 - e.shieldRecoil * 0.14;
          e.shieldMesh.rotation.z = Math.sin(e.shieldRecoil * 14) * 0.12;
        }
      }

      if (e.burnTimer > 0) {
        e.burnTimer = Math.max(0, e.burnTimer - dt);
        e.burnTick += dt;
        if (e.burnTick >= 0.4) {
          e.burnTick = 0;
          fx.spawnChips(e.x, 0.9, e.z, 0, 1, 2, 0xe87d4a, 2.8, 0.75);
          this.applyDirectDamage(e, 11, 0, 0, fx, cbs, false);
          if (!e.alive) continue;
        }
      }

      if (hotCasingRank > 0) {
        for (let si = 0; si < fx.shells.length; si++) {
          const sh = fx.shells[si];
          if (!sh.active || !sh.hot) continue;
          const sdx = e.x - sh.x;
          const sdz = e.z - sh.z;
          if (sdx * sdx + sdz * sdz <= (e.radius + 0.55) * (e.radius + 0.55)) {
            e.burnTimer = Math.max(e.burnTimer, 1.6);
            break;
          }
        }
      }

      let slowMul = 1.0;
      for (let fi = 0; fi < ballistics.fields.length; fi++) {
        const f = ballistics.fields[fi];
        if (!f.active) continue;
        const fdx = f.x - e.x;
        const fdz = f.z - e.z;
        const fd = Math.hypot(fdx, fdz);
        if (fd <= f.radius) {
          slowMul = 0.42;
          if (vacuumRank > 0 && fd > 0.35) {
            e.knockVx += (fdx / fd) * (5.5 + vacuumRank * 2.5) * dt;
            e.knockVz += (fdz / fd) * (5.5 + vacuumRank * 2.5) * dt;
          }
        }
      }

      const kbSpd = Math.hypot(e.knockVx, e.knockVz);
      if (kbSpd > 0.15) {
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
        if (mv.hitWall && kbSpd > 6.5) {
          const slamDmg = 20 + wallSlamBonus;
          fx.spawnChips(e.x, 1.0, e.z, -e.knockVx, -e.knockVz, 7, 0xd8d2c8, 5.2, 0.95);
          e.knockVx *= -0.25;
          e.knockVz *= -0.25;
          this.applyDirectDamage(e, slamDmg, 0, 0, fx, cbs, false);
          if (!e.alive) continue;
        }
        const drag = Math.max(0, 1 - dt * 7.5);
        e.knockVx *= drag;
        e.knockVz *= drag;
      }

      // Reset pose
      e.body.rotation.x = 0;

      if (e.kind === 'raider') {
        if (e.subState === 'windup') {
          e.subTimer -= dt;
          e.lungeDirX = dirPX;
          e.lungeDirZ = dirPZ;
          e.yaw = Math.atan2(dirPX, dirPZ);
          e.body.position.y = -0.18;
          e.body.rotation.x = 0.36;
          if (e.subTimer <= 0) {
            e.subState = 'lunge';
            e.subTimer = 0.25;
            e.lungeHitDone = false;
          }
        } else if (e.subState === 'lunge') {
          e.subTimer -= dt;
          const lSpd = 12.2 * slowMul;
          world.resolveCircleMove(e.x, e.z, e.x + e.lungeDirX * lSpd * dt, e.z + e.lungeDirZ * lSpd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
          e.body.rotation.x = 0.48;
          if (!e.lungeHitDone && Math.hypot(player.x - e.x, player.z - e.z) <= 1.15) {
            e.lungeHitDone = true;
            cbs.onPlayerDamaged(12, e.lungeDirX, e.lungeDirZ);
          }
          if (e.subTimer <= 0) {
            e.subState = 'hunt';
            e.actionTimer = 1.45;
          }
        } else {
          // Fast flanking swarm pressure
          const flank = distP > 5.0 ? 0.42 : 0.12;
          const mx = dirPX - dirPZ * e.flankSign * flank;
          const mz = dirPZ + dirPX * e.flankSign * flank;
          const ml = Math.hypot(mx, mz) || 1;
          const spd = 4.5 * slowMul;
          world.resolveCircleMove(e.x, e.z, e.x + (mx / ml) * spd * dt, e.z + (mz / ml) * spd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
          e.yaw = Math.atan2(mx, mz);
          e.walkPhase += dt * 11 * slowMul;
          e.body.position.y = Math.abs(Math.sin(e.walkPhase)) * 0.07;
          if (distP <= 4.4 && e.actionTimer <= 0) {
            e.subState = 'windup';
            e.subTimer = 0.34;
          }
        }
      } else if (e.kind === 'skirmisher') {
        e.yaw = Math.atan2(dirPX, dirPZ);
        const spd = 3.5 * slowMul;
        if (distP > 11.5) {
          world.resolveCircleMove(e.x, e.z, e.x + dirPX * spd * dt, e.z + dirPZ * spd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
        } else if (distP < 6.5) {
          world.resolveCircleMove(e.x, e.z, e.x - dirPX * spd * 0.85 * dt, e.z - dirPZ * spd * 0.85 * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
        } else {
          world.resolveCircleMove(
            e.x,
            e.z,
            e.x - dirPZ * e.flankSign * spd * 0.75 * dt,
            e.z + dirPX * e.flankSign * spd * 0.75 * dt,
            e.radius,
            this.moveOut
          );
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
        }
        e.walkPhase += dt * 8 * slowMul;
        e.body.position.y = Math.abs(Math.sin(e.walkPhase)) * 0.05;
        if (e.actionTimer <= 0 && distP <= 16.5) {
          e.actionTimer = 1.9 + Math.random() * 0.5;
          const aimA = Math.atan2(dirPX, dirPZ) + (Math.random() - 0.5) * 0.08;
          ballistics.spawnBullet({
            fromPlayer: false,
            x: e.x + Math.sin(aimA) * 0.55,
            z: e.z + Math.cos(aimA) * 0.55,
            dirX: Math.sin(aimA),
            dirZ: Math.cos(aimA),
            speed: 14.5,
            damage: 11,
            knockback: 2.5,
            bouncesLeft: 0,
            maxLife: 1.8,
            color: 0xe86c52
          });
        }
      } else if (e.kind === 'riot') {
        const targetYaw = Math.atan2(dirPX, dirPZ);
        const maxTurn = (e.shieldBroken ? 6.5 : 2.7) * dt * slowMul;
        const diff = wrapAngle(targetYaw - e.yaw);
        e.yaw = wrapAngle(e.yaw + Math.max(-maxTurn, Math.min(maxTurn, diff)));
        const spd = (e.shieldBroken ? 4.2 : 2.95) * slowMul;
        if (distP > 1.55) {
          world.resolveCircleMove(e.x, e.z, e.x + dirPX * spd * dt, e.z + dirPZ * spd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
          e.walkPhase += dt * (e.shieldBroken ? 10 : 7) * slowMul;
          e.body.position.y = Math.abs(Math.sin(e.walkPhase)) * 0.06;
        } else if (e.actionTimer <= 0) {
          e.actionTimer = 1.1;
          cbs.onPlayerDamaged(15, dirPX, dirPZ);
        }
      } else if (e.kind === 'tether') {
        e.yaw = Math.atan2(dirPX, dirPZ);
        const spd = 2.6 * slowMul;
        if (distP > 7.5) {
          world.resolveCircleMove(e.x, e.z, e.x + dirPX * spd * dt, e.z + dirPZ * spd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
        } else {
          world.resolveCircleMove(e.x, e.z, e.x - dirPZ * spd * 0.7 * dt, e.z + dirPX * spd * 0.7 * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
        }
        e.body.position.y = Math.sin(now * 3.8 + e.id) * 0.14;
        if (e.actionTimer <= 0 && distP <= 15.5) {
          e.actionTimer = 2.1;
          ballistics.spawnBullet({
            fromPlayer: false,
            x: e.x + dirPX * 0.6,
            z: e.z + dirPZ * 0.6,
            dirX: dirPX,
            dirZ: dirPZ,
            speed: 12.5,
            damage: 14,
            knockback: 3,
            bouncesLeft: 0,
            maxLife: 2.2,
            color: 0xb0a2f5
          });
        }
      } else if (e.kind === 'juggernaut') {
        const targetYaw = Math.atan2(dirPX, dirPZ);
        const maxTurn = 2.3 * dt * slowMul;
        const diff = wrapAngle(targetYaw - e.yaw);
        e.yaw = wrapAngle(e.yaw + Math.max(-maxTurn, Math.min(maxTurn, diff)));
        const spd = 2.6 * slowMul;
        if (distP > 2.2) {
          world.resolveCircleMove(e.x, e.z, e.x + dirPX * spd * dt, e.z + dirPZ * spd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
          e.walkPhase += dt * 5.5 * slowMul;
          e.body.position.y = Math.abs(Math.sin(e.walkPhase)) * 0.05;
        } else if (e.actionTimer <= 0) {
          e.actionTimer = 1.45;
          fx.spawnShockRing(e.x, e.z, 3.2, 0xd8c6a8, 0.25);
          if (distP <= 3.2) cbs.onPlayerDamaged(22, dirPX, dirPZ);
        }
      } else {
        // 10-MINUTE CLIMAX BOSS: ARCHITEKTAS
        if (e.bossPhase === 1 && e.hp <= e.maxHp * 0.5) {
          e.bossPhase = 2;
          cbs.onBossBanner('ARCHITEKTAS · 2 FAZĖ · SIENŲ SPROGIMAS IR PASTIPRINIMAS!');
          const shattered = world.clearTemporaryWalls();
          for (const b of shattered) {
            fx.spawnShockRing(b.x, b.z, 3.8, 0xe89b4a, 0.35);
            fx.spawnChips(b.x, 1.2, b.z, 0, 1, 14, 0x8fa4b8, 7.5, 1.2);
          }
          cbs.onShockwave(e.x, e.z, 6.2, 13, 0, 0xe89b4a, false);
        }

        e.yaw = Math.atan2(dirPX, dirPZ);
        const spd = (e.bossPhase === 2 ? 3.8 : 2.6) * slowMul;
        if (distP > 5.0) {
          world.resolveCircleMove(e.x, e.z, e.x + dirPX * spd * dt, e.z + dirPZ * spd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
        }

        e.bossWallTimer -= dt;
        if (e.bossWallTimer <= 0) {
          e.bossWallTimer = e.bossPhase === 2 ? 6.5 : 8.5;
          world.clearTemporaryWalls();
          const ang = Math.atan2(dirPX, dirPZ);
          for (let k = 0; k < 3; k++) {
            const wa = ang + (k - 1) * 1.45;
            const wx = e.x + Math.sin(wa) * 6.5;
            const wz = e.z + Math.cos(wa) * 6.5;
            const horiz = Math.abs(Math.sin(wa)) < 0.7;
            world.spawnTemporarySteelWall(wx, wz, horiz ? 2.4 : 0.45, horiz ? 0.45 : 2.4, 2.6);
            fx.spawnShockRing(wx, wz, 2.4, 0x8ac6e8, 0.3);
          }
        }

        e.bossShockTimer -= dt;
        if (e.bossShockTimer <= 0) {
          e.bossShockTimer = e.bossPhase === 2 ? 2.1 : 2.9;
          const count = e.bossPhase === 2 ? 7 : 4;
          const baseA = Math.atan2(dirPX, dirPZ);
          for (let k = 0; k < count; k++) {
            const a = baseA + (k - (count - 1) * 0.5) * 0.24;
            ballistics.spawnBullet({
              fromPlayer: false,
              x: e.x + Math.sin(a) * 1.1,
              z: e.z + Math.cos(a) * 1.1,
              dirX: Math.sin(a),
              dirZ: Math.cos(a),
              speed: 14.5,
              damage: 16,
              knockback: 4,
              bouncesLeft: 1,
              maxLife: 2.6,
              color: 0xe87d4a
            });
          }
        }

        if (e.bossPhase === 2) {
          e.bossSummonTimer -= dt;
          if (e.bossSummonTimer <= 0 && this.getLivingCount() < 16) {
            e.bossSummonTimer = 7.5;
            for (let k = 0; k < 4; k++) {
              const a = (k / 4) * Math.PI * 2 + Math.random();
              const sx = e.x + Math.sin(a) * 5.2;
              const sz = e.z + Math.cos(a) * 5.2;
              if (!world.isPointBlocked(sx, sz, 0.5)) this.spawn('raider', sx, sz, 1.4);
            }
          }
        }
      }

      // Fast pairwise separation
      for (let j = i - 1; j >= 0; j--) {
        const o = this.enemies[j];
        if (!o.alive) continue;
        const sdx = e.x - o.x;
        const sdz = e.z - o.z;
        const minD = e.radius + o.radius;
        const dSq = sdx * sdx + sdz * sdz;
        if (dSq > 0.0001 && dSq < minD * minD) {
          const d = Math.sqrt(dSq);
          const push = (minD - d) * 0.36;
          e.x += (sdx / d) * push;
          e.z += (sdz / d) * push;
          o.x -= (sdx / d) * push;
          o.z -= (sdz / d) * push;
        }
      }

      e.root.position.set(e.x, 0, e.z);
      e.root.rotation.y = e.yaw;
      for (let m = 0; m < e.mats.length; m++) {
        const mat = e.mats[m];
        if (e.hitFlash > 0) mat.emissive.setHex(0xa8b2bc);
        else if (e.subState === 'windup') mat.emissive.setHex(0x6e2a18);
        else if (e.burnTimer > 0) mat.emissive.setHex(0x6e280a);
        else mat.emissive.setHex(0x0c0f14);
      }
    }
  }
}
