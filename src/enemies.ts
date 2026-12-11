import * as THREE from 'three';
import { FxPoolManager } from './particles';
import { SpatialHash } from './spatialHash';
import { EnemySpawn, GameSettings, WeaponId } from './types';

interface ArmorPlates {
  helmet: THREE.Mesh;
  chest: THREE.Mesh;
  leftShoulder: THREE.Mesh;
  rightShoulder: THREE.Mesh;
  helmetHp: number;
  chestHp: number;
  leftHp: number;
  rightHp: number;
}

export interface EnemyUnit {
  id: number;
  alive: boolean;
  collapsing: boolean;
  collapseProgress: number;
  fallYaw: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  armored: boolean;
  weapon: WeaponId;
  subArea: EnemySpawn['subArea'];

  // Flinch / stagger / cryo state
  staggerTimer: number;
  stumbleVelX: number;
  stumbleVelZ: number;
  flinchTwist: number;
  flinchHunch: number;
  shoulderKick: number;
  freezeTimer: number;
  hitFlashTimer: number;

  // AI state
  alerted: boolean;
  fireCooldown: number;
  burstLeft: number;
  strafeSign: number;
  strafeTimer: number;
  walkPhase: number;
  crouchAmount: number;
  breathTimer: number;
  homeX: number;
  homeZ: number;

  // Visual hierarchy
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torsoGroup: THREE.Group;
  headMesh: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  rightArmGroup: THREE.Group;
  leftArmGroup: THREE.Group;
  iceOverlay: THREE.Mesh;
  shadowMesh: THREE.Mesh;
  armor: ArmorPlates | null;
  bodyMats: THREE.MeshLambertMaterial[];
  baseColors: number[];
}

export interface EnemyRayHit {
  enemy: EnemyUnit;
  dist: number;
  hitX: number;
  hitY: number;
  hitZ: number;
}

export class EnemyManager {
  readonly group = new THREE.Group();
  readonly enemies: EnemyUnit[] = [];

  private readonly sharedGeos: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];

  private readonly legGeo: THREE.BoxGeometry;
  private readonly torsoGeo: THREE.BoxGeometry;
  private readonly headGeo: THREE.BoxGeometry;
  private readonly armGeo: THREE.BoxGeometry;
  private readonly gunGeo: THREE.BoxGeometry;
  private readonly chestPlateGeo: THREE.BoxGeometry;
  private readonly shoulderPlateGeo: THREE.BoxGeometry;
  private readonly helmetGeo: THREE.BoxGeometry;
  private readonly iceCrustGeo: THREE.DodecahedronGeometry;
  private readonly shadowGeo: THREE.CircleGeometry;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly iceMat: THREE.MeshLambertMaterial;

  constructor(spawns: EnemySpawn[]) {
    this.legGeo = this.trackGeo(new THREE.BoxGeometry(0.22, 0.72, 0.24));
    this.torsoGeo = this.trackGeo(new THREE.BoxGeometry(0.56, 0.68, 0.34));
    this.headGeo = this.trackGeo(new THREE.BoxGeometry(0.32, 0.32, 0.32));
    this.armGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 0.56, 0.18));
    this.gunGeo = this.trackGeo(new THREE.BoxGeometry(0.1, 0.14, 0.58));
    this.chestPlateGeo = this.trackGeo(new THREE.BoxGeometry(0.62, 0.5, 0.42));
    this.shoulderPlateGeo = this.trackGeo(new THREE.BoxGeometry(0.28, 0.28, 0.34));
    this.helmetGeo = this.trackGeo(new THREE.BoxGeometry(0.38, 0.24, 0.38));
    this.iceCrustGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.52, 0));
    this.shadowGeo = this.trackGeo(new THREE.CircleGeometry(0.56, 12));
    this.shadowGeo.rotateX(-Math.PI * 0.5);

    this.shadowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x0b0e10,
        transparent: true,
        opacity: 0.42,
        depthWrite: false
      })
    );
    this.iceMat = this.trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x9ce8ff,
        emissive: 0x24556b,
        transparent: true,
        opacity: 0.62
      })
    );

    for (let i = 0; i < spawns.length; i++) {
      this.enemies.push(this.createEnemy(i, spawns[i]));
    }
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.sharedGeos.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.sharedMats.push(m);
    return m;
  }

  private createEnemy(id: number, sp: EnemySpawn): EnemyUnit {
    const root = new THREE.Group();
    root.position.set(sp.x, 0, sp.z);
    root.rotation.y = sp.yaw;

    const shadowMesh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    shadowMesh.position.y = 0.02;
    root.add(shadowMesh);

    const bodyPivot = new THREE.Group();
    root.add(bodyPivot);

    const bodyMats: THREE.MeshLambertMaterial[] = [];
    const baseColors: number[] = [];
    const makeMat = (hex: number) => {
      const m = new THREE.MeshLambertMaterial({ color: hex });
      bodyMats.push(m);
      baseColors.push(hex);
      return m;
    };

    const pantsColor = sp.armored ? 0x343a3d : 0x453e37;
    const jacketColor = sp.armored ? 0x3b4744 : sp.weapon === 'rifle' ? 0x5c4738 : 0x4e5246;
    const skinColor = 0xc5a38c;
    const gunColor = 0x24282c;
    const armorColor = 0x626c70;

    const legMat = makeMat(pantsColor);
    const torsoMat = makeMat(jacketColor);
    const headMat = makeMat(skinColor);
    const gunMat = makeMat(gunColor);

    const leftLeg = new THREE.Mesh(this.legGeo, legMat);
    leftLeg.position.set(-0.14, 0.36, 0);
    bodyPivot.add(leftLeg);

    const rightLeg = new THREE.Mesh(this.legGeo, legMat);
    rightLeg.position.set(0.14, 0.36, 0);
    bodyPivot.add(rightLeg);

    const torsoGroup = new THREE.Group();
    torsoGroup.position.set(0, 0.72, 0);
    bodyPivot.add(torsoGroup);

    const torsoMesh = new THREE.Mesh(this.torsoGeo, torsoMat);
    torsoMesh.position.y = 0.34;
    torsoGroup.add(torsoMesh);

    const headMesh = new THREE.Mesh(this.headGeo, headMat);
    headMesh.position.y = 0.86;
    torsoGroup.add(headMesh);

    const leftArmGroup = new THREE.Group();
    leftArmGroup.position.set(-0.36, 0.56, 0);
    const leftArmMesh = new THREE.Mesh(this.armGeo, torsoMat);
    leftArmMesh.position.set(0, -0.22, 0.1);
    leftArmMesh.rotation.x = -0.8;
    leftArmGroup.add(leftArmMesh);
    torsoGroup.add(leftArmGroup);

    const rightArmGroup = new THREE.Group();
    rightArmGroup.position.set(0.36, 0.56, 0);
    const rightArmMesh = new THREE.Mesh(this.armGeo, torsoMat);
    rightArmMesh.position.set(0, -0.18, 0.14);
    rightArmMesh.rotation.x = -1.2;
    rightArmGroup.add(rightArmMesh);

    const gunMesh = new THREE.Mesh(this.gunGeo, gunMat);
    gunMesh.position.set(-0.04, -0.1, 0.44);
    gunMesh.scale.set(1, 1, sp.weapon === 'rifle' ? 1.2 : 0.65);
    rightArmGroup.add(gunMesh);
    torsoGroup.add(rightArmGroup);

    const iceOverlay = new THREE.Mesh(this.iceCrustGeo, this.iceMat);
    iceOverlay.position.set(0, 0.45, 0);
    iceOverlay.visible = false;
    torsoGroup.add(iceOverlay);

    let armor: ArmorPlates | null = null;
    if (sp.armored) {
      const armorMat = makeMat(armorColor);
      const chest = new THREE.Mesh(this.chestPlateGeo, armorMat);
      chest.position.set(0, 0.38, 0.01);
      torsoGroup.add(chest);

      const leftShoulder = new THREE.Mesh(this.shoulderPlateGeo, armorMat);
      leftShoulder.position.set(-0.38, 0.58, 0);
      torsoGroup.add(leftShoulder);

      const rightShoulder = new THREE.Mesh(this.shoulderPlateGeo, armorMat);
      rightShoulder.position.set(0.38, 0.58, 0);
      torsoGroup.add(rightShoulder);

      const helmet = new THREE.Mesh(this.helmetGeo, armorMat);
      helmet.position.set(0, 0.96, 0);
      torsoGroup.add(helmet);

      armor = {
        helmet,
        chest,
        leftShoulder,
        rightShoulder,
        helmetHp: 45,
        chestHp: 70,
        leftHp: 35,
        rightHp: 35
      };
    }

    this.group.add(root);

    return {
      id,
      alive: true,
      collapsing: false,
      collapseProgress: 0,
      fallYaw: 0,
      x: sp.x,
      z: sp.z,
      vx: 0,
      vz: 0,
      yaw: sp.yaw,
      hp: sp.armored ? 120 : 78,
      maxHp: sp.armored ? 120 : 78,
      armored: sp.armored,
      weapon: sp.weapon,
      subArea: sp.subArea,
      staggerTimer: 0,
      stumbleVelX: 0,
      stumbleVelZ: 0,
      flinchTwist: 0,
      flinchHunch: 0,
      shoulderKick: 0,
      freezeTimer: 0,
      hitFlashTimer: 0,
      alerted: false,
      fireCooldown: 0.7 + (id % 5) * 0.25,
      burstLeft: 0,
      strafeSign: id % 2 === 0 ? 1 : -1,
      strafeTimer: 1.5,
      walkPhase: id * 0.9,
      crouchAmount: sp.hasCover ? 0.5 : 0,
      breathTimer: 1.0 + (id % 4) * 0.7,
      homeX: sp.x,
      homeZ: sp.z,
      root,
      bodyPivot,
      torsoGroup,
      headMesh,
      leftLeg,
      rightLeg,
      rightArmGroup,
      leftArmGroup,
      iceOverlay,
      shadowMesh,
      armor,
      bodyMats,
      baseColors
    };
  }

  raycastEnemies(
    ox: number,
    oz: number,
    dx: number,
    dz: number,
    maxDist: number
  ): EnemyRayHit | null {
    let bestDist = maxDist;
    let bestEnemy: EnemyUnit | null = null;
    const radius = 0.52;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      const fx = e.x - ox;
      const fz = e.z - oz;
      const proj = fx * dx + fz * dz;
      if (proj < 0 || proj > bestDist) continue;
      const perpSq = fx * fx + fz * fz - proj * proj;
      if (perpSq > radius * radius) continue;
      const hitDist = Math.max(0.1, proj - Math.sqrt(radius * radius - perpSq));
      if (hitDist < bestDist) {
        bestDist = hitDist;
        bestEnemy = e;
      }
    }

    if (!bestEnemy) return null;
    return {
      enemy: bestEnemy,
      dist: bestDist,
      hitX: ox + dx * bestDist,
      hitY: 1.1 - bestEnemy.crouchAmount * 0.3,
      hitZ: oz + dz * bestDist
    };
  }

  freezeInRadius(cx: number, cz: number, radius: number, fx: FxPoolManager): void {
    const rSq = radius * radius;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      const dx = e.x - cx;
      const dz = e.z - cz;
      if (dx * dx + dz * dz <= rSq) {
        e.freezeTimer = 5.5;
        e.alerted = true;
        e.iceOverlay.visible = true;
        fx.spawnShardBurst(e.x, 1.0, e.z, dx, dz, 6, 0x9ce8ff, 0.9);
      }
    }
  }

  applyHit(
    e: EnemyUnit,
    hitX: number,
    hitY: number,
    hitZ: number,
    dirX: number,
    dirZ: number,
    damage: number,
    armorDamage: number,
    knockback: number,
    settings: GameSettings,
    spatialHash: SpatialHash,
    fx: FxPoolManager
  ): void {
    if (!e.alive) return;

    e.alerted = true;
    e.hitFlashTimer = 0.09;

    const isFrozen = e.freezeTimer > 0;
    const flinchScale = settings.hitFlinchForce;

    // Lateral lever arm relative to enemy facing/center so twist reacts realistically to shot angle
    const rightX = Math.cos(e.yaw);
    const rightZ = -Math.sin(e.yaw);
    const latOffset = (hitX - e.x) * rightX + (hitZ - e.z) * rightZ;
    const twistSign = latOffset >= 0 ? 1 : -1;

    // Check active armor plates when armored
    let plateHit = false;
    if (e.armor) {
      const a = e.armor;
      const activePlates: Array<{ key: 'chest' | 'left' | 'right' | 'helmet'; hp: number }> = [];
      if (a.chestHp > 0) activePlates.push({ key: 'chest', hp: a.chestHp });
      if (a.leftHp > 0) activePlates.push({ key: 'left', hp: a.leftHp });
      if (a.rightHp > 0) activePlates.push({ key: 'right', hp: a.rightHp });
      if (a.helmetHp > 0) activePlates.push({ key: 'helmet', hp: a.helmetHp });

      if (activePlates.length > 0) {
        plateHit = true;
        const dmgToPlate = armorDamage * (isFrozen ? 1.85 : 1.0);
        // Prefer plate matching hit side or chest
        let targetKey = activePlates[0].key;
        if (twistSign < 0 && a.leftHp > 0) targetKey = 'left';
        else if (twistSign > 0 && a.rightHp > 0) targetKey = 'right';
        else if (a.chestHp > 0) targetKey = 'chest';
        else if (a.helmetHp > 0) targetKey = 'helmet';

        if (targetKey === 'chest') {
          a.chestHp -= dmgToPlate;
          if (a.chestHp <= 0) {
            a.chest.visible = false;
            fx.spawnShardBurst(e.x, 1.05, e.z, dirX, dirZ, 12, 0x758086, 1.15);
          }
        } else if (targetKey === 'left') {
          a.leftHp -= dmgToPlate;
          if (a.leftHp <= 0) {
            a.leftShoulder.visible = false;
            fx.spawnShardBurst(e.x, 1.25, e.z, dirX, dirZ, 9, 0x758086, 1.05);
          }
        } else if (targetKey === 'right') {
          a.rightHp -= dmgToPlate;
          if (a.rightHp <= 0) {
            a.rightShoulder.visible = false;
            fx.spawnShardBurst(e.x, 1.25, e.z, dirX, dirZ, 9, 0x758086, 1.05);
          }
        } else {
          a.helmetHp -= dmgToPlate;
          if (a.helmetHp <= 0) {
            a.helmet.visible = false;
            fx.spawnShardBurst(e.x, 1.55, e.z, dirX, dirZ, 9, 0x758086, 1.0);
          }
        }
      }
    }

    const effectiveDamage = isFrozen
      ? damage * 2.15
      : plateHit
        ? damage * 0.58
        : damage;
    e.hp -= effectiveDamage;

    // Impact FX: ceramic armor sparks / cryo brittle ice shards / flesh dust
    if (isFrozen) {
      fx.spawnShardBurst(hitX, hitY, hitZ, dirX, dirZ, 9, 0xa8ecff, 1.05);
    }
    if (plateHit) {
      fx.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, 7, 0xffd17a, 1.1);
      fx.spawnShardBurst(hitX, hitY, hitZ, dirX, dirZ, 4, 0x6f787d, 0.8);
    } else {
      fx.spawnChipBurst(hitX, hitY, hitZ, dirX, dirZ, 7, 0x7a2323, 0.9);
    }

    if (e.hp <= 0) {
      // Lethal hit: Brittle Cryo Shatter (if frozen) + Directional Non-Explosive Collapse
      e.alive = false;
      e.collapsing = true;
      e.collapseProgress = 0;
      e.fallYaw = Math.atan2(dirX, dirZ);
      e.iceOverlay.visible = false;

      if (isFrozen) {
        // Shatter all remaining armor plates + rich ice shards along shot vector
        if (e.armor) {
          e.armor.chest.visible = false;
          e.armor.helmet.visible = false;
          e.armor.leftShoulder.visible = false;
          e.armor.rightShoulder.visible = false;
        }
        fx.spawnShardBurst(e.x, 1.05, e.z, dirX, dirZ, 22, 0xb0f0ff, 1.3);
        fx.spawnSmoke(e.x, 0.9, e.z, dirX * 1.4, 0.8, dirZ * 1.4, 0.8, 0xbfefff, 0.9, 1.2);
      }

      // Momentum slide at moment of collapse
      const slidePos = { x: e.x, z: e.z };
      spatialHash.resolveCircleMove(
        e.x,
        e.z,
        e.x + dirX * 0.45 * flinchScale,
        e.z + dirZ * 0.45 * flinchScale,
        0.42,
        slidePos
      );
      e.x = slidePos.x;
      e.z = slidePos.z;
      return;
    }

    // Non-fatal hit: DISTINCT ARMORED VS UNARMORED FLINCH & STAGGER (ZERO HITSTOP)
    if (plateHit) {
      // Armored: Slight pushback + visible shoulder recoil stagger
      const pushDist = knockback * 0.48 * flinchScale;
      const out = { x: e.x, z: e.z };
      spatialHash.resolveCircleMove(e.x, e.z, e.x + dirX * pushDist, e.z + dirZ * pushDist, 0.44, out);
      e.x = out.x;
      e.z = out.z;

      e.staggerTimer = Math.max(e.staggerTimer, 0.28);
      e.shoulderKick = 1.0;
      e.flinchTwist = twistSign * 0.48 * Math.min(1.6, flinchScale);
      e.flinchHunch = 0.24 * Math.min(1.5, flinchScale);
      e.fireCooldown = Math.max(e.fireCooldown, 0.38);
    } else {
      // Unarmored: Visibly hunch, twist, and stumble along bullet impact vector
      const stumbleSpeed = knockback * 5.2 * flinchScale;
      e.stumbleVelX = dirX * stumbleSpeed;
      e.stumbleVelZ = dirZ * stumbleSpeed;
      e.staggerTimer = Math.max(e.staggerTimer, 0.42);
      e.flinchHunch = 0.95 * Math.min(1.5, flinchScale);
      e.flinchTwist = twistSign * 0.82 * Math.min(1.5, flinchScale);
      e.shoulderKick = 0.65;
      e.fireCooldown = Math.max(e.fireCooldown, 0.62);
    }
  }

  alertNearby(cx: number, cz: number, radius: number): void {
    const rSq = radius * radius;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive || e.alerted) continue;
      const dx = e.x - cx;
      const dz = e.z - cz;
      if (dx * dx + dz * dz <= rSq) e.alerted = true;
    }
  }

  update(
    dt: number,
    playerX: number,
    playerZ: number,
    playerCrouching: boolean,
    spatialHash: SpatialHash,
    fx: FxPoolManager,
    onPlayerHit: (damage: number, dirX: number, dirZ: number) => void
  ): void {
    const moveOut = { x: 0, z: 0 };

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];

      // Directional Non-Explosive Collapse animation
      if (!e.alive) {
        if (e.collapsing) {
          e.collapseProgress = Math.min(1, e.collapseProgress + dt / 0.44);
          const p = e.collapseProgress;
          // Smooth gravity ease-in collapse along fallYaw
          const ease = 1 - Math.pow(1 - p, 2.3);

          // Rotate root toward fall direction so local +Z tilts cleanly along shot vector
          e.root.rotation.y = e.fallYaw;
          e.bodyPivot.rotation.x = ease * (Math.PI * 0.47);
          e.bodyPivot.position.y = ease * 0.22;
          e.torsoGroup.rotation.x = ease * 0.22;
          e.leftLeg.rotation.x = -ease * 0.55;
          e.rightLeg.rotation.x = -ease * 0.25;
          e.shadowMesh.scale.setScalar(1 + ease * 0.45);
          if (p >= 1) e.collapsing = false;
        }
        continue;
      }

      // Hit flash & frost tinting
      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
      }
      if (e.freezeTimer > 0) {
        e.freezeTimer = Math.max(0, e.freezeTimer - dt);
        if (e.freezeTimer <= 0) {
          e.iceOverlay.visible = false;
        }
      }

      for (let m = 0; m < e.bodyMats.length; m++) {
        const mat = e.bodyMats[m];
        mat.color.setHex(e.baseColors[m]);
        if (e.hitFlashTimer > 0) {
          mat.emissive.setHex(0x664433);
        } else if (e.freezeTimer > 0) {
          mat.color.lerp(new THREE.Color(0x9be3f7), 0.55);
          mat.emissive.setHex(0x163847);
        } else {
          mat.emissive.setHex(0x000000);
        }
      }

      // Decay hit flinch / stumble animations
      e.staggerTimer = Math.max(0, e.staggerTimer - dt);
      e.flinchTwist *= Math.max(0, 1 - dt * 8.5);
      e.flinchHunch *= Math.max(0, 1 - dt * 7.2);
      e.shoulderKick *= Math.max(0, 1 - dt * 10.0);

      if (Math.hypot(e.stumbleVelX, e.stumbleVelZ) > 0.05) {
        spatialHash.resolveCircleMove(
          e.x,
          e.z,
          e.x + e.stumbleVelX * dt,
          e.z + e.stumbleVelZ * dt,
          0.44,
          moveOut
        );
        e.x = moveOut.x;
        e.z = moveOut.z;
        const drag = Math.max(0, 1 - dt * 8.5);
        e.stumbleVelX *= drag;
        e.stumbleVelZ *= drag;
      }

      // Cold breath puff when unfrozen
      if (e.freezeTimer <= 0) {
        e.breathTimer -= dt;
        if (e.breathTimer <= 0) {
          e.breathTimer = 2.6 + Math.random() * 1.8;
          const bx = e.x + Math.sin(e.yaw) * 0.28;
          const bz = e.z + Math.cos(e.yaw) * 0.28;
          fx.spawnSmoke(
            bx,
            1.48 - e.crouchAmount * 0.35,
            bz,
            Math.sin(e.yaw) * 0.45,
            0.35,
            Math.cos(e.yaw) * 0.45,
            0.16,
            0xc8d6de,
            0.65,
            0.9
          );
        }
      }

      // If frozen, skip AI movement & firing (visual stance stays frozen)
      if (e.freezeTimer > 0) {
        this.applyPose(e, 0);
        continue;
      }

      const toPX = playerX - e.x;
      const toPZ = playerZ - e.z;
      const distP = Math.hypot(toPX, toPZ) || 0.001;
      const dirPX = toPX / distP;
      const dirPZ = toPZ / distP;

      let hasLOS = false;
      if (distP < 28) {
        const hit = spatialHash.raycast2D(e.x, e.z, dirPX, dirPZ, distP - 0.3, -1, false);
        hasLOS = hit === null;
        if (hasLOS && distP < 22) {
          e.alerted = true;
        }
      }

      let moveSpeed = 0;
      if (e.alerted && e.staggerTimer <= 0.05) {
        // Turn toward player
        const desiredYaw = Math.atan2(toPX, toPZ);
        let diff = desiredYaw - e.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        e.yaw += diff * Math.min(1, dt * 6.5);

        e.strafeTimer -= dt;
        if (e.strafeTimer <= 0) {
          e.strafeTimer = 1.6 + Math.random() * 1.4;
          e.strafeSign = -e.strafeSign;
        }

        const cover = spatialHash.queryCoverNear(e.x, e.z, 2.2);
        const wantCrouch = cover !== null && e.fireCooldown > 0.35;
        e.crouchAmount += ((wantCrouch ? 1 : 0) - e.crouchAmount) * Math.min(1, dt * 8);

        let mx = 0;
        let mz = 0;
        const baseSpd = e.armored ? 2.15 : 2.85;

        if (!hasLOS || distP > 17) {
          mx = dirPX * baseSpd;
          mz = dirPZ * baseSpd;
        } else if (distP < 7.5) {
          mx = -dirPX * baseSpd * 0.7;
          mz = -dirPZ * baseSpd * 0.7;
        } else {
          // Strafe tactically around cover
          mx = -dirPZ * e.strafeSign * baseSpd * 0.52;
          mz = dirPX * e.strafeSign * baseSpd * 0.52;
        }

        // Enemy separation push
        for (let j = 0; j < this.enemies.length; j++) {
          if (j === i) continue;
          const o = this.enemies[j];
          if (!o.alive) continue;
          const sdx = e.x - o.x;
          const sdz = e.z - o.z;
          const sdSq = sdx * sdx + sdz * sdz;
          if (sdSq > 0.001 && sdSq < 2.25) {
            const sd = Math.sqrt(sdSq);
            mx += (sdx / sd) * (1.5 - sd) * 2.4;
            mz += (sdz / sd) * (1.5 - sd) * 2.4;
          }
        }

        moveSpeed = Math.hypot(mx, mz);
        if (moveSpeed > 0.05) {
          spatialHash.resolveCircleMove(e.x, e.z, e.x + mx * dt, e.z + mz * dt, 0.44, moveOut);
          e.x = moveOut.x;
          e.z = moveOut.z;
          e.walkPhase += dt * moveSpeed * 2.7;
        }

        // Combat firing
        e.fireCooldown -= dt;
        if (hasLOS && distP < 24 && e.fireCooldown <= 0) {
          const spread = e.weapon === 'rifle' ? 0.085 : 0.07;
          const aimAng = Math.atan2(dirPX, dirPZ) + (Math.random() - 0.5) * spread * 2;
          const sx = Math.sin(aimAng);
          const sz = Math.cos(aimAng);
          const muzzleX = e.x + sx * 0.62;
          const muzzleZ = e.z + sz * 0.62;
          const muzzleY = 1.2 - e.crouchAmount * 0.35;

          const wallHit = spatialHash.raycast2D(
            muzzleX,
            muzzleZ,
            sx,
            sz,
            26,
            -1,
            false
          );
          const wallDist = wallHit ? wallHit.dist : 26;

          // Check player hit (smaller radius when crouched behind cover)
          const pFx = playerX - muzzleX;
          const pFz = playerZ - muzzleZ;
          const proj = pFx * sx + pFz * sz;
          const pRad = playerCrouching ? 0.3 : 0.46;
          let hitPlayer = false;
          let endDist = wallDist;

          if (proj > 0 && proj < wallDist) {
            const perpSq = pFx * pFx + pFz * pFz - proj * proj;
            if (perpSq <= pRad * pRad) {
              // If player is crouching near low cover blocking the shot ray, low cover intercepts!
              const lowCoverHit = playerCrouching
                ? spatialHash.raycast2D(muzzleX, muzzleZ, sx, sz, proj, -1, false)
                : null;
              if (!lowCoverHit) {
                hitPlayer = true;
                endDist = proj;
              }
            }
          }

          const endX = muzzleX + sx * endDist;
          const endZ = muzzleZ + sz * endDist;
          fx.spawnTracer(muzzleX, muzzleY, muzzleZ, endX, muzzleY, endZ, 0xffaa66);
          fx.spawnSmoke(muzzleX, muzzleY, muzzleZ, sx * 0.8, 0.3, sz * 0.8, 0.16, 0x9aa2a8, 0.45, 0.6);

          if (hitPlayer) {
            onPlayerHit(e.weapon === 'rifle' ? 11 : 13, sx, sz);
            fx.spawnChipBurst(endX, muzzleY, endZ, sx, sz, 4, 0x8a2424, 0.8);
          } else if (wallHit) {
            fx.spawnChipBurst(wallHit.x, muzzleY, wallHit.z, -sx, -sz, 4, 0x999fa2, 0.7);
          }

          if (e.burstLeft <= 0) {
            e.burstLeft = e.weapon === 'rifle' ? 2 : 1;
          } else {
            e.burstLeft--;
          }
          e.fireCooldown = e.burstLeft > 0 ? 0.22 : 1.05 + Math.random() * 0.55;
        }
      } else if (!e.alerted) {
        // Gentle idle crouch near cover
        const cover = spatialHash.queryCoverNear(e.x, e.z, 2.0);
        e.crouchAmount += ((cover ? 0.4 : 0) - e.crouchAmount) * Math.min(1, dt * 4);
      }

      this.applyPose(e, moveSpeed);
    }
  }

  private applyPose(e: EnemyUnit, moveSpeed: number): void {
    e.root.position.set(e.x, 0, e.z);
    e.root.rotation.y = e.yaw;

    const stride = moveSpeed > 0.15 ? Math.sin(e.walkPhase) * 0.45 : 0;
    const crouchDrop = e.crouchAmount * 0.28 + e.flinchHunch * 0.14;
    e.leftLeg.rotation.x = stride - e.crouchAmount * 0.38;
    e.rightLeg.rotation.x = -stride - e.crouchAmount * 0.38;

    e.torsoGroup.position.y = 0.72 - crouchDrop;
    e.torsoGroup.rotation.x = e.crouchAmount * 0.26 + e.flinchHunch * 0.52;
    e.torsoGroup.rotation.y = e.flinchTwist;
    e.torsoGroup.rotation.z = -e.flinchTwist * 0.24;

    e.rightArmGroup.rotation.x = -e.shoulderKick * 0.55;
    e.rightArmGroup.rotation.y = e.shoulderKick * 0.35;
    e.leftArmGroup.rotation.x = -e.flinchHunch * 0.35;
  }

  getLivingCount(): number {
    let n = 0;
    for (let i = 0; i < this.enemies.length; i++) if (this.enemies[i].alive) n++;
    return n;
  }

  dispose(): void {
    for (const g of this.sharedGeos) g.dispose();
    for (const m of this.sharedMats) m.dispose();
    for (const e of this.enemies) {
      for (const m of e.bodyMats) m.dispose();
    }
  }
}
