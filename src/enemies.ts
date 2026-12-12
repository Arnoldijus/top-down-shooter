import * as THREE from 'three';
import { FxPoolManager } from './particles';
import { RaycastHit, SpatialHash } from './spatialHash';
import {
  ColliderBox,
  EnemyAIState,
  EnemyArchetype,
  EnemyCanopyTarget,
  EnemySpawn,
  GameSettings,
  WeaponId
} from './types';

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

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
  archetype: EnemyArchetype;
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
  muzzleFlashTimer: number;

  // Tactical AI & Ambient state
  alerted: boolean;
  aiState: EnemyAIState;
  aiThinkTimer: number;
  stateTimer: number;
  repositionTimer: number;
  waypointX: number;
  waypointZ: number;
  inspectTargetX: number;
  inspectTargetZ: number;
  hasLookTarget: boolean;
  inspectCrouch: boolean;
  socialPartnerId: number;
  ambientYawTarget: number;

  // Cover & Flanking memory
  coverColliderId: number;
  coverSpotX: number;
  coverSpotZ: number;
  peekSpotX: number;
  peekSpotZ: number;
  coverIsHigh: boolean;
  lastKnownPlayerX: number;
  lastKnownPlayerZ: number;
  flankSign: number;
  avoidTimer: number;
  avoidSign: number;
  stuckAccum: number;

  // Morale & Suppression
  baseCourage: number;
  morale: number;
  suppression: number;

  // On-screen visibility & 0.55s Aim Telegraph
  onScreen: boolean;
  aimTelegraphTimer: number;
  hasAimLock: boolean;
  aimRaiseAmount: number;
  isOpeningShot: boolean;
  lostLosTimer: number;

  fireCooldown: number;
  burstLeft: number;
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
  gunMesh: THREE.Mesh;
  muzzleAnchor: THREE.Object3D;
  ejectAnchor: THREE.Object3D;
  muzzleFlashMesh: THREE.Mesh;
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
  shotsFiredOffScreen = 0;

  private readonly sharedGeos: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];

  private readonly legGeo: THREE.BoxGeometry;
  private readonly torsoGeo: THREE.BoxGeometry;
  private readonly headGeo: THREE.BoxGeometry;
  private readonly armGeo: THREE.BoxGeometry;
  private readonly gunGeo: THREE.BoxGeometry;
  private readonly flashGeo: THREE.OctahedronGeometry;
  private readonly chestPlateGeo: THREE.BoxGeometry;
  private readonly shoulderPlateGeo: THREE.BoxGeometry;
  private readonly helmetGeo: THREE.BoxGeometry;
  private readonly iceCrustGeo: THREE.DodecahedronGeometry;
  private readonly shadowGeo: THREE.CircleGeometry;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly iceMat: THREE.MeshLambertMaterial;
  private readonly flashMat: THREE.MeshBasicMaterial;

  // Reusable zero-allocation scratch containers
  private readonly frostColor = new THREE.Color(0x9be3f7);
  private readonly queryScratch: ColliderBox[] = [];
  private readonly enemyOwnLowIds = new Set<number>();
  private readonly tmpMuzzlePos = new THREE.Vector3();
  private readonly tmpEjectPos = new THREE.Vector3();
  private readonly tmpEjectDir = new THREE.Vector3();
  private readonly tmpBarrelFwd = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();

  constructor(spawns: EnemySpawn[]) {
    this.legGeo = this.trackGeo(new THREE.BoxGeometry(0.22, 0.72, 0.24));
    this.torsoGeo = this.trackGeo(new THREE.BoxGeometry(0.56, 0.68, 0.34));
    this.headGeo = this.trackGeo(new THREE.BoxGeometry(0.32, 0.32, 0.32));
    this.armGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 0.56, 0.18));
    this.gunGeo = this.trackGeo(new THREE.BoxGeometry(0.1, 0.14, 0.58));
    this.flashGeo = this.trackGeo(new THREE.OctahedronGeometry(0.14, 0));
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
    this.flashMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffd07a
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

  spawnWaveUnit(sp: EnemySpawn, targetPlayerX: number, targetPlayerZ: number): EnemyUnit {
    const id = this.enemies.length;
    const unit = this.createEnemy(id, sp);
    if (sp.startAlerted) {
      unit.alerted = true;
      unit.aiState = 'advance_cover';
      unit.lastKnownPlayerX = targetPlayerX;
      unit.lastKnownPlayerZ = targetPlayerZ;
      unit.aiThinkTimer = 0.05 + (id % 4) * 0.08;
      unit.stateTimer = 1.6 + (id % 3) * 0.4;
      unit.aimTelegraphTimer = 0.55;
      unit.hasAimLock = false;
      unit.isOpeningShot = true;
    }
    this.enemies.push(unit);
    return unit;
  }

  private createEnemy(id: number, sp: EnemySpawn): EnemyUnit {
    const root = new THREE.Group();
    root.position.set(sp.x, 0, sp.z);
    root.rotation.y = sp.yaw;

    const shadowMesh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    shadowMesh.position.y = 0.02;
    root.add(shadowMesh);

    const bodyPivot = new THREE.Group();
    if (sp.archetype === 'heavy') {
      bodyPivot.scale.set(1.1, 1.06, 1.1);
    }
    root.add(bodyPivot);

    const bodyMats: THREE.MeshLambertMaterial[] = [];
    const baseColors: number[] = [];
    const makeMat = (hex: number) => {
      const m = new THREE.MeshLambertMaterial({ color: hex });
      bodyMats.push(m);
      baseColors.push(hex);
      return m;
    };

    const pantsColor = sp.archetype === 'heavy' ? 0x343a3d : sp.archetype === 'rusher' ? 0x3c3431 : 0x453e37;
    const jacketColor =
      sp.archetype === 'heavy'
        ? 0x3b4744
        : sp.archetype === 'rusher'
          ? 0x7e4239
          : sp.weapon === 'rifle'
            ? 0x5c4738
            : 0x4e5246;
    const skinColor = 0xc5a38c;
    const gunColor = 0x24282c;
    const armorColor = 0x626c70;

    const legMat = makeMat(pantsColor);
    const torsoMat = makeMat(jacketColor);
    const headMat = makeMat(skinColor);
    const gunMat = makeMat(gunColor);

    // Facing +Z: anatomical LEFT is +X, anatomical RIGHT is -X
    const leftLeg = new THREE.Mesh(this.legGeo, legMat);
    leftLeg.position.set(0.14, 0.36, 0);
    bodyPivot.add(leftLeg);

    const rightLeg = new THREE.Mesh(this.legGeo, legMat);
    rightLeg.position.set(-0.14, 0.36, 0);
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
    leftArmGroup.position.set(0.36, 0.56, 0);
    const leftArmMesh = new THREE.Mesh(this.armGeo, torsoMat);
    leftArmMesh.position.set(-0.04, -0.22, 0.12);
    leftArmMesh.rotation.set(-0.85, 0, -0.22);
    leftArmGroup.add(leftArmMesh);
    torsoGroup.add(leftArmGroup);

    const rightArmGroup = new THREE.Group();
    rightArmGroup.position.set(-0.36, 0.56, 0);
    const rightArmMesh = new THREE.Mesh(this.armGeo, torsoMat);
    rightArmMesh.position.set(0.02, -0.18, 0.14);
    rightArmMesh.rotation.x = -1.2;
    rightArmGroup.add(rightArmMesh);

    const gunZScale = sp.weapon === 'rifle' ? 1.2 : 0.65;
    const gunMesh = new THREE.Mesh(this.gunGeo, gunMat);
    gunMesh.position.set(0.06, -0.1, 0.44);
    gunMesh.scale.set(1, 1, gunZScale);

    const muzzleAnchor = new THREE.Object3D();
    muzzleAnchor.name = 'muzzleAnchor';
    muzzleAnchor.position.set(0, 0.02, 0.3);

    const ejectAnchor = new THREE.Object3D();
    ejectAnchor.name = 'ejectAnchor';
    ejectAnchor.position.set(-0.06, 0.04, 0);

    const muzzleFlashMesh = new THREE.Mesh(this.flashGeo, this.flashMat);
    muzzleFlashMesh.position.set(0, 0, 0.06);
    muzzleFlashMesh.visible = false;
    muzzleAnchor.add(muzzleFlashMesh);

    gunMesh.add(muzzleAnchor, ejectAnchor);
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
      leftShoulder.position.set(0.38, 0.58, 0);
      torsoGroup.add(leftShoulder);

      const rightShoulder = new THREE.Mesh(this.shoulderPlateGeo, armorMat);
      rightShoulder.position.set(-0.38, 0.58, 0);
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

    const baseHp =
      sp.archetype === 'heavy' ? 145 : sp.archetype === 'rusher' ? 68 : 78;
    const baseCourage =
      (sp.archetype === 'heavy' ? 1.25 : sp.archetype === 'rusher' ? 1.18 : 0.88) +
      ((id % 5) - 2) * 0.06;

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
      hp: baseHp,
      maxHp: baseHp,
      armored: sp.armored,
      archetype: sp.archetype,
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
      muzzleFlashTimer: 0,
      alerted: false,
      aiState: 'ambient_pause',
      aiThinkTimer: 0.05 + (id % 5) * 0.07,
      stateTimer: (id % 5) * 0.22,
      repositionTimer: 3.5 + (id % 4) * 0.9,
      waypointX: sp.x,
      waypointZ: sp.z,
      inspectTargetX: sp.x,
      inspectTargetZ: sp.z,
      hasLookTarget: false,
      inspectCrouch: false,
      socialPartnerId: -1,
      ambientYawTarget: sp.yaw,
      coverColliderId: -1,
      coverSpotX: sp.x,
      coverSpotZ: sp.z,
      peekSpotX: sp.x,
      peekSpotZ: sp.z,
      coverIsHigh: false,
      lastKnownPlayerX: sp.x,
      lastKnownPlayerZ: sp.z,
      flankSign: id % 2 === 0 ? 1 : -1,
      avoidTimer: 0,
      avoidSign: id % 2 === 0 ? 1 : -1,
      stuckAccum: 0,
      baseCourage,
      morale: 1.0,
      suppression: 0.0,
      onScreen: false,
      aimTelegraphTimer: 0,
      hasAimLock: false,
      aimRaiseAmount: 0,
      isOpeningShot: true,
      lostLosTimer: 0,
      fireCooldown: 0.35 + (id % 4) * 0.15,
      burstLeft: 0,
      walkPhase: id * 0.9,
      crouchAmount: 0,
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
      gunMesh,
      muzzleAnchor,
      ejectAnchor,
      muzzleFlashMesh,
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
    return this.raycastEnemiesHeightAware(ox, oz, dx, dz, maxDist, null);
  }

  raycastEnemiesHeightAware(
    ox: number,
    oz: number,
    dx: number,
    dz: number,
    maxHighDist: number,
    lowHit: RaycastHit | null
  ): EnemyRayHit | null {
    let bestDist = maxHighDist;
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
      if (hitDist >= bestDist) continue;

      // Ducked/crouched enemies behind low cover are shielded by that low cover;
      // upright/peeking enemies behind low cover are exposed above it and take hits cleanly!
      const enemyDucked = e.crouchAmount >= 0.55;
      if (enemyDucked && lowHit !== null && lowHit.dist < hitDist) {
        continue;
      }

      bestDist = hitDist;
      bestEnemy = e;
    }

    if (!bestEnemy) return null;
    const lowInFront = lowHit !== null && lowHit.dist < bestDist;
    const hitY =
      bestEnemy.crouchAmount >= 0.55
        ? 0.82
        : lowInFront
          ? 1.34
          : 1.16;

    return {
      enemy: bestEnemy,
      dist: bestDist,
      hitX: ox + dx * bestDist,
      hitY,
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
        this.alertEnemy(e, cx, cz);
        e.iceOverlay.visible = true;
        fx.spawnShardBurst(e.x, 1.0, e.z, dx, dz, 6, 0x9ce8ff, 0.9);
      }
    }
  }

  private alertEnemy(e: EnemyUnit, targetX: number, targetZ: number): void {
    e.lastKnownPlayerX = targetX;
    e.lastKnownPlayerZ = targetZ;
    if (e.alerted) return;
    e.alerted = true;
    e.aiState = 'seek_cover';
    e.aiThinkTimer = 0.04 + (e.id % 4) * 0.04;
    e.stateTimer = 3.2;
    e.aimTelegraphTimer = 0.55;
    e.hasAimLock = false;
    e.isOpeningShot = true;
    e.socialPartnerId = -1;
    e.hasLookTarget = false;
    e.inspectCrouch = false;
  }

  alertNearby(
    cx: number,
    cz: number,
    radius: number,
    targetX = cx,
    targetZ = cz
  ): void {
    const rSq = radius * radius;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      const dx = e.x - cx;
      const dz = e.z - cz;
      if (dx * dx + dz * dz <= rSq) {
        if (!e.alerted) {
          this.alertEnemy(e, targetX, targetZ);
        } else {
          e.lastKnownPlayerX = targetX;
          e.lastKnownPlayerZ = targetZ;
        }
      }
    }
  }

  notifyShotNearMiss(
    ox: number,
    oz: number,
    dirX: number,
    dirZ: number,
    maxDist: number,
    excludeEnemyId: number,
    settings: GameSettings
  ): void {
    const nearRadiusSq = 2.6 * 2.6;
    const courageSetting = Math.max(0.25, settings.enemyCourage);

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive || e.id === excludeEnemyId) continue;
      const fx = e.x - ox;
      const fz = e.z - oz;
      const proj = fx * dirX + fz * dirZ;
      if (proj < 0.4 || proj > maxDist + 1.2) continue;
      const perpSq = fx * fx + fz * fz - proj * proj;
      if (perpSq > nearRadiusSq) continue;

      if (!e.alerted) {
        this.alertEnemy(e, ox, oz);
      }
      const effCourage = e.baseCourage * courageSetting;
      e.suppression = Math.min(1.0, e.suppression + 0.24 / effCourage);
      e.morale = Math.max(0.05, e.morale - 0.09 / effCourage);

      if (e.aiState === 'cover_peek') {
        if (e.suppression > 0.58 * Math.min(1.3, effCourage)) {
          e.aiState = 'cover_duck';
          e.stateTimer = 0.9 + (e.suppression * 1.6) / effCourage;
          e.hasAimLock = false;
          e.aimTelegraphTimer = 0.55;
        } else if (e.aimTelegraphTimer > 0) {
          e.aimTelegraphTimer = Math.min(0.75, e.aimTelegraphTimer + 0.16);
        }
      }
    }
  }

  private onAllyCollapsed(ax: number, az: number, settings: GameSettings): void {
    const shockRadiusSq = 15.0 * 15.0;
    const courageSetting = Math.max(0.25, settings.enemyCourage);
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      const dx = e.x - ax;
      const dz = e.z - az;
      if (dx * dx + dz * dz <= shockRadiusSq) {
        if (!e.alerted) {
          this.alertEnemy(e, ax, az);
        }
        const effCourage = e.baseCourage * courageSetting;
        e.morale = Math.max(0.05, e.morale - 0.28 / effCourage);
        e.suppression = Math.min(1.0, e.suppression + 0.36 / effCourage);
        e.aiThinkTimer = Math.min(e.aiThinkTimer, 0.12);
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

    this.alertEnemy(e, hitX - dirX * 4, hitZ - dirZ * 4);
    this.alertNearby(e.x, e.z, 15, hitX - dirX * 4, hitZ - dirZ * 4);
    e.hitFlashTimer = 0.09;

    const isFrozen = e.freezeTimer > 0;
    const flinchScale = settings.hitFlinchForce;
    const effCourage = e.baseCourage * Math.max(0.25, settings.enemyCourage);

    // Facing +Z: anatomical right is local -X = (-cos(yaw), sin(yaw))
    const rightX = -Math.cos(e.yaw);
    const rightZ = Math.sin(e.yaw);
    const latOffset = (hitX - e.x) * rightX + (hitZ - e.z) * rightZ;
    const twistSign = latOffset >= 0 ? 1 : -1;

    let plateHit = false;
    let plateBroke = false;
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
        let targetKey = activePlates[0].key;
        if (twistSign < 0 && a.leftHp > 0) targetKey = 'left';
        else if (twistSign > 0 && a.rightHp > 0) targetKey = 'right';
        else if (a.chestHp > 0) targetKey = 'chest';
        else if (a.helmetHp > 0) targetKey = 'helmet';

        if (targetKey === 'chest') {
          a.chestHp -= dmgToPlate;
          if (a.chestHp <= 0) {
            a.chest.visible = false;
            plateBroke = true;
            fx.spawnShardBurst(e.x, 1.05, e.z, dirX, dirZ, 12, 0x758086, 1.15);
          }
        } else if (targetKey === 'left') {
          a.leftHp -= dmgToPlate;
          if (a.leftHp <= 0) {
            a.leftShoulder.visible = false;
            plateBroke = true;
            fx.spawnShardBurst(e.x, 1.25, e.z, dirX, dirZ, 9, 0x758086, 1.05);
          }
        } else if (targetKey === 'right') {
          a.rightHp -= dmgToPlate;
          if (a.rightHp <= 0) {
            a.rightShoulder.visible = false;
            plateBroke = true;
            fx.spawnShardBurst(e.x, 1.25, e.z, dirX, dirZ, 9, 0x758086, 1.05);
          }
        } else {
          a.helmetHp -= dmgToPlate;
          if (a.helmetHp <= 0) {
            a.helmet.visible = false;
            plateBroke = true;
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

    // Morale & Suppression reaction
    e.suppression = Math.min(1.0, e.suppression + (plateHit ? 0.28 : 0.44) / effCourage);
    e.morale = Math.max(0.05, e.morale - (plateHit ? 0.14 : 0.24) / effCourage);
    if (plateBroke) {
      e.morale = Math.max(0.05, e.morale - 0.16 / effCourage);
      e.suppression = Math.min(1.0, e.suppression + 0.18 / effCourage);
    }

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
      e.alive = false;
      e.collapsing = true;
      e.collapseProgress = 0;
      e.fallYaw = Math.atan2(dirX, dirZ);
      e.iceOverlay.visible = false;
      e.muzzleFlashTimer = 0;
      e.muzzleFlashMesh.visible = false;

      if (isFrozen) {
        if (e.armor) {
          e.armor.chest.visible = false;
          e.armor.helmet.visible = false;
          e.armor.leftShoulder.visible = false;
          e.armor.rightShoulder.visible = false;
        }
        fx.spawnShardBurst(e.x, 1.05, e.z, dirX, dirZ, 22, 0xb0f0ff, 1.3);
        fx.spawnSmoke(e.x, 0.9, e.z, dirX * 1.4, 0.8, dirZ * 1.4, 0.8, 0xbfefff, 0.9, 1.2);
      }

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

      this.onAllyCollapsed(e.x, e.z, settings);
      return;
    }

    if (plateHit) {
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
      const stumbleSpeed = knockback * 5.2 * flinchScale;
      e.stumbleVelX = dirX * stumbleSpeed;
      e.stumbleVelZ = dirZ * stumbleSpeed;
      e.staggerTimer = Math.max(e.staggerTimer, 0.42);
      e.flinchHunch = 0.95 * Math.min(1.5, flinchScale);
      e.flinchTwist = twistSign * 0.82 * Math.min(1.5, flinchScale);
      e.shoulderKick = 0.65;
      e.fireCooldown = Math.max(e.fireCooldown, 0.62);
    }

    // Immediate tactical reaction when suppressed/wounded while exposed
    e.aiThinkTimer = Math.min(e.aiThinkTimer, 0.08);
    if (e.aiState === 'cover_peek' && (e.suppression > 0.62 || e.morale < 0.45)) {
      e.aiState = 'cover_duck';
      e.stateTimer = 0.85 + (e.suppression * 1.4) / effCourage;
      e.hasAimLock = false;
      e.aimTelegraphTimer = 0.55;
    }
  }

  private chooseNextAmbientRoutine(
    e: EnemyUnit,
    index: number,
    spatialHash: SpatialHash
  ): void {
    e.socialPartnerId = -1;
    e.hasLookTarget = false;
    e.inspectCrouch = false;

    const roll = Math.random();

    // 1. Inspect nearby prop or vehicle (~34%)
    if (roll < 0.34) {
      const nearby = spatialHash.queryRadius(e.homeX, e.homeZ, 11.5, this.queryScratch);
      if (nearby.length > 0) {
        const start = Math.floor(Math.random() * nearby.length);
        for (let k = 0; k < nearby.length; k++) {
          const c = nearby[(start + k) % nearby.length];
          if (c.isCarCabin || (c.kind !== 'prop' && c.kind !== 'car')) continue;
          const side = Math.floor(Math.random() * 4);
          let lx = 0;
          let lz = 0;
          if (side === 0) lx = c.halfW + 0.95;
          else if (side === 1) lx = -(c.halfW + 0.95);
          else if (side === 2) lz = c.halfD + 0.95;
          else lz = -(c.halfD + 0.95);

          const wx = c.x + (lx * c.cos - lz * c.sin);
          const wz = c.z + (lx * c.sin + lz * c.cos);
          if (!spatialHash.isPointBlocked(wx, wz, 0.5)) {
            e.aiState = 'ambient_inspect';
            e.waypointX = wx;
            e.waypointZ = wz;
            e.inspectTargetX = c.x;
            e.inspectTargetZ = c.z;
            e.stateTimer = 5.5 + Math.random() * 2.0;
            return;
          }
        }
      }
    }

    // 2. Walk to nearby unalerted ally and pause briefly (~26%)
    if (roll < 0.60) {
      let bestPartner: EnemyUnit | null = null;
      let bestDistSq = 13.0 * 13.0;
      for (let j = 0; j < this.enemies.length; j++) {
        if (j === index) continue;
        const o = this.enemies[j];
        if (!o.alive || o.alerted || o.aiState === 'ambient_social') continue;
        const dx = o.x - e.x;
        const dz = o.z - e.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > 3.5 && dSq < bestDistSq) {
          bestDistSq = dSq;
          bestPartner = o;
        }
      }
      if (bestPartner) {
        const ang = Math.atan2(e.x - bestPartner.x, e.z - bestPartner.z) + (Math.random() - 0.5) * 0.9;
        const wx = bestPartner.x + Math.sin(ang) * 1.55;
        const wz = bestPartner.z + Math.cos(ang) * 1.55;
        if (!spatialHash.isPointBlocked(wx, wz, 0.48)) {
          e.aiState = 'ambient_social';
          e.waypointX = wx;
          e.waypointZ = wz;
          e.socialPartnerId = bestPartner.id;
          e.stateTimer = 5.8 + Math.random() * 1.5;
          return;
        }
      }
    }

    // 3. Slow local patrol loop near home post
    for (let attempt = 0; attempt < 6; attempt++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 3.2 + Math.random() * 5.8;
      const baseX = attempt < 4 ? e.homeX : e.x;
      const baseZ = attempt < 4 ? e.homeZ : e.z;
      const wx = baseX + Math.sin(ang) * dist;
      const wz = baseZ + Math.cos(ang) * dist;
      if (!spatialHash.isPointBlocked(wx, wz, 0.52)) {
        e.aiState = 'ambient_patrol';
        e.waypointX = wx;
        e.waypointZ = wz;
        e.stateTimer = 5.5 + Math.random() * 2.2;
        return;
      }
    }

    // Fallback pause & look around
    e.aiState = 'ambient_pause';
    e.ambientYawTarget = e.yaw + (Math.random() - 0.5) * 1.8;
    e.stateTimer = 1.6 + Math.random() * 1.6;
  }

  private findCoverSpot(
    e: EnemyUnit,
    threatX: number,
    threatZ: number,
    mode: 'hold' | 'flank' | 'fallback' | 'advance',
    spatialHash: SpatialHash
  ): boolean {
    const nearby = spatialHash.queryRadius(e.x, e.z, 14.5, this.queryScratch);
    const curDistToThreat = Math.hypot(e.x - threatX, e.z - threatZ);
    const curThreatAngle = Math.atan2(e.z - threatZ, e.x - threatX);

    let bestScore = -1e9;
    let bestColliderId = -1;
    let bestSx = e.x;
    let bestSz = e.z;
    let bestPx = e.x;
    let bestPz = e.z;
    let bestIsHigh = false;

    for (let i = 0; i < nearby.length; i++) {
      const c = nearby[i];
      if (c.isCarCabin) continue;

      if (mode === 'flank' && c.id === e.coverColliderId && nearby.length > 2) {
        continue;
      }

      // Vector from threat -> collider center in collider local coords
      const tx = c.x - threatX;
      const tz = c.z - threatZ;
      const ltx = tx * c.cos + tz * c.sin;
      const ltz = -tx * c.sin + tz * c.cos;

      let slx = 0;
      let slz = 0;
      let plx1 = 0;
      let plz1 = 0;
      let plx2 = 0;
      let plz2 = 0;

      if (Math.abs(ltx) / (c.halfW + 0.1) >= Math.abs(ltz) / (c.halfD + 0.1)) {
        const side = ltx >= 0 ? 1 : -1;
        slx = side * (c.halfW + 0.82);
        slz = Math.max(-c.halfD * 0.45, Math.min(c.halfD * 0.45, ltz));
        const cornerSign = ltz >= 0 ? 1 : -1;
        plx1 = side * (c.halfW + 0.72);
        plz1 = cornerSign * (c.halfD + 0.88);
        plx2 = plx1;
        plz2 = -cornerSign * (c.halfD + 0.88);
      } else {
        const side = ltz >= 0 ? 1 : -1;
        slx = Math.max(-c.halfW * 0.45, Math.min(c.halfW * 0.45, ltx));
        slz = side * (c.halfD + 0.82);
        const cornerSign = ltx >= 0 ? 1 : -1;
        plx1 = cornerSign * (c.halfW + 0.88);
        plz1 = side * (c.halfD + 0.72);
        plx2 = -cornerSign * (c.halfW + 0.88);
        plz2 = plz1;
      }

      const sx = c.x + (slx * c.cos - slz * c.sin);
      const sz = c.z + (slx * c.sin + slz * c.cos);
      if (spatialHash.isPointBlocked(sx, sz, 0.48)) continue;

      // Avoid crowding another living enemy's cover spot
      let crowded = false;
      for (let j = 0; j < this.enemies.length; j++) {
        const o = this.enemies[j];
        if (!o.alive || o.id === e.id) continue;
        const dx1 = sx - o.coverSpotX;
        const dz1 = sz - o.coverSpotZ;
        const dx2 = sx - o.x;
        const dz2 = sz - o.z;
        if (dx1 * dx1 + dz1 * dz1 < 1.35 * 1.35 || dx2 * dx2 + dz2 * dz2 < 1.1 * 1.1) {
          crowded = true;
          break;
        }
      }
      if (crowded) continue;

      const distSpotToThreat = Math.hypot(sx - threatX, sz - threatZ);
      const distColliderToThreat = Math.hypot(c.x - threatX, c.z - threatZ);
      if (distSpotToThreat < distColliderToThreat - 0.1) continue;

      const travelDist = Math.hypot(sx - e.x, sz - e.z);
      const isHigh = c.heightType === 'high';
      let px = sx;
      let pz = sz;
      if (isHigh) {
        const p1x = c.x + (plx1 * c.cos - plz1 * c.sin);
        const p1z = c.z + (plx1 * c.sin + plz1 * c.cos);
        const p2x = c.x + (plx2 * c.cos - plz2 * c.sin);
        const p2z = c.z + (plx2 * c.sin + plz2 * c.cos);
        if (!spatialHash.isPointBlocked(p1x, p1z, 0.45)) {
          px = p1x;
          pz = p1z;
        } else if (!spatialHash.isPointBlocked(p2x, p2z, 0.45)) {
          px = p2x;
          pz = p2z;
        }
      }

      // Check high-cover peek LOS toward threat
      const toThreatX = threatX - px;
      const toThreatZ = threatZ - pz;
      const toThreatD = Math.hypot(toThreatX, toThreatZ) || 1;
      const peekBlockedByHigh =
        spatialHash.raycast2D(px, pz, toThreatX / toThreatD, toThreatZ / toThreatD, Math.max(0.5, toThreatD - 0.4), -1, true) !== null;

      let score = Math.random() * 2.4 - travelDist * 0.45;
      if (mode === 'hold') {
        const idealDelta = Math.abs(distSpotToThreat - 12.5);
        score += 10 - idealDelta * 0.75;
        if (!peekBlockedByHigh) score += 6.5;
        if (c.id === e.coverColliderId) score += 1.5;
      } else if (mode === 'flank') {
        const spotAng = Math.atan2(sz - threatZ, sx - threatX);
        const angDelta = wrapAngle(spotAng - curThreatAngle);
        const signedFlank = angDelta * e.flankSign;
        score += Math.abs(angDelta) * 11.0 + (signedFlank > 0 ? 4.0 : 0);
        score -= Math.abs(distSpotToThreat - 11.5) * 0.55;
        if (!peekBlockedByHigh) score += 5.0;
      } else if (mode === 'fallback') {
        score += Math.min(10, distSpotToThreat - curDistToThreat) * 1.4;
        if (isHigh) score += 4.5;
        if (distSpotToThreat < 12) score -= 5.0;
      } else {
        // advance: move closer with lateral flank preference, never pure straight-line rush
        const spotAng = Math.atan2(sz - threatZ, sx - threatX);
        const angDelta = Math.abs(wrapAngle(spotAng - curThreatAngle));
        score += Math.min(8, curDistToThreat - distSpotToThreat) * 1.2 + angDelta * 5.0;
        if (!peekBlockedByHigh) score += 4.0;
      }

      if (score > bestScore) {
        bestScore = score;
        bestColliderId = c.id;
        bestSx = sx;
        bestSz = sz;
        bestPx = px;
        bestPz = pz;
        bestIsHigh = isHigh;
      }
    }

    if (bestColliderId < 0) return false;
    e.coverColliderId = bestColliderId;
    e.coverSpotX = bestSx;
    e.coverSpotZ = bestSz;
    e.peekSpotX = bestPx;
    e.peekSpotZ = bestPz;
    e.coverIsHigh = bestIsHigh;
    e.waypointX = bestSx;
    e.waypointZ = bestSz;
    return true;
  }

  private fireEnemyShot(
    e: EnemyUnit,
    playerX: number,
    playerZ: number,
    playerCrouching: boolean,
    dirPX: number,
    dirPZ: number,
    moveSpeed: number,
    spatialHash: SpatialHash,
    fx: FxPoolManager,
    settings: GameSettings,
    onPlayerHit: (damage: number, dirX: number, dirZ: number) => void
  ): void {
    // Hard safety guard: NEVER fire off-screen
    if (!e.onScreen) {
      this.shotsFiredOffScreen++;
      return;
    }

    e.muzzleFlashTimer = 0.055;
    e.shoulderKick = Math.max(e.shoulderKick, 0.35);
    this.applyPose(e, moveSpeed);
    e.gunMesh.updateWorldMatrix(true, true);

    e.muzzleAnchor.getWorldPosition(this.tmpMuzzlePos);
    e.muzzleAnchor.getWorldQuaternion(this.tmpQuat);
    this.tmpBarrelFwd.set(0, 0, 1).applyQuaternion(this.tmpQuat);
    this.tmpBarrelFwd.y = 0;
    if (this.tmpBarrelFwd.lengthSq() > 1e-6) this.tmpBarrelFwd.normalize();
    else this.tmpBarrelFwd.set(Math.sin(e.yaw), 0, Math.cos(e.yaw));

    e.ejectAnchor.getWorldPosition(this.tmpEjectPos);
    e.ejectAnchor.getWorldQuaternion(this.tmpQuat);
    this.tmpEjectDir.set(-1, 0, 0).applyQuaternion(this.tmpQuat);
    this.tmpEjectDir.y = 0;
    if (this.tmpEjectDir.lengthSq() > 1e-6) this.tmpEjectDir.normalize();
    else this.tmpEjectDir.set(-Math.cos(e.yaw), 0, Math.sin(e.yaw));

    // Imperfect accuracy: angular spread + opening-shot error + movement & suppression penalties
    const baseSpread = e.weapon === 'rifle' ? 0.115 : 0.135;
    const openingErr = e.isOpeningShot ? 0.11 : 0;
    const moveErr = Math.min(0.14, (moveSpeed / 2.8) * 0.13);
    const suppErr = e.suppression * 0.16 + (1 - e.morale) * 0.06;
    const accScale = Math.max(0.25, settings.enemyAccuracy);
    const totalSpread = Math.min(0.55, Math.max(0.03, (baseSpread + openingErr + moveErr + suppErr) / accScale));

    const aimAng = Math.atan2(dirPX, dirPZ) + (Math.random() - 0.5) * 2 * totalSpread;
    const sx = Math.sin(aimAng);
    const sz = Math.cos(aimAng);

    const mx = this.tmpMuzzlePos.x;
    const my = this.tmpMuzzlePos.y;
    const mz = this.tmpMuzzlePos.z;

    // Height-aware raycast ignoring enemy's own adjacent low cover (~33% shorter effective range)
    const maxShootRange =
      e.archetype === 'heavy' ? 19.5 : e.archetype === 'rusher' ? 13.5 : 18.0;
    spatialHash.collectAdjacentLowCoverIds(e.x, e.z, 1.55, this.enemyOwnLowIds);
    const highHit = spatialHash.raycast2D(e.x, e.z, sx, sz, maxShootRange, -1, true);
    const maxHighDist = highHit ? highHit.dist : maxShootRange;
    const lowHit = playerCrouching
      ? spatialHash.raycast2D(e.x, e.z, sx, sz, maxHighDist, -1, false, this.enemyOwnLowIds)
      : null;
    const wallHit = lowHit ?? highHit;
    const wallDist = wallHit ? wallHit.dist : maxHighDist;

    const pFx = playerX - e.x;
    const pFz = playerZ - e.z;
    const proj = pFx * sx + pFz * sz;
    const pRad = playerCrouching ? 0.3 : 0.46;
    let hitPlayer = false;
    let endDist = wallDist;

    if (proj > 0 && proj < wallDist) {
      const perpSq = pFx * pFx + pFz * pFz - proj * proj;
      if (perpSq <= pRad * pRad) {
        hitPlayer = true;
        endDist = proj;
      }
    }

    const endX = e.x + sx * endDist;
    const endZ = e.z + sz * endDist;
    const dot = (endX - mx) * sx + (endZ - mz) * sz;
    const tx = dot > 0.15 ? mx : e.x + sx * 0.25;
    const tz = dot > 0.15 ? mz : e.z + sz * 0.25;

    fx.spawnTracer(tx, my, tz, endX, my, endZ, 0xffaa66);
    fx.spawnSmoke(
      mx,
      my,
      mz,
      this.tmpBarrelFwd.x * 0.85,
      0.32,
      this.tmpBarrelFwd.z * 0.85,
      0.16,
      0x9aa2a8,
      0.45,
      0.6
    );
    fx.spawnShellCasing(
      this.tmpEjectPos.x,
      this.tmpEjectPos.y,
      this.tmpEjectPos.z,
      this.tmpEjectDir.x,
      this.tmpEjectDir.z,
      this.tmpBarrelFwd.x,
      this.tmpBarrelFwd.z
    );

    if (hitPlayer) {
      onPlayerHit(e.weapon === 'rifle' ? 11 : 13, sx, sz);
      fx.spawnChipBurst(endX, my, endZ, sx, sz, 4, 0x8a2424, 0.8);
    } else if (wallHit) {
      const hy = wallHit.collider.heightType === 'low' ? Math.min(wallHit.collider.topY * 0.82, my) : my;
      fx.spawnChipBurst(wallHit.x, hy, wallHit.z, -sx, -sz, 4, 0x999fa2, 0.7);
    }

    e.isOpeningShot = false;
    if (e.burstLeft <= 0) {
      e.burstLeft = e.weapon === 'rifle' ? (e.suppression > 0.45 ? 1 : 2) : e.suppression > 0.45 ? 0 : 1;
    } else {
      e.burstLeft--;
    }
    if (e.burstLeft > 0) {
      e.fireCooldown = 0.22 + (e.suppression > 0.4 ? 0.1 : 0);
    } else {
      // Finish burst: duck back down behind cover or shift tactically
      e.fireCooldown = 0.95 + Math.random() * 0.55;
      if (e.coverColliderId >= 0) {
        const effCourage = e.baseCourage * Math.max(0.25, settings.enemyCourage);
        e.aiState = 'cover_duck';
        e.stateTimer = 0.75 + Math.random() * 0.65 + (e.suppression * 1.4) / effCourage;
        e.hasAimLock = false;
      } else {
        e.aimTelegraphTimer = 0.28;
      }
    }
  }

  update(
    dt: number,
    playerX: number,
    playerZ: number,
    playerCrouching: boolean,
    spatialHash: SpatialHash,
    fx: FxPoolManager,
    settings: GameSettings,
    isWorldOnScreen: (wx: number, wy: number, wz: number) => boolean,
    onPlayerHit: (damage: number, dirX: number, dirZ: number) => void
  ): void {
    const moveOut = { x: 0, z: 0 };
    const courageSetting = Math.max(0.25, settings.enemyCourage);

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];

      if (!e.alive) {
        if (e.collapsing) {
          e.collapseProgress = Math.min(1, e.collapseProgress + dt / 0.44);
          const p = e.collapseProgress;
          const ease = 1 - Math.pow(1 - p, 2.3);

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

      e.muzzleFlashTimer = Math.max(0, e.muzzleFlashTimer - dt);
      if (e.hitFlashTimer > 0) e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
      if (e.freezeTimer > 0) {
        e.freezeTimer = Math.max(0, e.freezeTimer - dt);
        if (e.freezeTimer <= 0) e.iceOverlay.visible = false;
      }

      for (let m = 0; m < e.bodyMats.length; m++) {
        const mat = e.bodyMats[m];
        mat.color.setHex(e.baseColors[m]);
        if (e.hitFlashTimer > 0) {
          mat.emissive.setHex(0x664433);
        } else if (e.freezeTimer > 0) {
          mat.color.lerp(this.frostColor, 0.55);
          mat.emissive.setHex(0x163847);
        } else {
          mat.emissive.setHex(0x000000);
        }
      }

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

      if (e.freezeTimer > 0) {
        this.applyPose(e, 0);
        continue;
      }

      const effCourage = e.baseCourage * courageSetting;
      const toPX = playerX - e.x;
      const toPZ = playerZ - e.z;
      const distP = Math.hypot(toPX, toPZ) || 0.001;
      const dirPX = toPX / distP;
      const dirPZ = toPZ / distP;

      const effShootRange =
        e.archetype === 'heavy' ? 19.0 : e.archetype === 'rusher' ? 12.5 : 17.5;
      e.onScreen = distP < effShootRange + 6 && isWorldOnScreen(e.x, 1.1, e.z);
      e.aiThinkTimer -= dt;
      e.stateTimer -= dt;

      // Unalerted Ambient Routines + Vision Cone Detection
      if (!e.alerted) {
        e.aimRaiseAmount += (0 - e.aimRaiseAmount) * Math.min(1, dt * 6);

        // Vision detection check (vision cone or close proximity, blocked by cover)
        const detectDist = playerCrouching ? 15.5 : 22.0;
        if (distP < detectDist) {
          const facingDot = Math.sin(e.yaw) * dirPX + Math.cos(e.yaw) * dirPZ;
          if (distP < 5.5 || facingDot > 0.38) {
            const highBlock = spatialHash.raycast2D(e.x, e.z, dirPX, dirPZ, distP - 0.3, -1, true);
            if (!highBlock) {
              const lowBlock = playerCrouching
                ? spatialHash.raycast2D(e.x, e.z, dirPX, dirPZ, distP - 0.3, -1, false)
                : null;
              if (!lowBlock) {
                this.alertEnemy(e, playerX, playerZ);
                this.alertNearby(e.x, e.z, 10, playerX, playerZ);
              }
            }
          }
        }
      }

      let moveSpeed = 0;

      if (!e.alerted) {
        if (e.aiState === 'ambient_pause') {
          if (e.hasLookTarget) {
            const lookAng = Math.atan2(e.inspectTargetX - e.x, e.inspectTargetZ - e.z);
            e.yaw = wrapAngle(e.yaw + wrapAngle(lookAng - e.yaw) * Math.min(1, dt * 4.5));
          } else {
            e.yaw = wrapAngle(e.yaw + wrapAngle(e.ambientYawTarget - e.yaw) * Math.min(1, dt * 2.4));
          }
          const targetCrouch = e.inspectCrouch ? 0.38 : 0;
          e.crouchAmount += (targetCrouch - e.crouchAmount) * Math.min(1, dt * 5);

          if (e.stateTimer <= 0) {
            this.chooseNextAmbientRoutine(e, i, spatialHash);
          }
        } else {
          e.crouchAmount += (0 - e.crouchAmount) * Math.min(1, dt * 5);
          if (e.aiState === 'ambient_social' && e.socialPartnerId >= 0) {
            const partner = this.enemies[e.socialPartnerId];
            if (!partner || !partner.alive || partner.alerted) {
              e.aiState = 'ambient_pause';
              e.socialPartnerId = -1;
              e.stateTimer = 0.6;
            }
          }

          const wx = e.waypointX - e.x;
          const wz = e.waypointZ - e.z;
          const wDist = Math.hypot(wx, wz);

          if (wDist < 0.52 || e.stateTimer <= 0) {
            if (e.aiState === 'ambient_inspect' && wDist < 0.85) {
              e.aiState = 'ambient_pause';
              e.hasLookTarget = true;
              e.inspectCrouch = true;
              e.stateTimer = 2.2 + Math.random() * 1.8;
            } else if (e.aiState === 'ambient_social' && wDist < 1.2 && e.socialPartnerId >= 0) {
              const partner = this.enemies[e.socialPartnerId];
              e.aiState = 'ambient_pause';
              e.hasLookTarget = true;
              e.inspectCrouch = false;
              e.inspectTargetX = partner ? partner.x : e.x;
              e.inspectTargetZ = partner ? partner.z : e.z;
              e.stateTimer = 2.3 + Math.random() * 1.6;
              if (partner && partner.alive && !partner.alerted && partner.aiState === 'ambient_pause') {
                partner.hasLookTarget = true;
                partner.inspectTargetX = e.x;
                partner.inspectTargetZ = e.z;
                partner.stateTimer = Math.max(partner.stateTimer, 2.0);
              }
            } else {
              e.aiState = 'ambient_pause';
              e.hasLookTarget = false;
              e.inspectCrouch = false;
              e.ambientYawTarget = e.yaw + (Math.random() - 0.5) * 1.2;
              e.stateTimer = 1.4 + Math.random() * 1.8;
            }
          } else {
            // ~30% slower ambient patrol speed
            const spd = e.aiState === 'ambient_inspect' ? 0.90 : 0.96;
            let mx = (wx / wDist) * spd;
            let mz = (wz / wDist) * spd;

            // Gentle separation from nearby allies
            for (let j = 0; j < this.enemies.length; j++) {
              if (j === i) continue;
              const o = this.enemies[j];
              if (!o.alive) continue;
              const sdx = e.x - o.x;
              const sdz = e.z - o.z;
              const sdSq = sdx * sdx + sdz * sdz;
              if (sdSq > 0.001 && sdSq < 1.3 * 1.3) {
                const sd = Math.sqrt(sdSq);
                mx += (sdx / sd) * (1.3 - sd) * 1.5;
                mz += (sdz / sd) * (1.3 - sd) * 1.5;
              }
            }

            moveSpeed = Math.hypot(mx, mz);
            if (moveSpeed > 0.05) {
              const moveYaw = Math.atan2(mx, mz);
              e.yaw = wrapAngle(e.yaw + wrapAngle(moveYaw - e.yaw) * Math.min(1, dt * 5.2));
              spatialHash.resolveCircleMove(e.x, e.z, e.x + mx * dt, e.z + mz * dt, 0.44, moveOut);
              e.x = moveOut.x;
              e.z = moveOut.z;
              e.walkPhase += dt * moveSpeed * 2.5;
            }
          }
        }
      } else if (e.staggerTimer <= 0.05) {
        // ALERTED COMBAT AI
        e.suppression = Math.max(0, e.suppression - dt * 0.24 * effCourage);
        e.morale = Math.min(1.0, e.morale + dt * 0.07 * effCourage);
        e.repositionTimer -= dt;
        e.fireCooldown = Math.max(0, e.fireCooldown - dt);
        e.avoidTimer = Math.max(0, e.avoidTimer - dt);

        // Compute clear LOS within ~33% shortened effective shooting range (forces enemies to advance to mid-range)
        spatialHash.collectAdjacentLowCoverIds(e.x, e.z, 1.55, this.enemyOwnLowIds);
        const clearHighBlock =
          distP <= effShootRange + 1.0
            ? spatialHash.raycast2D(e.x, e.z, dirPX, dirPZ, distP - 0.3, -1, true)
            : ({ dist: distP } as RaycastHit);
        const hasHighLos = clearHighBlock === null;

        let hasClearLos = false;
        if (hasHighLos && distP <= effShootRange) {
          if (!playerCrouching) {
            hasClearLos = true;
          } else {
            const lowBlock = spatialHash.raycast2D(
              e.x,
              e.z,
              dirPX,
              dirPZ,
              distP - 0.3,
              -1,
              false,
              this.enemyOwnLowIds
            );
            hasClearLos = lowBlock === null;
          }
        }

        if (hasClearLos) {
          e.lastKnownPlayerX = playerX;
          e.lastKnownPlayerZ = playerZ;
          e.lostLosTimer = 0;
        } else {
          e.lostLosTimer += dt;
          // Wave units advancing from streets always know general player area so they push into the plaza
          if (distP > effShootRange) {
            e.lastKnownPlayerX = playerX;
            e.lastKnownPlayerZ = playerZ;
          }
        }

        // Throttled Tactical Decision / Cover Query (~0.28..0.48s)
        if (e.aiThinkTimer <= 0) {
          e.aiThinkTimer = 0.28 + Math.random() * 0.2;

          const lowMorale = e.morale < 0.38 / Math.min(1.3, effCourage);
          const highSuppression = e.suppression > 0.72 * Math.min(1.3, effCourage);

          if (e.aiState === 'seek_cover') {
            if (e.coverColliderId < 0) {
              const found = this.findCoverSpot(e, e.lastKnownPlayerX, e.lastKnownPlayerZ, 'hold', spatialHash);
              if (!found) {
                e.aiState = e.onScreen && hasClearLos ? 'cover_peek' : 'advance_cover';
                e.aimTelegraphTimer = 0.55;
                e.stateTimer = 2.0;
              }
            }
          } else if (e.aiState === 'cover_duck') {
            if (e.stateTimer <= 0) {
              if (lowMorale || (highSuppression && e.hp < e.maxHp * 0.8)) {
                if (this.findCoverSpot(e, playerX, playerZ, 'fallback', spatialHash)) {
                  e.aiState = 'fallback';
                  e.stateTimer = 3.8;
                } else {
                  e.stateTimer = 0.7;
                }
              } else if (e.repositionTimer <= 0 && e.morale > 0.48 && e.suppression < 0.46) {
                e.flankSign = Math.random() < 0.3 ? -e.flankSign : e.flankSign;
                if (this.findCoverSpot(e, playerX, playerZ, 'flank', spatialHash)) {
                  e.aiState = 'flank';
                  e.repositionTimer = 3.6 + Math.random() * 2.8;
                  e.stateTimer = 4.2;
                } else if (e.onScreen && hasClearLos) {
                  e.aiState = 'cover_peek';
                  e.stateTimer = 2.2;
                  e.aimTelegraphTimer = 0.55;
                  e.hasAimLock = false;
                  e.isOpeningShot = true;
                }
              } else if (e.onScreen && hasClearLos) {
                e.aiState = 'cover_peek';
                e.stateTimer = 2.4;
                e.aimTelegraphTimer = 0.55;
                e.hasAimLock = false;
                e.isOpeningShot = true;
              } else if (distP > effShootRange * 0.75 || !hasClearLos) {
                const mode = Math.random() < 0.45 ? 'flank' : 'advance';
                if (this.findCoverSpot(e, e.lastKnownPlayerX, e.lastKnownPlayerZ, mode, spatialHash)) {
                  e.aiState = mode === 'flank' ? 'flank' : 'advance_cover';
                  e.stateTimer = 4.0;
                } else {
                  e.aiState = 'advance_cover';
                  e.coverColliderId = -1;
                  e.stateTimer = 1.4;
                }
              } else {
                e.stateTimer = 0.5;
              }
            }
          } else if (e.aiState === 'cover_peek') {
            if (lowMorale || highSuppression) {
              if (e.coverColliderId >= 0) {
                e.aiState = 'cover_duck';
                e.stateTimer = 0.9 + (e.suppression * 1.5) / effCourage;
                e.hasAimLock = false;
              } else if (this.findCoverSpot(e, playerX, playerZ, 'fallback', spatialHash)) {
                e.aiState = 'fallback';
                e.stateTimer = 3.5;
                e.hasAimLock = false;
              }
            } else if ((!e.onScreen || !hasClearLos) && e.lostLosTimer > 0.9) {
              if (e.repositionTimer <= 0 && this.findCoverSpot(e, e.lastKnownPlayerX, e.lastKnownPlayerZ, 'flank', spatialHash)) {
                e.aiState = 'flank';
                e.repositionTimer = 3.5 + Math.random() * 2.5;
                e.stateTimer = 4.0;
              } else if (this.findCoverSpot(e, e.lastKnownPlayerX, e.lastKnownPlayerZ, 'advance', spatialHash)) {
                e.aiState = 'advance_cover';
                e.stateTimer = 3.8;
              } else {
                e.aiState = 'advance_cover';
                e.coverColliderId = -1;
                e.stateTimer = 2.4;
              }
              e.hasAimLock = false;
            }
          }
        }

        // State Execution & Movement (~30% global slowdown across all archetypes)
        let mx = 0;
        let mz = 0;
        const baseSpd =
          e.archetype === 'heavy' ? 1.58 : e.archetype === 'rusher' ? 2.65 : 2.05;

        if (
          e.aiState === 'seek_cover' ||
          e.aiState === 'flank' ||
          e.aiState === 'fallback' ||
          e.aiState === 'advance_cover'
        ) {
          e.aimRaiseAmount += (0.25 - e.aimRaiseAmount) * Math.min(1, dt * 6);
          e.crouchAmount += (0 - e.crouchAmount) * Math.min(1, dt * 7);

          const targetX = e.coverColliderId >= 0 ? e.waypointX : e.lastKnownPlayerX;
          const targetZ = e.coverColliderId >= 0 ? e.waypointZ : e.lastKnownPlayerZ;
          const tx = targetX - e.x;
          const tz = targetZ - e.z;
          const tDist = Math.hypot(tx, tz);

          if (e.coverColliderId >= 0 && (tDist < 0.62 || e.stateTimer <= 0)) {
            if (e.aiState === 'fallback') {
              e.aiState = 'cover_duck';
              e.stateTimer = 1.2 + (e.suppression * 1.4) / effCourage;
            } else if (e.onScreen && hasClearLos && e.morale > 0.55 && e.suppression < 0.38) {
              e.aiState = 'cover_peek';
              e.stateTimer = 2.3;
              e.aimTelegraphTimer = 0.55;
              e.hasAimLock = false;
              e.isOpeningShot = true;
            } else {
              e.aiState = 'cover_duck';
              e.stateTimer = 0.65 + Math.random() * 0.6 + (e.suppression * 1.2) / effCourage;
            }
          } else if (e.coverColliderId < 0) {
            // Open ground fallback movement (flank/weave instead of straight-line advance)
            const spd = baseSpd * (e.aiState === 'fallback' ? 1.05 : 0.92);
            if (!hasClearLos || distP > 15) {
              const fwdBias = 0.72;
              const latBias = e.flankSign * 0.68;
              mx = (dirPX * fwdBias - dirPZ * latBias) * spd;
              mz = (dirPZ * fwdBias + dirPX * latBias) * spd;
            } else if (distP < 8) {
              mx = (-dirPX * 0.7 - dirPZ * e.flankSign * 0.5) * spd;
              mz = (-dirPZ * 0.7 + dirPX * e.flankSign * 0.5) * spd;
            } else {
              mx = -dirPZ * e.flankSign * spd * 0.75;
              mz = dirPX * e.flankSign * spd * 0.75;
            }

            if (e.onScreen && hasClearLos && e.stateTimer <= 0.4) {
              e.aiState = 'cover_peek';
              e.stateTimer = 2.0;
              e.aimTelegraphTimer = 0.55;
              e.hasAimLock = false;
              e.isOpeningShot = true;
            }
          } else if (tDist > 0.05) {
            const spd = baseSpd * (e.aiState === 'flank' || e.aiState === 'fallback' ? 1.08 : 1.0);
            const dx = tx / tDist;
            const dz = tz / tDist;
            if (e.avoidTimer > 0) {
              mx = (dx * 0.45 - dz * e.avoidSign * 0.88) * spd;
              mz = (dz * 0.45 + dx * e.avoidSign * 0.88) * spd;
            } else {
              mx = dx * spd;
              mz = dz * spd;
            }
          }

          // Face movement direction unless close and aiming toward player
          const faceYaw =
            hasClearLos && distP < 16
              ? Math.atan2(dirPX, dirPZ)
              : Math.hypot(mx, mz) > 0.1
                ? Math.atan2(mx, mz)
                : Math.atan2(dirPX, dirPZ);
          e.yaw = wrapAngle(e.yaw + wrapAngle(faceYaw - e.yaw) * Math.min(1, dt * 6.8));
        } else if (e.aiState === 'cover_duck') {
          const tx = e.coverSpotX - e.x;
          const tz = e.coverSpotZ - e.z;
          const tDist = Math.hypot(tx, tz);
          if (tDist > 0.32) {
            mx = (tx / tDist) * baseSpd * 0.85;
            mz = (tz / tDist) * baseSpd * 0.85;
          }
          const desiredYaw = Math.atan2(dirPX, dirPZ);
          e.yaw = wrapAngle(e.yaw + wrapAngle(desiredYaw - e.yaw) * Math.min(1, dt * 6.5));
          e.crouchAmount += ((e.coverIsHigh ? 0.55 : 1.0) - e.crouchAmount) * Math.min(1, dt * 8.5);
          e.aimRaiseAmount += (0.15 - e.aimRaiseAmount) * Math.min(1, dt * 7);
        } else if (e.aiState === 'cover_peek') {
          // Stand/step to peek position
          const targetX = e.coverColliderId >= 0 ? e.peekSpotX : e.x;
          const targetZ = e.coverColliderId >= 0 ? e.peekSpotZ : e.z;
          const tx = targetX - e.x;
          const tz = targetZ - e.z;
          const tDist = Math.hypot(tx, tz);
          if (e.coverColliderId >= 0 && tDist > 0.25) {
            mx = (tx / tDist) * baseSpd * 0.85;
            mz = (tz / tDist) * baseSpd * 0.85;
          } else if (e.coverColliderId < 0 && e.aimTelegraphTimer <= 0) {
            // Subtle weave when caught without cover
            mx = -dirPZ * e.flankSign * baseSpd * 0.42;
            mz = dirPX * e.flankSign * baseSpd * 0.42;
          }

          const desiredYaw = Math.atan2(dirPX, dirPZ);
          e.yaw = wrapAngle(e.yaw + wrapAngle(desiredYaw - e.yaw) * Math.min(1, dt * 7.8));
          e.crouchAmount += (0.12 - e.crouchAmount) * Math.min(1, dt * 10);

          // Strict On-Screen + Clear LOS + 0.55s Aim Telegraph Gate
          if (e.onScreen && hasClearLos) {
            e.aimRaiseAmount += (1.0 - e.aimRaiseAmount) * Math.min(1, dt * 9);
            if (e.aimTelegraphTimer > 0) {
              e.aimTelegraphTimer = Math.max(0, e.aimTelegraphTimer - dt);
              if (e.aimTelegraphTimer <= 0) {
                e.hasAimLock = true;
              }
            }
          } else {
            e.aimRaiseAmount += (0.35 - e.aimRaiseAmount) * Math.min(1, dt * 6);
            if (e.lostLosTimer > 0.35) {
              e.hasAimLock = false;
              e.aimTelegraphTimer = Math.max(e.aimTelegraphTimer, 0.55);
            }
          }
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
          const prevX = e.x;
          const prevZ = e.z;
          spatialHash.resolveCircleMove(e.x, e.z, e.x + mx * dt, e.z + mz * dt, 0.44, moveOut);
          e.x = moveOut.x;
          e.z = moveOut.z;
          e.walkPhase += dt * moveSpeed * 2.7;

          const moved = Math.hypot(e.x - prevX, e.z - prevZ);
          if (moved < moveSpeed * dt * 0.25) {
            e.stuckAccum += dt;
            if (e.stuckAccum > 0.24) {
              e.avoidTimer = 0.7;
              e.avoidSign = -e.avoidSign;
              e.stuckAccum = 0;
            }
          } else {
            e.stuckAccum = Math.max(0, e.stuckAccum - dt * 2);
          }
        }

        // Fire ONLY during cover_peek when onScreen, clear LOS, telegraph finished, and cooldown ready
        if (
          e.aiState === 'cover_peek' &&
          e.onScreen &&
          hasClearLos &&
          e.hasAimLock &&
          e.aimTelegraphTimer <= 0 &&
          e.fireCooldown <= 0
        ) {
          this.fireEnemyShot(
            e,
            playerX,
            playerZ,
            playerCrouching,
            dirPX,
            dirPZ,
            moveSpeed,
            spatialHash,
            fx,
            settings,
            onPlayerHit
          );
        }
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

    // Low-ready weapon pose when relaxed/ducked, smoothly raising to aimed during 0.55s telegraph
    const lowReadyTilt = (1 - e.aimRaiseAmount) * 0.38;
    e.rightArmGroup.rotation.x = lowReadyTilt - e.shoulderKick * 0.55;
    e.rightArmGroup.rotation.y = e.shoulderKick * 0.35;
    e.leftArmGroup.rotation.x = lowReadyTilt * 0.55 - e.flinchHunch * 0.35;

    const showFlash = e.muzzleFlashTimer > 0 && e.alive;
    e.muzzleFlashMesh.visible = showFlash;
    if (showFlash) {
      const s = 0.7 + Math.random() * 0.5;
      const zScale = e.weapon === 'rifle' ? s / 1.2 : s / 0.65;
      e.muzzleFlashMesh.scale.set(s, s, zScale * 1.3);
      e.muzzleFlashMesh.rotation.z = Math.random() * Math.PI;
    }
  }

  collectCanopyFadeTargets(
    playerX: number,
    playerZ: number,
    out: EnemyCanopyTarget[]
  ): void {
    let count = 0;
    const maxDistSq = 32 * 32;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      if (!e.alerted && e.muzzleFlashTimer <= 0) continue;
      const dx = e.x - playerX;
      const dz = e.z - playerZ;
      if (dx * dx + dz * dz > maxDistSq) continue;
      if (count < out.length) {
        out[count].x = e.x;
        out[count].z = e.z;
      } else {
        out.push({ x: e.x, z: e.z });
      }
      count++;
    }
    out.length = count;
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
