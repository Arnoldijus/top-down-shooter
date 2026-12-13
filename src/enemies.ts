import * as THREE from 'three';
import { FxPoolManager } from './particles';
import { RaycastHit, SpatialHash } from './spatialHash';
import type { BuiltWorld } from './worldBuilder';
import {
  ColliderBox,
  EnemyAIState,
  EnemyArchetype,
  EnemyCanopyTarget,
  EnemySpawn,
  GameSettings,
  WeaponId
} from './types';

export type CalloutCategory = 'spot' | 'suppressed' | 'flank' | 'reload' | 'ally_down';

export interface ActiveCallout {
  active: boolean;
  enemyId: number;
  text: string;
  age: number;
  duration: number;
  anchorX: number;
  anchorY: number;
  anchorZ: number;
}

export type SquadRole = 'suppressor' | 'flanker' | 'support';

const CALLOUT_PHRASES: Record<CalloutCategory, readonly string[]> = {
  spot: [
    'Jis čia!',
    'Kontaktas!',
    'Matau jį!',
    'Ten jis!',
    'Priešas priekyje!',
    'Radau!',
    'Štai jis!',
    'Judėjimas!',
    'Ten, judėjimas!',
    'Matau taikinį!',
    'Taikinys priekyje!',
    'Ugnį!',
    'Jis čia pat!',
    'Atidaryk ugnį!',
    'Žiūrėk, ten!',
    'Priešas!',
    'Yra!',
    'Pagaunam jį!',
    'Ten kažkas!',
    'Jis juda!',
    'Matau!',
    'Šaudyk!',
    'Čia jis!',
    'Taikinys!'
  ],
  suppressed: [
    'Pridenk!',
    'Prispaudė!',
    'Galvas žemyn!',
    'Ugnis!',
    'Negaliu išlįst!',
    'Spausk jį!',
    'Duok ugnies!',
    'Laikyk jį!',
    'Kulkos!',
    'Slėpkis!',
    'Pridenkit mane!',
    'Per karšta!',
    'Žemyn!',
    'Traukiuosi!',
    'Neleidžia išlįst!',
    'Užspaudė!',
    'Pridengiam!',
    'Saugokis!',
    'Į priedangą!',
    'Užimk jį!',
    'Lesa mane!',
    'Kliudo!',
    'Atsargiai!',
    'Gulk!'
  ],
  flank: [
    'Einu iš šono!',
    'Apeinu!',
    'Kertu iš dešinės!',
    'Kertu iš kairės!',
    'Užeinu iš nugaros!',
    'Flankuoju!',
    'Suku ratą!',
    'Judu į šoną!',
    'Keičiu poziciją!',
    'Bėgu aplink!',
    'Spausiu iš šono!',
    'Užkirsiu kelią!',
    'Apeinu jį!',
    'Paimsiu iš šono!',
    'Judu pirmyn!',
    'Sukuosi!',
    'Laikyk, apeinu!',
    'Einu aplink!',
    'Imu iš kito galo!',
    'Kylu į šoną!',
    'Prieinu arčiau!',
    'Užspausim jį!',
    'Nukreipk, apeinu!',
    'Judu!'
  ],
  reload: [
    'Persitaisau!',
    'Tuščia!',
    'Keičiu dėtuvę!',
    'Baigės šoviniai!',
    'Sausas!',
    'Pridenk, tuščia!',
    'Dėtuvė!',
    'Sekundę, taisaus!',
    'Šoviniai!',
    'Keičiu!',
    'Taisausi!',
    'Iššaudžiau!',
    'Nėra šovinių!',
    'Pridenk, taisaus!',
    'Tuščias!',
    'Nauja dėtuvė!',
    'Palauk, keičiu!',
    'Užsitaisau!',
    'Dar sekundę!',
    'Dėtuvė tuščia!',
    'Pridenkit, keičiu!',
    'Ištuštinau!',
    'Šovinių nėra!',
    'Užtaisinėju!',
    'Keičiu apkabą!'
  ],
  ally_down: [
    'Krito!',
    'Vienas minus!',
    'Praradom!',
    'Jis negyvas!',
    'Nuėmė jį!',
    'Mūsiškis krito!',
    'Po velnių, krito!',
    'Pašovė jį!',
    'Nebėra jo!',
    'Viskas, krito!',
    'Nušovė!',
    'Minus vienas!',
    'Praradom narį!',
    'Užmušė!',
    'Jis viskas!',
    'Krito mūsiškis!',
    'Blemba, nuėmė!',
    'Netekom!',
    'Paguldė jį!',
    'Jis nebekils!',
    'Žuvo!',
    'Nukirto jį!',
    'Atsargiai, krito!',
    'Velnias, minus!'
  ]
};

const MAX_CALLOUT_SLOTS = 4;
const CALLOUT_DURATION = 1.5;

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

  // Cover, Flanking & Squad coordination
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
  squadRole: SquadRole;
  offScreenTimer: number;
  sprinting: boolean;
  planted: boolean;
  hasOpenBoundPoint: boolean;

  // Morale & Suppression timer (seconds)
  baseCourage: number;
  morale: number;
  suppression: number;

  // Magazine & Reload state
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
  reloadTimer: number;
  reloadDuration: number;

  // On-screen visibility & subtle body-language telegraph (0.35-0.5s)
  onScreen: boolean;
  aimTelegraphTimer: number;
  aimTelegraphDuration: number;
  hasAimLock: boolean;
  aimRaiseAmount: number;
  telegraphLean: number;
  aimGlintActive: boolean;
  aimGlintPhase: number;
  isOpeningShot: boolean;
  lostLosTimer: number;

  // Callout pacing
  hasSpottedPlayer: boolean;
  calloutCooldown: number;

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
  aimGlintMesh: THREE.Mesh;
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
  readonly callouts: ActiveCallout[] = [];
  shotsFiredOffScreen = 0;

  private readonly sharedGeos: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];

  private readonly legGeo: THREE.BoxGeometry;
  private readonly torsoGeo: THREE.BoxGeometry;
  private readonly headGeo: THREE.BoxGeometry;
  private readonly armGeo: THREE.BoxGeometry;
  private readonly gunGeo: THREE.BoxGeometry;
  private readonly flashGeo: THREE.OctahedronGeometry;
  private readonly glintGeo: THREE.OctahedronGeometry;
  private readonly chestPlateGeo: THREE.BoxGeometry;
  private readonly shoulderPlateGeo: THREE.BoxGeometry;
  private readonly helmetGeo: THREE.BoxGeometry;
  private readonly iceCrustGeo: THREE.DodecahedronGeometry;
  private readonly shadowGeo: THREE.CircleGeometry;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly iceMat: THREE.MeshLambertMaterial;
  private readonly flashMat: THREE.MeshBasicMaterial;
  private readonly glintMat: THREE.MeshBasicMaterial;

  // Reusable zero-allocation scratch containers
  private readonly frostColor = new THREE.Color(0x9be3f7);
  private readonly queryScratch: ColliderBox[] = [];
  private readonly squadScratch: EnemyUnit[] = [];
  private readonly enemyOwnLowIds = new Set<number>();
  private readonly tmpMuzzlePos = new THREE.Vector3();
  private readonly tmpEjectPos = new THREE.Vector3();
  private readonly tmpEjectDir = new THREE.Vector3();
  private readonly tmpBarrelFwd = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();

  private squadCoordTimer = 0;
  private squadCalloutCooldown = 0;
  private readonly recentPhraseIdx: Record<CalloutCategory, number[]> = {
    spot: [],
    suppressed: [],
    flank: [],
    reload: [],
    ally_down: []
  };

  constructor(spawns: EnemySpawn[]) {
    for (let i = 0; i < MAX_CALLOUT_SLOTS; i++) {
      this.callouts.push({
        active: false,
        enemyId: -1,
        text: '',
        age: 0,
        duration: CALLOUT_DURATION,
        anchorX: 0,
        anchorY: 0,
        anchorZ: 0
      });
    }

    this.legGeo = this.trackGeo(new THREE.BoxGeometry(0.22, 0.72, 0.24));
    this.torsoGeo = this.trackGeo(new THREE.BoxGeometry(0.56, 0.68, 0.34));
    this.headGeo = this.trackGeo(new THREE.BoxGeometry(0.32, 0.32, 0.32));
    this.armGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 0.56, 0.18));
    this.gunGeo = this.trackGeo(new THREE.BoxGeometry(0.1, 0.14, 0.58));
    this.flashGeo = this.trackGeo(new THREE.OctahedronGeometry(0.14, 0));
    this.glintGeo = this.trackGeo(new THREE.OctahedronGeometry(0.058, 0));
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
    this.glintMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xdfd3ad,
        transparent: true,
        opacity: 0.72,
        depthWrite: false
      })
    );

    for (let i = 0; i < spawns.length; i++) {
      this.enemies.push(this.createEnemy(i, spawns[i]));
    }
  }

  clearCallouts(): void {
    for (let i = 0; i < this.callouts.length; i++) {
      this.callouts[i].active = false;
      this.callouts[i].enemyId = -1;
      this.callouts[i].age = 0;
    }
    this.squadCalloutCooldown = 0;
  }

  private getTelegraphDuration(archetype: EnemyArchetype, squadRole: SquadRole = 'support'): number {
    if (archetype === 'rusher') return 0.16 + Math.random() * 0.06;
    if (archetype === 'heavy') return 0.22 + Math.random() * 0.06;
    if (squadRole === 'flanker') return 0.17 + Math.random() * 0.05;
    return 0.34 + Math.random() * 0.06;
  }

  private getMoveSpeeds(e: EnemyUnit): { sprint: number; tactical: number } {
    if (e.archetype === 'rusher') return { sprint: 4.8, tactical: 3.8 };
    if (e.archetype === 'heavy') return { sprint: 3.0, tactical: 2.8 };
    if (e.squadRole === 'flanker' || e.weapon === 'pistol') {
      return { sprint: 4.4, tactical: 3.6 };
    }
    return { sprint: 3.6, tactical: 3.4 };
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
      unit.sprinting = true;
      unit.lastKnownPlayerX = targetPlayerX;
      unit.lastKnownPlayerZ = targetPlayerZ;
      unit.aiThinkTimer = 0.02 + (id % 3) * 0.04;
      unit.stateTimer = 1.6 + (id % 3) * 0.3;
      unit.aimTelegraphTimer = unit.aimTelegraphDuration;
      unit.hasAimLock = false;
      unit.isOpeningShot = true;
      unit.fireCooldown = 0.15 + (id % 3) * 0.06;
      unit.lostLosTimer = 0.5;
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

    const aimGlintMesh = new THREE.Mesh(this.glintGeo, this.glintMat);
    aimGlintMesh.position.set(0, 0, 0.04);
    aimGlintMesh.visible = false;
    muzzleAnchor.add(aimGlintMesh);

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
    const maxAmmo = sp.weapon === 'rifle' ? 10 : 6;
    const aimTelegraphDuration = this.getTelegraphDuration(sp.archetype);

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
      repositionTimer: 2.5 + Math.random() * 2.0,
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
      squadRole: 'support',
      offScreenTimer: 0,
      sprinting: false,
      planted: false,
      hasOpenBoundPoint: false,
      baseCourage,
      morale: 1.0,
      suppression: 0.0,
      ammo: maxAmmo,
      maxAmmo,
      reloading: false,
      reloadTimer: 0,
      reloadDuration: 1.5,
      onScreen: false,
      aimTelegraphTimer: 0,
      aimTelegraphDuration,
      hasAimLock: false,
      aimRaiseAmount: 0,
      telegraphLean: 0,
      aimGlintActive: false,
      aimGlintPhase: 0,
      isOpeningShot: true,
      lostLosTimer: 0,
      hasSpottedPlayer: false,
      calloutCooldown: 0.25 + (id % 4) * 0.2,
      fireCooldown: 0.15 + (id % 3) * 0.08,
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
      aimGlintMesh,
      iceOverlay,
      shadowMesh,
      armor,
      bodyMats,
      baseColors
    };
  }

  private tryTriggerCallout(
    e: EnemyUnit,
    category: CalloutCategory,
    requireOnScreen = true
  ): void {
    if (!e.alive || e.freezeTimer > 0) return;
    if (e.calloutCooldown > 0) return;
    if (requireOnScreen && !e.onScreen) return;
    const maxSquadGate = category === 'ally_down' ? 0.45 : 0;
    if (this.squadCalloutCooldown > maxSquadGate) return;

    const triggerChance =
      category === 'spot'
        ? 0.34
        : category === 'suppressed'
          ? 0.28
          : category === 'flank'
            ? 0.36
            : category === 'reload'
              ? 0.38
              : 0.42;

    if (Math.random() > triggerChance) {
      e.calloutCooldown = 0.85;
      return;
    }

    // Reuse slot already held by this unit or take a free slot (max 4 active)
    let slotIdx = -1;
    for (let i = 0; i < this.callouts.length; i++) {
      const s = this.callouts[i];
      if (s.active && s.enemyId === e.id) {
        slotIdx = i;
        break;
      }
      if (!s.active && slotIdx < 0) {
        slotIdx = i;
      }
    }
    if (slotIdx < 0) return;

    const list = CALLOUT_PHRASES[category];
    const recent = this.recentPhraseIdx[category];
    let picked = Math.floor(Math.random() * list.length);
    for (let attempt = 0; attempt < 6; attempt++) {
      if (!recent.includes(picked)) break;
      picked = Math.floor(Math.random() * list.length);
    }
    recent.push(picked);
    if (recent.length > 6) recent.shift();

    const slot = this.callouts[slotIdx];
    slot.active = true;
    slot.enemyId = e.id;
    slot.text = list[picked];
    slot.age = 0;
    slot.duration = CALLOUT_DURATION;
    slot.anchorX = e.x;
    slot.anchorY = 2.02 - e.crouchAmount * 0.34;
    slot.anchorZ = e.z;

    e.calloutCooldown = 3.8 + Math.random() * 2.4;
    this.squadCalloutCooldown = 1.15 + Math.random() * 0.75;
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
        e.aimGlintActive = false;
        e.aimGlintMesh.visible = false;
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
    e.sprinting = true;
    e.planted = false;
    e.aiThinkTimer = 0.02 + (e.id % 4) * 0.03;
    e.stateTimer = 2.6;
    e.aimTelegraphDuration = this.getTelegraphDuration(e.archetype, e.squadRole);
    e.aimTelegraphTimer = e.aimTelegraphDuration;
    e.hasAimLock = false;
    e.isOpeningShot = true;
    e.fireCooldown = Math.min(e.fireCooldown, 0.25);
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
    const nearRadiusSq = 2.5 * 2.5;
    const courageSetting = Math.max(0.25, settings.enemyCourage);

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive || e.id === excludeEnemyId) continue;
      const fx = e.x - ox;
      const fz = e.z - oz;
      const proj = fx * dirX + fz * dirZ;
      if (proj < 0.25 || proj > maxDist + 2.5) continue;
      const clampedProj = Math.max(0, Math.min(maxDist, proj));
      const nearX = fx - dirX * clampedProj;
      const nearZ = fz - dirZ * clampedProj;
      if (nearX * nearX + nearZ * nearZ > nearRadiusSq) continue;

      if (!e.alerted) {
        this.alertEnemy(e, ox, oz);
      }
      const wasSuppressed = e.suppression > 0.25;
      const effCourage = e.baseCourage * courageSetting;
      const spike = 1.1 + Math.random() * 0.4;
      e.suppression = Math.min(1.6, Math.max(e.suppression, spike));
      e.morale = Math.max(0.05, e.morale - 0.09 / effCourage);
      e.hasAimLock = false;
      e.aimGlintActive = false;
      e.burstLeft = 0;
      e.aimTelegraphDuration = this.getTelegraphDuration(e.archetype, e.squadRole);
      e.aimTelegraphTimer = e.aimTelegraphDuration;

      if (e.coverColliderId >= 0 && Math.hypot(e.coverSpotX - e.x, e.coverSpotZ - e.z) < 3.6) {
        e.aiState = 'cover_duck';
        e.stateTimer = Math.max(e.stateTimer, e.suppression);
      } else if (e.coverColliderId < 0 || e.aiState === 'cover_peek' || e.aiState === 'flank') {
        e.aiState = 'seek_cover';
        e.hasOpenBoundPoint = false;
        e.aiThinkTimer = 0;
      }

      if (!wasSuppressed) {
        this.tryTriggerCallout(e, 'suppressed');
      }
    }
  }

  private onAllyCollapsed(ax: number, az: number, settings: GameSettings): void {
    const shockRadiusSq = 15.0 * 15.0;
    const courageSetting = Math.max(0.25, settings.enemyCourage);
    let bestWitness: EnemyUnit | null = null;
    let bestDistSq = shockRadiusSq;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      const dx = e.x - ax;
      const dz = e.z - az;
      const dSq = dx * dx + dz * dz;
      if (dSq <= shockRadiusSq) {
        if (!e.alerted) {
          this.alertEnemy(e, ax, az);
        }
        const effCourage = e.baseCourage * courageSetting;
        e.morale = Math.max(0.05, e.morale - 0.24 / effCourage);
        e.suppression = Math.min(1.6, e.suppression + 0.3 / Math.max(0.5, effCourage));
        e.aiThinkTimer = Math.min(e.aiThinkTimer, 0.08);
        if (e.onScreen && dSq < bestDistSq) {
          bestDistSq = dSq;
          bestWitness = e;
        }
      }
    }

    if (bestWitness) {
      this.tryTriggerCallout(bestWitness, 'ally_down');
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

    // Morale & Suppression timer spike (1.1 - 1.6s)
    const wasSuppressed = e.suppression > 0.25;
    const hitSpike = plateBroke
      ? 1.35 + Math.random() * 0.25
      : plateHit
        ? 1.12 + Math.random() * 0.3
        : 1.22 + Math.random() * 0.32;
    e.suppression = Math.min(1.6, Math.max(e.suppression, hitSpike));
    e.morale = Math.max(0.05, e.morale - (plateHit ? 0.14 : 0.24) / effCourage);
    if (plateBroke) {
      e.morale = Math.max(0.05, e.morale - 0.16 / effCourage);
    }

    if (isFrozen) {
      fx.spawnShardBurst(hitX, hitY, hitZ, dirX, dirZ, 9, 0xa8ecff, 1.05);
    }
    if (plateHit) {
      fx.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, 7, 0xffd17a, 1.1);
      fx.spawnShardBurst(hitX, hitY, hitZ, dirX, dirZ, 4, 0x6f787d, 0.8);
    } else {
      fx.spawnBloodSplatter(hitX, hitY, hitZ, dirX, dirZ, e.hp <= 0 ? 1.45 : 1.0);
    }

    if (e.hp <= 0) {
      e.alive = false;
      e.collapsing = true;
      e.collapseProgress = 0;
      e.fallYaw = Math.atan2(dirX, dirZ);
      e.iceOverlay.visible = false;
      e.muzzleFlashTimer = 0;
      e.muzzleFlashMesh.visible = false;
      e.aimGlintActive = false;
      e.aimGlintMesh.visible = false;
      e.reloading = false;
      e.sprinting = false;
      e.planted = false;
      e.vx = 0;
      e.vz = 0;
      e.telegraphLean = 0;
      e.headMesh.rotation.x = 0;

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

      e.staggerTimer = Math.max(e.staggerTimer, 0.24);
      e.shoulderKick = 1.0;
      e.flinchTwist = twistSign * 0.48 * Math.min(1.6, flinchScale);
      e.flinchHunch = 0.24 * Math.min(1.5, flinchScale);
      e.fireCooldown = Math.max(e.fireCooldown, 0.3);
    } else {
      const stumbleSpeed = knockback * 5.2 * flinchScale;
      e.stumbleVelX = dirX * stumbleSpeed;
      e.stumbleVelZ = dirZ * stumbleSpeed;
      e.staggerTimer = Math.max(e.staggerTimer, 0.34);
      e.flinchHunch = 0.95 * Math.min(1.5, flinchScale);
      e.flinchTwist = twistSign * 0.82 * Math.min(1.5, flinchScale);
      e.shoulderKick = 0.65;
      e.fireCooldown = Math.max(e.fireCooldown, 0.4);
    }

    // Immediate tactical reaction when suppressed/wounded
    e.hasAimLock = false;
    e.aimGlintActive = false;
    e.burstLeft = 0;
    e.aimTelegraphDuration = this.getTelegraphDuration(e.archetype, e.squadRole);
    e.aimTelegraphTimer = e.aimTelegraphDuration;
    e.aiThinkTimer = Math.min(e.aiThinkTimer, 0.04);
    if (e.coverColliderId >= 0 && Math.hypot(e.coverSpotX - e.x, e.coverSpotZ - e.z) < 3.6) {
      e.aiState = 'cover_duck';
      e.stateTimer = Math.max(e.stateTimer, e.suppression);
    } else {
      e.aiState = 'seek_cover';
      e.hasOpenBoundPoint = false;
      e.aiThinkTimer = 0;
    }

    if (!wasSuppressed) {
      this.tryTriggerCallout(e, 'suppressed');
    }
  }

  applyExplosionDamage(
    cx: number,
    cz: number,
    radius: number,
    ignoreColliderIds: ReadonlySet<number>,
    spatialHash: SpatialHash,
    settings: GameSettings,
    fx: FxPoolManager
  ): void {
    const rSq = radius * radius;
    const flinchScale = Math.min(1.5, settings.hitFlinchForce);
    const effCourageScale = Math.max(0.25, settings.enemyCourage);
    const slidePos = { x: 0, z: 0 };

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      const dx = e.x - cx;
      const dz = e.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq > rSq) continue;

      const dist = Math.sqrt(dSq);
      const nx = dist > 0.001 ? dx / dist : 0;
      const nz = dist > 0.001 ? dz / dist : 1;

      const falloff = Math.max(
        0.3,
        1 - (Math.max(0, dist - 1.5) / Math.max(0.5, radius - 1.5)) * 0.7
      );
      const rayDist = Math.max(0.1, dist - 0.35);
      const isCrouched = e.crouchAmount > 0.45;
      const highBlock = spatialHash.raycast2D(cx, cz, nx, nz, rayDist, -1, true, ignoreColliderIds);
      const anyBlock =
        highBlock ?? spatialHash.raycast2D(cx, cz, nx, nz, rayDist, -1, false, ignoreColliderIds);
      const coverMul = anyBlock && isCrouched ? 0.65 : highBlock ? 0.7 : 1.0;

      let hasIntactArmor = false;
      if (e.armor) {
        const a = e.armor;
        const plateDmg = 55 * falloff * coverMul;
        if (a.chestHp > 0) {
          hasIntactArmor = true;
          a.chestHp -= plateDmg;
          if (a.chestHp <= 0) {
            a.chest.visible = false;
            fx.spawnShardBurst(e.x, 1.05, e.z, nx, nz, 10, 0x758086, 1.15);
          }
        }
        if (a.leftHp > 0) {
          hasIntactArmor = true;
          a.leftHp -= plateDmg;
          if (a.leftHp <= 0) {
            a.leftShoulder.visible = false;
            fx.spawnShardBurst(e.x, 1.25, e.z, nx, nz, 7, 0x758086, 1.05);
          }
        }
        if (a.rightHp > 0) {
          hasIntactArmor = true;
          a.rightHp -= plateDmg;
          if (a.rightHp <= 0) {
            a.rightShoulder.visible = false;
            fx.spawnShardBurst(e.x, 1.25, e.z, nx, nz, 7, 0x758086, 1.05);
          }
        }
        if (a.helmetHp > 0) {
          hasIntactArmor = true;
          a.helmetHp -= plateDmg;
          if (a.helmetHp <= 0) {
            a.helmet.visible = false;
            fx.spawnShardBurst(e.x, 1.55, e.z, nx, nz, 7, 0x758086, 1.0);
          }
        }
      }

      const isFrozen = e.freezeTimer > 0;
      const dmg = (hasIntactArmor ? 0.8 : 1.0) * 115 * falloff * coverMul * (isFrozen ? 1.8 : 1.0);
      e.hp -= dmg;
      this.alertEnemy(e, cx, cz);
      e.hitFlashTimer = 0.14;

      fx.spawnBloodSplatter(e.x, 1.05, e.z, nx, nz, e.hp <= 0 ? 1.6 : 1.1);

      if (e.hp <= 0) {
        e.alive = false;
        e.collapsing = true;
        e.collapseProgress = 0;
        e.fallYaw = Math.atan2(nx, nz);
        e.iceOverlay.visible = false;
        e.muzzleFlashTimer = 0;
        e.muzzleFlashMesh.visible = false;
        e.aimGlintActive = false;
        e.aimGlintMesh.visible = false;
        e.reloading = false;
        e.sprinting = false;
        e.planted = false;
        e.vx = 0;
        e.vz = 0;
        e.telegraphLean = 0;
        e.headMesh.rotation.x = 0;

        if (isFrozen) {
          if (e.armor) {
            e.armor.chest.visible = false;
            e.armor.helmet.visible = false;
            e.armor.leftShoulder.visible = false;
            e.armor.rightShoulder.visible = false;
          }
          fx.spawnShardBurst(e.x, 1.05, e.z, nx, nz, 20, 0xb0f0ff, 1.3);
          fx.spawnSmoke(e.x, 0.9, e.z, nx * 1.4, 0.8, nz * 1.4, 0.8, 0xbfefff, 0.9, 1.2);
        }

        const pushDist = 0.9 * falloff * coverMul;
        spatialHash.resolveCircleMove(
          e.x,
          e.z,
          e.x + nx * pushDist,
          e.z + nz * pushDist,
          0.42,
          slidePos
        );
        e.x = slidePos.x;
        e.z = slidePos.z;
        this.onAllyCollapsed(e.x, e.z, settings);
      } else {
        const effCourage = e.baseCourage * effCourageScale;
        const kbSpeed = 8.5 * falloff * coverMul * flinchScale;
        e.stumbleVelX = nx * kbSpeed;
        e.stumbleVelZ = nz * kbSpeed;
        e.staggerTimer = Math.max(e.staggerTimer, 0.52);
        e.flinchHunch = 1.25 * flinchScale;
        e.flinchTwist = (i % 2 === 0 ? 1 : -1) * 0.75 * flinchScale;
        e.shoulderKick = 0.8;
        e.suppression = 1.6;
        e.morale = Math.max(0.05, e.morale - 0.35 / effCourage);
        e.hasAimLock = false;
        e.aimGlintActive = false;
        e.burstLeft = 0;
        e.fireCooldown = Math.max(e.fireCooldown, 0.55);
        e.aimTelegraphDuration = this.getTelegraphDuration(e.archetype, e.squadRole);
        e.aimTelegraphTimer = e.aimTelegraphDuration;
        e.aiThinkTimer = Math.min(e.aiThinkTimer, 0.04);
        if (e.coverColliderId >= 0 && Math.hypot(e.coverSpotX - e.x, e.coverSpotZ - e.z) < 3.6) {
          e.aiState = 'cover_duck';
          e.stateTimer = Math.max(e.stateTimer, e.suppression);
        } else {
          e.aiState = 'seek_cover';
          e.hasOpenBoundPoint = false;
          e.aiThinkTimer = 0;
        }
      }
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
          if (c.halfW < 0.34 && c.halfD < 0.34) continue;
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
    spatialHash: SpatialHash,
    isWorldOnScreen?: (wx: number, wy: number, wz: number) => boolean
  ): boolean {
    const curDistToThreat = Math.hypot(e.x - threatX, e.z - threatZ);
    const curThreatAngle = Math.atan2(e.z - threatZ, e.x - threatX);

    let queryX = e.x;
    let queryZ = e.z;
    if (mode === 'advance' && curDistToThreat > 15.0) {
      const invD = 1 / Math.max(0.001, curDistToThreat);
      const shift = Math.min(9.5, curDistToThreat - 11.0);
      queryX = e.x + (threatX - e.x) * invD * shift;
      queryZ = e.z + (threatZ - e.z) * invD * shift;
    }
    const nearby = spatialHash.queryRadius(queryX, queryZ, 14.5, this.queryScratch);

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
      if (c.halfW < 0.34 && c.halfD < 0.34) continue;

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

      const distSpotToThreat = Math.hypot(sx - threatX, sz - threatZ);
      const distColliderToThreat = Math.hypot(c.x - threatX, c.z - threatZ);
      if (distSpotToThreat < distColliderToThreat - 0.1) continue;

      // Enforce 7-14m combat pocket & prevent off-screen retreat/wandering
      if (mode === 'hold' && distSpotToThreat > 14.2) continue;
      if (mode === 'flank' && (distSpotToThreat < 6.5 || distSpotToThreat > 13.8)) continue;
      if (mode === 'fallback') {
        if (distSpotToThreat > 13.8) continue;
        if (isWorldOnScreen && !isWorldOnScreen(sx, 1.1, sz)) continue;
      }
      if (mode === 'advance' && distSpotToThreat >= Math.max(curDistToThreat - 2.0, 14.0)) {
        continue;
      }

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
      const spotOnScreen = isWorldOnScreen ? isWorldOnScreen(sx, 1.1, sz) : true;

      let score = Math.random() * 2.2 - travelDist * 0.42;
      if (mode === 'hold') {
        const idealDist = e.archetype === 'rusher' ? 8.8 : e.archetype === 'heavy' ? 11.5 : 10.5;
        score += 10 - Math.abs(distSpotToThreat - idealDist) * 0.85;
        if (distSpotToThreat < 6.5) score -= 8.0;
        if (!peekBlockedByHigh) score += 6.5;
        if (c.id === e.coverColliderId) score += 1.5;
        score += spotOnScreen ? 7.0 : -10.0;
      } else if (mode === 'flank') {
        const spotAng = Math.atan2(sz - threatZ, sx - threatX);
        const angDelta = wrapAngle(spotAng - curThreatAngle);
        const signedFlank = angDelta * e.flankSign;
        score += Math.abs(angDelta) * 12.0 + (signedFlank > 0 ? 5.0 : 0);
        score -= Math.abs(distSpotToThreat - 10.2) * 0.6;
        if (!peekBlockedByHigh) score += 5.0;
        score += spotOnScreen ? 7.0 : -12.0;
      } else if (mode === 'fallback') {
        score += Math.min(8, distSpotToThreat - curDistToThreat) * 1.4;
        if (isHigh) score += 4.5;
        if (distSpotToThreat < 7.5) score -= 5.0;
      } else {
        // advance: bound decisively back into 7-14m pocket
        const spotAng = Math.atan2(sz - threatZ, sx - threatX);
        const angDelta = Math.abs(wrapAngle(spotAng - curThreatAngle));
        score += Math.min(12, curDistToThreat - distSpotToThreat) * 1.45 + angDelta * 3.5;
        if (distSpotToThreat >= 7.0 && distSpotToThreat <= 14.0) score += 12.0;
        if (distSpotToThreat < 6.5) score -= 7.0;
        if (!peekBlockedByHigh) score += 4.0;
        if (spotOnScreen) score += 6.0;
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
    e.hasOpenBoundPoint = false;
    return true;
  }

  private pickOpenBoundPoint(
    e: EnemyUnit,
    playerX: number,
    playerZ: number,
    spatialHash: SpatialHash
  ): boolean {
    const dx = e.x - playerX;
    const dz = e.z - playerZ;
    const baseAng = Math.atan2(dx, dz);
    const targetDist =
      e.archetype === 'rusher' ? 8.8 : e.archetype === 'heavy' ? 11.6 : 10.4;
    const sideAng = e.flankSign * (0.28 + (e.id % 3) * 0.14);
    const candidates = [0, sideAng, -sideAng, sideAng * 1.6, -sideAng * 1.6];
    const dists = [targetDist, targetDist + 1.8, Math.max(7.4, targetDist - 1.5)];

    for (let di = 0; di < dists.length; di++) {
      const r = dists[di];
      for (let ci = 0; ci < candidates.length; ci++) {
        const ang = baseAng + candidates[ci];
        const wx = playerX + Math.sin(ang) * r;
        const wz = playerZ + Math.cos(ang) * r;
        if (!spatialHash.isPointBlocked(wx, wz, 0.52)) {
          e.waypointX = wx;
          e.waypointZ = wz;
          e.hasOpenBoundPoint = true;
          return true;
        }
      }
    }
    e.waypointX = playerX + Math.sin(baseAng) * targetDist;
    e.waypointZ = playerZ + Math.cos(baseAng) * targetDist;
    e.hasOpenBoundPoint = true;
    return false;
  }

  private isCoverFlanked(
    e: EnemyUnit,
    playerX: number,
    playerZ: number,
    distP: number,
    spatialHash: SpatialHash
  ): boolean {
    if (e.coverColliderId < 0) return false;
    if (distP < 5.0) return true;
    if (Math.hypot(e.coverSpotX - e.x, e.coverSpotZ - e.z) > 2.2) return false;
    const toCoverX = e.coverSpotX - playerX;
    const toCoverZ = e.coverSpotZ - playerZ;
    const toCoverD = Math.hypot(toCoverX, toCoverZ);
    if (toCoverD < 1.2) return true;
    const hit = spatialHash.raycast2D(
      playerX,
      playerZ,
      toCoverX / toCoverD,
      toCoverZ / toCoverD,
      Math.max(0.5, toCoverD - 0.35),
      -1,
      false
    );
    return hit === null;
  }

  private updateSquadRoles(playerX: number, playerZ: number): void {
    this.squadScratch.length = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      e.squadRole = 'support';
      if (!e.alive || !e.alerted || e.freezeTimer > 0) continue;
      if (Math.hypot(playerX - e.x, playerZ - e.z) <= 18.0) {
        this.squadScratch.push(e);
      }
    }
    if (this.squadScratch.length === 0) return;

    const maxSuppressors = this.squadScratch.length >= 3 ? 2 : 1;
    for (let pick = 0; pick < maxSuppressors; pick++) {
      let best: EnemyUnit | null = null;
      let bestScore = -1e9;
      for (let i = 0; i < this.squadScratch.length; i++) {
        const e = this.squadScratch[i];
        if (e.squadRole !== 'support' || e.reloading || e.suppression > 0.15) continue;
        let sc = e.onScreen ? 4.0 : 0;
        sc += e.archetype === 'heavy' ? 3.0 : e.archetype === 'trooper' ? 2.0 : -2.5;
        if (e.weapon === 'rifle') sc += 1.0;
        if (e.aiState === 'cover_peek' || e.aiState === 'cover_duck') sc += 1.5;
        if (e.aiState === 'flank') sc -= 1.8;
        if (sc > bestScore) {
          bestScore = sc;
          best = e;
        }
      }
      if (best) {
        best.squadRole = 'suppressor';
      }
    }

    const maxFlankers = this.squadScratch.length >= 5 ? 2 : 1;
    let firstFlankSign = 1;
    for (let pick = 0; pick < maxFlankers; pick++) {
      let best: EnemyUnit | null = null;
      let bestScore = -1e9;
      for (let i = 0; i < this.squadScratch.length; i++) {
        const e = this.squadScratch[i];
        if (e.squadRole !== 'support' || e.reloading || e.suppression > 0.15) continue;
        let sc = e.onScreen ? 2.0 : 0.5;
        sc += e.archetype === 'rusher' ? 4.5 : e.archetype === 'trooper' ? 1.5 : -1.0;
        if (e.aiState === 'flank') sc += 2.0;
        if (sc > bestScore) {
          bestScore = sc;
          best = e;
        }
      }
      if (best) {
        best.squadRole = 'flanker';
        if (pick === 0) {
          firstFlankSign = best.flankSign;
        } else {
          best.flankSign = -firstFlankSign;
        }
      }
    }
  }

  private fireEnemyShot(
    e: EnemyUnit,
    playerX: number,
    playerZ: number,
    playerCrouching: boolean,
    dirPX: number,
    dirPZ: number,
    moveSpeed: number,
    world: BuiltWorld,
    spatialHash: SpatialHash,
    fx: FxPoolManager,
    settings: GameSettings,
    onPlayerHit: (damage: number, dirX: number, dirZ: number) => void
  ): void {
    // Hard safety guard: NEVER fire off-screen or while suppressed/reloading
    if (!e.onScreen) {
      this.shotsFiredOffScreen++;
      return;
    }
    if (e.reloading || e.suppression > 0.05 || e.ammo <= 0) {
      return;
    }

    e.ammo = Math.max(0, e.ammo - 1);
    e.muzzleFlashTimer = 0.055;
    e.aimGlintActive = false;
    e.aimGlintMesh.visible = false;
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
    const moveErr = Math.min(0.14, (moveSpeed / 3.8) * 0.13);
    const suppErr = Math.min(1, e.suppression / 1.6) * 0.16 + (1 - e.morale) * 0.06;
    const accScale = Math.max(0.25, settings.enemyAccuracy);
    const totalSpread = Math.min(0.55, Math.max(0.03, (baseSpread + openingErr + moveErr + suppErr) / accScale));

    const aimAng = Math.atan2(dirPX, dirPZ) + (Math.random() - 0.5) * 2 * totalSpread;
    const sx = Math.sin(aimAng);
    const sz = Math.cos(aimAng);

    const mx = this.tmpMuzzlePos.x;
    const my = this.tmpMuzzlePos.y;
    const mz = this.tmpMuzzlePos.z;

    const maxShootRange =
      e.archetype === 'heavy' ? 16.0 : e.archetype === 'rusher' ? 12.8 : 15.5;
    spatialHash.collectAdjacentLowCoverIds(e.x, e.z, 1.55, this.enemyOwnLowIds);
    const highHit = spatialHash.raycast2D(e.x, e.z, sx, sz, maxShootRange, -1, true);
    const maxHighDist = highHit ? highHit.dist : maxShootRange;
    const lowHit = spatialHash.raycast2D(
      e.x,
      e.z,
      sx,
      sz,
      maxHighDist,
      -1,
      false,
      this.enemyOwnLowIds
    );
    const blockDist = playerCrouching
      ? (lowHit ? lowHit.dist : maxHighDist)
      : maxHighDist;

    const pFx = playerX - e.x;
    const pFz = playerZ - e.z;
    const proj = pFx * sx + pFz * sz;
    const pRad = playerCrouching ? 0.3 : 0.46;
    let hitPlayer = false;

    if (proj > 0 && proj < blockDist) {
      const perpSq = pFx * pFx + pFz * pFz - proj * proj;
      if (perpSq <= pRad * pRad) {
        hitPlayer = true;
      }
    }

    const worldHit = lowHit ?? highHit;
    let endDist = hitPlayer ? proj : worldHit ? worldHit.dist : maxHighDist;
    let endY = my;
    let didGroundImpact = false;
    if (!hitPlayer && !worldHit && maxHighDist >= 6.0 && Math.random() < 0.45) {
      const pDist = Math.hypot(playerX - e.x, playerZ - e.z);
      const groundDist = Math.max(
        4.5,
        Math.min(maxHighDist - 0.25, Math.min(26.0, pDist + (Math.random() - 0.35) * 7.5))
      );
      endDist = groundDist;
      endY = 0.04;
      didGroundImpact = true;
    }

    const endX = e.x + sx * endDist;
    const endZ = e.z + sz * endDist;
    const dot = (endX - mx) * sx + (endZ - mz) * sz;
    const tx = dot > 0.15 ? mx : e.x + sx * 0.25;
    const tz = dot > 0.15 ? mz : e.z + sz * 0.25;

    fx.spawnTracer(tx, my, tz, endX, endY, endZ, 0xffaa66);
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
    } else if (worldHit) {
      const hy =
        worldHit.collider.heightType === 'low'
          ? Math.min(worldHit.collider.topY * 0.82, my)
          : my;
      const kind = worldHit.collider.kind;
      if (kind === 'car') {
        const carDmg = e.weapon === 'rifle' ? 9 : 11;
        const res = world.hitCar(worldHit.collider.refIndex, worldHit.x, worldHit.z, sx, sz, carDmg);
        fx.spawnCarHitEffects(
          worldHit.x,
          hy,
          worldHit.z,
          sx,
          sz,
          res.carX,
          res.carZ,
          res.colorHex,
          res.brokeHeadlights,
          res.brokeGlass,
          res.detachedParts,
          res.ignited,
          false,
          res.detachStage,
          res.tireBurst,
          res.tireX,
          res.tireZ
        );
      } else if (kind === 'tree') {
        world.hitTree(worldHit.collider.refIndex, sx, sz);
        fx.spawnChipBurst(worldHit.x, hy, worldHit.z, -sx, -sz, 4, 0x8f7252, 0.8);
      } else {
        const hitInfo = world.hitStructure(
          worldHit.collider,
          worldHit.x,
          hy,
          worldHit.z,
          sx,
          sz,
          e.weapon === 'rifle' ? 12 : 10
        );
        fx.spawnStructureHitEffects(worldHit.x, hy, worldHit.z, sx, sz, hitInfo, false);
      }
    } else if (didGroundImpact && spatialHash.isWalkableCell(endX, endZ)) {
      fx.spawnGroundImpact(endX, endZ, sx, sz);
    }

    e.isOpeningShot = false;

    // Magazine empty -> seek cover / crouch and reload for 1.5s
    if (e.ammo <= 0) {
      e.reloading = true;
      e.reloadTimer = e.reloadDuration;
      e.burstLeft = 0;
      e.hasAimLock = false;
      e.aimGlintActive = false;
      e.telegraphLean = 0;
      e.aimTelegraphDuration = this.getTelegraphDuration(e.archetype, e.squadRole);
      e.aimTelegraphTimer = e.aimTelegraphDuration;
      this.tryTriggerCallout(e, 'reload');
      if (e.coverColliderId >= 0 && Math.hypot(e.coverSpotX - e.x, e.coverSpotZ - e.z) < 4.2) {
        e.aiState = 'cover_duck';
        e.stateTimer = e.reloadDuration + 0.08;
      } else {
        e.aiState = 'seek_cover';
        e.coverColliderId = -1;
        e.hasOpenBoundPoint = false;
        e.aiThinkTimer = 0;
        e.stateTimer = e.reloadDuration + 0.08;
      }
      return;
    }

    if (e.burstLeft <= 0) {
      const isSuppressor = e.squadRole === 'suppressor';
      e.burstLeft = e.weapon === 'rifle' ? (isSuppressor ? 2 : 1) : isSuppressor ? 1 : 0;
    } else {
      e.burstLeft--;
    }

    if (e.burstLeft > 0) {
      e.fireCooldown = 0.17;
    } else {
      // Crisp between-burst pause (0.55 - 0.95s)
      e.fireCooldown = 0.55 + Math.random() * 0.4;
      e.aimTelegraphDuration = this.getTelegraphDuration(e.archetype, e.squadRole);
      e.aimTelegraphTimer = e.aimTelegraphDuration;
      e.hasAimLock = false;
      e.aimGlintActive = false;
      e.telegraphLean = 0;
      if (e.coverColliderId >= 0) {
        e.aiState = 'cover_duck';
        e.stateTimer =
          e.squadRole === 'suppressor'
            ? 0.42 + Math.random() * 0.25
            : 0.5 + Math.random() * 0.35;
      }
    }
  }

  update(
    dt: number,
    playerX: number,
    playerZ: number,
    playerCrouching: boolean,
    world: BuiltWorld,
    spatialHash: SpatialHash,
    fx: FxPoolManager,
    settings: GameSettings,
    isWorldOnScreen: (wx: number, wy: number, wz: number) => boolean,
    onPlayerHit: (damage: number, dirX: number, dirZ: number) => void
  ): void {
    const moveOut = { x: 0, z: 0 };
    const courageSetting = Math.max(0.25, settings.enemyCourage);

    // Advance floating tactical callouts
    this.squadCalloutCooldown = Math.max(0, this.squadCalloutCooldown - dt);
    for (let i = 0; i < this.callouts.length; i++) {
      const c = this.callouts[i];
      if (!c.active) continue;
      const owner = this.enemies[c.enemyId];
      if (owner && owner.alive) {
        c.anchorX = owner.x;
        c.anchorY = 2.02 - owner.crouchAmount * 0.34;
        c.anchorZ = owner.z;
        c.age += dt;
      } else {
        c.age += dt * 2.2;
      }
      if (c.age >= c.duration) {
        c.active = false;
      }
    }

    // Light squad coordination (~2.2Hz)
    this.squadCoordTimer -= dt;
    if (this.squadCoordTimer <= 0) {
      this.squadCoordTimer = 0.45;
      this.updateSquadRoles(playerX, playerZ);
    }

    let peekingCount = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const o = this.enemies[i];
      if (o.alive && o.alerted && o.aiState === 'cover_peek') peekingCount++;
    }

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
      e.calloutCooldown = Math.max(0, e.calloutCooldown - dt);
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
        e.aimGlintActive = false;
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
        e.archetype === 'heavy' ? 15.2 : e.archetype === 'rusher' ? 12.0 : 14.8;
      e.onScreen = distP <= 16.5 && isWorldOnScreen(e.x, 1.1, e.z);
      e.aiThinkTimer -= dt;
      e.stateTimer -= dt;

      // Unalerted Ambient Routines + Vision Cone Detection
      if (!e.alerted) {
        e.aimRaiseAmount += (0 - e.aimRaiseAmount) * Math.min(1, dt * 6);
        e.telegraphLean += (0 - e.telegraphLean) * Math.min(1, dt * 6);
        e.aimGlintActive = false;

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
            const spd = e.aiState === 'ambient_inspect' ? 0.9 : 0.96;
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
        e.suppression = Math.max(0, e.suppression - dt);
        e.morale = Math.min(1.0, e.morale + dt * 0.07 * effCourage);
        e.repositionTimer -= dt;
        e.fireCooldown = Math.max(0, e.fireCooldown - dt);
        e.avoidTimer = Math.max(0, e.avoidTimer - dt);
        e.offScreenTimer = e.onScreen ? 0 : e.offScreenTimer + dt;

        // Reload timer advancement
        if (e.reloading) {
          e.reloadTimer = Math.max(0, e.reloadTimer - dt);
          e.hasAimLock = false;
          e.aimGlintActive = false;
          e.telegraphLean = 0;
          if (e.reloadTimer <= 0) {
            e.reloading = false;
            e.ammo = e.maxAmmo;
            e.fireCooldown = 0.12;
            e.aiThinkTimer = 0.03;
          }
        }

        // Compute clear LOS within engagement range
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
          if (e.onScreen && (e.lostLosTimer > 0.25 || !e.hasSpottedPlayer)) {
            e.fireCooldown = Math.min(e.fireCooldown, 0.15 + Math.random() * 0.2);
          }
          e.lostLosTimer = 0;
          if (!e.hasSpottedPlayer && e.onScreen) {
            e.hasSpottedPlayer = true;
            this.tryTriggerCallout(e, 'spot');
          }
        } else {
          e.lostLosTimer += dt;
          if (distP > 13.5 || !e.onScreen) {
            e.lastKnownPlayerX = playerX;
            e.lastKnownPlayerZ = playerZ;
          }
        }

        // Hard 16m / off-screen leash & flank check
        const outsideLeash = distP > 16.0 || e.offScreenTimer > 0.25;
        if (outsideLeash && e.aiState !== 'advance_cover') {
          e.aiState = 'advance_cover';
          e.sprinting = true;
          e.planted = false;
          e.hasOpenBoundPoint = false;
          e.aiThinkTimer = 0;
          e.hasAimLock = false;
          e.aimGlintActive = false;
          e.telegraphLean = 0;
          e.burstLeft = 0;
        } else if (!outsideLeash && e.coverColliderId >= 0) {
          if (this.isCoverFlanked(e, playerX, playerZ, distP, spatialHash)) {
            e.coverColliderId = -1;
            e.hasOpenBoundPoint = false;
            e.hasAimLock = false;
            e.aimGlintActive = false;
            e.telegraphLean = 0;
            e.burstLeft = 0;
            e.aiState = 'seek_cover';
            e.aiThinkTimer = 0;
          }
        }

        const suppressed = e.suppression > 0.05;

        // Throttled Tactical Decision / Cover Query (~0.15..0.27s)
        if (e.aiThinkTimer <= 0) {
          e.aiThinkTimer = 0.15 + Math.random() * 0.12;
          const lowMorale = e.morale < 0.36 / Math.min(1.3, effCourage);

          if (outsideLeash) {
            const wpDistP =
              e.coverColliderId >= 0
                ? Math.hypot(e.coverSpotX - playerX, e.coverSpotZ - playerZ)
                : 999;
            if (e.coverColliderId < 0 || wpDistP > Math.max(14.0, distP - 0.8)) {
              const found = this.findCoverSpot(
                e,
                playerX,
                playerZ,
                'advance',
                spatialHash,
                isWorldOnScreen
              );
              if (!found) {
                e.coverColliderId = -1;
                if (!e.hasOpenBoundPoint) {
                  this.pickOpenBoundPoint(e, playerX, playerZ, spatialHash);
                }
              }
            }
            e.aiState = 'advance_cover';
            e.stateTimer = 4.2;
          } else if (e.reloading || suppressed) {
            e.hasAimLock = false;
            e.aimGlintActive = false;
            e.telegraphLean = 0;
            if (e.coverColliderId >= 0 && Math.hypot(e.coverSpotX - e.x, e.coverSpotZ - e.z) < 3.8) {
              e.aiState = 'cover_duck';
              e.stateTimer = Math.max(e.stateTimer, e.reloading ? e.reloadTimer + 0.08 : e.suppression);
            } else {
              const found = this.findCoverSpot(
                e,
                playerX,
                playerZ,
                'hold',
                spatialHash,
                isWorldOnScreen
              );
              if (found) {
                e.aiState = 'seek_cover';
                e.stateTimer = 2.2;
              } else {
                e.coverColliderId = -1;
                e.hasOpenBoundPoint = false;
                e.aiState = 'seek_cover';
                e.stateTimer = 0.7;
              }
            }
          } else if (e.aiState === 'seek_cover') {
            if (e.coverColliderId < 0) {
              const mode = e.squadRole === 'flanker' ? 'flank' : 'hold';
              const found = this.findCoverSpot(
                e,
                e.lastKnownPlayerX,
                e.lastKnownPlayerZ,
                mode,
                spatialHash,
                isWorldOnScreen
              );
              if (found && mode === 'flank') {
                e.aiState = 'flank';
                e.repositionTimer = 2.5 + Math.random() * 2.0;
                e.stateTimer = 3.2;
                this.tryTriggerCallout(e, 'flank');
              } else if (!found) {
                if (e.onScreen && hasClearLos && distP >= 7.0 && distP <= 14.0) {
                  e.aiState = 'cover_peek';
                  e.aimTelegraphDuration = this.getTelegraphDuration(e.archetype, e.squadRole);
                  e.aimTelegraphTimer = e.aimTelegraphDuration;
                  e.hasAimLock = false;
                  e.aimGlintActive = false;
                  e.fireCooldown = Math.min(e.fireCooldown, 0.25);
                  e.repositionTimer = 2.5 + Math.random() * 2.0;
                  e.stateTimer = 2.2;
                } else {
                  if (!e.hasOpenBoundPoint) {
                    this.pickOpenBoundPoint(e, playerX, playerZ, spatialHash);
                  }
                  e.aiState = 'advance_cover';
                  e.stateTimer = 2.2;
                }
              }
            }
          } else if (e.aiState === 'cover_duck') {
            if (e.stateTimer <= 0) {
              if (lowMorale && distP < 11.0 && e.onScreen) {
                if (this.findCoverSpot(e, playerX, playerZ, 'fallback', spatialHash, isWorldOnScreen)) {
                  e.aiState = 'fallback';
                  e.stateTimer = 2.8;
                } else {
                  e.stateTimer = 0.4;
                }
              } else if (
                e.squadRole === 'flanker' &&
                e.repositionTimer <= 0
              ) {
                e.flankSign = Math.random() < 0.25 ? -e.flankSign : e.flankSign;
                if (this.findCoverSpot(e, playerX, playerZ, 'flank', spatialHash, isWorldOnScreen)) {
                  e.aiState = 'flank';
                  e.repositionTimer = 2.5 + Math.random() * 2.0;
                  e.stateTimer = 3.4;
                  this.tryTriggerCallout(e, 'flank');
                } else if (e.onScreen && hasClearLos) {
                  e.aiState = 'cover_peek';
                  e.stateTimer = 2.2;
                  e.aimTelegraphDuration = this.getTelegraphDuration(e.archetype, e.squadRole);
                  e.aimTelegraphTimer = e.aimTelegraphDuration;
                  e.hasAimLock = false;
                  e.aimGlintActive = false;
                  e.isOpeningShot = true;
                  e.repositionTimer = 2.5 + Math.random() * 2.0;
                  peekingCount++;
                } else {
                  e.repositionTimer = 2.0;
                }
              } else if (
                e.onScreen &&
                hasClearLos &&
                (e.squadRole === 'suppressor' || peekingCount < 2)
              ) {
                e.aiState = 'cover_peek';
                e.stateTimer = e.squadRole === 'suppressor' ? 2.4 : 2.1;
                e.aimTelegraphDuration = this.getTelegraphDuration(e.archetype, e.squadRole);
                e.aimTelegraphTimer = e.aimTelegraphDuration;
                e.hasAimLock = false;
                e.aimGlintActive = false;
                e.isOpeningShot = true;
                peekingCount++;
              } else if (distP > 13.8 || !hasClearLos) {
                const mode = e.squadRole === 'flanker' ? 'flank' : 'advance';
                if (
                  this.findCoverSpot(
                    e,
                    e.lastKnownPlayerX,
                    e.lastKnownPlayerZ,
                    mode,
                    spatialHash,
                    isWorldOnScreen
                  )
                ) {
                  e.aiState = mode === 'flank' ? 'flank' : 'advance_cover';
                  e.repositionTimer = 2.5 + Math.random() * 2.0;
                  e.stateTimer = 3.2;
                  if (mode === 'flank') {
                    this.tryTriggerCallout(e, 'flank');
                  }
                } else {
                  e.aiState = 'advance_cover';
                  e.coverColliderId = -1;
                  this.pickOpenBoundPoint(e, playerX, playerZ, spatialHash);
                  e.stateTimer = 2.0;
                }
              } else {
                e.stateTimer = 0.25;
              }
            }
          } else if (e.aiState === 'cover_peek') {
            if (lowMorale && distP < 11.0 && e.onScreen) {
              if (e.coverColliderId >= 0) {
                e.aiState = 'cover_duck';
                e.stateTimer = 0.65;
                e.hasAimLock = false;
                e.aimGlintActive = false;
              } else if (this.findCoverSpot(e, playerX, playerZ, 'fallback', spatialHash, isWorldOnScreen)) {
                e.aiState = 'fallback';
                e.stateTimer = 2.6;
                e.hasAimLock = false;
                e.aimGlintActive = false;
              }
            } else if ((!e.onScreen || !hasClearLos) && e.lostLosTimer > 0.55) {
              if (
                e.squadRole === 'flanker' &&
                e.repositionTimer <= 0 &&
                this.findCoverSpot(e, e.lastKnownPlayerX, e.lastKnownPlayerZ, 'flank', spatialHash, isWorldOnScreen)
              ) {
                e.aiState = 'flank';
                e.repositionTimer = 2.5 + Math.random() * 2.0;
                e.stateTimer = 3.2;
                this.tryTriggerCallout(e, 'flank');
              } else if (
                this.findCoverSpot(e, e.lastKnownPlayerX, e.lastKnownPlayerZ, 'advance', spatialHash, isWorldOnScreen)
              ) {
                e.aiState = 'advance_cover';
                e.repositionTimer = 2.5 + Math.random() * 2.0;
                e.stateTimer = 3.0;
              } else {
                e.aiState = 'advance_cover';
                e.coverColliderId = -1;
                this.pickOpenBoundPoint(e, playerX, playerZ, spatialHash);
                e.stateTimer = 2.0;
              }
              e.hasAimLock = false;
              e.aimGlintActive = false;
            } else if (e.coverColliderId < 0 && e.squadRole === 'flanker' && e.repositionTimer <= 0) {
              e.flankSign = -e.flankSign;
              e.repositionTimer = 2.5 + Math.random() * 2.0;
              if (this.findCoverSpot(e, playerX, playerZ, 'flank', spatialHash, isWorldOnScreen)) {
                e.aiState = 'flank';
                e.stateTimer = 3.0;
              } else {
                this.pickOpenBoundPoint(e, playerX, playerZ, spatialHash);
                e.aiState = 'flank';
                e.stateTimer = 2.4;
              }
              e.hasAimLock = false;
              e.aimGlintActive = false;
              this.tryTriggerCallout(e, 'flank');
            }
          } else if (e.aiState === 'advance_cover' && e.coverColliderId < 0) {
            const mode = e.squadRole === 'flanker' ? 'flank' : 'hold';
            const found = this.findCoverSpot(
              e,
              playerX,
              playerZ,
              mode,
              spatialHash,
              isWorldOnScreen
            );
            if (found) {
              if (mode === 'flank') {
                e.aiState = 'flank';
                e.repositionTimer = 2.5 + Math.random() * 2.0;
                e.stateTimer = 3.2;
                this.tryTriggerCallout(e, 'flank');
              } else {
                e.stateTimer = 2.4;
              }
            }
          }
        }

        // State Execution & Bound-and-Plant Locomotion
        const speeds = this.getMoveSpeeds(e);
        let targetVx = 0;
        let targetVz = 0;
        e.planted = false;
        e.sprinting = false;

        if (
          e.aiState === 'seek_cover' ||
          e.aiState === 'flank' ||
          e.aiState === 'fallback' ||
          e.aiState === 'advance_cover'
        ) {
          e.aimGlintActive = false;
          e.telegraphLean += (0 - e.telegraphLean) * Math.min(1, dt * 10);
          e.aimRaiseAmount += (0.2 - e.aimRaiseAmount) * Math.min(1, dt * 8);

          if (!outsideLeash && (e.reloading || suppressed) && e.coverColliderId < 0) {
            // Caught without cover while suppressed/reloading: crouch & plant firmly
            e.crouchAmount += (0.84 - e.crouchAmount) * Math.min(1, dt * 10);
            e.planted = true;
          } else {
            e.crouchAmount += (0 - e.crouchAmount) * Math.min(1, dt * 9);

            if (e.coverColliderId >= 0) {
              const tx = e.waypointX - e.x;
              const tz = e.waypointZ - e.z;
              const tDist = Math.hypot(tx, tz);

              if (tDist < 0.58 || e.stateTimer <= 0) {
                e.planted = true;
                e.repositionTimer = 2.5 + Math.random() * 2.0;
                if (e.aiState === 'fallback' || e.reloading || suppressed) {
                  e.aiState = 'cover_duck';
                  e.stateTimer = e.reloading
                    ? e.reloadTimer + 0.08
                    : suppressed
                      ? Math.max(0.55, e.suppression)
                      : 0.7;
                } else if (e.onScreen && hasClearLos && !outsideLeash) {
                  e.aiState = 'cover_peek';
                  e.stateTimer = 2.2;
                  e.aimTelegraphDuration = this.getTelegraphDuration(e.archetype, e.squadRole);
                  e.aimTelegraphTimer = e.aimTelegraphDuration;
                  e.hasAimLock = false;
                  e.aimGlintActive = false;
                  e.isOpeningShot = true;
                } else {
                  e.aiState = 'cover_duck';
                  e.stateTimer = 0.4 + Math.random() * 0.35;
                }
              } else {
                e.sprinting = true;
                const spd = speeds.sprint;
                const dx = tx / tDist;
                const dz = tz / tDist;
                if (e.avoidTimer > 0) {
                  targetVx = (dx * 0.45 - dz * e.avoidSign * 0.88) * spd;
                  targetVz = (dz * 0.45 + dx * e.avoidSign * 0.88) * spd;
                } else {
                  targetVx = dx * spd;
                  targetVz = dz * spd;
                }
              }
            } else {
              // Commit to a concrete bound destination rather than aimless drifting
              if (!e.hasOpenBoundPoint) {
                this.pickOpenBoundPoint(e, playerX, playerZ, spatialHash);
              }
              const tx = e.waypointX - e.x;
              const tz = e.waypointZ - e.z;
              const tDist = Math.hypot(tx, tz);

              if (
                tDist < 0.65 ||
                (!outsideLeash && e.onScreen && hasClearLos && distP >= 7.0 && distP <= 13.8 && e.stateTimer <= 0)
              ) {
                e.hasOpenBoundPoint = false;
                e.planted = true;
                e.repositionTimer = 2.5 + Math.random() * 2.0;
                if (!outsideLeash && e.onScreen && hasClearLos) {
                  e.aiState = 'cover_peek';
                  e.stateTimer = 2.2;
                  e.aimTelegraphDuration = this.getTelegraphDuration(e.archetype, e.squadRole);
                  e.aimTelegraphTimer = e.aimTelegraphDuration;
                  e.hasAimLock = false;
                  e.aimGlintActive = false;
                  e.isOpeningShot = true;
                } else {
                  e.aiThinkTimer = 0;
                }
              } else {
                e.sprinting = true;
                const spd = speeds.sprint;
                const dx = tx / tDist;
                const dz = tz / tDist;
                if (e.avoidTimer > 0) {
                  targetVx = (dx * 0.45 - dz * e.avoidSign * 0.88) * spd;
                  targetVz = (dz * 0.45 + dx * e.avoidSign * 0.88) * spd;
                } else {
                  targetVx = dx * spd;
                  targetVz = dz * spd;
                }
              }
            }
          }

          const faceYaw = e.planted
            ? Math.atan2(dirPX, dirPZ)
            : !outsideLeash && hasClearLos && distP < 12.0
              ? Math.atan2(dirPX, dirPZ)
              : Math.hypot(targetVx, targetVz) > 0.1
                ? Math.atan2(targetVx, targetVz)
                : Math.atan2(dirPX, dirPZ);
          e.yaw = wrapAngle(e.yaw + wrapAngle(faceYaw - e.yaw) * Math.min(1, dt * 11.5));
        } else if (e.aiState === 'cover_duck') {
          e.aimGlintActive = false;
          e.telegraphLean += (0 - e.telegraphLean) * Math.min(1, dt * 12);
          const tx = e.coverSpotX - e.x;
          const tz = e.coverSpotZ - e.z;
          const tDist = Math.hypot(tx, tz);
          if (e.coverColliderId >= 0 && tDist > 0.34) {
            targetVx = (tx / tDist) * speeds.tactical;
            targetVz = (tz / tDist) * speeds.tactical;
          } else {
            e.planted = true;
          }
          const desiredYaw = Math.atan2(dirPX, dirPZ);
          e.yaw = wrapAngle(e.yaw + wrapAngle(desiredYaw - e.yaw) * Math.min(1, dt * 12.0));
          const targetCrouch =
            e.reloading || suppressed
              ? e.coverIsHigh
                ? 0.72
                : 1.0
              : e.coverIsHigh
                ? 0.55
                : 1.0;
          e.crouchAmount += (targetCrouch - e.crouchAmount) * Math.min(1, dt * 11.0);
          e.aimRaiseAmount += (0.1 - e.aimRaiseAmount) * Math.min(1, dt * 9);
        } else if (e.aiState === 'cover_peek') {
          if (e.reloading || suppressed) {
            e.hasAimLock = false;
            e.aimGlintActive = false;
            e.telegraphLean = 0;
            e.aiState = e.coverColliderId >= 0 ? 'cover_duck' : 'seek_cover';
            e.stateTimer = e.reloading ? e.reloadTimer + 0.08 : Math.max(0.55, e.suppression);
          } else {
            const targetX = e.coverColliderId >= 0 ? e.peekSpotX : e.x;
            const targetZ = e.coverColliderId >= 0 ? e.peekSpotZ : e.z;
            const tx = targetX - e.x;
            const tz = targetZ - e.z;
            const tDist = Math.hypot(tx, tz);
            const inPreShotWindow =
              e.aimTelegraphTimer > 0 && e.aimTelegraphTimer < e.aimTelegraphDuration - 0.01;
            const steppingToPeek =
              e.coverColliderId >= 0 && tDist > 0.32 && !e.hasAimLock && !inPreShotWindow;

            if (steppingToPeek) {
              targetVx = (tx / tDist) * speeds.tactical;
              targetVz = (tz / tDist) * speeds.tactical;
            } else {
              // Feet firmly planted when holding angle, telegraphing, and firing
              e.planted = true;
            }

            const desiredYaw = Math.atan2(dirPX, dirPZ);
            e.yaw = wrapAngle(e.yaw + wrapAngle(desiredYaw - e.yaw) * Math.min(1, dt * 12.5));
            e.crouchAmount += (0.1 - e.crouchAmount) * Math.min(1, dt * 12);

            if (e.onScreen && hasClearLos && !steppingToPeek) {
              if (e.fireCooldown > e.aimTelegraphDuration) {
                e.aimRaiseAmount += (0.68 - e.aimRaiseAmount) * Math.min(1, dt * 12);
                e.telegraphLean += (0.35 - e.telegraphLean) * Math.min(1, dt * 12);
                e.aimGlintActive = false;
              } else {
                e.aimRaiseAmount += (1.0 - e.aimRaiseAmount) * Math.min(1, dt * 18);
                e.telegraphLean += (1.0 - e.telegraphLean) * Math.min(1, dt * 18);
                if (e.aimTelegraphTimer > 0) {
                  e.aimTelegraphTimer = Math.max(0, e.aimTelegraphTimer - dt);
                  const glintWindow = Math.min(0.11, e.aimTelegraphDuration * 0.55);
                  if (e.aimTelegraphTimer > 0 && e.aimTelegraphTimer <= glintWindow && e.muzzleFlashTimer <= 0) {
                    e.aimGlintActive = true;
                    e.aimGlintPhase = 1 - e.aimTelegraphTimer / glintWindow;
                  } else {
                    e.aimGlintActive = false;
                  }
                  if (e.aimTelegraphTimer <= 0) {
                    e.hasAimLock = true;
                    e.aimGlintActive = false;
                  }
                } else {
                  e.aimGlintActive = false;
                }
              }
            } else {
              e.aimGlintActive = false;
              e.telegraphLean += ((steppingToPeek ? 0.25 : 0) - e.telegraphLean) * Math.min(1, dt * 10);
              e.aimRaiseAmount += ((steppingToPeek ? 0.55 : 0.3) - e.aimRaiseAmount) * Math.min(1, dt * 8);
              if (e.lostLosTimer > 0.3) {
                e.hasAimLock = false;
                e.aimTelegraphDuration = this.getTelegraphDuration(e.archetype, e.squadRole);
                e.aimTelegraphTimer = e.aimTelegraphDuration;
              }
            }
          }
        }

        // Separation push & acceleration ONLY while moving (planted enemies stay completely still)
        if (!e.planted && Math.hypot(targetVx, targetVz) > 0.05) {
          for (let j = 0; j < this.enemies.length; j++) {
            if (j === i) continue;
            const o = this.enemies[j];
            if (!o.alive) continue;
            const sdx = e.x - o.x;
            const sdz = e.z - o.z;
            const sdSq = sdx * sdx + sdz * sdz;
            if (sdSq > 0.001 && sdSq < 2.25) {
              const sd = Math.sqrt(sdSq);
              targetVx += (sdx / sd) * (1.5 - sd) * 2.4;
              targetVz += (sdz / sd) * (1.5 - sd) * 2.4;
            }
          }

          const accel = Math.min(1, dt * 14);
          e.vx += (targetVx - e.vx) * accel;
          e.vz += (targetVz - e.vz) * accel;
          moveSpeed = Math.hypot(e.vx, e.vz);

          if (moveSpeed > 0.05) {
            const prevX = e.x;
            const prevZ = e.z;
            spatialHash.resolveCircleMove(
              e.x,
              e.z,
              e.x + e.vx * dt,
              e.z + e.vz * dt,
              0.44,
              moveOut
            );
            e.x = moveOut.x;
            e.z = moveOut.z;
            e.walkPhase += dt * moveSpeed * (e.sprinting ? 3.1 : 2.7);

            const moved = Math.hypot(e.x - prevX, e.z - prevZ);
            if (moved < moveSpeed * dt * 0.25) {
              e.stuckAccum += dt;
              if (e.stuckAccum > 0.22) {
                e.avoidTimer = 0.65;
                e.avoidSign = -e.avoidSign;
                e.stuckAccum = 0;
              }
            } else {
              e.stuckAccum = Math.max(0, e.stuckAccum - dt * 2);
            }
          }
        } else {
          e.vx = 0;
          e.vz = 0;
          moveSpeed = 0;
        }

        // Fire ONLY during cover_peek when unsuppressed, loaded, onScreen, clear LOS, telegraph complete
        if (
          e.aiState === 'cover_peek' &&
          !e.reloading &&
          !suppressed &&
          e.ammo > 0 &&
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
            world,
            spatialHash,
            fx,
            settings,
            onPlayerHit
          );
        }
      } else {
        e.vx = 0;
        e.vz = 0;
        e.sprinting = false;
        e.aimGlintActive = false;
      }

      this.applyPose(e, moveSpeed);
    }
  }

  private applyPose(e: EnemyUnit, moveSpeed: number): void {
    e.root.position.set(e.x, 0, e.z);
    e.root.rotation.y = e.yaw;

    const strideAmp =
      e.planted || moveSpeed <= 0.1
        ? 0
        : e.sprinting
          ? 0.68
          : Math.min(0.52, 0.3 + moveSpeed * 0.055);
    const stride = strideAmp > 0 ? Math.sin(e.walkPhase) * strideAmp : 0;
    const suppFactor = e.suppression > 0.05 ? Math.min(1, e.suppression / 1.4) : 0;
    const crouchDrop = e.crouchAmount * 0.28 + e.flinchHunch * 0.14;
    e.leftLeg.rotation.x = stride - e.crouchAmount * 0.38;
    e.rightLeg.rotation.x = -stride - e.crouchAmount * 0.38;

    e.torsoGroup.position.y = 0.72 - crouchDrop;

    if (e.reloading && e.alive && e.freezeTimer <= 0) {
      const reloadPhase = 1 - e.reloadTimer / Math.max(0.1, e.reloadDuration);
      const magPulse = Math.sin(reloadPhase * Math.PI * 3) * 0.22;
      e.torsoGroup.rotation.x = e.crouchAmount * 0.26 + e.flinchHunch * 0.52 + 0.26;
      e.torsoGroup.rotation.y = e.flinchTwist + 0.12;
      e.torsoGroup.rotation.z = -e.flinchTwist * 0.24;
      e.headMesh.rotation.x = 0.25;
      e.rightArmGroup.position.y = 0.52;
      e.rightArmGroup.rotation.x = 0.52 - e.shoulderKick * 0.4;
      e.rightArmGroup.rotation.y = 0.42;
      e.leftArmGroup.position.y = 0.52;
      e.leftArmGroup.rotation.x = 0.38 + magPulse - e.flinchHunch * 0.25;
      e.leftArmGroup.rotation.y = -0.35;
    } else if (suppFactor > 0.05 && e.alive && e.freezeTimer <= 0) {
      e.torsoGroup.rotation.x = e.crouchAmount * 0.26 + e.flinchHunch * 0.52 + suppFactor * 0.22;
      e.torsoGroup.rotation.y = e.flinchTwist;
      e.torsoGroup.rotation.z = -e.flinchTwist * 0.24;
      e.headMesh.rotation.x = suppFactor * 0.26;
      e.rightArmGroup.position.y = 0.54;
      e.rightArmGroup.rotation.x = 0.54 - e.shoulderKick * 0.5;
      e.rightArmGroup.rotation.y = e.shoulderKick * 0.35;
      e.leftArmGroup.position.y = 0.54;
      e.leftArmGroup.rotation.x = 0.34 - e.flinchHunch * 0.35;
      e.leftArmGroup.rotation.y = 0;
    } else {
      const lean = e.telegraphLean;
      const sprintPitch = e.sprinting ? 0.15 : 0;
      const armSwing = e.sprinting ? Math.sin(e.walkPhase) * 0.22 : 0;
      e.torsoGroup.rotation.x =
        e.crouchAmount * 0.26 + e.flinchHunch * 0.52 + lean * 0.16 + sprintPitch;
      e.torsoGroup.rotation.y = e.flinchTwist - lean * 0.14;
      e.torsoGroup.rotation.z = -e.flinchTwist * 0.24;
      e.headMesh.rotation.x = lean * 0.12 - sprintPitch * 0.4;

      const lowReadyTilt = (1 - e.aimRaiseAmount) * 0.56 - lean * 0.1;
      e.rightArmGroup.position.y = 0.56 + lean * 0.05;
      e.rightArmGroup.rotation.x = lowReadyTilt - e.shoulderKick * 0.55 - armSwing * 0.45;
      e.rightArmGroup.rotation.y = e.shoulderKick * 0.35 - lean * 0.08;
      e.leftArmGroup.position.y = 0.56 + lean * 0.04;
      e.leftArmGroup.rotation.x =
        lowReadyTilt * 0.65 - lean * 0.14 - e.flinchHunch * 0.35 + armSwing;
      e.leftArmGroup.rotation.y = lean * 0.1;
    }

    const showFlash = e.muzzleFlashTimer > 0 && e.alive;
    e.muzzleFlashMesh.visible = showFlash;
    if (showFlash) {
      const s = 0.7 + Math.random() * 0.5;
      const zScale = e.weapon === 'rifle' ? s / 1.2 : s / 0.65;
      e.muzzleFlashMesh.scale.set(s, s, zScale * 1.3);
      e.muzzleFlashMesh.rotation.z = Math.random() * Math.PI;
    }

    const showGlint =
      e.alive &&
      e.freezeTimer <= 0 &&
      !e.reloading &&
      e.suppression <= 0.05 &&
      e.aimGlintActive &&
      !showFlash;
    e.aimGlintMesh.visible = showGlint;
    if (showGlint) {
      const s = 0.55 + Math.sin(e.aimGlintPhase * Math.PI) * 0.55;
      const zScale = e.weapon === 'rifle' ? s / 1.2 : s / 0.65;
      e.aimGlintMesh.scale.set(s, s, zScale);
      e.aimGlintMesh.rotation.z = e.aimGlintPhase * 1.4;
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
