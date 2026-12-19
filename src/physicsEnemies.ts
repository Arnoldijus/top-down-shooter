import * as THREE from 'three';
import {
  BallisticSystem,
  Bullet,
  EnemyHitQuery,
  PhysicsFx,
  PhysicsPlayer
} from './physicsCombat';
import { PhysicsWorld } from './physicsWorld';

export type PhysicsEnemyKind = 'riot' | 'tether' | 'juggernaut' | 'boss';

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
  actionTimer: number;
  bossPhase: number;
  bossWallTimer: number;
  bossShockTimer: number;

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

export class PhysicsEnemyManager {
  readonly group = new THREE.Group();
  readonly enemies: PhysicsEnemy[] = [];
  private nextId = 1;
  private readonly moveOut = { x: 0, z: 0 };
  private readonly hitQueryScratch: EnemyHitQuery[] = [];

  // Shared geometries
  private readonly shadowGeo: THREE.CircleGeometry;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly riotBodyGeo = new THREE.BoxGeometry(0.54, 1.08, 0.34);
  private readonly riotHeadGeo = new THREE.SphereGeometry(0.16, 7, 5);
  private readonly riotShieldGeo = new THREE.BoxGeometry(0.95, 1.25, 0.1);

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
    this.shadowGeo = new THREE.CircleGeometry(0.5, 10);
    this.shadowGeo.rotateX(-Math.PI * 0.5);
    this.shadowMat = new THREE.MeshBasicMaterial({
      color: 0x05070a,
      transparent: true,
      opacity: 0.52,
      depthWrite: false
    });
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
          hasFrontShield: e.kind === 'riot',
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
        q.hasFrontShield = e.kind === 'riot';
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
    let maxHp = 65;
    let radius = 0.48;

    if (kind === 'riot') {
      maxHp = Math.round(62 * diffMul);
      radius = 0.5;
      const mBody = makeMat(0x2f3742);
      const mHead = makeMat(0xc4b6a4);
      const mShield = makeMat(0x7c8fa3);
      const torso = new THREE.Mesh(this.riotBodyGeo, mBody);
      torso.position.y = 0.78;
      torso.castShadow = true;
      const head = new THREE.Mesh(this.riotHeadGeo, mHead);
      head.position.set(0, 1.46, 0.04);
      // Angled steel front shield!
      shieldMesh = new THREE.Mesh(this.riotShieldGeo, mShield);
      shieldMesh.position.set(0.06, 0.82, 0.42);
      shieldMesh.rotation.y = 0.24;
      shieldMesh.castShadow = true;
      body.add(torso, head, shieldMesh);
    } else if (kind === 'tether') {
      maxHp = Math.round(74 * diffMul);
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
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false
        })
      );
      gravityRing.position.y = 0.06;
      root.add(gravityRing);
      body.add(hull, core);
    } else if (kind === 'juggernaut') {
      maxHp = Math.round(135 * diffMul);
      radius = 0.78;
      const mCore = makeMat(0x6e3634);
      const mHead = makeMat(0x42464e);
      const torso = new THREE.Mesh(this.jugBodyGeo, mCore);
      torso.position.y = 0.98;
      torso.castShadow = true;
      const head = new THREE.Mesh(this.jugHeadGeo, mHead);
      head.position.set(0, 1.78, 0.04);
      body.add(torso, head);

      // 4 physical destructible ablative armor plates (Front, Back, Right, Left)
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

      const plateHp = Math.round(52 * diffMul);
      plates = {
        hp: [plateHp, plateHp, plateHp, plateHp],
        meshes: [pF, pB, pR, pL]
      };
    } else {
      // SECTOR PHYSICS BOSS: ARCHITEKTAS
      maxHp = Math.round(680 * diffMul);
      radius = 0.96;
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
      actionTimer: 1.2 + Math.random() * 1.1,
      bossPhase: 1,
      bossWallTimer: 2.2,
      bossShockTimer: 4.0,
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

    // 1. RIOT SHIELD: Front shots reflect physically off the angled steel shield!
    if (e.kind === 'riot' && !bullet.isOmega) {
      const dot = dirX * fwdX + dirZ * fwdZ;
      if (dot < -0.25) {
        // Slightly angled shield normal (matches 0.24 rad visual tilt)
        const sYaw = e.yaw + 0.24;
        const nx = Math.sin(sYaw);
        const nz = Math.cos(sYaw);
        e.knockVx += dirX * bullet.knockback * 0.35;
        e.knockVz += dirZ * bullet.knockback * 0.35;
        return { reflected: true, nx, nz, armorHit: true, killed: false };
      }
    }

    const effectiveMul = bullet.bounceCount > 0 ? 1.0 : straightDamageMul;
    let dmg = bullet.damage * effectiveMul;
    let armorHit = false;

    // 2. ABLATIVE JUGGERNAUT: 4 Directional Destructible Armor Plates!
    if (e.kind === 'juggernaut' && e.plates) {
      const toHitX = hitX - e.x;
      const toHitZ = hitZ - e.z;
      const localF = toHitX * fwdX + toHitZ * fwdZ;
      const localR = toHitX * rightX + toHitZ * rightZ;
      let sideIdx: 0 | 1 | 2 | 3 = 0;
      if (Math.abs(localF) >= Math.abs(localR)) {
        sideIdx = localF >= 0 ? 0 : 1;
      } else {
        sideIdx = localR >= 0 ? 2 : 3;
      }
      if (e.plates.hp[sideIdx] > 0) {
        armorHit = true;
        const shredMul = 1 + player.getModRank('skv_armor_shred') * 0.45;
        e.plates.hp[sideIdx] -= dmg * shredMul;
        dmg *= 0.25; // Armor absorbs 75% until stripped!
        fx.spawnChips(hitX, 1.05, hitZ, -dirX, -dirZ, 6, 0xffd78a, 5.8, 0.9);

        if (e.plates.hp[sideIdx] <= 0) {
          e.plates.hp[sideIdx] = 0;
          e.plates.meshes[sideIdx].visible = false;
          // Flying armor plate damages nearby small enemies!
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

    const kinMul = 1 + player.getModRank('kin_impact') * 0.35;
    const kbScale = e.kind === 'boss' ? 0.22 : e.kind === 'juggernaut' ? 0.45 : 1.0;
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

      // Tether Drone Implosion on death: pulls nearby enemies tightly together!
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
      const scale = e.kind === 'boss' ? 0.25 : e.kind === 'juggernaut' ? 0.55 : 1.0;
      if (ignites) e.burnTimer = Math.max(e.burnTimer, 3.2);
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
    const wallSlamBonus = player.getModRank('kin_impact') * 25;
    const vacuumRank = player.getModRank('sleg_vacuum');
    const hotCasingRank = player.getModRank('term_hot_casings');
    const now = performance.now() * 0.001;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];

      // Rapid pixel dissolution on death (zero corpses!)
      if (!e.alive) {
        e.dissolveProgress += dt / 0.32;
        const s = Math.max(0.01, 1 - e.dissolveProgress * e.dissolveProgress);
        e.body.scale.set(s, s * 0.72, s);
        if (e.dissolveProgress >= 1) {
          fx.spawnChips(e.x, 0.45, e.z, 0, 1, 5, e.baseHex[0] ?? 0x454d58, 3.8, 0.8);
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

      // Thermic burn damage
      if (e.burnTimer > 0) {
        e.burnTimer = Math.max(0, e.burnTimer - dt);
        e.burnTick += dt;
        if (e.burnTick >= 0.4) {
          e.burnTick = 0;
          fx.spawnChips(e.x, 0.9, e.z, 0, 1, 2, 0xe87d4a, 2.8, 0.75);
          this.applyDirectDamage(e, 10, 0, 0, fx, cbs, false);
          if (!e.alive) continue;
        }
      }

      // Hot casings burning pursuers (Idea #9 progression)
      if (hotCasingRank > 0) {
        for (let si = 0; si < fx.shells.length; si++) {
          const sh = fx.shells[si];
          if (!sh.active || !sh.hot) continue;
          const sdx = e.x - sh.x;
          const sdz = e.z - sh.z;
          if (sdx * sdx + sdz * sdz <= (e.radius + 0.55) * (e.radius + 0.55)) {
            e.burnTimer = Math.max(e.burnTimer, 1.5);
            break;
          }
        }
      }

      // Check Kinetic Containment Field (Cast) slow & vacuum pull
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

      // Knockback + Wall-Slam physics damage!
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
          const slamDmg = 18 + wallSlamBonus;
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

      // Archetype movement & attacks
      if (e.kind === 'riot') {
        const targetYaw = Math.atan2(dirPX, dirPZ);
        // Riot turns deliberately so flanking with Slide / bouncing off walls is deeply rewarding
        const maxTurn = 2.6 * dt * slowMul;
        const diff = wrapAngle(targetYaw - e.yaw);
        e.yaw = wrapAngle(e.yaw + Math.max(-maxTurn, Math.min(maxTurn, diff)));
        const spd = 2.9 * slowMul;
        if (distP > 1.6) {
          world.resolveCircleMove(e.x, e.z, e.x + dirPX * spd * dt, e.z + dirPZ * spd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
          e.walkPhase += dt * 7 * slowMul;
          e.body.position.y = Math.abs(Math.sin(e.walkPhase)) * 0.06;
        } else if (e.actionTimer <= 0) {
          e.actionTimer = 1.25;
          cbs.onPlayerDamaged(14, dirPX, dirPZ);
        }
      } else if (e.kind === 'tether') {
        e.yaw = Math.atan2(dirPX, dirPZ);
        const spd = 2.4 * slowMul;
        if (distP > 7.5) {
          world.resolveCircleMove(e.x, e.z, e.x + dirPX * spd * dt, e.z + dirPZ * spd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
        } else {
          // Orbit gently while bending your bullets
          world.resolveCircleMove(e.x, e.z, e.x - dirPZ * spd * 0.7 * dt, e.z + dirPX * spd * 0.7 * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
        }
        e.body.position.y = Math.sin(now * 3.8 + e.id) * 0.14;
        if (e.actionTimer <= 0 && distP <= 15) {
          e.actionTimer = 2.4;
          ballistics.spawnBullet({
            fromPlayer: false,
            x: e.x + dirPX * 0.6,
            z: e.z + dirPZ * 0.6,
            dirX: dirPX,
            dirZ: dirPZ,
            speed: 11.5,
            damage: 14,
            knockback: 3,
            bouncesLeft: 0,
            maxLife: 2.2,
            color: 0xb0a2f5
          });
        }
      } else if (e.kind === 'juggernaut') {
        const targetYaw = Math.atan2(dirPX, dirPZ);
        const maxTurn = 2.1 * dt * slowMul;
        const diff = wrapAngle(targetYaw - e.yaw);
        e.yaw = wrapAngle(e.yaw + Math.max(-maxTurn, Math.min(maxTurn, diff)));
        const spd = 2.35 * slowMul;
        if (distP > 2.2) {
          world.resolveCircleMove(e.x, e.z, e.x + dirPX * spd * dt, e.z + dirPZ * spd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
          e.walkPhase += dt * 5 * slowMul;
          e.body.position.y = Math.abs(Math.sin(e.walkPhase)) * 0.05;
        } else if (e.actionTimer <= 0) {
          e.actionTimer = 1.65;
          fx.spawnShockRing(e.x, e.z, 3.0, 0xd8c6a8, 0.25);
          if (distP <= 3.0) cbs.onPlayerDamaged(20, dirPX, dirPZ);
        }
      } else {
        // SECTOR PHYSICS BOSS: ARCHITEKTAS
        if (e.bossPhase === 1 && e.hp <= e.maxHp * 0.5) {
          e.bossPhase = 2;
          cbs.onBossBanner('ARCHITEKTAS · 2 FAZĖ · SIENŲ SPROGIMAS');
          const shattered = world.clearTemporaryWalls();
          for (const b of shattered) {
            fx.spawnShockRing(b.x, b.z, 3.8, 0xe89b4a, 0.35);
            fx.spawnChips(b.x, 1.2, b.z, 0, 1, 14, 0x8fa4b8, 7.5, 1.2);
          }
          cbs.onShockwave(e.x, e.z, 6.0, 12, 0, 0xe89b4a, false);
        }

        e.yaw = Math.atan2(dirPX, dirPZ);
        const spd = (e.bossPhase === 2 ? 3.5 : 2.3) * slowMul;
        if (distP > 5.0) {
          world.resolveCircleMove(e.x, e.z, e.x + dirPX * spd * dt, e.z + dirPZ * spd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
        }

        // Raise temporary steel ricochet walls around the fight!
        e.bossWallTimer -= dt;
        if (e.bossWallTimer <= 0) {
          e.bossWallTimer = e.bossPhase === 2 ? 7.0 : 9.5;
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

        // Ricocheting Boss Volley + Shockwave
        e.bossShockTimer -= dt;
        if (e.bossShockTimer <= 0) {
          e.bossShockTimer = e.bossPhase === 2 ? 2.6 : 3.4;
          const count = e.bossPhase === 2 ? 5 : 3;
          const baseA = Math.atan2(dirPX, dirPZ);
          for (let k = 0; k < count; k++) {
            const a = baseA + (k - (count - 1) * 0.5) * 0.28;
            ballistics.spawnBullet({
              fromPlayer: false,
              x: e.x + Math.sin(a) * 1.1,
              z: e.z + Math.cos(a) * 1.1,
              dirX: Math.sin(a),
              dirZ: Math.cos(a),
              speed: 13.5,
              damage: 16,
              knockback: 4,
              bouncesLeft: 1,
              maxLife: 2.5,
              color: 0xe87d4a
            });
          }
        }
      }

      // Soft separation
      for (let j = i - 1; j >= 0; j--) {
        const o = this.enemies[j];
        if (!o.alive) continue;
        const sdx = e.x - o.x;
        const sdz = e.z - o.z;
        const minD = e.radius + o.radius;
        const dSq = sdx * sdx + sdz * sdz;
        if (dSq > 0.0001 && dSq < minD * minD) {
          const d = Math.sqrt(dSq);
          const push = (minD - d) * 0.38;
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
        else if (e.burnTimer > 0) mat.emissive.setHex(0x6e280a);
        else mat.emissive.setHex(0x0c0f14);
      }
    }
  }
}
