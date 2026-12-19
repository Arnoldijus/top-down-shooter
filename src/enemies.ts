import * as THREE from 'three';
import { FxPoolManager } from './particles';
import { RaycastHit, SpatialHash } from './spatialHash';
import type { BuiltWorld } from './worldBuilder';
import {
  BossKind,
  ColliderBox,
  DEFAULT_SETTINGS,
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
const MAX_ENEMY_PROJECTILES = 72;
const MAX_ENEMY_GRENADES = 14;

export interface EnemyManagerCallbacks {
  onEnemyKilled?: (enemy: EnemyUnit) => void;
  onBossSummon?: (
    boss: EnemyUnit,
    units: Array<{ archetype: EnemyArchetype; count: number }>,
    bannerText?: string
  ) => void;
  onBossBanner?: (text: string, duration?: number) => void;
}

interface EnemyProjectile {
  active: boolean;
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirZ: number;
  yaw: number;
  speed: number;
  damage: number;
  scale: number;
  isHeavy: boolean;
  suppressedPlayer: boolean;
  shooterId: number;
  life: number;
  maxLife: number;
  ignoreLowIds: Set<number>;
}

interface EnemyGrenade {
  active: boolean;
  startX: number;
  startY: number;
  startZ: number;
  targetX: number;
  targetZ: number;
  elapsed: number;
  duration: number;
  fuseTimer: number;
  landed: boolean;
  trailAccum: number;
  bodyMesh: THREE.Mesh;
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function isEliteArchetype(archetype: EnemyArchetype): boolean {
  return archetype === 'shield' || archetype === 'heavy';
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
  capacityApplied: number;
}

export type BossSubState =
  | 'none'
  | 'charge_telegraph'
  | 'charging'
  | 'stunned'
  | 'smoke_reposition'
  | 'sweep_telegraph'
  | 'sweeping'
  | 'lunge_windup'
  | 'lunging';

export interface EnemyUnit {
  id: number;
  alive: boolean;
  collapsing: boolean;
  collapseProgress: number;
  corpseFade: number;
  corpseFadeDuration: number;
  deathWave: number;
  corpseDecomposed: boolean;
  corpseDecomposeProgress: number;
  fallYaw: number;
  ragdollMode: 'crumple' | 'knockback' | 'side';
  ragdollVelX: number;
  ragdollVelZ: number;
  ragdollPelvisY: number;
  ragdollPelvisVelY: number;
  ragdollPitch: number;
  ragdollPitchVel: number;
  ragdollPitchTarget: number;
  ragdollRoll: number;
  ragdollRollVel: number;
  ragdollRollTarget: number;
  ragdollYawVel: number;
  ragdollHitGround: boolean;
  ragdollSettled: boolean;
  ragdollTimer: number;
  ragdollLimbSeeds: [number, number, number, number, number, number];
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
  bossKind?: BossKind;
  isSquadLeader: boolean;
  bossPhase: number;
  bossEnraged: boolean;
  bossAbilityTimer: number;
  bossSubState: BossSubState;
  bossSubTimer: number;
  bossDirX: number;
  bossDirZ: number;
  bossTargetX: number;
  bossTargetZ: number;
  bossSweepStartYaw: number;
  bossSweepEndYaw: number;
  bossSweepProgress: number;
  bossSweepShotAccum: number;
  bossChargeHitPlayer: boolean;
  bossShieldBroken: boolean;
  bossSmokeCount: number;
  bossFinalKneel: boolean;
  collisionRadius: number;
  damageMul: number;

  // Flinch / stagger / cryo / finisher / archetype combat state
  staggerTimer: number;
  stumbleVelX: number;
  stumbleVelZ: number;
  flinchTwist: number;
  flinchHunch: number;
  shoulderKick: number;
  freezeTimer: number;
  hitFlashTimer: number;
  legWounded?: boolean;
  muzzleFlashTimer: number;
  finishable: boolean;
  finishableTimer: number;
  executionLocked: boolean;
  shieldStaggerTimer: number;
  meleeWindupTimer: number;
  meleeCooldown: number;
  meleeLungeTimer: number;
  meleeLungeDirX: number;
  meleeLungeDirZ: number;
  meleeLungeHitDone: boolean;
  heavyLockedAimYaw: number;
  heavyAimLocked: boolean;
  shieldHeat: number;
  shieldHitDelay: number;
  shieldOverheated: boolean;
  shieldRestTimer: number;
  shieldRecoil: number;
  shieldHeatFrac: number;
  shieldSmokeAccum: number;
  rusherFlankOffset: number;
  grenadeCooldown: number;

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
  pelvisGroup: THREE.Group;
  leftHipPivot: THREE.Group;
  leftKneePivot: THREE.Group;
  rightHipPivot: THREE.Group;
  rightKneePivot: THREE.Group;
  torsoGroup: THREE.Group;
  chestMesh: THREE.Mesh;
  headGroup: THREE.Group;
  rightArmGroup: THREE.Group;
  rightElbowPivot: THREE.Group;
  leftArmGroup: THREE.Group;
  leftElbowPivot: THREE.Group;
  gunGroup: THREE.Group;
  muzzleAnchor: THREE.Object3D;
  ejectAnchor: THREE.Object3D;
  muzzleFlashMesh: THREE.Mesh;
  aimGlintMesh: THREE.Mesh;
  laserMesh: THREE.Mesh | null;
  laserMat: THREE.MeshBasicMaterial | null;
  shieldGroup: THREE.Group | null;
  shieldMat: THREE.MeshLambertMaterial | null;
  bossTelegraphMesh: THREE.Mesh | null;
  bossTelegraphMat: THREE.MeshBasicMaterial | null;
  leaderBeaconMat: THREE.MeshBasicMaterial | null;
  bossCrestMesh: THREE.Mesh | null;
  bossPauldronMesh: THREE.Mesh | null;
  iceOverlay: THREE.Mesh;
  shadowMesh: THREE.Mesh;
  shadowCasterMesh: THREE.Mesh;
  armor: ArmorPlates | null;
  bodyMats: THREE.MeshLambertMaterial[];
  baseColors: number[];
  outlineMeshes: THREE.Mesh[];
}

export interface EnemyRayHit {
  enemy: EnemyUnit;
  dist: number;
  hitX: number;
  hitY: number;
  hitZ: number;
}

export interface HitOutcome {
  effectiveDamage: number;
  killed: boolean;
  shielded: boolean;
  armorBroke: boolean;
  isElite: boolean;
}

interface RusherGeoSet {
  pelvis: THREE.BufferGeometry;
  belt: THREE.BufferGeometry;
  buckle: THREE.BufferGeometry;
  pouch: THREE.BufferGeometry;
  thigh: THREE.BufferGeometry;
  cargoPocket: THREE.BufferGeometry;
  kneePad: THREE.BufferGeometry;
  shin: THREE.BufferGeometry;
  bootAnkle: THREE.BufferGeometry;
  bootFoot: THREE.BufferGeometry;
  bootToe: THREE.BufferGeometry;
  bootSole: THREE.BufferGeometry;
  waist: THREE.BufferGeometry;
  chest: THREE.BufferGeometry;
  collar: THREE.BufferGeometry;
  zipper: THREE.BufferGeometry;
  harnessVert: THREE.BufferGeometry;
  harnessChestBar: THREE.BufferGeometry;
  harnessBackBar: THREE.BufferGeometry;
  harnessClip: THREE.BufferGeometry;
  neck: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  helmetDome: THREE.BufferGeometry;
  helmetSkirt: THREE.BufferGeometry;
  helmetStrap: THREE.BufferGeometry;
  goggleFrame: THREE.BufferGeometry;
  goggleLens: THREE.BufferGeometry;
  goggleSide: THREE.BufferGeometry;
  faceMask: THREE.BufferGeometry;
  maskJaw: THREE.BufferGeometry;
  sleeveUpper: THREE.BufferGeometry;
  sleeveCuff: THREE.BufferGeometry;
  armRibbon: THREE.BufferGeometry;
  bareArm: THREE.BufferGeometry;
  forearmWrap: THREE.BufferGeometry;
  glove: THREE.BufferGeometry;
  fingers: THREE.BufferGeometry;
  macheteGrip: THREE.BufferGeometry;
  macheteGuard: THREE.BufferGeometry;
  macheteBlade: THREE.BufferGeometry;
  macheteTip: THREE.BufferGeometry;
  knifeGrip: THREE.BufferGeometry;
  knifeGuard: THREE.BufferGeometry;
  knifeBlade: THREE.BufferGeometry;
}

export class EnemyManager {
  readonly group = new THREE.Group();
  readonly enemies: EnemyUnit[] = [];
  readonly callouts: ActiveCallout[] = [];
  shotsFiredOffScreen = 0;

  private readonly sharedGeos: THREE.BufferGeometry[] = [];
  private rusherGeos: RusherGeoSet | null = null;
  private readonly sharedMats: THREE.Material[] = [];

  private readonly pelvisGeo: THREE.BoxGeometry;
  private readonly beltGeo: THREE.BoxGeometry;
  private readonly thighGeo: THREE.CylinderGeometry;
  private readonly shinGeo: THREE.CylinderGeometry;
  private readonly bootGeo: THREE.BoxGeometry;
  private readonly waistGeo: THREE.BoxGeometry;
  private readonly chestGeo: THREE.BoxGeometry;
  private readonly shoulderYokeGeo: THREE.BoxGeometry;
  private readonly collarGeo: THREE.CylinderGeometry;
  private readonly neckGeo: THREE.CylinderGeometry;
  private readonly headGeo: THREE.SphereGeometry;
  private readonly hairCapGeo: THREE.CylinderGeometry;
  private readonly upperArmGeo: THREE.CylinderGeometry;
  private readonly forearmGeo: THREE.CylinderGeometry;
  private readonly handGeo: THREE.BoxGeometry;
  private readonly rifleStockGeo: THREE.BoxGeometry;
  private readonly rifleReceiverGeo: THREE.BoxGeometry;
  private readonly rifleHandguardGeo: THREE.BoxGeometry;
  private readonly rifleBarrelGeo: THREE.CylinderGeometry;
  private readonly rifleMagGeo: THREE.BoxGeometry;
  private readonly pistolReceiverGeo: THREE.BoxGeometry;
  private readonly pistolGripGeo: THREE.BoxGeometry;
  private readonly pistolBarrelGeo: THREE.CylinderGeometry;
  private readonly rusherHandleGeo: THREE.BoxGeometry;
  private readonly rusherBladeGeo: THREE.BoxGeometry;
  private readonly launcherStockGeo: THREE.BoxGeometry;
  private readonly launcherBodyGeo: THREE.BoxGeometry;
  private readonly launcherDrumGeo: THREE.CylinderGeometry;
  private readonly launcherBarrelGeo: THREE.CylinderGeometry;
  private readonly flashGeo: THREE.OctahedronGeometry;
  private readonly glintGeo: THREE.OctahedronGeometry;
  private readonly chestPlateGeo: THREE.BoxGeometry;
  private readonly shoulderPlateGeo: THREE.BoxGeometry;
  private readonly helmetGeo: THREE.CylinderGeometry;
  private readonly iceCrustGeo: THREE.DodecahedronGeometry;
  private readonly shadowGeo: THREE.PlaneGeometry;
  private readonly shadowCasterGeo: THREE.CylinderGeometry;
  private readonly shadowCasterMat: THREE.MeshBasicMaterial;
  private readonly flowDirScratch = { x: 0, z: 0 };
  private readonly rusherShoulderGeo: THREE.BoxGeometry;
  private readonly rusherHoodGeo: THREE.CylinderGeometry;
  private readonly heavyPackGeo: THREE.BoxGeometry;
  private readonly shieldGeo: THREE.BoxGeometry;
  private readonly shieldSlitGeo: THREE.BoxGeometry;
  private readonly grenadierPackGeo: THREE.BoxGeometry;
  private readonly chargeStripGeo: THREE.PlaneGeometry;
  private readonly leaderAntennaGeo: THREE.CylinderGeometry;
  private readonly leaderBeaconGeo: THREE.OctahedronGeometry;
  private readonly bossCrestGeo: THREE.BoxGeometry;
  private readonly bossPauldronGeo: THREE.BoxGeometry;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly outlineMat: THREE.MeshBasicMaterial;
  private readonly iceMat: THREE.MeshLambertMaterial;
  private readonly flashMat: THREE.MeshBasicMaterial;
  private readonly glintMat: THREE.MeshBasicMaterial;
  private readonly laserGeo: THREE.BoxGeometry;
  private readonly projMesh: THREE.InstancedMesh;
  private readonly projectiles: EnemyProjectile[] = [];
  private readonly grenades: EnemyGrenade[] = [];

  // Reusable zero-allocation scratch containers
  private readonly frostColor = new THREE.Color(0x9be3f7);
  private readonly finishableEmissive = new THREE.Color(0xb84a14);
  private readonly enrageEmissive = new THREE.Color(0xc21e1e);
  private readonly corpseColor = new THREE.Color(0x25292d);
  private readonly shieldHeatCold = new THREE.Color(0x000000);
  private readonly shieldHeatMid = new THREE.Color(0x7a1c08);
  private readonly shieldHeatHot = new THREE.Color(0xff4e14);
  private readonly shieldEmissiveScratch = new THREE.Color();
  private readonly queryScratch: ColliderBox[] = [];
  private readonly squadScratch: EnemyUnit[] = [];
  private readonly pierceScratch: EnemyRayHit[] = [];
  private readonly leaderPositions: Array<{ x: number; z: number }> = [];
  private readonly pendingSummons: Array<{
    boss: EnemyUnit;
    units: Array<{ archetype: EnemyArchetype; count: number }>;
    bannerText?: string;
  }> = [];
  private callbacks: EnemyManagerCallbacks = {};
  private readonly speedScratch = { sprint: 0, tactical: 0 };
  private readonly enemyOwnLowIds = new Set<number>();
  private readonly tmpMuzzlePos = new THREE.Vector3();
  private readonly tmpEjectPos = new THREE.Vector3();
  private readonly tmpEjectDir = new THREE.Vector3();
  private readonly tmpBarrelFwd = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpMatrix = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpProjQuat = new THREE.Quaternion();
  private elapsedTime = 0;
  private prevActiveProjectiles = 0;

  private currentWave = 1;
  private threatLevel = 1.0;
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

    this.pelvisGeo = this.trackGeo(new THREE.BoxGeometry(0.38, 0.14, 0.24));
    this.beltGeo = this.trackGeo(new THREE.BoxGeometry(0.41, 0.065, 0.265));
    this.thighGeo = this.trackGeo(new THREE.CylinderGeometry(0.088, 0.075, 0.36, 7));
    this.shinGeo = this.trackGeo(new THREE.CylinderGeometry(0.072, 0.06, 0.34, 7));
    this.bootGeo = this.trackGeo(new THREE.BoxGeometry(0.15, 0.1, 0.24));
    this.waistGeo = this.trackGeo(new THREE.BoxGeometry(0.38, 0.22, 0.24));
    this.chestGeo = this.trackGeo(new THREE.BoxGeometry(0.49, 0.36, 0.3));
    this.shoulderYokeGeo = this.trackGeo(new THREE.BoxGeometry(0.58, 0.14, 0.31));
    this.collarGeo = this.trackGeo(new THREE.CylinderGeometry(0.12, 0.145, 0.09, 8));
    this.neckGeo = this.trackGeo(new THREE.CylinderGeometry(0.07, 0.08, 0.11, 7));
    this.headGeo = this.trackGeo(new THREE.SphereGeometry(0.142, 8, 6));
    this.headGeo.scale(0.92, 1.08, 0.98);
    this.hairCapGeo = this.trackGeo(new THREE.CylinderGeometry(0.132, 0.138, 0.1, 8));
    this.upperArmGeo = this.trackGeo(new THREE.CylinderGeometry(0.07, 0.058, 0.27, 7));
    this.forearmGeo = this.trackGeo(new THREE.CylinderGeometry(0.058, 0.048, 0.26, 7));
    this.handGeo = this.trackGeo(new THREE.BoxGeometry(0.088, 0.088, 0.095));

    this.rifleStockGeo = this.trackGeo(new THREE.BoxGeometry(0.06, 0.11, 0.24));
    this.rifleReceiverGeo = this.trackGeo(new THREE.BoxGeometry(0.08, 0.105, 0.26));
    this.rifleHandguardGeo = this.trackGeo(new THREE.BoxGeometry(0.07, 0.08, 0.22));
    this.rifleBarrelGeo = this.trackGeo(new THREE.CylinderGeometry(0.021, 0.024, 0.34, 6));
    this.rifleBarrelGeo.rotateX(Math.PI * 0.5);
    this.rifleMagGeo = this.trackGeo(new THREE.BoxGeometry(0.048, 0.16, 0.08));

    this.pistolReceiverGeo = this.trackGeo(new THREE.BoxGeometry(0.062, 0.078, 0.22));
    this.pistolGripGeo = this.trackGeo(new THREE.BoxGeometry(0.052, 0.13, 0.072));
    this.pistolBarrelGeo = this.trackGeo(new THREE.CylinderGeometry(0.02, 0.022, 0.16, 6));
    this.pistolBarrelGeo.rotateX(Math.PI * 0.5);

    this.rusherHandleGeo = this.trackGeo(new THREE.BoxGeometry(0.048, 0.048, 0.18));
    this.rusherBladeGeo = this.trackGeo(new THREE.BoxGeometry(0.03, 0.095, 0.34));

    this.launcherStockGeo = this.trackGeo(new THREE.BoxGeometry(0.064, 0.105, 0.22));
    this.launcherBodyGeo = this.trackGeo(new THREE.BoxGeometry(0.092, 0.11, 0.24));
    this.launcherDrumGeo = this.trackGeo(new THREE.CylinderGeometry(0.085, 0.085, 0.15, 8));
    this.launcherDrumGeo.rotateX(Math.PI * 0.5);
    this.launcherBarrelGeo = this.trackGeo(new THREE.CylinderGeometry(0.038, 0.042, 0.26, 7));
    this.launcherBarrelGeo.rotateX(Math.PI * 0.5);

    this.flashGeo = this.trackGeo(new THREE.OctahedronGeometry(0.14, 0));
    this.glintGeo = this.trackGeo(new THREE.OctahedronGeometry(0.115, 0));
    this.chestPlateGeo = this.trackGeo(new THREE.BoxGeometry(0.54, 0.4, 0.36));
    this.shoulderPlateGeo = this.trackGeo(new THREE.BoxGeometry(0.24, 0.24, 0.28));
    this.helmetGeo = this.trackGeo(new THREE.CylinderGeometry(0.162, 0.174, 0.18, 8));
    this.iceCrustGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.52, 0));
    this.shadowGeo = this.trackGeo(new THREE.PlaneGeometry(0.72, 0.72));
    this.shadowGeo.rotateX(-Math.PI * 0.5);
    this.shadowCasterGeo = this.trackGeo(new THREE.CylinderGeometry(0.18, 0.23, 1.62, 6));
    this.shadowCasterMat = this.trackMat(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    this.laserGeo = this.trackGeo(new THREE.BoxGeometry(0.055, 0.055, 1));
    this.rusherShoulderGeo = this.trackGeo(new THREE.BoxGeometry(0.6, 0.15, 0.33));
    this.rusherHoodGeo = this.trackGeo(new THREE.CylinderGeometry(0.152, 0.168, 0.21, 8));
    this.heavyPackGeo = this.trackGeo(new THREE.BoxGeometry(0.42, 0.5, 0.24));
    this.shieldGeo = this.trackGeo(new THREE.BoxGeometry(0.84, 1.26, 0.08));
    this.shieldSlitGeo = this.trackGeo(new THREE.BoxGeometry(0.46, 0.09, 0.095));
    this.grenadierPackGeo = this.trackGeo(new THREE.BoxGeometry(0.4, 0.44, 0.22));
    this.chargeStripGeo = this.trackGeo(new THREE.PlaneGeometry(1.55, 1));
    this.chargeStripGeo.rotateX(-Math.PI * 0.5);
    this.leaderAntennaGeo = this.trackGeo(new THREE.CylinderGeometry(0.018, 0.024, 0.68, 6));
    this.leaderBeaconGeo = this.trackGeo(new THREE.OctahedronGeometry(0.115, 0));
    this.bossCrestGeo = this.trackGeo(new THREE.BoxGeometry(0.15, 0.24, 0.36));
    this.bossPauldronGeo = this.trackGeo(new THREE.BoxGeometry(0.7, 0.2, 0.38));

    const enShadowCanvas = document.createElement('canvas');
    enShadowCanvas.width = 32;
    enShadowCanvas.height = 32;
    const esCtx = enShadowCanvas.getContext('2d');
    if (esCtx) {
      const grad = esCtx.createRadialGradient(16, 16, 2, 16, 16, 15);
      grad.addColorStop(0, 'rgba(6, 9, 14, 0.70)');
      grad.addColorStop(0.58, 'rgba(6, 9, 14, 0.34)');
      grad.addColorStop(1, 'rgba(6, 9, 14, 0.0)');
      esCtx.fillStyle = grad;
      esCtx.fillRect(0, 0, 32, 32);
    }
    const enShadowTex = new THREE.CanvasTexture(enShadowCanvas);
    this.shadowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: enShadowTex,
        transparent: true,
        opacity: 0.54,
        depthWrite: false
      })
    );
    this.outlineMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x0a0d11,
        side: THREE.BackSide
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
        color: 0xfff2c2,
        transparent: true,
        opacity: 0.9,
        depthWrite: false
      })
    );

    const projGeo = this.trackGeo(new THREE.BoxGeometry(0.14, 0.14, 0.95));
    const projMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xff9a3c }));
    this.projMesh = new THREE.InstancedMesh(projGeo, projMat, MAX_ENEMY_PROJECTILES);
    this.projMesh.frustumCulled = false;
    this.projMesh.count = 0;
    this.projMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.projMesh);
    for (let i = 0; i < MAX_ENEMY_PROJECTILES; i++) {
      this.projectiles.push({
        active: false,
        x: 0,
        y: 1.15,
        z: 0,
        dirX: 0,
        dirZ: 1,
        yaw: 0,
        speed: 16.5,
        damage: 11,
        scale: 1,
        isHeavy: false,
        suppressedPlayer: false,
        shooterId: -1,
        life: 0,
        maxLife: 2.2,
        ignoreLowIds: new Set<number>()
      });
    }

    const grenBodyGeo = this.trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.3, 8));
    const grenBodyMat = this.trackMat(
      new THREE.MeshLambertMaterial({ color: 0x2a2f33, emissive: 0x5c1808, emissiveIntensity: 0.65 })
    );
    const grenLedGeo = this.trackGeo(new THREE.SphereGeometry(0.085, 6, 5));
    const grenLedMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xff4c24 }));
    for (let i = 0; i < MAX_ENEMY_GRENADES; i++) {
      const bodyMesh = new THREE.Mesh(grenBodyGeo, grenBodyMat);
      const ledMesh = new THREE.Mesh(grenLedGeo, grenLedMat);
      ledMesh.position.y = 0.16;
      bodyMesh.add(ledMesh);
      bodyMesh.visible = false;
      this.group.add(bodyMesh);
      this.grenades.push({
        active: false,
        startX: 0,
        startY: 1.2,
        startZ: 0,
        targetX: 0,
        targetZ: 0,
        elapsed: 0,
        duration: 1.15,
        fuseTimer: 0.45,
        landed: false,
        trailAccum: 0,
        bodyMesh
      });
    }

    for (let i = 0; i < spawns.length; i++) {
      this.enemies.push(this.createEnemy(i, spawns[i]));
    }
  }

  setCallbacks(cbs: EnemyManagerCallbacks): void {
    this.callbacks = cbs;
  }

  setCurrentWave(wave: number): void {
    this.currentWave = Math.max(1, Math.floor(wave));
  }

  setThreatLevel(level: number): void {
    this.threatLevel = Math.max(1.0, level);
  }

  findNearestEnemies(
    cx: number,
    cz: number,
    radius: number,
    excludeId: number,
    maxCount: number
  ): EnemyUnit[] {
    const rSq = radius * radius;
    const found: Array<{ e: EnemyUnit; dSq: number }> = [];
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive || e.id === excludeId) continue;
      const dx = e.x - cx;
      const dz = e.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq <= rSq) {
        found.push({ e, dSq });
      }
    }
    found.sort((a, b) => a.dSq - b.dSq);
    return found.slice(0, maxCount).map((f) => f.e);
  }

  clearCallouts(): void {
    for (let i = 0; i < this.callouts.length; i++) {
      this.callouts[i].active = false;
      this.callouts[i].enemyId = -1;
      this.callouts[i].age = 0;
    }
    this.squadCalloutCooldown = 0;
    this.pendingSummons.length = 0;
    for (let i = 0; i < this.projectiles.length; i++) {
      this.projectiles[i].active = false;
    }
    this.projMesh.count = 0;
    this.prevActiveProjectiles = 0;
    this.projMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.grenades.length; i++) {
      const g = this.grenades[i];
      g.active = false;
      g.landed = false;
      g.bodyMesh.visible = false;
    }
  }

  private getTelegraphDuration(
    archetype: EnemyArchetype,
    _squadRole: SquadRole = 'support',
    settings?: GameSettings,
    bossKind?: BossKind,
    bossEnraged = false
  ): number {
    if (bossKind === 'twin_heavy') {
      return Math.max(
        0.14,
        (settings?.heavyAimTime ?? DEFAULT_SETTINGS.heavyAimTime) * (bossEnraged ? 0.5 : 0.72)
      );
    }
    if (bossKind === 'budelis') {
      return Math.max(
        0.16,
        (settings?.heavyAimTime ?? DEFAULT_SETTINGS.heavyAimTime) * (bossEnraged ? 0.65 : 0.85)
      );
    }
    if (bossKind === 'taranas') return 0.32;
    if (bossKind === 'pirotechnikas') return 0.36;
    if (archetype === 'rusher') return 0.32;
    if (archetype === 'heavy') {
      return Math.max(0.15, settings?.heavyAimTime ?? DEFAULT_SETTINGS.heavyAimTime);
    }
    if (archetype === 'shield') return 0.32;
    if (archetype === 'grenadier') return 0.38;
    return 0.24 + Math.random() * 0.06;
  }

  private getMoveSpeeds(e: EnemyUnit, settings: GameSettings): { sprint: number; tactical: number } {
    if (e.bossKind === 'taranas') {
      const spd = e.bossPhase >= 2 ? 4.1 : 2.35;
      this.speedScratch.sprint = spd;
      this.speedScratch.tactical = spd;
      return this.speedScratch;
    }
    if (e.bossKind === 'twin_heavy') {
      const spd = 2.55 * (e.bossEnraged ? 1.3 : 1.0);
      this.speedScratch.sprint = spd;
      this.speedScratch.tactical = spd;
      return this.speedScratch;
    }
    if (e.bossKind === 'twin_grenadier') {
      const mul = e.bossEnraged ? 1.3 : 1.0;
      this.speedScratch.sprint = 2.8 * mul;
      this.speedScratch.tactical = 2.25 * mul;
      return this.speedScratch;
    }
    if (e.bossKind === 'pirotechnikas') {
      this.speedScratch.sprint = 2.85;
      this.speedScratch.tactical = 2.3;
      return this.speedScratch;
    }
    if (e.bossKind === 'budelis') {
      const spd = e.bossPhase >= 3 ? 4.6 : e.bossPhase === 2 ? 2.75 : 2.2;
      this.speedScratch.sprint = spd;
      this.speedScratch.tactical = spd;
      return this.speedScratch;
    }
    if (e.archetype === 'rusher') {
      this.speedScratch.sprint = settings.rusherSpeed;
      this.speedScratch.tactical = settings.rusherSpeed * 0.85;
    } else if (e.archetype === 'heavy') {
      this.speedScratch.sprint = 2.2;
      this.speedScratch.tactical = 2.2;
    } else if (e.archetype === 'shield') {
      this.speedScratch.sprint = 1.95;
      this.speedScratch.tactical = 1.95;
    } else if (e.archetype === 'grenadier') {
      this.speedScratch.sprint = 2.6;
      this.speedScratch.tactical = 2.1;
    } else {
      this.speedScratch.sprint = 3.1;
      this.speedScratch.tactical = 2.4;
    }
    if (!e.onScreen && !e.bossKind) {
      this.speedScratch.sprint *= 1.35;
    }
    const threatSpdMul = 1 + Math.min(0.26, Math.max(0, this.threatLevel - 1.0) * 0.055);
    this.speedScratch.sprint *= threatSpdMul;
    this.speedScratch.tactical *= threatSpdMul;
    if (e.legWounded) {
      this.speedScratch.sprint *= 0.62;
      this.speedScratch.tactical *= 0.62;
    }
    return this.speedScratch;
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.sharedGeos.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.sharedMats.push(m);
    return m;
  }

  private getRusherGeos(): RusherGeoSet {
    if (this.rusherGeos) return this.rusherGeos;
    const t = <T extends THREE.BufferGeometry>(g: T): T => this.trackGeo(g);

    const pelvis = t(new THREE.CylinderGeometry(0.22, 0.175, 0.16, 8));
    pelvis.rotateY(Math.PI / 8);
    pelvis.scale(1.0, 1.0, 0.68);

    const belt = t(new THREE.CylinderGeometry(0.228, 0.228, 0.064, 8));
    belt.rotateY(Math.PI / 8);
    belt.scale(1.02, 1.0, 0.7);

    const waist = t(new THREE.CylinderGeometry(0.225, 0.21, 0.19, 8));
    waist.rotateY(Math.PI / 8);
    waist.scale(1.0, 1.0, 0.68);

    const chest = t(new THREE.CylinderGeometry(0.268, 0.232, 0.34, 8));
    chest.rotateY(Math.PI / 8);
    chest.scale(1.02, 1.0, 0.68);

    const head = t(new THREE.SphereGeometry(0.158, 8, 6));
    head.scale(0.94, 1.06, 0.98);

    const helmetDome = t(
      new THREE.SphereGeometry(0.205, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.56)
    );
    helmetDome.scale(0.98, 0.96, 1.04);

    const helmetSkirt = t(new THREE.CylinderGeometry(0.196, 0.214, 0.088, 10));
    helmetSkirt.scale(0.98, 1.0, 1.04);

    const helmetStrap = t(new THREE.CylinderGeometry(0.207, 0.213, 0.042, 10));
    helmetStrap.scale(0.99, 1.0, 1.05);

    const bootToe = t(new THREE.CylinderGeometry(0.06, 0.076, 0.08, 6));
    bootToe.scale(1.02, 0.85, 0.72);

    this.rusherGeos = {
      pelvis,
      belt,
      buckle: t(new THREE.BoxGeometry(0.085, 0.06, 0.04)),
      pouch: t(new THREE.BoxGeometry(0.095, 0.115, 0.075)),
      thigh: t(new THREE.CylinderGeometry(0.098, 0.082, 0.35, 6)),
      cargoPocket: t(new THREE.BoxGeometry(0.04, 0.14, 0.11)),
      kneePad: t(new THREE.BoxGeometry(0.11, 0.115, 0.055)),
      shin: t(new THREE.CylinderGeometry(0.082, 0.068, 0.3, 6)),
      bootAnkle: t(new THREE.CylinderGeometry(0.078, 0.082, 0.14, 6)),
      bootFoot: t(new THREE.BoxGeometry(0.148, 0.082, 0.24)),
      bootToe,
      bootSole: t(new THREE.BoxGeometry(0.16, 0.03, 0.265)),
      waist,
      chest,
      collar: t(new THREE.CylinderGeometry(0.12, 0.145, 0.085, 8)),
      zipper: t(new THREE.BoxGeometry(0.025, 0.26, 0.02)),
      harnessVert: t(new THREE.BoxGeometry(0.058, 0.44, 0.34)),
      harnessChestBar: t(new THREE.BoxGeometry(0.32, 0.055, 0.04)),
      harnessBackBar: t(new THREE.BoxGeometry(0.30, 0.055, 0.04)),
      harnessClip: t(new THREE.BoxGeometry(0.065, 0.06, 0.05)),
      neck: t(new THREE.CylinderGeometry(0.072, 0.084, 0.11, 7)),
      head,
      helmetDome,
      helmetSkirt,
      helmetStrap,
      goggleFrame: t(new THREE.BoxGeometry(0.22, 0.086, 0.07)),
      goggleLens: t(new THREE.BoxGeometry(0.175, 0.056, 0.076)),
      goggleSide: t(new THREE.BoxGeometry(0.044, 0.075, 0.082)),
      faceMask: t(new THREE.CylinderGeometry(0.155, 0.115, 0.12, 6)),
      maskJaw: t(new THREE.BoxGeometry(0.13, 0.095, 0.09)),
      sleeveUpper: t(new THREE.CylinderGeometry(0.078, 0.07, 0.22, 6)),
      sleeveCuff: t(new THREE.CylinderGeometry(0.076, 0.076, 0.045, 6)),
      armRibbon: t(new THREE.BoxGeometry(0.11, 0.032, 0.025)),
      bareArm: t(new THREE.CylinderGeometry(0.058, 0.052, 0.14, 6)),
      forearmWrap: t(new THREE.CylinderGeometry(0.064, 0.056, 0.17, 6)),
      glove: t(new THREE.BoxGeometry(0.092, 0.072, 0.098)),
      fingers: t(new THREE.BoxGeometry(0.082, 0.045, 0.086)),
      macheteGrip: t(new THREE.BoxGeometry(0.044, 0.052, 0.18)),
      macheteGuard: t(new THREE.BoxGeometry(0.075, 0.095, 0.028)),
      macheteBlade: t(new THREE.BoxGeometry(0.022, 0.095, 0.48)),
      macheteTip: t(new THREE.BoxGeometry(0.02, 0.075, 0.14)),
      knifeGrip: t(new THREE.BoxGeometry(0.036, 0.04, 0.13)),
      knifeGuard: t(new THREE.BoxGeometry(0.06, 0.065, 0.022)),
      knifeBlade: t(new THREE.BoxGeometry(0.018, 0.052, 0.26))
    };
    return this.rusherGeos;
  }

  spawnWaveUnit(
    sp: EnemySpawn,
    targetPlayerX: number,
    targetPlayerZ: number,
    settings?: GameSettings
  ): EnemyUnit {
    const id = this.enemies.length;
    const unit = this.createEnemy(id, sp, settings);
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

  private createEnemy(id: number, sp: EnemySpawn, settings?: GameSettings): EnemyUnit {
    const isBoss = Boolean(sp.bossKind);
    const isLeader = Boolean(sp.isSquadLeader);
    const effectiveArmored =
      sp.armored ||
      sp.bossKind === 'twin_heavy' ||
      sp.bossKind === 'pirotechnikas' ||
      sp.bossKind === 'budelis';

    const root = new THREE.Group();
    root.position.set(sp.x, 0, sp.z);
    root.rotation.y = sp.yaw;

    const shadowMesh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    shadowMesh.position.y = 0.02;
    if (isBoss) {
      shadowMesh.scale.setScalar(1.38);
    }
    root.add(shadowMesh);

    const bodyPivot = new THREE.Group();
    if (sp.bossKind === 'taranas') {
      bodyPivot.scale.set(1.44, 1.4, 1.44);
    } else if (sp.bossKind === 'twin_heavy') {
      bodyPivot.scale.set(1.36, 1.35, 1.36);
    } else if (sp.bossKind === 'twin_grenadier') {
      bodyPivot.scale.set(1.35, 1.34, 1.35);
    } else if (sp.bossKind === 'pirotechnikas') {
      bodyPivot.scale.set(1.46, 1.44, 1.46);
    } else if (sp.bossKind === 'budelis') {
      bodyPivot.scale.set(1.54, 1.52, 1.54);
    } else if (isLeader) {
      bodyPivot.scale.set(1.12, 1.12, 1.12);
    } else if (sp.archetype === 'heavy') {
      bodyPivot.scale.set(1.34, 1.26, 1.34);
    } else if (sp.archetype === 'rusher') {
      bodyPivot.scale.set(0.96, 0.98, 0.96);
    } else if (sp.archetype === 'shield') {
      bodyPivot.scale.set(1.1, 1.06, 1.1);
    }
    root.add(bodyPivot);

    const bodyMats: THREE.MeshLambertMaterial[] = [];
    const outlineMeshes: THREE.Mesh[] = [];
    const baseColors: number[] = [];
    const makeMat = (hex: number) => {
      const m = new THREE.MeshLambertMaterial({ color: hex });
      bodyMats.push(m);
      baseColors.push(hex);
      return m;
    };

    const pantsColor =
      sp.bossKind === 'taranas'
        ? 0x252226
        : sp.bossKind === 'twin_heavy'
          ? 0x3b262a
          : sp.bossKind === 'twin_grenadier'
            ? 0x463222
            : sp.bossKind === 'pirotechnikas'
              ? 0x343127
              : sp.bossKind === 'budelis'
                ? 0x1b1f24
                : sp.archetype === 'heavy'
                  ? 0x343a3d
                  : sp.archetype === 'rusher'
                    ? 0x3c3431
                    : sp.archetype === 'shield'
                      ? 0x2b3036
                      : sp.archetype === 'grenadier'
                        ? 0x3b3b34
                        : 0x453e37;
    const jacketColor =
      sp.bossKind === 'taranas'
        ? 0x3d282c
        : sp.bossKind === 'twin_heavy'
          ? 0x4e2d32
          : sp.bossKind === 'twin_grenadier'
            ? 0x61442c
            : sp.bossKind === 'pirotechnikas'
              ? 0x3f3c2e
              : sp.bossKind === 'budelis'
                ? 0x242a30
                : isLeader
                  ? 0x555c44
                  : sp.archetype === 'heavy'
                    ? 0x3b4744
                    : sp.archetype === 'rusher'
                      ? 0x7e4239
                      : sp.archetype === 'shield'
                        ? 0x2f373f
                        : sp.archetype === 'grenadier'
                          ? 0x575640
                          : sp.weapon === 'rifle'
                            ? 0x5c4738
                            : 0x4e5246;
    const skinColor = 0xc5a38c;
    const gunColor = 0x24282c;
    const armorColor =
      sp.bossKind === 'twin_heavy'
        ? 0x6b3e42
        : sp.bossKind === 'pirotechnikas'
          ? 0x6c6548
          : sp.bossKind === 'budelis'
            ? 0x5b646d
            : 0x84939c;

    const makeFlatMat = (hex: number) => {
      const m = new THREE.MeshLambertMaterial({ color: hex, flatShading: true });
      bodyMats.push(m);
      baseColors.push(hex);
      return m;
    };

    const pelvisGroup = new THREE.Group();
    pelvisGroup.rotation.order = 'YXZ';
    pelvisGroup.position.set(0, 0.74, 0);
    bodyPivot.add(pelvisGroup);

    const leftHipPivot = new THREE.Group();
    const leftKneePivot = new THREE.Group();
    const rightHipPivot = new THREE.Group();
    const rightKneePivot = new THREE.Group();

    const torsoGroup = new THREE.Group();
    torsoGroup.rotation.order = 'YXZ';
    torsoGroup.position.set(0, 0.78, 0);
    bodyPivot.add(torsoGroup);

    let chestMesh!: THREE.Mesh;
    const headGroup = new THREE.Group();
    const leftArmGroup = new THREE.Group();
    leftArmGroup.rotation.order = 'YXZ';
    const leftElbowPivot = new THREE.Group();
    const rightArmGroup = new THREE.Group();
    const rightElbowPivot = new THREE.Group();

    const gunGroup = new THREE.Group();
    gunGroup.position.set(0.045, -0.14, 0.07);
    gunGroup.rotation.x = Math.PI * 0.5;

    const muzzleAnchor = new THREE.Object3D();
    muzzleAnchor.name = 'muzzleAnchor';
    const ejectAnchor = new THREE.Object3D();
    ejectAnchor.name = 'ejectAnchor';

    const gunMat = sp.archetype === 'rusher' && !isBoss ? makeFlatMat(0x25282c) : makeMat(gunColor);

    if (sp.archetype === 'rusher' && !isBoss) {
      // SCULPTED FLAT-SHADED LOW-POLY RUSHER (Matched to turnaround reference)
      const rg = this.getRusherGeos();
      const rShirtMat = makeFlatMat(0xb63632);       // Weathered crimson tactical shirt
      const rShirtDarkMat = makeFlatMat(0x6e201f);   // Collar/cuff shadow crimson
      const rPantsMat = makeFlatMat(0x323532);       // Dark charcoal-olive cargo pants
      const rBootMat = makeFlatMat(0x1f2225);        // Dark combat boots & gloves
      const rHarnessMat = makeFlatMat(0x2c3034);     // Dark slate shoulder harness & belt
      const rHelmetMat = makeFlatMat(0x5f6872);      // Faceted dark charcoal helmet
      const rStrapMat = makeFlatMat(0x6e5842);       // Brown helmet goggle strap
      const rPouchMat = makeFlatMat(0x876e4e);       // Khaki-tan belt pouches
      const rGoggleRedMat = makeFlatMat(0xff3b30);   // Crimson-red tactical goggle lenses
      const rSkinMat = makeFlatMat(0xd19f80);        // Warm low-poly skin
      const rWrapMat = makeFlatMat(0x3b3835);        // Dark forearm wraps
      const rBladeMat = makeFlatMat(0x90969c);       // Weathered steel machete & knife blades
      const rHandleMat = makeFlatMat(0x6e543d);      // Brown wrapped grips

      // 1. Pelvis, Tactical Belt & Tan Utility Pouches
      const pelvisMesh = new THREE.Mesh(rg.pelvis, rPantsMat);
      pelvisMesh.position.set(0, -0.02, 0);
      const beltMesh = new THREE.Mesh(rg.belt, rHarnessMat);
      beltMesh.position.set(0, 0.065, 0);
      const buckleMesh = new THREE.Mesh(rg.buckle, rHelmetMat);
      buckleMesh.position.set(0, 0.065, 0.155);

      const pouchL = new THREE.Mesh(rg.pouch, rPouchMat);
      pouchL.position.set(0.20, 0.02, -0.02);
      const pouchR = new THREE.Mesh(rg.pouch, rPouchMat);
      pouchR.position.set(-0.20, 0.02, -0.02);
      const pouchBL = new THREE.Mesh(rg.pouch, rPouchMat);
      pouchBL.position.set(0.11, 0.02, -0.145);
      const pouchBR = new THREE.Mesh(rg.pouch, rPouchMat);
      pouchBR.position.set(-0.11, 0.02, -0.145);
      pelvisGroup.add(pelvisMesh, beltMesh, buckleMesh, pouchL, pouchR, pouchBL, pouchBR);

      // 2. Cargo Pants, Crimson Knee Pads & Combat Boots
      const buildRusherLeg = (hip: THREE.Group, knee: THREE.Group, sideSign: number) => {
        hip.position.set(sideSign * 0.12, -0.04, 0);
        const thigh = new THREE.Mesh(rg.thigh, rPantsMat);
        thigh.position.set(0, -0.175, 0);
        const pocket = new THREE.Mesh(rg.cargoPocket, rHarnessMat);
        pocket.position.set(sideSign * 0.088, -0.16, 0.01);

        knee.position.set(0, -0.35, 0);
        const shin = new THREE.Mesh(rg.shin, rPantsMat);
        shin.position.set(0, -0.15, 0);
        const kneePad = new THREE.Mesh(rg.kneePad, rShirtMat);
        kneePad.position.set(0, 0.01, 0.075);

        const bootAnkle = new THREE.Mesh(rg.bootAnkle, rBootMat);
        bootAnkle.position.set(0, -0.245, 0.005);
        const bootFoot = new THREE.Mesh(rg.bootFoot, rBootMat);
        bootFoot.position.set(0, -0.292, 0.048);
        const bootToe = new THREE.Mesh(rg.bootToe, rBootMat);
        bootToe.position.set(0, -0.295, 0.14);
        const bootSole = new THREE.Mesh(rg.bootSole, gunMat);
        bootSole.position.set(0, -0.32, 0.052);

        knee.add(shin, kneePad, bootAnkle, bootFoot, bootToe, bootSole);
        hip.add(thigh, pocket, knee);
      };
      buildRusherLeg(leftHipPivot, leftKneePivot, 1);
      buildRusherLeg(rightHipPivot, rightKneePivot, -1);
      pelvisGroup.add(leftHipPivot, rightHipPivot);

      // 3. Crimson Shirt Torso & Dark Tactical H-Harness
      const waistMesh = new THREE.Mesh(rg.waist, rShirtDarkMat);
      waistMesh.position.set(0, 0.095, 0);

      chestMesh = new THREE.Mesh(rg.chest, rShirtMat);
      chestMesh.position.set(0, 0.35, 0.005);

      const zipperMesh = new THREE.Mesh(rg.zipper, rHarnessMat);
      zipperMesh.position.set(0, 0.04, 0.172);
      const strapL = new THREE.Mesh(rg.harnessVert, rHarnessMat);
      strapL.position.set(0.135, 0.01, 0);
      const strapR = new THREE.Mesh(rg.harnessVert, rHarnessMat);
      strapR.position.set(-0.135, 0.01, 0);
      const chestBar = new THREE.Mesh(rg.harnessChestBar, rHarnessMat);
      chestBar.position.set(0, 0.03, 0.165);
      const chestClip = new THREE.Mesh(rg.harnessClip, rHelmetMat);
      chestClip.position.set(0, 0.03, 0.175);
      const backBarTop = new THREE.Mesh(rg.harnessBackBar, rHarnessMat);
      backBarTop.position.set(0, 0.07, -0.165);
      const backBarBot = new THREE.Mesh(rg.harnessBackBar, rHarnessMat);
      backBarBot.position.set(0, -0.11, -0.16);
      chestMesh.add(zipperMesh, strapL, strapR, chestBar, chestClip, backBarTop, backBarBot);

      const collarMesh = new THREE.Mesh(rg.collar, rShirtDarkMat);
      collarMesh.position.set(0, 0.56, 0);
      const rChestOutline = new THREE.Mesh(rg.chest, this.outlineMat);
      rChestOutline.scale.set(1.07, 1.04, 1.09);
      chestMesh.add(rChestOutline);
      outlineMeshes.push(rChestOutline);
      torsoGroup.add(waistMesh, chestMesh, collarMesh);

      // 4. Head, Faceted Dark Helmet, Brown Strap, Red Goggles & Half-Face Mask
      headGroup.position.set(0, 0.60, 0);
      const neckMesh = new THREE.Mesh(rg.neck, rSkinMat);
      neckMesh.position.set(0, 0.045, 0);
      const headMesh = new THREE.Mesh(rg.head, rSkinMat);
      headMesh.position.set(0, 0.20, 0.01);

      const helmetDome = new THREE.Mesh(rg.helmetDome, rHelmetMat);
      helmetDome.position.set(0, 0.23, -0.006);
      const rHelmOutline = new THREE.Mesh(rg.helmetDome, this.outlineMat);
      rHelmOutline.scale.set(1.07, 1.07, 1.07);
      helmetDome.add(rHelmOutline);
      outlineMeshes.push(rHelmOutline);
      const helmetSkirt = new THREE.Mesh(rg.helmetSkirt, rHelmetMat);
      helmetSkirt.position.set(0, 0.225, -0.012);
      const helmetStrap = new THREE.Mesh(rg.helmetStrap, rStrapMat);
      helmetStrap.position.set(0, 0.235, -0.01);

      const goggleFrame = new THREE.Mesh(rg.goggleFrame, rHarnessMat);
      goggleFrame.position.set(0, 0.215, 0.145);
      const goggleLens = new THREE.Mesh(rg.goggleLens, rGoggleRedMat);
      goggleLens.position.set(0, 0.215, 0.15);
      const gSideL = new THREE.Mesh(rg.goggleSide, rHarnessMat);
      gSideL.position.set(0.11, 0.215, 0.11);
      gSideL.rotation.y = 0.45;
      const gSideR = new THREE.Mesh(rg.goggleSide, rHarnessMat);
      gSideR.position.set(-0.11, 0.215, 0.11);
      gSideR.rotation.y = -0.45;

      const faceMask = new THREE.Mesh(rg.faceMask, rHarnessMat);
      faceMask.position.set(0, 0.125, 0.03);
      const maskJaw = new THREE.Mesh(rg.maskJaw, rBootMat);
      maskJaw.position.set(0, 0.125, 0.13);

      headGroup.add(
        neckMesh,
        headMesh,
        helmetDome,
        helmetSkirt,
        helmetStrap,
        goggleFrame,
        goggleLens,
        gSideL,
        gSideR,
        faceMask,
        maskJaw
      );
      torsoGroup.add(headGroup);

      // 5. Rolled Crimson Sleeves, Bare Elbows, Forearm Wraps, Fingerless Gloves & Dual Blades
      leftArmGroup.position.set(0.24, 0.51, 0.04);
      const lSleeve = new THREE.Mesh(rg.sleeveUpper, rShirtMat);
      lSleeve.position.set(0, -0.11, 0);
      const lCuff = new THREE.Mesh(rg.sleeveCuff, rShirtDarkMat);
      lCuff.position.set(0, -0.215, 0);
      const lBare = new THREE.Mesh(rg.bareArm, rSkinMat);
      lBare.position.set(0, -0.245, 0);
      leftElbowPivot.position.set(0, -0.27, 0);
      const lWrap = new THREE.Mesh(rg.forearmWrap, rWrapMat);
      lWrap.position.set(0, -0.12, 0);
      const lGlove = new THREE.Mesh(rg.glove, rBootMat);
      lGlove.position.set(0, -0.23, 0.01);
      const lFingers = new THREE.Mesh(rg.fingers, rSkinMat);
      lFingers.position.set(0, -0.27, 0.015);

      // Left-hand reverse-grip tactical combat knife
      const leftKnifeGroup = new THREE.Group();
      leftKnifeGroup.position.set(0.01, -0.26, 0.02);
      leftKnifeGroup.rotation.set(Math.PI * 0.48, 0.15, 0);
      const lkGrip = new THREE.Mesh(rg.knifeGrip, rHandleMat);
      const lkGuard = new THREE.Mesh(rg.knifeGuard, rHarnessMat);
      lkGuard.position.set(0, 0, -0.075);
      const lkBlade = new THREE.Mesh(rg.knifeBlade, rBladeMat);
      lkBlade.position.set(0, 0.006, -0.21);
      leftKnifeGroup.add(lkGrip, lkGuard, lkBlade);

      leftElbowPivot.add(lWrap, lGlove, lFingers, leftKnifeGroup);
      leftArmGroup.add(lSleeve, lCuff, lBare, leftElbowPivot);
      torsoGroup.add(leftArmGroup);

      rightArmGroup.position.set(-0.25, 0.51, 0.01);
      const rSleeve = new THREE.Mesh(rg.sleeveUpper, rShirtMat);
      rSleeve.position.set(0.025, -0.11, 0);
      rSleeve.rotation.z = 0.14;
      const rCuff = new THREE.Mesh(rg.sleeveCuff, rShirtDarkMat);
      rCuff.position.set(0.04, -0.215, 0);
      const rRibbon = new THREE.Mesh(rg.armRibbon, rShirtMat);
      rRibbon.position.set(-0.045, -0.20, -0.02);
      rRibbon.rotation.z = 0.45;
      const rBare = new THREE.Mesh(rg.bareArm, rSkinMat);
      rBare.position.set(0.05, -0.245, 0);
      rightElbowPivot.position.set(0.07, -0.25, 0);
      const rWrap = new THREE.Mesh(rg.forearmWrap, rWrapMat);
      rWrap.position.set(0.025, -0.12, 0);
      rWrap.rotation.z = 0.08;
      const rGlove = new THREE.Mesh(rg.glove, rBootMat);
      rGlove.position.set(0.045, -0.23, 0.02);
      const rFingers = new THREE.Mesh(rg.fingers, rSkinMat);
      rFingers.position.set(0.045, -0.27, 0.025);
      rightElbowPivot.add(rWrap, rGlove, rFingers);
      rightArmGroup.add(rSleeve, rCuff, rRibbon, rBare, rightElbowPivot);
      torsoGroup.add(rightArmGroup);

      // Right-hand heavy weathered machete in gunGroup
      gunGroup.position.set(0.045, -0.24, 0.04);
      const mGrip = new THREE.Mesh(rg.macheteGrip, rHandleMat);
      mGrip.position.set(0, -0.01, 0.0);
      const mGuard = new THREE.Mesh(rg.macheteGuard, rHarnessMat);
      mGuard.position.set(0, 0.0, 0.10);
      const mBlade = new THREE.Mesh(rg.macheteBlade, rBladeMat);
      mBlade.position.set(0, 0.02, 0.35);
      const mTip = new THREE.Mesh(rg.macheteTip, rStrapMat);
      mTip.position.set(0, 0.032, 0.59);
      mTip.rotation.x = -0.22;
      muzzleAnchor.position.set(0, 0.02, 0.64);
      ejectAnchor.position.set(-0.04, 0.02, 0.04);
      gunGroup.add(mGrip, mGuard, mBlade, mTip, muzzleAnchor, ejectAnchor);
    } else {
      const legMat = makeMat(pantsColor);
      const torsoMat = makeMat(jacketColor);
      const headMat = makeMat(skinColor);

      const pelvisMesh = new THREE.Mesh(this.pelvisGeo, legMat);
      pelvisMesh.position.set(0, -0.02, 0);
      const beltMesh = new THREE.Mesh(this.beltGeo, gunMat);
      beltMesh.position.set(0, 0.055, 0);
      pelvisGroup.add(pelvisMesh, beltMesh);

      leftHipPivot.position.set(0.115, -0.04, 0);
      const leftThigh = new THREE.Mesh(this.thighGeo, legMat);
      leftThigh.position.set(0, -0.18, 0);
      leftKneePivot.position.set(0, -0.35, 0);
      const leftShin = new THREE.Mesh(this.shinGeo, legMat);
      leftShin.position.set(0, -0.16, 0);
      const leftBoot = new THREE.Mesh(this.bootGeo, gunMat);
      leftBoot.position.set(0, -0.3, 0.045);
      leftKneePivot.add(leftShin, leftBoot);
      leftHipPivot.add(leftThigh, leftKneePivot);

      rightHipPivot.position.set(-0.115, -0.04, 0);
      const rightThigh = new THREE.Mesh(this.thighGeo, legMat);
      rightThigh.position.set(0, -0.18, 0);
      rightKneePivot.position.set(0, -0.35, 0);
      const rightShin = new THREE.Mesh(this.shinGeo, legMat);
      rightShin.position.set(0, -0.16, 0);
      const rightBoot = new THREE.Mesh(this.bootGeo, gunMat);
      rightBoot.position.set(0, -0.3, 0.045);
      rightKneePivot.add(rightShin, rightBoot);
      rightHipPivot.add(rightThigh, rightKneePivot);

      pelvisGroup.add(leftHipPivot, rightHipPivot);

      const waistMesh = new THREE.Mesh(this.waistGeo, torsoMat);
      waistMesh.position.set(0, 0.11, 0);
      chestMesh = new THREE.Mesh(this.chestGeo, torsoMat);
      chestMesh.position.set(0, 0.38, 0.01);
      const shoulderYokeMat = makeMat(
        sp.archetype === 'trooper' ? 0x76826d : sp.archetype === 'grenadier' ? 0x8d8658 : jacketColor
      );
      const shoulderYoke = new THREE.Mesh(this.shoulderYokeGeo, shoulderYokeMat);
      shoulderYoke.position.set(0, 0.52, 0);
      const yokeOutline = new THREE.Mesh(this.shoulderYokeGeo, this.outlineMat);
      yokeOutline.scale.set(1.06, 1.09, 1.09);
      shoulderYoke.add(yokeOutline);
      outlineMeshes.push(yokeOutline);
      const chestOutline = new THREE.Mesh(this.chestGeo, this.outlineMat);
      chestOutline.scale.set(1.06, 1.04, 1.08);
      chestMesh.add(chestOutline);
      outlineMeshes.push(chestOutline);
      const collarMesh = new THREE.Mesh(this.collarGeo, legMat);
      collarMesh.position.set(0, 0.59, 0);
      torsoGroup.add(waistMesh, chestMesh, shoulderYoke, collarMesh);

      headGroup.position.set(0, 0.62, 0);
      const neckMesh = new THREE.Mesh(this.neckGeo, headMat);
      neckMesh.position.set(0, 0.05, 0);
      const headMesh = new THREE.Mesh(this.headGeo, headMat);
      headMesh.position.set(0, 0.19, 0.01);
      const headOutline = new THREE.Mesh(this.headGeo, this.outlineMat);
      headOutline.scale.set(1.09, 1.08, 1.09);
      headMesh.add(headOutline);
      outlineMeshes.push(headOutline);
      headGroup.add(neckMesh, headMesh);
      if (!effectiveArmored && sp.archetype !== 'rusher') {
        const hairCap = new THREE.Mesh(this.hairCapGeo, gunMat);
        hairCap.position.set(0, 0.255, -0.01);
        headGroup.add(hairCap);
      }
      torsoGroup.add(headGroup);

      leftArmGroup.position.set(0.24, 0.51, 0.04);
      const leftUpperArm = new THREE.Mesh(this.upperArmGeo, torsoMat);
      leftUpperArm.position.set(0, -0.135, 0);
      leftElbowPivot.position.set(0, -0.27, 0);
      const leftForearm = new THREE.Mesh(this.forearmGeo, legMat);
      leftForearm.position.set(0, -0.13, 0);
      const leftHand = new THREE.Mesh(this.handGeo, gunMat);
      leftHand.position.set(0, -0.255, 0.01);
      leftElbowPivot.add(leftForearm, leftHand);
      leftArmGroup.add(leftUpperArm, leftElbowPivot);
      torsoGroup.add(leftArmGroup);

      rightArmGroup.position.set(sp.archetype === 'shield' ? -0.27 : -0.25, 0.51, 0.01);
      const rightUpperArm = new THREE.Mesh(this.upperArmGeo, torsoMat);
      rightUpperArm.position.set(0.03, -0.135, 0);
      rightUpperArm.rotation.z = 0.16;
      rightElbowPivot.position.set(0.07, -0.25, 0);
      const rightForearm = new THREE.Mesh(this.forearmGeo, legMat);
      rightForearm.position.set(0.025, -0.13, 0);
      rightForearm.rotation.z = 0.1;
      const rightHand = new THREE.Mesh(this.handGeo, gunMat);
      rightHand.position.set(0.045, -0.25, 0.02);
      rightElbowPivot.add(rightForearm, rightHand);
      rightArmGroup.add(rightUpperArm, rightElbowPivot);
      torsoGroup.add(rightArmGroup);

      if (sp.archetype === 'rusher') {
        const handleMesh = new THREE.Mesh(this.rusherHandleGeo, gunMat);
        handleMesh.position.set(0, -0.02, 0.02);
        const bladeMesh = new THREE.Mesh(this.rusherBladeGeo, gunMat);
        bladeMesh.position.set(0, 0.02, 0.24);
        muzzleAnchor.position.set(0, 0.02, 0.42);
        ejectAnchor.position.set(-0.04, 0.02, 0.04);
        gunGroup.add(handleMesh, bladeMesh, muzzleAnchor, ejectAnchor);
      } else if (sp.archetype === 'grenadier') {
        const stockMesh = new THREE.Mesh(this.launcherStockGeo, gunMat);
        stockMesh.position.set(0, -0.02, -0.15);
        const bodyMesh = new THREE.Mesh(this.launcherBodyGeo, gunMat);
        bodyMesh.position.set(0, 0.01, 0.04);
        const drumMesh = new THREE.Mesh(this.launcherDrumGeo, gunMat);
        drumMesh.position.set(0, -0.015, 0.14);
        const barrelMesh = new THREE.Mesh(this.launcherBarrelGeo, gunMat);
        barrelMesh.position.set(0, 0.025, 0.32);
        muzzleAnchor.position.set(0, 0.025, 0.48);
        ejectAnchor.position.set(-0.05, 0.03, 0.05);
        gunGroup.add(stockMesh, bodyMesh, drumMesh, barrelMesh, muzzleAnchor, ejectAnchor);
      } else if (sp.weapon === 'rifle') {
        const stockMesh = new THREE.Mesh(this.rifleStockGeo, gunMat);
        stockMesh.position.set(0, -0.015, -0.17);
        const receiverMesh = new THREE.Mesh(this.rifleReceiverGeo, gunMat);
        receiverMesh.position.set(0, 0.015, 0.04);
        const handguardMesh = new THREE.Mesh(this.rifleHandguardGeo, gunMat);
        handguardMesh.position.set(0, 0.015, 0.25);
        const barrelMesh = new THREE.Mesh(this.rifleBarrelGeo, gunMat);
        barrelMesh.position.set(0, 0.026, 0.47);
        const magMesh = new THREE.Mesh(this.rifleMagGeo, gunMat);
        magMesh.position.set(0, -0.095, 0.12);
        magMesh.rotation.x = 0.22;
        muzzleAnchor.position.set(0, 0.026, 0.65);
        ejectAnchor.position.set(-0.05, 0.03, 0.06);
        gunGroup.add(
          stockMesh,
          receiverMesh,
          handguardMesh,
          barrelMesh,
          magMesh,
          muzzleAnchor,
          ejectAnchor
        );
      } else {
        const gripMesh = new THREE.Mesh(this.pistolGripGeo, gunMat);
        gripMesh.position.set(0, -0.06, -0.03);
        gripMesh.rotation.x = -0.22;
        const receiverMesh = new THREE.Mesh(this.pistolReceiverGeo, gunMat);
        receiverMesh.position.set(0, 0.015, 0.06);
        const barrelMesh = new THREE.Mesh(this.pistolBarrelGeo, gunMat);
        barrelMesh.position.set(0, 0.025, 0.22);
        muzzleAnchor.position.set(0, 0.025, 0.31);
        ejectAnchor.position.set(-0.042, 0.03, 0.05);
        gunGroup.add(gripMesh, receiverMesh, barrelMesh, muzzleAnchor, ejectAnchor);
      }
    }

    const muzzleFlashMesh = new THREE.Mesh(this.flashGeo, this.flashMat);
    muzzleFlashMesh.position.set(0, 0, 0.06);
    muzzleFlashMesh.visible = false;
    muzzleAnchor.add(muzzleFlashMesh);

    const aimGlintMesh = new THREE.Mesh(this.glintGeo, this.glintMat);
    aimGlintMesh.position.set(0, 0, 0.04);
    aimGlintMesh.visible = false;
    muzzleAnchor.add(aimGlintMesh);

    rightElbowPivot.add(gunGroup);

    const iceOverlay = new THREE.Mesh(this.iceCrustGeo, this.iceMat);
    iceOverlay.position.set(0, 0.45, 0);
    iceOverlay.visible = false;
    torsoGroup.add(iceOverlay);

    if (sp.archetype === 'rusher') {
      // Sculpted rusher helmet, goggles, mask, harness & dual blades already built above
    } else if (sp.archetype === 'heavy') {
      const packMesh = new THREE.Mesh(
        this.heavyPackGeo,
        makeMat(sp.bossKind === 'budelis' ? 0x1a1e24 : 0x23292d)
      );
      packMesh.position.set(0, 0.35, -0.25);
      torsoGroup.add(packMesh);
    } else if (sp.archetype === 'grenadier') {
      const packColor =
        sp.bossKind === 'pirotechnikas'
          ? 0xf5a824
          : sp.bossKind === 'twin_grenadier'
            ? 0xd6892f
            : 0xe4b844;
      const packMesh = new THREE.Mesh(this.grenadierPackGeo, makeMat(packColor));
      if (sp.bossKind === 'pirotechnikas') {
        packMesh.scale.set(1.5, 1.48, 1.6);
        packMesh.position.set(0, 0.36, -0.28);
      } else {
        packMesh.scale.set(1.18, 1.15, 1.18);
        packMesh.position.set(0, 0.35, -0.25);
      }
      torsoGroup.add(packMesh);
    } else if (sp.archetype === 'trooper') {
      const helmetMesh = new THREE.Mesh(this.helmetGeo, makeMat(0x7c8a72));
      helmetMesh.position.set(0, 0.24, 0);
      headGroup.add(helmetMesh);
    }

    let leaderBeaconMat: THREE.MeshBasicMaterial | null = null;
    if (isLeader) {
      const antennaMesh = new THREE.Mesh(this.leaderAntennaGeo, gunMat);
      antennaMesh.position.set(0.24, 0.72, -0.06);
      torsoGroup.add(antennaMesh);
      leaderBeaconMat = new THREE.MeshBasicMaterial({ color: 0xffd54a });
      const beaconMesh = new THREE.Mesh(this.leaderBeaconGeo, leaderBeaconMat);
      beaconMesh.position.set(0.24, 1.08, -0.06);
      torsoGroup.add(beaconMesh);
    }

    let shieldGroup: THREE.Group | null = null;
    let shieldMat: THREE.MeshLambertMaterial | null = null;
    let bossTelegraphMesh: THREE.Mesh | null = null;
    let bossTelegraphMat: THREE.MeshBasicMaterial | null = null;
    if (sp.archetype === 'shield') {
      shieldGroup = new THREE.Group();
      shieldGroup.position.set(0.1, 0.42, 0.44);
      shieldMat = new THREE.MeshLambertMaterial({
        color: sp.bossKind === 'taranas' ? 0x2b2226 : 0x22272d
      });
      const shieldBody = new THREE.Mesh(this.shieldGeo, shieldMat);
      const shieldSlit = new THREE.Mesh(
        this.shieldSlitGeo,
        makeMat(sp.bossKind === 'taranas' ? 0xff6c42 : 0xa4b8c4)
      );
      shieldSlit.position.set(0, 0.36, 0);
      shieldGroup.add(shieldBody, shieldSlit);
      if (sp.bossKind === 'taranas') {
        shieldGroup.scale.set(1.42, 1.24, 1.35);
        bossTelegraphMat = new THREE.MeshBasicMaterial({
          color: 0xff3028,
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
          side: THREE.DoubleSide
        });
        bossTelegraphMesh = new THREE.Mesh(this.chargeStripGeo, bossTelegraphMat);
        bossTelegraphMesh.visible = false;
        this.group.add(bossTelegraphMesh);
      }
      torsoGroup.add(shieldGroup);
    }

    let armor: ArmorPlates | null = null;
    let bossCrestMesh: THREE.Mesh | null = null;
    let bossPauldronMesh: THREE.Mesh | null = null;
    if (effectiveArmored) {
      const armorMat = makeMat(armorColor);
      const chest = new THREE.Mesh(this.chestPlateGeo, armorMat);
      chest.position.set(0, 0.36, 0.01);
      torsoGroup.add(chest);

      const leftShoulder = new THREE.Mesh(this.shoulderPlateGeo, armorMat);
      leftShoulder.position.set(0.3, 0.52, 0);
      torsoGroup.add(leftShoulder);

      const rightShoulder = new THREE.Mesh(this.shoulderPlateGeo, armorMat);
      rightShoulder.position.set(-0.3, 0.52, 0);
      torsoGroup.add(rightShoulder);

      const helmet = new THREE.Mesh(this.helmetGeo, armorMat);
      helmet.position.set(0, 0.24, 0);
      headGroup.add(helmet);

      if (sp.bossKind === 'budelis') {
        bossPauldronMesh = new THREE.Mesh(this.bossPauldronGeo, armorMat);
        bossPauldronMesh.position.set(0, 0.56, 0);
        torsoGroup.add(bossPauldronMesh);

        bossCrestMesh = new THREE.Mesh(this.bossCrestGeo, makeMat(0x8e332c));
        bossCrestMesh.position.set(0, 0.36, 0);
        headGroup.add(bossCrestMesh);
      }

      const baseArmorCap = Math.max(40, settings?.heavyArmorCapacity ?? DEFAULT_SETTINGS.heavyArmorCapacity);
      const armorCap =
        sp.bossKind === 'budelis'
          ? Math.round(baseArmorCap * 2.2)
          : sp.bossKind === 'twin_heavy'
            ? Math.round(baseArmorCap * 1.15)
            : sp.bossKind === 'pirotechnikas'
              ? Math.round(baseArmorCap * 0.9)
              : baseArmorCap;
      const chestHp = Math.round(armorCap * 0.4);
      const helmetHp = Math.round(armorCap * 0.24);
      const leftHp = Math.round(armorCap * 0.18);
      const rightHp = Math.max(1, armorCap - chestHp - helmetHp - leftHp);
      armor = {
        helmet,
        chest,
        leftShoulder,
        rightShoulder,
        helmetHp,
        chestHp,
        leftHp,
        rightHp,
        capacityApplied: armorCap
      };
    }

    let laserMesh: THREE.Mesh | null = null;
    let laserMat: THREE.MeshBasicMaterial | null = null;
    if (sp.archetype === 'heavy') {
      laserMat = new THREE.MeshBasicMaterial({
        color: 0xff3830,
        transparent: true,
        opacity: 0.78,
        depthWrite: false
      });
      laserMesh = new THREE.Mesh(this.laserGeo, laserMat);
      laserMesh.visible = false;
      this.group.add(laserMesh);
    }

    // Grounded full-height invisible shadow caster (feet to head, 1 draw call, zero floating torso gap)
    const shadowCasterMesh = new THREE.Mesh(this.shadowCasterGeo, this.shadowCasterMat);
    shadowCasterMesh.position.set(0, 0.81, 0);
    shadowCasterMesh.castShadow = true;
    bodyPivot.add(shadowCasterMesh);
    this.group.add(root);

    const actLevel = Math.max(1, sp.actIndex ?? 1);
    const threatExcess = Math.max(0, this.threatLevel - 1.0);
    const threatHpMul = isBoss
      ? 1 + threatExcess * 0.28
      : sp.archetype === 'heavy' || sp.archetype === 'shield' || sp.archetype === 'grenadier'
        ? 1 + threatExcess * 0.24
        : 1 + threatExcess * 0.12;
    const hpActMul = (1 + (actLevel - 1) * 0.18) * threatHpMul;
    const damageMul = 1 + (actLevel - 1) * 0.08 + Math.min(0.45, threatExcess * 0.06);
    const rawBaseHp =
      sp.bossKind === 'taranas'
        ? 780
        : sp.bossKind === 'twin_heavy'
          ? 460
          : sp.bossKind === 'twin_grenadier'
            ? 420
            : sp.bossKind === 'pirotechnikas'
              ? 1150
              : sp.bossKind === 'budelis'
                ? 1750
                : isLeader
                  ? 110
                  : sp.archetype === 'heavy'
                    ? 165
                    : sp.archetype === 'shield'
                      ? 115
                      : sp.archetype === 'grenadier'
                        ? 92
                        : sp.archetype === 'rusher'
                          ? Math.max(1, Math.round(settings?.rusherHp ?? DEFAULT_SETTINGS.rusherHp))
                          : 58;
    const baseHp = Math.round(rawBaseHp * hpActMul);
    const baseCourage =
      (isBoss || sp.archetype === 'heavy' || sp.archetype === 'shield'
        ? 1.25
        : sp.archetype === 'rusher'
          ? 1.18
          : isLeader
            ? 1.1
            : 0.88) +
      ((id % 5) - 2) * 0.06;
    const maxAmmo =
      sp.bossKind === 'budelis'
        ? 40
        : sp.bossKind === 'twin_heavy'
          ? 24
          : sp.bossKind === 'taranas'
            ? 12
            : sp.archetype === 'heavy'
              ? 15
              : sp.archetype === 'shield'
                ? 8
                : sp.weapon === 'rifle'
                  ? 10
                  : 6;
    const aimTelegraphDuration = this.getTelegraphDuration(
      sp.archetype,
      'support',
      settings,
      sp.bossKind,
      false
    );
    const flankSign = id % 2 === 0 ? 1 : -1;
    const rusherFlankOffset = flankSign * (2.2 + ((id * 1.37) % 1) * 2.6);
    const collisionRadius = isBoss ? 0.62 : sp.archetype === 'shield' ? 0.48 : 0.44;

    return {
      id,
      alive: true,
      collapsing: false,
      collapseProgress: 0,
      corpseFade: 0,
      corpseFadeDuration: 20,
      deathWave: 1,
      corpseDecomposed: false,
      corpseDecomposeProgress: 0,
      fallYaw: 0,
      ragdollMode: 'crumple',
      ragdollVelX: 0,
      ragdollVelZ: 0,
      ragdollPelvisY: 0,
      ragdollPelvisVelY: 0,
      ragdollPitch: 0,
      ragdollPitchVel: 0,
      ragdollPitchTarget: 1.48,
      ragdollRoll: 0,
      ragdollRollVel: 0,
      ragdollRollTarget: 0,
      ragdollYawVel: 0,
      ragdollHitGround: false,
      ragdollSettled: true,
      ragdollTimer: 0,
      ragdollLimbSeeds: [0, 0, 0, 0, 0, 0],
      x: sp.x,
      z: sp.z,
      vx: 0,
      vz: 0,
      yaw: sp.yaw,
      hp: baseHp,
      maxHp: baseHp,
      armored: effectiveArmored,
      archetype: sp.archetype,
      weapon: sp.weapon,
      subArea: sp.subArea,
      bossKind: sp.bossKind,
      isSquadLeader: isLeader,
      bossPhase: 1,
      bossEnraged: false,
      bossAbilityTimer:
        sp.bossKind === 'taranas' ? 3.0 : sp.bossKind === 'budelis' ? 2.2 : 1.5,
      bossSubState: 'none',
      bossSubTimer: 0,
      bossDirX: Math.sin(sp.yaw),
      bossDirZ: Math.cos(sp.yaw),
      bossTargetX: sp.x,
      bossTargetZ: sp.z,
      bossSweepStartYaw: sp.yaw,
      bossSweepEndYaw: sp.yaw,
      bossSweepProgress: 0,
      bossSweepShotAccum: 0,
      bossChargeHitPlayer: false,
      bossShieldBroken: false,
      bossSmokeCount: 0,
      bossFinalKneel: false,
      collisionRadius,
      damageMul,
      staggerTimer: 0,
      stumbleVelX: 0,
      stumbleVelZ: 0,
      flinchTwist: 0,
      flinchHunch: 0,
      shoulderKick: 0,
      freezeTimer: 0,
      hitFlashTimer: 0,
      muzzleFlashTimer: 0,
      finishable: false,
      finishableTimer: 0,
      executionLocked: false,
      shieldStaggerTimer: 0,
      meleeWindupTimer: 0,
      meleeCooldown: 0,
      meleeLungeTimer: 0,
      meleeLungeDirX: 0,
      meleeLungeDirZ: 1,
      meleeLungeHitDone: false,
      heavyLockedAimYaw: sp.yaw,
      heavyAimLocked: false,
      shieldHeat: 0,
      shieldHitDelay: 0,
      shieldOverheated: false,
      shieldRestTimer: 0,
      shieldRecoil: 0,
      shieldHeatFrac: 0,
      shieldSmokeAccum: 0,
      rusherFlankOffset,
      grenadeCooldown: sp.bossKind === 'pirotechnikas' ? 1.8 : 1.4 + (id % 3) * 0.6,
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
      flankSign,
      avoidTimer: 0,
      avoidSign: flankSign,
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
      pelvisGroup,
      leftHipPivot,
      leftKneePivot,
      rightHipPivot,
      rightKneePivot,
      torsoGroup,
      chestMesh,
      headGroup,
      rightArmGroup,
      rightElbowPivot,
      leftArmGroup,
      leftElbowPivot,
      gunGroup,
      muzzleAnchor,
      ejectAnchor,
      muzzleFlashMesh,
      aimGlintMesh,
      laserMesh,
      laserMat,
      shieldGroup,
      shieldMat,
      bossTelegraphMesh,
      bossTelegraphMat,
      leaderBeaconMat,
      bossCrestMesh,
      bossPauldronMesh,
      iceOverlay,
      shadowMesh,
      shadowCasterMesh,
      armor,
      bodyMats,
      baseColors,
      outlineMeshes
    };
  }

  private tryTriggerCallout(
    e: EnemyUnit,
    category: CalloutCategory,
    requireOnScreen = true
  ): void {
    if (!e.alive || e.freezeTimer > 0 || e.finishable) return;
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
    const count = this.raycastEnemiesPiercing(
      ox,
      oz,
      dx,
      dz,
      maxHighDist,
      lowHit,
      1,
      this.pierceScratch
    );
    if (count <= 0) return null;
    const h = this.pierceScratch[0];
    return {
      enemy: h.enemy,
      dist: h.dist,
      hitX: h.hitX,
      hitY: h.hitY,
      hitZ: h.hitZ
    };
  }

  raycastEnemiesPiercing(
    ox: number,
    oz: number,
    dx: number,
    dz: number,
    maxHighDist: number,
    lowHit: RaycastHit | null,
    maxHits: number,
    out: EnemyRayHit[]
  ): number {
    let count = 0;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      const radius = e.bossKind ? 0.74 : 0.52;
      const fx = e.x - ox;
      const fz = e.z - oz;
      const proj = fx * dx + fz * dz;
      if (proj < 0 || proj > maxHighDist) continue;
      const perpSq = fx * fx + fz * fz - proj * proj;
      if (perpSq > radius * radius) continue;
      const hitDist = Math.max(0.1, proj - Math.sqrt(radius * radius - perpSq));
      if (hitDist >= maxHighDist) continue;

      // Ducked/crouched enemies behind low cover are shielded by that low cover;
      // upright/peeking enemies behind low cover are exposed above it and take hits cleanly!
      const enemyDucked = e.crouchAmount >= 0.55;
      if (enemyDucked && lowHit !== null && lowHit.dist < hitDist) {
        continue;
      }

      if (count >= maxHits && hitDist >= out[maxHits - 1].dist) {
        continue;
      }

      const lowInFront = lowHit !== null && lowHit.dist < hitDist;
      const hitY = e.crouchAmount >= 0.55 ? 0.82 : lowInFront ? 1.34 : 1.16;
      const hitX = ox + dx * hitDist;
      const hitZ = oz + dz * hitDist;

      let insertIdx = count < maxHits ? count : maxHits - 1;
      if (count < maxHits) count++;
      while (insertIdx > 0 && out[insertIdx - 1].dist > hitDist) {
        const prev = out[insertIdx - 1];
        if (!out[insertIdx]) {
          out[insertIdx] = {
            enemy: prev.enemy,
            dist: prev.dist,
            hitX: prev.hitX,
            hitY: prev.hitY,
            hitZ: prev.hitZ
          };
        } else {
          out[insertIdx].enemy = prev.enemy;
          out[insertIdx].dist = prev.dist;
          out[insertIdx].hitX = prev.hitX;
          out[insertIdx].hitY = prev.hitY;
          out[insertIdx].hitZ = prev.hitZ;
        }
        insertIdx--;
      }
      if (!out[insertIdx]) {
        out[insertIdx] = { enemy: e, dist: hitDist, hitX, hitY, hitZ };
      } else {
        out[insertIdx].enemy = e;
        out[insertIdx].dist = hitDist;
        out[insertIdx].hitX = hitX;
        out[insertIdx].hitY = hitY;
        out[insertIdx].hitZ = hitZ;
      }
    }

    return count;
  }

  freezeInRadius(cx: number, cz: number, radius: number, fx: FxPoolManager): void {
    const rSq = radius * radius;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive || e.bossFinalKneel) continue;
      const dx = e.x - cx;
      const dz = e.z - cz;
      if (dx * dx + dz * dz <= rSq) {
        e.freezeTimer = e.bossKind ? 1.6 : 5.5;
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
    e.aimTelegraphDuration = this.getTelegraphDuration(
      e.archetype,
      e.squadRole,
      undefined,
      e.bossKind,
      e.bossEnraged
    );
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
    const allowCover = this.getLivingCount() > 3;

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
      if (
        e.archetype === 'rusher' ||
        e.archetype === 'shield' ||
        e.archetype === 'heavy' ||
        e.bossKind === 'pirotechnikas' ||
        (e.bossKind === 'twin_grenadier' && e.bossEnraged) ||
        e.finishable
      ) {
        continue;
      }
      const wasSuppressed = e.suppression > 0.25;
      const effCourage = e.baseCourage * courageSetting;
      const spike = 1.1 + Math.random() * 0.4;
      e.suppression = Math.min(1.6, Math.max(e.suppression, spike));
      e.morale = Math.max(0.05, e.morale - 0.09 / effCourage);
      e.hasAimLock = false;
      e.heavyAimLocked = false;
      e.aimGlintActive = false;
      e.burstLeft = 0;
      e.aimTelegraphDuration = this.getTelegraphDuration(
        e.archetype,
        e.squadRole,
        settings,
        e.bossKind,
        e.bossEnraged
      );
      e.aimTelegraphTimer = e.aimTelegraphDuration;

      if (allowCover && e.archetype !== 'grenadier') {
        if (e.coverColliderId >= 0 && Math.hypot(e.coverSpotX - e.x, e.coverSpotZ - e.z) < 3.6) {
          e.aiState = 'cover_duck';
          e.stateTimer = Math.max(e.stateTimer, e.suppression);
        } else if (e.coverColliderId < 0 || e.aiState === 'cover_peek' || e.aiState === 'flank') {
          e.aiState = 'seek_cover';
          e.hasOpenBoundPoint = false;
          e.aiThinkTimer = 0;
        }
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
        if (
          !e.bossKind &&
          e.archetype !== 'rusher' &&
          e.archetype !== 'shield' &&
          e.archetype !== 'heavy' &&
          !e.finishable
        ) {
          const effCourage = e.baseCourage * courageSetting;
          e.morale = Math.max(0.05, e.morale - 0.24 / effCourage);
          e.suppression = Math.min(1.6, e.suppression + 0.3 / Math.max(0.5, effCourage));
          e.aiThinkTimer = Math.min(e.aiThinkTimer, 0.08);
        }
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

  private shatterBudelisArmor(e: EnemyUnit, shatterAll: boolean, fx: FxPoolManager): void {
    const a = e.armor;
    if (a) {
      if (a.leftHp > 0) {
        a.leftHp = 0;
        a.leftShoulder.visible = false;
        fx.spawnShardBurst(e.x, 1.45, e.z, -1, 0.2, 10, 0x758086, 1.3);
      }
      if (a.rightHp > 0) {
        a.rightHp = 0;
        a.rightShoulder.visible = false;
        fx.spawnShardBurst(e.x, 1.45, e.z, 1, 0.2, 10, 0x758086, 1.3);
      }
      if (shatterAll) {
        if (a.chestHp > 0) {
          a.chestHp = 0;
          a.chest.visible = false;
          fx.spawnShardBurst(e.x, 1.25, e.z, 0, 1, 14, 0xff8c42, 1.4);
        }
        if (a.helmetHp > 0) {
          a.helmetHp = 0;
          a.helmet.visible = false;
          fx.spawnShardBurst(e.x, 1.85, e.z, 0, -1, 10, 0x758086, 1.3);
        }
      }
    }
    if (e.bossPauldronMesh && e.bossPauldronMesh.visible) {
      e.bossPauldronMesh.visible = false;
      fx.spawnShardBurst(e.x, 1.55, e.z, 0, 1, 10, 0x758086, 1.25);
    }
    if (shatterAll && e.bossCrestMesh && e.bossCrestMesh.visible) {
      e.bossCrestMesh.visible = false;
    }
    fx.spawnBlastRing(e.x, e.z, shatterAll ? 3.4 : 2.6, shatterAll ? 0xff4e24 : 0xf2a64d, 0.45);
  }

  private enforceBudelisFinalKneel(e: EnemyUnit, fx: FxPoolManager): boolean {
    if (e.bossKind !== 'budelis') return false;
    const kneelHp = Math.max(1, Math.round(e.maxHp * 0.05));
    if (e.bossFinalKneel) {
      e.hp = Math.max(1, e.hp);
      return true;
    }
    if (e.hp <= kneelHp) {
      e.bossPhase = 3;
      this.shatterBudelisArmor(e, true, fx);
      e.hp = kneelHp;
      e.bossFinalKneel = true;
      e.finishable = true;
      e.finishableTimer = 99;
      e.bossSubState = 'none';
      e.bossSubTimer = 0;
      e.heavyAimLocked = false;
      e.burstLeft = 0;
      e.vx = 0;
      e.vz = 0;
      e.aimGlintActive = false;
      e.aimGlintMesh.visible = false;
      if (e.laserMesh) e.laserMesh.visible = false;
      fx.spawnBlastRing(e.x, e.z, 3.2, 0xff9a3c, 0.55);
      this.callbacks.onBossBanner?.('ROTUŠĖS BUDELIS BROKEN · PRESS [E] TO EXECUTE!', 5.0);
      return true;
    }
    return false;
  }

  clearNonBossLiving(fx: FxPoolManager): void {
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive || e.bossKind) continue;
      e.hp = 0;
      this.finalizeEnemyDeath(e, true);
      fx.spawnShardBurst(e.x, 1.0, e.z, 0, 1, 8, 0x8a959c, 1.1);
    }
  }

  private finalizeEnemyDeath(
    e: EnemyUnit,
    suppressCallback = false,
    impulse?: { dirX: number; dirZ: number; force: number; twistSign?: number }
  ): void {
    e.alive = false;
    e.shadowCasterMesh.castShadow = false;
    e.shadowCasterMesh.visible = false;
    e.finishable = false;
    e.finishableTimer = 0;
    e.executionLocked = false;
    e.bossFinalKneel = false;
    e.bossSubState = 'none';
    e.bossSubTimer = 0;
    e.shieldStaggerTimer = 0;
    e.shieldHeat = 0;
    e.shieldHitDelay = 0;
    e.shieldOverheated = false;
    e.shieldRestTimer = 0;
    e.shieldRecoil = 0;
    e.shieldHeatFrac = 0;
    e.shieldSmokeAccum = 0;
    if (e.shieldMat) {
      e.shieldMat.emissive.setHex(0x000000);
    }
    if (e.bossTelegraphMesh) {
      e.bossTelegraphMesh.visible = false;
    }
    e.meleeWindupTimer = 0;
    e.meleeLungeTimer = 0;
    e.meleeLungeHitDone = false;
    e.heavyAimLocked = false;
    e.collapsing = true;
    e.collapseProgress = 0;
    e.corpseFade = 0;
    e.corpseFadeDuration = 5.0 + Math.random() * 3.0;
    e.deathWave = this.currentWave;
    e.corpseDecomposed = false;
    e.corpseDecomposeProgress = 0;

    // Physics-driven ragdoll death setup (varied crumple vs restrained directional knockback)
    const dirX = impulse ? impulse.dirX : Math.sin(e.fallYaw);
    const dirZ = impulse ? impulse.dirZ : Math.cos(e.fallYaw);
    const force = impulse ? impulse.force : 0.7;
    const twistSign = impulse?.twistSign ?? (Math.random() < 0.5 ? 1 : -1);
    const isHeavyBody = e.archetype === 'heavy' || e.archetype === 'shield' || Boolean(e.bossKind);
    const massInv = isHeavyBody ? 0.45 : 1.0;

    // Determine whether the hit crumples them in place, knocks them back along shot vector, or collapses sideways
    const facingDot = Math.sin(e.yaw) * dirX + Math.cos(e.yaw) * dirZ;
    const modeRoll = Math.random();
    if (force < 1.05 && modeRoll < 0.52) {
      e.ragdollMode = 'crumple';
    } else if (modeRoll < 0.78 || force >= 1.45) {
      e.ragdollMode = 'knockback';
    } else {
      e.ragdollMode = 'side';
    }

    // Restrained, grounded knockback velocity (feels like heavy recoil impact, not flying across the plaza)
    const slideSpd =
      e.ragdollMode === 'crumple'
        ? (0.45 + Math.random() * 0.55) * massInv
        : Math.min(4.2, (1.2 + force * 1.15 + Math.random() * 0.65) * massInv);
    e.ragdollVelX = dirX * slideSpd + (Math.random() - 0.5) * 0.45;
    e.ragdollVelZ = dirZ * slideSpd + (Math.random() - 0.5) * 0.45;
    e.ragdollPelvisY = 0;
    e.ragdollPelvisVelY = e.ragdollMode === 'crumple' ? -1.4 : 0.45 + Math.min(1.1, force * 0.35) * massInv;

    // Align fall direction naturally with shot impact + random asymmetry
    const shotYaw = Math.atan2(dirX, dirZ);
    e.fallYaw = e.ragdollMode === 'crumple' ? e.yaw + (Math.random() - 0.5) * 0.6 : shotYaw + (Math.random() - 0.5) * 0.45;
    e.ragdollPitch = 0;
    e.ragdollRoll = 0;
    e.ragdollHitGround = false;
    e.ragdollSettled = false;
    e.ragdollTimer = 0;

    if (e.ragdollMode === 'crumple') {
      // Knees buckle & torso slumps forward or slightly back
      const fallFwd = facingDot >= -0.15 ? 1 : -1;
      e.ragdollPitchTarget = fallFwd * (1.36 + Math.random() * 0.14);
      e.ragdollPitchVel = fallFwd * (1.2 + Math.random() * 0.9);
      e.ragdollRollTarget = twistSign * (0.28 + Math.random() * 0.45);
      e.ragdollRollVel = twistSign * (0.8 + Math.random() * 0.7);
      e.ragdollYawVel = twistSign * (0.6 + Math.random() * 0.9);
    } else if (e.ragdollMode === 'side') {
      e.ragdollPitchTarget = (Math.random() < 0.5 ? 1 : -1) * (0.55 + Math.random() * 0.35);
      e.ragdollPitchVel = e.ragdollPitchTarget * 2.2;
      e.ragdollRollTarget = twistSign * (1.42 + Math.random() * 0.12);
      e.ragdollRollVel = twistSign * (2.6 + Math.random() * 1.4);
      e.ragdollYawVel = twistSign * (1.2 + Math.random() * 1.4);
    } else {
      // Knocked backward/forward along shot vector
      e.ragdollPitchTarget = 1.46 + Math.random() * 0.08;
      e.ragdollPitchVel = (2.8 + Math.min(2.4, force * 1.1)) * massInv;
      e.ragdollRollTarget = twistSign * (0.18 + Math.random() * 0.38);
      e.ragdollRollVel = twistSign * (1.0 + Math.random() * 0.9);
      e.ragdollYawVel = twistSign * (1.5 + Math.random() * 1.6) * massInv;
    }

    e.ragdollLimbSeeds = [
      (Math.random() - 0.5) * 2,
      (Math.random() - 0.5) * 2,
      (Math.random() - 0.5) * 2,
      (Math.random() - 0.5) * 2,
      (Math.random() - 0.5) * 2,
      (Math.random() - 0.5) * 2
    ];
    e.iceOverlay.visible = false;
    e.muzzleFlashTimer = 0;
    e.muzzleFlashMesh.visible = false;
    e.aimGlintActive = false;
    e.aimGlintMesh.visible = false;
    if (e.laserMesh) e.laserMesh.visible = false;
    e.reloading = false;
    e.sprinting = false;
    e.planted = false;
    e.vx = 0;
    e.vz = 0;
    e.telegraphLean = 0;
    e.headGroup.rotation.set(0, 0, 0);
    e.chestMesh.scale.set(1, 1, 1);
    for (let m = 0; m < e.outlineMeshes.length; m++) {
      e.outlineMeshes[m].visible = false;
    }
    for (let m = 0; m < e.bodyMats.length; m++) {
      e.bodyMats[m].color.setHex(e.baseColors[m]);
      e.bodyMats[m].emissive.setHex(0x000000);
    }

    if (!suppressCallback) {
      if (e.bossKind === 'twin_heavy' || e.bossKind === 'twin_grenadier') {
        for (let i = 0; i < this.enemies.length; i++) {
          const o = this.enemies[i];
          if (
            o.alive &&
            o.id !== e.id &&
            (o.bossKind === 'twin_heavy' || o.bossKind === 'twin_grenadier')
          ) {
            o.bossEnraged = true;
            o.bossPhase = 2;
            o.suppression = 0;
            o.fireCooldown = Math.min(o.fireCooldown, 0.2);
            o.grenadeCooldown = Math.min(o.grenadeCooldown, 0.45);
            this.callbacks.onBossBanner?.('DVYNIAI · SURVIVOR ENRAGED!', 3.2);
          }
        }
      }
      this.callbacks.onEnemyKilled?.(e);
    }
  }

  findFinisherTarget(
    playerX: number,
    playerZ: number,
    maxRange = 4.0
  ): { id: number; x: number; z: number; isElite: boolean } | null {
    let best: EnemyUnit | null = null;
    let bestDistSq = Infinity;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive || !e.finishable) continue;
      const effRange = e.bossKind ? Math.max(maxRange, 4.6) : maxRange;
      const dx = e.x - playerX;
      const dz = e.z - playerZ;
      const dSq = dx * dx + dz * dz;
      if (dSq <= effRange * effRange && dSq < bestDistSq) {
        bestDistSq = dSq;
        best = e;
      }
    }
    if (!best) return null;
    return {
      id: best.id,
      x: best.x,
      z: best.z,
      isElite: isEliteArchetype(best.archetype)
    };
  }

  setExecutionLock(enemyId: number, locked: boolean): void {
    const e = enemyId >= 0 && enemyId < this.enemies.length ? this.enemies[enemyId] : null;
    if (!e || !e.alive) return;
    e.executionLocked = locked;
    if (locked) {
      e.vx = 0;
      e.vz = 0;
      e.stumbleVelX = 0;
      e.stumbleVelZ = 0;
      e.aimGlintActive = false;
      e.aimGlintMesh.visible = false;
      if (e.laserMesh) e.laserMesh.visible = false;
    }
  }

  getFinisherTargetStatus(enemyId: number): {
    valid: boolean;
    x: number;
    z: number;
    isElite: boolean;
  } {
    const e = enemyId >= 0 && enemyId < this.enemies.length ? this.enemies[enemyId] : null;
    if (!e || !e.alive || (!e.finishable && !e.executionLocked)) {
      return { valid: false, x: 0, z: 0, isElite: false };
    }
    return {
      valid: true,
      x: e.x,
      z: e.z,
      isElite: isEliteArchetype(e.archetype)
    };
  }

  executeFinisherTarget(
    enemyId: number,
    playerX: number,
    playerZ: number,
    spatialHash: SpatialHash,
    fx: FxPoolManager,
    settings: GameSettings
  ): { executed: boolean; targetX: number; targetZ: number; isElite: boolean; bossKind?: BossKind } {
    const best = enemyId >= 0 && enemyId < this.enemies.length ? this.enemies[enemyId] : null;
    if (!best || !best.alive || (!best.finishable && !best.executionLocked)) {
      return { executed: false, targetX: playerX, targetZ: playerZ, isElite: false };
    }

    const elite = isEliteArchetype(best.archetype);
    const bossKind = best.bossKind;
    const targetX = best.x;
    const targetZ = best.z;
    const dx = targetX - playerX;
    const dz = targetZ - playerZ;
    const dist = Math.hypot(dx, dz);
    const dirX = dist > 0.001 ? dx / dist : Math.sin(best.yaw);
    const dirZ = dist > 0.001 ? dz / dist : Math.cos(best.yaw);

    best.bossFinalKneel = false;
    best.hp = 0;
    best.fallYaw = Math.atan2(dirX, dirZ);
    this.finalizeEnemyDeath(best, false, { dirX, dirZ, force: 1.4 });

    fx.spawnBloodSplatter(targetX, 1.12, targetZ, dirX, dirZ, 2.15);
    fx.spawnBloodSplatter(targetX, 0.92, targetZ, -dirZ, dirX, 1.15);
    fx.spawnShardBurst(
      targetX,
      1.15,
      targetZ,
      dirX,
      dirZ,
      16,
      best.armored ? 0x758086 : 0xb84a14,
      1.35
    );
    this.onAllyCollapsed(best.x, best.z, settings);
    return { executed: true, targetX, targetZ, isElite: elite, bossKind };
  }

  tryExecuteFinisher(
    playerX: number,
    playerZ: number,
    spatialHash: SpatialHash,
    fx: FxPoolManager,
    settings: GameSettings
  ): { executed: boolean; targetX: number; targetZ: number; isElite: boolean; bossKind?: BossKind } {
    const target = this.findFinisherTarget(playerX, playerZ, 4.0);
    if (!target) {
      return { executed: false, targetX: playerX, targetZ: playerZ, isElite: false };
    }
    return this.executeFinisherTarget(target.id, playerX, playerZ, spatialHash, fx, settings);
  }

  private triggerShieldOverheat(
    e: EnemyUnit,
    hitX: number,
    hitY: number,
    hitZ: number,
    outDirX: number,
    outDirZ: number,
    settings: GameSettings,
    fx: FxPoolManager
  ): void {
    if (e.bossKind) return;
    e.shieldHeat = settings.shieldHeatCapacity;
    e.shieldHeatFrac = 1.0;
    e.shieldOverheated = true;
    e.shieldRestTimer = settings.shieldRestDuration;
    e.shieldSmokeAccum = 0;
    e.finishable = true;
    e.finishableTimer = settings.shieldRestDuration;
    e.staggerTimer = Math.max(e.staggerTimer, 0.55);
    e.flinchHunch = 0.85;
    e.aimGlintActive = false;
    e.aimGlintMesh.visible = false;
    fx.spawnShardBurst(hitX, hitY, hitZ, outDirX, outDirZ, 10, 0xff9b4a, 1.2);
    fx.spawnSmoke(e.x, 1.25, e.z, 0, 1.1, 0, 0.34, 0xbec6cc, 0.75, 1.2);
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
    fx: FxPoolManager,
    options?: { empowered?: boolean; shotgunOrBlast?: boolean }
  ): HitOutcome {
    const elite = isEliteArchetype(e.archetype);
    if (!e.alive) {
      return { effectiveDamage: 0, killed: false, shielded: false, armorBroke: false, isElite: elite };
    }

    if (e.bossKind === 'budelis' && e.bossFinalKneel) {
      fx.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, 6, 0xffd884, 1.1);
      return { effectiveDamage: 0, killed: false, shielded: true, armorBroke: false, isElite: true };
    }

    this.alertEnemy(e, hitX - dirX * 4, hitZ - dirZ * 4);
    this.alertNearby(e.x, e.z, 15, hitX - dirX * 4, hitZ - dirZ * 4);
    e.vx *= e.bossKind ? 0.65 : 0.08;
    e.vz *= e.bossKind ? 0.65 : 0.08;
    e.hitFlashTimer = 0.11;

    // Hit-zone reactions: leg shot causes limp & stumble; shoulder/upper torso spins body & interrupts shot
    if (!e.bossKind) {
      if (hitY < 0.72) {
        e.legWounded = true;
        e.staggerTimer = Math.max(e.staggerTimer, 0.32);
        e.flinchHunch = Math.max(e.flinchHunch, 0.55);
      } else if (hitY >= 0.72 && hitY <= 1.38) {
        e.shoulderKick = Math.min(1.6, e.shoulderKick + 0.65);
        e.fireCooldown = Math.max(e.fireCooldown, 0.42);
      }
    }

    const empowered = Boolean(options?.empowered);
    const effDamageIn = empowered ? damage * 2 : damage;
    const effArmorDmgIn = empowered ? armorDamage * 2 : armorDamage;
    const impactScale = settings.impactForceMul;
    const flinchScale = settings.hitFlinchForce * impactScale;

    const isFrozen = e.freezeTimer > 0;
    const isTaranas = e.bossKind === 'taranas';
    const bypassShield =
      isFrozen ||
      e.shieldOverheated ||
      e.finishable ||
      e.shieldStaggerTimer > 0 ||
      empowered ||
      e.bossShieldBroken ||
      (isTaranas && e.bossSubState === 'stunned');
    if (e.archetype === 'shield' && !bypassShield) {
      const dot = dirX * Math.sin(e.yaw) + dirZ * Math.cos(e.yaw);
      if (dot < -0.35) {
        fx.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, 11, 0xffd884, 1.45);
        fx.triggerPointLight(hitX, hitY, hitZ, 0xffba5c, 4.4, 0.055);
        e.shieldRecoil = 1.0;
        e.shieldHitDelay = 1.2;
        e.shoulderKick = Math.min(1.4, 0.45 * impactScale);
        e.shieldHeat += effDamageIn;
        const shieldCap = isTaranas
          ? settings.shieldHeatCapacity * 1.45
          : settings.shieldHeatCapacity;
        let overheatedNow = false;
        if (e.shieldHeat >= shieldCap) {
          if (isTaranas) {
            e.shieldHeat = 0;
            e.shieldHeatFrac = 0;
            e.shieldStaggerTimer = 2.0;
            e.staggerTimer = Math.max(e.staggerTimer, 0.55);
            e.flinchHunch = 0.85;
            e.bossSubState = 'stunned';
            e.bossSubTimer = 2.0;
            if (e.bossTelegraphMesh) e.bossTelegraphMesh.visible = false;
            fx.spawnShardBurst(hitX, hitY, hitZ, -dirX, -dirZ, 12, 0xff9b4a, 1.25);
            fx.spawnSmoke(e.x, 1.25, e.z, 0, 1.1, 0, 0.36, 0xbec6cc, 0.85, 1.2);
          } else {
            this.triggerShieldOverheat(e, hitX, hitY, hitZ, -dirX, -dirZ, settings, fx);
          }
          overheatedNow = true;
        }
        return {
          effectiveDamage: 0,
          killed: false,
          shielded: true,
          armorBroke: overheatedNow,
          isElite: true
        };
      }
    }

    const effCourage = e.baseCourage * Math.max(0.25, settings.enemyCourage);

    // Facing +Z: anatomical right is local -X = (-cos(yaw), sin(yaw))
    const rightX = -Math.cos(e.yaw);
    const rightZ = Math.sin(e.yaw);
    const latOffset = (hitX - e.x) * rightX + (hitZ - e.z) * rightZ;
    const twistSign = latOffset >= 0 ? 1 : -1;

    let plateHit = false;
    let plateBroke = false;
    let chestBroke = false;
    if (e.armor) {
      const a = e.armor;
      const activePlates: Array<{ key: 'chest' | 'left' | 'right' | 'helmet'; hp: number }> = [];
      if (a.chestHp > 0) activePlates.push({ key: 'chest', hp: a.chestHp });
      if (a.leftHp > 0) activePlates.push({ key: 'left', hp: a.leftHp });
      if (a.rightHp > 0) activePlates.push({ key: 'right', hp: a.rightHp });
      if (a.helmetHp > 0) activePlates.push({ key: 'helmet', hp: a.helmetHp });

      if (activePlates.length > 0) {
        plateHit = true;
        const dmgToPlate = effArmorDmgIn * (isFrozen ? 1.85 : 1.0);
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
            chestBroke = true;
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

    const hasRemainingArmor = e.armor
      ? e.armor.chestHp > 0 || e.armor.leftHp > 0 || e.armor.rightHp > 0 || e.armor.helmetHp > 0
      : false;
    let effectiveDamage = isFrozen
      ? effDamageIn * 2.15
      : plateHit
        ? effDamageIn * (e.archetype === 'heavy' ? 0.25 : 0.58)
        : effDamageIn;
    if (isTaranas && e.bossSubState === 'stunned') {
      effectiveDamage *= 1.35;
    }
    e.hp -= effectiveDamage;

    if (this.enforceBudelisFinalKneel(e, fx)) {
      fx.spawnShardBurst(hitX, hitY, hitZ, dirX, dirZ, 8, 0xffaa44, 1.2);
      return {
        effectiveDamage,
        killed: false,
        shielded: false,
        armorBroke: true,
        isElite: true
      };
    }

    // Interrupt mid-air Breacher lunges on high knockback / empowered hits
    if (e.archetype === 'rusher' && (knockback >= 1.0 || empowered)) {
      e.meleeLungeTimer = 0;
      e.meleeWindupTimer = 0;
      e.meleeCooldown = Math.max(e.meleeCooldown, 0.65);
    }

    // Morale & Suppression timer spike (1.1 - 1.6s) for cover-using ranged units (Heavy/Bosses immune)
    const suppressImmune =
      e.archetype === 'rusher' ||
      e.archetype === 'shield' ||
      e.archetype === 'heavy' ||
      e.bossKind === 'pirotechnikas' ||
      (e.bossKind === 'twin_grenadier' && e.bossEnraged);
    const wasSuppressed = e.suppression > 0.25;
    if (!suppressImmune) {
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
    }

    if (isFrozen) {
      fx.spawnShardBurst(hitX, hitY, hitZ, dirX, dirZ, 9, 0xa8ecff, 1.05);
    }
    if (plateHit) {
      fx.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, 11, 0xffd884, 1.45);
      fx.triggerPointLight(hitX, hitY, hitZ, 0xffba5c, 4.4, 0.055);
      fx.spawnShardBurst(hitX, hitY, hitZ, dirX, dirZ, 4, 0x6f787d, 0.8);
    } else {
      fx.spawnBloodSplatter(hitX, hitY, hitZ, dirX, dirZ, e.hp <= 0 ? 1.45 : 1.0);
    }

    if (e.hp <= 0) {
      e.fallYaw = Math.atan2(dirX, dirZ);
      const deathForce =
        options?.shotgunOrBlast
          ? Math.min(1.9, knockback * 0.58)
          : Math.min(1.25, knockback * 0.85);
      this.finalizeEnemyDeath(e, false, { dirX, dirZ, force: deathForce, twistSign });

      this.onAllyCollapsed(e.x, e.z, settings);
      return {
        effectiveDamage,
        killed: true,
        shielded: false,
        armorBroke: plateBroke,
        isElite: elite
      };
    }

    // ONLY non-boss Elites can enter the [E] finishable state mid-fight
    const canFinish =
      e.archetype === 'heavy'
        ? (!hasRemainingArmor && (plateBroke || empowered)) || (!e.finishable && e.hp <= e.maxHp * 0.35)
        : chestBroke || empowered || (!e.finishable && e.hp <= e.maxHp * 0.32);
    if (!e.bossKind && elite && canFinish) {
      e.finishable = true;
      e.finishableTimer = 4.5;
      e.meleeWindupTimer = 0;
      e.meleeLungeTimer = 0;
      e.heavyAimLocked = false;
      e.aimGlintActive = false;
      e.aimGlintMesh.visible = false;
      if (e.laserMesh) e.laserMesh.visible = false;
    }

    if (!e.bossKind && empowered && elite && e.archetype === 'shield') {
      e.shieldStaggerTimer = Math.max(e.shieldStaggerTimer, 1.3);
      e.shieldRecoil = 1.0;
      plateBroke = true;
    }

    const bossKbScale = e.bossKind ? 0.18 : 1.0;
    const heavyGrounded = e.archetype === 'heavy' || e.archetype === 'shield';
    if (heavyGrounded && !empowered && !isFrozen) {
      // Heavy & Shield absorb regular bullets with weighty shoulder/torso jolt — NO back-kick or slide
      e.shoulderKick = Math.min(0.65, 0.42 * impactScale);
      e.flinchTwist = twistSign * (plateBroke ? 0.34 : 0.16);
      e.flinchHunch = plateBroke ? 0.24 : 0.11;
      if (plateBroke && !e.bossKind) {
        e.staggerTimer = Math.max(e.staggerTimer, 0.22);
        e.fireCooldown = Math.max(e.fireCooldown, 0.18);
      }
    } else if (plateHit) {
      const pushDist = knockback * (heavyGrounded ? 0.12 : 0.42) * flinchScale * bossKbScale;
      if (pushDist > 0.01) {
        this.slideBody(e, dirX, dirZ, pushDist, spatialHash);
      }
      if (!e.bossKind) {
        e.staggerTimer = Math.max(
          e.staggerTimer,
          heavyGrounded ? 0.2 : empowered ? 0.55 : 0.22
        );
      }
      e.shoulderKick = Math.min(1.4, 0.85 * impactScale);
      e.flinchTwist = twistSign * 0.45 * Math.min(1.8, flinchScale) * (e.bossKind ? 0.45 : 1.0);
      e.flinchHunch = 0.24 * Math.min(1.6, flinchScale) * (e.bossKind ? 0.45 : 1.0);
      if (!heavyGrounded && !e.bossKind) {
        e.fireCooldown = Math.max(e.fireCooldown, 0.28);
      }
    } else {
      const stumbleSpeed =
        knockback * (heavyGrounded ? 1.2 : 4.2) * flinchScale * bossKbScale;
      e.stumbleVelX = dirX * stumbleSpeed;
      e.stumbleVelZ = dirZ * stumbleSpeed;
      if (!e.bossKind) {
        e.staggerTimer = Math.max(
          e.staggerTimer,
          heavyGrounded ? 0.25 : empowered && elite ? 0.65 : 0.3
        );
      }
      e.flinchHunch = 0.78 * Math.min(1.6, flinchScale) * (e.bossKind ? 0.35 : 1.0);
      e.flinchTwist = twistSign * 0.72 * Math.min(1.8, flinchScale) * (e.bossKind ? 0.4 : 1.0);
      e.shoulderKick = Math.min(1.3, 0.65 * impactScale);
      if (!e.bossKind) {
        e.fireCooldown = Math.max(e.fireCooldown, heavyGrounded ? 0.12 : 0.32);
      }
    }

    if (!suppressImmune && !e.bossKind && !e.finishable) {
      e.hasAimLock = false;
      e.heavyAimLocked = false;
      e.aimGlintActive = false;
      e.burstLeft = 0;
      e.aimTelegraphDuration = this.getTelegraphDuration(
        e.archetype,
        e.squadRole,
        settings,
        e.bossKind,
        e.bossEnraged
      );
      e.aimTelegraphTimer = e.aimTelegraphDuration;
      e.aiThinkTimer = Math.min(e.aiThinkTimer, 0.04);
      if (e.archetype !== 'grenadier' && this.getLivingCount() > 3) {
        if (e.coverColliderId >= 0 && Math.hypot(e.coverSpotX - e.x, e.coverSpotZ - e.z) < 3.6) {
          e.aiState = 'cover_duck';
          e.stateTimer = Math.max(e.stateTimer, e.suppression);
        } else {
          e.aiState = 'seek_cover';
          e.hasOpenBoundPoint = false;
          e.aiThinkTimer = 0;
        }
      }

      if (!wasSuppressed) {
        this.tryTriggerCallout(e, 'suppressed');
      }
    }

    return {
      effectiveDamage,
      killed: false,
      shielded: false,
      armorBroke: plateBroke,
      isElite: elite
    };
  }

  applyShoveCone(
    px: number,
    pz: number,
    aimDirX: number,
    aimDirZ: number,
    spatialHash: SpatialHash,
    fx: FxPoolManager,
    settings: GameSettings
  ): {
    hitCount: number;
    killCount: number;
    eliteKillCount: number;
    dealtDamage: number;
    brokeArmorOrShield: boolean;
  } {
    const range = 2.5;
    const rangeSq = range * range;
    const cosHalfAngle = 0.5736; // cos(55 deg) => 110 degree cone
    let hitCount = 0;
    let killCount = 0;
    let eliteKillCount = 0;
    let dealtDamage = 0;
    let brokeArmorOrShield = false;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      const dx = e.x - px;
      const dz = e.z - pz;
      const dSq = dx * dx + dz * dz;
      if (dSq > rangeSq) continue;

      const dist = Math.sqrt(dSq);
      const nx = dist > 0.001 ? dx / dist : aimDirX;
      const nz = dist > 0.001 ? dz / dist : aimDirZ;
      if (dist >= 0.6 && nx * aimDirX + nz * aimDirZ < cosHalfAngle) {
        continue;
      }

      if (e.bossKind === 'budelis' && e.bossFinalKneel) {
        continue;
      }

      hitCount++;
      const elite = isEliteArchetype(e.archetype);
      this.alertEnemy(e, px, pz);
      e.vx *= e.bossKind ? 0.6 : 0.08;
      e.vz *= e.bossKind ? 0.6 : 0.08;
      e.hitFlashTimer = 0.11;

      if (e.archetype === 'rusher') {
        e.meleeLungeTimer = 0;
        e.meleeWindupTimer = 0;
        e.meleeCooldown = Math.max(e.meleeCooldown, 0.85);
      }

      if (e.archetype === 'shield' && !e.bossShieldBroken) {
        e.shieldHitDelay = 1.2;
        e.shieldRecoil = 1.0;
        e.shieldStaggerTimer = Math.max(e.shieldStaggerTimer, 0.85);
        brokeArmorOrShield = true;
        fx.spawnChipBurst(e.x, 1.15, e.z, nx, nz, 11, 0xffd884, 1.45);
        fx.triggerPointLight(e.x, 1.15, e.z, 0xffba5c, 4.4, 0.055);
        if (!e.shieldOverheated) {
          e.shieldHeat += 65;
          const shieldCap =
            e.bossKind === 'taranas'
              ? settings.shieldHeatCapacity * 1.45
              : settings.shieldHeatCapacity;
          if (e.shieldHeat >= shieldCap) {
            if (e.bossKind === 'taranas') {
              e.shieldHeat = 0;
              e.shieldHeatFrac = 0;
              e.shieldStaggerTimer = 2.0;
              e.bossSubState = 'stunned';
              e.bossSubTimer = 2.0;
              if (e.bossTelegraphMesh) e.bossTelegraphMesh.visible = false;
            } else {
              this.triggerShieldOverheat(e, e.x, 1.15, e.z, nx, nz, settings, fx);
            }
          }
        }
      }

      const dmg = 18;
      e.hp -= dmg;
      dealtDamage += dmg;
      fx.spawnChipBurst(e.x, 1.1, e.z, nx, nz, 6, 0xd8dcdf, 1.15);

      if (this.enforceBudelisFinalKneel(e, fx)) {
        continue;
      }

      if (e.hp <= 0) {
        killCount++;
        if (elite) eliteKillCount++;
        e.fallYaw = Math.atan2(nx, nz);
        this.finalizeEnemyDeath(e, false, { dirX: nx, dirZ: nz, force: 1.65 });
        fx.spawnBloodSplatter(e.x, 1.05, e.z, nx, nz, 1.45);
        this.onAllyCollapsed(e.x, e.z, settings);
      } else {
        const impactScale = settings.impactForceMul;
        const bossKbScale = e.bossKind ? 0.25 : 1.0;
        e.stumbleVelX = nx * 7.5 * Math.min(1.5, impactScale) * bossKbScale;
        e.stumbleVelZ = nz * 7.5 * Math.min(1.5, impactScale) * bossKbScale;
        if (!e.bossKind) {
          e.staggerTimer = Math.max(e.staggerTimer, 0.55);
        }
        e.flinchHunch = 1.1 * (e.bossKind ? 0.4 : 1.0);
        e.flinchTwist = (i % 2 === 0 ? 1 : -1) * 0.65 * (e.bossKind ? 0.4 : 1.0);
        e.shoulderKick = 0.85;
        if (!e.bossKind) {
          this.slideBody(e, nx, nz, 0.42, spatialHash);
        }
        if (!e.bossKind && elite && e.archetype !== 'shield' && !e.finishable && e.hp <= e.maxHp * 0.32) {
          e.finishable = true;
          e.finishableTimer = 4.5;
          e.aimGlintActive = false;
          e.aimGlintMesh.visible = false;
          if (e.laserMesh) e.laserMesh.visible = false;
        }
      }
    }

    return { hitCount, killCount, eliteKillCount, dealtDamage, brokeArmorOrShield };
  }

  applyExplosionDamage(
    cx: number,
    cz: number,
    radius: number,
    ignoreColliderIds: ReadonlySet<number>,
    spatialHash: SpatialHash,
    settings: GameSettings,
    fx: FxPoolManager,
    fromFrag = false
  ): {
    hitCount: number;
    killCount: number;
    eliteKillCount: number;
    dealtDamage: number;
    armorBroke: boolean;
  } {
    const rSq = radius * radius;
    const flinchScale = Math.min(1.5, settings.hitFlinchForce);
    const effCourageScale = Math.max(0.25, settings.enemyCourage);
    let hitCount = 0;
    let killCount = 0;
    let eliteKillCount = 0;
    let dealtDamage = 0;
    let anyArmorBroke = false;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      const dx = e.x - cx;
      const dz = e.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq > rSq) continue;

      if (e.bossKind === 'budelis' && e.bossFinalKneel) {
        continue;
      }

      hitCount++;
      const elite = isEliteArchetype(e.archetype);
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
      let chestBroke = false;
      if (e.armor) {
        const a = e.armor;
        const plateDmg = 55 * falloff * coverMul;
        if (a.chestHp > 0) {
          hasIntactArmor = true;
          a.chestHp -= plateDmg;
          if (a.chestHp <= 0) {
            a.chest.visible = false;
            chestBroke = true;
            anyArmorBroke = true;
            fx.spawnShardBurst(e.x, 1.05, e.z, nx, nz, 10, 0x758086, 1.15);
          }
        }
        if (a.leftHp > 0) {
          hasIntactArmor = true;
          a.leftHp -= plateDmg;
          if (a.leftHp <= 0) {
            a.leftShoulder.visible = false;
            anyArmorBroke = true;
            fx.spawnShardBurst(e.x, 1.25, e.z, nx, nz, 7, 0x758086, 1.05);
          }
        }
        if (a.rightHp > 0) {
          hasIntactArmor = true;
          a.rightHp -= plateDmg;
          if (a.rightHp <= 0) {
            a.rightShoulder.visible = false;
            anyArmorBroke = true;
            fx.spawnShardBurst(e.x, 1.25, e.z, nx, nz, 7, 0x758086, 1.05);
          }
        }
        if (a.helmetHp > 0) {
          hasIntactArmor = true;
          a.helmetHp -= plateDmg;
          if (a.helmetHp <= 0) {
            a.helmet.visible = false;
            anyArmorBroke = true;
            fx.spawnShardBurst(e.x, 1.55, e.z, nx, nz, 7, 0x758086, 1.0);
          }
        }
      }

      const armorExplMul = e.archetype === 'heavy' ? 0.45 : 0.8;
      const dmg = (hasIntactArmor ? armorExplMul : 1.0) * 115 * falloff * coverMul;
      e.hp -= dmg;
      dealtDamage += dmg;
      this.alertEnemy(e, cx, cz);
      e.hitFlashTimer = 0.14;

      if (e.archetype === 'rusher') {
        e.meleeLungeTimer = 0;
        e.meleeWindupTimer = 0;
      }

      fx.spawnBloodSplatter(e.x, 1.05, e.z, nx, nz, e.hp <= 0 ? 1.6 : 1.1);

      if (this.enforceBudelisFinalKneel(e, fx)) {
        continue;
      }

      if (e.hp <= 0) {
        killCount++;
        if (elite) eliteKillCount++;
        e.fallYaw = Math.atan2(nx, nz);
        this.finalizeEnemyDeath(e, false, { dirX: nx, dirZ: nz, force: 1.85 * falloff * coverMul });
        this.onAllyCollapsed(e.x, e.z, settings);
      } else {
        if (e.archetype === 'shield' && !e.bossShieldBroken) {
          if (e.bossKind === 'taranas') {
            e.shieldStaggerTimer = Math.max(e.shieldStaggerTimer, 1.4);
            e.bossSubState = 'stunned';
            e.bossSubTimer = Math.max(e.bossSubTimer, 1.4);
            if (e.bossTelegraphMesh) e.bossTelegraphMesh.visible = false;
            anyArmorBroke = true;
          } else {
            if (!e.shieldOverheated) {
              this.triggerShieldOverheat(e, e.x, 1.15, e.z, nx, nz, settings, fx);
            }
            e.shieldStaggerTimer = Math.max(e.shieldStaggerTimer, 1.0);
            anyArmorBroke = true;
          }
        }
        const hasRemainingArmor = e.armor
          ? e.armor.chestHp > 0 || e.armor.leftHp > 0 || e.armor.rightHp > 0 || e.armor.helmetHp > 0
          : false;
        const canFinishExpl =
          e.archetype === 'heavy'
            ? (!hasRemainingArmor && (anyArmorBroke || fromFrag)) || (!e.finishable && e.hp <= e.maxHp * 0.35)
            : fromFrag || chestBroke || (!e.finishable && e.hp <= e.maxHp * 0.32);
        // ONLY non-boss Elites become finishable
        if (!e.bossKind && elite && e.archetype !== 'shield' && canFinishExpl) {
          e.finishable = true;
          e.finishableTimer = 4.5;
          e.meleeWindupTimer = 0;
          e.meleeLungeTimer = 0;
          e.heavyAimLocked = false;
          e.aimGlintActive = false;
          e.aimGlintMesh.visible = false;
          if (e.laserMesh) e.laserMesh.visible = false;
        }
        const effCourage = e.baseCourage * effCourageScale;
        const impactScale = settings.impactForceMul;
        const bossKbScale = e.bossKind ? 0.2 : 1.0;
        const kbSpeed = 8.5 * falloff * coverMul * flinchScale * impactScale * bossKbScale;
        e.stumbleVelX = nx * kbSpeed;
        e.stumbleVelZ = nz * kbSpeed;
        if (!e.bossKind) {
          e.staggerTimer = Math.max(e.staggerTimer, 0.52);
        }
        e.flinchHunch = 1.25 * flinchScale * (e.bossKind ? 0.4 : 1.0);
        e.flinchTwist = (i % 2 === 0 ? 1 : -1) * 0.75 * flinchScale * (e.bossKind ? 0.4 : 1.0);
        e.shoulderKick = 0.8;
        if (e.archetype === 'heavy' && !e.finishable && !e.bossKind) {
          e.hasAimLock = false;
          e.heavyAimLocked = false;
          e.aimGlintActive = false;
          e.burstLeft = 0;
          e.aimTelegraphDuration = this.getTelegraphDuration(
            e.archetype,
            e.squadRole,
            settings,
            e.bossKind,
            e.bossEnraged
          );
          e.aimTelegraphTimer = e.aimTelegraphDuration;
          e.fireCooldown = Math.max(e.fireCooldown, e.aimTelegraphDuration + 0.12);
        } else if (
          e.archetype !== 'rusher' &&
          e.archetype !== 'shield' &&
          e.archetype !== 'heavy' &&
          !e.bossKind &&
          !e.finishable
        ) {
          e.suppression = 1.6;
          e.morale = Math.max(0.05, e.morale - 0.35 / effCourage);
          e.hasAimLock = false;
          e.heavyAimLocked = false;
          e.aimGlintActive = false;
          e.burstLeft = 0;
          e.fireCooldown = Math.max(e.fireCooldown, 0.55);
          e.aimTelegraphDuration = this.getTelegraphDuration(
            e.archetype,
            e.squadRole,
            settings,
            e.bossKind,
            e.bossEnraged
          );
          e.aimTelegraphTimer = e.aimTelegraphDuration;
          e.aiThinkTimer = Math.min(e.aiThinkTimer, 0.04);
          if (e.archetype !== 'grenadier' && this.getLivingCount() > 3) {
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
    }

    return { hitCount, killCount, eliteKillCount, dealtDamage, armorBroke: anyArmorBroke };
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
    mode: 'hold' | 'flank' | 'advance',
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
        const idealDist =
          e.archetype === 'rusher' ? 8.8 : e.archetype === 'heavy' || e.archetype === 'grenadier' ? 11.5 : 10.5;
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
      if (
        !e.alive ||
        !e.alerted ||
        e.freezeTimer > 0 ||
        e.finishable ||
        e.archetype === 'rusher' ||
        e.archetype === 'shield' ||
        e.archetype === 'grenadier'
      ) {
        continue;
      }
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
        sc += e.archetype === 'trooper' ? 1.5 : -1.0;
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

  private spawnEnemyProjectile(
    e: EnemyUnit,
    startX: number,
    startY: number,
    startZ: number,
    dirX: number,
    dirZ: number,
    aimAng: number,
    spatialHash: SpatialHash,
    settings: GameSettings,
    override?: { speed?: number; damage?: number; scale?: number; isHeavy?: boolean }
  ): void {
    let slot: EnemyProjectile | null = null;
    let oldestSlot = this.projectiles[0];
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (!p.active) {
        slot = p;
        break;
      }
      if (p.life > oldestSlot.life) {
        oldestSlot = p;
      }
    }
    if (!slot) slot = oldestSlot;

    slot.active = true;
    slot.x = startX;
    slot.y = startY;
    slot.z = startZ;
    slot.dirX = dirX;
    slot.dirZ = dirZ;
    slot.yaw = aimAng;
    const baseProjSpeed =
      override?.speed ?? (e.archetype === 'heavy' ? 21.0 : e.archetype === 'shield' ? 11.5 : 12.5);
    slot.speed = baseProjSpeed * Math.max(0.25, settings.enemyProjectileSpeedMul);
    slot.damage = Math.round((override?.damage ?? (e.archetype === 'heavy' ? 15 : 11)) * e.damageMul);
    slot.scale = override?.scale ?? (e.archetype === 'heavy' ? 1.3 : 1.0);
    slot.isHeavy = override?.isHeavy ?? (e.archetype === 'heavy');
    slot.suppressedPlayer = false;
    slot.shooterId = e.id;
    slot.life = 0;
    slot.maxLife = Math.min(5.0, 32.0 / Math.max(4.0, slot.speed));
    slot.ignoreLowIds.clear();
    spatialHash.collectAdjacentLowCoverIds(e.x, e.z, 1.55, slot.ignoreLowIds);
  }

  private spawnBossPelletBurst(
    e: EnemyUnit,
    centerYaw: number,
    pelletCount: number,
    halfSpreadRad: number,
    speed: number,
    damage: number,
    spatialHash: SpatialHash,
    fx: FxPoolManager,
    settings: GameSettings
  ): void {
    e.muzzleFlashTimer = 0.07;
    e.shoulderKick = Math.max(e.shoulderKick, 0.55);
    e.gunGroup.updateWorldMatrix(true, true);
    e.muzzleAnchor.getWorldPosition(this.tmpMuzzlePos);
    const mx = this.tmpMuzzlePos.x;
    const my = this.tmpMuzzlePos.y;
    const mz = this.tmpMuzzlePos.z;

    let spawnX = mx;
    let spawnZ = mz;
    const mdx = mx - e.x;
    const mdz = mz - e.z;
    const mDist = Math.hypot(mdx, mdz);
    if (mDist > 0.05 && spatialHash.raycast2D(e.x, e.z, mdx / mDist, mdz / mDist, mDist, -1, true)) {
      spawnX = e.x + Math.sin(centerYaw) * 0.35;
      spawnZ = e.z + Math.cos(centerYaw) * 0.35;
    }

    for (let p = 0; p < pelletCount; p++) {
      const frac = pelletCount > 1 ? p / (pelletCount - 1) - 0.5 : 0;
      const ang = centerYaw + frac * halfSpreadRad * 2 + (Math.random() - 0.5) * 0.04;
      const sx = Math.sin(ang);
      const sz = Math.cos(ang);
      this.spawnEnemyProjectile(e, spawnX, my, spawnZ, sx, sz, ang, spatialHash, settings, {
        speed,
        damage,
        scale: 1.05,
        isHeavy: false
      });
    }

    fx.spawnSmoke(
      mx,
      my,
      mz,
      Math.sin(centerYaw) * 1.1,
      0.38,
      Math.cos(centerYaw) * 1.1,
      0.24,
      0xa2aab0,
      0.55,
      0.85
    );
  }

  private fireEnemyShot(
    e: EnemyUnit,
    dirPX: number,
    dirPZ: number,
    moveSpeed: number,
    spatialHash: SpatialHash,
    fx: FxPoolManager,
    settings: GameSettings,
    noCoverHunt: boolean
  ): void {
    // Hard safety guard: NEVER fire off-screen, while rusher/grenadier/finishable, or while suppressed/reloading
    if (e.archetype === 'rusher' || e.archetype === 'grenadier' || e.finishable) {
      return;
    }
    if (!e.onScreen) {
      this.shotsFiredOffScreen++;
      return;
    }
    if (e.reloading || (e.archetype !== 'heavy' && e.suppression > 0.05) || e.ammo <= 0) {
      return;
    }

    e.ammo = Math.max(0, e.ammo - 1);
    e.muzzleFlashTimer = 0.055;
    e.aimGlintActive = false;
    e.aimGlintMesh.visible = false;
    if (e.laserMesh) e.laserMesh.visible = false;
    e.shoulderKick = Math.max(e.shoulderKick, 0.35);
    this.applyPose(e, moveSpeed);
    e.gunGroup.updateWorldMatrix(true, true);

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

    const aimAng =
      e.archetype === 'heavy' && e.heavyAimLocked
        ? e.heavyLockedAimYaw + (Math.random() - 0.5) * 0.045
        : Math.atan2(dirPX, dirPZ) + (Math.random() - 0.5) * 2 * totalSpread;
    const sx = Math.sin(aimAng);
    const sz = Math.cos(aimAng);

    const mx = this.tmpMuzzlePos.x;
    const my = this.tmpMuzzlePos.y;
    const mz = this.tmpMuzzlePos.z;

    let spawnX = mx;
    let spawnZ = mz;
    const mdx = mx - e.x;
    const mdz = mz - e.z;
    const mDist = Math.hypot(mdx, mdz);
    if (mDist > 0.05 && spatialHash.raycast2D(e.x, e.z, mdx / mDist, mdz / mDist, mDist, -1, true)) {
      spawnX = e.x + sx * 0.25;
      spawnZ = e.z + sz * 0.25;
    }

    this.spawnEnemyProjectile(e, spawnX, my, spawnZ, sx, sz, aimAng, spatialHash, settings);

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

    e.isOpeningShot = false;

    // Magazine empty -> seek cover / crouch and reload (Heavy/Shield stay aggressive)
    if (e.ammo <= 0) {
      e.reloading = true;
      e.reloadTimer = e.bossEnraged ? e.reloadDuration * 0.72 : e.reloadDuration;
      e.burstLeft = 0;
      e.hasAimLock = false;
      e.aimGlintActive = false;
      e.heavyAimLocked = false;
      e.telegraphLean = 0;
      e.aimTelegraphDuration = this.getTelegraphDuration(
        e.archetype,
        e.squadRole,
        settings,
        e.bossKind,
        e.bossEnraged
      );
      e.aimTelegraphTimer = e.aimTelegraphDuration;
      this.tryTriggerCallout(e, 'reload');
      if (e.archetype === 'shield' || e.archetype === 'heavy' || noCoverHunt) {
        e.aiState = 'advance_cover';
        e.coverColliderId = -1;
        e.hasOpenBoundPoint = false;
        e.aiThinkTimer = 0;
        e.stateTimer = e.reloadTimer + 0.08;
      } else if (e.coverColliderId >= 0 && Math.hypot(e.coverSpotX - e.x, e.coverSpotZ - e.z) < 4.2) {
        e.aiState = 'cover_duck';
        e.stateTimer = e.reloadTimer + 0.08;
      } else {
        e.aiState = 'seek_cover';
        e.coverColliderId = -1;
        e.hasOpenBoundPoint = false;
        e.aiThinkTimer = 0;
        e.stateTimer = e.reloadTimer + 0.08;
      }
      return;
    }

    if (e.archetype === 'shield') {
      e.burstLeft = 0;
      e.fireCooldown = 0.85 + Math.random() * 0.35;
      e.aimTelegraphDuration = this.getTelegraphDuration(
        e.archetype,
        e.squadRole,
        settings,
        e.bossKind,
        e.bossEnraged
      );
      e.aimTelegraphTimer = e.aimTelegraphDuration;
      e.hasAimLock = false;
      e.aimGlintActive = false;
      e.telegraphLean = 0;
      return;
    }

    if (e.archetype === 'heavy') {
      if (e.burstLeft <= 0) {
        e.burstLeft =
          e.bossKind === 'twin_heavy' ? (e.bossEnraged ? 8 : 6) : e.bossKind === 'budelis' ? 7 : 4;
      } else {
        e.burstLeft--;
      }

      if (e.burstLeft > 0) {
        e.fireCooldown =
          e.bossKind === 'twin_heavy'
            ? e.bossEnraged
              ? 0.075
              : 0.095
            : e.bossKind === 'budelis'
              ? 0.085
              : 0.11;
      } else {
        e.aimTelegraphDuration = this.getTelegraphDuration(
          e.archetype,
          e.squadRole,
          settings,
          e.bossKind,
          e.bossEnraged
        );
        e.aimTelegraphTimer = e.aimTelegraphDuration;
        e.fireCooldown =
          e.aimTelegraphDuration +
          (e.bossKind === 'twin_heavy' && e.bossEnraged ? 0.16 : e.bossKind ? 0.25 : 0.35);
        e.heavyAimLocked = false;
        e.hasAimLock = false;
        e.aimGlintActive = false;
        e.telegraphLean = 0;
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
      // Snappy between-burst pause (0.36 - 0.62s) & shorter duck behind cover
      e.fireCooldown = 0.36 + Math.random() * 0.26;
      e.aimTelegraphDuration = this.getTelegraphDuration(
        e.archetype,
        e.squadRole,
        settings,
        e.bossKind,
        e.bossEnraged
      );
      e.aimTelegraphTimer = e.aimTelegraphDuration;
      e.hasAimLock = false;
      e.aimGlintActive = false;
      e.telegraphLean = 0;
      if (!noCoverHunt && e.coverColliderId >= 0) {
        e.aiState = 'cover_duck';
        e.stateTimer =
          e.squadRole === 'suppressor'
            ? 0.22 + Math.random() * 0.14
            : 0.28 + Math.random() * 0.2;
      }
    }
  }

  private slideBody(
    e: EnemyUnit,
    dirX: number,
    dirZ: number,
    totalDist: number,
    spatialHash: SpatialHash
  ): void {
    const steps = 3;
    const stepDist = totalDist / steps;
    const out = { x: e.x, z: e.z };
    let slammedWall = false;
    for (let s = 0; s < steps; s++) {
      const targetX = e.x + dirX * stepDist;
      const targetZ = e.z + dirZ * stepDist;
      spatialHash.resolveCircleMove(e.x, e.z, targetX, targetZ, 0.42, out);
      if (Math.hypot(out.x - targetX, out.z - targetZ) > 0.08) {
        slammedWall = true;
      }
      e.x = out.x;
      e.z = out.z;
    }
    if (slammedWall && totalDist >= 0.45 && e.alive && !e.bossKind) {
      e.hp = Math.max(1, e.hp - 14);
      e.staggerTimer = Math.max(e.staggerTimer, 0.45);
      e.flinchHunch = Math.max(e.flinchHunch, 0.85);
    }
  }

  private stepProjectiles(
    dt: number,
    playerX: number,
    playerZ: number,
    playerCrouching: boolean,
    playerInvulnerable: boolean,
    world: BuiltWorld,
    spatialHash: SpatialHash,
    fx: FxPoolManager,
    settings: GameSettings,
    onPlayerHit: (damage: number, dirX: number, dirZ: number) => void,
    onPerfectDodge?: () => void,
    onFriendlyFireKill?: (isElite: boolean) => void,
    onPlayerSuppressed?: (amount: number) => void
  ): void {
    let activeCount = 0;

    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (!p.active) continue;

      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }

      const stepDist = p.speed * dt;
      const highHit = spatialHash.raycast2D(p.x, p.z, p.dirX, p.dirZ, stepDist, -1, true);
      const maxHighDist = highHit ? highHit.dist : stepDist;
      let lowHit = spatialHash.raycast2D(
        p.x,
        p.z,
        p.dirX,
        p.dirZ,
        maxHighDist,
        -1,
        false,
        p.ignoreLowIds
      );

      // Standing/peeking player is exposed over low cover; crouching player is shielded
      if (lowHit && lowHit.collider.heightType === 'low' && !playerCrouching) {
        const pFx = playerX - p.x;
        const pFz = playerZ - p.z;
        const pProj = pFx * p.dirX + pFz * p.dirZ;
        const pPerpSq = pFx * pFx + pFz * pFz - pProj * pProj;
        if (pProj > lowHit.dist && pProj < 18.0 && pPerpSq <= 0.85 * 0.85) {
          p.ignoreLowIds.add(lowHit.collider.id);
          lowHit = null;
        }
      }

      const coverHit = lowHit ?? highHit;
      const travelDist = coverHit ? coverHit.dist : stepDist;

      // Test player segment overlap
      let playerHitT = Infinity;
      const pFx = playerX - p.x;
      const pFz = playerZ - p.z;
      const proj = pFx * p.dirX + pFz * p.dirZ;
      const perpSq = pFx * pFx + pFz * pFz - proj * proj;
      const pRad = playerCrouching ? 0.32 : 0.46;
      if (perpSq <= pRad * pRad) {
        const halfChord = Math.sqrt(pRad * pRad - perpSq);
        const enterT = proj - halfChord;
        const exitT = proj + halfChord;
        if (enterT <= travelDist && exitT >= 0) {
          playerHitT = Math.max(0, enterT);
        }
      }

      // Test enemy friendly fire for Heavy projectiles
      let ffTarget: EnemyUnit | null = null;
      let ffDist = travelDist;
      if (p.isHeavy) {
        const eRad = 0.5;
        for (let j = 0; j < this.enemies.length; j++) {
          const o = this.enemies[j];
          if (!o.alive || o.id === p.shooterId) continue;
          const eFx = o.x - p.x;
          const eFz = o.z - p.z;
          const eProj = eFx * p.dirX + eFz * p.dirZ;
          if (eProj < 0 || eProj > ffDist + eRad) continue;
          const ePerpSq = eFx * eFx + eFz * eFz - eProj * eProj;
          if (ePerpSq > eRad * eRad) continue;
          const hitDist = Math.max(0.05, eProj - Math.sqrt(eRad * eRad - ePerpSq));
          if (hitDist >= ffDist) continue;
          const enemyDucked = o.crouchAmount >= 0.55;
          if (enemyDucked && lowHit !== null && lowHit.dist < hitDist) continue;
          ffDist = hitDist;
          ffTarget = o;
        }
      }

      // Evaluate closest entity hit along segment
      if (playerHitT <= travelDist && (!ffTarget || playerHitT <= ffDist)) {
        if (!playerInvulnerable) {
          if (!p.suppressedPlayer) {
            p.suppressedPlayer = true;
            if (onPlayerSuppressed) onPlayerSuppressed(p.isHeavy ? 34 : 14);
          }
          onPlayerHit(p.damage, p.dirX, p.dirZ);
          p.active = false;
          continue;
        } else if (onPerfectDodge) {
          onPerfectDodge();
        }
      }

      if (ffTarget && ffDist <= travelDist) {
        if (ffTarget.bossKind === 'budelis' && ffTarget.bossFinalKneel) {
          p.active = false;
          continue;
        }
        const hx = p.x + p.dirX * ffDist;
        const hz = p.z + p.dirZ * ffDist;
        ffTarget.hp -= 28;
        ffTarget.hitFlashTimer = 0.09;
        const ffKbScale = ffTarget.bossKind ? 0.2 : 1.0;
        ffTarget.stumbleVelX = p.dirX * 6.5 * ffKbScale;
        ffTarget.stumbleVelZ = p.dirZ * 6.5 * ffKbScale;
        if (!ffTarget.bossKind) {
          ffTarget.staggerTimer = Math.max(ffTarget.staggerTimer, 0.35);
        }
        ffTarget.flinchHunch = 0.85 * (ffTarget.bossKind ? 0.4 : 1.0);
        this.alertEnemy(ffTarget, p.x, p.z);
        fx.spawnBloodSplatter(hx, p.y, hz, p.dirX, p.dirZ, ffTarget.hp <= 0 ? 1.45 : 1.0);

        if (!this.enforceBudelisFinalKneel(ffTarget, fx)) {
          if (ffTarget.hp <= 0) {
            ffTarget.fallYaw = Math.atan2(p.dirX, p.dirZ);
            this.finalizeEnemyDeath(ffTarget, false, { dirX: p.dirX, dirZ: p.dirZ, force: 1.35 });
            const elite = isEliteArchetype(ffTarget.archetype);
            this.onAllyCollapsed(ffTarget.x, ffTarget.z, settings);
            if (onFriendlyFireKill) onFriendlyFireKill(elite);
          } else if (
            !ffTarget.bossKind &&
            isEliteArchetype(ffTarget.archetype) &&
            !ffTarget.finishable &&
            ffTarget.hp <= ffTarget.maxHp * 0.32
          ) {
            ffTarget.finishable = true;
            ffTarget.finishableTimer = 4.5;
            ffTarget.aimGlintActive = false;
            ffTarget.aimGlintMesh.visible = false;
            if (ffTarget.laserMesh) ffTarget.laserMesh.visible = false;
          }
        }

        p.active = false;
        continue;
      }

      // Apply suppression once when hostile projectile whizzes within 1.6u of the player
      if (!p.suppressedPlayer && !playerInvulnerable && onPlayerSuppressed) {
        const clampedT = Math.max(0, Math.min(travelDist, proj));
        const dx = p.x + p.dirX * clampedT - playerX;
        const dz = p.z + p.dirZ * clampedT - playerZ;
        if (dx * dx + dz * dz <= 1.6 * 1.6) {
          p.suppressedPlayer = true;
          onPlayerSuppressed(p.isHeavy ? 34 : 14);
        }
      }

      if (coverHit) {
        const hy =
          coverHit.collider.heightType === 'low'
            ? Math.min(coverHit.collider.topY * 0.82, p.y)
            : p.y;
        const kind = coverHit.collider.kind;
        if (kind === 'car') {
          const carDmg = p.damage >= 13 ? 11 : 9;
          const res = world.hitCar(
            coverHit.collider.refIndex,
            coverHit.x,
            coverHit.z,
            p.dirX,
            p.dirZ,
            carDmg
          );
          fx.spawnCarHitEffects(
            coverHit.x,
            hy,
            coverHit.z,
            p.dirX,
            p.dirZ,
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
          world.hitTree(coverHit.collider.refIndex, p.dirX, p.dirZ);
          fx.spawnChipBurst(coverHit.x, hy, coverHit.z, -p.dirX, -p.dirZ, 4, 0x8f7252, 0.8);
        } else {
          const hitInfo = world.hitStructure(
            coverHit.collider,
            coverHit.x,
            hy,
            coverHit.z,
            p.dirX,
            p.dirZ,
            p.damage >= 13 ? 12 : 10
          );
          fx.spawnStructureHitEffects(coverHit.x, hy, coverHit.z, p.dirX, p.dirZ, hitInfo, false);
        }
        p.active = false;
        continue;
      }

      p.x += p.dirX * stepDist;
      p.z += p.dirZ * stepDist;

      this.tmpPos.set(p.x, p.y, p.z);
      this.tmpEuler.set(0, p.yaw, 0);
      this.tmpProjQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.set(p.scale, p.scale, p.scale);
      this.tmpMatrix.compose(this.tmpPos, this.tmpProjQuat, this.tmpScale);
      this.projMesh.setMatrixAt(activeCount, this.tmpMatrix);
      activeCount++;
    }

    this.projMesh.count = activeCount;
    if (activeCount > 0 || this.prevActiveProjectiles > 0) {
      this.projMesh.instanceMatrix.needsUpdate = true;
    }
    this.prevActiveProjectiles = activeCount;
  }

  private launchEnemyGrenadeTo(
    e: EnemyUnit,
    targetX: number,
    targetZ: number,
    duration: number,
    fx: FxPoolManager,
    emitSmoke = true
  ): void {
    let slot: EnemyGrenade | null = null;
    let oldest = this.grenades[0];
    for (let i = 0; i < this.grenades.length; i++) {
      const g = this.grenades[i];
      if (!g.active) {
        slot = g;
        break;
      }
      if (g.elapsed > oldest.elapsed) oldest = g;
    }
    if (!slot) slot = oldest;
    if (!slot) return;

    e.gunGroup.updateWorldMatrix(true, true);
    e.muzzleAnchor.getWorldPosition(this.tmpMuzzlePos);
    const sx = this.tmpMuzzlePos.x;
    const sy = Math.max(1.05, this.tmpMuzzlePos.y);
    const sz = this.tmpMuzzlePos.z;

    slot.active = true;
    slot.startX = sx;
    slot.startY = sy;
    slot.startZ = sz;
    slot.targetX = targetX;
    slot.targetZ = targetZ;
    slot.elapsed = 0;
    slot.duration = duration;
    slot.fuseTimer = 0.45;
    slot.landed = false;
    slot.trailAccum = 0;
    slot.bodyMesh.position.set(sx, sy, sz);
    slot.bodyMesh.visible = true;

    e.muzzleFlashTimer = 0.06;
    e.shoulderKick = Math.max(e.shoulderKick, 0.55);
    if (emitSmoke) {
      fx.spawnSmoke(
        sx,
        sy,
        sz,
        Math.sin(e.yaw) * 0.9,
        0.65,
        Math.cos(e.yaw) * 0.9,
        0.24,
        0x9aa2a8,
        0.55,
        0.8
      );
    }
  }

  private launchEnemyGrenade(
    e: EnemyUnit,
    playerX: number,
    playerZ: number,
    fx: FxPoolManager
  ): void {
    this.launchEnemyGrenadeTo(e, playerX, playerZ, 1.25, fx, true);
  }

  private stepGrenades(
    dt: number,
    playerX: number,
    playerZ: number,
    playerInvulnerable: boolean,
    world: BuiltWorld,
    spatialHash: SpatialHash,
    fx: FxPoolManager,
    settings: GameSettings,
    onPlayerHit: (damage: number, dirX: number, dirZ: number) => void,
    onPerfectDodge?: () => void,
    onFriendlyFireKill?: (isElite: boolean) => void,
    onEnemyExplosion?: (x: number, z: number, radius: number) => void
  ): void {
    for (let i = 0; i < this.grenades.length; i++) {
      const g = this.grenades[i];
      if (!g.active) continue;

      g.trailAccum += dt;
      let detonateNow = false;

      if (!g.landed) {
        g.elapsed += dt;
        const t = Math.min(1, g.elapsed / Math.max(0.05, g.duration));
        const gx = g.startX + (g.targetX - g.startX) * t;
        const gz = g.startZ + (g.targetZ - g.startZ) * t;
        const gy = (1 - t) * g.startY + t * 0.16 + Math.sin(t * Math.PI) * 3.6;

        g.bodyMesh.position.set(gx, gy, gz);
        g.bodyMesh.rotation.x += dt * 8.0;
        g.bodyMesh.rotation.z += dt * 5.6;

        if (g.trailAccum >= 0.045) {
          g.trailAccum = 0;
          fx.spawnSmoke(gx, gy, gz, (Math.random() - 0.5) * 0.3, 0.35, (Math.random() - 0.5) * 0.3, 0.16, 0xbec6cc, 0.45, 0.9);
          fx.spawnChipBurst(gx, gy, gz, 0, 0, 1, 0xff9b38, 0.45);
        }

        if (t >= 1) {
          g.landed = true;
          g.trailAccum = 0;
          fx.spawnSmoke(g.targetX, 0.16, g.targetZ, 0, 0.55, 0, 0.28, 0xaba498, 0.45, 1.1);
          fx.spawnChipBurst(g.targetX, 0.18, g.targetZ, 0, 1, 4, 0xffaa44, 0.75);
        }
      } else {
        // Short physical ground fuse (0.45s) with tiny bounce + hissing sparks so player reads danger naturally
        g.fuseTimer -= dt;
        const bounceH = Math.max(0, Math.sin(Math.min(1, (0.45 - g.fuseTimer) / 0.18) * Math.PI)) * 0.28;
        g.bodyMesh.position.set(g.targetX, 0.14 + bounceH, g.targetZ);
        g.bodyMesh.rotation.x += dt * 4.0;
        const led = g.bodyMesh.children[0];
        if (led) {
          const blink = Math.sin((0.45 - g.fuseTimer) * 44) > 0;
          led.visible = blink;
          led.scale.setScalar(blink ? 1.55 : 0.8);
        }
        if (g.trailAccum >= 0.07) {
          g.trailAccum = 0;
          fx.spawnChipBurst(g.targetX, 0.22 + bounceH, g.targetZ, 0, 1, 3, 0xff8a24, 0.85);
          fx.spawnSmoke(g.targetX, 0.24, g.targetZ, 0, 0.75, 0, 0.2, 0xd8dce0, 0.36, 0.9);
        }
        if (g.fuseTimer <= 0) {
          detonateNow = true;
        }
      }

      if (detonateNow) {
        g.active = false;
        g.landed = false;
        g.bodyMesh.visible = false;

        const pdx = playerX - g.targetX;
        const pdz = playerZ - g.targetZ;
        const pDist = Math.hypot(pdx, pdz);
        if (pDist <= 2.6) {
          if (!playerInvulnerable) {
            const dirX = pDist > 0.001 ? pdx / pDist : 0;
            const dirZ = pDist > 0.001 ? pdz / pDist : 1;
            onPlayerHit(24, dirX, dirZ);
          } else if (onPerfectDodge) {
            onPerfectDodge();
          }
        }

        // Grenadier friendly fire: damage & knockback nearby enemies in 2.8u radius
        const enemyBlastR = 2.8;
        const enemyBlastRSq = enemyBlastR * enemyBlastR;
        for (let j = 0; j < this.enemies.length; j++) {
          const o = this.enemies[j];
          if (!o.alive) continue;
          if (
            o.bossKind === 'pirotechnikas' ||
            (o.bossKind === 'budelis' && o.bossFinalKneel)
          ) {
            continue;
          }
          const edx = o.x - g.targetX;
          const edz = o.z - g.targetZ;
          const edSq = edx * edx + edz * edz;
          if (edSq > enemyBlastRSq) continue;
          const eDist = Math.sqrt(edSq);
          const enx = eDist > 0.001 ? edx / eDist : 0;
          const enz = eDist > 0.001 ? edz / eDist : 1;
          const falloff = Math.max(0.35, 1 - (eDist / enemyBlastR) * 0.65);

          o.hp -= 55 * falloff;
          o.hitFlashTimer = 0.12;
          this.alertEnemy(o, g.targetX, g.targetZ);
          fx.spawnBloodSplatter(o.x, 1.05, o.z, enx, enz, o.hp <= 0 ? 1.45 : 1.0);

          if (this.enforceBudelisFinalKneel(o, fx)) {
            continue;
          }

          if (o.hp <= 0) {
            o.fallYaw = Math.atan2(enx, enz);
            this.finalizeEnemyDeath(o, false, { dirX: enx, dirZ: enz, force: 1.6 * falloff });
            const elite = isEliteArchetype(o.archetype);
            this.onAllyCollapsed(o.x, o.z, settings);
            if (onFriendlyFireKill) onFriendlyFireKill(elite);
          } else {
            const bossKbScale = o.bossKind ? 0.2 : 1.0;
            o.stumbleVelX = enx * 7.5 * falloff * bossKbScale;
            o.stumbleVelZ = enz * 7.5 * falloff * bossKbScale;
            if (!o.bossKind) {
              o.staggerTimer = Math.max(o.staggerTimer, 0.45);
            }
            o.flinchHunch = 1.05 * (o.bossKind ? 0.4 : 1.0);
            if (isEliteArchetype(o.archetype)) {
              if (o.archetype === 'shield' && !o.bossShieldBroken) {
                if (o.bossKind === 'taranas') {
                  o.shieldStaggerTimer = Math.max(o.shieldStaggerTimer, 1.4);
                  o.bossSubState = 'stunned';
                  o.bossSubTimer = Math.max(o.bossSubTimer, 1.4);
                  if (o.bossTelegraphMesh) o.bossTelegraphMesh.visible = false;
                } else if (!o.shieldOverheated) {
                  this.triggerShieldOverheat(o, o.x, 1.15, o.z, enx, enz, settings, fx);
                } else {
                  o.shieldStaggerTimer = Math.max(o.shieldStaggerTimer, 1.0);
                }
              } else if (!o.bossKind && !o.finishable && o.hp <= o.maxHp * 0.32) {
                o.finishable = true;
                o.finishableTimer = 4.5;
                o.aimGlintActive = false;
                o.aimGlintMesh.visible = false;
                if (o.laserMesh) o.laserMesh.visible = false;
              }
            }
          }
        }

        // Grenadier blast can also damage nearby vehicles
        for (let j = 0; j < world.carStates.length; j++) {
          const cs = world.carStates[j];
          if (cs.state === 'burned_out' || cs.state === 'exploded') continue;
          const cdx = cs.placement.x - g.targetX;
          const cdz = cs.placement.z - g.targetZ;
          const cDist = Math.hypot(cdx, cdz);
          if (cDist <= 3.2) {
            const cnx = cDist > 0.001 ? cdx / cDist : 0;
            const cnz = cDist > 0.001 ? cdz / cDist : 1;
            const cFall = Math.max(0.35, 1 - (cDist / 3.2) * 0.65);
            const res = world.hitCar(
              j,
              cs.placement.x,
              cs.placement.z,
              cnx,
              cnz,
              Math.round(48 * cFall)
            );
            fx.spawnCarHitEffects(
              cs.placement.x,
              0.9,
              cs.placement.z,
              cnx,
              cnz,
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
          }
        }

        fx.spawnGrenadeExplosion(g.targetX, g.targetZ, 3.6);
        onEnemyExplosion?.(g.targetX, g.targetZ, 3.6);
      }
    }
  }

  update(
    dt: number,
    playerX: number,
    playerZ: number,
    playerCrouching: boolean,
    playerInvulnerable: boolean,
    world: BuiltWorld,
    spatialHash: SpatialHash,
    fx: FxPoolManager,
    settings: GameSettings,
    isWorldOnScreen: (wx: number, wy: number, wz: number) => boolean,
    onPlayerHit: (damage: number, dirX: number, dirZ: number) => void,
    onPerfectDodge?: () => void,
    onFriendlyFireKill?: (isElite: boolean) => void,
    onPlayerSuppressed?: (amount: number) => void,
    onEnemyExplosion?: (x: number, z: number, radius: number) => void
  ): void {
    this.elapsedTime += dt;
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

    this.leaderPositions.length = 0;
    let livingCount = 0;
    let visibleCorpses = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const o = this.enemies[i];
      if (o.alive) {
        livingCount++;
        if (o.isSquadLeader) {
          this.leaderPositions.push({ x: o.x, z: o.z });
        }
      } else if (!o.corpseDecomposed && o.root.visible) {
        visibleCorpses++;
      }
    }
    const MAX_VISIBLE_CORPSES = 22;
    if (visibleCorpses > MAX_VISIBLE_CORPSES) {
      let toCull = visibleCorpses - MAX_VISIBLE_CORPSES;
      for (let i = 0; i < this.enemies.length && toCull > 0; i++) {
        const o = this.enemies[i];
        if (!o.alive && !o.corpseDecomposed && o.ragdollSettled && o.root.visible) {
          o.corpseDecomposed = true;
          o.root.visible = false;
          const moundScale = o.bossKind ? 1.4 : o.archetype === 'heavy' ? 1.2 : 0.95;
          fx.spawnDustMound(o.x, o.z, moundScale);
          toCull--;
        }
      }
    }
    const noCoverHunt = true;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];

      if (!e.alive) {
        if (e.laserMesh) e.laserMesh.visible = false;
        if (e.bossTelegraphMesh) e.bossTelegraphMesh.visible = false;
        if (e.corpseDecomposed) continue;

        if (!e.ragdollSettled) {
          e.ragdollTimer += dt;
          // Integrate horizontal slide with cobblestone friction & wall collisions
          const velSpd = Math.hypot(e.ragdollVelX, e.ragdollVelZ);
          if (velSpd > 0.04) {
            spatialHash.resolveCircleMove(
              e.x,
              e.z,
              e.x + e.ragdollVelX * dt,
              e.z + e.ragdollVelZ * dt,
              0.42,
              moveOut
            );
            e.x = moveOut.x;
            e.z = moveOut.z;
            const fric = Math.max(0, 1 - dt * (e.ragdollHitGround ? 8.5 : 3.2));
            e.ragdollVelX *= fric;
            e.ragdollVelZ *= fric;
          } else {
            e.ragdollVelX = 0;
            e.ragdollVelZ = 0;
          }

          // Vertical drop / buckle under gravity with subtle single bounce on impact
          e.ragdollPelvisVelY -= 15.5 * dt;
          e.ragdollPelvisY += e.ragdollPelvisVelY * dt;
          const groundFloorY = e.ragdollMode === 'crumple' ? -0.44 : -0.52;
          if (e.ragdollPelvisY <= groundFloorY) {
            e.ragdollPelvisY = groundFloorY;
            if (!e.ragdollHitGround) {
              e.ragdollHitGround = true;
              fx.spawnSmoke(e.x, 0.12, e.z, (Math.random() - 0.5) * 0.4, 0.28, (Math.random() - 0.5) * 0.4, 0.24, 0x8d877d, 0.48, 1.0);
              e.ragdollPelvisVelY = Math.min(1.1, Math.abs(e.ragdollPelvisVelY) * 0.22);
            } else {
              e.ragdollPelvisVelY = 0;
            }
          }

          // Angular torque acceleration & settling into final ground pose
          const pitchErr = e.ragdollPitchTarget - e.ragdollPitch;
          e.ragdollPitchVel += (pitchErr * 34 - e.ragdollPitchVel * 7.2) * dt;
          e.ragdollPitch += e.ragdollPitchVel * dt;

          const rollErr = e.ragdollRollTarget - e.ragdollRoll;
          e.ragdollRollVel += (rollErr * 30 - e.ragdollRollVel * 7.0) * dt;
          e.ragdollRoll += e.ragdollRollVel * dt;

          e.fallYaw = wrapAngle(e.fallYaw + e.ragdollYawVel * dt);
          e.ragdollYawVel *= Math.max(0, 1 - dt * (e.ragdollHitGround ? 9.5 : 3.5));

          const prog = Math.min(1, e.ragdollTimer / 0.52);
          const ease = 1 - Math.pow(1 - prog, 2.1);
          const s = e.ragdollLimbSeeds;

          e.root.position.set(e.x, 0, e.z);
          e.root.rotation.y = e.fallYaw;
          e.bodyPivot.rotation.set(e.ragdollPitch, 0, e.ragdollRoll);
          const pivotY = Math.max(0.1, 0.18 + (e.ragdollPelvisY - groundFloorY) * 0.45);
          e.bodyPivot.position.y = e.ragdollMode === 'crumple' ? pivotY * 0.85 : pivotY;

          if (e.ragdollMode === 'crumple') {
            // Knees buckle under, torso folds forward/sideways, head droops
            e.torsoGroup.rotation.set(ease * (0.42 + s[0] * 0.16), s[1] * 0.25 * ease, s[2] * 0.22 * ease);
            e.headGroup.rotation.set(ease * (0.48 + s[3] * 0.2), s[4] * 0.35 * ease, 0);
            e.leftHipPivot.rotation.x = -ease * (0.95 + s[0] * 0.25);
            e.leftKneePivot.rotation.x = ease * (1.65 + s[1] * 0.25);
            e.rightHipPivot.rotation.x = -ease * (0.85 + s[2] * 0.25);
            e.rightKneePivot.rotation.x = ease * (1.55 + s[3] * 0.25);
          } else {
            // Knockback / side sprawl with asymmetric splayed limbs
            e.torsoGroup.rotation.set(ease * (0.18 + s[0] * 0.22), s[1] * 0.32 * ease, s[2] * 0.28 * ease);
            e.headGroup.rotation.set(ease * (0.25 + s[3] * 0.3), s[4] * 0.45 * ease, s[5] * 0.25 * ease);
            e.leftHipPivot.rotation.x = -ease * (0.35 + s[0] * 0.45);
            e.leftKneePivot.rotation.x = ease * (0.55 + Math.abs(s[1]) * 0.65);
            e.rightHipPivot.rotation.x = -ease * (0.25 + s[2] * 0.45);
            e.rightKneePivot.rotation.x = ease * (0.45 + Math.abs(s[3]) * 0.65);
          }

          e.leftArmGroup.rotation.set((-0.75 + s[4] * 0.65) * ease, (0.35 + s[0] * 0.45) * ease, s[2] * 0.45 * ease);
          e.leftElbowPivot.rotation.x = (-0.45 - Math.abs(s[5]) * 0.65) * ease;
          e.rightArmGroup.rotation.set((-0.55 + s[5] * 0.65) * ease, (-0.35 + s[1] * 0.45) * ease, s[3] * 0.45 * ease);
          e.rightElbowPivot.rotation.x = (-0.4 - Math.abs(s[4]) * 0.65) * ease;
          e.shadowMesh.scale.setScalar(1 + ease * 0.45);

          if (
            e.ragdollTimer >= 0.85 ||
            (e.ragdollHitGround &&
              velSpd < 0.06 &&
              Math.abs(e.ragdollPitchVel) < 0.12 &&
              Math.abs(e.ragdollRollVel) < 0.12)
          ) {
            e.ragdollSettled = true;
            e.collapsing = false;
            e.shadowMesh.visible = false;
          }
        }

        // Slow, natural corpse darkening over 15–30 seconds
        if (e.corpseFade < 1) {
          e.corpseFade = Math.min(1, e.corpseFade + dt / Math.max(1, e.corpseFadeDuration));
          for (let m = 0; m < e.bodyMats.length; m++) {
            const mat = e.bodyMats[m];
            mat.color.setHex(e.baseColors[m]).lerp(this.corpseColor, e.corpseFade);
            mat.emissive.setHex(0x000000);
          }
          if (e.shieldMat) {
            e.shieldMat.color
              .setHex(e.bossKind === 'taranas' ? 0x2b2226 : 0x22272d)
              .lerp(this.corpseColor, e.corpseFade);
            e.shieldMat.emissive.setHex(0x000000);
          }
        }

        // Every 3 waves, settled corpses gradually crumble into interactive physics dust mounds
        if (e.ragdollSettled && this.currentWave - e.deathWave >= 3) {
          e.corpseDecomposeProgress = Math.min(1, e.corpseDecomposeProgress + dt / 1.6);
          const dp = e.corpseDecomposeProgress;
          e.bodyPivot.scale.y = Math.max(0.06, 1 - dp * 0.94);
          e.bodyPivot.position.y = Math.max(0.01, 0.1 * (1 - dp));
          if (Math.random() < dt * 3.5) {
            fx.spawnSmoke(
              e.x + (Math.random() - 0.5) * 0.45,
              0.12,
              e.z + (Math.random() - 0.5) * 0.45,
              (Math.random() - 0.5) * 0.25,
              0.25,
              (Math.random() - 0.5) * 0.25,
              0.2,
              0x5e5a53,
              0.55,
              0.9
            );
          }
          if (dp >= 1) {
            e.corpseDecomposed = true;
            e.root.visible = false;
            const moundScale = e.bossKind ? 1.45 : e.archetype === 'heavy' ? 1.25 : 1.0;
            fx.spawnDustMound(e.x, e.z, moundScale);
          }
        }
        continue;
      }

      if (e.leaderBeaconMat) {
        const lp = 0.72 + 0.28 * Math.sin(this.elapsedTime * 7.5 + e.id);
        e.leaderBeaconMat.color.setRGB(1.0, 0.84 * lp, 0.28 * lp);
      }

      let suppDecayMul = 1.0;
      for (let li = 0; li < this.leaderPositions.length; li++) {
        const lpos = this.leaderPositions[li];
        const ldx = e.x - lpos.x;
        const ldz = e.z - lpos.z;
        if (ldx * ldx + ldz * ldz <= 14.0 * 14.0) {
          suppDecayMul = 2.0;
          break;
        }
      }

      e.muzzleFlashTimer = Math.max(0, e.muzzleFlashTimer - dt);
      e.calloutCooldown = Math.max(0, e.calloutCooldown - dt);
      if (e.hitFlashTimer > 0) e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
      if (e.shieldStaggerTimer > 0) e.shieldStaggerTimer = Math.max(0, e.shieldStaggerTimer - dt);
      if (e.freezeTimer > 0) {
        e.freezeTimer = Math.max(0, e.freezeTimer - dt);
        if (e.freezeTimer <= 0) e.iceOverlay.visible = false;
      }
      if (e.bossFinalKneel) {
        e.finishable = true;
        e.finishableTimer = 99;
      } else if (e.finishable && !e.executionLocked) {
        e.finishableTimer = Math.max(0, e.finishableTimer - dt);
        if (e.finishableTimer <= 0) {
          e.finishable = false;
        }
      }

      for (let m = 0; m < e.bodyMats.length; m++) {
        const mat = e.bodyMats[m];
        mat.color.setHex(e.baseColors[m]);
        if (e.hitFlashTimer > 0) {
          mat.emissive.setHex(0xbcc6d0);
        } else if (e.finishable) {
          if (e.freezeTimer > 0) {
            mat.color.lerp(this.frostColor, 0.55);
          }
          const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(this.elapsedTime * 11.0 + e.id));
          mat.emissive.copy(this.finishableEmissive).multiplyScalar(pulse);
        } else if (e.freezeTimer > 0) {
          mat.color.lerp(this.frostColor, 0.55);
          mat.emissive.setHex(0x163847);
        } else if (e.bossEnraged || (e.bossKind === 'budelis' && e.bossPhase >= 3)) {
          const pulse = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(this.elapsedTime * 10.0 + e.id));
          mat.emissive.copy(this.enrageEmissive).multiplyScalar(pulse);
        } else {
          mat.emissive.setHex(0x13161b);
        }
      }

      e.staggerTimer = Math.max(0, e.staggerTimer - dt);
      e.flinchTwist *= Math.max(0, 1 - dt * 8.5);
      e.flinchHunch *= Math.max(0, 1 - dt * 7.2);
      e.shoulderKick *= Math.max(0, 1 - dt * 10.0);

      if (e.archetype === 'shield') {
        if (e.bossShieldBroken) {
          if (e.shieldGroup) e.shieldGroup.visible = false;
          e.shieldHeat = 0;
          e.shieldHeatFrac = 0;
          e.shieldRecoil = 0;
        } else {
          const shieldCap =
            e.bossKind === 'taranas'
              ? settings.shieldHeatCapacity * 1.45
              : settings.shieldHeatCapacity;
          e.shieldRecoil *= Math.max(0, 1 - dt * 14.0);
          if (e.shieldOverheated) {
            if (!e.executionLocked) {
              e.shieldRestTimer = Math.max(0, e.shieldRestTimer - dt);
            }
            e.shieldHeatFrac = Math.max(
              0,
              e.shieldRestTimer / Math.max(0.1, settings.shieldRestDuration)
            );
            if (e.shieldRestTimer > 0) {
              e.finishable = true;
              e.shieldSmokeAccum += dt;
              if (e.shieldSmokeAccum >= 0.16 && e.freezeTimer <= 0) {
                e.shieldSmokeAccum = 0;
                const sx = e.x - Math.cos(e.yaw) * 0.36;
                const sz = e.z + Math.sin(e.yaw) * 0.36;
                fx.spawnSmoke(
                  sx + (Math.random() - 0.5) * 0.14,
                  1.28,
                  sz + (Math.random() - 0.5) * 0.14,
                  (Math.random() - 0.5) * 0.35,
                  0.85 + Math.random() * 0.35,
                  (Math.random() - 0.5) * 0.35,
                  0.22,
                  0xb5bec4,
                  0.62,
                  1.1
                );
              }
            } else {
              e.shieldOverheated = false;
              e.shieldHeat = 0;
              e.shieldHeatFrac = 0;
              e.finishable = false;
              e.finishableTimer = 0;
              e.shieldStaggerTimer = 0;
            }
          } else {
            if (e.shieldHitDelay > 0) {
              e.shieldHitDelay = Math.max(0, e.shieldHitDelay - dt);
            } else if (e.shieldHeat > 0) {
              e.shieldHeat = Math.max(0, e.shieldHeat - 28.0 * dt);
            }
            e.shieldHeatFrac = Math.min(1.0, e.shieldHeat / Math.max(1, shieldCap));
          }

          if (e.shieldMat) {
            const baseShieldHex = e.bossKind === 'taranas' ? 0x2b2226 : 0x22272d;
            if (e.freezeTimer > 0) {
              e.shieldMat.color.setHex(baseShieldHex).lerp(this.frostColor, 0.55);
              e.shieldMat.emissive.setHex(0x163847);
            } else {
              e.shieldMat.color.setHex(baseShieldHex);
              const hf = e.shieldHeatFrac;
              if (hf <= 0.005) {
                e.shieldMat.emissive.setHex(0x000000);
              } else if (hf < 0.5) {
                this.shieldEmissiveScratch
                  .copy(this.shieldHeatCold)
                  .lerp(this.shieldHeatMid, hf * 2.0);
                e.shieldMat.emissive.copy(this.shieldEmissiveScratch);
              } else {
                this.shieldEmissiveScratch
                  .copy(this.shieldHeatMid)
                  .lerp(this.shieldHeatHot, (hf - 0.5) * 2.0);
                e.shieldMat.emissive.copy(this.shieldEmissiveScratch);
              }
            }
          }
        }
      }

      if (e.executionLocked) {
        e.vx = 0;
        e.vz = 0;
        e.stumbleVelX = 0;
        e.stumbleVelZ = 0;
        e.sprinting = false;
        e.planted = true;
        e.meleeWindupTimer = 0;
        e.meleeLungeTimer = 0;
        e.heavyAimLocked = false;
        e.aimGlintActive = false;
        e.aimGlintMesh.visible = false;
        if (e.laserMesh) e.laserMesh.visible = false;
        if (e.bossTelegraphMesh) e.bossTelegraphMesh.visible = false;
        e.crouchAmount = 0.45;
        this.applyPose(e, 0);
        continue;
      }

      if (Math.hypot(e.stumbleVelX, e.stumbleVelZ) > 0.05) {
        spatialHash.resolveCircleMove(
          e.x,
          e.z,
          e.x + e.stumbleVelX * dt,
          e.z + e.stumbleVelZ * dt,
          e.collisionRadius,
          moveOut
        );
        e.x = moveOut.x;
        e.z = moveOut.z;
        const drag = Math.max(0, 1 - dt * 6.8);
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
        e.meleeWindupTimer = 0;
        e.meleeLungeTimer = 0;
        e.heavyAimLocked = false;
        if (e.laserMesh) e.laserMesh.visible = false;
        if (e.bossTelegraphMesh) e.bossTelegraphMesh.visible = false;
        this.applyPose(e, 0);
        continue;
      }

      if (e.finishable) {
        e.vx = 0;
        e.vz = 0;
        e.sprinting = false;
        e.planted = true;
        e.meleeWindupTimer = 0;
        e.meleeLungeTimer = 0;
        e.heavyAimLocked = false;
        e.aimGlintActive = false;
        e.aimGlintMesh.visible = false;
        if (e.laserMesh) e.laserMesh.visible = false;
        if (e.bossTelegraphMesh) e.bossTelegraphMesh.visible = false;
        e.telegraphLean = 0;
        e.aimRaiseAmount = 0;
        e.crouchAmount = e.bossFinalKneel ? 0.68 : 0.45;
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
        e.archetype === 'heavy'
          ? 16.0
          : e.archetype === 'shield'
            ? 11.0
            : e.archetype === 'grenadier'
              ? 16.5
              : e.archetype === 'rusher'
                ? 12.0
                : 14.8;
      e.onScreen =
        distP <= (e.archetype === 'heavy' ? 18.0 : 16.5) && isWorldOnScreen(e.x, 1.1, e.z);
      e.aiThinkTimer -= dt;
      e.stateTimer -= dt;

      // Unalerted Ambient Routines + Vision Cone Detection
      if (!e.alerted) {
        e.aimRaiseAmount += (0 - e.aimRaiseAmount) * Math.min(1, dt * 6);
        e.telegraphLean += (0 - e.telegraphLean) * Math.min(1, dt * 6);
        e.aimGlintActive = false;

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
            const spd = e.aiState === 'ambient_inspect' ? 0.9 : 0.96;
            let mx = (wx / wDist) * spd;
            let mz = (wz / wDist) * spd;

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
        if (e.laserMesh) e.laserMesh.visible = false;
        this.applyPose(e, moveSpeed);
        continue;
      } else if (e.staggerTimer <= 0.05) {
        if (e.archetype === 'rusher') {
          e.suppression = 0;
          e.reloading = false;
          e.aimGlintActive = false;
          e.aimGlintMesh.visible = false;
          e.telegraphLean = 0;
          e.aimRaiseAmount = 0.45;
          e.avoidTimer = Math.max(0, e.avoidTimer - dt);
          e.meleeCooldown = Math.max(0, e.meleeCooldown - dt);
          e.lastKnownPlayerX = playerX;
          e.lastKnownPlayerZ = playerZ;
          if (!e.hasSpottedPlayer && e.onScreen) {
            e.hasSpottedPlayer = true;
            this.tryTriggerCallout(e, 'spot');
          }

          if (e.meleeLungeTimer > 0) {
            e.meleeLungeTimer = Math.max(0, e.meleeLungeTimer - dt);
            e.sprinting = true;
            e.planted = false;
            e.crouchAmount += (0 - e.crouchAmount) * Math.min(1, dt * 14);
            const lungeSpd = 11.4;
            e.vx = e.meleeLungeDirX * lungeSpd;
            e.vz = e.meleeLungeDirZ * lungeSpd;
            moveSpeed = lungeSpd;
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
            e.walkPhase += dt * 24;
            e.yaw = Math.atan2(e.meleeLungeDirX, e.meleeLungeDirZ);

            const postDist = Math.hypot(playerX - e.x, playerZ - e.z);
            if (!e.meleeLungeHitDone && (postDist <= 1.65 || (e.meleeLungeTimer <= 0 && postDist <= 2.1))) {
              e.meleeLungeHitDone = true;
              e.shoulderKick = 1.0;
              if (!playerInvulnerable) {
                onPlayerHit(Math.round(16 * e.damageMul), e.meleeLungeDirX, e.meleeLungeDirZ);
              } else if (onPerfectDodge) {
                onPerfectDodge();
              }
            }
            if (e.meleeLungeTimer <= 0) {
              e.meleeCooldown = 1.15;
            }
          } else if (e.meleeWindupTimer > 0) {
            e.vx = 0;
            e.vz = 0;
            moveSpeed = 0;
            e.planted = true;
            e.sprinting = false;
            e.crouchAmount += (0.58 - e.crouchAmount) * Math.min(1, dt * 16);
            const desiredYaw = Math.atan2(dirPX, dirPZ);
            e.yaw = wrapAngle(e.yaw + wrapAngle(desiredYaw - e.yaw) * Math.min(1, dt * 16.0));
            e.meleeLungeDirX = dirPX;
            e.meleeLungeDirZ = dirPZ;
            e.meleeWindupTimer -= dt;
            if (e.meleeWindupTimer <= 0) {
              e.meleeWindupTimer = 0;
              e.meleeLungeTimer = 0.24;
              e.meleeLungeHitDone = false;
              e.shoulderKick = 0.7;
            }
          } else if (
            distP <= 4.4 &&
            e.meleeCooldown <= 0 &&
            (distP <= 1.85 || !spatialHash.raycast2D(e.x, e.z, dirPX, dirPZ, Math.max(0.2, distP - 0.3), -1, true))
          ) {
            e.vx = 0;
            e.vz = 0;
            moveSpeed = 0;
            e.planted = true;
            e.sprinting = false;
            e.meleeWindupTimer = 0.36;
            e.meleeLungeDirX = dirPX;
            e.meleeLungeDirZ = dirPZ;
            const desiredYaw = Math.atan2(dirPX, dirPZ);
            e.yaw = wrapAngle(e.yaw + wrapAngle(desiredYaw - e.yaw) * Math.min(1, dt * 16.0));
          } else {
            e.crouchAmount += (0 - e.crouchAmount) * Math.min(1, dt * 10);
            e.planted = false;
            e.sprinting = true;
            let goalX = playerX;
            let goalZ = playerZ;
            if (distP > 5.5) {
              const flankFade = Math.min(1.0, (distP - 5.5) / 3.0);
              const lat = e.rusherFlankOffset * flankFade;
              goalX = playerX + (-dirPZ) * lat;
              goalZ = playerZ + dirPX * lat;
            }
            const gdx = goalX - e.x;
            const gdz = goalZ - e.z;
            const gDist = Math.hypot(gdx, gdz) || 0.001;
            const baseAng = Math.atan2(gdx / gDist, gdz / gDist);
            const weaveScale = distP > 3.2 ? 1.0 : Math.max(0, (distP - 2.0) / 1.2);
            const weaveAng = Math.sin(this.elapsedTime * 3.8 + e.id * 1.7) * 0.18 * weaveScale;
            let chaseDirX = Math.sin(baseAng + weaveAng);
            let chaseDirZ = Math.cos(baseAng + weaveAng);

            if (distP > 3.8 && spatialHash.sampleFlowDir(e.x, e.z, this.flowDirScratch)) {
              const flowAng = Math.atan2(this.flowDirScratch.x, this.flowDirScratch.z);
              chaseDirX = Math.sin(flowAng + weaveAng * 0.65);
              chaseDirZ = Math.cos(flowAng + weaveAng * 0.65);
            }

            if (distP < 1.35 && e.meleeCooldown > 0) {
              chaseDirX = -dirPZ * e.flankSign * 0.85;
              chaseDirZ = dirPX * e.flankSign * 0.85;
            } else if (e.avoidTimer > 0) {
              chaseDirX = chaseDirX * 0.45 - chaseDirZ * e.avoidSign * 0.88;
              chaseDirZ = chaseDirZ * 0.45 + chaseDirX * e.avoidSign * 0.88;
            }

            const rusherSpd = settings.rusherSpeed;
            let targetVx = chaseDirX * rusherSpd;
            let targetVz = chaseDirZ * rusherSpd;

            for (let j = 0; j < this.enemies.length; j++) {
              if (j === i) continue;
              const o = this.enemies[j];
              if (!o.alive) continue;
              const sdx = e.x - o.x;
              const sdz = e.z - o.z;
              const sdSq = sdx * sdx + sdz * sdz;
              if (sdSq > 0.001 && sdSq < 3.4) {
                const sd = Math.sqrt(sdSq);
                targetVx += (sdx / sd) * (1.85 - sd) * 3.4;
                targetVz += (sdz / sd) * (1.85 - sd) * 3.4;
              }
            }

            const tvLen = Math.hypot(targetVx, targetVz);
            if (tvLen > rusherSpd) {
              targetVx = (targetVx / tvLen) * rusherSpd;
              targetVz = (targetVz / tvLen) * rusherSpd;
            }

            const accel = Math.min(1, dt * 16);
            e.vx += (targetVx - e.vx) * accel;
            e.vz += (targetVz - e.vz) * accel;
            moveSpeed = Math.hypot(e.vx, e.vz);
            if (moveSpeed > rusherSpd) {
              e.vx = (e.vx / moveSpeed) * rusherSpd;
              e.vz = (e.vz / moveSpeed) * rusherSpd;
              moveSpeed = rusherSpd;
            }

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
              e.walkPhase += dt * moveSpeed * 3.1;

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

            const faceYaw =
              distP < 3.5 ? baseAng : moveSpeed > 0.1 ? Math.atan2(e.vx, e.vz) : baseAng;
            e.yaw = wrapAngle(e.yaw + wrapAngle(faceYaw - e.yaw) * Math.min(1, dt * 12.5));
          }

          this.applyPose(e, moveSpeed);
          continue;
        }

        if (e.archetype === 'shield') {
          e.suppression = Math.max(0, e.suppression - dt * suppDecayMul);
          e.fireCooldown = Math.max(0, e.fireCooldown - dt);
          e.avoidTimer = Math.max(0, e.avoidTimer - dt);
          e.coverColliderId = -1;
          e.telegraphLean = 0;
          e.aimGlintActive = false;
          e.aimGlintMesh.visible = false;
          e.lastKnownPlayerX = playerX;
          e.lastKnownPlayerZ = playerZ;
          const isTaranas = e.bossKind === 'taranas';
          e.onScreen = distP <= (isTaranas ? 19.0 : 16.5) && isWorldOnScreen(e.x, 1.1, e.z);
          if (!e.hasSpottedPlayer && e.onScreen) {
            e.hasSpottedPlayer = true;
            this.tryTriggerCallout(e, 'spot');
          }

          if (e.reloading) {
            e.reloadTimer = Math.max(0, e.reloadTimer - dt);
            if (e.reloadTimer <= 0) {
              e.reloading = false;
              e.ammo = e.maxAmmo;
              e.fireCooldown = 0.2;
            }
          }

          if (isTaranas) {
            if (e.bossPhase === 1 && e.hp <= e.maxHp * 0.5) {
              e.bossPhase = 2;
              e.bossShieldBroken = true;
              e.bossSubState = 'none';
              e.bossSubTimer = 0;
              e.shieldOverheated = false;
              e.shieldHeat = 0;
              e.shieldHeatFrac = 0;
              e.shieldStaggerTimer = 0;
              if (e.shieldGroup) e.shieldGroup.visible = false;
              if (e.bossTelegraphMesh) e.bossTelegraphMesh.visible = false;
              fx.spawnShardBurst(
                e.x,
                1.2,
                e.z,
                Math.sin(e.yaw),
                Math.cos(e.yaw),
                18,
                0xff8a3d,
                1.5
              );
              fx.spawnFlame(e.x, 1.1, e.z, 0, 2.2, 0, 1.1, 0xff6a24, 0.42);
              fx.spawnBlastRing(e.x, e.z, 3.6, 0xff5a28, 0.55);
              this.pendingSummons.push({
                boss: e,
                units: [{ archetype: 'rusher', count: 4 }],
                bannerText: 'TARANAS · PHASE 2 · SHIELD SHATTERED'
              });
              e.fireCooldown = 0.5;
            }

            if (e.bossPhase === 1) {
              if (e.bossSubState === 'stunned') {
                e.bossSubTimer -= dt;
                e.vx = 0;
                e.vz = 0;
                e.planted = true;
                e.sprinting = false;
                e.crouchAmount += (0.38 - e.crouchAmount) * Math.min(1, dt * 10);
                e.shieldStaggerTimer = Math.max(e.shieldStaggerTimer, 0.15);
                if (e.bossTelegraphMesh) e.bossTelegraphMesh.visible = false;
                if (e.bossSubTimer <= 0) {
                  e.bossSubState = 'none';
                  e.shieldStaggerTimer = 0;
                  e.bossAbilityTimer = 4.6;
                }
                this.applyPose(e, 0);
                continue;
              }

              if (e.bossSubState === 'charge_telegraph') {
                e.bossSubTimer -= dt;
                e.vx = 0;
                e.vz = 0;
                e.planted = true;
                e.sprinting = false;
                e.crouchAmount += (0.28 - e.crouchAmount) * Math.min(1, dt * 12);
                if (e.bossSubTimer > 0.4) {
                  e.bossDirX = dirPX;
                  e.bossDirZ = dirPZ;
                }
                const chargeYaw = Math.atan2(e.bossDirX, e.bossDirZ);
                e.yaw = wrapAngle(e.yaw + wrapAngle(chargeYaw - e.yaw) * Math.min(1, dt * 14));
                const highWallHit = spatialHash.raycast2D(
                  e.x,
                  e.z,
                  e.bossDirX,
                  e.bossDirZ,
                  16.5,
                  -1,
                  true
                );
                const chargeLen = Math.max(2.0, highWallHit ? highWallHit.dist : 16.5);
                if (e.bossTelegraphMesh) {
                  e.bossTelegraphMesh.position.set(
                    e.x + e.bossDirX * (chargeLen * 0.5),
                    0.06,
                    e.z + e.bossDirZ * (chargeLen * 0.5)
                  );
                  e.bossTelegraphMesh.rotation.set(0, chargeYaw, 0);
                  e.bossTelegraphMesh.scale.set(1, 1, chargeLen);
                  e.bossTelegraphMesh.visible = true;
                }
                if (e.bossTelegraphMat) {
                  e.bossTelegraphMat.opacity =
                    0.36 + 0.34 * (0.5 + 0.5 * Math.sin(this.elapsedTime * 24));
                }
                if (e.bossSubTimer <= 0) {
                  e.bossSubState = 'charging';
                  e.bossSubTimer = 1.15;
                  e.bossChargeHitPlayer = false;
                  if (e.bossTelegraphMesh) e.bossTelegraphMesh.visible = false;
                  fx.spawnChipBurst(e.x, 0.2, e.z, -e.bossDirX, -e.bossDirZ, 8, 0xc7a45b, 1.2);
                }
                this.applyPose(e, 0);
                continue;
              }

              if (e.bossSubState === 'charging') {
                e.bossSubTimer -= dt;
                const chargeSpd = 14.5;
                e.vx = e.bossDirX * chargeSpd;
                e.vz = e.bossDirZ * chargeSpd;
                moveSpeed = chargeSpd;
                e.sprinting = true;
                e.planted = false;
                e.crouchAmount += (0.16 - e.crouchAmount) * Math.min(1, dt * 12);
                e.yaw = Math.atan2(e.bossDirX, e.bossDirZ);

                const nearbyCols = spatialHash.queryRadius(
                  e.x + e.bossDirX * 0.85,
                  e.z + e.bossDirZ * 0.85,
                  1.35,
                  this.queryScratch
                );
                for (let ci = 0; ci < nearbyCols.length; ci++) {
                  const col = nearbyCols[ci];
                  if (col.disabled) continue;
                  if (col.kind === 'prop' || (col.kind === 'wall' && col.heightType === 'low')) {
                    const hitInfo = world.hitStructure(
                      col,
                      col.x,
                      0.85,
                      col.z,
                      e.bossDirX,
                      e.bossDirZ,
                      260
                    );
                    if (hitInfo.destroyed || hitInfo.stageChanged) {
                      fx.spawnStructureHitEffects(
                        col.x,
                        0.85,
                        col.z,
                        e.bossDirX,
                        e.bossDirZ,
                        hitInfo,
                        true
                      );
                    }
                  }
                }

                const prevX = e.x;
                const prevZ = e.z;
                const stepDist = chargeSpd * dt;
                spatialHash.resolveCircleMove(
                  e.x,
                  e.z,
                  e.x + e.bossDirX * stepDist,
                  e.z + e.bossDirZ * stepDist,
                  e.collisionRadius,
                  moveOut
                );
                e.x = moveOut.x;
                e.z = moveOut.z;
                e.walkPhase += dt * 22;
                const moved = Math.hypot(e.x - prevX, e.z - prevZ);

                const hitPlayerDist = Math.hypot(playerX - e.x, playerZ - e.z);
                if (!e.bossChargeHitPlayer && hitPlayerDist <= 1.38) {
                  e.bossChargeHitPlayer = true;
                  if (!playerInvulnerable) {
                    onPlayerHit(28, e.bossDirX, e.bossDirZ);
                  } else if (onPerfectDodge) {
                    onPerfectDodge();
                  }
                }

                const wallAhead = spatialHash.raycast2D(
                  e.x,
                  e.z,
                  e.bossDirX,
                  e.bossDirZ,
                  e.collisionRadius + 0.28,
                  -1,
                  true
                );
                if (wallAhead !== null || moved < stepDist * 0.45) {
                  e.bossSubState = 'stunned';
                  e.bossSubTimer = 2.0;
                  e.shieldStaggerTimer = 2.0;
                  e.flinchHunch = 1.1;
                  e.vx = 0;
                  e.vz = 0;
                  fx.spawnConcreteImpact(
                    e.x + e.bossDirX * 0.65,
                    1.05,
                    e.z + e.bossDirZ * 0.65,
                    -e.bossDirX,
                    -e.bossDirZ
                  );
                  fx.spawnBlastRing(e.x, e.z, 2.4, 0xf2a64d, 0.45);
                } else if (e.bossSubTimer <= 0) {
                  e.bossSubState = 'none';
                  e.bossAbilityTimer = 4.8;
                }
                this.applyPose(e, moveSpeed);
                continue;
              }

              e.bossAbilityTimer = Math.max(0, e.bossAbilityTimer - dt);
              if (
                e.bossAbilityTimer <= 0 &&
                e.onScreen &&
                distP <= 17.5 &&
                e.shieldStaggerTimer <= 0
              ) {
                e.bossSubState = 'charge_telegraph';
                e.bossSubTimer = 0.95;
                e.bossDirX = dirPX;
                e.bossDirZ = dirPZ;
                this.applyPose(e, 0);
                continue;
              }
            }
          }

          e.crouchAmount += (0 - e.crouchAmount) * Math.min(1, dt * 10);

          // Slow turn rate for shield users (fast when Taranas shield breaks in Phase 2)
          const desiredYaw = Math.atan2(dirPX, dirPZ);
          const yawDiff = wrapAngle(desiredYaw - e.yaw);
          const maxTurn = (isTaranas && e.bossPhase >= 2 ? 8.5 : 2.6) * dt;
          e.yaw = wrapAngle(e.yaw + Math.max(-maxTurn, Math.min(maxTurn, yawDiff)));

          const shieldSpd = isTaranas
            ? e.bossPhase >= 2
              ? 4.1
              : 2.35 * (1.0 - 0.45 * e.shieldHeatFrac)
            : 1.95 * (1.0 - 0.55 * e.shieldHeatFrac);
          const stopDist = isTaranas && e.bossPhase >= 2 ? 3.5 : 2.35;
          let targetVx = 0;
          let targetVz = 0;
          if (distP > stopDist) {
            e.planted = false;
            e.sprinting = isTaranas && e.bossPhase >= 2;
            let marchX = dirPX;
            let marchZ = dirPZ;
            if (distP > 4.0 && spatialHash.sampleFlowDir(e.x, e.z, this.flowDirScratch)) {
              marchX = this.flowDirScratch.x;
              marchZ = this.flowDirScratch.z;
            }
            if (e.avoidTimer > 0) {
              marchX = marchX * 0.45 - marchZ * e.avoidSign * 0.88;
              marchZ = marchZ * 0.45 + marchX * e.avoidSign * 0.88;
            }
            targetVx = marchX * shieldSpd;
            targetVz = marchZ * shieldSpd;

            for (let j = 0; j < this.enemies.length; j++) {
              if (j === i) continue;
              const o = this.enemies[j];
              if (!o.alive) continue;
              const sdx = e.x - o.x;
              const sdz = e.z - o.z;
              const sdSq = sdx * sdx + sdz * sdz;
              if (sdSq > 0.001 && sdSq < 2.25) {
                const sd = Math.sqrt(sdSq);
                targetVx += (sdx / sd) * (1.5 - sd) * 2.0;
                targetVz += (sdz / sd) * (1.5 - sd) * 2.0;
              }
            }

            const tvLen = Math.hypot(targetVx, targetVz);
            if (tvLen > shieldSpd) {
              targetVx = (targetVx / tvLen) * shieldSpd;
              targetVz = (targetVz / tvLen) * shieldSpd;
            }

            const accel = Math.min(1, dt * 12);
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
                e.collisionRadius,
                moveOut
              );
              e.x = moveOut.x;
              e.z = moveOut.z;
              e.walkPhase += dt * moveSpeed * 2.7;
              const moved = Math.hypot(e.x - prevX, e.z - prevZ);
              if (moved < moveSpeed * dt * 0.25) {
                e.stuckAccum += dt;
                if (e.stuckAccum > 0.24) {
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
            e.planted = true;
            moveSpeed = 0;
          }

          let hasClearLos = false;
          const maxShieldFireRange = isTaranas && e.bossPhase >= 2 ? 13.5 : 11.0;
          if (distP <= maxShieldFireRange) {
            const highBlock = spatialHash.raycast2D(e.x, e.z, dirPX, dirPZ, distP - 0.3, -1, true);
            if (!highBlock) {
              if (!playerCrouching) {
                hasClearLos = true;
              } else {
                spatialHash.collectAdjacentLowCoverIds(e.x, e.z, 1.55, this.enemyOwnLowIds);
                hasClearLos =
                  spatialHash.raycast2D(e.x, e.z, dirPX, dirPZ, distP - 0.3, -1, false, this.enemyOwnLowIds) ===
                  null;
              }
            }
          }

          const facingDot = Math.sin(e.yaw) * dirPX + Math.cos(e.yaw) * dirPZ;
          e.aimRaiseAmount += ((hasClearLos ? 0.92 : 0.45) - e.aimRaiseAmount) * Math.min(1, dt * 10);

          if (isTaranas && e.bossPhase >= 2) {
            if (
              distP <= 13.5 &&
              facingDot > 0.65 &&
              e.onScreen &&
              hasClearLos &&
              e.fireCooldown <= 0
            ) {
              this.applyPose(e, moveSpeed);
              this.spawnBossPelletBurst(
                e,
                desiredYaw,
                5,
                0.27,
                14.5,
                10,
                spatialHash,
                fx,
                settings
              );
              e.fireCooldown = 1.45;
            }
          } else if (
            distP <= 11.0 &&
            facingDot > 0.65 &&
            e.onScreen &&
            hasClearLos &&
            !e.reloading &&
            e.suppression <= 0.05 &&
            e.ammo > 0 &&
            e.fireCooldown <= 0
          ) {
            this.fireEnemyShot(e, dirPX, dirPZ, moveSpeed, spatialHash, fx, settings, true);
          }

          this.applyPose(e, moveSpeed);
          continue;
        }

        if (e.archetype === 'grenadier') {
          const isPiro = e.bossKind === 'pirotechnikas';
          const isTwinGren = e.bossKind === 'twin_grenadier';
          if (isPiro || (isTwinGren && e.bossEnraged)) {
            e.suppression = 0;
          } else {
            e.suppression = Math.max(0, e.suppression - dt * suppDecayMul);
          }
          e.grenadeCooldown = Math.max(0, e.grenadeCooldown - dt);
          e.avoidTimer = Math.max(0, e.avoidTimer - dt);
          e.coverColliderId = -1;
          e.telegraphLean = 0;
          e.aimGlintActive = false;
          e.aimGlintMesh.visible = false;
          e.lastKnownPlayerX = playerX;
          e.lastKnownPlayerZ = playerZ;
          e.onScreen =
            distP <= (isPiro ? 20.5 : isTwinGren ? 19.0 : 17.5) && isWorldOnScreen(e.x, 1.1, e.z);
          if (!e.hasSpottedPlayer && e.onScreen) {
            e.hasSpottedPlayer = true;
            this.tryTriggerCallout(e, 'spot');
          }

          if (isPiro) {
            if (
              e.bossSubState !== 'smoke_reposition' &&
              ((e.bossSmokeCount === 0 && e.hp <= e.maxHp * 0.65) ||
                (e.bossSmokeCount === 1 && e.hp <= e.maxHp * 0.3))
            ) {
              e.bossSmokeCount++;
              e.bossPhase = e.bossSmokeCount + 1;
              for (let sp = 0; sp < 14; sp++) {
                const ang = (sp / 14) * Math.PI * 2;
                const rad = 0.4 + (sp % 3) * 0.55;
                fx.spawnSmoke(
                  e.x + Math.cos(ang) * rad,
                  0.75 + (sp % 2) * 0.4,
                  e.z + Math.sin(ang) * rad,
                  Math.cos(ang) * 0.9,
                  0.65,
                  Math.sin(ang) * 0.9,
                  1.1,
                  0x9aa4ac,
                  2.0,
                  1.4
                );
              }
              fx.spawnBlastRing(e.x, e.z, 3.4, 0xf2a64d, 0.5);

              const centerX = 0;
              const centerZ = 1.5;
              const oppAngBase = Math.atan2(centerX - e.x, centerZ - e.z);
              const radii = [13.5, 11.0, 16.0, 9.0];
              const angOffsets = [0, 0.3, -0.3, 0.6, -0.6, 1.0, -1.0];
              let destX = e.x;
              let destZ = e.z;
              let foundDest = false;
              for (let ri = 0; ri < radii.length && !foundDest; ri++) {
                const r = radii[ri];
                for (let ai = 0; ai < angOffsets.length; ai++) {
                  const a = oppAngBase + angOffsets[ai];
                  const tx = centerX + Math.sin(a) * r;
                  const tz = centerZ + Math.cos(a) * r;
                  if (!spatialHash.isWalkableCell(tx, tz) || spatialHash.isPointBlocked(tx, tz, 0.78)) {
                    continue;
                  }
                  const dp = Math.hypot(tx - playerX, tz - playerZ);
                  if (dp >= 7.5 && dp <= 21.0) {
                    destX = tx;
                    destZ = tz;
                    foundDest = true;
                    break;
                  }
                }
              }
              if (!foundDest) {
                destX = Math.max(-22, Math.min(22, -e.x));
                destZ = Math.max(-22, Math.min(22, 3.0 - e.z));
              }
              e.bossSubState = 'smoke_reposition';
              e.bossSubTimer = 1.25;
              e.bossTargetX = destX;
              e.bossTargetZ = destZ;
              e.bossSweepShotAccum = 0;
              this.pendingSummons.push({
                boss: e,
                units: [{ archetype: 'trooper', count: 3 }],
                bannerText:
                  e.bossSmokeCount === 1
                    ? 'PIROTECHNIKAS · SMOKE REDEPLOY · ESCORTS INBOUND'
                    : 'PIROTECHNIKAS · FINAL BARRAGE · ESCORTS INBOUND'
              });
            }

            if (e.bossSubState === 'smoke_reposition') {
              e.bossSubTimer -= dt;
              e.bossSweepShotAccum -= dt;
              const rdx = e.bossTargetX - e.x;
              const rdz = e.bossTargetZ - e.z;
              const rDist = Math.hypot(rdx, rdz);
              if (rDist > 1.15 && e.bossSubTimer > 0) {
                const rnx = rdx / rDist;
                const rnz = rdz / rDist;
                const repoSpd = 17.5;
                e.vx = rnx * repoSpd;
                e.vz = rnz * repoSpd;
                e.sprinting = true;
                e.planted = false;
                e.crouchAmount += (0.24 - e.crouchAmount) * Math.min(1, dt * 12);
                e.yaw = wrapAngle(Math.atan2(rnx, rnz));
                spatialHash.resolveCircleMove(
                  e.x,
                  e.z,
                  e.x + e.vx * dt,
                  e.z + e.vz * dt,
                  e.collisionRadius,
                  moveOut
                );
                e.x = moveOut.x;
                e.z = moveOut.z;
                e.walkPhase += dt * repoSpd * 1.4;
                if (e.bossSweepShotAccum <= 0) {
                  e.bossSweepShotAccum = 0.08;
                  fx.spawnSmoke(e.x, 0.85, e.z, 0, 0.7, 0, 0.95, 0xa2acb2, 1.5, 1.35);
                }
                this.applyPose(e, repoSpd);
                continue;
              } else {
                e.bossSubState = 'none';
                e.bossSubTimer = 0;
                e.grenadeCooldown = 0.55;
                e.vx = 0;
                e.vz = 0;
                for (let sp = 0; sp < 8; sp++) {
                  const ang = (sp / 8) * Math.PI * 2;
                  fx.spawnSmoke(
                    e.x + Math.cos(ang) * 0.55,
                    0.8,
                    e.z + Math.sin(ang) * 0.55,
                    Math.cos(ang) * 0.7,
                    0.6,
                    Math.sin(ang) * 0.7,
                    0.95,
                    0x9aa4ac,
                    1.6,
                    1.3
                  );
                }
              }
            }
          }

          const suppressed = e.suppression > 0.05;
          const desiredYaw = Math.atan2(dirPX, dirPZ);
          e.yaw = wrapAngle(e.yaw + wrapAngle(desiredYaw - e.yaw) * Math.min(1, dt * 10.5));
          e.crouchAmount += ((suppressed ? 0.45 : 0.08) - e.crouchAmount) * Math.min(1, dt * 10);

          const speeds = this.getMoveSpeeds(e, settings);
          let targetVx = 0;
          let targetVz = 0;
          e.planted = false;
          e.sprinting = false;

          if (distP > (isPiro ? 16.0 : 14.5) || !e.onScreen) {
            e.sprinting = true;
            let mx = dirPX;
            let mz = dirPZ;
            if (e.avoidTimer > 0) {
              mx = dirPX * 0.45 - dirPZ * e.avoidSign * 0.88;
              mz = dirPZ * 0.45 + dirPX * e.avoidSign * 0.88;
            }
            targetVx = mx * speeds.sprint;
            targetVz = mz * speeds.sprint;
          } else if (distP < (isPiro ? 9.5 : 8.5)) {
            let mx = -dirPX;
            let mz = -dirPZ;
            if (e.avoidTimer > 0) {
              mx = -dirPX * 0.45 - dirPZ * e.avoidSign * 0.88;
              mz = -dirPZ * 0.45 + dirPX * e.avoidSign * 0.88;
            }
            targetVx = mx * speeds.tactical;
            targetVz = mz * speeds.tactical;
          } else {
            e.planted = true;
          }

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
                targetVx += (sdx / sd) * (1.5 - sd) * 2.2;
                targetVz += (sdz / sd) * (1.5 - sd) * 2.2;
              }
            }
            const accel = Math.min(1, dt * 12);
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
                e.collisionRadius,
                moveOut
              );
              e.x = moveOut.x;
              e.z = moveOut.z;
              e.walkPhase += dt * moveSpeed * 2.7;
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

          const raiseTarget = e.onScreen && !suppressed && e.grenadeCooldown <= 0.45 ? 1.0 : 0.55;
          e.aimRaiseAmount += (raiseTarget - e.aimRaiseAmount) * Math.min(1, dt * 10);

          if (isPiro) {
            if (e.onScreen && e.grenadeCooldown <= 0 && distP <= 20.5) {
              const salvoCount = e.bossPhase >= 2 ? 5 : 4;
              const perpX = -dirPZ;
              const perpZ = dirPX;
              const axisX = e.flankSign > 0 ? perpX : perpX * 0.72 + dirPX * 0.69;
              const axisZ = e.flankSign > 0 ? perpZ : perpZ * 0.72 + dirPZ * 0.69;
              for (let k = 0; k < salvoCount; k++) {
                const offset = (k - (salvoCount - 1) * 0.5) * 2.65;
                const tx = Math.max(-36, Math.min(36, playerX + axisX * offset));
                const tz = Math.max(-36, Math.min(36, playerZ + axisZ * offset));
                this.launchEnemyGrenadeTo(e, tx, tz, 1.05 + k * 0.16, fx, k === 0);
              }
              e.flankSign = -e.flankSign;
              e.grenadeCooldown = e.bossPhase >= 3 ? 2.5 : e.bossPhase === 2 ? 3.0 : 3.6;
            }
          } else if (isTwinGren) {
            if (e.onScreen && !suppressed && e.grenadeCooldown <= 0 && distP <= 19.0) {
              const perpX = -dirPZ;
              const perpZ = dirPX;
              const fanOffsets = [-3.0, 0, 3.0];
              for (let k = 0; k < 3; k++) {
                const tx = Math.max(-36, Math.min(36, playerX + perpX * fanOffsets[k]));
                const tz = Math.max(-36, Math.min(36, playerZ + perpZ * fanOffsets[k]));
                const dur = (e.bossEnraged ? 1.0 : 1.15) + k * 0.1;
                this.launchEnemyGrenadeTo(e, tx, tz, dur, fx, k === 1);
              }
              e.grenadeCooldown = e.bossEnraged ? 2.1 : 3.4;
            }
          } else if (e.onScreen && !suppressed && e.grenadeCooldown <= 0 && distP <= 17.5) {
            this.launchEnemyGrenade(e, playerX, playerZ, fx);
            e.grenadeCooldown = 3.6;
          }

          this.applyPose(e, moveSpeed);
          continue;
        }

        // ALERTED COMBAT AI (Trooper, Heavy & Rotuses Budelis)
        if (e.bossKind === 'budelis') {
          e.suppression = 0;
          e.onScreen = distP <= 21.0 && isWorldOnScreen(e.x, 1.1, e.z);
          e.grenadeCooldown = Math.max(0, e.grenadeCooldown - dt);
          e.bossAbilityTimer = Math.max(0, e.bossAbilityTimer - dt);
          e.fireCooldown = Math.max(0, e.fireCooldown - dt);

          if (e.bossPhase < 2 && e.hp <= e.maxHp * 0.65) {
            e.bossPhase = 2;
            e.bossSubState = 'none';
            e.bossSubTimer = 0;
            e.heavyAimLocked = false;
            e.burstLeft = 0;
            if (e.laserMesh) e.laserMesh.visible = false;
            this.shatterBudelisArmor(e, false, fx);
            e.bossAbilityTimer = 2.6;
            e.grenadeCooldown = 2.0;
            this.pendingSummons.push({
              boss: e,
              units: [
                { archetype: 'shield', count: 2 },
                { archetype: 'rusher', count: 6 }
              ],
              bannerText: 'ROTUŠĖS BUDELIS · PHASE 2 · ESCORTS DEPLOYED'
            });
          }
          if (e.bossPhase < 3 && e.hp <= e.maxHp * 0.3) {
            e.bossPhase = 3;
            e.bossSubState = 'none';
            e.bossSubTimer = 0;
            e.heavyAimLocked = false;
            e.burstLeft = 0;
            if (e.laserMesh) e.laserMesh.visible = false;
            this.shatterBudelisArmor(e, true, fx);
            e.bossAbilityTimer = 2.4;
            e.fireCooldown = 0.65;
            this.callbacks.onBossBanner?.('ROTUŠĖS BUDELIS · PHASE 3 · ARMOR SHATTERED!', 3.2);
          }

          if (e.bossPhase <= 2) {
            if (e.bossSubState === 'sweep_telegraph') {
              e.bossSubTimer -= dt;
              e.vx = 0;
              e.vz = 0;
              e.planted = true;
              e.sprinting = false;
              e.yaw = wrapAngle(
                e.yaw + wrapAngle(e.bossSweepStartYaw - e.yaw) * Math.min(1, dt * 14)
              );
              e.aimRaiseAmount = 1.0;
              e.telegraphLean = 0.65;
              e.crouchAmount += (0.08 - e.crouchAmount) * Math.min(1, dt * 10);
              this.applyPose(e, 0);

              if (e.laserMesh) {
                e.gunGroup.updateWorldMatrix(true, true);
                e.muzzleAnchor.getWorldPosition(this.tmpMuzzlePos);
                const mx = this.tmpMuzzlePos.x;
                const my = this.tmpMuzzlePos.y;
                const mz = this.tmpMuzzlePos.z;
                const lnx = Math.sin(e.bossSweepStartYaw);
                const lnz = Math.cos(e.bossSweepStartYaw);
                const highHit = spatialHash.raycast2D(mx, mz, lnx, lnz, 20.0, -1, true);
                const laserLen = Math.max(0.2, highHit ? highHit.dist : 20.0);
                e.laserMesh.position.set(
                  mx + lnx * (laserLen * 0.5),
                  my,
                  mz + lnz * (laserLen * 0.5)
                );
                e.laserMesh.rotation.set(0, e.bossSweepStartYaw, 0);
                e.laserMesh.scale.set(1.45, 1.45, laserLen);
                e.laserMesh.visible = true;
                if (e.laserMat) {
                  e.laserMat.opacity = 0.62 + 0.32 * Math.sin(this.elapsedTime * 36.0);
                }
              }

              if (e.bossSubTimer <= 0) {
                e.bossSubState = 'sweeping';
                e.bossSubTimer = e.bossPhase === 2 ? 1.35 : 1.65;
                e.bossSweepProgress = 0;
                e.bossSweepShotAccum = 0;
              }
              continue;
            }

            if (e.bossSubState === 'sweeping') {
              const totalSweepDur = e.bossPhase === 2 ? 1.35 : 1.65;
              e.bossSubTimer -= dt;
              e.bossSweepProgress = Math.min(1, 1 - e.bossSubTimer / totalSweepDur);
              const sweepYaw =
                e.bossSweepStartYaw +
                (e.bossSweepEndYaw - e.bossSweepStartYaw) * e.bossSweepProgress;
              e.yaw = wrapAngle(sweepYaw);
              e.vx = 0;
              e.vz = 0;
              e.planted = true;
              e.sprinting = false;
              e.aimRaiseAmount = 1.0;
              e.telegraphLean = 0.8;
              this.applyPose(e, 0);

              e.gunGroup.updateWorldMatrix(true, true);
              e.muzzleAnchor.getWorldPosition(this.tmpMuzzlePos);
              const mx = this.tmpMuzzlePos.x;
              const my = this.tmpMuzzlePos.y;
              const mz = this.tmpMuzzlePos.z;
              const lnx = Math.sin(sweepYaw);
              const lnz = Math.cos(sweepYaw);
              if (e.laserMesh) {
                const highHit = spatialHash.raycast2D(mx, mz, lnx, lnz, 20.0, -1, true);
                const laserLen = Math.max(0.2, highHit ? highHit.dist : 20.0);
                e.laserMesh.position.set(
                  mx + lnx * (laserLen * 0.5),
                  my,
                  mz + lnz * (laserLen * 0.5)
                );
                e.laserMesh.rotation.set(0, sweepYaw, 0);
                e.laserMesh.scale.set(1.45, 1.45, laserLen);
                e.laserMesh.visible = true;
                if (e.laserMat) {
                  e.laserMat.opacity = 0.88;
                }
              }

              e.bossSweepShotAccum -= dt;
              while (e.bossSweepShotAccum <= 0) {
                e.bossSweepShotAccum += 0.095;
                const ang = sweepYaw + (Math.random() - 0.5) * 0.025;
                const sx = Math.sin(ang);
                const sz = Math.cos(ang);
                let spawnX = mx;
                let spawnZ = mz;
                const mdx = mx - e.x;
                const mdz = mz - e.z;
                const mDist = Math.hypot(mdx, mdz);
                if (
                  mDist > 0.05 &&
                  spatialHash.raycast2D(e.x, e.z, mdx / mDist, mdz / mDist, mDist, -1, true)
                ) {
                  spawnX = e.x + sx * 0.35;
                  spawnZ = e.z + sz * 0.35;
                }
                this.spawnEnemyProjectile(e, spawnX, my, spawnZ, sx, sz, ang, spatialHash, settings, {
                  speed: 19.5,
                  damage: 13,
                  scale: 1.25,
                  isHeavy: true
                });
                e.muzzleFlashTimer = 0.045;
                e.shoulderKick = 0.35;
              }

              if (e.bossSubTimer <= 0) {
                e.bossSubState = 'none';
                e.bossAbilityTimer = e.bossPhase === 2 ? 3.8 : 4.4;
                if (e.laserMesh) e.laserMesh.visible = false;
              }
              continue;
            }

            if (
              e.bossAbilityTimer <= 0 &&
              e.onScreen &&
              distP <= 19.5 &&
              !e.reloading
            ) {
              const baseYaw = Math.atan2(dirPX, dirPZ);
              e.bossSweepStartYaw = wrapAngle(baseYaw - e.flankSign * 0.48);
              e.bossSweepEndYaw = wrapAngle(baseYaw + e.flankSign * 0.48);
              e.flankSign = -e.flankSign;
              e.bossSubState = 'sweep_telegraph';
              e.bossSubTimer = 0.75;
              e.heavyAimLocked = false;
              e.burstLeft = 0;
              this.applyPose(e, 0);
              continue;
            }

            if (e.bossPhase === 2 && e.grenadeCooldown <= 0 && e.onScreen && distP <= 19.5) {
              const perpX = -dirPZ;
              const perpZ = dirPX;
              const offsets = [-2.7, 0, 2.7];
              for (let k = 0; k < 3; k++) {
                const tx = Math.max(-36, Math.min(36, playerX + perpX * offsets[k]));
                const tz = Math.max(-36, Math.min(36, playerZ + perpZ * offsets[k]));
                this.launchEnemyGrenadeTo(e, tx, tz, 1.1 + k * 0.14, fx, k === 1);
              }
              e.grenadeCooldown = 4.6;
            }
          } else {
            // Phase 3 (<30% HP): Fast, unarmored close-range spread bursts + short lunges
            if (e.laserMesh) e.laserMesh.visible = false;
            e.reloading = false;
            e.ammo = e.maxAmmo;
            e.heavyAimLocked = false;
            e.aimGlintActive = false;
            e.aimGlintMesh.visible = false;

            if (e.bossSubState === 'lunge_windup') {
              e.bossSubTimer -= dt;
              e.vx = 0;
              e.vz = 0;
              e.planted = true;
              e.sprinting = false;
              e.crouchAmount += (0.55 - e.crouchAmount) * Math.min(1, dt * 15);
              e.bossDirX = dirPX;
              e.bossDirZ = dirPZ;
              e.yaw = wrapAngle(
                e.yaw + wrapAngle(Math.atan2(dirPX, dirPZ) - e.yaw) * Math.min(1, dt * 15)
              );
              if (e.bossSubTimer <= 0) {
                e.bossSubState = 'lunging';
                e.bossSubTimer = 0.28;
                e.bossChargeHitPlayer = false;
                e.shoulderKick = 0.8;
              }
              this.applyPose(e, 0);
              continue;
            }

            if (e.bossSubState === 'lunging') {
              e.bossSubTimer -= dt;
              const lungeSpd = 12.8;
              e.vx = e.bossDirX * lungeSpd;
              e.vz = e.bossDirZ * lungeSpd;
              moveSpeed = lungeSpd;
              e.sprinting = true;
              e.planted = false;
              e.crouchAmount += (0.12 - e.crouchAmount) * Math.min(1, dt * 14);
              e.yaw = Math.atan2(e.bossDirX, e.bossDirZ);
              spatialHash.resolveCircleMove(
                e.x,
                e.z,
                e.x + e.vx * dt,
                e.z + e.vz * dt,
                e.collisionRadius,
                moveOut
              );
              e.x = moveOut.x;
              e.z = moveOut.z;
              e.walkPhase += dt * 22;

              const postDist = Math.hypot(playerX - e.x, playerZ - e.z);
              if (!e.bossChargeHitPlayer && postDist <= 1.42) {
                e.bossChargeHitPlayer = true;
                if (!playerInvulnerable) {
                  onPlayerHit(22, e.bossDirX, e.bossDirZ);
                } else if (onPerfectDodge) {
                  onPerfectDodge();
                }
              }

              if (e.bossSubTimer <= 0) {
                e.bossSubState = 'none';
                e.bossAbilityTimer = 3.2;
              }
              this.applyPose(e, moveSpeed);
              continue;
            }

            const desiredYaw = Math.atan2(dirPX, dirPZ);
            e.yaw = wrapAngle(e.yaw + wrapAngle(desiredYaw - e.yaw) * Math.min(1, dt * 11.0));
            e.crouchAmount += (0 - e.crouchAmount) * Math.min(1, dt * 10);
            e.aimRaiseAmount += (0.95 - e.aimRaiseAmount) * Math.min(1, dt * 10);

            if (
              e.bossAbilityTimer <= 0 &&
              distP <= 8.8 &&
              e.onScreen &&
              !spatialHash.raycast2D(e.x, e.z, dirPX, dirPZ, Math.max(0.3, distP - 0.3), -1, true)
            ) {
              e.bossSubState = 'lunge_windup';
              e.bossSubTimer = 0.36;
              e.bossDirX = dirPX;
              e.bossDirZ = dirPZ;
              this.applyPose(e, 0);
              continue;
            }

            if (distP > 3.6) {
              e.planted = false;
              e.sprinting = true;
              const spd = 4.6;
              let mx = dirPX;
              let mz = dirPZ;
              if (e.avoidTimer > 0) {
                mx = dirPX * 0.45 - dirPZ * e.avoidSign * 0.88;
                mz = dirPZ * 0.45 + dirPX * e.avoidSign * 0.88;
              }
              e.vx = mx * spd;
              e.vz = mz * spd;
              moveSpeed = spd;
              const prevX = e.x;
              const prevZ = e.z;
              spatialHash.resolveCircleMove(
                e.x,
                e.z,
                e.x + e.vx * dt,
                e.z + e.vz * dt,
                e.collisionRadius,
                moveOut
              );
              e.x = moveOut.x;
              e.z = moveOut.z;
              e.walkPhase += dt * moveSpeed * 3.0;
              if (Math.hypot(e.x - prevX, e.z - prevZ) < moveSpeed * dt * 0.25) {
                e.stuckAccum += dt;
                if (e.stuckAccum > 0.22) {
                  e.avoidTimer = 0.65;
                  e.avoidSign = -e.avoidSign;
                  e.stuckAccum = 0;
                }
              } else {
                e.stuckAccum = Math.max(0, e.stuckAccum - dt * 2);
              }
            } else {
              e.vx = 0;
              e.vz = 0;
              e.planted = true;
              e.sprinting = false;
              moveSpeed = 0;
            }

            if (
              e.onScreen &&
              distP <= 13.0 &&
              e.fireCooldown <= 0 &&
              !spatialHash.raycast2D(e.x, e.z, dirPX, dirPZ, Math.max(0.3, distP - 0.3), -1, true)
            ) {
              this.applyPose(e, moveSpeed);
              this.spawnBossPelletBurst(
                e,
                desiredYaw,
                5,
                0.28,
                16.5,
                11,
                spatialHash,
                fx,
                settings
              );
              e.fireCooldown = 1.15;
            }
            this.applyPose(e, moveSpeed);
            continue;
          }
        }

        let showHeavyLaser = false;
        const isHeavy = e.archetype === 'heavy';
        if (isHeavy) {
          e.suppression = 0;
          if (!e.bossKind && e.armor && Math.abs(e.armor.capacityApplied - settings.heavyArmorCapacity) > 0.5) {
            const nextCap = Math.max(40, settings.heavyArmorCapacity);
            const scale = nextCap / Math.max(1, e.armor.capacityApplied);
            if (e.armor.chestHp > 0) e.armor.chestHp = Math.max(1, e.armor.chestHp * scale);
            if (e.armor.leftHp > 0) e.armor.leftHp = Math.max(1, e.armor.leftHp * scale);
            if (e.armor.rightHp > 0) e.armor.rightHp = Math.max(1, e.armor.rightHp * scale);
            if (e.armor.helmetHp > 0) e.armor.helmetHp = Math.max(1, e.armor.helmetHp * scale);
            e.armor.capacityApplied = nextCap;
          }
          const desiredAim = this.getTelegraphDuration(
            'heavy',
            e.squadRole,
            settings,
            e.bossKind,
            e.bossEnraged
          );
          if (Math.abs(e.aimTelegraphDuration - desiredAim) > 0.005) {
            const frac =
              e.aimTelegraphDuration > 0.01 ? e.aimTelegraphTimer / e.aimTelegraphDuration : 1;
            e.aimTelegraphDuration = desiredAim;
            e.aimTelegraphTimer = Math.max(0, Math.min(desiredAim, frac * desiredAim));
            if (e.fireCooldown > desiredAim + 0.45) {
              e.fireCooldown = desiredAim + 0.35;
            }
          }
        } else {
          e.suppression = Math.max(0, e.suppression - dt * suppDecayMul);
        }
        e.morale = Math.min(1.0, e.morale + dt * 0.07 * effCourage * (suppDecayMul > 1 ? 1.5 : 1.0));
        e.repositionTimer -= dt;
        e.fireCooldown = Math.max(0, e.fireCooldown - dt);
        e.avoidTimer = Math.max(0, e.avoidTimer - dt);
        e.offScreenTimer = e.onScreen ? 0 : e.offScreenTimer + dt;

        // Reload timer advancement
        if (e.reloading) {
          e.reloadTimer = Math.max(0, e.reloadTimer - dt);
          e.hasAimLock = false;
          e.aimGlintActive = false;
          e.heavyAimLocked = false;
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

        const heavyActiveBurst = isHeavy && e.heavyAimLocked && e.burstLeft > 0;
        const ignoreCover = noCoverHunt || isHeavy;
        const chaseDistLimit = isHeavy ? 14.5 : 11.5;

        // Disable cover-seeking/ducking when <= 3 enemies remain or for Heavy gunner
        if (ignoreCover) {
          e.coverColliderId = -1;
          e.coverIsHigh = false;
        }

        const forceAdvanceLos = e.lostLosTimer > 1.5;
        const outsideLeash = distP > 16.0 || e.offScreenTimer > 0.25 || forceAdvanceLos;
        if (
          !heavyActiveBurst &&
          (outsideLeash || (ignoreCover && (!e.onScreen || !hasClearLos || distP > chaseDistLimit))) &&
          e.aiState !== 'advance_cover'
        ) {
          e.aiState = 'advance_cover';
          e.sprinting = true;
          e.planted = false;
          e.hasOpenBoundPoint = false;
          e.aiThinkTimer = 0;
          e.hasAimLock = false;
          e.aimGlintActive = false;
          e.heavyAimLocked = false;
          e.telegraphLean = 0;
          e.burstLeft = 0;
          if (forceAdvanceLos || ignoreCover) {
            e.coverColliderId = -1;
          }
        } else if (!ignoreCover && !outsideLeash && e.coverColliderId >= 0) {
          if (this.isCoverFlanked(e, playerX, playerZ, distP, spatialHash)) {
            e.coverColliderId = -1;
            e.hasOpenBoundPoint = false;
            e.hasAimLock = false;
            e.aimGlintActive = false;
            e.heavyAimLocked = false;
            e.telegraphLean = 0;
            e.burstLeft = 0;
            e.aiState = 'seek_cover';
            e.aiThinkTimer = 0;
          }
        }

        const suppressed = !isHeavy && e.suppression > 0.05;

        if (
          isHeavy &&
          e.aiState === 'advance_cover' &&
          e.onScreen &&
          hasClearLos &&
          distP <= chaseDistLimit &&
          !e.reloading
        ) {
          e.aiThinkTimer = 0;
        }

        // Throttled Tactical Decision / Cover Query (~0.15..0.27s)
        if (e.aiThinkTimer <= 0) {
          e.aiThinkTimer = 0.15 + Math.random() * 0.12;

          if (ignoreCover) {
            e.coverColliderId = -1;
            if (e.onScreen && hasClearLos && distP <= effShootRange && !e.reloading && !suppressed) {
              if (e.aiState !== 'cover_peek') {
                e.aiState = 'cover_peek';
                e.stateTimer = 2.4;
                e.aimTelegraphDuration = this.getTelegraphDuration(
                  e.archetype,
                  e.squadRole,
                  settings,
                  e.bossKind,
                  e.bossEnraged
                );
                e.aimTelegraphTimer = e.aimTelegraphDuration;
                if (isHeavy) {
                  e.fireCooldown = Math.min(e.fireCooldown, e.aimTelegraphDuration);
                }
                e.hasAimLock = false;
                e.aimGlintActive = false;
                e.heavyAimLocked = false;
              }
            } else if (!heavyActiveBurst) {
              e.aiState = 'advance_cover';
              e.hasOpenBoundPoint = false;
              e.stateTimer = 1.2;
            }
          } else if (outsideLeash) {
            if (forceAdvanceLos) {
              e.coverColliderId = -1;
              this.pickOpenBoundPoint(e, playerX, playerZ, spatialHash);
            } else {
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
            }
            e.aiState = 'advance_cover';
            e.stateTimer = 3.2;
          } else if (e.reloading || suppressed) {
            e.hasAimLock = false;
            e.aimGlintActive = false;
            e.heavyAimLocked = false;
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
            // If Trooper already has a clean shot on-screen within range, engage immediately instead of endlessly hunting boxes
            if (e.onScreen && hasClearLos && distP >= 5.5 && distP <= 14.5 && !suppressed && !e.reloading) {
              e.aiState = 'cover_peek';
              e.aimTelegraphDuration = this.getTelegraphDuration(e.archetype, e.squadRole, settings, e.bossKind, e.bossEnraged);
              e.aimTelegraphTimer = e.aimTelegraphDuration;
              e.hasAimLock = false;
              e.aimGlintActive = false;
              e.heavyAimLocked = false;
              e.fireCooldown = Math.min(e.fireCooldown, 0.15);
              e.repositionTimer = 4.8 + Math.random() * 2.6;
              e.stateTimer = 2.6;
            } else if (e.coverColliderId < 0) {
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
                e.repositionTimer = 4.5 + Math.random() * 2.5;
                e.stateTimer = 2.8;
                this.tryTriggerCallout(e, 'flank');
              } else if (!found) {
                if (e.onScreen && hasClearLos && distP <= 14.5) {
                  e.aiState = 'cover_peek';
                  e.aimTelegraphDuration = this.getTelegraphDuration(e.archetype, e.squadRole, settings, e.bossKind, e.bossEnraged);
                  e.aimTelegraphTimer = e.aimTelegraphDuration;
                  e.hasAimLock = false;
                  e.aimGlintActive = false;
                  e.heavyAimLocked = false;
                  e.fireCooldown = Math.min(e.fireCooldown, 0.15);
                  e.repositionTimer = 4.8 + Math.random() * 2.6;
                  e.stateTimer = 2.4;
                } else {
                  if (!e.hasOpenBoundPoint) {
                    this.pickOpenBoundPoint(e, playerX, playerZ, spatialHash);
                  }
                  e.aiState = 'advance_cover';
                  e.stateTimer = 2.0;
                }
              }
            }
          } else if (e.aiState === 'cover_duck') {
            if (forceAdvanceLos) {
              e.aiState = 'advance_cover';
              e.coverColliderId = -1;
              this.pickOpenBoundPoint(e, playerX, playerZ, spatialHash);
              e.stateTimer = 2.2;
            } else if (e.stateTimer <= 0) {
              if (e.squadRole === 'flanker' && e.repositionTimer <= 0) {
                e.flankSign = Math.random() < 0.25 ? -e.flankSign : e.flankSign;
                if (this.findCoverSpot(e, playerX, playerZ, 'flank', spatialHash, isWorldOnScreen)) {
                  e.aiState = 'flank';
                  e.repositionTimer = 2.5 + Math.random() * 2.0;
                  e.stateTimer = 3.4;
                  this.tryTriggerCallout(e, 'flank');
                } else if (e.onScreen && hasClearLos) {
                  e.aiState = 'cover_peek';
                  e.stateTimer = 2.2;
                  e.aimTelegraphDuration = this.getTelegraphDuration(e.archetype, e.squadRole, settings, e.bossKind, e.bossEnraged);
                  e.aimTelegraphTimer = e.aimTelegraphDuration;
                  e.hasAimLock = false;
                  e.aimGlintActive = false;
                  e.heavyAimLocked = false;
                  e.isOpeningShot = true;
                  e.repositionTimer = 2.5 + Math.random() * 2.0;
                } else {
                  e.repositionTimer = 2.0;
                }
              } else if (e.onScreen && hasClearLos) {
                e.aiState = 'cover_peek';
                e.stateTimer = e.squadRole === 'suppressor' ? 2.4 : 2.1;
                e.aimTelegraphDuration = this.getTelegraphDuration(e.archetype, e.squadRole, settings, e.bossKind, e.bossEnraged);
                e.aimTelegraphTimer = e.aimTelegraphDuration;
                e.hasAimLock = false;
                e.aimGlintActive = false;
                e.heavyAimLocked = false;
                e.isOpeningShot = true;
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
            if ((!e.onScreen || !hasClearLos) && e.lostLosTimer > 0.55) {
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
              e.heavyAimLocked = false;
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
              e.heavyAimLocked = false;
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
        const speeds = this.getMoveSpeeds(e, settings);
        let targetVx = 0;
        let targetVz = 0;
        e.planted = false;
        e.sprinting = false;

        if (
          e.aiState === 'seek_cover' ||
          e.aiState === 'flank' ||
          e.aiState === 'advance_cover'
        ) {
          e.aimGlintActive = false;
          e.telegraphLean += (0 - e.telegraphLean) * Math.min(1, dt * 10);
          e.aimRaiseAmount += (0.2 - e.aimRaiseAmount) * Math.min(1, dt * 8);

          if (!ignoreCover && !outsideLeash && (e.reloading || suppressed) && e.coverColliderId < 0) {
            e.crouchAmount += (0.84 - e.crouchAmount) * Math.min(1, dt * 10);
            e.planted = true;
          } else {
            e.crouchAmount += (0 - e.crouchAmount) * Math.min(1, dt * 9);

            if (ignoreCover) {
              e.sprinting = true;
              const spd = speeds.sprint;
              let dx = dirPX;
              let dz = dirPZ;
              if (distP > 4.5 && spatialHash.sampleFlowDir(e.x, e.z, this.flowDirScratch)) {
                dx = this.flowDirScratch.x;
                dz = this.flowDirScratch.z;
              }
              if (e.avoidTimer > 0) {
                dx = dx * 0.45 - dz * e.avoidSign * 0.88;
                dz = dz * 0.45 + dx * e.avoidSign * 0.88;
              }
              targetVx = dx * spd;
              targetVz = dz * spd;
            } else if (e.coverColliderId >= 0) {
              const tx = e.waypointX - e.x;
              const tz = e.waypointZ - e.z;
              const tDist = Math.hypot(tx, tz);

              if (tDist < 0.58 || e.stateTimer <= 0) {
                e.planted = true;
                e.repositionTimer = 2.5 + Math.random() * 2.0;
                if (e.reloading || suppressed) {
                  e.aiState = 'cover_duck';
                  e.stateTimer = e.reloading
                    ? e.reloadTimer + 0.08
                    : Math.max(0.55, e.suppression);
                } else if (e.onScreen && hasClearLos && !outsideLeash) {
                  e.aiState = 'cover_peek';
                  e.stateTimer = 2.2;
                  e.aimTelegraphDuration = this.getTelegraphDuration(e.archetype, e.squadRole, settings, e.bossKind, e.bossEnraged);
                  e.aimTelegraphTimer = e.aimTelegraphDuration;
                  e.hasAimLock = false;
                  e.aimGlintActive = false;
                  e.heavyAimLocked = false;
                  e.isOpeningShot = true;
                } else {
                  e.aiState = 'cover_duck';
                  e.stateTimer = 0.2 + Math.random() * 0.15;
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
                  e.aimTelegraphDuration = this.getTelegraphDuration(e.archetype, e.squadRole, settings, e.bossKind, e.bossEnraged);
                  e.aimTelegraphTimer = e.aimTelegraphDuration;
                  e.hasAimLock = false;
                  e.aimGlintActive = false;
                  e.heavyAimLocked = false;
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
          e.heavyAimLocked = false;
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
              e.heavyAimLocked = false;
              e.telegraphLean = 0;
              if (ignoreCover) {
                e.aiState = 'advance_cover';
                e.coverColliderId = -1;
              } else {
                e.aiState = e.coverColliderId >= 0 ? 'cover_duck' : 'seek_cover';
              }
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
                e.planted = true;
              }

              const desiredYaw =
                e.archetype === 'heavy' && e.heavyAimLocked
                  ? e.heavyLockedAimYaw
                  : Math.atan2(dirPX, dirPZ);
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
                    const heavyLockWindow = Math.min(0.20, e.aimTelegraphDuration * 0.42);
                    if (e.archetype === 'heavy' && e.aimTelegraphTimer > heavyLockWindow) {
                      e.heavyLockedAimYaw = Math.atan2(dirPX, dirPZ);
                      e.heavyAimLocked = false;
                    }
                    e.aimTelegraphTimer = Math.max(0, e.aimTelegraphTimer - dt);
                    if (e.archetype === 'heavy' && e.aimTelegraphTimer <= heavyLockWindow && !e.heavyAimLocked) {
                      e.heavyAimLocked = true;
                    }
                    const glintWindow = Math.min(0.18, e.aimTelegraphDuration * 0.45);
                    if (e.aimTelegraphTimer > 0 && e.aimTelegraphTimer <= glintWindow && e.muzzleFlashTimer <= 0) {
                      e.aimGlintActive = true;
                      e.aimGlintPhase = 1 - e.aimTelegraphTimer / glintWindow;
                    } else {
                      e.aimGlintActive = false;
                    }
                    if (e.aimTelegraphTimer > 0 && e.archetype === 'heavy' && e.muzzleFlashTimer <= 0) {
                      showHeavyLaser = true;
                    }
                    if (e.aimTelegraphTimer <= 0) {
                      e.hasAimLock = true;
                      e.aimGlintActive = false;
                    }
                  } else {
                    e.aimGlintActive = false;
                  }
                }
              } else if (e.archetype === 'heavy' && e.heavyAimLocked && e.burstLeft > 0) {
                // Keep locked burst orientation while firing
                e.aimRaiseAmount = 1.0;
                e.telegraphLean = 1.0;
              } else {
                e.aimGlintActive = false;
                e.heavyAimLocked = false;
                e.telegraphLean += ((steppingToPeek ? 0.25 : 0) - e.telegraphLean) * Math.min(1, dt * 10);
                e.aimRaiseAmount += ((steppingToPeek ? 0.55 : 0.3) - e.aimRaiseAmount) * Math.min(1, dt * 8);
                if (e.lostLosTimer > 0.3) {
                  e.hasAimLock = false;
                  e.aimTelegraphDuration = this.getTelegraphDuration(e.archetype, e.squadRole, settings, e.bossKind, e.bossEnraged);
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

        // Fire ONLY during cover_peek when unsuppressed, loaded, onScreen, telegraph complete (Heavy locked burst finishes even if player dashes out)
        const canFireShot =
          e.aiState === 'cover_peek' &&
          !e.reloading &&
          !suppressed &&
          e.ammo > 0 &&
          e.onScreen &&
          (hasClearLos || (e.archetype === 'heavy' && e.heavyAimLocked && e.burstLeft > 0)) &&
          e.hasAimLock &&
          e.aimTelegraphTimer <= 0 &&
          e.fireCooldown <= 0;

        if (canFireShot) {
          showHeavyLaser = false;
          this.fireEnemyShot(
            e,
            dirPX,
            dirPZ,
            moveSpeed,
            spatialHash,
            fx,
            settings,
            noCoverHunt
          );
        }

        this.applyPose(e, moveSpeed);

        if (e.laserMesh) {
          if (
            showHeavyLaser &&
            e.alive &&
            !e.finishable &&
            !e.reloading &&
            e.suppression <= 0.05 &&
            e.freezeTimer <= 0 &&
            e.muzzleFlashTimer <= 0
          ) {
            e.gunGroup.updateWorldMatrix(true, true);
            e.muzzleAnchor.getWorldPosition(this.tmpMuzzlePos);
            const mx = this.tmpMuzzlePos.x;
            const my = this.tmpMuzzlePos.y;
            const mz = this.tmpMuzzlePos.z;
            let lnx = dirPX;
            let lnz = dirPZ;
            let maxLaserDist = distP;
            if (e.heavyAimLocked) {
              lnx = Math.sin(e.heavyLockedAimYaw);
              lnz = Math.cos(e.heavyLockedAimYaw);
              maxLaserDist = 16.5;
              if (e.laserMat) {
                e.laserMat.opacity = 0.7 + 0.25 * Math.sin(this.elapsedTime * 55.0 + e.id);
              }
            } else {
              const ldx = playerX - mx;
              const ldz = playerZ - mz;
              const rawDist = Math.hypot(ldx, ldz);
              if (rawDist > 0.1) {
                lnx = ldx / rawDist;
                lnz = ldz / rawDist;
                maxLaserDist = rawDist;
              }
              if (e.laserMat) {
                e.laserMat.opacity = 0.74;
              }
            }
            if (maxLaserDist > 0.1) {
              const highHit = spatialHash.raycast2D(mx, mz, lnx, lnz, maxLaserDist, -1, true);
              const laserLen = Math.max(0.1, highHit ? highHit.dist : maxLaserDist);
              e.laserMesh.position.set(mx + lnx * (laserLen * 0.5), my, mz + lnz * (laserLen * 0.5));
              e.laserMesh.rotation.set(0, Math.atan2(lnx, lnz), 0);
              e.laserMesh.scale.set(1, 1, laserLen);
              e.laserMesh.visible = true;
            } else {
              e.laserMesh.visible = false;
            }
          } else {
            e.laserMesh.visible = false;
          }
        }
      } else {
        e.vx = 0;
        e.vz = 0;
        e.sprinting = false;
        e.meleeWindupTimer = 0;
        e.meleeLungeTimer = 0;
        e.heavyAimLocked = false;
        e.aimGlintActive = false;
        if (e.laserMesh) e.laserMesh.visible = false;
        this.applyPose(e, moveSpeed);
      }
    }

    if (this.pendingSummons.length > 0) {
      for (let si = 0; si < this.pendingSummons.length; si++) {
        const s = this.pendingSummons[si];
        this.callbacks.onBossSummon?.(s.boss, s.units, s.bannerText);
      }
      this.pendingSummons.length = 0;
    }

    this.stepProjectiles(
      dt,
      playerX,
      playerZ,
      playerCrouching,
      playerInvulnerable,
      world,
      spatialHash,
      fx,
      settings,
      onPlayerHit,
      onPerfectDodge,
      onFriendlyFireKill,
      onPlayerSuppressed
    );
    this.stepGrenades(
      dt,
      playerX,
      playerZ,
      playerInvulnerable,
      world,
      spatialHash,
      fx,
      settings,
      onPlayerHit,
      onPerfectDodge,
      onFriendlyFireKill,
      onEnemyExplosion
    );
  }

  private applyPose(e: EnemyUnit, moveSpeed: number): void {
    e.root.position.set(e.x, 0, e.z);
    e.root.rotation.y = e.yaw;

    const isRusher = e.archetype === 'rusher';
    const isShield = e.archetype === 'shield';
    const isHeavy = e.archetype === 'heavy';
    const shieldExposed = (e.shieldOverheated || e.finishable) && e.alive;
    const shieldStaggered = e.shieldStaggerTimer > 0 && e.alive;

    if (e.shieldGroup) {
      if (e.bossShieldBroken) {
        e.shieldGroup.visible = false;
      } else {
        e.shieldGroup.visible = true;
        if (shieldExposed) {
          e.shieldGroup.rotation.set(0.14, -1.25, 0);
          e.shieldGroup.position.set(-0.42, 0.36, 0.24);
        } else if (shieldStaggered) {
          e.shieldGroup.rotation.set(0.08, -0.95, 0);
          e.shieldGroup.position.set(-0.34, 0.4, 0.28);
        } else {
          const wobbleAmp = e.shieldHeatFrac * 0.085;
          const wobbleZ =
            wobbleAmp > 0.002 ? Math.sin(this.elapsedTime * 28.0 + e.id) * wobbleAmp : 0;
          const wobbleY =
            wobbleAmp > 0.002 ? Math.cos(this.elapsedTime * 19.0 + e.id) * wobbleAmp * 0.55 : 0;
          e.shieldGroup.rotation.set(-e.shieldRecoil * 0.28, wobbleY, wobbleZ);
          e.shieldGroup.position.set(
            0.1,
            0.42 - e.shieldRecoil * 0.03,
            0.44 - e.shieldRecoil * 0.18
          );
        }
      }
    }

    const maxStride = isHeavy
      ? e.bossKind === 'budelis' && e.bossPhase >= 3
        ? 0.58
        : 0.34
      : isShield
        ? e.bossKind === 'taranas' && e.bossPhase >= 2
          ? 0.58
          : 0.36
        : isRusher
          ? 0.68
          : 0.54;
    const strideAmp =
      e.planted || moveSpeed <= 0.1
        ? 0
        : e.sprinting
          ? maxStride
          : Math.min(maxStride, 0.24 + moveSpeed * 0.08);
    const walkAmp = strideAmp > 0 ? Math.min(1.25, strideAmp / 0.48) : 0;

    const pL = e.walkPhase;
    const fwdL = Math.sin(pL);
    const trailL = Math.max(0, -fwdL);
    const liftL = Math.max(0, Math.cos(pL));
    e.leftHipPivot.rotation.x = -fwdL * strideAmp - e.crouchAmount * 0.56;
    e.leftKneePivot.rotation.x =
      (0.12 + trailL * 0.48 + liftL * 0.62) * walkAmp +
      e.crouchAmount * 1.05 +
      (walkAmp === 0 ? 0.05 : 0);

    const pR = e.walkPhase + Math.PI;
    const fwdR = Math.sin(pR);
    const trailR = Math.max(0, -fwdR);
    const liftR = Math.max(0, Math.cos(pR));
    e.rightHipPivot.rotation.x = -fwdR * strideAmp - e.crouchAmount * 0.56;
    e.rightKneePivot.rotation.x =
      (0.12 + trailR * 0.48 + liftR * 0.62) * walkAmp +
      e.crouchAmount * 1.05 +
      (walkAmp === 0 ? 0.05 : 0);

    const bobAmp = isHeavy ? 0.016 : isShield ? 0.018 : isRusher ? 0.048 : 0.036;
    const strideBob =
      Math.abs(Math.sin(e.walkPhase)) * bobAmp * walkAmp * (1 - e.crouchAmount * 0.5);
    const pelvisCounterTwist =
      Math.sin(e.walkPhase) * (isHeavy || isShield ? 0.04 : 0.085) * walkAmp;

    const suppFactor = e.suppression > 0.05 ? Math.min(1, e.suppression / 1.4) : 0;
    const crouchDrop = e.crouchAmount * 0.28 + e.flinchHunch * 0.14;
    const basePelvisY = isRusher ? 0.69 : isShield ? 0.72 : isHeavy ? 0.73 : 0.74;
    const baseTorsoY = isRusher ? 0.73 : isShield ? 0.76 : isHeavy ? 0.77 : 0.78;

    const idleFactor = moveSpeed <= 0.1 && !e.finishable ? (e.planted ? 0.6 : 1.0) : 0;
    const breath = Math.sin(this.elapsedTime * 2.1 + e.id * 1.1) * idleFactor;
    e.chestMesh.scale.set(1 + breath * 0.016, 1 + breath * 0.01, 1 + breath * 0.022);

    e.pelvisGroup.position.y = basePelvisY + strideBob - crouchDrop;
    e.pelvisGroup.rotation.y = pelvisCounterTwist;
    e.torsoGroup.position.y = baseTorsoY + strideBob + breath * 0.01 - crouchDrop;

    const rightBaseX = isShield ? -0.27 : -0.25;
    e.rightArmGroup.position.set(rightBaseX, 0.51, 0.01);
    e.leftArmGroup.position.set(0.24, 0.51, 0.04);

    if (e.finishable && e.alive) {
      e.torsoGroup.rotation.x = 0.42 + e.flinchHunch * 0.3;
      e.torsoGroup.rotation.y = e.flinchTwist;
      e.torsoGroup.rotation.z = -e.flinchTwist * 0.2;
      e.headGroup.rotation.set(0.34, -e.flinchTwist * 0.3, 0);
      e.rightArmGroup.rotation.x = 0.28;
      e.rightArmGroup.rotation.y = 0.12;
      e.rightElbowPivot.rotation.x = -0.45;
      e.leftArmGroup.rotation.set(0.22, -0.1, 0);
      e.leftElbowPivot.rotation.x = -0.52;
    } else if (e.reloading && e.alive && e.freezeTimer <= 0) {
      const reloadPhase = 1 - e.reloadTimer / Math.max(0.1, e.reloadDuration);
      const magPulse = Math.sin(reloadPhase * Math.PI * 3) * 0.22;
      e.torsoGroup.rotation.x = e.crouchAmount * 0.26 + e.flinchHunch * 0.52 + 0.26;
      e.torsoGroup.rotation.y = e.flinchTwist + 0.12;
      e.torsoGroup.rotation.z = -e.flinchTwist * 0.24;
      e.headGroup.rotation.set(0.25, -0.12, 0);
      e.rightArmGroup.rotation.x = 0.12 - e.shoulderKick * 0.35;
      e.rightArmGroup.rotation.y = 0.22;
      e.rightElbowPivot.rotation.x = -1.15;
      e.leftArmGroup.rotation.set(-0.35 + magPulse - e.flinchHunch * 0.2, -0.55, 0);
      e.leftElbowPivot.rotation.x = -1.05;
    } else if (suppFactor > 0.05 && e.alive && e.freezeTimer <= 0) {
      e.torsoGroup.rotation.x = e.crouchAmount * 0.26 + e.flinchHunch * 0.52 + suppFactor * 0.26;
      e.torsoGroup.rotation.y = e.flinchTwist;
      e.torsoGroup.rotation.z = -e.flinchTwist * 0.24;
      e.headGroup.rotation.set(suppFactor * 0.26, -e.flinchTwist * 0.3, 0);
      e.rightArmGroup.rotation.x = 0.08 - e.shoulderKick * 0.35;
      e.rightArmGroup.rotation.y = e.shoulderKick * 0.2;
      e.rightElbowPivot.rotation.x = -1.35;
      e.leftArmGroup.rotation.set(-0.42 - e.flinchHunch * 0.25, -0.35, 0);
      e.leftElbowPivot.rotation.x = -1.08;
    } else if (
      isRusher &&
      e.meleeWindupTimer > 0 &&
      e.alive &&
      e.freezeTimer <= 0
    ) {
      const windupFrac = 1 - Math.min(1, e.meleeWindupTimer / 0.32);
      e.torsoGroup.rotation.x = 0.28 * windupFrac + e.flinchHunch * 0.52;
      e.torsoGroup.rotation.y = e.flinchTwist - 0.42 * windupFrac;
      e.torsoGroup.rotation.z = -e.flinchTwist * 0.24;
      e.headGroup.rotation.set(-0.18 * windupFrac, 0.32 * windupFrac, 0);
      e.rightArmGroup.position.set(rightBaseX, 0.53 + 0.06 * windupFrac, -0.04 * windupFrac);
      e.rightArmGroup.rotation.x = -2.15 * windupFrac;
      e.rightArmGroup.rotation.y = -0.22 * windupFrac;
      e.rightElbowPivot.rotation.x = -0.75 * windupFrac;
      e.leftArmGroup.rotation.set(-0.65, 0.2, 0);
      e.leftElbowPivot.rotation.x = -0.95;
    } else if (
      isRusher &&
      e.meleeLungeTimer > 0 &&
      e.alive &&
      e.freezeTimer <= 0
    ) {
      e.torsoGroup.rotation.x = 0.4 + e.flinchHunch * 0.4;
      e.torsoGroup.rotation.y = e.flinchTwist + 0.32;
      e.torsoGroup.rotation.z = -e.flinchTwist * 0.2;
      e.headGroup.rotation.set(-0.16, -0.25, 0);
      e.rightArmGroup.position.set(rightBaseX, 0.52, 0.08);
      e.rightArmGroup.rotation.x = -0.35;
      e.rightArmGroup.rotation.y = 0.18;
      e.rightElbowPivot.rotation.x = -0.45;
      e.leftArmGroup.rotation.set(0.32, -0.2, 0);
      e.leftElbowPivot.rotation.x = -0.82;
    } else {
      const lean = e.telegraphLean;
      const recoil = e.shoulderKick;
      const recoilTorsoTwist = -recoil * (e.weapon === 'rifle' ? 0.09 : 0.12);
      const sprintPitch = e.sprinting
        ? isRusher
          ? 0.34
          : 0.16
        : isRusher && moveSpeed > 0.2
          ? 0.28
          : 0;

      e.torsoGroup.rotation.x =
        e.crouchAmount * 0.26 + e.flinchHunch * 0.52 + lean * 0.16 + sprintPitch;
      e.torsoGroup.rotation.y = e.flinchTwist - lean * 0.14 + recoilTorsoTwist;
      e.torsoGroup.rotation.z = -e.flinchTwist * 0.24;
      e.headGroup.rotation.set(
        lean * 0.12 - sprintPitch * 0.5,
        -recoilTorsoTwist - e.flinchTwist * 0.35,
        0
      );

      if (isRusher) {
        const armSwing = Math.sin(e.walkPhase) * (e.sprinting ? 0.72 : 0.46) * walkAmp;
        e.rightArmGroup.position.set(rightBaseX, 0.51 + lean * 0.03, 0.01 - recoil * 0.06);
        e.rightArmGroup.rotation.x = -0.22 - armSwing * 0.85 - recoil * 0.2;
        e.rightArmGroup.rotation.y = recoil * 0.15;
        e.rightElbowPivot.rotation.x = -1.18 - recoil * 0.12;
        e.leftArmGroup.position.set(0.24, 0.51, 0.04);
        e.leftArmGroup.rotation.set(-0.35 + armSwing, 0.05, 0);
        e.leftElbowPivot.rotation.x = -1.12;
      } else if (isShield) {
        const lowReadyTilt = (1 - e.aimRaiseAmount) * 0.45 - lean * 0.08;
        const shieldOpen = shieldExposed || shieldStaggered;
        e.rightArmGroup.position.set(
          -0.28,
          0.51 + lean * 0.03,
          0.06 - recoil * 0.08
        );
        e.rightArmGroup.rotation.x = -0.34 + lowReadyTilt * 0.5 - recoil * 0.14 + breath * 0.015;
        e.rightArmGroup.rotation.y = -0.06;
        e.rightElbowPivot.rotation.x = -1.23 - lowReadyTilt * 0.18 - recoil * 0.1;

        e.leftArmGroup.position.set(0.24, 0.51, 0.04);
        e.leftArmGroup.rotation.set(
          shieldOpen ? -0.35 : -1.05 + breath * 0.012,
          shieldOpen ? 0.25 : -0.32,
          0
        );
        e.leftElbowPivot.rotation.x = shieldOpen ? -0.6 : -0.78;
      } else {
        const lowReadyTilt = (1 - e.aimRaiseAmount) * 0.56 - lean * 0.1;
        const twoHanded = e.weapon === 'rifle' || e.archetype === 'grenadier';
        const armSwing =
          e.sprinting && e.aimRaiseAmount < 0.25 ? Math.sin(e.walkPhase) * 0.16 * walkAmp : 0;

        e.rightArmGroup.position.set(
          rightBaseX,
          0.51 + lean * 0.03,
          0.01 - recoil * 0.085
        );
        e.rightArmGroup.rotation.x =
          -0.34 + lowReadyTilt * 0.55 - recoil * 0.16 + breath * 0.015 - armSwing * 0.35;
        e.rightArmGroup.rotation.y = 0;
        e.rightElbowPivot.rotation.x = -1.23 - lowReadyTilt * 0.22 - recoil * 0.1;

        const baseShX = twoHanded ? -0.92 : -0.78;
        const baseShY = twoHanded ? -0.68 : -0.58;
        const baseElX = twoHanded ? -0.68 : -0.82;
        e.leftArmGroup.position.set(0.24, 0.51 + lean * 0.02, 0.04 - recoil * 0.05);
        e.leftArmGroup.rotation.set(
          baseShX + lowReadyTilt * 0.42 - recoil * 0.14 + breath * 0.012 + armSwing,
          baseShY + lean * 0.08,
          0
        );
        e.leftElbowPivot.rotation.x = baseElX - lowReadyTilt * 0.18 - recoil * 0.08;
      }
    }

    const showFlash = e.muzzleFlashTimer > 0 && e.alive;
    e.muzzleFlashMesh.visible = showFlash;
    if (showFlash) {
      const sx = 0.65 + Math.random() * 0.65;
      const sy = 0.65 + Math.random() * 0.55;
      const sz = 1.05 + Math.random() * 0.95;
      e.muzzleFlashMesh.scale.set(sx, sy, sz);
      e.muzzleFlashMesh.rotation.set(
        (Math.random() - 0.5) * 0.35,
        (Math.random() - 0.5) * 0.35,
        Math.random() * Math.PI
      );
    }

    const showGlint =
      e.alive &&
      e.freezeTimer <= 0 &&
      !e.reloading &&
      !e.finishable &&
      !isRusher &&
      !isShield &&
      e.archetype !== 'grenadier' &&
      e.suppression <= 0.05 &&
      e.aimGlintActive &&
      !showFlash;
    e.aimGlintMesh.visible = showGlint;
    if (showGlint) {
      const s = 0.55 + Math.sin(e.aimGlintPhase * Math.PI) * 0.55;
      e.aimGlintMesh.scale.set(s, s, s);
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

  syncRusherHp(targetHp: number): void {
    const nextMax = Math.max(1, Math.round(targetHp));
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive || e.archetype !== 'rusher') continue;
      const frac = e.maxHp > 0 ? e.hp / e.maxHp : 1;
      e.maxHp = nextMax;
      e.hp = Math.max(1, Math.min(nextMax, frac * nextMax));
    }
  }

  clearAllLiving(): void {
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.alive) {
        e.hp = 0;
        this.finalizeEnemyDeath(e, true);
      }
      e.collapsing = false;
      e.corpseFade = 1;
      e.root.visible = false;
    }
    this.clearCallouts();
  }

  dispose(): void {
    this.projMesh.dispose();
    for (const g of this.sharedGeos) g.dispose();
    for (const m of this.sharedMats) m.dispose();
    for (const e of this.enemies) {
      for (const m of e.bodyMats) m.dispose();
      if (e.shieldMat) e.shieldMat.dispose();
      if (e.laserMat) e.laserMat.dispose();
      if (e.bossTelegraphMat) e.bossTelegraphMat.dispose();
      if (e.leaderBeaconMat) e.leaderBeaconMat.dispose();
    }
  }
}
