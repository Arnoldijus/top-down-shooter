import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EnemyManager, EnemyRayHit } from './enemies';
import { FxPoolManager } from './particles';
import { PixelRenderer } from './renderer';
import { SpatialHash } from './spatialHash';
import {
  ColliderBox,
  CombatFeedback,
  countEchoStackTotal,
  createInitialWeaponProgression,
  createScarFromEcho,
  DEFAULT_SCAR_CONFIG,
  EchoStackMap,
  EffectiveWeaponMods,
  GameSettings,
  getLiveEchoById,
  HitMarkerKind,
  MAX_WEAPON_SCARS,
  normalizeEchoBaseId,
  PlayerSaveData,
  ScarTuningConfig,
  SerializedWeaponProg,
  WEAPON_SPECS,
  WeaponEchoDef,
  WeaponId,
  WeaponProgressionState,
  WeaponSynergyInfo
} from './types';
import { BuiltWorld } from './worldBuilder';

const WEAPON_IDS: readonly WeaponId[] = ['pistol', 'rifle'];

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function createMuzzleFlashTextures(): THREE.CanvasTexture[] {
  const textures: THREE.CanvasTexture[] = [];
  const size = 64;

  const makeTex = (draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, size, size);
    draw(ctx);
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  // Helper: draw glowing flame polygon from base (x=32, y=58) shooting upward toward y=0
  const fillFlame = (
    ctx: CanvasRenderingContext2D,
    pts: Array<[number, number]>,
    innerColor: string,
    outerColor: string,
    cx = 32,
    cy = 52,
    rad = 48
  ) => {
    const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy - rad * 0.35, rad);
    grad.addColorStop(0, innerColor);
    grad.addColorStop(0.42, outerColor);
    grad.addColorStop(1, 'rgba(255, 110, 20, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fill();
  };

  const drawCore = (ctx: CanvasRenderingContext2D, rx = 8, ry = 12, cy = 50) => {
    const g = ctx.createRadialGradient(32, cy, 1, 32, cy, Math.max(rx, ry));
    g.addColorStop(0, 'rgba(255, 255, 240, 0.98)');
    g.addColorStop(0.55, 'rgba(255, 224, 130, 0.72)');
    g.addColorStop(1, 'rgba(255, 160, 40, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(32, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };

  const drawSparks = (ctx: CanvasRenderingContext2D, sparks: Array<[number, number, number]>) => {
    ctx.fillStyle = 'rgba(255, 235, 165, 0.9)';
    for (let i = 0; i < sparks.length; i++) {
      const [sx, sy, r] = sparks[i];
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  // Variant 0: Classic Compensator Cross (forward spear + twin horizontal side gas jets)
  textures.push(
    makeTex((ctx) => {
      fillFlame(
        ctx,
        [
          [32, 4], [38, 34], [60, 44], [39, 51], [35, 60], [29, 60], [25, 51], [4, 44], [26, 34]
        ],
        'rgba(255, 248, 210, 0.95)',
        'rgba(255, 155, 42, 0.82)',
        32, 46, 46
      );
      drawCore(ctx, 8, 13, 47);
    })
  );

  // Variant 1: Wide Ragged Blast Cone (heavy shotgun / muzzle blast)
  textures.push(
    makeTex((ctx) => {
      fillFlame(
        ctx,
        [
          [32, 8], [43, 18], [56, 26], [48, 42], [54, 52], [36, 58], [28, 58], [10, 52], [16, 42], [8, 26], [21, 18]
        ],
        'rgba(255, 242, 196, 0.92)',
        'rgba(255, 132, 32, 0.78)',
        32, 48, 48
      );
      drawCore(ctx, 11, 12, 48);
      drawSparks(ctx, [[12, 14, 1.5], [52, 16, 1.4], [34, 4, 1.3], [22, 10, 1.2]]);
    })
  );

  // Variant 2: Asymmetric Side-Jet (heavier left vent + diagonal spark tongue)
  textures.push(
    makeTex((ctx) => {
      fillFlame(
        ctx,
        [
          [29, 6], [37, 26], [52, 36], [38, 48], [35, 59], [27, 59], [22, 50], [3, 40], [18, 32], [22, 18]
        ],
        'rgba(255, 246, 200, 0.94)',
        'rgba(255, 145, 36, 0.8)',
        31, 46, 46
      );
      drawCore(ctx, 8, 12, 47);
      drawSparks(ctx, [[8, 28, 1.5], [16, 12, 1.2], [48, 22, 1.3]]);
    })
  );

  // Variant 3: Tri-Lobe Muzzle Brake (central lance + 2 angled 45-deg jets)
  textures.push(
    makeTex((ctx) => {
      fillFlame(
        ctx,
        [
          [32, 5], [37, 30], [56, 18], [42, 43], [36, 58], [28, 58], [22, 43], [8, 18], [27, 30]
        ],
        'rgba(255, 250, 218, 0.96)',
        'rgba(255, 162, 46, 0.82)',
        32, 44, 46
      );
      drawCore(ctx, 7, 13, 46);
    })
  );

  // Variant 4: Compact Tactical Star (tight 5-point crisp burst)
  textures.push(
    makeTex((ctx) => {
      fillFlame(
        ctx,
        [
          [32, 14], [38, 34], [54, 34], [41, 45], [46, 57], [32, 52], [18, 57], [23, 45], [10, 34], [26, 34]
        ],
        'rgba(255, 252, 224, 0.96)',
        'rgba(255, 174, 58, 0.8)',
        32, 44, 36
      );
      drawCore(ctx, 7, 9, 44);
    })
  );

  // Variant 5: Split Fork Flame (bifurcated double-tongue + core)
  textures.push(
    makeTex((ctx) => {
      fillFlame(
        ctx,
        [
          [24, 7], [32, 24], [40, 8], [44, 34], [52, 46], [36, 58], [28, 58], [12, 46], [20, 34]
        ],
        'rgba(255, 246, 206, 0.93)',
        'rgba(255, 138, 34, 0.78)',
        32, 46, 46
      );
      drawCore(ctx, 9, 11, 48);
      drawSparks(ctx, [[32, 10, 1.4], [14, 24, 1.2], [50, 26, 1.2]]);
    })
  );

  // Variant 6: Long Supersonic Spike (narrow high-velocity rifle lance)
  textures.push(
    makeTex((ctx) => {
      fillFlame(
        ctx,
        [
          [32, 2], [38, 28], [48, 44], [37, 54], [34, 61], [30, 61], [27, 54], [16, 44], [26, 28]
        ],
        'rgba(255, 254, 232, 0.98)',
        'rgba(255, 168, 52, 0.8)',
        32, 46, 50
      );
      drawCore(ctx, 6, 16, 44);
    })
  );

  // Variant 7: Ragged Fireball + Spark Ring
  textures.push(
    makeTex((ctx) => {
      fillFlame(
        ctx,
        [
          [30, 12], [40, 16], [48, 28], [44, 42], [48, 52], [34, 58], [24, 56], [14, 46], [18, 30], [22, 18]
        ],
        'rgba(255, 238, 182, 0.9)',
        'rgba(255, 122, 26, 0.76)',
        32, 44, 42
      );
      drawCore(ctx, 10, 11, 45);
      drawSparks(ctx, [[10, 20, 1.6], [54, 22, 1.5], [24, 6, 1.4], [44, 8, 1.3], [8, 42, 1.2], [56, 44, 1.2]]);
    })
  );

  // Variant 8: Twin-Port V-Blast (heavy angled dual-vent jet)
  textures.push(
    makeTex((ctx) => {
      fillFlame(
        ctx,
        [
          [16, 10], [32, 30], [48, 10], [50, 36], [40, 52], [34, 60], [30, 60], [24, 52], [14, 36]
        ],
        'rgba(255, 248, 212, 0.95)',
        'rgba(255, 150, 38, 0.8)',
        32, 46, 46
      );
      drawCore(ctx, 8, 12, 47);
      drawSparks(ctx, [[32, 14, 1.5], [10, 22, 1.3], [54, 22, 1.3]]);
    })
  );

  return textures;
}

function createWeatheredPackTexture(): THREE.CanvasTexture {
  const size = 32;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#856244';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const r = h - Math.floor(h);
      if (r < 0.22) {
        ctx.fillStyle = 'rgba(42, 28, 16, 0.22)';
        ctx.fillRect(x, y, 1, 1);
      } else if (r > 0.84) {
        ctx.fillStyle = 'rgba(182, 148, 110, 0.18)';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  // Subtle edge wear along bottom & seams
  ctx.fillStyle = 'rgba(35, 22, 12, 0.28)';
  ctx.fillRect(0, size - 3, size, 3);
  ctx.fillRect(0, 0, 2, size);
  ctx.fillRect(size - 2, 0, 2, size);
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export type RunPerkId =
  | 'shrapnel_split'
  | 'overpressure_shells'
  | 'buckshot_wall'
  | 'tungsten_core'
  | 'dash_mine'
  | 'ricochet_storm'
  | 'adrenaline_reload'
  | 'rapid_cycle'
  | 'heavy_caliber'
  | 'vampiric_surge';

export interface RunPerkDef {
  id: RunPerkId;
  name: string;
  tag: 'SHOTGUN' | 'RIFLE' | 'COMBAT' | 'MOBILITY';
  maxRank: number;
  summary: (nextRank: number) => string;
}

export interface PendingDashMine {
  x: number;
  z: number;
  timer: number;
  maxTimer: number;
  radius: number;
  damage: number;
  sparkAccum: number;
}

export const RUN_PERK_POOL: readonly RunPerkDef[] = [
  {
    id: 'shrapnel_split',
    name: 'SKEVELDRŲ SPROGIMAS',
    tag: 'COMBAT',
    maxRank: 3,
    summary: (r) => `Nukautas priešas ištaško ${2 + r} skeveldras už savęs į minią`
  },
  {
    id: 'overpressure_shells',
    name: 'SPROGSTAMIEJI ŠOVINIAI',
    tag: 'COMBAT',
    maxRank: 3,
    summary: (r) => `Kas ${Math.max(2, 5 - r)}-as šūvis sukelia smūgio bangą (${(2.6 + r * 0.65).toFixed(1)}m AoE)`
  },
  {
    id: 'buckshot_wall',
    name: 'ŠRATŲ SIENA',
    tag: 'SHOTGUN',
    maxRank: 4,
    summary: (r) => `Šratinis šauna +${r * 2} papildomus šratus ir +${r * 20}% atstūmimo jėgos`
  },
  {
    id: 'tungsten_core',
    name: 'VOLFRAMO ŠERDIS',
    tag: 'RIFLE',
    maxRank: 4,
    summary: (r) => `Automatas pramuša +${r * 2} papildomus priešus kiaurai ir +${r * 22}% žalos`
  },
  {
    id: 'ricochet_storm',
    name: 'RIKOŠETŲ KRUŠA',
    tag: 'COMBAT',
    maxRank: 3,
    summary: (r) => `Pataikiusios kulkos atšoka į ${r} artimiausius priešus (${(7.5 + r).toFixed(0)}m)`
  },
  {
    id: 'dash_mine',
    name: 'ŠRAPNELIO MINA',
    tag: 'MOBILITY',
    maxRank: 3,
    summary: (r) => `Dash palieka sprogstančią miną už nugaros (${(3.2 + r * 0.65).toFixed(1)}m spindulys)`
  },
  {
    id: 'adrenaline_reload',
    name: 'ADRENALINO UŽSITAISYMAS',
    tag: 'MOBILITY',
    maxRank: 3,
    summary: (r) =>
      r === 1
        ? 'Dash užpildo 50% dėtuvės ir +20% šaudymo greičio 2.5s'
        : `Dash pilnai užtaiso ginklą ir +${r * 20}% šaudymo greičio 2.8s`
  },
  {
    id: 'rapid_cycle',
    name: 'GREITA UGNIS',
    tag: 'COMBAT',
    maxRank: 4,
    summary: (r) => `-${r * 13}% šūvio intervalo, +${r * 25}% dėtuvės ir -${r * 15}% užsitaisymo laiko`
  },
  {
    id: 'heavy_caliber',
    name: 'SUNKUSIS KALIBRAS',
    tag: 'COMBAT',
    maxRank: 4,
    summary: (r) => `+${r * 25}% ginklų žalos ir +${r * 28}% smūgio bei pargriovimo jėgos`
  },
  {
    id: 'vampiric_surge',
    name: 'KOVOS ADRENALINAS',
    tag: 'MOBILITY',
    maxRank: 3,
    summary: (r) => `+${r * 20} Max HP, +${r * 10}% bėgimo greičio ir +${r * 2} HP už kiekvieną nukautą`
  }
];

export class PlayerController {
  readonly root = new THREE.Group();
  private readonly pelvisGroup = new THREE.Group();
  private readonly leftHipPivot = new THREE.Group();
  private readonly leftKneePivot = new THREE.Group();
  private readonly rightHipPivot = new THREE.Group();
  private readonly rightKneePivot = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly chestMesh: THREE.Mesh;
  private readonly headGroup = new THREE.Group();
  private readonly leftShoulderPivot = new THREE.Group();
  private readonly leftElbowPivot = new THREE.Group();
  private readonly rightShoulderPivot = new THREE.Group();
  private readonly rightElbowPivot = new THREE.Group();
  private readonly pistolGroup = new THREE.Group();
  private readonly rifleGroup = new THREE.Group();
  private readonly sgPumpMesh: THREE.Mesh;
  private readonly pistolMuzzleAnchor = new THREE.Object3D();
  private readonly pistolEjectAnchor = new THREE.Object3D();
  private readonly rifleMuzzleAnchor = new THREE.Object3D();
  private readonly rifleEjectAnchor = new THREE.Object3D();
  private readonly pistolFlashMesh: THREE.Group;
  private readonly rifleFlashMesh: THREE.Group;
  private readonly pistolFlashMat: THREE.MeshBasicMaterial;
  private readonly rifleFlashMat: THREE.MeshBasicMaterial;
  private readonly flashTextures: THREE.CanvasTexture[];
  private readonly packTexture: THREE.CanvasTexture;
  private glbLoaded = false;
  private readonly glbGeos: THREE.BufferGeometry[] = [];
  private readonly glbMats: THREE.Material[] = [];
  private readonly fallbackVisuals: THREE.Object3D[] = [];
  private lastFlashVariant = -1;
  private readonly shadowMesh: THREE.Mesh;

  x = 0;
  y = 0;
  z = 0;
  vaulting = false;
  vx = 0;
  vz = 0;
  hp = 100;
  maxHp = 100;
  contestedHp = 0;
  contestedDecayDelay = 0;

  legYaw = 0;
  torsoYaw = 0;
  aimYaw = 0;
  weapon: WeaponId = 'pistol';

  runEchoes: EchoStackMap = {};
  vaultEchoes: EchoStackMap = {};
  runPerks: Partial<Record<RunPerkId, number>> = {};
  cursedDmgMul = 1.0;
  cursedFragileMul = 1.0;
  dashFireWave = false;
  shotsFiredCount = 0;
  adrenalineFireTimer = 0;
  readonly pendingDashMines: PendingDashMine[] = [];
  weaponProg: Record<WeaponId, WeaponProgressionState> = {
    pistol: createInitialWeaponProgression(),
    rifle: createInitialWeaponProgression()
  };

  ammo: Record<WeaponId, number> = { pistol: 6, rifle: 24 };
  reloading = false;
  reloadTimer = 0;
  reloadDuration = 1.4;
  reloadLower = 0;

  fireCooldown = 0;
  private burstRemaining = 0;
  private burstDelayTimer = 0;
  private burstWeapon: WeaponId = 'pistol';
  firingMoveTimer = 0;
  suppression = 0;
  suppressionHoldTimer = 0;
  inCoverForSuppression = false;
  muzzleFlashTimer = 0;
  barrelSmokeTimer = 0;
  barrelSmokeAccum = 0;
  breathTimer = 1.4;
  recoilKickArm = 0;
  private recoilKickVel = 0;
  private recoilBodyKick = 0;
  private recoilBodyVel = 0;

  currentSpread = WEAPON_SPECS.pistol.baseSpread;
  private bloomSpread = 0;
  private walkPhase = 0;

  manualCrouch = false;
  inAutoCover = false;
  crouchAmount = 0;
  peekAmount = 0;
  readonly ownLowCoverIds = new Set<number>();

  readonly lastMuzzleWorld = { x: 0, y: 0, z: 0 };
  readonly lastEjectWorld = { x: 0, y: 0, z: 0 };

  cryoCharges = 3;
  maxCryoCharges = 3;
  cryoRechargeTimer = 0;
  cryoThrowCooldown = 0;
  fragKillProgress = 0;

  shoveCooldownTimer = 0;
  shoveAnimTimer = 0;
  private pumpTimer = 0;
  private pumpShellPending = false;
  empoweredShotTimer = 0;
  perfectDodgeTriggeredThisDash = false;
  momentumKills = 0;
  momentumDecayTimer = 0;
  momentumTimer = 0;
  hitFlinchX = 0;
  hitFlinchZ = 0;
  hitFlinchTimer = 0;
  private moveLeanFwd = 0;
  private moveLeanSide = 0;
  private idleBreathPhase = 0;
  private lastBreathScale = 0;
  executionPhase: 'none' | 'lunge' | 'strike' = 'none';
  executionProgress = 0;

  // Crisp directional Dash (replaces combat roll; zero bullet time / hitstop)
  dashTimer = 0;
  dashDuration = 0.21;
  dashSprintTimer = 0;
  dashCooldownTimer = 0;
  dashIframeTimer = 0;
  private dashBufferTimer = 0;
  private autoReloadTimer = 0;
  private dashDirX = 0;
  private dashDirZ = 1;
  private dashDustAccum = 0;

  private readonly tmpMuzzlePos = new THREE.Vector3();
  private readonly tmpEjectPos = new THREE.Vector3();
  private readonly tmpBarrelFwd = new THREE.Vector3();
  private readonly tmpEjectDir = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly knockbackOut = { x: 0, z: 0 };
  private readonly moveOut = { x: 0, z: 0 };
  private readonly coverQueryScratch: ColliderBox[] = [];
  private readonly pierceHits: EnemyRayHit[] = [];

  readonly scarConfig: ScarTuningConfig;
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];

  constructor(
    spawnX: number,
    spawnZ: number,
    spawnYaw: number,
    settings: GameSettings,
    scarConfig: ScarTuningConfig = { ...DEFAULT_SCAR_CONFIG }
  ) {
    this.scarConfig = scarConfig;
    this.x = spawnX;
    this.z = spawnZ;
    this.legYaw = spawnYaw;
    this.torsoYaw = spawnYaw;
    this.aimYaw = spawnYaw;
    this.ammo.pistol = settings.pistolMagSize;
    this.ammo.rifle = settings.rifleMagSize;

    const addGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geos.push(g);
      return g;
    };
    const addMat = <T extends THREE.Material>(m: T): T => {
      this.mats.push(m);
      return m;
    };

    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 32;
    shadowCanvas.height = 32;
    const sCtx = shadowCanvas.getContext('2d');
    if (sCtx) {
      const grad = sCtx.createRadialGradient(16, 16, 2, 16, 16, 15);
      grad.addColorStop(0, 'rgba(6, 9, 14, 0.72)');
      grad.addColorStop(0.58, 'rgba(6, 9, 14, 0.36)');
      grad.addColorStop(1, 'rgba(6, 9, 14, 0.0)');
      sCtx.fillStyle = grad;
      sCtx.fillRect(0, 0, 32, 32);
    }
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    const shadowGeo = addGeo(new THREE.PlaneGeometry(0.72, 0.72));
    shadowGeo.rotateX(-Math.PI * 0.5);
    const shadowMat = addMat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.56,
        depthWrite: false
      })
    );
    this.shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowMesh.position.y = 0.025;
    this.root.add(this.shadowMesh);

    // SCULPTED FLAT-SHADED LOW-POLY TACTICAL SOLDIER (Matched to turnaround reference)
    this.packTexture = createWeatheredPackTexture();

    const makeFlatMat = (hex: number, extra?: THREE.MeshLambertMaterialParameters) =>
      addMat(new THREE.MeshLambertMaterial({ color: hex, flatShading: true, ...extra }));

    const pantsMat = makeFlatMat(0x474c3f);        // Dark olive-grey tactical pants
    const kneeJointMat = makeFlatMat(0x2a2d2c);    // Dark knee & joint bands
    const bootMat = makeFlatMat(0x212427);         // Chunky dark charcoal boots
    const bootSoleMat = makeFlatMat(0x15171a);     // Boot sole
    const pelvisMat = makeFlatMat(0x323638);       // Dark charcoal pelvis & lower waist
    const beltMat = makeFlatMat(0x272a2d);         // Tactical belt
    const buckleMat = makeFlatMat(0x4e5357);       // Belt buckle
    const chestMat = makeFlatMat(0x8c946d);        // Medium olive-sage plate carrier
    const chestShadeMat = makeFlatMat(0x63694c);   // Lower chest bevel plate
    const yokeMat = makeFlatMat(0xbec69c);         // Pale sage-olive shoulder yoke & pauldrons
    const upperArmMat = makeFlatMat(0x7d8460);     // Olive-sage upper arms
    const forearmMat = makeFlatMat(0x43484d);      // Dark charcoal forearms
    const jointDarkMat = makeFlatMat(0x232629);    // Shoulder/elbow inner joints & collar
    const gloveMat = makeFlatMat(0x24272b);        // Tactical gloves
    const helmetMat = makeFlatMat(0x849274);       // Faceted olive-grey ballistic helmet
    const nvgMat = makeFlatMat(0xa19476);          // Khaki-tan NVG shroud frame
    const nvgRecessMat = makeFlatMat(0x3b4235);    // Recessed inner NVG slot
    const goggleFrameMat = makeFlatMat(0x464e55);  // Slate-grey goggle frame
    const goggleLensMat = makeFlatMat(0x222a33);   // Dark tactical goggle lenses
    const chinStrapMat = makeFlatMat(0x2d2922);    // Chinstrap
    const skinMat = makeFlatMat(0xd9aa8a);         // Faceted warm low-poly skin
    const packMat = makeFlatMat(0xffffff, { map: this.packTexture }); // Weathered brown canvas pack
    const packDarkMat = makeFlatMat(0x63472f);     // Backpack straps & flap edge
    const gunMat = makeFlatMat(0x32373c);          // Gunmetal receiver
    const gunMetalMat = makeFlatMat(0x4b5259);     // Barrel & metallic highlights
    const gunWoodMat = makeFlatMat(0x754a30);      // Warm walnut shotgun stock & pump

    // =========================================================================
    // 1. PELVIS & FACETED ARTICULATED LEGS (Hip -> Knee -> Sculpted Boot)
    // =========================================================================
    this.pelvisGroup.rotation.order = 'YXZ';
    this.pelvisGroup.position.set(0, 0.74, 0);
    this.root.add(this.pelvisGroup);

    // Tapered octagonal pelvis block (beveled corners, never a harsh cube)
    const pelvisGeo = addGeo(new THREE.CylinderGeometry(0.24, 0.19, 0.18, 8));
    pelvisGeo.rotateY(Math.PI / 8);
    pelvisGeo.scale(1.02, 1.0, 0.68);
    const pelvisMesh = new THREE.Mesh(pelvisGeo, pelvisMat);
    pelvisMesh.position.set(0, -0.02, 0);

    // Belt + center buckle
    const beltGeo = addGeo(new THREE.CylinderGeometry(0.245, 0.245, 0.068, 8));
    beltGeo.rotateY(Math.PI / 8);
    beltGeo.scale(1.04, 1.0, 0.7);
    const beltMesh = new THREE.Mesh(beltGeo, beltMat);
    beltMesh.position.set(0, 0.068, 0);

    const buckleMesh = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.095, 0.064, 0.045)), buckleMat);
    buckleMesh.position.set(0, 0.068, 0.165);
    this.pelvisGroup.add(pelvisMesh, beltMesh, buckleMesh);

    // Faceted 6-sided tapered thighs, knee joint bands, tapered shins & sculpted boots
    const thighGeo = addGeo(new THREE.CylinderGeometry(0.105, 0.088, 0.35, 6));
    const kneeBandGeo = addGeo(new THREE.CylinderGeometry(0.086, 0.086, 0.06, 6));
    const shinGeo = addGeo(new THREE.CylinderGeometry(0.088, 0.072, 0.30, 6));
    const bootAnkleGeo = addGeo(new THREE.CylinderGeometry(0.082, 0.086, 0.14, 6));
    const bootFootGeo = addGeo(new THREE.BoxGeometry(0.155, 0.085, 0.25));
    const bootToeGeo = addGeo(new THREE.CylinderGeometry(0.065, 0.082, 0.085, 6));
    const bootSoleGeo = addGeo(new THREE.BoxGeometry(0.168, 0.032, 0.275));

    const buildLeg = (hipPivot: THREE.Group, kneePivot: THREE.Group, sideSign: number) => {
      hipPivot.position.set(sideSign * 0.125, -0.05, 0);
      const thigh = new THREE.Mesh(thighGeo, pantsMat);
      thigh.position.set(0, -0.175, 0);

      kneePivot.position.set(0, -0.35, 0);
      const kneeBand = new THREE.Mesh(kneeBandGeo, kneeJointMat);
      kneeBand.position.set(0, 0.0, 0.005);

      const shin = new THREE.Mesh(shinGeo, pantsMat);
      shin.position.set(0, -0.15, 0);

      const bootAnkle = new THREE.Mesh(bootAnkleGeo, bootMat);
      bootAnkle.position.set(0, -0.25, 0.005);

      const bootFoot = new THREE.Mesh(bootFootGeo, bootMat);
      bootFoot.position.set(0, -0.295, 0.05);

      const bootToe = new THREE.Mesh(bootToeGeo, bootMat);
      bootToe.position.set(0, -0.298, 0.145);
      bootToe.scale.set(1.02, 0.85, 0.72);

      const bootSole = new THREE.Mesh(bootSoleGeo, bootSoleMat);
      bootSole.position.set(0, -0.324, 0.055);

      kneePivot.add(kneeBand, shin, bootAnkle, bootFoot, bootToe, bootSole);
      hipPivot.add(thigh, kneePivot);
    };

    buildLeg(this.leftHipPivot, this.leftKneePivot, 1);
    buildLeg(this.rightHipPivot, this.rightKneePivot, -1);
    this.pelvisGroup.add(this.leftHipPivot, this.rightHipPivot);

    // =========================================================================
    // 2. FACETED TORSO, BEVELED CHEST ARMOR, PALE SAGE YOKE & WEATHERED PACK
    // =========================================================================
    this.torsoGroup.rotation.order = 'YXZ';
    this.torsoGroup.position.set(0, 0.78, 0);
    this.root.add(this.torsoGroup);

    // Dark charcoal lower torso waist
    const waistGeo = addGeo(new THREE.CylinderGeometry(0.245, 0.23, 0.17, 8));
    waistGeo.rotateY(Math.PI / 8);
    waistGeo.scale(1.02, 1.0, 0.68);
    const waistMesh = new THREE.Mesh(waistGeo, pelvisMat);
    waistMesh.position.set(0, 0.085, 0);
    this.torsoGroup.add(waistMesh);

    // Faceted 3-tier olive-sage armored chest (beveled octagonal profile)
    const chestCoreGeo = addGeo(new THREE.CylinderGeometry(0.295, 0.255, 0.34, 8));
    chestCoreGeo.rotateY(Math.PI / 8);
    chestCoreGeo.scale(1.04, 1.0, 0.68);
    this.chestMesh = new THREE.Mesh(chestCoreGeo, chestMat);
    this.chestMesh.position.set(0, 0.34, 0.005);

    // Sculpted upper & lower front breastplate bevels (matches turnaround front plating)
    const frontUpperPlate = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.36, 0.15, 0.08)), chestMat);
    frontUpperPlate.position.set(0, 0.065, 0.165);
    frontUpperPlate.rotation.x = -0.14;

    const frontLowerPlate = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.32, 0.13, 0.07)), chestShadeMat);
    frontLowerPlate.position.set(0, -0.07, 0.155);
    frontLowerPlate.rotation.x = 0.22;

    this.chestMesh.add(frontUpperPlate, frontLowerPlate);
    const outlineMat = addMat(new THREE.MeshBasicMaterial({ color: 0x090c10, side: THREE.BackSide }));
    const chestOutline = new THREE.Mesh(chestCoreGeo, outlineMat);
    chestOutline.scale.set(1.07, 1.04, 1.08);
    this.chestMesh.add(chestOutline);
    this.torsoGroup.add(this.chestMesh);

    // Pale sage-olive shoulder yoke & flared angled pauldrons (key top-down silhouette!)
    const yokeGeo = addGeo(new THREE.CylinderGeometry(0.33, 0.31, 0.11, 8));
    yokeGeo.rotateY(Math.PI / 8);
    yokeGeo.scale(1.06, 1.0, 0.62);
    const shoulderYoke = new THREE.Mesh(yokeGeo, yokeMat);
    shoulderYoke.position.set(0, 0.515, 0.0);

    const pauldronGeo = addGeo(new THREE.BoxGeometry(0.16, 0.095, 0.25));
    const leftPauldron = new THREE.Mesh(pauldronGeo, yokeMat);
    leftPauldron.position.set(0.30, 0.0, 0.0);
    leftPauldron.rotation.z = -0.26;
    const rightPauldron = new THREE.Mesh(pauldronGeo, yokeMat);
    rightPauldron.position.set(-0.30, 0.0, 0.0);
    rightPauldron.rotation.z = 0.26;

    // Dark shoulder joint sockets beneath the pauldrons
    const sockGeo = addGeo(new THREE.SphereGeometry(0.085, 6, 5));
    const leftSock = new THREE.Mesh(sockGeo, jointDarkMat);
    leftSock.position.set(0.27, -0.05, 0.01);
    const rightSock = new THREE.Mesh(sockGeo, jointDarkMat);
    rightSock.position.set(-0.27, -0.05, 0.01);

    // Over-the-shoulder harness straps linking chest plate to backpack
    const strapOverGeo = addGeo(new THREE.BoxGeometry(0.075, 0.04, 0.34));
    const strapL = new THREE.Mesh(strapOverGeo, chestMat);
    strapL.position.set(0.145, 0.055, -0.01);
    const strapR = new THREE.Mesh(strapOverGeo, chestMat);
    strapR.position.set(-0.145, 0.055, -0.01);

    shoulderYoke.add(leftPauldron, rightPauldron, leftSock, rightSock, strapL, strapR);
    const yokeOutline = new THREE.Mesh(yokeGeo, outlineMat);
    yokeOutline.scale.set(1.06, 1.08, 1.08);
    shoulderYoke.add(yokeOutline);
    this.torsoGroup.add(shoulderYoke);

    // Dark collar ring
    const collarMesh = new THREE.Mesh(
      addGeo(new THREE.CylinderGeometry(0.125, 0.15, 0.085, 8)),
      jointDarkMat
    );
    collarMesh.position.set(0, 0.58, 0);
    this.torsoGroup.add(collarMesh);

    // Weathered Brown Canvas Backpack with Flap, Twin Straps & Waist Harness
    const packGroup = new THREE.Group();
    packGroup.position.set(0, 0.33, -0.245);

    const packBody = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.35, 0.40, 0.175)), packMat);
    const packFlap = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.365, 0.14, 0.19)), packMat);
    packFlap.position.set(0, 0.135, -0.006);
    packFlap.rotation.x = 0.06;

    const packStrapVGeo = addGeo(new THREE.BoxGeometry(0.038, 0.24, 0.025));
    const packStrapL = new THREE.Mesh(packStrapVGeo, packDarkMat);
    packStrapL.position.set(0.09, 0.07, -0.095);
    const packStrapR = new THREE.Mesh(packStrapVGeo, packDarkMat);
    packStrapR.position.set(-0.09, 0.07, -0.095);

    const packCrossBar = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.28, 0.032, 0.024)), packDarkMat);
    packCrossBar.position.set(0, 0.06, -0.096);

    const packWaistBand = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.49, 0.045, 0.30)), packDarkMat);
    packWaistBand.position.set(0, -0.14, 0.14);

    packGroup.add(packBody, packFlap, packStrapL, packStrapR, packCrossBar, packWaistBand);
    this.torsoGroup.add(packGroup);

    // =========================================================================
    // 3. HEAD, FACETED BALLISTIC DOME HELMET, GOGGLES, CHINSTRAP & NVG SHROUD
    // =========================================================================
    this.headGroup.position.set(0, 0.61, 0);

    const neckMesh = new THREE.Mesh(
      addGeo(new THREE.CylinderGeometry(0.075, 0.088, 0.11, 7)),
      skinMat
    );
    neckMesh.position.set(0, 0.05, 0);

    // Faceted low-poly head (slightly stylized heroic size for crisp readability)
    const headGeo = addGeo(new THREE.SphereGeometry(0.165, 8, 6));
    headGeo.scale(0.94, 1.06, 0.98);
    const headMesh = new THREE.Mesh(headGeo, skinMat);
    headMesh.position.set(0, 0.21, 0.01);

    // Real faceted hemispherical ballistic helmet dome (10x5 facets, flatShading)
    const domeGeo = addGeo(
      new THREE.SphereGeometry(0.212, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.56)
    );
    domeGeo.scale(0.98, 0.96, 1.04);
    const helmetDome = new THREE.Mesh(domeGeo, helmetMat);
    helmetDome.position.set(0, 0.235, -0.008);
    const domeOutline = new THREE.Mesh(domeGeo, outlineMat);
    domeOutline.scale.set(1.07, 1.07, 1.07);
    helmetDome.add(domeOutline);

    // Flared lower helmet ear/nape skirt
    const skirtGeo = addGeo(new THREE.CylinderGeometry(0.204, 0.222, 0.09, 10));
    skirtGeo.scale(0.98, 1.0, 1.04);
    const helmetSkirt = new THREE.Mesh(skirtGeo, helmetMat);
    helmetSkirt.position.set(0, 0.23, -0.014);

    // Front NVG mount shroud (khaki outer rim + dark recessed center)
    const nvgOuter = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.082, 0.088, 0.042)), nvgMat);
    nvgOuter.position.set(0, 0.315, 0.188);
    nvgOuter.rotation.x = -0.26;
    const nvgInner = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.046, 0.052, 0.046)), nvgRecessMat);
    nvgInner.position.set(0, 0.315, 0.19);
    nvgInner.rotation.x = -0.26;

    // Wrap-around beveled tactical goggles (frame + recessed twin dark lenses)
    const goggleGroup = new THREE.Group();
    goggleGroup.position.set(0, 0.215, 0.148);
    const gFrameCenter = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.225, 0.085, 0.068)), goggleFrameMat);
    const gLensL = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.088, 0.058, 0.074)), goggleLensMat);
    gLensL.position.set(0.052, 0, 0.005);
    const gLensR = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.088, 0.058, 0.074)), goggleLensMat);
    gLensR.position.set(-0.052, 0, 0.005);
    const gSideL = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.045, 0.075, 0.08)), goggleFrameMat);
    gSideL.position.set(0.115, 0, -0.032);
    gSideL.rotation.y = 0.45;
    const gSideR = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.045, 0.075, 0.08)), goggleFrameMat);
    gSideR.position.set(-0.115, 0, -0.032);
    gSideR.rotation.y = -0.45;
    goggleGroup.add(gFrameCenter, gLensL, gLensR, gSideL, gSideR);

    // Chinstrap hugging cheeks and under chin
    const strapSideGeo = addGeo(new THREE.BoxGeometry(0.026, 0.145, 0.04));
    const leftStrap = new THREE.Mesh(strapSideGeo, chinStrapMat);
    leftStrap.position.set(0.15, 0.135, 0.015);
    leftStrap.rotation.z = 0.24;
    const rightStrap = new THREE.Mesh(strapSideGeo, chinStrapMat);
    rightStrap.position.set(-0.15, 0.135, 0.015);
    rightStrap.rotation.z = -0.24;
    const chinCup = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.16, 0.032, 0.055)), chinStrapMat);
    chinCup.position.set(0, 0.068, 0.04);

    this.headGroup.add(
      neckMesh,
      headMesh,
      helmetDome,
      helmetSkirt,
      nvgOuter,
      nvgInner,
      goggleGroup,
      leftStrap,
      rightStrap,
      chinCup
    );
    this.torsoGroup.add(this.headGroup);

    // =========================================================================
    // 4. ARTICULATED ARMS (Olive Upper Arms -> Dark Charcoal Forearms -> Gloves)
    // =========================================================================
    const upperArmGeo = addGeo(new THREE.CylinderGeometry(0.078, 0.068, 0.29, 6));
    const elbowRingGeo = addGeo(new THREE.CylinderGeometry(0.066, 0.066, 0.045, 6));
    const forearmGeo = addGeo(new THREE.CylinderGeometry(0.066, 0.056, 0.27, 6));
    const handGeo = addGeo(new THREE.BoxGeometry(0.095, 0.095, 0.105));

    this.leftShoulderPivot.rotation.order = 'YXZ';
    this.leftShoulderPivot.position.set(0.28, 0.50, 0.03);
    const leftUpperArm = new THREE.Mesh(upperArmGeo, upperArmMat);
    leftUpperArm.position.set(0, -0.145, 0);
    this.leftElbowPivot.position.set(0, -0.28, 0);
    const leftElbowRing = new THREE.Mesh(elbowRingGeo, jointDarkMat);
    const leftForearm = new THREE.Mesh(forearmGeo, forearmMat);
    leftForearm.position.set(0, -0.135, 0);
    const leftHand = new THREE.Mesh(handGeo, gloveMat);
    leftHand.position.set(0, -0.265, 0.01);
    this.leftElbowPivot.add(leftElbowRing, leftForearm, leftHand);
    this.leftShoulderPivot.add(leftUpperArm, this.leftElbowPivot);
    this.torsoGroup.add(this.leftShoulderPivot);

    this.rightShoulderPivot.position.set(-0.29, 0.50, 0.01);
    const rightUpperArm = new THREE.Mesh(upperArmGeo, upperArmMat);
    rightUpperArm.position.set(0.03, -0.145, 0);
    rightUpperArm.rotation.z = 0.16;
    this.rightElbowPivot.position.set(0.07, -0.265, 0);
    const rightElbowRing = new THREE.Mesh(elbowRingGeo, jointDarkMat);
    rightElbowRing.position.set(0.01, 0, 0);
    const rightForearm = new THREE.Mesh(forearmGeo, forearmMat);
    rightForearm.position.set(0.025, -0.135, 0);
    rightForearm.rotation.z = 0.1;
    const rightHand = new THREE.Mesh(handGeo, gloveMat);
    rightHand.position.set(0.045, -0.265, 0.02);
    this.rightElbowPivot.add(rightElbowRing, rightForearm, rightHand);
    this.rightShoulderPivot.add(rightUpperArm, this.rightElbowPivot);
    this.torsoGroup.add(this.rightShoulderPivot);

    // =========================================================================
    // 5. MULTI-PART PUMP SHOTGUN (Slot 1) & HEAVY RIFLE (Slot 2)
    // =========================================================================
    this.pistolGroup.position.set(0.05, -0.14, 0.07);
    this.pistolGroup.rotation.x = Math.PI * 0.5;

    const sgStock = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.068, 0.115, 0.27)), gunWoodMat);
    sgStock.position.set(0, -0.026, -0.18);
    sgStock.rotation.x = 0.12;
    const sgReceiver = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.082, 0.105, 0.25)), gunMat);
    sgReceiver.position.set(0, 0.01, 0.03);
    const sgBarrelGeo = addGeo(new THREE.CylinderGeometry(0.026, 0.028, 0.44, 6));
    sgBarrelGeo.rotateX(Math.PI * 0.5);
    const sgBarrel = new THREE.Mesh(sgBarrelGeo, gunMetalMat);
    sgBarrel.position.set(0, 0.038, 0.34);
    const sgTubeGeo = addGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.38, 6));
    sgTubeGeo.rotateX(Math.PI * 0.5);
    const sgTube = new THREE.Mesh(sgTubeGeo, gunMat);
    sgTube.position.set(0, -0.008, 0.31);
    const sgPump = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.078, 0.076, 0.22)), gunWoodMat);
    sgPump.position.set(0, -0.016, 0.27);
    this.sgPumpMesh = sgPump;
    this.pistolMuzzleAnchor.name = 'muzzleAnchor';
    this.pistolMuzzleAnchor.position.set(0, 0.038, 0.57);
    this.pistolEjectAnchor.name = 'ejectAnchor';
    this.pistolEjectAnchor.position.set(-0.048, 0.03, 0.05);
    this.pistolGroup.add(
      sgStock,
      sgReceiver,
      sgBarrel,
      sgTube,
      sgPump,
      this.pistolMuzzleAnchor,
      this.pistolEjectAnchor
    );

    this.rifleGroup.position.set(0.05, -0.14, 0.07);
    this.rifleGroup.rotation.x = Math.PI * 0.5;
    this.rifleGroup.visible = false;

    const rfStock = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.066, 0.118, 0.26)), gunMat);
    rfStock.position.set(0, -0.015, -0.19);
    const rfReceiver = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.086, 0.112, 0.29)), gunMat);
    rfReceiver.position.set(0, 0.015, 0.04);
    const rfHandguard = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.076, 0.084, 0.26)), gunMetalMat);
    rfHandguard.position.set(0, 0.015, 0.28);
    const rfBarrelGeo = addGeo(new THREE.CylinderGeometry(0.022, 0.025, 0.38, 6));
    rfBarrelGeo.rotateX(Math.PI * 0.5);
    const rfBarrel = new THREE.Mesh(rfBarrelGeo, gunMetalMat);
    rfBarrel.position.set(0, 0.028, 0.53);
    const rfMag = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.052, 0.175, 0.084)), gunMat);
    rfMag.position.set(0, -0.1, 0.13);
    rfMag.rotation.x = 0.22;
    const rfOptic = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.048, 0.048, 0.13)), gunMetalMat);
    rfOptic.position.set(0, 0.09, 0.03);
    this.rifleMuzzleAnchor.name = 'muzzleAnchor';
    this.rifleMuzzleAnchor.position.set(0, 0.028, 0.73);
    this.rifleEjectAnchor.name = 'ejectAnchor';
    this.rifleEjectAnchor.position.set(-0.052, 0.03, 0.07);
    this.rifleGroup.add(
      rfStock,
      rfReceiver,
      rfHandguard,
      rfBarrel,
      rfMag,
      rfOptic,
      this.rifleMuzzleAnchor,
      this.rifleEjectAnchor
    );

    this.flashTextures = createMuzzleFlashTextures();
    // Plane oriented flat horizontally along +Z (top of texture = +Z forward, bottom = barrel tip)
    const flashHorizGeo = addGeo(new THREE.PlaneGeometry(0.82, 1.05));
    flashHorizGeo.rotateX(Math.PI * 0.5);
    flashHorizGeo.translate(0, 0, 0.44);

    // Crossed secondary plane for 3D volumetric fullness at camera angle
    const flashCrossGeo = addGeo(new THREE.PlaneGeometry(0.68, 0.96));
    flashCrossGeo.rotateX(Math.PI * 0.5);
    flashCrossGeo.rotateZ(Math.PI * 0.38);
    flashCrossGeo.translate(0, 0, 0.42);

    this.pistolFlashMat = addMat(
      new THREE.MeshBasicMaterial({
        map: this.flashTextures[0],
        color: 0xffffff,
        transparent: true,
        opacity: 0.94,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    );
    this.rifleFlashMat = addMat(
      new THREE.MeshBasicMaterial({
        map: this.flashTextures[0],
        color: 0xffffff,
        transparent: true,
        opacity: 0.94,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    );

    const makeMuzzleFlashGroup = (zOff: number, mat: THREE.MeshBasicMaterial): THREE.Group => {
      const fg = new THREE.Group();
      fg.position.set(0, 0, zOff);
      const p1 = new THREE.Mesh(flashHorizGeo, mat);
      const p2 = new THREE.Mesh(flashCrossGeo, mat);
      p1.renderOrder = 4;
      p2.renderOrder = 4;
      fg.add(p1, p2);
      fg.visible = false;
      return fg;
    };

    this.pistolFlashMesh = makeMuzzleFlashGroup(0.02, this.pistolFlashMat);
    this.pistolMuzzleAnchor.add(this.pistolFlashMesh);

    this.rifleFlashMesh = makeMuzzleFlashGroup(0.02, this.rifleFlashMat);
    this.rifleMuzzleAnchor.add(this.rifleFlashMesh);

    this.rightElbowPivot.add(this.pistolGroup, this.rifleGroup);

    // Track procedural fallback body meshes (keep weapons & pivots active once /models/player.glb loads)
    for (const child of this.pelvisGroup.children) {
      if (child !== this.leftHipPivot && child !== this.rightHipPivot) this.fallbackVisuals.push(child);
    }
    for (const child of this.leftHipPivot.children) {
      if (child !== this.leftKneePivot) this.fallbackVisuals.push(child);
    }
    for (const child of this.leftKneePivot.children) this.fallbackVisuals.push(child);
    for (const child of this.rightHipPivot.children) {
      if (child !== this.rightKneePivot) this.fallbackVisuals.push(child);
    }
    for (const child of this.rightKneePivot.children) this.fallbackVisuals.push(child);
    for (const child of this.torsoGroup.children) {
      if (
        child !== this.headGroup &&
        child !== this.leftShoulderPivot &&
        child !== this.rightShoulderPivot
      ) {
        this.fallbackVisuals.push(child);
      }
    }
    for (const child of this.headGroup.children) this.fallbackVisuals.push(child);
    for (const child of this.leftShoulderPivot.children) {
      if (child !== this.leftElbowPivot) this.fallbackVisuals.push(child);
    }
    for (const child of this.leftElbowPivot.children) this.fallbackVisuals.push(child);
    for (const child of this.rightShoulderPivot.children) {
      if (child !== this.rightElbowPivot) this.fallbackVisuals.push(child);
    }
    for (const child of this.rightElbowPivot.children) {
      if (child !== this.pistolGroup && child !== this.rifleGroup) this.fallbackVisuals.push(child);
    }

    // 3D Verticality: Town Hall portico steps elevation + vault arc over low cover
    const baseElevation = 0;
    const vaultArc =
      this.vaulting && this.dashTimer > 0
        ? Math.sin((this.dashTimer / this.dashDuration) * Math.PI) * 0.72
        : 0;
    if (this.dashTimer <= 0) this.vaulting = false;
    this.y = baseElevation + vaultArc;
    this.root.position.set(this.x, this.y, this.z);
    this.applyVisualPose(0);
    this.readActiveWeaponAnchors();
    this.applyStudioOverrides();
    // Grounded full-height invisible shadow caster (feet to head, 1 draw call, zero floating torso gap)
    const shadowCasterGeo = addGeo(new THREE.CylinderGeometry(0.18, 0.23, 1.62, 6));
    const shadowCasterMat = addMat(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    const shadowCasterMesh = new THREE.Mesh(shadowCasterGeo, shadowCasterMat);
    shadowCasterMesh.position.set(0, 0.81, 0);
    shadowCasterMesh.castShadow = true;
    this.root.add(shadowCasterMesh);
  }

  private applyStudioOverrides(): void {
    try {
      const raw = localStorage.getItem('vilnius_studio_overrides_v1');
      if (!raw) return;
      const store = JSON.parse(raw) as Record<string, any>;
      const data = store['player'];
      if (!data) return;

      let liveTex: THREE.Texture | null = null;
      if (data.textureDataUrl) {
        const img = new Image();
        img.src = data.textureDataUrl;
        liveTex = new THREE.Texture(img);
        liveTex.magFilter = THREE.NearestFilter;
        liveTex.minFilter = THREE.NearestFilter;
        liveTex.generateMipmaps = false;
        liveTex.colorSpace = THREE.SRGBColorSpace;
        img.onload = () => {
          if (liveTex) liveTex.needsUpdate = true;
        };
      }

      const partMap = data.parts || {};
      let mIdx = 0;
      this.root.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          if (!mesh.visible) return;
          const name = mesh.name || `Part_${mIdx}`;
          mIdx++;
          const ov = partMap[name];
          if (!ov) return;
          mesh.visible = ov.visible;
          mesh.position.set(ov.pos[0], ov.pos[1], ov.pos[2]);
          mesh.rotation.set(ov.rot[0], ov.rot[1], ov.rot[2]);
          mesh.scale.set(ov.scale[0], ov.scale[1], ov.scale[2]);
          const baseMat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshLambertMaterial;
          if (baseMat && baseMat.clone) {
            const mat = baseMat.clone();
            mat.color.setHex(ov.color);
            if (mat.emissive) mat.emissive.setHex(ov.emissive);
            if (ov.usesLiveTex && liveTex) {
              mat.map = liveTex;
              mat.color.setHex(0xffffff);
            }
            mat.needsUpdate = true;
            mesh.material = mat;
            this.mats.push(mat);
          }
        }
      });

      const jointLookup: Record<string, THREE.Object3D> = {
        pelvisGroup: this.pelvisGroup,
        torsoGroup: this.torsoGroup,
        headGroup: this.headGroup,
        leftHipPivot: this.leftHipPivot,
        leftKneePivot: this.leftKneePivot,
        rightHipPivot: this.rightHipPivot,
        rightKneePivot: this.rightKneePivot,
        leftShoulderPivot: this.leftShoulderPivot,
        leftElbowPivot: this.leftElbowPivot,
        rightShoulderPivot: this.rightShoulderPivot,
        rightElbowPivot: this.rightElbowPivot,
        pistolGroup: this.pistolGroup,
        rifleGroup: this.rifleGroup
      };

      const customParts = Array.isArray(data.customParts) ? data.customParts : [];
      for (const cp of customParts) {
        const parent = jointLookup[cp.parentJoint] || this.torsoGroup;
        const geo =
          cp.prim === 'cylinder'
            ? new THREE.CylinderGeometry(0.5, 0.5, 1, 8)
            : cp.prim === 'sphere'
              ? new THREE.SphereGeometry(0.5, 8, 6)
              : cp.prim === 'cone'
                ? new THREE.ConeGeometry(0.5, 1, 8)
                : cp.prim === 'octahedron'
                  ? new THREE.OctahedronGeometry(0.5, 0)
                  : cp.prim === 'torus'
                    ? new THREE.TorusGeometry(0.4, 0.14, 6, 12)
                    : new THREE.BoxGeometry(1, 1, 1);
        const mat = new THREE.MeshLambertMaterial({
          color: cp.usesLiveTex ? 0xffffff : cp.color,
          emissive: cp.emissive || 0x000000,
          map: cp.usesLiveTex && liveTex ? liveTex : null,
          flatShading: true
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = cp.name;
        mesh.position.set(cp.pos[0], cp.pos[1], cp.pos[2]);
        mesh.rotation.set(cp.rot[0], cp.rot[1], cp.rot[2]);
        mesh.scale.set(cp.scale[0], cp.scale[1], cp.scale[2]);
        parent.add(mesh);
        this.geos.push(geo);
        this.mats.push(mat);
      }
    } catch {
      // Ignore malformed localStorage studio data
    }
  }

  private loadCustomGlbModel(): void {
    const loader = new GLTFLoader();
    loader.load(
      '/models/player.glb',
      (gltf) => {
        const flatMat = new THREE.MeshLambertMaterial({
          color: 0xffffff,
          vertexColors: true,
          flatShading: true
        });
        this.glbMats.push(flatMat);

        const parts: Record<string, THREE.Mesh> = {};
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            this.glbGeos.push(obj.geometry);
            obj.material = flatMat;
            parts[obj.name] = obj;
          }
        });

        const required = [
          'Pelvis', 'Torso', 'Head',
          'LeftUpperLeg', 'LeftLowerLeg', 'RightUpperLeg', 'RightLowerLeg',
          'LeftUpperArm', 'LeftForearm', 'RightUpperArm', 'RightForearm'
        ];
        for (const key of required) {
          if (!parts[key]) return;
          parts[key].position.set(0, 0, 0);
        }

        // Hide procedural fallback body primitives (weapons stay visible & switch normally)
        for (let i = 0; i < this.fallbackVisuals.length; i++) {
          this.fallbackVisuals[i].visible = false;
        }

        // Mount all 11 articulated GLB parts into existing anatomical pivots
        this.pelvisGroup.add(parts.Pelvis);
        this.leftHipPivot.add(parts.LeftUpperLeg);
        this.leftKneePivot.add(parts.LeftLowerLeg);
        this.rightHipPivot.add(parts.RightUpperLeg);
        this.rightKneePivot.add(parts.RightLowerLeg);

        this.torsoGroup.add(parts.Torso);
        parts.Head.position.set(0, 0.01, 0);
        this.headGroup.add(parts.Head);

        this.leftShoulderPivot.add(parts.LeftUpperArm);
        this.leftElbowPivot.add(parts.LeftForearm);
        this.rightShoulderPivot.add(parts.RightUpperArm);
        this.rightElbowPivot.add(parts.RightForearm);

        this.glbLoaded = true;
        this.readActiveWeaponAnchors();
      },
      undefined,
      () => {
        // Keep procedural fallback silently if /models/player.glb is not yet present
      }
    );
  }

  resetForNewMap(
    spawnX: number,
    spawnZ: number,
    spawnYaw: number,
    settings: GameSettings,
    clearRun = false
  ): void {
    this.x = spawnX;
    this.z = spawnZ;
    this.vx = 0;
    this.vz = 0;
    this.hp = this.maxHp;
    this.contestedHp = 0;
    this.contestedDecayDelay = 0;
    this.legYaw = spawnYaw;
    this.torsoYaw = spawnYaw;
    this.aimYaw = spawnYaw;
    if (clearRun) {
      this.runEchoes = {};
      this.runPerks = {};
      this.cursedDmgMul = 1.0;
      this.cursedFragileMul = 1.0;
      this.dashFireWave = false;
      this.maxHp = 100;
      this.hp = 100;
    }
    this.shotsFiredCount = 0;
    this.adrenalineFireTimer = 0;
    this.pendingDashMines.length = 0;
    this.weaponProg.pistol.heat = 0;
    this.weaponProg.pistol.overheated = false;
    this.weaponProg.rifle.heat = 0;
    this.weaponProg.rifle.overheated = false;
    this.ammo.pistol = this.getEffectiveMagSize('pistol', settings);
    this.ammo.rifle = this.getEffectiveMagSize('rifle', settings);
    this.reloading = false;
    this.reloadTimer = 0;
    this.reloadLower = 0;
    this.fireCooldown = 0;
    this.burstRemaining = 0;
    this.burstDelayTimer = 0;
    this.burstWeapon = 'pistol';
    this.firingMoveTimer = 0;
    this.suppression = 0;
    this.suppressionHoldTimer = 0;
    this.inCoverForSuppression = false;
    this.muzzleFlashTimer = 0;
    this.barrelSmokeTimer = 0;
    this.recoilKickArm = 0;
    this.recoilKickVel = 0;
    this.recoilBodyKick = 0;
    this.recoilBodyVel = 0;
    this.cryoCharges = this.maxCryoCharges;
    this.cryoRechargeTimer = 0;
    this.cryoThrowCooldown = 0;
    this.fragKillProgress = 0;
    this.shoveCooldownTimer = 0;
    this.shoveAnimTimer = 0;
    this.pumpTimer = 0;
    this.pumpShellPending = false;
    this.empoweredShotTimer = 0;
    this.perfectDodgeTriggeredThisDash = false;
    this.momentumKills = 0;
    this.momentumDecayTimer = 0;
    this.momentumTimer = 0;
    this.hitFlinchX = 0;
    this.hitFlinchZ = 0;
    this.hitFlinchTimer = 0;
    this.moveLeanFwd = 0;
    this.moveLeanSide = 0;
    this.lastBreathScale = 0;
    this.executionPhase = 'none';
    this.executionProgress = 0;
    this.manualCrouch = false;
    this.inAutoCover = false;
    this.peekAmount = 0;
    this.dashTimer = 0;
    this.dashCooldownTimer = 0;
    this.dashIframeTimer = 0;
    this.dashBufferTimer = 0;
    this.autoReloadTimer = 0;
    this.ownLowCoverIds.clear();
    this.root.position.set(this.x, 0, this.z);
    this.applyVisualPose(0);
    this.readActiveWeaponAnchors();
  }

  isEchoCompatible(weaponId: WeaponId, echo: WeaponEchoDef): boolean {
    return weaponId === 'pistol'
      ? echo.category === 'short_range'
      : echo.category === 'long_range';
  }

  addRunEcho(echoId: string, count = 1): void {
    const norm = normalizeEchoBaseId(echoId);
    if (!getLiveEchoById(norm) || count <= 0) return;
    this.runEchoes[norm] = (this.runEchoes[norm] ?? 0) + Math.floor(count);
  }

  getRunEchoTotal(): number {
    return countEchoStackTotal(this.runEchoes);
  }

  getVaultEchoTotal(): number {
    return countEchoStackTotal(this.vaultEchoes);
  }

  bankRunEchoesToVault(): number {
    let banked = 0;
    for (const [id, rawCount] of Object.entries(this.runEchoes)) {
      const qty = Math.floor(rawCount);
      if (qty <= 0) continue;
      const norm = normalizeEchoBaseId(id);
      if (!getLiveEchoById(norm)) continue;
      this.vaultEchoes[norm] = (this.vaultEchoes[norm] ?? 0) + qty;
      banked += qty;
    }
    this.runEchoes = {};
    return banked;
  }

  clearRunEchoes(): void {
    this.runEchoes = {};
  }

  getRunPerkRank(id: RunPerkId): number {
    return this.runPerks[id] ?? 0;
  }

  getTotalRunPerkRanks(): number {
    let sum = 0;
    for (const v of Object.values(this.runPerks)) {
      if (typeof v === 'number') sum += v;
    }
    return sum;
  }

  applyRunPerk(id: RunPerkId, settings: GameSettings): number {
    const def = RUN_PERK_POOL.find((p) => p.id === id);
    if (!def) return 0;
    const prev = this.runPerks[id] ?? 0;
    const next = Math.min(def.maxRank, prev + 1);
    this.runPerks[id] = next;

    if (id === 'vampiric_surge' && next > prev) {
      this.maxHp += 20;
      this.hp = Math.min(this.maxHp, this.hp + 25);
    }
    if (id === 'rapid_cycle' && next > prev) {
      this.ammo.pistol = this.getEffectiveMagSize('pistol', settings);
      this.ammo.rifle = this.getEffectiveMagSize('rifle', settings);
    }
    return next;
  }

  rollRunPerkChoices(count = 3): RunPerkDef[] {
    const available = RUN_PERK_POOL.filter((p) => (this.runPerks[p.id] ?? 0) < p.maxRank);
    const pool = [...available];
    const picked: RunPerkDef[] = [];
    while (picked.length < count && pool.length > 0) {
      // Slight preference toward perks that fit active weapon or general combat
      const idx = Math.floor(Math.random() * pool.length);
      picked.push(pool.splice(idx, 1)[0]);
    }
    return picked;
  }

  equipEchoFromSource(
    weaponId: WeaponId,
    echoId: string,
    source: 'run' | 'vault',
    settings?: GameSettings
  ): boolean {
    const norm = normalizeEchoBaseId(echoId);
    const map = source === 'vault' ? this.vaultEchoes : this.runEchoes;
    const count = Math.floor(map[norm] ?? 0);
    if (count <= 0) return false;

    const live = getLiveEchoById(norm);
    if (!live || !this.isEchoCompatible(weaponId, live)) return false;

    const prog = this.weaponProg[weaponId];
    const emptySlot = prog.slots[0] === null ? 0 : prog.slots[1] === null ? 1 : -1;
    if (emptySlot === -1) return false;

    if (count <= 1) {
      delete map[norm];
    } else {
      map[norm] = count - 1;
    }
    prog.slots[emptySlot] = { ...live };

    if (settings) {
      this.ammo[weaponId] = Math.min(this.ammo[weaponId], this.getEffectiveMagSize(weaponId, settings));
    }
    return true;
  }

  exportSaveData(): PlayerSaveData {
    const cleanVault: EchoStackMap = {};
    for (const [k, v] of Object.entries(this.vaultEchoes)) {
      const qty = Math.floor(v);
      const norm = normalizeEchoBaseId(k);
      if (qty > 0 && getLiveEchoById(norm)) {
        cleanVault[norm] = (cleanVault[norm] ?? 0) + qty;
      }
    }

    const serializeWeapon = (wid: WeaponId): SerializedWeaponProg => {
      const prog = this.weaponProg[wid];
      return {
        slotIds: [
          prog.slots[0] ? normalizeEchoBaseId(prog.slots[0].id) : null,
          prog.slots[1] ? normalizeEchoBaseId(prog.slots[1].id) : null
        ],
        scarIds: prog.scars.map((s) => normalizeEchoBaseId(s.id)),
        evolutions: prog.evolutions,
        resonanceLevel: this.getLiveResonanceLevel(wid)
      };
    };

    return {
      version: 1,
      vaultEchoes: cleanVault,
      weaponProg: {
        pistol: serializeWeapon('pistol'),
        rifle: serializeWeapon('rifle')
      }
    };
  }

  importSaveData(data: PlayerSaveData, settings: GameSettings): void {
    const cleanVault: EchoStackMap = {};
    for (const [k, v] of Object.entries(data.vaultEchoes)) {
      const qty = Math.floor(v);
      const norm = normalizeEchoBaseId(k);
      if (qty > 0 && getLiveEchoById(norm)) {
        cleanVault[norm] = (cleanVault[norm] ?? 0) + qty;
      }
    }
    this.vaultEchoes = cleanVault;

    for (let wi = 0; wi < WEAPON_IDS.length; wi++) {
      const wid = WEAPON_IDS[wi];
      const src = data.weaponProg[wid];
      const nextProg = createInitialWeaponProgression();
      if (src) {
        for (let si = 0; si < 2; si++) {
          const sid = src.slotIds[si];
          if (sid) {
            const live = getLiveEchoById(sid);
            if (live) {
              nextProg.slots[si] = { ...live };
            }
          }
        }
        for (let k = 0; k < src.scarIds.length; k++) {
          const live = getLiveEchoById(src.scarIds[k]);
          if (live) {
            nextProg.scars.push(createScarFromEcho(live, this.scarConfig.scarStrengthMul));
          }
        }
        nextProg.evolutions = Math.max(0, Math.floor(src.evolutions));
      }
      this.weaponProg[wid] = nextProg;
      this.getLiveResonanceLevel(wid);
      this.ammo[wid] = this.getEffectiveMagSize(wid, settings);
    }
  }

  resetAllProgression(settings: GameSettings): void {
    this.runEchoes = {};
    this.vaultEchoes = {};
    this.weaponProg.pistol = createInitialWeaponProgression();
    this.weaponProg.rifle = createInitialWeaponProgression();
    this.ammo.pistol = this.getEffectiveMagSize('pistol', settings);
    this.ammo.rifle = this.getEffectiveMagSize('rifle', settings);
    this.reloading = false;
    this.reloadTimer = 0;
    this.reloadLower = 0;
    this.burstRemaining = 0;
    this.burstDelayTimer = 0;
  }

  getLiveResonanceLevel(weaponId: WeaponId): number {
    const prog = this.weaponProg[weaponId];
    const perRes = Math.max(1, Math.round(this.scarConfig.evolutionsPerResonance));
    prog.resonanceLevel = Math.floor(prog.evolutions / perRes);
    return prog.resonanceLevel;
  }

  syncAmmoCaps(settings: GameSettings): void {
    this.ammo.pistol = Math.min(this.ammo.pistol, this.getEffectiveMagSize('pistol', settings));
    this.ammo.rifle = Math.min(this.ammo.rifle, this.getEffectiveMagSize('rifle', settings));
  }

  getWeaponSynergy(weaponId: WeaponId): WeaponSynergyInfo {
    const slots = this.weaponProg[weaponId].slots;
    const s0 = slots[0];
    const s1 = slots[1];
    if (s0 && s1) {
      if (s0.category === 'long_range' && s1.category === 'long_range') {
        const dmgMul = this.scarConfig.synergyLongDamageMul;
        const sprMul = this.scarConfig.synergyLongSpreadMul;
        const dmgPct = Math.round((dmgMul - 1) * 100);
        const sprPct = Math.round((sprMul - 1) * 100);
        return {
          kind: 'long_range',
          name: 'Long-Range Synergy',
          summary: `${dmgPct >= 0 ? '+' : ''}${dmgPct}% DMG · ${sprPct >= 0 ? '+' : ''}${sprPct}% Spread · +25% Cooling`,
          damageMul: dmgMul,
          spreadMul: sprMul,
          knockbackMul: 1,
          reloadMul: 1,
          fireIntervalMul: 1,
          coolRateMul: 1.25
        };
      }
      if (s0.category === 'short_range' && s1.category === 'short_range') {
        const kbMul = this.scarConfig.synergyShortKnockbackMul;
        const dmgMul = this.scarConfig.synergyShortDamageMul;
        const kbPct = Math.round((kbMul - 1) * 100);
        const dmgPct = Math.round((dmgMul - 1) * 100);
        return {
          kind: 'short_range',
          name: 'Short-Range Synergy',
          summary: `${kbPct >= 0 ? '+' : ''}${kbPct}% Knockback · ${dmgPct >= 0 ? '+' : ''}${dmgPct}% DMG · +25% Cooling`,
          damageMul: dmgMul,
          spreadMul: 1,
          knockbackMul: kbMul,
          reloadMul: 1,
          fireIntervalMul: 1,
          coolRateMul: 1.25
        };
      }
      const relMul = this.scarConfig.synergyHybridReloadMul;
      const relPct = Math.round((relMul - 1) * 100);
      return {
        kind: 'hybrid',
        name: 'Hybrid Synergy',
        summary: `${relPct >= 0 ? '+' : ''}${relPct}% Reload · -8% Fire Interval`,
        damageMul: 1,
        spreadMul: 1,
        knockbackMul: 1,
        reloadMul: relMul,
        fireIntervalMul: 0.92,
        coolRateMul: 1
      };
    }
    return {
      kind: 'none',
      name: '',
      summary: 'Fill 2 slots for Synergy',
      damageMul: 1,
      spreadMul: 1,
      knockbackMul: 1,
      reloadMul: 1,
      fireIntervalMul: 1,
      coolRateMul: 1
    };
  }

  getEffectiveWeaponMods(weaponId: WeaponId): EffectiveWeaponMods {
    const prog = this.weaponProg[weaponId];
    let spreadMul = 1;
    let burstCount = 1;
    let magMul = 1;
    let reloadMul = 1;
    let damageMul = 1;
    let fireIntervalMul = 1;
    let heatPerShot = 0;
    let rangeMul = 1;
    let knockbackMul = 1;

    const applyEcho = (e: WeaponEchoDef): void => {
      spreadMul *= e.spreadMul;
      if (e.burstCount > 1) burstCount *= Math.round(e.burstCount);
      magMul *= e.magMul;
      reloadMul *= e.reloadMul;
      damageMul *= e.damageMul;
      fireIntervalMul *= e.fireIntervalMul;
      heatPerShot += e.heatPerShot;
      rangeMul *= e.rangeMul;
      knockbackMul *= e.knockbackMul;
    };

    const strength = Math.max(0.05, this.scarConfig.scarStrengthMul);
    const applyScar = (base: WeaponEchoDef): void => {
      spreadMul *= Math.max(0.05, 1 + (base.spreadMul - 1) * strength);
      if (base.burstCount > 1) burstCount += Math.round(base.burstCount) - 1;
      magMul *= Math.max(0.05, 1 + (base.magMul - 1) * strength);
      reloadMul *= Math.max(0.05, 1 + (base.reloadMul - 1) * strength);
      damageMul *= Math.max(0.05, 1 + (base.damageMul - 1) * strength);
      fireIntervalMul *= Math.max(0.05, 1 + (base.fireIntervalMul - 1) * strength);
      heatPerShot += base.heatPerShot * strength;
      rangeMul *= Math.max(0.05, 1 + (base.rangeMul - 1) * strength);
      knockbackMul *= Math.max(0.05, 1 + (base.knockbackMul - 1) * strength);
    };

    if (prog.slots[0]) applyEcho(getLiveEchoById(prog.slots[0].id) ?? prog.slots[0]);
    if (prog.slots[1]) applyEcho(getLiveEchoById(prog.slots[1].id) ?? prog.slots[1]);
    for (let i = 0; i < prog.scars.length; i++) {
      const sc = prog.scars[i];
      applyScar(getLiveEchoById(sc.id) ?? sc);
    }

    const synergy = this.getWeaponSynergy(weaponId);
    damageMul *= synergy.damageMul;
    spreadMul *= synergy.spreadMul;
    knockbackMul *= synergy.knockbackMul;
    reloadMul *= synergy.reloadMul;
    fireIntervalMul *= synergy.fireIntervalMul;

    const res = this.getLiveResonanceLevel(weaponId);
    if (res > 0) {
      damageMul *= 1 + res * this.scarConfig.resonanceDamageBonus;
      const resFactor = Math.max(0.2, 1 - res * this.scarConfig.resonanceReloadBonus);
      reloadMul *= resFactor;
      heatPerShot *= resFactor;
    }

    // Apply in-run Level-Up Perks
    const rapidRank = this.getRunPerkRank('rapid_cycle');
    if (rapidRank > 0) {
      fireIntervalMul *= Math.pow(0.87, rapidRank);
      magMul *= 1 + rapidRank * 0.25;
      reloadMul *= Math.pow(0.85, rapidRank);
    }
    const heavyRank = this.getRunPerkRank('heavy_caliber');
    if (heavyRank > 0) {
      damageMul *= 1 + heavyRank * 0.25;
      knockbackMul *= 1 + heavyRank * 0.28;
    }
    if (weaponId === 'pistol') {
      const buckRank = this.getRunPerkRank('buckshot_wall');
      if (buckRank > 0) knockbackMul *= 1 + buckRank * 0.2;
    } else {
      const tungRank = this.getRunPerkRank('tungsten_core');
      if (tungRank > 0) damageMul *= 1 + tungRank * 0.22;
    }
    if (this.adrenalineFireTimer > 0) {
      const adrRank = Math.max(1, this.getRunPerkRank('adrenaline_reload'));
      fireIntervalMul *= Math.max(0.45, 1 - adrRank * 0.18);
    }
    if (this.cursedDmgMul !== 1.0) {
      damageMul *= this.cursedDmgMul;
    }

    return {
      spreadMul: Math.max(0.08, Math.min(4.0, spreadMul)),
      burstCount: Math.max(1, Math.min(8, Math.round(burstCount))),
      magMul: Math.max(0.5, Math.min(12.0, magMul)),
      reloadMul: Math.max(0.15, Math.min(6.0, reloadMul)),
      damageMul: Math.max(0.3, Math.min(20.0, damageMul)),
      fireIntervalMul: Math.max(0.15, Math.min(4.0, fireIntervalMul)),
      heatPerShot: Math.max(0, heatPerShot),
      rangeMul: Math.max(0.4, Math.min(4.0, rangeMul)),
      knockbackMul: Math.max(0.2, Math.min(10.0, knockbackMul)),
      coolRateMul: synergy.coolRateMul,
      synergy
    };
  }

  getEffectiveMagSize(weaponId: WeaponId, settings: GameSettings): number {
    const base = weaponId === 'pistol' ? settings.pistolMagSize : settings.rifleMagSize;
    const mods = this.getEffectiveWeaponMods(weaponId);
    return Math.max(1, Math.round(base * mods.magMul));
  }

  getEffectiveReloadTime(weaponId: WeaponId, settings: GameSettings): number {
    const mods = this.getEffectiveWeaponMods(weaponId);
    return Math.max(0.35, settings.reloadTime * mods.reloadMul);
  }

  getEffectiveRange(weaponId: WeaponId, settings: GameSettings): number {
    const base =
      weaponId === 'pistol'
        ? Math.max(6.0, settings.shotgunEffectiveRange)
        : Math.max(12.0, settings.rifleEffectiveRange);
    const mods = this.getEffectiveWeaponMods(weaponId);
    return base * mods.rangeMul;
  }

  evolveWeapon(weaponId: WeaponId, settings: GameSettings): WeaponEchoDef | null {
    const prog = this.weaponProg[weaponId];
    const s0 = prog.slots[0];
    const s1 = prog.slots[1];
    if (!s0 || !s1 || prog.scars.length >= MAX_WEAPON_SCARS) return null;

    const chosen = Math.random() < 0.5 ? s0 : s1;
    const scar = createScarFromEcho(chosen, this.scarConfig.scarStrengthMul);
    prog.scars.push(scar);
    prog.slots = [null, null];
    prog.evolutions++;
    this.getLiveResonanceLevel(weaponId);

    this.ammo[weaponId] = this.getEffectiveMagSize(weaponId, settings);
    if (this.weapon === weaponId) {
      this.reloading = false;
      this.reloadTimer = 0;
      this.reloadLower = 0;
      this.burstRemaining = 0;
      this.burstDelayTimer = 0;
    }
    return scar;
  }

  isInvulnerable(): boolean {
    return this.dashIframeTimer > 0 || this.executionPhase !== 'none';
  }

  isMomentumActive(): boolean {
    return this.momentumTimer > 0;
  }

  addMomentumKills(count: number): void {
    if (count <= 0) return;
    this.momentumKills += count;
    this.momentumDecayTimer = 4.0;
    if (this.momentumKills >= 3 || this.momentumTimer > 0) {
      this.momentumTimer = 4.5;
    }
  }

  recordKills(count: number): void {
    if (count <= 0) return;
    this.addMomentumKills(count);
    if (this.cryoCharges < this.maxCryoCharges) {
      this.fragKillProgress += count;
      while (this.fragKillProgress >= 6 && this.cryoCharges < this.maxCryoCharges) {
        this.fragKillProgress -= 6;
        this.cryoCharges++;
      }
      if (this.cryoCharges >= this.maxCryoCharges) {
        this.fragKillProgress = 0;
      }
    }
  }

  grantFinisherFragCharge(): void {
    this.addMomentumKills(1);
    if (this.cryoCharges < this.maxCryoCharges) {
      this.cryoCharges++;
      if (this.cryoCharges >= this.maxCryoCharges) {
        this.fragKillProgress = 0;
      }
    }
  }

  triggerPerfectDodge(): boolean {
    if (!this.isInvulnerable() || this.perfectDodgeTriggeredThisDash || this.executionPhase !== 'none') {
      return false;
    }
    this.perfectDodgeTriggeredThisDash = true;
    this.dashCooldownTimer *= 0.5;
    this.empoweredShotTimer = 2.2;
    return true;
  }

  recoverContestedHealth(dealtDamage: number): void {
    if (this.contestedHp > 0 && dealtDamage > 0) {
      const heal = Math.min(this.contestedHp, dealtDamage * 0.30);
      this.hp = Math.min(this.maxHp, this.hp + heal);
      this.contestedHp -= heal;
    }
  }

  addSuppression(_amount: number): void {
    this.suppression = 0;
    this.suppressionHoldTimer = 0;
  }

  triggerHitFlinch(dirX: number, dirZ: number): void {
    const len = Math.hypot(dirX, dirZ);
    this.hitFlinchX = len > 0.001 ? dirX / len : -Math.sin(this.torsoYaw);
    this.hitFlinchZ = len > 0.001 ? dirZ / len : -Math.cos(this.torsoYaw);
    this.hitFlinchTimer = 0.22;
  }

  refillActiveMagazine(settings: GameSettings): void {
    const maxMag = this.getEffectiveMagSize(this.weapon, settings);
    this.ammo[this.weapon] = maxMag;
    this.reloading = false;
    this.reloadTimer = 0;
    this.reloadLower = 0;
    this.fireCooldown = 0;
    this.burstRemaining = 0;
    this.burstDelayTimer = 0;
    this.recoilKickArm = 0;
    this.recoilKickVel = 0;
    this.recoilBodyKick = 0;
    this.recoilBodyVel = 0;
    this.shoveAnimTimer = 0;
    this.firingMoveTimer = 0;
    this.dashTimer = 0;
    this.vx = 0;
    this.vz = 0;
  }

  applyKnockback(dirX: number, dirZ: number, strength: number, spatialHash: SpatialHash): void {
    this.vx += dirX * strength;
    this.vz += dirZ * strength;
    const pushDist = strength * 0.075;
    spatialHash.resolveCircleMove(
      this.x,
      this.z,
      this.x + dirX * pushDist,
      this.z + dirZ * pushDist,
      0.46,
      this.knockbackOut
    );
    this.x = this.knockbackOut.x;
    this.z = this.knockbackOut.z;
    this.root.position.set(this.x, 0, this.z);
  }

  /**
   * Sharp, grounded directional Dash in current WASD direction (or aim direction if standing still).
   * Brief ~0.25s i-frame window, crisp foot dust puff.
   */
  triggerDash(moveX: number, moveZ: number, settings: GameSettings, fx: FxPoolManager): boolean {
    if (this.dashCooldownTimer > 0 || this.dashTimer > 0) {
      this.dashBufferTimer = 0.16;
      return false;
    }
    this.dashBufferTimer = 0;
    const len = Math.hypot(moveX, moveZ);
    if (len > 0.01) {
      this.dashDirX = moveX / len;
      this.dashDirZ = moveZ / len;
    } else {
      this.dashDirX = Math.sin(this.aimYaw);
      this.dashDirZ = Math.cos(this.aimYaw);
    }
    this.dashTimer = this.dashDuration;
    this.dashSprintTimer = 0.42;
    this.dashIframeTimer = 0.26;
    this.vaulting = this.ownLowCoverIds.size > 0;
    this.perfectDodgeTriggeredThisDash = false;
    this.dashCooldownTimer = Math.max(0.8, Math.min(30, settings.dashCooldown));
    this.dashDustAccum = 0;
    this.suppression = 0;
    this.suppressionHoldTimer = 0;
    this.legYaw = Math.atan2(this.dashDirX, this.dashDirZ);

    // Immediately cancel weapon recovery/lowering; preserve reload or finish >= 75%
    this.recoilKickArm = 0;
    this.recoilKickVel = 0;
    this.recoilBodyKick = 0;
    this.recoilBodyVel = 0;
    this.shoveAnimTimer = 0;
    this.fireCooldown = 0;
    if (this.reloading) {
      const reloadProgress = 1 - this.reloadTimer / Math.max(0.01, this.reloadDuration);
      if (reloadProgress >= 0.75) {
        const maxMag = this.getEffectiveMagSize(this.weapon, settings);
        this.ammo[this.weapon] = maxMag;
        this.reloading = false;
        this.reloadTimer = 0;
        this.reloadLower = 0;
        this.fireCooldown = 0;
      }
    } else {
      this.reloadLower = 0;
    }

    for (let i = 0; i < 4; i++) {
      fx.spawnSmoke(
        this.x + (Math.random() - 0.5) * 0.35,
        0.16,
        this.z + (Math.random() - 0.5) * 0.35,
        -this.dashDirX * (1.8 + Math.random() * 1.4) + (Math.random() - 0.5) * 0.9,
        0.45 + Math.random() * 0.35,
        -this.dashDirZ * (1.8 + Math.random() * 1.4) + (Math.random() - 0.5) * 0.9,
        0.24 + Math.random() * 0.12,
        0xc4c9cd,
        0.38,
        1.15
      );
    }
    fx.spawnChipBurst(this.x, 0.12, this.z, -this.dashDirX, -this.dashDirZ, 6, 0xbec4c8, 0.75);
    const adrRank = this.getRunPerkRank('adrenaline_reload');
    if (adrRank > 0) {
      const maxM = this.getEffectiveMagSize(this.weapon, settings);
      const refill = adrRank >= 2 ? maxM : Math.ceil(maxM * 0.5);
      this.ammo[this.weapon] = Math.min(maxM, this.ammo[this.weapon] + refill);
      this.reloading = false;
      this.reloadTimer = 0;
      this.reloadLower = 0;
      this.adrenalineFireTimer = adrRank >= 2 ? 2.8 : 2.5;
    }
    const mineRank = this.getRunPerkRank('dash_mine');
    if (mineRank > 0 || this.dashFireWave) {
      const effRank = Math.max(1, mineRank);
      const fastWave = this.dashFireWave && mineRank === 0;
      this.pendingDashMines.push({
        x: this.x,
        z: this.z,
        timer: fastWave ? 0.16 : 0.45,
        maxTimer: fastWave ? 0.16 : 0.45,
        radius: (fastWave ? 3.5 : 3.2) + effRank * 0.65,
        damage: 80 + effRank * 30,
        sparkAccum: 0
      });
    }
    fx.applyBlastImpulse(this.x, this.z, 2.5, 3.2);
    return true;
  }

  triggerShove(
    enemies: EnemyManager,
    spatialHash: SpatialHash,
    fx: FxPoolManager,
    renderer: PixelRenderer,
    settings: GameSettings,
    feedback?: CombatFeedback
  ): boolean {
    if (this.shoveCooldownTimer > 0) return false;
    this.shoveCooldownTimer = 1.0;
    this.shoveAnimTimer = 0.24;
    this.recoilKickArm = 0;
    this.recoilKickVel = 0;
    this.recoilBodyKick = 0;
    this.recoilBodyVel = 0;
    this.reloadLower = 0;
    this.firingMoveTimer = 0;

    const aimDirX = Math.sin(this.torsoYaw);
    const aimDirZ = Math.cos(this.torsoYaw);
    spatialHash.resolveCircleMove(
      this.x,
      this.z,
      this.x + aimDirX * 0.42,
      this.z + aimDirZ * 0.42,
      0.37,
      this.moveOut
    );
    this.x = this.moveOut.x;
    this.z = this.moveOut.z;
    this.vx = aimDirX * 3.8;
    this.vz = aimDirZ * 3.8;
    renderer.addDirectionalKick(aimDirX, aimDirZ, 0.26 * settings.cameraKickback);
    fx.applyBlastImpulse(this.x + aimDirX * 1.1, this.z + aimDirZ * 1.1, 2.9, 4.5);

    fx.spawnChipBurst(
      this.x + aimDirX * 1.0,
      1.05,
      this.z + aimDirZ * 1.0,
      aimDirX,
      aimDirZ,
      7,
      0xcfd6db,
      1.1
    );
    fx.spawnSmoke(
      this.x + aimDirX * 1.05,
      0.95,
      this.z + aimDirZ * 1.05,
      aimDirX * 2.2,
      0.35,
      aimDirZ * 2.2,
      0.34,
      0xc2c9ce,
      0.38,
      1.2
    );

    const res = enemies.applyShoveCone(
      this.x,
      this.z,
      aimDirX,
      aimDirZ,
      spatialHash,
      fx,
      settings
    );
    if (res.dealtDamage > 0) {
      this.recoverContestedHealth(res.dealtDamage);
    }
    if (res.hitCount > 0) {
      feedback?.onHitMarker?.(res.killCount > 0 ? 'kill' : 'normal');
    }
    if (res.killCount > 0) {
      this.recordKills(res.killCount);
      feedback?.onKill?.(res.killCount, res.eliteKillCount > 0);
    }
    if (res.killCount >= 2 || res.brokeArmorOrShield) {
      feedback?.onHitstop?.(0.03);
    }
    return true;
  }

  switchWeapon(next: WeaponId): void {
    if (this.weapon === next) return;
    this.weapon = next;
    this.reloading = false;
    this.reloadTimer = 0;
    this.burstRemaining = 0;
    this.burstDelayTimer = 0;
    const nextMods = this.getEffectiveWeaponMods(next);
    const effectiveBaseSpread = WEAPON_SPECS[next].baseSpread * nextMods.spreadMul;
    if (this.momentumTimer > 0) {
      this.reloadLower = 0;
      this.fireCooldown = 0;
      this.currentSpread = effectiveBaseSpread;
    } else {
      this.reloadLower = 0.35;
      this.currentSpread = Math.max(this.currentSpread, effectiveBaseSpread * 1.8);
    }
    this.pistolGroup.visible = next === 'pistol';
    this.rifleGroup.visible = next === 'rifle';
    this.pumpTimer = 0;
    this.pumpShellPending = false;
    this.pistolFlashMesh.visible = false;
    this.rifleFlashMesh.visible = false;
  }

  startReload(settings: GameSettings, fx: FxPoolManager): void {
    const maxMag = this.getEffectiveMagSize(this.weapon, settings);
    if (this.reloading || this.ammo[this.weapon] >= maxMag) return;
    const isTactical = this.ammo[this.weapon] > 0;
    this.reloading = true;
    this.burstRemaining = 0;
    this.burstDelayTimer = 0;
    const baseTime = this.getEffectiveReloadTime(this.weapon, settings);
    this.reloadDuration = isTactical ? baseTime * 0.72 : baseTime;
    this.reloadTimer = this.reloadDuration;
    this.readActiveWeaponAnchors();
    fx.spawnDroppedMagazine(
      this.tmpEjectPos.x,
      this.tmpEjectPos.y - 0.08,
      this.tmpEjectPos.z,
      this.weapon,
      this.torsoYaw
    );
  }

  throwCryoGrenade(targetX: number, targetZ: number, fx: FxPoolManager): void {
    if (this.cryoCharges <= 0 || this.cryoThrowCooldown > 0) return;
    const dx = targetX - this.x;
    const dz = targetZ - this.z;
    const dist = Math.hypot(dx, dz);
    const maxRange = 20.0;
    let tx = targetX;
    let tz = targetZ;
    if (dist > maxRange) {
      tx = this.x + (dx / dist) * maxRange;
      tz = this.z + (dz / dist) * maxRange;
    }
    this.cryoCharges--;
    this.cryoThrowCooldown = 0.65;
    fx.launchCryoGrenade(this.x, 1.35, this.z, tx, tz);
  }

  update(
    dt: number,
    input: {
      moveX: number;
      moveZ: number;
      firing: boolean;
      aimWorldX: number;
      aimWorldZ: number;
    },
    settings: GameSettings,
    world: BuiltWorld,
    spatialHash: SpatialHash,
    enemies: EnemyManager,
    fx: FxPoolManager,
    renderer: PixelRenderer,
    feedback?: CombatFeedback,
    isSafeHub = false
  ): void {
    const spec = WEAPON_SPECS[this.weapon];
    const activeMods = this.getEffectiveWeaponMods(this.weapon);
    const activeProg = this.weaponProg[this.weapon];
    const maxMag = this.getEffectiveMagSize(this.weapon, settings);
    const wantsFiring = !isSafeHub && input.firing;

    // Clamp ammo if slider or progression changed mag size
    if (this.ammo[this.weapon] > maxMag) {
      this.ammo[this.weapon] = maxMag;
    }

    // Passive heat cooling independently for both weapons using live ScarTuningConfig rates
    for (let wi = 0; wi < WEAPON_IDS.length; wi++) {
      const prog = this.weaponProg[WEAPON_IDS[wi]];
      if (prog.heat > 0 || prog.overheated) {
        const s0 = prog.slots[0];
        const s1 = prog.slots[1];
        const coolRateMul = s0 && s1 && s0.category === s1.category ? 1.25 : 1.0;
        const baseCool = prog.overheated ? this.scarConfig.overheatCoolRate : this.scarConfig.heatCoolRate;
        const coolPerSec = Math.max(1, baseCool) * coolRateMul;
        prog.heat = Math.max(0, prog.heat - coolPerSec * dt);
        if (prog.overheated && prog.heat <= 0) {
          prog.overheated = false;
        }
      }
    }

    // Cooldowns & timers (Frag recharges strictly via kills/finishers)
    this.cryoThrowCooldown = Math.max(0, this.cryoThrowCooldown - dt);
    this.shoveCooldownTimer = Math.max(0, this.shoveCooldownTimer - dt);
    this.shoveAnimTimer = Math.max(0, this.shoveAnimTimer - dt);
    if (this.pumpTimer > 0) {
      this.pumpTimer = Math.max(0, this.pumpTimer - dt);
      if (this.pumpShellPending && this.pumpTimer <= 0.14) {
        this.pumpShellPending = false;
        this.readActiveWeaponAnchors();
        fx.spawnShellCasing(
          this.tmpEjectPos.x,
          this.tmpEjectPos.y,
          this.tmpEjectPos.z,
          this.tmpEjectDir.x,
          this.tmpEjectDir.z,
          this.tmpBarrelFwd.x,
          this.tmpBarrelFwd.z,
          'pistol'
        );
      }
    }
    this.empoweredShotTimer = Math.max(0, this.empoweredShotTimer - dt);
    this.adrenalineFireTimer = Math.max(0, this.adrenalineFireTimer - dt);
    if (this.momentumTimer > 0) {
      this.momentumTimer = Math.max(0, this.momentumTimer - dt);
    }
    if (this.momentumDecayTimer > 0) {
      this.momentumDecayTimer -= dt;
      if (this.momentumDecayTimer <= 0) {
        this.momentumDecayTimer = 0;
        this.momentumKills = 0;
      }
    }
    this.dashCooldownTimer = Math.max(0, this.dashCooldownTimer - dt);
    this.dashIframeTimer = Math.max(0, this.dashIframeTimer - dt);
    if (this.dashBufferTimer > 0) {
      this.dashBufferTimer = Math.max(0, this.dashBufferTimer - dt);
      if (this.dashCooldownTimer <= 0 && this.dashTimer <= 0) {
        this.triggerDash(input.moveX, input.moveZ, settings, fx);
      }
    }
    if (this.autoReloadTimer > 0) {
      this.autoReloadTimer = Math.max(0, this.autoReloadTimer - dt);
      if (this.autoReloadTimer <= 0 && !this.reloading && this.ammo[this.weapon] <= 0 && !isSafeHub) {
        this.startReload(settings, fx);
      }
    }
    this.hitFlinchTimer = Math.max(0, this.hitFlinchTimer - dt);
    if (wantsFiring) {
      this.firingMoveTimer = 0.32;
    } else {
      this.firingMoveTimer = Math.max(0, this.firingMoveTimer - dt);
    }
    if (this.contestedDecayDelay > 0) {
      this.contestedDecayDelay = Math.max(0, this.contestedDecayDelay - dt);
    } else if (this.contestedHp > 0) {
      this.contestedHp = Math.max(0, this.contestedHp - 24 * dt);
    }

    // 1. Snappy mouse aim tracking
    const toAimX = input.aimWorldX - this.x;
    const toAimZ = input.aimWorldZ - this.z;
    if (toAimX * toAimX + toAimZ * toAimZ > 0.02) {
      this.aimYaw = Math.atan2(toAimX, toAimZ);
    }

    const turnSpeed =
      (this.weapon === 'pistol' ? settings.pistolTurnSpeed : settings.rifleTurnSpeed) * 3.2;
    const yawErr = wrapAngle(this.aimYaw - this.torsoYaw);
    const maxTurnStep = turnSpeed * dt;
    let actualTurnRate = 0;
    if (Math.abs(yawErr) <= maxTurnStep) {
      actualTurnRate = Math.abs(yawErr) / Math.max(dt, 0.001);
      this.torsoYaw = this.aimYaw;
    } else {
      actualTurnRate = turnSpeed;
      this.torsoYaw = wrapAngle(this.torsoYaw + Math.sign(yawErr) * maxTurnStep);
    }

    // 2. Free movement: players crouch manually via C only (zero auto-cover slowdown)
    this.inAutoCover = false;
    this.peekAmount = 0;
    const wantCrouch = this.dashTimer <= 0 && this.manualCrouch;
    this.crouchAmount += ((wantCrouch ? 1 : 0) - this.crouchAmount) * Math.min(1, dt * 12);

    if (this.crouchAmount < 0.5) {
      spatialHash.collectAdjacentLowCoverIds(this.x, this.z, 1.65, this.ownLowCoverIds);
    } else {
      this.ownLowCoverIds.clear();
    }

    // 3. Fluid Hades-style movement: sleek collision, dash-to-sprint momentum & distance-synced stride
    let speed = 0;
    const prevMoveX = this.x;
    const prevMoveZ = this.z;
    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      const frac = this.dashTimer / this.dashDuration;
      const dashSpd = 11.5 + frac * 7.5;
      this.vx = this.dashDirX * dashSpd;
      this.vz = this.dashDirZ * dashSpd;
      speed = dashSpd;

      spatialHash.resolveCircleMove(
        this.x,
        this.z,
        this.x + this.vx * dt,
        this.z + this.vz * dt,
        0.37,
        this.moveOut
      );
      this.x = this.moveOut.x;
      this.z = this.moveOut.z;
      this.walkPhase += Math.hypot(this.x - prevMoveX, this.z - prevMoveZ) * 2.2;
      this.legYaw = Math.atan2(this.dashDirX, this.dashDirZ);

      this.dashDustAccum += dt;
      if (this.dashDustAccum >= 0.055) {
        this.dashDustAccum = 0;
        fx.spawnSmoke(
          this.x,
          0.14,
          this.z,
          -this.dashDirX * 1.2 + (Math.random() - 0.5) * 0.5,
          0.32,
          -this.dashDirZ * 1.2 + (Math.random() - 0.5) * 0.5,
          0.22,
          0xc8cdd1,
          0.32,
          1.1
        );
      }
    } else {
      const inLen = Math.hypot(input.moveX, input.moveZ);
      const nx = inLen > 0.01 ? input.moveX / inLen : 0;
      const nz = inLen > 0.01 ? input.moveZ / inLen : 0;
      if (this.dashSprintTimer > 0) {
        this.dashSprintTimer = inLen > 0.01 ? Math.max(0, this.dashSprintTimer - dt) : 0;
      }
      const dashSprintMul = 1.0 + 0.34 * (this.dashSprintTimer / 0.42);
      const crouchMul = this.crouchAmount > 0.5 ? 0.78 : 1.0;
      const perkSpdMul = 1.0 + this.getRunPerkRank('vampiric_surge') * 0.10;
      const momentumMul = this.momentumTimer > 0 ? 1.18 : 1.0;
      // Frictionless Halls-of-Torment movement: firing never bogs down your footwork
      const maxSpd =
        settings.playerMoveSpeed * crouchMul * perkSpdMul * momentumMul * dashSprintMul;

      const targetVx = nx * maxSpd;
      const targetVz = nz * maxSpd;
      const accel = inLen > 0.01 ? 26.0 : 24.0;
      this.vx += (targetVx - this.vx) * Math.min(1, dt * accel);
      this.vz += (targetVz - this.vz) * Math.min(1, dt * accel);

      speed = Math.hypot(this.vx, this.vz);
      if (speed > 0.02) {
        spatialHash.resolveCircleMove(
          this.x,
          this.z,
          this.x + this.vx * dt,
          this.z + this.vz * dt,
          0.37,
          this.moveOut
        );
        this.x = this.moveOut.x;
        this.z = this.moveOut.z;
      }
      const movedDist = Math.hypot(this.x - prevMoveX, this.z - prevMoveZ);
      if (inLen > 0.01 && movedDist > 0.002) {
        const aimDirX = Math.sin(this.torsoYaw);
        const aimDirZ = Math.cos(this.torsoYaw);
        const forwardDot = (this.vx * aimDirX + this.vz * aimDirZ) / Math.max(0.01, speed);
        const isBackpedaling = forwardDot < -0.25;
        this.walkPhase += (isBackpedaling ? -1 : 1) * movedDist * 2.55;

        const moveYaw = Math.atan2(this.vx, this.vz);
        const desiredLegYaw = isBackpedaling ? wrapAngle(moveYaw + Math.PI) : moveYaw;
        const relToTorso = Math.max(-0.85, Math.min(0.85, wrapAngle(desiredLegYaw - this.torsoYaw)));
        const clampedLegYaw = wrapAngle(this.torsoYaw + relToTorso);
        const legErr = wrapAngle(clampedLegYaw - this.legYaw);
        this.legYaw = wrapAngle(this.legYaw + legErr * Math.min(1, dt * 16));
      } else {
        const legErr = wrapAngle(this.torsoYaw - this.legYaw);
        this.legYaw = wrapAngle(this.legYaw + legErr * Math.min(1, dt * 11));
      }
    }

    // 4. Reload handling (+35% faster under Combat Momentum)
    if (this.reloading) {
      const reloadRate = this.momentumTimer > 0 ? 1.35 : 1.0;
      this.reloadTimer -= dt * reloadRate;
      this.reloadLower += (1 - this.reloadLower) * Math.min(1, dt * 14);
      if (this.reloadTimer <= 0) {
        this.reloading = false;
        this.reloadTimer = 0;
        this.ammo[this.weapon] = maxMag;
      }
    } else {
      this.reloadLower += (0 - this.reloadLower) * Math.min(1, dt * 12);
    }

    // 4b. Suppression hold & cover-accelerated decay (clear immediately in safe Hub)
    if (isSafeHub) {
      this.suppression = 0;
      this.suppressionHoldTimer = 0;
      this.inCoverForSuppression = false;
    } else {
      const nearbyCover = spatialHash.queryRadius(this.x, this.z, 1.45, this.coverQueryScratch);
      let nearCover = false;
      for (let i = 0; i < nearbyCover.length; i++) {
        const c = nearbyCover[i];
        if (c.disabled || c.heightType === 'boundary') continue;
        const dx = this.x - c.x;
        const dz = this.z - c.z;
        const lx = Math.abs(dx * c.cos + dz * c.sin) - c.halfW;
        const lz = Math.abs(-dx * c.sin + dz * c.cos) - c.halfD;
        const ox = Math.max(0, lx);
        const oz = Math.max(0, lz);
        if (ox * ox + oz * oz <= 1.45 * 1.45) {
          nearCover = true;
          break;
        }
      }
      const inCoverOrCrouched = nearCover || this.manualCrouch;
      this.inCoverForSuppression = inCoverOrCrouched;
      if (this.suppressionHoldTimer > 0) {
        const holdRate = inCoverOrCrouched ? 2.0 : 1.0;
        this.suppressionHoldTimer = Math.max(0, this.suppressionHoldTimer - dt * holdRate);
      } else if (this.suppression > 0) {
        const decayRate = inCoverOrCrouched ? 55.0 : 18.0;
        this.suppression = Math.max(0, this.suppression - decayRate * dt);
      }
    }

    // 5. Crisp Aim Settle (+ Suppression spread bloom & Echo spread modifiers)
    const spreadMod = activeMods.spreadMul;
    this.bloomSpread = Math.max(0, this.bloomSpread - dt * 0.14 * settings.aimSettleSpeed);
    const crouchTighten = 1.0 - this.crouchAmount * 0.34;
    const moveBloom = (speed / Math.max(1.0, settings.playerMoveSpeed)) * spec.moveSpreadFactor * 0.45 * spreadMod;
    const turnLagBloom =
      Math.min(1.0, Math.abs(yawErr) * 1.4 + actualTurnRate * 0.06) * spec.turnSpreadFactor * spreadMod;
    const suppSpread = 0;
    const effectiveMaxSpread = spec.maxSpread * spreadMod;
    const desiredSpread = Math.min(
      effectiveMaxSpread,
      spec.baseSpread * spreadMod * crouchTighten + moveBloom + turnLagBloom + this.bloomSpread + suppSpread
    );

    const settleTau = 0.115 / Math.max(0.35, settings.aimSettleSpeed);
    const settleAlpha = 1 - Math.exp(-dt / settleTau);
    this.currentSpread += (desiredSpread - this.currentSpread) * settleAlpha;

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
    // Heavy mechanical spring recovery for gun/arm kick & upper-body brace
    const isRifleSpring = this.weapon === 'rifle';
    const armK = isRifleSpring ? 165.0 : 105.0;
    const armDamp = isRifleSpring ? 21.0 : 16.5;
    const armAcc = -armK * this.recoilKickArm - armDamp * this.recoilKickVel;
    this.recoilKickVel += armAcc * dt;
    this.recoilKickArm += this.recoilKickVel * dt;
    if (Math.abs(this.recoilKickArm) < 0.002 && Math.abs(this.recoilKickVel) < 0.01) {
      this.recoilKickArm = 0;
      this.recoilKickVel = 0;
    }

    const bodyK = isRifleSpring ? 95.0 : 68.0;
    const bodyDamp = isRifleSpring ? 15.5 : 12.5;
    const bodyAcc = -bodyK * this.recoilBodyKick - bodyDamp * this.recoilBodyVel;
    this.recoilBodyVel += bodyAcc * dt;
    this.recoilBodyKick += this.recoilBodyVel * dt;
    if (Math.abs(this.recoilBodyKick) < 0.002 && Math.abs(this.recoilBodyVel) < 0.01) {
      this.recoilBodyKick = 0;
      this.recoilBodyVel = 0;
    }

    this.idleBreathPhase += dt * 2.3;
    const relFwd = this.vx * Math.sin(this.torsoYaw) + this.vz * Math.cos(this.torsoYaw);
    const relLeft = this.vx * Math.cos(this.torsoYaw) - this.vz * Math.sin(this.torsoYaw);
    const targetLeanFwd = Math.max(-1, Math.min(1, relFwd / 5.2)) * 0.19;
    const targetLeanSide = Math.max(-1, Math.min(1, -relLeft / 5.2)) * 0.16;
    const leanAlpha = Math.min(1, dt * 11);
    this.moveLeanFwd += (targetLeanFwd - this.moveLeanFwd) * leanAlpha;
    this.moveLeanSide += (targetLeanSide - this.moveLeanSide) * leanAlpha;

    // Apply articulated 3D pose BEFORE reading weapon anchor world matrices
    this.applyVisualPose(speed);

    // 6. Firing Logic (with 2-round burst follow-up and per-weapon overheat lockout; disabled in safe Hub)
    if (isSafeHub) {
      this.burstRemaining = 0;
      this.burstDelayTimer = 0;
    } else {
      if (this.burstRemaining > 0) {
        if (
          this.burstWeapon !== this.weapon ||
          this.reloading ||
          activeProg.overheated ||
          this.ammo[this.weapon] <= 0
        ) {
          this.burstRemaining = 0;
          this.burstDelayTimer = 0;
        } else {
          this.burstDelayTimer -= dt;
          if (this.burstDelayTimer <= 0) {
            this.burstRemaining--;
            this.burstDelayTimer = this.burstRemaining > 0 ? 0.075 : 0;
            const aimDist = Math.hypot(input.aimWorldX - this.x, input.aimWorldZ - this.z);
            this.fireShot(spec, settings, world, spatialHash, enemies, fx, renderer, aimDist, speed, feedback, true);
          }
        }
      }

      if (wantsFiring && this.reloading && this.ammo[this.weapon] > 0) {
        this.reloading = false;
        this.reloadTimer = 0;
        this.reloadLower = 0;
      }

      if (
        wantsFiring &&
        !this.reloading &&
        !activeProg.overheated &&
        this.fireCooldown <= 0 &&
        this.burstRemaining <= 0
      ) {
        if (this.ammo[this.weapon] <= 0) {
          this.startReload(settings, fx);
        } else {
          const aimDist = Math.hypot(input.aimWorldX - this.x, input.aimWorldZ - this.z);
          this.fireShot(spec, settings, world, spatialHash, enemies, fx, renderer, aimDist, speed, feedback, false);
        }
      }
    }

    // 7. Barrel smoke wisps & rain steam after shots (spawned directly from muzzleAnchor)
    if (this.barrelSmokeTimer > 0) {
      this.barrelSmokeTimer = Math.max(0, this.barrelSmokeTimer - dt);
      this.barrelSmokeAccum += dt;
      const isRain = world.grid.atmosphere === 'night_rain';
      if (this.barrelSmokeAccum >= (isRain ? 0.065 : 0.09)) {
        this.barrelSmokeAccum = 0;
        this.readActiveWeaponAnchors();
        const windX = isRain ? -0.55 : 0.18;
        const windZ = isRain ? 0.35 : 0.08;
        fx.spawnSmoke(
          this.tmpMuzzlePos.x,
          this.tmpMuzzlePos.y,
          this.tmpMuzzlePos.z,
          windX + (Math.random() - 0.5) * 0.25,
          (isRain ? 0.85 : 0.55) + Math.random() * 0.25,
          windZ + (Math.random() - 0.5) * 0.25,
          isRain ? 0.19 : 0.15,
          isRain ? 0xd2dce2 : 0xb4bec4,
          isRain ? 0.95 : 0.75,
          1.05
        );
      }
    }

    // 8. Cold breath puffs (outdoors only)
    if (!isSafeHub) {
      this.breathTimer -= dt;
      if (this.breathTimer <= 0) {
        this.breathTimer = 2.4 + Math.random() * 1.4;
        const fxDir = Math.sin(this.torsoYaw);
        const fzDir = Math.cos(this.torsoYaw);
        fx.spawnSmoke(
          this.x + fxDir * 0.26,
          1.52 - this.crouchAmount * 0.34,
          this.z + fzDir * 0.26,
          fxDir * 0.5,
          0.38,
          fzDir * 0.5,
          0.16,
          0xcbe0ea,
          0.68,
          0.85
        );
      }
    }
  }

  private readActiveWeaponAnchors(): void {
    const weaponGroup = this.weapon === 'rifle' ? this.rifleGroup : this.pistolGroup;
    const muzzleAnchor = this.weapon === 'rifle' ? this.rifleMuzzleAnchor : this.pistolMuzzleAnchor;
    const ejectAnchor = this.weapon === 'rifle' ? this.rifleEjectAnchor : this.pistolEjectAnchor;

    weaponGroup.updateWorldMatrix(true, true);

    muzzleAnchor.getWorldPosition(this.tmpMuzzlePos);
    muzzleAnchor.getWorldQuaternion(this.tmpQuat);
    this.tmpBarrelFwd.set(0, 0, 1).applyQuaternion(this.tmpQuat);
    this.tmpBarrelFwd.y = 0;
    if (this.tmpBarrelFwd.lengthSq() > 1e-6) {
      this.tmpBarrelFwd.normalize();
    } else {
      this.tmpBarrelFwd.set(Math.sin(this.torsoYaw), 0, Math.cos(this.torsoYaw));
    }

    ejectAnchor.getWorldPosition(this.tmpEjectPos);
    ejectAnchor.getWorldQuaternion(this.tmpQuat);
    this.tmpEjectDir.set(-1, 0, 0).applyQuaternion(this.tmpQuat);
    this.tmpEjectDir.y = 0;
    if (this.tmpEjectDir.lengthSq() > 1e-6) {
      this.tmpEjectDir.normalize();
    } else {
      this.tmpEjectDir.set(-Math.cos(this.torsoYaw), 0, Math.sin(this.torsoYaw));
    }

    this.lastMuzzleWorld.x = this.tmpMuzzlePos.x;
    this.lastMuzzleWorld.y = this.tmpMuzzlePos.y;
    this.lastMuzzleWorld.z = this.tmpMuzzlePos.z;
    this.lastEjectWorld.x = this.tmpEjectPos.x;
    this.lastEjectWorld.y = this.tmpEjectPos.y;
    this.lastEjectWorld.z = this.tmpEjectPos.z;
  }

  private updateWeaponArmAndFlash(): void {
    const isRifle = this.weapon === 'rifle';
    const recoil = this.recoilKickArm;
    const breath = this.lastBreathScale;
    const shoveSwing =
      this.shoveAnimTimer > 0 ? Math.sin((this.shoveAnimTimer / 0.24) * Math.PI) : 0;

    if (this.executionPhase === 'lunge') {
      const p = this.executionProgress;
      this.rightShoulderPivot.position.z = 0.01 - 0.05 * p;
      this.rightShoulderPivot.rotation.x = -0.34 + 0.19 * p;
      this.rightElbowPivot.rotation.x = -1.23 - 0.19 * p;

      this.leftShoulderPivot.position.z = 0.04 - 0.08 * p;
      this.leftShoulderPivot.rotation.set(-0.9 + 0.65 * p, -0.7 + 1.05 * p, 0);
      this.leftElbowPivot.rotation.x = -0.72 - 0.63 * p;
    } else if (this.executionPhase === 'strike') {
      this.rightShoulderPivot.position.z = 0.11;
      this.rightShoulderPivot.rotation.x = -0.85;
      this.rightElbowPivot.rotation.x = -0.72;

      this.leftShoulderPivot.position.z = 0.12;
      this.leftShoulderPivot.rotation.set(-1.25, -0.35, 0);
      this.leftElbowPivot.rotation.x = -0.45;
    } else {
      // Right arm: axial straight-back recoil into shoulder (barrel stays level, never points at sky)
      const recoilPitch = isRifle ? 0.05 : 0.08;
      const recoilBackZ = isRifle ? 0.145 : 0.19;
      this.rightShoulderPivot.position.z = 0.01 - recoil * recoilBackZ;
      this.rightShoulderPivot.rotation.x =
        -0.34 - recoil * recoilPitch + this.reloadLower * 0.5 + breath * 0.018;
      this.rightElbowPivot.rotation.x =
        -1.23 + recoil * (isRifle ? 0.04 : 0.06) + this.reloadLower * 0.22;

      // Left arm: welded to forend, riding straight-back kick in sync
      const baseShX = isRifle ? -0.94 : -0.9;
      const baseShY = isRifle ? -0.68 : -0.72;
      const baseElX = isRifle ? -0.68 : -0.74;
      const gunShX =
        baseShX - recoil * recoilPitch + this.reloadLower * 0.42 + breath * 0.014;
      const gunShY = baseShY + recoil * 0.06 + this.reloadLower * 0.24;
      const gunElX = baseElX + recoil * 0.04 - this.reloadLower * 0.28;

      const pumpPull = !isRifle && this.pumpTimer > 0 ? Math.sin((this.pumpTimer / 0.28) * Math.PI) : 0;
      this.sgPumpMesh.position.z = 0.27 - pumpPull * 0.115;
      this.leftShoulderPivot.position.z =
        0.04 - recoil * (recoilBackZ * 0.85) - pumpPull * 0.105 + shoveSwing * 0.1;
      this.leftShoulderPivot.rotation.set(
        gunShX * (1 - shoveSwing) + -1.42 * shoveSwing,
        gunShY * (1 - shoveSwing) + -0.18 * shoveSwing,
        0
      );
      this.leftElbowPivot.rotation.x = gunElX * (1 - shoveSwing) + -0.22 * shoveSwing;
    }

    const showFlash = this.muzzleFlashTimer > 0;
    this.pistolFlashMesh.visible = showFlash && this.weapon === 'pistol';
    this.rifleFlashMesh.visible = showFlash && this.weapon === 'rifle';
    if (showFlash) {
      const flashMat = isRifle ? this.rifleFlashMat : this.pistolFlashMat;
      const t = Math.min(1, this.muzzleFlashTimer / 0.042);
      flashMat.opacity = 0.25 + t * 0.72;
    }
  }

  private fireShot(
    spec: (typeof WEAPON_SPECS)['pistol'],
    settings: GameSettings,
    world: BuiltWorld,
    spatialHash: SpatialHash,
    enemies: EnemyManager,
    fx: FxPoolManager,
    renderer: PixelRenderer,
    aimDist: number,
    _moveSpeed: number,
    feedback?: CombatFeedback,
    isBurstFollowup = false
  ): void {
    const empowered = this.empoweredShotTimer > 0;
    if (empowered) {
      this.empoweredShotTimer = 0;
    }

    const mods = this.getEffectiveWeaponMods(this.weapon);
    const prog = this.weaponProg[this.weapon];

    this.ammo[this.weapon]--;
    this.shotsFiredCount++;
    if (this.ammo[this.weapon] <= 0) {
      this.autoReloadTimer = 0.12;
    }
    const baseFireInterval = this.weapon === 'rifle' ? settings.rifleFireInterval : spec.fireInterval;
    this.fireCooldown = Math.max(0.08, baseFireInterval * mods.fireIntervalMul);
    this.firingMoveTimer = 0.32;
    this.muzzleFlashTimer = 0.042;
    this.barrelSmokeTimer = 1.55;
    this.recoilKickArm = Math.min(1.25, this.recoilKickArm * 0.3 + 1.0);
    this.recoilKickVel = this.weapon === 'rifle' ? 3.8 : 5.2;
    this.recoilBodyKick = Math.min(1.15, this.recoilBodyKick * 0.3 + (this.weapon === 'rifle' ? 0.72 : 1.0));
    this.recoilBodyVel = this.weapon === 'rifle' ? 2.2 : 3.2;

    // Pick a fresh muzzle flash shape from 9 distinct variants (never repeat twice in a row)
    let nextVariant = Math.floor(Math.random() * this.flashTextures.length);
    if (nextVariant === this.lastFlashVariant) {
      nextVariant = (nextVariant + 1 + Math.floor(Math.random() * (this.flashTextures.length - 1))) % this.flashTextures.length;
    }
    this.lastFlashVariant = nextVariant;
    const activeFlashMat = this.weapon === 'rifle' ? this.rifleFlashMat : this.pistolFlashMat;
    const activeFlashMesh = this.weapon === 'rifle' ? this.rifleFlashMesh : this.pistolFlashMesh;
    activeFlashMat.map = this.flashTextures[nextVariant];
    activeFlashMat.needsUpdate = true;
    const flipX = Math.random() < 0.5 ? -1 : 1;
    const baseS = this.weapon === 'rifle' ? 0.88 + Math.random() * 0.36 : 1.12 + Math.random() * 0.42;
    activeFlashMesh.scale.set(baseS * flipX, baseS, baseS * (0.88 + Math.random() * 0.35));
    activeFlashMesh.rotation.z = (Math.random() - 0.5) * 0.25;

    if (mods.heatPerShot > 0) {
      prog.heat = Math.min(100, prog.heat + mods.heatPerShot);
      if (prog.heat >= 100) {
        prog.overheated = true;
        this.burstRemaining = 0;
        this.burstDelayTimer = 0;
        this.barrelSmokeTimer = Math.max(this.barrelSmokeTimer, 2.2);
      }
    }
    if (!isBurstFollowup && mods.burstCount > 1 && this.ammo[this.weapon] > 0 && !prog.overheated) {
      this.burstRemaining = mods.burstCount - 1;
      this.burstDelayTimer = 0.075;
      this.burstWeapon = this.weapon;
    }

    // Sync arm recoil & flash transforms, then compute world matrices directly from gun-hand anchors
    this.updateWeaponArmAndFlash();
    this.readActiveWeaponAnchors();

    const mx = this.tmpMuzzlePos.x;
    const my = this.tmpMuzzlePos.y;
    const mz = this.tmpMuzzlePos.z;
    const ex = this.tmpEjectPos.x;
    const ey = this.tmpEjectPos.y;
    const ez = this.tmpEjectPos.z;
    const ejectDirX = this.tmpEjectDir.x;
    const ejectDirZ = this.tmpEjectDir.z;
    const barrelFwdX = this.tmpBarrelFwd.x;
    const barrelFwdZ = this.tmpBarrelFwd.z;

    // Camera stays completely steady when firing; recoil is strictly in arms/torso.

    fx.triggerPointLight(
      mx,
      my + 0.08,
      mz,
      empowered ? 0xffe896 : 0xffc468,
      this.weapon === 'rifle' ? 7.6 : 10.0,
      0.06
    );
    if (this.weapon === 'pistol') {
      this.pumpTimer = 0.28;
      this.pumpShellPending = true;
    } else {
      fx.spawnShellCasing(ex, ey, ez, ejectDirX, ejectDirZ, barrelFwdX, barrelFwdZ, this.weapon);
    }
    // Crisp muzzle gas & cordite puff
    fx.spawnSmoke(
      mx,
      my,
      mz,
      barrelFwdX * 2.2,
      0.32,
      barrelFwdZ * 2.2,
      this.weapon === 'rifle' ? 0.24 : 0.32,
      0xc4cbd0,
      0.48,
      1.15
    );

    this.bloomSpread = Math.min(
      spec.maxSpread * mods.spreadMul,
      this.bloomSpread + spec.recoilBloom * mods.spreadMul
    );
    enemies.alertNearby(this.x, this.z, 24, this.x, this.z);

    const hasHighGround = this.y > 0.25;
    const ignoreSet = this.crouchAmount < 0.5 ? this.ownLowCoverIds : null;
    const maxEffectiveRange = this.getEffectiveRange(this.weapon, settings);
    const aimDirX = Math.sin(this.torsoYaw);
    const aimDirZ = Math.cos(this.torsoYaw);
    const clampedDist = Math.max(1.8, Math.min(maxEffectiveRange, aimDist));
    const clampedX = this.x + aimDirX * clampedDist;
    const clampedZ = this.z + aimDirZ * clampedDist;
    const spreadScale = Math.max(0.4, settings.groundSpreadScale);

    let totalDealtDamage = 0;
    let totalKills = 0;
    let eliteKills = 0;
    let anyArmorBroke = false;
    let bestMarker: HitMarkerKind | null = null;
    let primaryImpactX = clampedX;
    let primaryImpactZ = clampedZ;
    let hasPrimaryImpact = false;
    let primaryHitEnemyId = -1;
    let primaryHitDirX = aimDirX;
    let primaryHitDirZ = aimDirZ;
    const killedForShrapnel: Array<{ x: number; y: number; z: number; dx: number; dz: number; id: number }> = [];
    const recordMarker = (kind: HitMarkerKind): void => {
      if (kind === 'kill') bestMarker = 'kill';
      else if (kind === 'normal' && bestMarker !== 'kill') bestMarker = 'normal';
      else if (bestMarker === null) bestMarker = kind;
    };

    if (this.weapon === 'pistol') {
      // Slot 1: 6-pellet Shotgun with cursor-zone scatter & close-range shred/falloff
      const pelletCount = 6 + this.getRunPerkRank('buckshot_wall') * 2;
      const baseR = (0.16 + clampedDist * 0.09) * mods.spreadMul;
      const spreadContrib = clampedDist * this.currentSpread * 0.75;
      const scatterR = Math.min(clampedDist * 0.35, (baseR + spreadContrib) * spreadScale);
      const sector = (Math.PI * 2) / pelletCount;

      for (let p = 0; p < pelletCount; p++) {
        const theta = p * sector + (Math.random() - 0.5) * sector * 0.85;
        const rad = scatterR * Math.sqrt(Math.random());
        const landX = clampedX + Math.cos(theta) * rad;
        const landZ = clampedZ + Math.sin(theta) * rad;
        const toLandX = landX - this.x;
        const toLandZ = landZ - this.z;
        const toLandDist = Math.hypot(toLandX, toLandZ);
        const dirX = toLandDist > 0.001 ? toLandX / toLandDist : aimDirX;
        const dirZ = toLandDist > 0.001 ? toLandZ / toLandDist : aimDirZ;

        const highHit = spatialHash.raycast2D(this.x, this.z, dirX, dirZ, maxEffectiveRange, -1, true);
        const maxHighDist = highHit ? highHit.dist : maxEffectiveRange;
        const lowHit = hasHighGround
          ? null
          : spatialHash.raycast2D(
              this.x,
              this.z,
              dirX,
              dirZ,
              maxHighDist,
              -1,
              false,
              ignoreSet
            );
        const enemyHit = enemies.raycastEnemiesHeightAware(
          this.x,
          this.z,
          dirX,
          dirZ,
          maxHighDist,
          lowHit
        );
        const worldHit = lowHit ?? highHit;

        if (p === 0) {
          const resolvedEndDist = enemyHit
            ? enemyHit.dist
            : worldHit
              ? worldHit.dist
              : Math.min(maxEffectiveRange, toLandDist);
          enemies.notifyShotNearMiss(
            this.x,
            this.z,
            dirX,
            dirZ,
            resolvedEndDist,
            enemyHit ? enemyHit.enemy.id : -1,
            settings
          );
        }

        if (enemyHit) {
          const dot = (enemyHit.hitX - mx) * dirX + (enemyHit.hitZ - mz) * dirZ;
          const sx = dot > 0.15 ? mx : this.x + dirX * 0.25;
          const sz = dot > 0.15 ? mz : this.z + dirZ * 0.25;
          fx.spawnTracer(sx, my, sz, enemyHit.hitX, enemyHit.hitY, enemyHit.hitZ);

          const tFalloff = Math.max(
            0,
            Math.min(1, (enemyHit.dist - 5.5) / Math.max(0.5, maxEffectiveRange - 5.5))
          );
          const falloffMul = 1.0 - tFalloff * 0.65;
          const hitDamage = spec.damage * falloffMul * mods.damageMul;
          const hitArmorDamage = spec.armorDamage * falloffMul * mods.damageMul;
          const hitKnockback = spec.knockback * falloffMul * mods.knockbackMul;

          const out = enemies.applyHit(
            enemyHit.enemy,
            enemyHit.hitX,
            enemyHit.hitY,
            enemyHit.hitZ,
            dirX,
            dirZ,
            hitDamage,
            hitArmorDamage,
            hitKnockback,
            settings,
            spatialHash,
            fx,
            { empowered, shotgunOrBlast: true }
          );
          totalDealtDamage += out.effectiveDamage;
          if (!hasPrimaryImpact) {
            hasPrimaryImpact = true;
            primaryImpactX = enemyHit.hitX;
            primaryImpactZ = enemyHit.hitZ;
            primaryHitEnemyId = enemyHit.enemy.id;
            primaryHitDirX = dirX;
            primaryHitDirZ = dirZ;
          }
          if (out.killed) {
            totalKills++;
            if (out.isElite) eliteKills++;
            recordMarker('kill');
            killedForShrapnel.push({ x: enemyHit.hitX, y: enemyHit.hitY, z: enemyHit.hitZ, dx: dirX, dz: dirZ, id: enemyHit.enemy.id });
          } else if (out.shielded) {
            recordMarker('shield');
          } else {
            recordMarker('normal');
          }
          if (out.armorBroke) anyArmorBroke = true;
        } else if (worldHit) {
          const hy =
            worldHit.collider.heightType === 'low'
              ? Math.min(worldHit.collider.topY * 0.82, my)
              : my;
          const dot = (worldHit.x - mx) * dirX + (worldHit.z - mz) * dirZ;
          if (dot > 0.15) {
            fx.spawnTracer(mx, my, mz, worldHit.x, hy, worldHit.z);
          } else {
            fx.spawnTracer(
              this.x + dirX * 0.25,
              my,
              this.z + dirZ * 0.25,
              worldHit.x,
              hy,
              worldHit.z
            );
          }

          const kind = worldHit.collider.kind;
          if (kind === 'car') {
            const res = world.hitCar(worldHit.collider.refIndex, worldHit.x, worldHit.z, dirX, dirZ, 14);
            fx.spawnCarHitEffects(
              worldHit.x,
              hy,
              worldHit.z,
              dirX,
              dirZ,
              res.carX,
              res.carZ,
              res.colorHex,
              res.brokeHeadlights,
              res.brokeGlass,
              res.detachedParts,
              res.ignited,
              true,
              res.detachStage,
              res.tireBurst,
              res.tireX,
              res.tireZ
            );
          } else if (kind === 'tree') {
            world.hitTree(worldHit.collider.refIndex, dirX, dirZ);
            fx.spawnChipBurst(worldHit.x, hy, worldHit.z, -dirX, -dirZ, 5, 0x8f7252, 0.85);
            fx.spawnChipBurst(worldHit.x, hy + 2.4, worldHit.z, dirX * 0.4, dirZ * 0.4, 7, 0x4b5c3e, 0.9);
          } else {
            const hitInfo = world.hitStructure(
              worldHit.collider,
              worldHit.x,
              hy,
              worldHit.z,
              dirX,
              dirZ,
              spec.damage * mods.damageMul
            );
            fx.spawnStructureHitEffects(worldHit.x, hy, worldHit.z, dirX, dirZ, hitInfo, true);
          }
        } else {
          let gx = landX;
          let gz = landZ;
          if (toLandDist > maxEffectiveRange) {
            const extHigh = spatialHash.raycast2D(this.x, this.z, dirX, dirZ, toLandDist, -1, true);
            const extMax = extHigh ? extHigh.dist : toLandDist;
            const extLow = spatialHash.raycast2D(
              this.x,
              this.z,
              dirX,
              dirZ,
              extMax,
              -1,
              false,
              ignoreSet
            );
            const extHit = extLow ?? extHigh;
            if (extHit) {
              gx = extHit.x;
              gz = extHit.z;
            }
          }
          const dot = (gx - mx) * dirX + (gz - mz) * dirZ;
          const sx = dot > 0.15 ? mx : this.x + dirX * 0.25;
          const sz = dot > 0.15 ? mz : this.z + dirZ * 0.25;
          fx.spawnTracer(sx, my, sz, gx, 0.04, gz);
          if (spatialHash.isWalkableCell(gx, gz)) {
            fx.spawnGroundImpact(gx, gz, dirX, dirZ);
          }
        }
      }
    } else {
      // Slot 2: Heavy Rifle — crisp cursor-zone precision, pierces up to 2 enemies (3 when empowered)
      const distR = (0.04 + clampedDist * 0.018) * mods.spreadMul;
      const spreadR = clampedDist * this.currentSpread * 0.75;
      const crouchTighten = this.crouchAmount > 0.5 ? 0.65 : 1.0;
      const scatterR = Math.min(clampedDist * 0.18, (distR + spreadR) * crouchTighten * spreadScale);

      const u1 = Math.max(1e-6, Math.random());
      const u2 = Math.random();
      const gaussMag = Math.min(1.0, Math.sqrt(-2.0 * Math.log(u1)) * 0.45);
      const theta = u2 * Math.PI * 2;
      const landX = clampedX + Math.cos(theta) * gaussMag * scatterR;
      const landZ = clampedZ + Math.sin(theta) * gaussMag * scatterR;
      const toLandX = landX - this.x;
      const toLandZ = landZ - this.z;
      const toLandDist = Math.hypot(toLandX, toLandZ);
      const dirX = toLandDist > 0.001 ? toLandX / toLandDist : aimDirX;
      const dirZ = toLandDist > 0.001 ? toLandZ / toLandDist : aimDirZ;

      const highHit = spatialHash.raycast2D(this.x, this.z, dirX, dirZ, maxEffectiveRange, -1, true);
      const maxHighDist = highHit ? highHit.dist : maxEffectiveRange;
      const lowHit = hasHighGround
        ? null
        : spatialHash.raycast2D(
            this.x,
            this.z,
            dirX,
            dirZ,
            maxHighDist,
            -1,
            false,
            ignoreSet
          );

      const maxPierceHits = (empowered ? 3 : 2) + this.getRunPerkRank('tungsten_core') * 2;
      const hitCount = enemies.raycastEnemiesPiercing(
        this.x,
        this.z,
        dirX,
        dirZ,
        maxHighDist,
        lowHit,
        maxPierceHits,
        this.pierceHits
      );
      const worldHit = lowHit ?? highHit;

      const resolvedEndDist =
        hitCount > 0
          ? this.pierceHits[hitCount - 1].dist
          : worldHit
            ? worldHit.dist
            : Math.min(maxEffectiveRange, toLandDist);
      enemies.notifyShotNearMiss(
        this.x,
        this.z,
        dirX,
        dirZ,
        resolvedEndDist,
        hitCount > 0 ? this.pierceHits[0].enemy.id : -1,
        settings
      );

      let stoppedOnShield = false;
      let lastHitX = mx;
      let lastHitY = my;
      let lastHitZ = mz;
      for (let h = 0; h < hitCount; h++) {
        const eh = this.pierceHits[h];
        lastHitX = eh.hitX;
        lastHitY = eh.hitY;
        lastHitZ = eh.hitZ;

        const tFalloff = Math.max(
          0,
          Math.min(1, (eh.dist - 11.0) / Math.max(0.5, maxEffectiveRange - 11.0))
        );
        const falloffMul = 1.0 - tFalloff * 0.45;
        const hitDamage = spec.damage * falloffMul * mods.damageMul;
        const hitArmorDamage = spec.armorDamage * falloffMul * mods.damageMul;

        const out = enemies.applyHit(
          eh.enemy,
          eh.hitX,
          eh.hitY,
          eh.hitZ,
          dirX,
          dirZ,
          hitDamage,
          hitArmorDamage,
          spec.knockback * mods.knockbackMul,
          settings,
          spatialHash,
          fx,
          { empowered, shotgunOrBlast: false }
        );
        totalDealtDamage += out.effectiveDamage;
        if (!hasPrimaryImpact) {
          hasPrimaryImpact = true;
          primaryImpactX = eh.hitX;
          primaryImpactZ = eh.hitZ;
          primaryHitEnemyId = eh.enemy.id;
          primaryHitDirX = dirX;
          primaryHitDirZ = dirZ;
        }
        if (out.killed) {
          totalKills++;
          if (out.isElite) eliteKills++;
          recordMarker('kill');
          killedForShrapnel.push({ x: eh.hitX, y: eh.hitY, z: eh.hitZ, dx: dirX, dz: dirZ, id: eh.enemy.id });
        } else if (out.shielded) {
          recordMarker('shield');
        } else {
          recordMarker('normal');
        }
        if (out.armorBroke) anyArmorBroke = true;
        if (out.shielded) {
          stoppedOnShield = true;
          break;
        }
      }

      if (stoppedOnShield || hitCount >= maxPierceHits) {
        const dot = (lastHitX - mx) * dirX + (lastHitZ - mz) * dirZ;
        const sx = dot > 0.15 ? mx : this.x + dirX * 0.25;
        const sz = dot > 0.15 ? mz : this.z + dirZ * 0.25;
        fx.spawnTracer(sx, my, sz, lastHitX, lastHitY, lastHitZ);
      } else if (worldHit) {
        const hy =
          worldHit.collider.heightType === 'low'
            ? Math.min(worldHit.collider.topY * 0.82, my)
            : my;
        const dot = (worldHit.x - mx) * dirX + (worldHit.z - mz) * dirZ;
        if (dot > 0.15) {
          fx.spawnTracer(mx, my, mz, worldHit.x, hy, worldHit.z);
        } else {
          fx.spawnTracer(this.x + dirX * 0.25, my, this.z + dirZ * 0.25, worldHit.x, hy, worldHit.z);
        }

        const kind = worldHit.collider.kind;
        if (kind === 'car') {
          const res = world.hitCar(worldHit.collider.refIndex, worldHit.x, worldHit.z, dirX, dirZ, 30);
          fx.spawnCarHitEffects(
            worldHit.x,
            hy,
            worldHit.z,
            dirX,
            dirZ,
            res.carX,
            res.carZ,
            res.colorHex,
            res.brokeHeadlights,
            res.brokeGlass,
            res.detachedParts,
            res.ignited,
            true,
            res.detachStage,
            res.tireBurst,
            res.tireX,
            res.tireZ
          );
        } else if (kind === 'tree') {
          world.hitTree(worldHit.collider.refIndex, dirX, dirZ);
          fx.spawnChipBurst(worldHit.x, hy, worldHit.z, -dirX, -dirZ, 5, 0x8f7252, 0.85);
          fx.spawnChipBurst(worldHit.x, hy + 2.4, worldHit.z, dirX * 0.4, dirZ * 0.4, 7, 0x4b5c3e, 0.9);
        } else {
          const hitInfo = world.hitStructure(
            worldHit.collider,
            worldHit.x,
            hy,
            worldHit.z,
            dirX,
            dirZ,
            spec.damage * mods.damageMul
          );
          fx.spawnStructureHitEffects(worldHit.x, hy, worldHit.z, dirX, dirZ, hitInfo, true);
        }

        // Ricochet off hard surfaces at shallow angles, or penetration through wood/cars/low cover
        const incDot = Math.abs(dirX * worldHit.nx + dirZ * worldHit.nz);
        const canPenetrate =
          worldHit.collider.kind === 'prop' ||
          worldHit.collider.kind === 'car' ||
          worldHit.collider.heightType === 'low';

        if (incDot < 0.52 && !canPenetrate) {
          const dotN = dirX * worldHit.nx + dirZ * worldHit.nz;
          const refX = dirX - 2 * dotN * worldHit.nx;
          const refZ = dirZ - 2 * dotN * worldHit.nz;
          const rLen = Math.hypot(refX, refZ) || 1;
          const rdx = refX / rLen;
          const rdz = refZ / rLen;
          const ricStartX = worldHit.x + worldHit.nx * 0.08;
          const ricStartZ = worldHit.z + worldHit.nz * 0.08;
          const ricDist = 9.0;

          fx.spawnChipBurst(ricStartX, hy, ricStartZ, rdx, rdz, 7, 0xffe494, 1.55);
          const ricWall = spatialHash.raycast2D(ricStartX, ricStartZ, rdx, rdz, ricDist, -1, false, null);
          const ricMax = ricWall ? ricWall.dist : ricDist;
          const ricEnemy = enemies.raycastEnemiesHeightAware(ricStartX, ricStartZ, rdx, rdz, ricMax, null);

          if (ricEnemy) {
            fx.spawnTracer(ricStartX, hy, ricStartZ, ricEnemy.hitX, ricEnemy.hitY, ricEnemy.hitZ, 0xffd27a);
            const out = enemies.applyHit(
              ricEnemy.enemy,
              ricEnemy.hitX,
              ricEnemy.hitY,
              ricEnemy.hitZ,
              rdx,
              rdz,
              spec.damage * 0.55 * mods.damageMul,
              spec.armorDamage * 0.4,
              spec.knockback * 0.5,
              settings,
              spatialHash,
              fx,
              { empowered: false, shotgunOrBlast: false }
            );
            totalDealtDamage += out.effectiveDamage;
            if (out.killed) {
              totalKills++;
              if (out.isElite) eliteKills++;
              recordMarker('kill');
            } else if (out.shielded) {
              recordMarker('shield');
            } else {
              recordMarker('normal');
            }
          } else {
            const exR = ricWall ? ricWall.x : ricStartX + rdx * ricMax;
            const ezR = ricWall ? ricWall.z : ricStartZ + rdz * ricMax;
            fx.spawnTracer(ricStartX, hy, ricStartZ, exR, Math.max(0.1, hy - 0.15), ezR, 0xffd27a);
          }
        } else if (canPenetrate) {
          const spreadAng = (Math.random() - 0.5) * 0.14;
          const cosA = Math.cos(spreadAng);
          const sinA = Math.sin(spreadAng);
          const pdx = dirX * cosA - dirZ * sinA;
          const pdz = dirX * sinA + dirZ * cosA;
          const penStartX = worldHit.x + dirX * 1.15;
          const penStartZ = worldHit.z + dirZ * 1.15;
          const penDist = 8.5;

          const penWall = spatialHash.raycast2D(penStartX, penStartZ, pdx, pdz, penDist, worldHit.collider.id, false, null);
          const penMax = penWall ? penWall.dist : penDist;
          const penEnemy = enemies.raycastEnemiesHeightAware(penStartX, penStartZ, pdx, pdz, penMax, null);

          if (penEnemy) {
            fx.spawnTracer(penStartX, hy, penStartZ, penEnemy.hitX, penEnemy.hitY, penEnemy.hitZ, 0xffcc88);
            const out = enemies.applyHit(
              penEnemy.enemy,
              penEnemy.hitX,
              penEnemy.hitY,
              penEnemy.hitZ,
              pdx,
              pdz,
              spec.damage * 0.55 * mods.damageMul,
              spec.armorDamage * 0.5,
              spec.knockback * 0.6,
              settings,
              spatialHash,
              fx,
              { empowered: false, shotgunOrBlast: false }
            );
            totalDealtDamage += out.effectiveDamage;
            if (out.killed) {
              totalKills++;
              if (out.isElite) eliteKills++;
              recordMarker('kill');
            } else if (out.shielded) {
              recordMarker('shield');
            } else {
              recordMarker('normal');
            }
          }
        }
      } else {
        let gx = landX;
        let gz = landZ;
        if (hitCount > 0) {
          const lastHitDist = this.pierceHits[hitCount - 1].dist;
          if (toLandDist < lastHitDist + 0.5) {
            const pastDist = Math.min(maxEffectiveRange, lastHitDist + 2.8);
            gx = this.x + dirX * pastDist;
            gz = this.z + dirZ * pastDist;
          } else if (toLandDist > maxEffectiveRange) {
            const extHigh = spatialHash.raycast2D(this.x, this.z, dirX, dirZ, toLandDist, -1, true);
            const extMax = extHigh ? extHigh.dist : toLandDist;
            const extLow = spatialHash.raycast2D(
              this.x,
              this.z,
              dirX,
              dirZ,
              extMax,
              -1,
              false,
              ignoreSet
            );
            const extHit = extLow ?? extHigh;
            if (extHit) {
              gx = extHit.x;
              gz = extHit.z;
            }
          }
        } else if (toLandDist > maxEffectiveRange) {
          const extHigh = spatialHash.raycast2D(this.x, this.z, dirX, dirZ, toLandDist, -1, true);
          const extMax = extHigh ? extHigh.dist : toLandDist;
          const extLow = spatialHash.raycast2D(
            this.x,
            this.z,
            dirX,
            dirZ,
            extMax,
            -1,
            false,
            ignoreSet
          );
          const extHit = extLow ?? extHigh;
          if (extHit) {
            gx = extHit.x;
            gz = extHit.z;
          }
        }
        const dot = (gx - mx) * dirX + (gz - mz) * dirZ;
        const sx = dot > 0.15 ? mx : this.x + dirX * 0.25;
        const sz = dot > 0.15 ? mz : this.z + dirZ * 0.25;
        fx.spawnTracer(sx, my, sz, gx, 0.04, gz);
        if (spatialHash.isWalkableCell(gx, gz)) {
          fx.spawnGroundImpact(gx, gz, dirX, dirZ);
        }
      }
    }

    // --- IN-RUN PERK CHAIN EFFECTS (Physical Shrapnel, Ricochet Storm, Overpressure Blast) ---
    const shrapRank = this.getRunPerkRank('shrapnel_split');
    if (shrapRank > 0 && killedForShrapnel.length > 0) {
      const shrapCount = 2 + shrapRank;
      const maxShrapSources = Math.min(2, killedForShrapnel.length);
      for (let s = 0; s < maxShrapSources; s++) {
        const src = killedForShrapnel[s];
        const baseAng = Math.atan2(src.dx, src.dz);
        fx.spawnChipBurst(src.x, src.y, src.z, src.dx, src.dz, 7, 0xffc864, 1.45);
        for (let k = 0; k < shrapCount; k++) {
          const frac = shrapCount > 1 ? k / (shrapCount - 1) - 0.5 : 0;
          const ang = baseAng + frac * 1.1 + (Math.random() - 0.5) * 0.14;
          const sdx = Math.sin(ang);
          const sdz = Math.cos(ang);
          const sDist = 7.5;
          const sWall = spatialHash.raycast2D(src.x, src.z, sdx, sdz, sDist, -1, true);
          const sMax = sWall ? sWall.dist : sDist;
          const sHit = enemies.raycastEnemiesHeightAware(src.x, src.z, sdx, sdz, sMax, null);
          if (sHit && sHit.enemy.id !== src.id) {
            fx.spawnTracer(src.x, src.y, src.z, sHit.hitX, sHit.hitY, sHit.hitZ, 0xffb84d);
            const sOut = enemies.applyHit(
              sHit.enemy,
              sHit.hitX,
              sHit.hitY,
              sHit.hitZ,
              sdx,
              sdz,
              (18 + shrapRank * 9) * mods.damageMul,
              14 * mods.damageMul,
              0.85 * mods.knockbackMul,
              settings,
              spatialHash,
              fx,
              { empowered: false, shotgunOrBlast: true }
            );
            totalDealtDamage += sOut.effectiveDamage;
            if (sOut.killed) {
              totalKills++;
              if (sOut.isElite) eliteKills++;
              recordMarker('kill');
            }
          } else {
            const exS = sWall ? sWall.x : src.x + sdx * sMax;
            const ezS = sWall ? sWall.z : src.z + sdz * sMax;
            fx.spawnTracer(src.x, src.y, src.z, exS, Math.max(0.15, src.y - 0.25), ezS, 0xffb84d);
          }
        }
      }
    }

    const ricRank = this.getRunPerkRank('ricochet_storm');
    if (ricRank > 0 && primaryHitEnemyId >= 0) {
      const targets = enemies.findNearestEnemies(
        primaryImpactX,
        primaryImpactZ,
        7.5 + ricRank,
        primaryHitEnemyId,
        ricRank
      );
      for (let ti = 0; ti < targets.length; ti++) {
        const t = targets[ti];
        const rdx = t.x - primaryImpactX;
        const rdz = t.z - primaryImpactZ;
        const rLen = Math.hypot(rdx, rdz) || 1;
        fx.spawnTracer(primaryImpactX, 1.12, primaryImpactZ, t.x, 1.12, t.z, 0xffe48a);
        const rOut = enemies.applyHit(
          t,
          t.x,
          1.12,
          t.z,
          rdx / rLen,
          rdz / rLen,
          spec.damage * (0.58 + ricRank * 0.12) * mods.damageMul,
          spec.armorDamage * 0.65 * mods.damageMul,
          spec.knockback * 0.7 * mods.knockbackMul,
          settings,
          spatialHash,
          fx,
          { empowered: false, shotgunOrBlast: false }
        );
        totalDealtDamage += rOut.effectiveDamage;
        if (rOut.killed) {
          totalKills++;
          if (rOut.isElite) eliteKills++;
          recordMarker('kill');
        }
      }
    }

    const overRank = this.getRunPerkRank('overpressure_shells');
    if (overRank > 0 && hasPrimaryImpact) {
      const cadence = Math.max(2, 5 - overRank);
      if (this.shotsFiredCount % cadence === 0) {
        const blastR = 2.6 + overRank * 0.65;
        fx.spawnBlastRing(primaryImpactX, primaryImpactZ, blastR, 0xff9a3c, 0.36);
        fx.triggerPointLight(primaryImpactX, 1.1, primaryImpactZ, 0xff9a3c, 7.5, 0.08);
        fx.spawnChipBurst(primaryImpactX, 0.85, primaryImpactZ, -primaryHitDirX, -primaryHitDirZ, 12, 0xffbe55, 1.5);
        fx.applyBlastImpulse(primaryImpactX, primaryImpactZ, blastR * 1.15, 5.5);
        const aoeRes = enemies.applyExplosionDamage(
          primaryImpactX,
          primaryImpactZ,
          blastR,
          new Set<number>(),
          spatialHash,
          settings,
          fx,
          false
        );
        totalDealtDamage += aoeRes.dealtDamage;
        if (aoeRes.killCount > 0) {
          totalKills += aoeRes.killCount;
          eliteKills += aoeRes.eliteKillCount;
          recordMarker('kill');
        }
        if (aoeRes.armorBroke) anyArmorBroke = true;
      }
    }

    if (totalDealtDamage > 0) {
      this.recoverContestedHealth(totalDealtDamage);
    }
    if (bestMarker) {
      feedback?.onHitMarker?.(bestMarker);
    }
    if (totalKills > 0) {
      const vampRank = this.getRunPerkRank('vampiric_surge');
      if (vampRank > 0) {
        this.hp = Math.min(this.maxHp, this.hp + totalKills * vampRank * 2);
      }
      this.recordKills(totalKills);
      feedback?.onKill?.(totalKills, eliteKills > 0);
    }
    if (totalKills >= 2 || eliteKills > 0 || anyArmorBroke) {
      feedback?.onHitstop?.(0.032);
    } else if (totalKills >= 1 && this.weapon === 'pistol') {
      feedback?.onHitstop?.(0.018);
    }
  }

  setExecutionPose(phase: 'none' | 'lunge' | 'strike', progress: number): void {
    this.executionPhase = phase;
    this.executionProgress = Math.max(0, Math.min(1, progress));
  }

  syncVisualPose(speed = 0, walkPhaseDelta = 0): void {
    if (walkPhaseDelta !== 0) {
      this.walkPhase += walkPhaseDelta;
    }
    this.applyVisualPose(speed);
  }

  private applyVisualPose(speed: number): void {
    const baseElevation = 0;
    const vaultArc =
      this.vaulting && this.dashTimer > 0
        ? Math.sin((this.dashTimer / this.dashDuration) * Math.PI) * 0.68
        : 0;
    if (this.dashTimer <= 0) this.vaulting = false;
    this.y = baseElevation + vaultArc;
    this.root.position.set(this.x, this.y, this.z);
    this.shadowMesh.position.y = 0.025 - vaultArc;

    const dashFrac = this.dashTimer > 0 ? this.dashTimer / this.dashDuration : 0;
    const effectiveCrouch = Math.max(0, this.crouchAmount - this.peekAmount * 0.55);
    const inExec = this.executionPhase !== 'none';
    const walkAmp =
      speed > 0.15 ? Math.min(1.2, speed / 5.0) * (this.executionPhase === 'strike' ? 0.25 : 1.0) : 0;

    // Articulated Hip -> Knee stride (negative hip X swings forward; positive knee X bends backward)
    const pL = this.walkPhase;
    const fwdL = Math.sin(pL);
    const trailL = Math.max(0, -fwdL);
    const liftL = Math.max(0, Math.cos(pL));
    this.leftHipPivot.rotation.x = -fwdL * 0.56 * walkAmp - effectiveCrouch * 0.58;
    this.leftKneePivot.rotation.x =
      (0.12 + trailL * 0.48 + liftL * 0.62) * walkAmp +
      effectiveCrouch * 1.08 +
      (walkAmp === 0 ? 0.05 : 0);

    const pR = this.walkPhase + Math.PI;
    const fwdR = Math.sin(pR);
    const trailR = Math.max(0, -fwdR);
    const liftR = Math.max(0, Math.cos(pR));
    this.rightHipPivot.rotation.x = -fwdR * 0.56 * walkAmp - effectiveCrouch * 0.58;
    this.rightKneePivot.rotation.x =
      (0.12 + trailR * 0.48 + liftR * 0.62) * walkAmp +
      effectiveCrouch * 1.08 +
      (walkAmp === 0 ? 0.05 : 0);

    const strideBob = Math.abs(Math.sin(this.walkPhase)) * 0.044 * walkAmp * (1 - effectiveCrouch * 0.5);
    const pelvisCounterTwist = Math.sin(this.walkPhase) * 0.09 * walkAmp;

    let execLeanFwd = 0;
    let execTwistY = 0;
    let execDrop = 0;
    if (this.executionPhase === 'lunge') {
      execLeanFwd = 0.34 * this.executionProgress;
      execTwistY = -0.32 * this.executionProgress;
      execDrop = 0.14 * this.executionProgress;
    } else if (this.executionPhase === 'strike') {
      execLeanFwd = 0.44;
      execTwistY = 0.36;
      execDrop = 0.12;
    }

    // Idle breathing when standing still
    const idleFactor = !inExec ? Math.max(0, Math.min(1, 1 - speed / 1.2)) : 0;
    const breath = Math.sin(this.idleBreathPhase) * idleFactor;
    this.lastBreathScale = breath;
    this.chestMesh.scale.set(1 + breath * 0.018, 1 + breath * 0.012, 1 + breath * 0.025);

    // Grounded slight body lean during Dash + sharp torso impact flinch
    const relDashAngle = wrapAngle(Math.atan2(this.dashDirX, this.dashDirZ) - this.torsoYaw);
    const dashLeanFwd = dashFrac > 0 ? Math.cos(relDashAngle) * 0.28 * dashFrac : 0;
    const dashLeanSide = dashFrac > 0 ? -Math.sin(relDashAngle) * 0.24 * dashFrac : 0;

    const hitFrac = this.hitFlinchTimer > 0 ? this.hitFlinchTimer / 0.22 : 0;
    const hitEase = hitFrac * hitFrac;
    const relHitAngle =
      hitFrac > 0 ? wrapAngle(Math.atan2(this.hitFlinchX, this.hitFlinchZ) - this.torsoYaw) : 0;
    const hitLeanFwd = hitEase > 0 ? Math.cos(relHitAngle) * 0.36 * hitEase : 0;
    const hitLeanSide = hitEase > 0 ? -Math.sin(relHitAngle) * 0.34 * hitEase : 0;

    const bodyKick = this.recoilBodyKick;
    const recoilBraceDip = Math.max(0, bodyKick) * (this.weapon === 'rifle' ? 0.018 : 0.032);
    const recoilTorsoTwist = -bodyKick * (this.weapon === 'rifle' ? 0.13 : 0.19);
    const recoilTorsoLeanBack = -bodyKick * (this.weapon === 'rifle' ? 0.055 : 0.095);
    const recoilShoulderRoll = bodyKick * (this.weapon === 'rifle' ? 0.04 : 0.065);

    // Legs & pelvis stay firmly planted while upper body absorbs recoil
    this.pelvisGroup.position.y =
      0.74 + strideBob - effectiveCrouch * 0.26 - dashFrac * 0.07 - hitEase * 0.05 - execDrop;
    this.pelvisGroup.rotation.y = this.legYaw + pelvisCounterTwist;

    const moveFwd = inExec ? 0 : this.moveLeanFwd;
    const moveSide = inExec ? 0 : this.moveLeanSide;

    this.torsoGroup.position.y =
      0.78 +
      strideBob +
      breath * 0.012 -
      effectiveCrouch * 0.28 -
      dashFrac * 0.08 -
      hitEase * 0.05 -
      execDrop -
      recoilBraceDip;
    this.torsoGroup.rotation.y = this.torsoYaw + recoilTorsoTwist + execTwistY;
    this.torsoGroup.rotation.x =
      effectiveCrouch * 0.24 +
      this.reloadLower * 0.14 +
      moveFwd +
      dashLeanFwd +
      hitLeanFwd +
      execLeanFwd +
      recoilTorsoLeanBack;
    this.torsoGroup.rotation.z = moveSide + dashLeanSide + hitLeanSide + recoilShoulderRoll;

    // Keep head & gaze locked onto target while torso braces & absorbs heavy recoil
    this.headGroup.rotation.y = -recoilTorsoTwist * 0.85 - execTwistY * 0.45;
    this.headGroup.rotation.x = -moveFwd * 0.35 - execLeanFwd * 0.3 - recoilTorsoLeanBack * 0.65;

    this.updateWeaponArmAndFlash();
  }

  getBarrelPointAtDistance(dist: number, maxRange = 35): { x: number; y: number; z: number } {
    const spec = WEAPON_SPECS[this.weapon];
    const effectiveCrouch = Math.max(0, this.crouchAmount - this.peekAmount * 0.55);
    const d = Math.max(1.8, Math.min(maxRange, dist));
    return {
      x: this.x + Math.sin(this.torsoYaw) * d,
      y: spec.muzzleHeight - effectiveCrouch * 0.32,
      z: this.z + Math.cos(this.torsoYaw) * d
    };
  }

  dispose(): void {
    for (const t of this.flashTextures) t.dispose();
    this.packTexture.dispose();
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    for (const g of this.glbGeos) g.dispose();
    for (const m of this.glbMats) m.dispose();
  }
}
