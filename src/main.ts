import * as THREE from 'three';
import { EnemyManager, EnemyUnit } from './enemies';
import { FxPoolManager } from './particles';
import { PlayerController, RunPerkDef } from './player';
import { DEFAULT_VISUAL_OVERRIDES, PixelRenderer, VisualOverrides } from './renderer';
import { SettingsUI } from './settingsUI';
import {
  ATMOSPHERE_LABELS,
  BossKind,
  clearPlayerSave,
  CombatFeedback,
  countEchoStackTotal,
  createScarFromEcho,
  DEFAULT_SCAR_CONFIG,
  DEFAULT_SETTINGS,
  EnemyArchetype,
  EnemyCanopyTarget,
  EnemySpawn,
  GameSettings,
  getLiveEchoById,
  HitMarkerKind,
  HubCalloutView,
  HubInteractAnchor,
  loadPlayerSave,
  loadSavedDefaults,
  LocationId,
  MAX_WEAPON_SCARS,
  rollWeightedEcho,
  savePlayerSave,
  ScarTuningConfig,
  SUBAREA_NAMES,
  WEAPON_ECHO_POOL,
  WeaponEchoDef,
  WeaponId
} from './types';
import { buildWorldScene, BuiltWorld, CarUpdateCallbacks } from './worldBuilder';
import { generateTownHallHub, generateWorld, INDEX_TO_SUBAREA } from './worldGen';
import { launchEngineStudio } from './studio';

if (new URLSearchParams(window.location.search).get('studio') === '1') {
  launchEngineStudio();
} else {

type GameState = 'MAIN_MENU' | 'PLAYING' | 'PAUSED' | 'CHECKPOINT' | 'GAME_OVER' | 'VICTORY';

const gameRootEl = document.getElementById('game-root')!;
const diagDot = document.getElementById('diag-webgl-dot')!;
const diagWebglText = document.getElementById('diag-webgl-text')!;
const diagFpsEl = document.getElementById('diag-fps')!;
const diagCountsEl = document.getElementById('diag-counts')!;
const diagErrorEl = document.getElementById('diag-error')!;

const subareaLabelEl = document.getElementById('subarea-label')!;
const waveLabelEl = document.getElementById('wave-label')!;
const streakBadgeEl = document.getElementById('streak-badge')!;
const wavePips = Array.from(document.querySelectorAll<HTMLElement>('#wave-pips .wave-pip'));
const bossHudEl = document.getElementById('boss-hud')!;
const bossNameEl = document.getElementById('boss-name')!;
const bossSubtitleEl = document.getElementById('boss-subtitle')!;
const bossStateBadgeEl = document.getElementById('boss-state-badge')!;
const bossSingleBarEl = document.getElementById('boss-single-bar')!;
const bossHpFillEl = document.getElementById('boss-hp-fill')!;
const bossTick1El = document.getElementById('boss-tick-1')!;
const bossTick2El = document.getElementById('boss-tick-2')!;
const bossTwinsBarsEl = document.getElementById('boss-twins-bars')!;
const bossTwinHeavyLabelEl = document.getElementById('boss-twin-heavy-label')!;
const bossTwinGrenLabelEl = document.getElementById('boss-twin-gren-label')!;
const bossTwinHeavyFillEl = document.getElementById('boss-twin-heavy-fill')!;
const bossTwinGrenFillEl = document.getElementById('boss-twin-gren-fill')!;
const waveBannerEl = document.getElementById('wave-banner')!;
const echoToastEl = document.getElementById('echo-toast')!;
const enemyRemainingEl = document.getElementById('enemy-remaining')!;
const hudHintsEl = document.getElementById('hud-hints')!;
const coverBadgeEl = document.getElementById('cover-badge')!;
const momentumBadgeEl = document.getElementById('momentum-badge')!;
const weaponNameEl = document.getElementById('weapon-name')!;
const ammoCurrentEl = document.getElementById('ammo-current')!;
const ammoMaxEl = document.getElementById('ammo-max')!;
const reloadTrackEl = document.getElementById('reload-bar-track')!;
const reloadFillEl = document.getElementById('reload-bar-fill')!;
const heatRowEl = document.getElementById('heat-row')!;
const heatStatusEl = document.getElementById('heat-status')!;
const heatBarFillEl = document.getElementById('heat-bar-fill')!;
const dashBarFillEl = document.getElementById('dash-bar-fill')!;
const dashStatusEl = document.getElementById('dash-status')!;
const cryoPips = Array.from(document.querySelectorAll<HTMLElement>('.cryo-pip'));
const suppressionFillEl = document.getElementById('suppression-bar-fill')!;
const suppressionStatusEl = document.getElementById('suppression-status')!;
const hpValueEl = document.getElementById('hp-value')!;
const hpBarFillEl = document.getElementById('hp-bar-fill')!;
const hpContestedFillEl = document.getElementById('hp-contested-fill')!;
const damageVignetteEl = document.getElementById('damage-vignette')!;
const calloutLayerEl = document.getElementById('callout-layer')!;
const finisherPromptEl = document.getElementById('finisher-prompt')!;
const hubPromptEl = document.getElementById('hub-prompt')!;
const cratePromptEl = document.getElementById('crate-prompt')!;
const mainMenuOverlayEl = document.getElementById('main-menu-overlay')!;
const btnPlayGameEl = document.getElementById('btn-play-game')!;
const checkpointOverlayEl = document.getElementById('checkpoint-overlay')!;
const checkpointTitleEl = document.getElementById('checkpoint-title')!;
const checkpointSubtitleEl = document.getElementById('checkpoint-subtitle')!;
const cpStatWavesEl = document.getElementById('cp-stat-waves')!;
const cpStatKillsEl = document.getElementById('cp-stat-kills')!;
const cpStatEchoesEl = document.getElementById('cp-stat-echoes')!;
const cpStatTimeEl = document.getElementById('cp-stat-time')!;
const cpEchoListEl = document.getElementById('cp-echo-list')!;
const btnCheckpointExtractEl = document.getElementById('btn-checkpoint-extract') as HTMLButtonElement;
const btnCheckpointContinueEl = document.getElementById('btn-checkpoint-continue') as HTMLButtonElement;
const endScreenOverlayEl = document.getElementById('end-screen-overlay')!;
const endScreenTitleEl = document.getElementById('end-screen-title')!;
const endScreenSubtitleEl = document.getElementById('end-screen-subtitle')!;
const statTimeEl = document.getElementById('stat-time')!;
const statKillsEl = document.getElementById('stat-kills')!;
const statExecutionsEl = document.getElementById('stat-executions')!;
const statWavesEl = document.getElementById('stat-waves')!;
const btnRetryGameEl = document.getElementById('btn-retry-game')!;
const btnMainMenuEl = document.getElementById('btn-main-menu')!;
const inventoryOverlayEl = document.getElementById('inventory-overlay')!;
const btnCloseInventoryEl = document.getElementById('btn-close-inventory')!;
const invTabPistolEl = document.getElementById('inv-tab-pistol') as HTMLButtonElement;
const invTabRifleEl = document.getElementById('inv-tab-rifle') as HTMLButtonElement;
const invTabPistolBadgeEl = document.getElementById('inv-tab-pistol-badge')!;
const invTabRifleBadgeEl = document.getElementById('inv-tab-rifle-badge')!;
const invEvolutionsValEl = document.getElementById('inv-evolutions-val')!;
const invResonanceValEl = document.getElementById('inv-resonance-val')!;
const invResonanceBonusEl = document.getElementById('inv-resonance-bonus')!;
const invSlot0El = document.getElementById('inv-slot-0') as HTMLButtonElement;
const invSlot1El = document.getElementById('inv-slot-1') as HTMLButtonElement;
const invSynergyBoxEl = document.getElementById('inv-synergy-box')!;
const btnEvolveWeaponEl = document.getElementById('btn-evolve-weapon') as HTMLButtonElement;
const invZoneFeedbackEl = document.getElementById('inv-zone-feedback')!;
const invScarsCountEl = document.getElementById('inv-scars-count')!;
const invScarsListEl = document.getElementById('inv-scars-list')!;
const invStashTitleEl = document.getElementById('inv-stash-title')!;
const invStashCountEl = document.getElementById('inv-stash-count')!;
const invStashTargetEl = document.getElementById('inv-stash-target')!;
const invStashGridEl = document.getElementById('inv-stash-grid')!;

let finisherPromptVisible = false;
let finisherPromptInRange = false;
let finisherPromptLastText = '[E]';
let hubPromptVisible = false;
let hubPromptLastText = '';
let hubPromptLastLocked = false;
let cratePromptVisible = false;
let cratePromptLastText = '';
let cratePromptLastUrgent = false;
let latestHubCallouts: readonly HubCalloutView[] = [];

const CALLOUT_POOL_SIZE = 4;
const calloutEls: HTMLDivElement[] = [];
const calloutLastText: string[] = [];
const calloutVisible: boolean[] = [];
const calloutScreen = { x: 0, y: 0 };

for (let i = 0; i < CALLOUT_POOL_SIZE; i++) {
  const el = document.createElement('div');
  el.className = 'enemy-callout';
  calloutLayerEl.appendChild(el);
  calloutEls.push(el);
  calloutLastText.push('');
  calloutVisible.push(false);
}

function hideHubPrompt(): void {
  if (hubPromptVisible) {
    hubPromptEl.classList.add('hidden');
    hubPromptEl.classList.remove('interactable', 'locked');
    hubPromptVisible = false;
    hubPromptLastText = '';
    hubPromptLastLocked = false;
  }
}

function hideCratePrompt(): void {
  if (cratePromptVisible) {
    cratePromptEl.classList.add('hidden');
    cratePromptEl.classList.remove('urgent');
    cratePromptVisible = false;
    cratePromptLastText = '';
    cratePromptLastUrgent = false;
  }
}

function hideAllCallouts(): void {
  for (let i = 0; i < CALLOUT_POOL_SIZE; i++) {
    if (calloutVisible[i]) {
      calloutEls[i].style.display = 'none';
      calloutVisible[i] = false;
    }
  }
  if (finisherPromptVisible) {
    finisherPromptEl.classList.add('hidden');
    finisherPromptEl.classList.remove('in-range');
    finisherPromptVisible = false;
    finisherPromptInRange = false;
  }
  hideHubPrompt();
  hideCratePrompt();
}

const reticleSvg = document.getElementById('reticle-svg') as unknown as SVGSVGElement;
const retTop = document.getElementById('ret-top')!;
const retBottom = document.getElementById('ret-bottom')!;
const retLeft = document.getElementById('ret-left')!;
const retRight = document.getElementById('ret-right')!;
const retHitMarkerEl = document.getElementById('reticle-hitmarker')!;
const retReloadRing = document.getElementById('reticle-reload-ring')!;
const barrelMarkerEl = document.getElementById('barrel-marker')!;

function reportDiagnosticError(msg: string): void {
  diagDot.classList.remove('ok');
  diagDot.classList.add('err');
  diagErrorEl.textContent = msg;
  diagErrorEl.classList.remove('hidden');
}

window.addEventListener('error', (ev) => {
  reportDiagnosticError(`JS Error: ${ev.message}`);
});
window.addEventListener('unhandledrejection', (ev) => {
  reportDiagnosticError(`Unhandled Promise: ${String(ev.reason)}`);
});

const settings: GameSettings = { ...DEFAULT_SETTINGS };
const scarConfig: ScarTuningConfig = { ...DEFAULT_SCAR_CONFIG };
loadSavedDefaults(settings, scarConfig);
const mount = document.getElementById('canvas-mount')!;
const blastRadialOverlayEl = document.createElement('div');
blastRadialOverlayEl.id = 'blast-radial-overlay';
blastRadialOverlayEl.style.cssText =
  'position:fixed;inset:0;pointer-events:none;z-index:12;opacity:0;' +
  'background:radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 44%, rgba(255,196,122,0.14) 76%, rgba(16,14,12,0.34) 100%);' +
  'backdrop-filter:blur(3.5px);-webkit-backdrop-filter:blur(3.5px);' +
  'mask-image:radial-gradient(circle at 50% 50%, transparent 46%, black 88%);' +
  '-webkit-mask-image:radial-gradient(circle at 50% 50%, transparent 46%, black 88%);';
document.body.appendChild(blastRadialOverlayEl);

let pixelRenderer: PixelRenderer;
try {
  pixelRenderer = new PixelRenderer(mount, settings.renderHeight, {
    onStatusChange: (ok, msg) => {
      diagWebglText.textContent = msg;
      diagDot.classList.toggle('ok', ok);
      diagDot.classList.toggle('err', !ok);
    }
  });
} catch (err) {
  diagWebglText.textContent = 'WebGL Error';
  reportDiagnosticError(err instanceof Error ? err.message : String(err));
  throw err;
}

const fx = new FxPoolManager();
pixelRenderer.scene.add(fx.group);

const initialSave = loadPlayerSave();
let currentSeed = initialSave?.currentSeed ?? 20261211;
function advanceWorldSeed(): number {
  currentSeed = ((currentSeed * 1664525 + 1013904223) >>> 0) || 1337;
  return currentSeed;
}
let currentLocation: LocationId = 'HUB';
let loadedInitialSave = false;
let builtWorld!: BuiltWorld;
let enemyMgr!: EnemyManager;
let player!: PlayerController;
let gameState: GameState = 'MAIN_MENU';
let playerMaxHp = 100;
let damageVignetteOpacity = 0;
let lastVignetteOpacity = -1;
let lastVignetteHpKey = -1;
let hitMarkerTimer = 0;
let hitMarkerKind: HitMarkerKind = 'normal';
let reticleGoldFlashTimer = 0;
let hitstopTimer = 0;
let flowFieldAccum = 0;
let shockwaveTimer = 0;
let shockwaveMax = 0.34;
let shockwaveStrength = 0;
let shockwaveActiveStyle = false;

const EXECUTION_LUNGE_DURATION = 0.18;
const EXECUTION_SLOWMO_SCALE = 0.3;
const EXECUTION_HITSTOP_DURATION = 0.08;
const EXECUTION_RECOVER_DURATION = 0.08;

let timeScale = 1.0;
const executionState = {
  active: false,
  targetId: -1,
  elapsedReal: 0,
  durationReal: EXECUTION_LUNGE_DURATION,
  startX: 0,
  startZ: 0,
  endX: 0,
  endZ: 0,
  dirX: 0,
  dirZ: 1,
  impactDone: false,
  recovering: false,
  recoverElapsed: 0,
  recoverDuration: EXECUTION_RECOVER_DURATION
};

function cancelExecutionSequence(): void {
  if (executionState.targetId >= 0 && enemyMgr) {
    enemyMgr.setExecutionLock(executionState.targetId, false);
  }
  executionState.active = false;
  executionState.targetId = -1;
  executionState.elapsedReal = 0;
  executionState.impactDone = false;
  executionState.recovering = false;
  executionState.recoverElapsed = 0;
  timeScale = 1.0;
  if (player) {
    player.setExecutionPose('none', 0);
  }
}

function syncVignetteTheme(hpFrac: number): void {
  const key = Math.max(0, Math.min(100, Math.round(hpFrac * 100)));
  if (key === lastVignetteHpKey) return;
  lastVignetteHpKey = key;

  const t = Math.max(0, Math.min(1, (0.65 - hpFrac) / 0.65));
  let r: number;
  let g: number;
  let b: number;
  let rimR: number;
  let rimG: number;
  let rimB: number;
  let edgeA: number;
  let midA: number;
  let rimA: number;

  if (t < 0.5) {
    const u = t * 2;
    r = Math.round(162 + (150 - 162) * u);
    g = Math.round(184 + (74 - 184) * u);
    b = Math.round(202 + (58 - 202) * u);
    rimR = Math.round(212 + (166 - 212) * u);
    rimG = Math.round(224 + (86 - 224) * u);
    rimB = Math.round(234 + (68 - 234) * u);
    edgeA = 0.55 + 0.17 * u;
    midA = 0.24 + 0.1 * u;
    rimA = 0.42 - 0.06 * u;
  } else {
    const u = (t - 0.5) * 2;
    r = Math.round(150 + (175 - 150) * u);
    g = Math.round(74 + (18 - 74) * u);
    b = Math.round(58 + (22 - 58) * u);
    rimR = Math.round(166 + (185 - 166) * u);
    rimG = Math.round(86 + (22 - 86) * u);
    rimB = Math.round(68 + (26 - 68) * u);
    edgeA = 0.72 + 0.16 * u;
    midA = 0.34 + 0.1 * u;
    rimA = 0.36 + 0.12 * u;
  }

  const st = damageVignetteEl.style;
  st.setProperty('--vig-r', String(r));
  st.setProperty('--vig-g', String(g));
  st.setProperty('--vig-b', String(b));
  st.setProperty('--vig-mid-a', midA.toFixed(3));
  st.setProperty('--vig-edge-a', edgeA.toFixed(3));
  st.setProperty('--vig-rim-r', String(rimR));
  st.setProperty('--vig-rim-g', String(rimG));
  st.setProperty('--vig-rim-b', String(rimB));
  st.setProperty('--vig-rim-a', rimA.toFixed(3));
}

function triggerHitMarker(kind: HitMarkerKind): void {
  if (
    hitMarkerTimer > 0.045 &&
    (hitMarkerKind === 'kill' || (hitMarkerKind === 'normal' && kind === 'shield'))
  ) {
    return;
  }
  hitMarkerKind = kind;
  hitMarkerTimer = 0.065;
}

function triggerHitstop(duration = 0.03): void {
  hitstopTimer = Math.max(hitstopTimer, duration);
}

function triggerShockwave(cx: number, cz: number, intensity = 1.0): void {
  const dist = Math.hypot(player.x - cx, player.z - cz);
  const proximity = Math.max(0.28, 1 - dist / 24);
  const power = Math.min(1.35, intensity * proximity);
  if (power >= shockwaveStrength * (shockwaveTimer / Math.max(0.01, shockwaveMax))) {
    shockwaveStrength = power;
    shockwaveMax = 0.34;
    shockwaveTimer = shockwaveMax;
  }
}

const combatFeedback: CombatFeedback = {
  onHitMarker: (kind) => triggerHitMarker(kind),
  onHitstop: (duration) => triggerHitstop(duration),
  onKill: (count) => {
    if (gameState === 'PLAYING' && count > 0) {
      runKills += count;
    }
  }
};

// 20-wave 5-act timed spawn architecture, events & run statistics
const TOTAL_WAVES = 20;
type WaveUnitSpec = {
  archetype: EnemyArchetype;
  street: 0 | 1 | 2;
  bossKind?: BossKind;
  isSquadLeader?: boolean;
};
type TimedSpawnEntry = { delay: number; units: WaveUnitSpec[] };
let currentWave = 1;
let betweenWaveTimer = 0;
let lastIntermissionSec = -1;
let waveBannerTimer = 0;
let waveQueue: TimedSpawnEntry[] = [];
let waveSpawnTimer = 0;
let wavePendingSpawns = 0;
let relentlessSubWaves: TimedSpawnEntry[][] = [];
let relentlessStage = 0;
let continueStreak = 0;
let sandboxWaveHold = false;
let sandboxStreetCursor = 0;
let runTimeSeconds = 0;
let runKills = 0;
let runExecutions = 0;
let wavesCleared = 0;

function showWaveBanner(text: string, duration = 3.2): void {
  waveBannerEl.textContent = text;
  waveBannerEl.classList.remove('hidden');
  waveBannerTimer = duration;
}

interface GroundEchoPickup {
  x: number;
  z: number;
  echo: WeaponEchoDef;
  mesh: THREE.Mesh;
  phase: number;
}

const echoPickupGeo = new THREE.OctahedronGeometry(0.32, 0);
const echoLongMat = new THREE.MeshLambertMaterial({
  color: 0x7be0e8,
  emissive: 0x326570,
  emissiveIntensity: 0.85
});
const echoShortMat = new THREE.MeshLambertMaterial({
  color: 0xf4ae52,
  emissive: 0x7a4710,
  emissiveIntensity: 0.85
});
const groundEchoes: GroundEchoPickup[] = [];
const echoSpawnOut = { x: 0, z: 0 };
let echoToastTimer = 0;

const SUPPLY_CRATE_DURATION = 15.0;
const crateBodyGeo = new THREE.BoxGeometry(0.95, 0.72, 0.95);
const crateLidGeo = new THREE.BoxGeometry(0.62, 0.14, 0.62);
const crateRingGeo = new THREE.RingGeometry(1.42, 1.66, 28);
crateRingGeo.rotateX(-Math.PI / 2);

const crateBodyMat = new THREE.MeshLambertMaterial({
  color: 0x1e2c33,
  emissive: 0x164a54,
  emissiveIntensity: 0.78
});
const crateLidMat = new THREE.MeshBasicMaterial({ color: 0x7be0e8 });
const crateRingMat = new THREE.MeshBasicMaterial({
  color: 0x7be0e8,
  transparent: true,
  opacity: 0.84,
  side: THREE.DoubleSide,
  depthWrite: false
});

const supplyCrateGroup = new THREE.Group();
const supplyCrateBodyMesh = new THREE.Mesh(crateBodyGeo, crateBodyMat);
supplyCrateBodyMesh.position.y = 0.36;
const supplyCrateLidMesh = new THREE.Mesh(crateLidGeo, crateLidMat);
supplyCrateLidMesh.position.y = 0.76;
const supplyCrateEchoMesh = new THREE.Mesh(echoPickupGeo, echoLongMat);
supplyCrateEchoMesh.position.y = 1.28;
const supplyCrateRingMesh = new THREE.Mesh(crateRingGeo, crateRingMat);
supplyCrateRingMesh.position.y = 0.05;
supplyCrateGroup.add(
  supplyCrateBodyMesh,
  supplyCrateLidMesh,
  supplyCrateEchoMesh,
  supplyCrateRingMesh
);
supplyCrateGroup.visible = false;

const supplyCrate = {
  active: false,
  x: 0,
  z: 0,
  timer: 0,
  maxTimer: SUPPLY_CRATE_DURATION,
  phase: 0
};
let supplyCrateDelay = -1;


// ============================================================================
// CONTINUOUS RUN DIRECTOR, XP SHARDS (1 DRAW CALL) & 1-OF-3 LEVEL-UP SYSTEM
// ============================================================================
const MAX_XP_SHARDS = 120;
interface XpShardItem {
  active: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  xp: number;
  magnetized: boolean;
  phase: number;
  scale: number;
  colorHex: number;
}

const xpShardGeo = new THREE.OctahedronGeometry(0.18, 0);
const xpShardMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
const xpShardMesh = new THREE.InstancedMesh(xpShardGeo, xpShardMat, MAX_XP_SHARDS);
xpShardMesh.frustumCulled = false;
xpShardMesh.count = 0;
xpShardMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
pixelRenderer.scene.add(xpShardMesh);

const xpShards: XpShardItem[] = [];
for (let i = 0; i < MAX_XP_SHARDS; i++) {
  xpShards.push({
    active: false,
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    xp: 12,
    magnetized: false,
    phase: 0,
    scale: 1,
    colorHex: 0xf4b942
  });
}
const xpTmpMatrix = new THREE.Matrix4();
const xpTmpPos = new THREE.Vector3();
const xpTmpQuat = new THREE.Quaternion();
const xpTmpEuler = new THREE.Euler();
const xpTmpScale = new THREE.Vector3();
const xpTmpColor = new THREE.Color();
let prevActiveXpShards = 0;

let runLevel = 1;
let runXp = 0;
let runXpToNext = 90;
let threatLevel = 1.0;
let directorSpawnTimer = 0.6;
let directorBossIndex = 0;
let directorNextBossTime = 105;
let directorBossActive = false;
let levelUpOpen = false;
let levelUpChoices: RunPerkDef[] = [];

// Slim XP / Level / Threat / Run Timer HUD bar
const xpHudWrap = document.createElement('div');
xpHudWrap.id = 'run-xp-hud';
xpHudWrap.style.cssText =
  'position:fixed;bottom:34px;left:50%;transform:translateX(-50%);width:min(460px,74vw);' +
  'z-index:16;pointer-events:none;display:none;font-family:monospace;';
const xpHudTop = document.createElement('div');
xpHudTop.style.cssText =
  'display:flex;justify-content:space-between;align-items:center;font-size:11px;' +
  'letter-spacing:0.08em;color:#d6e0ea;margin-bottom:4px;text-shadow:0 1px 3px rgba(0,0,0,0.85);';
const xpHudLeft = document.createElement('span');
xpHudLeft.textContent = 'LVL 1';
const xpHudCenter = document.createElement('span');
xpHudCenter.style.color = '#f4b942';
xpHudCenter.textContent = 'THREAT 1.0x';
const xpHudRight = document.createElement('span');
xpHudRight.textContent = '00:00';
xpHudTop.append(xpHudLeft, xpHudCenter, xpHudRight);

const xpTrack = document.createElement('div');
xpTrack.style.cssText =
  'height:6px;width:100%;background:rgba(10,14,20,0.78);border:1px solid rgba(255,255,255,0.16);' +
  'border-radius:3px;overflow:hidden;';
const xpFill = document.createElement('div');
xpFill.style.cssText =
  'height:100%;width:0%;background:linear-gradient(90deg,#d98a2b,#ffe07d);' +
  'transition:width 0.14s ease-out;';
xpTrack.appendChild(xpFill);
xpHudWrap.append(xpHudTop, xpTrack);
gameRootEl.appendChild(xpHudWrap);

// 1-of-3 Level-Up Card Overlay
const levelUpOverlayEl = document.createElement('div');
levelUpOverlayEl.id = 'levelup-overlay';
levelUpOverlayEl.style.cssText =
  'position:fixed;inset:0;z-index:48;display:none;align-items:center;justify-content:center;' +
  'background:rgba(6,10,16,0.72);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);' +
  'font-family:monospace;';
const levelUpBox = document.createElement('div');
levelUpBox.style.cssText =
  'width:min(760px,92vw);padding:22px 24px;border-radius:8px;' +
  'background:rgba(13,19,28,0.96);border:1px solid rgba(244,185,66,0.45);' +
  'box-shadow:0 18px 48px rgba(0,0,0,0.65);text-align:center;';
const levelUpTitle = document.createElement('div');
levelUpTitle.style.cssText =
  'font-size:18px;font-weight:700;letter-spacing:0.14em;color:#ffd978;margin-bottom:4px;';
const levelUpSub = document.createElement('div');
levelUpSub.style.cssText =
  'font-size:11px;letter-spacing:0.08em;color:#9eb3c8;margin-bottom:18px;';
const levelUpGrid = document.createElement('div');
levelUpGrid.style.cssText =
  'display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;';
levelUpBox.append(levelUpTitle, levelUpSub, levelUpGrid);
levelUpOverlayEl.appendChild(levelUpBox);
gameRootEl.appendChild(levelUpOverlayEl);

for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'wheel']) {
  levelUpOverlayEl.addEventListener(ev, (e) => e.stopPropagation());
}

function clearXpShards(): void {
  for (let i = 0; i < xpShards.length; i++) {
    xpShards[i].active = false;
  }
  xpShardMesh.count = 0;
  prevActiveXpShards = 0;
  xpShardMesh.instanceMatrix.needsUpdate = true;
}

function spawnXpShard(x: number, z: number, xp: number, isElite: boolean, autoMagnet = false): void {
  let slot: XpShardItem | null = null;
  for (let i = 0; i < xpShards.length; i++) {
    if (!xpShards[i].active) {
      slot = xpShards[i];
      break;
    }
  }
  if (!slot) slot = xpShards[Math.floor(Math.random() * xpShards.length)];

  const ang = Math.random() * Math.PI * 2;
  const spd = 1.4 + Math.random() * 1.8;
  slot.active = true;
  slot.x = x;
  slot.z = z;
  slot.vx = Math.cos(ang) * spd;
  slot.vz = Math.sin(ang) * spd;
  slot.xp = xp;
  slot.magnetized = autoMagnet;
  slot.phase = Math.random() * Math.PI * 2;
  slot.scale = isElite ? 1.42 : 1.0;
  slot.colorHex = isElite ? 0x6be8f5 : 0xf4b942;
}

function recomputeThreatLevel(): void {
  threatLevel = 1.0 + (runLevel - 1) * 0.10 + runTimeSeconds / 150.0;
  if (enemyMgr) {
    enemyMgr.setThreatLevel(threatLevel);
  }
}

function selectLevelUpChoice(index: number): void {
  if (!levelUpOpen) return;
  const perk = levelUpChoices[index];
  if (!perk) return;
  const newRank = player.applyRunPerk(perk.id, settings);
  playerMaxHp = player.maxHp;
  levelUpOpen = false;
  levelUpChoices = [];
  levelUpOverlayEl.style.display = 'none';
  recomputeThreatLevel();
  showEchoToast(`${perk.name} [RANK ${newRank}/${perk.maxRank}] · THREAT ${threatLevel.toFixed(1)}x`, 2.6);
  fx.spawnBlastRing(player.x, player.z, 3.2, 0xf4b942, 0.42);
  fx.triggerPointLight(player.x, 1.3, player.z, 0xffd978, 5.5, 0.14);
  leftMouseDown = false;
  keys.clear();
  syncGameState();
  updateHudAndReticle();
  exposeDebugState();
}

function openLevelUpModal(): void {
  const choices = player.rollRunPerkChoices(3);
  if (choices.length === 0) {
    // Fallback if all perks maxed: heal + threat boost
    player.hp = Math.min(player.maxHp, player.hp + 35);
    recomputeThreatLevel();
    showEchoToast(`MAX POWER · +35 HP · THREAT ${threatLevel.toFixed(1)}x`, 2.4);
    return;
  }
  levelUpChoices = choices;
  levelUpOpen = true;
  leftMouseDown = false;
  keys.clear();
  if (settingsUI.isOpen) settingsUI.setOpen(false);
  if (inventoryOpen) inventoryOpen = false;

  levelUpTitle.textContent = `LEVEL ${runLevel} · PASIRINK PATOBULINIMĄ`;
  levelUpSub.textContent = `PASPAUSK KORTELĘ ARBA [1] [2] [3] · GRĖSMĖ KILSTELĖS IKI ${(1.0 + (runLevel - 1) * 0.10 + runTimeSeconds / 150.0).toFixed(1)}x`;
  levelUpGrid.replaceChildren();

  for (let i = 0; i < choices.length; i++) {
    const perk = choices[i];
    const curRank = player.getRunPerkRank(perk.id);
    const nextRank = curRank + 1;
    const tagColor =
      perk.tag === 'SHOTGUN'
        ? '#f4a24c'
        : perk.tag === 'RIFLE'
          ? '#6cc8ff'
          : perk.tag === 'MOBILITY'
            ? '#7ce098'
            : '#ffd978';

    const card = document.createElement('button');
    card.type = 'button';
    card.style.cssText =
      'text-align:left;padding:14px 14px 16px;border-radius:6px;cursor:pointer;' +
      'background:rgba(22,31,45,0.92);border:1px solid rgba(160,190,225,0.28);' +
      'color:#e6eef7;transition:transform 0.12s,border-color 0.12s,background 0.12s;font-family:inherit;';
    card.addEventListener('mouseenter', () => {
      card.style.borderColor = tagColor;
      card.style.background = 'rgba(30,44,64,0.96)';
      card.style.transform = 'translateY(-2px)';
    });
    card.addEventListener('mouseleave', () => {
      card.style.borderColor = 'rgba(160,190,225,0.28)';
      card.style.background = 'rgba(22,31,45,0.92)';
      card.style.transform = 'translateY(0)';
    });

    const top = document.createElement('div');
    top.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:10px;letter-spacing:0.08em;';
    const tagEl = document.createElement('span');
    tagEl.textContent = `[${i + 1}] ${perk.tag}`;
    tagEl.style.color = tagColor;
    tagEl.style.fontWeight = '700';
    const rankEl = document.createElement('span');
    rankEl.textContent = `RANK ${nextRank}/${perk.maxRank}`;
    rankEl.style.color = '#9eb3c8';
    top.append(tagEl, rankEl);

    const nameEl = document.createElement('div');
    nameEl.textContent = perk.name;
    nameEl.style.cssText = 'font-size:13px;font-weight:700;color:#ffffff;margin-bottom:8px;letter-spacing:0.04em;';

    const descEl = document.createElement('div');
    descEl.textContent = perk.summary(nextRank);
    descEl.style.cssText = 'font-size:11px;line-height:1.45;color:#c2d2e2;';

    card.append(top, nameEl, descEl);
    card.addEventListener('click', () => selectLevelUpChoice(i));
    levelUpGrid.appendChild(card);
  }

  levelUpOverlayEl.style.display = 'flex';
  syncGameState();
}

function grantRunXp(amount: number): void {
  if (amount <= 0 || currentLocation !== 'SQUARE') return;
  runXp += amount;
  if (runXp >= runXpToNext) {
    runXp -= runXpToNext;
    runLevel++;
    // Soft Halls-of-Torment cadence: steady ~25-40s between level-ups, never 7 levels in 90s
    runXpToNext = Math.round(90 + (runLevel - 1) * 75 + (runLevel - 1) * (runLevel - 1) * 20);
    openLevelUpModal();
  }
}

function updateXpShards(dt: number): void {
  let activeCount = 0;
  const magnetR = 4.8 + player.getRunPerkRank('vampiric_surge') * 0.9;
  const magnetRSq = magnetR * magnetR;
  const pickupRSq = 0.85 * 0.85;

  for (let i = 0; i < xpShards.length; i++) {
    const s = xpShards[i];
    if (!s.active) continue;

    s.phase += dt * 4.2;
    const dx = player.x - s.x;
    const dz = player.z - s.z;
    const dSq = dx * dx + dz * dz;

    if (dSq <= magnetRSq) {
      s.magnetized = true;
    }

    if (s.magnetized) {
      const dist = Math.sqrt(dSq) || 0.001;
      const pullSpd = 12.5 + Math.min(10, (magnetR - Math.min(magnetR, dist)) * 1.8);
      s.x += (dx / dist) * pullSpd * dt;
      s.z += (dz / dist) * pullSpd * dt;
      if (dSq <= pickupRSq) {
        s.active = false;
        fx.spawnChipBurst(player.x, 0.6, player.z, 0, 1, 2, s.colorHex, 0.55);
        grantRunXp(s.xp);
        continue;
      }
    } else {
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      const drag = Math.max(0, 1 - dt * 5.8);
      s.vx *= drag;
      s.vz *= drag;
    }

    xpTmpPos.set(s.x, 0.24 + Math.sin(s.phase) * 0.07, s.z);
    xpTmpEuler.set(0.35, s.phase * 0.9, 0.2);
    xpTmpQuat.setFromEuler(xpTmpEuler);
    xpTmpScale.setScalar(s.scale);
    xpTmpMatrix.compose(xpTmpPos, xpTmpQuat, xpTmpScale);
    xpShardMesh.setMatrixAt(activeCount, xpTmpMatrix);
    xpShardMesh.setColorAt(activeCount, xpTmpColor.setHex(s.colorHex));
    activeCount++;
  }

  xpShardMesh.count = activeCount;
  if (activeCount > 0 || prevActiveXpShards > 0) {
    xpShardMesh.instanceMatrix.needsUpdate = true;
    if (xpShardMesh.instanceColor) xpShardMesh.instanceColor.needsUpdate = true;
  }
  prevActiveXpShards = activeCount;
}

function updateDashMines(dt: number): void {
  const mines = player.pendingDashMines;
  for (let i = mines.length - 1; i >= 0; i--) {
    const mine = mines[i];
    mine.timer -= dt;
    mine.sparkAccum += dt;
    if (mine.sparkAccum >= 0.08) {
      mine.sparkAccum = 0;
      fx.spawnChipBurst(mine.x, 0.14, mine.z, 0, 1, 3, 0xff8c2b, 0.7);
    }
    if (mine.timer <= 0) {
      mines.splice(i, 1);
      fx.spawnGrenadeExplosion(mine.x, mine.z, mine.radius);
      fx.spawnBlastRing(mine.x, mine.z, mine.radius, 0xff8a2b, 0.42);
      builtWorld.damageStructuresInRadius(mine.x, mine.z, mine.radius + 0.8, 95, (hx, hy, hz, dx, dz, info) => {
        fx.spawnStructureHitEffects(hx, hy, hz, dx, dz, info, true);
      });
      const res = enemyMgr.applyExplosionDamage(
        mine.x,
        mine.z,
        mine.radius,
        fragEmptyColliderIds,
        builtWorld.spatialHash,
        settings,
        fx,
        true
      );
      if (res.killCount > 0) {
        player.recordKills(res.killCount);
        if (gameState === 'PLAYING') runKills += res.killCount;
        triggerHitMarker('kill');
      } else if (res.hitCount > 0) {
        triggerHitMarker('normal');
      }
    }
  }
}


// ============================================================================
// 4-ZONE VILNIUS ARPG EXPEDITION (EXPLORATION, ANOMALIES, GATES & FOG-OF-WAR)
// ============================================================================
type AnomalyKind = 'shrine' | 'payphone' | 'radio';
type GateKind = 'relic' | 'danger' | 'extract' | 'boss';

interface ZoneAnomaly {
  id: number;
  kind: AnomalyKind;
  x: number;
  z: number;
  used: boolean;
  label: string;
  colorHex: number;
  group: THREE.Group;
  orb: THREE.Mesh;
  ring: THREE.Mesh;
  phase: number;
}

interface ZoneExitGate {
  kind: GateKind;
  x: number;
  z: number;
  label: string;
  subtitle: string;
  colorHex: number;
  group: THREE.Group;
  ring: THREE.Mesh;
  beacon: THREE.Mesh;
  phase: number;
}

const EXPEDITION_ZONES = [
  { name: 'TYLIOJI VOKIEČIŲ', tint: 0x162234 },
  { name: 'STIKLIŲ KIEMAI', tint: 0x131c2b },
  { name: 'UŽTEMUSI DIDŽIOJI', tint: 0x151524 },
  { name: 'ROTUŠĖS ŠIRDIS', tint: 0x1c1218 }
] as const;

let expeditionZone = 1;
let expeditionCompletedCount = 0;
let nextZoneMod: 'normal' | 'relic' | 'danger' = 'normal';
let activeZoneMod: 'normal' | 'relic' | 'danger' = 'normal';
let expeditionExtraFog = 0;
let zoneCleared = false;
let zoneAmbushSpawned = false;
let anomalyModalOpen = false;
let activeAnomalyTarget: ZoneAnomaly | null = null;
const zoneAnomalies: ZoneAnomaly[] = [];
const zoneGates: ZoneExitGate[] = [];

// Hide legacy suppression HUD row for a clean ARPG interface
const supParent = suppressionFillEl.parentElement?.parentElement;
if (supParent) {
  (supParent as HTMLElement).style.display = 'none';
}

// Floating Expedition Prompt (Anomalies & Exit Gates)
const expPromptEl = document.createElement('div');
expPromptEl.id = 'expedition-prompt';
expPromptEl.style.cssText =
  'position:fixed;left:0;top:0;z-index:22;pointer-events:none;display:none;' +
  'padding:6px 11px;border-radius:5px;font-family:monospace;font-size:11px;font-weight:700;' +
  'letter-spacing:0.08em;color:#fff7e2;background:rgba(10,15,24,0.88);' +
  'border:1px solid rgba(244,185,66,0.75);box-shadow:0 4px 16px rgba(0,0,0,0.6);white-space:nowrap;';
calloutLayerEl.appendChild(expPromptEl);

// Anomaly Choice Modal (Black Payphone Cursed Bargain / Ghost Radio)
const anomalyOverlayEl = document.createElement('div');
anomalyOverlayEl.id = 'anomaly-overlay';
anomalyOverlayEl.style.cssText =
  'position:fixed;inset:0;z-index:49;display:none;align-items:center;justify-content:center;' +
  'background:rgba(5,8,14,0.78);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);font-family:monospace;';
const anomalyBox = document.createElement('div');
anomalyBox.style.cssText =
  'width:min(580px,92vw);padding:22px 24px;border-radius:8px;' +
  'background:rgba(14,18,27,0.97);border:1px solid rgba(235,96,74,0.55);' +
  'box-shadow:0 18px 50px rgba(0,0,0,0.72);text-align:center;';
const anomalyTitleEl = document.createElement('div');
anomalyTitleEl.style.cssText =
  'font-size:16px;font-weight:700;letter-spacing:0.14em;color:#ff9b70;margin-bottom:6px;';
const anomalyDescEl = document.createElement('div');
anomalyDescEl.style.cssText =
  'font-size:12px;line-height:1.5;color:#c2d0de;margin-bottom:18px;';
const anomalyBtnRow = document.createElement('div');
anomalyBtnRow.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:12px;';
anomalyBox.append(anomalyTitleEl, anomalyDescEl, anomalyBtnRow);
anomalyOverlayEl.appendChild(anomalyBox);
gameRootEl.appendChild(anomalyOverlayEl);

for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'wheel']) {
  anomalyOverlayEl.addEventListener(ev, (e) => e.stopPropagation());
}

// Diablo 2-style Fog-of-War Corner Minimap
const FOG_GRID = 32;
const fogRevealed = new Uint8Array(FOG_GRID * FOG_GRID);
const minimapWrap = document.createElement('div');
minimapWrap.id = 'expedition-minimap';
minimapWrap.style.cssText =
  'position:fixed;top:52px;right:16px;z-index:16;pointer-events:none;display:none;' +
  'padding:6px;border-radius:6px;background:rgba(8,12,18,0.82);border:1px solid rgba(145,175,210,0.28);' +
  'box-shadow:0 8px 24px rgba(0,0,0,0.55);font-family:monospace;';
const minimapCanvas = document.createElement('canvas');
minimapCanvas.width = 136;
minimapCanvas.height = 136;
minimapCanvas.style.cssText = 'display:block;width:136px;height:136px;border-radius:3px;';
const minimapCtx = minimapCanvas.getContext('2d')!;
const minimapLabel = document.createElement('div');
minimapLabel.style.cssText =
  'margin-top:4px;font-size:9px;letter-spacing:0.08em;color:#8fa6bf;text-align:center;';
minimapLabel.textContent = 'TYRINĖK GATVES';
minimapWrap.append(minimapCanvas, minimapLabel);
gameRootEl.appendChild(minimapWrap);

const anomalyPillarGeo = new THREE.CylinderGeometry(0.22, 0.3, 1.45, 7);
const anomalyOrbGeo = new THREE.OctahedronGeometry(0.28, 0);
const anomalyRingGeo = new THREE.RingGeometry(1.15, 1.38, 24);
anomalyRingGeo.rotateX(-Math.PI / 2);
const gatePillarGeo = new THREE.BoxGeometry(0.32, 2.5, 0.32);
const gateArchGeo = new THREE.BoxGeometry(2.5, 0.28, 0.34);
const gateRingGeo = new THREE.RingGeometry(1.65, 1.98, 28);
gateRingGeo.rotateX(-Math.PI / 2);

function clearExpeditionObjects(): void {
  for (let i = 0; i < zoneAnomalies.length; i++) {
    pixelRenderer.scene.remove(zoneAnomalies[i].group);
  }
  zoneAnomalies.length = 0;
  for (let i = 0; i < zoneGates.length; i++) {
    pixelRenderer.scene.remove(zoneGates[i].group);
  }
  zoneGates.length = 0;
  expPromptEl.style.display = 'none';
  anomalyModalOpen = false;
  activeAnomalyTarget = null;
  anomalyOverlayEl.style.display = 'none';
}

function findSafeExpeditionSpot(
  preferredX: number,
  preferredZ: number,
  minDistFromPlayer: number,
  avoidPts: Array<{ x: number; z: number }>,
  minSep = 4.0
): { x: number; z: number } {
  const sh = builtWorld.spatialHash;
  const maxB = builtWorld.grid.halfWorld - 3.2;
  const baseAng = Math.atan2(preferredX, preferredZ);
  for (let attempt = 0; attempt < 28; attempt++) {
    const r = attempt < 6 ? attempt * 1.4 : 4.0 + Math.random() * (maxB - 5.0);
    const a = attempt < 6 ? baseAng + attempt * 1.05 : Math.random() * Math.PI * 2;
    const tx = Math.max(-maxB, Math.min(maxB, attempt < 6 ? preferredX + Math.sin(a) * r : Math.sin(a) * r));
    const tz = Math.max(-maxB, Math.min(maxB, attempt < 6 ? preferredZ + Math.cos(a) * r : Math.cos(a) * r));
    if (!sh.isWalkableCell(tx, tz) || sh.isPointBlocked(tx, tz, 0.85)) continue;
    if (Math.hypot(tx - player.x, tz - player.z) < minDistFromPlayer) continue;
    let ok = true;
    for (let j = 0; j < avoidPts.length; j++) {
      if (Math.hypot(tx - avoidPts[j].x, tz - avoidPts[j].z) < minSep) {
        ok = false;
        break;
      }
    }
    if (ok) return { x: tx, z: tz };
  }
  return { x: Math.max(-maxB, Math.min(maxB, preferredX)), z: Math.max(-maxB, Math.min(maxB, preferredZ)) };
}

function createZoneAnomaly(
  id: number,
  kind: AnomalyKind,
  x: number,
  z: number
): ZoneAnomaly {
  const colorHex = kind === 'shrine' ? 0xf4b942 : kind === 'payphone' ? 0xff4c4c : 0x5be3f5;
  const label =
    kind === 'shrine'
      ? '[E] MIRKSINTIS ŽIBINTAS · PATOBULINIMAS'
      : kind === 'payphone'
        ? '[E] SKAMBANTIS JUODAS TELEFONAS · SANDORIS'
        : '[E] TRAŠKANTI RADIJO STOTIS · SIGNALAS';

  const group = new THREE.Group();
  group.position.set(x, 0, z);

  const pillarMat = new THREE.MeshLambertMaterial({
    color: kind === 'payphone' ? 0x1f191d : 0x262c34,
    emissive: colorHex,
    emissiveIntensity: 0.25
  });
  const pillar = new THREE.Mesh(anomalyPillarGeo, pillarMat);
  pillar.position.y = 0.72;

  const orbMat = new THREE.MeshBasicMaterial({ color: colorHex });
  const orb = new THREE.Mesh(anomalyOrbGeo, orbMat);
  orb.position.y = 1.85;

  const ringMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const ring = new THREE.Mesh(anomalyRingGeo, ringMat);
  ring.position.y = 0.05;

  group.add(pillar, orb, ring);
  pixelRenderer.scene.add(group);

  return { id, kind, x, z, used: false, label, colorHex, group, orb, ring, phase: id * 1.4 };
}

function createZoneGate(
  kind: GateKind,
  x: number,
  z: number,
  label: string,
  subtitle: string,
  colorHex: number
): ZoneExitGate {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = Math.atan2(-x, -z);

  const frameMat = new THREE.MeshLambertMaterial({
    color: 0x1e242c,
    emissive: colorHex,
    emissiveIntensity: 0.42
  });
  const leftP = new THREE.Mesh(gatePillarGeo, frameMat);
  leftP.position.set(-1.1, 1.25, 0);
  const rightP = new THREE.Mesh(gatePillarGeo, frameMat);
  rightP.position.set(1.1, 1.25, 0);
  const arch = new THREE.Mesh(gateArchGeo, frameMat);
  arch.position.set(0, 2.52, 0);

  const beaconMat = new THREE.MeshBasicMaterial({ color: colorHex });
  const beacon = new THREE.Mesh(anomalyOrbGeo, beaconMat);
  beacon.position.set(0, 2.95, 0);
  beacon.scale.setScalar(1.3);

  const ringMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.8,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const ring = new THREE.Mesh(gateRingGeo, ringMat);
  ring.position.y = 0.06;

  group.add(leftP, rightP, arch, beacon, ring);
  pixelRenderer.scene.add(group);
  fx.spawnBlastRing(x, z, 3.0, colorHex, 0.55);

  return { kind, x, z, label, subtitle, colorHex, group, ring, beacon, phase: Math.random() * 6 };
}

function spawnDormantPatrolPocket(
  cx: number,
  cz: number,
  archetypes: EnemyArchetype[],
  bossKind?: BossKind
): void {
  const sh = builtWorld.spatialHash;
  const maxB = builtWorld.grid.halfWorld - 2.0;
  for (let i = 0; i < archetypes.length; i++) {
    const ang = (i / Math.max(1, archetypes.length)) * Math.PI * 2 + Math.random() * 0.5;
    const rad = i === 0 ? 0.2 : 1.5 + Math.random() * 1.4;
    let sx = Math.max(-maxB, Math.min(maxB, cx + Math.cos(ang) * rad));
    let sz = Math.max(-maxB, Math.min(maxB, cz + Math.sin(ang) * rad));
    if (sh.isPointBlocked(sx, sz, 0.55)) {
      sx = cx;
      sz = cz;
    }
    const arch = archetypes[i];
    const isThisBoss = i === 0 && Boolean(bossKind);
    const spawn: EnemySpawn = {
      x: sx,
      z: sz,
      yaw: Math.atan2(player.x - sx, player.z - sz) + (Math.random() - 0.5) * 1.6,
      armored: arch === 'heavy' || bossKind === 'pirotechnikas' || bossKind === 'budelis' || bossKind === 'twin_heavy',
      archetype: arch,
      bossKind: isThisBoss ? bossKind : undefined,
      isSquadLeader: false,
      actIndex: expeditionZone,
      weapon: arch === 'heavy' || arch === 'grenadier' ? 'rifle' : arch === 'trooper' && i % 2 === 1 ? 'rifle' : 'pistol',
      subArea: 'rotuses_plaza',
      coverX: sx,
      coverZ: sz,
      hasCover: false,
      startAlerted: isThisBoss // Bosses engage; street patrols lurk quietly until discovered!
    };
    enemyMgr.spawnWaveUnit(spawn, player.x, player.z, settings);
  }
}

function populateExpeditionZone(): void {
  clearExpeditionObjects();
  fogRevealed.fill(0);
  zoneCleared = false;
  zoneAmbushSpawned = false;
  activeZoneMod = nextZoneMod;
  nextZoneMod = 'normal';

  const zoneMeta = EXPEDITION_ZONES[Math.max(0, Math.min(EXPEDITION_ZONES.length - 1, expeditionZone - 1))];
  pixelRenderer.setExpeditionAtmosphere(expeditionZone, expeditionExtraFog, zoneMeta.tint);
  recomputeThreatLevel();

  const avoid: Array<{ x: number; z: number }> = [{ x: player.x, z: player.z }];
  const maxB = builtWorld.grid.halfWorld - 5.5;

  if (expeditionZone === 4) {
    // Zone 4: BOSS SANCTUM + 1 Pre-Boss Shrine near player
    const shrineSpot = findSafeExpeditionSpot(player.x + 5.5, player.z + 5.5, 4.5, avoid, 3.5);
    avoid.push(shrineSpot);
    zoneAnomalies.push(createZoneAnomaly(0, 'shrine', shrineSpot.x, shrineSpot.z));

    const bossSpot = findSafeExpeditionSpot(-player.x * 0.7, -player.z * 0.7 - 12, 16.0, avoid, 6.0);
    avoid.push(bossSpot);
    const bossCycle = expeditionCompletedCount % 4;
    if (bossCycle === 0) {
      spawnDormantPatrolPocket(bossSpot.x, bossSpot.z, ['shield', 'rusher', 'rusher'], 'taranas');
      showWaveBanner('ZONA 4/4 · ROTUŠĖS ŠIRDIS · BOSAS: TARANAS', 4.0);
    } else if (bossCycle === 1) {
      spawnDormantPatrolPocket(bossSpot.x, bossSpot.z, ['heavy', 'trooper'], 'twin_heavy');
      const twinSpot = findSafeExpeditionSpot(bossSpot.x + 6, bossSpot.z - 4, 15.0, avoid, 4.5);
      spawnDormantPatrolPocket(twinSpot.x, twinSpot.z, ['grenadier', 'rusher'], 'twin_grenadier');
      showWaveBanner('ZONA 4/4 · ROTUŠĖS ŠIRDIS · BOSAI: DVYNIAI', 4.0);
    } else if (bossCycle === 2) {
      spawnDormantPatrolPocket(bossSpot.x, bossSpot.z, ['grenadier', 'trooper', 'trooper'], 'pirotechnikas');
      showWaveBanner('ZONA 4/4 · ROTUŠĖS ŠIRDIS · BOSAS: PIROTECHNIKAS', 4.0);
    } else {
      spawnDormantPatrolPocket(bossSpot.x, bossSpot.z, ['heavy', 'shield', 'shield'], 'budelis');
      showWaveBanner('ZONA 4/4 · ROTUŠĖS ŠIRDIS · ROTUŠĖS BUDELIS', 4.2);
    }
    return;
  }

  // Zones 1–3: Quiet, explorable street with 4–5 distinct patrol pockets & 2–3 Anomalies
  const pocketCount = expeditionZone === 1 ? 4 : 5;
  const anchors = [
    { x: -maxB * 0.65, z: -maxB * 0.55 },
    { x: maxB * 0.65, z: -maxB * 0.5 },
    { x: -maxB * 0.6, z: maxB * 0.55 },
    { x: maxB * 0.62, z: maxB * 0.52 },
    { x: 0, z: -maxB * 0.72 }
  ];

  for (let p = 0; p < pocketCount; p++) {
    const a = anchors[p % anchors.length];
    const spot = findSafeExpeditionSpot(a.x, a.z, 11.5, avoid, 7.5);
    avoid.push(spot);

    const units: EnemyArchetype[] = [];
    if (expeditionZone === 1) {
      units.push('rusher', 'rusher', p % 2 === 0 ? 'trooper' : 'rusher');
      if (activeZoneMod === 'danger' && p === 0) units.push('shield');
    } else if (expeditionZone === 2) {
      units.push('rusher', 'trooper', p % 2 === 0 ? 'shield' : 'trooper', 'rusher');
      if (activeZoneMod === 'danger' && p < 2) units.push('grenadier');
    } else {
      units.push(
        p === 0 ? 'heavy' : 'shield',
        'trooper',
        p % 2 === 0 ? 'grenadier' : 'rusher',
        'rusher'
      );
      if (activeZoneMod === 'danger' && p === 1) units.push('heavy');
    }
    spawnDormantPatrolPocket(spot.x, spot.z, units);
  }

  // Spawn 2–3 Mysterious Anomalies to discover while exploring
  const anomalyKinds: AnomalyKind[] =
    activeZoneMod === 'relic'
      ? ['shrine', 'shrine', 'payphone']
      : expeditionZone === 1
        ? ['shrine', 'payphone']
        : ['shrine', 'payphone', 'radio'];

  for (let k = 0; k < anomalyKinds.length; k++) {
    const ang = (k / anomalyKinds.length) * Math.PI * 2 + 0.7;
    const spot = findSafeExpeditionSpot(
      Math.cos(ang) * (maxB * 0.52),
      Math.sin(ang) * (maxB * 0.52),
      8.0,
      avoid,
      6.5
    );
    avoid.push(spot);
    zoneAnomalies.push(createZoneAnomaly(k, anomalyKinds[k], spot.x, spot.z));
  }

  const modTag =
    activeZoneMod === 'relic'
      ? ' · RELIKVIJŲ KELIAS'
      : activeZoneMod === 'danger'
        ? ' · PAVOJINGA GATVĖ'
        : '';
  showWaveBanner(`ZONA ${expeditionZone}/4 · ${zoneMeta.name}${modTag}`, 3.2);
}

function openZoneExitGates(): void {
  if (zoneCleared) return;
  zoneCleared = true;

  if (activeZoneMod === 'danger') {
    spawnGroundEchoAt(player.x, player.z, false);
  }

  const avoid: Array<{ x: number; z: number }> = [{ x: player.x, z: player.z }];
  const maxB = builtWorld.grid.halfWorld - 4.5;

  if (expeditionZone < 3) {
    const g1Spot = findSafeExpeditionSpot(-maxB * 0.58, -maxB * 0.52, 6.0, avoid, 6.0);
    avoid.push(g1Spot);
    zoneGates.push(
      createZoneGate(
        'relic',
        g1Spot.x,
        g1Spot.z,
        '[E] AUKSINIS ŽIBINTAS · RELIKVIJŲ KELIAS',
        'Papildomas patobulinimų altorius',
        0xf4b942
      )
    );

    const g2Spot = findSafeExpeditionSpot(maxB * 0.58, -maxB * 0.52, 6.0, avoid, 6.0);
    avoid.push(g2Spot);
    zoneGates.push(
      createZoneGate(
        'danger',
        g2Spot.x,
        g2Spot.z,
        '[E] RAUDONA UGNIS · PAVOJINGA GATVĖ',
        'Elitas + garantuotas Echo',
        0xff4d42
      )
    );
  } else if (expeditionZone === 3) {
    const bossGateSpot = findSafeExpeditionSpot(0, -maxB * 0.58, 6.0, avoid, 6.0);
    avoid.push(bossGateSpot);
    zoneGates.push(
      createZoneGate(
        'boss',
        bossGateSpot.x,
        bossGateSpot.z,
        '[E] ŽENGTI Į ROTUŠĖS ŠIRDĮ · BOSAS',
        'Ekspedicijos kulminacija',
        0xff4d42
      )
    );
  }

  // Extraction Beacon back to Rotušė available after Zone 2 and Zone 3
  if (expeditionZone >= 2 && expeditionZone <= 3) {
    const extSpot = findSafeExpeditionSpot(0, maxB * 0.48, 5.0, avoid, 6.0);
    zoneGates.push(
      createZoneGate(
        'extract',
        extSpot.x,
        extSpot.z,
        '[E] ROTUŠĖS ŠVYTURYS · GRĮŽTI IR IŠSISAUGOTI',
        'Saugiai parnešti visus Echoes',
        0x5be3f5
      )
    );
  }

  showWaveBanner('ZONA IŠVALYTA · PASIRINK KELIĄ TOLIAU', 3.4);
}

function advanceToNextExpeditionZone(gate: ZoneExitGate): void {
  if (gate.kind === 'extract') {
    const banked = player.bankRunEchoesToVault();
    persistPlayerProgress();
    returnToTownHall();
    showEchoToast(
      banked > 0
        ? `PARNEŠTA Į ROTUŠĘ: ${banked} ECHO!`
        : 'SAUGIAI GRĮŽTA Į ROTUŠĘ',
      3.2
    );
    return;
  }

  expeditionZone = Math.min(4, expeditionZone + 1);
  nextZoneMod = gate.kind === 'relic' ? 'relic' : gate.kind === 'danger' ? 'danger' : 'normal';
  wavesCleared = Math.min(TOTAL_WAVES, wavesCleared + 4);
  advanceWorldSeed();
  player.hp = Math.min(player.maxHp, player.hp + 20);
  loadLocation('SQUARE', { seed: currentSeed, startCombat: true, clearRunEchoes: false });
}

function closeAnomalyModal(): void {
  anomalyModalOpen = false;
  activeAnomalyTarget = null;
  anomalyOverlayEl.style.display = 'none';
  leftMouseDown = false;
  keys.clear();
  syncGameState();
}

function openAnomalyModal(an: ZoneAnomaly): void {
  activeAnomalyTarget = an;
  anomalyModalOpen = true;
  leftMouseDown = false;
  keys.clear();
  if (settingsUI.isOpen) settingsUI.setOpen(false);
  if (inventoryOpen) inventoryOpen = false;
  anomalyBtnRow.replaceChildren();

  const makeBtn = (title: string, desc: string, borderCol: string, onClick: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.style.cssText =
      `text-align:left;padding:14px;border-radius:6px;cursor:pointer;background:rgba(24,30,44,0.94);` +
      `border:1px solid ${borderCol};color:#eef4fa;font-family:inherit;`;
    const t = document.createElement('div');
    t.textContent = title;
    t.style.cssText = `font-size:12px;font-weight:700;color:${borderCol};margin-bottom:6px;`;
    const d = document.createElement('div');
    d.textContent = desc;
    d.style.cssText = 'font-size:11px;line-height:1.45;color:#c2d0de;';
    b.append(t, d);
    b.addEventListener('click', onClick);
    return b;
  };

  if (an.kind === 'payphone') {
    anomalyTitleEl.textContent = 'SKAMBANTIS JUODAS TELEFONAS';
    anomalyDescEl.textContent =
      'Ragelyje tik duslus šnabždesys: "Paimk galią, kuri čia liko. Bet tamsa tave pamatys."';

    const bargainRoll = (expeditionZone + an.id) % 2;
    const rewardTitle =
      bargainRoll === 0
        ? '[1] PRIIMTI: +45% ŽALOS IR DASH UGNIES BANGA'
        : '[1] PRIIMTI: +60% ŽALOS IR +1 LEVEL-UP';
    const rewardDesc =
      bargainRoll === 0
        ? 'KAINA: Rūkas sutankėja ir pritraukia medžiotoją (Shield Elitas).'
        : 'KAINA: Gauni +25% daugiau žalos, o rūkas sutankėja.';

    anomalyBtnRow.append(
      makeBtn(rewardTitle, rewardDesc, '#ff6854', () => {
        an.used = true;
        an.orb.visible = false;
        an.ring.visible = false;
        expeditionExtraFog = Math.min(2, expeditionExtraFog + 1);
        const zm = EXPEDITION_ZONES[Math.max(0, Math.min(EXPEDITION_ZONES.length - 1, expeditionZone - 1))];
        pixelRenderer.setExpeditionAtmosphere(expeditionZone, expeditionExtraFog, zm.tint);
        if (bargainRoll === 0) {
          player.cursedDmgMul *= 1.45;
          player.dashFireWave = true;
          spawnUnitBatch([{ archetype: 'shield', street: 0 }, { archetype: 'rusher', street: 1 }]);
          showEchoToast('SANDORIS PRIIMTAS · +45% ŽALOS + DASH BANGA!', 3.2);
          closeAnomalyModal();
        } else {
          player.cursedDmgMul *= 1.6;
          player.cursedFragileMul *= 1.25;
          showEchoToast('SANDORIS PRIIMTAS · +60% ŽALOS!', 3.0);
          closeAnomalyModal();
          openLevelUpModal();
        }
        fx.spawnBlastRing(an.x, an.z, 3.8, 0xff4c4c, 0.5);
      }),
      makeBtn('[2] PADĖTI RAGELĮ', 'Palikti telefoną ramybėje. Jokios rizikos.', '#7e93aa', () => {
        closeAnomalyModal();
      })
    );
  } else {
    anomalyTitleEl.textContent = 'TRAŠKANTI RADIJO STOTIS';
    anomalyDescEl.textContent =
      'Iš rūko sklinda nutrūkęs patrulio signalas. Gali atrakinti paslėptą Echo konteinerį, bet triukšmas pritrauks priešus.';

    anomalyBtnRow.append(
      makeBtn(
        '[1] ATRAKINTI SIGNALĄ · ECHO + XP',
        'Garantuotas Echo ir +60 XP, bet iš tamsos iššoka 4 priešų pasala.',
        '#5be3f5',
        () => {
          an.used = true;
          an.orb.visible = false;
          an.ring.visible = false;
          spawnGroundEchoAt(an.x, an.z, false);
          spawnXpShard(an.x + 0.8, an.z, 30, true, true);
          spawnXpShard(an.x - 0.8, an.z, 30, true, true);
          spawnUnitBatch([
            { archetype: 'rusher', street: 0 },
            { archetype: 'rusher', street: 1 },
            { archetype: 'trooper', street: 2 },
            { archetype: expeditionZone >= 2 ? 'shield' : 'rusher', street: 0 }
          ]);
          fx.spawnBlastRing(an.x, an.z, 3.4, 0x5be3f5, 0.45);
          showWaveBanner('SIGNALAS ATRAKINTAS · PASALA IŠ RŪKO!', 2.6);
          closeAnomalyModal();
        }
      ),
      makeBtn(
        '[2] IŠARDYTI DALIMS · +35 HP + GRANATA',
        'Tyliai susirenki baterijas. Saugiai pasigydai be pasalos.',
        '#7ce098',
        () => {
          an.used = true;
          an.orb.visible = false;
          an.ring.visible = false;
          player.hp = Math.min(player.maxHp, player.hp + 35);
          if (player.cryoCharges < player.maxCryoCharges) player.cryoCharges++;
          fx.spawnBlastRing(an.x, an.z, 2.2, 0x7ce098, 0.35);
          showEchoToast('+35 HP IR GRANATA', 2.4);
          closeAnomalyModal();
        }
      )
    );
  }

  anomalyOverlayEl.style.display = 'flex';
  syncGameState();
}

function tryInteractExpeditionObject(): boolean {
  if (currentLocation !== 'SQUARE') return false;
  for (let i = 0; i < zoneAnomalies.length; i++) {
    const an = zoneAnomalies[i];
    if (an.used) continue;
    if (Math.hypot(an.x - player.x, an.z - player.z) <= 2.6) {
      if (an.kind === 'shrine') {
        an.used = true;
        an.orb.visible = false;
        an.ring.visible = false;
        player.hp = Math.min(player.maxHp, player.hp + 25);
        fx.spawnBlastRing(an.x, an.z, 3.2, 0xf4b942, 0.45);
        openLevelUpModal();
      } else {
        openAnomalyModal(an);
      }
      return true;
    }
  }
  for (let i = 0; i < zoneGates.length; i++) {
    const g = zoneGates[i];
    if (Math.hypot(g.x - player.x, g.z - player.z) <= 2.9) {
      advanceToNextExpeditionZone(g);
      return true;
    }
  }
  return false;
}

function updateExpeditionMinimap(): void {
  if (currentLocation !== 'SQUARE' || (gameState !== 'PLAYING' && gameState !== 'PAUSED')) {
    minimapWrap.style.display = 'none';
    return;
  }
  minimapWrap.style.display = 'block';
  const g = builtWorld.grid;
  const hw = g.halfWorld;

  // Reveal Fog-of-War around player (~14.5m vision radius)
  const pfx = ((player.x + hw) / (hw * 2)) * FOG_GRID;
  const pfz = ((player.z + hw) / (hw * 2)) * FOG_GRID;
  const radCells = Math.max(3.2, (14.5 / (hw * 2)) * FOG_GRID - expeditionExtraFog * 0.7);
  const rSq = radCells * radCells;
  for (let gz = 0; gz < FOG_GRID; gz++) {
    for (let gx = 0; gx < FOG_GRID; gx++) {
      const dx = gx + 0.5 - pfx;
      const dz = gz + 0.5 - pfz;
      if (dx * dx + dz * dz <= rSq) {
        fogRevealed[gz * FOG_GRID + gx] = 1;
      }
    }
  }

  const W = minimapCanvas.width;
  const H = minimapCanvas.height;
  const cellW = W / FOG_GRID;
  const cellH = H / FOG_GRID;

  minimapCtx.fillStyle = '#070a0f';
  minimapCtx.fillRect(0, 0, W, H);

  for (let gz = 0; gz < FOG_GRID; gz++) {
    for (let gx = 0; gx < FOG_GRID; gx++) {
      if (!fogRevealed[gz * FOG_GRID + gx]) continue;
      const wx = -hw + ((gx + 0.5) / FOG_GRID) * hw * 2;
      const wz = -hw + ((gz + 0.5) / FOG_GRID) * hw * 2;
      const walk = builtWorld.spatialHash.isWalkableCell(wx, wz);
      minimapCtx.fillStyle = walk ? '#223142' : '#0f1620';
      minimapCtx.fillRect(gx * cellW, gz * cellH, Math.ceil(cellW), Math.ceil(cellH));
    }
  }

  const toMapX = (wx: number) => ((wx + hw) / (hw * 2)) * W;
  const toMapY = (wz: number) => ((wz + hw) / (hw * 2)) * H;

  // Draw nearby or revealed Anomalies
  for (let i = 0; i < zoneAnomalies.length; i++) {
    const an = zoneAnomalies[i];
    if (an.used) continue;
    const dist = Math.hypot(an.x - player.x, an.z - player.z);
    const gx = Math.max(0, Math.min(FOG_GRID - 1, Math.floor(((an.x + hw) / (hw * 2)) * FOG_GRID)));
    const gz = Math.max(0, Math.min(FOG_GRID - 1, Math.floor(((an.z + hw) / (hw * 2)) * FOG_GRID)));
    if (dist <= 18.5 || fogRevealed[gz * FOG_GRID + gx]) {
      minimapCtx.fillStyle = an.kind === 'shrine' ? '#f4b942' : an.kind === 'payphone' ? '#ff5548' : '#5be3f5';
      minimapCtx.beginPath();
      minimapCtx.arc(toMapX(an.x), toMapY(an.z), 3.6, 0, Math.PI * 2);
      minimapCtx.fill();
    }
  }

  // Draw active Exit Gates (always visible once unlocked!)
  for (let i = 0; i < zoneGates.length; i++) {
    const gt = zoneGates[i];
    minimapCtx.strokeStyle =
      gt.kind === 'extract' ? '#5be3f5' : gt.kind === 'relic' ? '#f4b942' : '#ff4d42';
    minimapCtx.lineWidth = 2;
    minimapCtx.beginPath();
    minimapCtx.arc(toMapX(gt.x), toMapY(gt.z), 5.2, 0, Math.PI * 2);
    minimapCtx.stroke();
  }

  // Draw alerted enemies on minimap
  minimapCtx.fillStyle = '#e04a42';
  for (let i = 0; i < enemyMgr.enemies.length; i++) {
    const e = enemyMgr.enemies[i];
    if (!e.alive || !e.alerted) continue;
    minimapCtx.fillRect(toMapX(e.x) - 1.5, toMapY(e.z) - 1.5, 3, 3);
  }

  // Draw Player dot
  const px = toMapX(player.x);
  const py = toMapY(player.z);
  minimapCtx.fillStyle = '#ffffff';
  minimapCtx.beginPath();
  minimapCtx.arc(px, py, 3.2, 0, Math.PI * 2);
  minimapCtx.fill();

  minimapLabel.textContent = zoneCleared
    ? 'VARTAI ATVIRI · IŠEIK'
    : `PRIEŠŲ ZONOJE: ${enemyMgr.getLivingCount()}`;
}

function resetRunDirector(): void {
  runLevel = 1;
  runXp = 0;
  runXpToNext = 80;
  threatLevel = 1.0;
  expeditionZone = 1;
  nextZoneMod = 'normal';
  activeZoneMod = 'normal';
  expeditionExtraFog = 0;
  zoneCleared = false;
  levelUpOpen = false;
  levelUpChoices = [];
  levelUpOverlayEl.style.display = 'none';
  clearXpShards();
  clearExpeditionObjects();
  if (enemyMgr) enemyMgr.setThreatLevel(1.0);
}

function stepContinuousDirector(dt: number): void {
  if (sandboxWaveHold || currentLocation !== 'SQUARE') return;

  recomputeThreatLevel();

  // Animate Anomalies & Exit Gates + project closest [E] prompt
  let promptTarget: { x: number; y: number; z: number; text: string; col: string } | null = null;
  let bestDist = 3.2;

  for (let i = 0; i < zoneAnomalies.length; i++) {
    const an = zoneAnomalies[i];
    if (an.used) continue;
    an.phase += dt * 3.0;
    an.orb.rotation.y += dt * 2.2;
    an.orb.position.y = 1.85 + Math.sin(an.phase) * 0.14;
    const s = 0.92 + 0.12 * Math.sin(an.phase * 1.4);
    an.ring.scale.set(s, s, s);
    const d = Math.hypot(an.x - player.x, an.z - player.z);
    if (d < bestDist) {
      bestDist = d;
      promptTarget = {
        x: an.x,
        y: 2.3,
        z: an.z,
        text: an.label,
        col: an.kind === 'shrine' ? '#f4b942' : an.kind === 'payphone' ? '#ff6454' : '#5be3f5'
      };
    }
  }

  for (let i = 0; i < zoneGates.length; i++) {
    const gt = zoneGates[i];
    gt.phase += dt * 2.6;
    gt.beacon.rotation.y += dt * 1.8;
    const s = 0.94 + 0.1 * Math.sin(gt.phase * 1.5);
    gt.ring.scale.set(s, s, s);
    const d = Math.hypot(gt.x - player.x, gt.z - player.z);
    if (d < bestDist) {
      bestDist = d;
      promptTarget = {
        x: gt.x,
        y: 2.95,
        z: gt.z,
        text: gt.label,
        col: gt.kind === 'extract' ? '#5be3f5' : gt.kind === 'relic' ? '#f4b942' : '#ff5a4a'
      };
    }
  }

  if (promptTarget && gameState === 'PLAYING' && pixelRenderer.isWorldPointOnScreen(promptTarget.x, promptTarget.y, promptTarget.z, 0.98)) {
    pixelRenderer.worldToScreen(promptTarget.x, promptTarget.y, promptTarget.z, calloutScreen);
    expPromptEl.textContent = promptTarget.text;
    expPromptEl.style.borderColor = promptTarget.col;
    expPromptEl.style.transform = `translate3d(${Math.round(calloutScreen.x)}px, ${Math.round(calloutScreen.y - 10)}px, 0) translate(-50%, -100%)`;
    expPromptEl.style.display = 'block';
  } else {
    expPromptEl.style.display = 'none';
  }

  // Check if all enemies in the Zone are cleared
  const living = enemyMgr.getLivingCount();
  if (!zoneCleared && living === 0 && wavePendingSpawns === 0) {
    if (expeditionZone >= 4) {
      zoneCleared = true;
      expeditionCompletedCount++;
      enterVictoryState();
      return;
    }
    openZoneExitGates();
  }

  updateExpeditionMinimap();
}

let inventoryOpen = false;
let selectedInventoryWeapon: WeaponId = 'pistol';
let invFeedbackMsg = '';

function showEchoToast(text: string, duration = 2.8): void {
  echoToastEl.textContent = text;
  echoToastEl.classList.remove('hidden');
  echoToastTimer = duration;
}

function clearSupplyCrate(): void {
  supplyCrate.active = false;
  supplyCrate.timer = 0;
  supplyCrate.phase = 0;
  supplyCrateDelay = -1;
  supplyCrateGroup.visible = false;
  hideCratePrompt();
}

function spawnSupplyCrateNearCenter(): void {
  const fc = builtWorld.grid.fountainCenter;
  const sh = builtWorld.spatialHash;
  const maxBound = builtWorld.grid.halfWorld - 2.2;
  const baseAng = Math.random() * Math.PI * 2;
  let sx = fc.x;
  let sz = fc.z + 5.5;
  let placed = false;

  for (let i = 0; i < 16; i++) {
    const ang = baseAng + (i * Math.PI * 2) / 16;
    const dist = 4.4 + (i % 3) * 1.1;
    const tx = fc.x + Math.cos(ang) * dist;
    const tz = fc.z + Math.sin(ang) * dist;
    if (Math.abs(tx) > maxBound || Math.abs(tz) > maxBound) continue;
    if (!sh.isWalkableCell(tx, tz) || sh.isPointBlocked(tx, tz, 0.7)) continue;
    sx = tx;
    sz = tz;
    placed = true;
    break;
  }

  if (!placed) {
    sh.resolveCircleMove(fc.x, fc.z + 4.8, fc.x, fc.z + 6.2, 0.7, echoSpawnOut);
    sx = echoSpawnOut.x;
    sz = echoSpawnOut.z;
  }

  supplyCrate.active = true;
  supplyCrate.x = sx;
  supplyCrate.z = sz;
  supplyCrate.timer = SUPPLY_CRATE_DURATION;
  supplyCrate.maxTimer = SUPPLY_CRATE_DURATION;
  supplyCrate.phase = 0;
  supplyCrateDelay = -1;

  if (!supplyCrateGroup.parent) {
    pixelRenderer.scene.add(supplyCrateGroup);
  }
  crateRingMat.color.setHex(0x7be0e8);
  crateLidMat.color.setHex(0x7be0e8);
  supplyCrateRingMesh.scale.set(1, 1, 1);
  supplyCrateGroup.position.set(sx, 0, sz);
  supplyCrateGroup.visible = true;

  fx.spawnBlastRing(sx, sz, 2.2, 0x7be0e8, 0.55);
  fx.triggerPointLight(sx, 1.2, sz, 0x7be0e8, 4.0, 0.25);
  showWaveBanner('ECHO SUPPLY CRATE DROPPED · 15s TO SECURE!', 3.2);
}

function collectSupplyCrate(): void {
  if (!supplyCrate.active) return;
  const cx = supplyCrate.x;
  const cz = supplyCrate.z;
  const echo = rollWeightedEcho();
  player.addRunEcho(echo.id, 1);
  clearSupplyCrate();
  fx.spawnBlastRing(cx, cz, 2.4, 0x7be0e8, 0.5);
  fx.spawnChipBurst(cx, 0.85, cz, 0, 1, 14, 0x7be0e8, 1.15);
  fx.triggerPointLight(cx, 1.2, cz, 0x7be0e8, 4.5, 0.2);
  showEchoToast(`SUPPLY CRATE SECURED: ${echo.name} [Press I]`, 3.2);
  exposeDebugState();
}

function updateSupplyCrate(dt: number): void {
  if (supplyCrateDelay > 0 && !supplyCrate.active) {
    supplyCrateDelay -= dt;
    if (supplyCrateDelay <= 0) {
      spawnSupplyCrateNearCenter();
    }
    return;
  }
  if (!supplyCrate.active) return;

  supplyCrate.phase += dt * 3.4;
  supplyCrate.timer -= dt;
  const frac = Math.max(0, Math.min(1, supplyCrate.timer / Math.max(0.01, supplyCrate.maxTimer)));

  supplyCrateEchoMesh.rotation.y += dt * 2.5;
  supplyCrateEchoMesh.position.y = 1.28 + Math.sin(supplyCrate.phase) * 0.12;
  const ringScale = 0.42 + 0.58 * frac;
  supplyCrateRingMesh.scale.set(ringScale, ringScale, ringScale);

  const urgent = supplyCrate.timer <= 5.0;
  crateRingMat.color.setHex(urgent ? 0xf2a64d : 0x7be0e8);
  crateLidMat.color.setHex(urgent ? 0xf2a64d : 0x7be0e8);

  const dx = supplyCrate.x - player.x;
  const dz = supplyCrate.z - player.z;
  if (dx * dx + dz * dz <= 1.85 * 1.85) {
    collectSupplyCrate();
    return;
  }

  if (supplyCrate.timer <= 0) {
    const ex = supplyCrate.x;
    const ez = supplyCrate.z;
    clearSupplyCrate();
    fx.spawnBlastRing(ex, ez, 2.2, 0xf2a64d, 0.45);
    fx.spawnChipBurst(ex, 0.75, ez, 0, 1, 10, 0xf2a64d, 1.0);
    for (let k = 0; k < 4; k++) {
      const ang = (k * Math.PI) / 2;
      fx.spawnSmoke(ex, 0.55, ez, Math.cos(ang) * 0.65, 0.9, Math.sin(ang) * 0.65, 0.7, 0x5c6268, 0.95, 1.2);
    }
    showEchoToast('ECHO SUPPLY CRATE LOCKED · EXPIRED', 2.6);
  }
}

function clearGroundEchoes(): void {
  for (let i = 0; i < groundEchoes.length; i++) {
    pixelRenderer.scene.remove(groundEchoes[i].mesh);
  }
  groundEchoes.length = 0;
}

function spawnGroundEchoAt(wx: number, wz: number, silent = false): void {
  const echo = rollWeightedEcho();
  const sh = builtWorld.spatialHash;
  const maxBound = builtWorld.grid.halfWorld - 1.5;
  const baseAng = Math.random() * Math.PI * 2;
  let sx = wx;
  let sz = wz;
  let placed = false;

  for (let i = 0; i < 12; i++) {
    const ang = baseAng + (i * Math.PI * 2) / 12;
    const dist = 0.8 + (i % 3) * 0.55 + Math.random() * 0.35;
    const tx = wx + Math.cos(ang) * dist;
    const tz = wz + Math.sin(ang) * dist;
    if (Math.abs(tx) > maxBound || Math.abs(tz) > maxBound) continue;
    if (!sh.isWalkableCell(tx, tz) || sh.isPointBlocked(tx, tz, 0.45)) continue;
    let overlaps = false;
    for (let j = 0; j < groundEchoes.length; j++) {
      const gx = groundEchoes[j].x - tx;
      const gz = groundEchoes[j].z - tz;
      if (gx * gx + gz * gz < 0.75 * 0.75) {
        overlaps = true;
        break;
      }
    }
    if (overlaps && i < 8) continue;
    sx = tx;
    sz = tz;
    placed = true;
    break;
  }

  if (!placed) {
    sh.resolveCircleMove(
      wx,
      wz,
      wx + Math.cos(baseAng) * 1.5,
      wz + Math.sin(baseAng) * 1.5,
      0.45,
      echoSpawnOut
    );
    sx = echoSpawnOut.x;
    sz = echoSpawnOut.z;
  }

  const mat = echo.category === 'long_range' ? echoLongMat : echoShortMat;
  const mesh = new THREE.Mesh(echoPickupGeo, mat);
  mesh.position.set(sx, 0.52, sz);
  pixelRenderer.scene.add(mesh);

  groundEchoes.push({
    x: sx,
    z: sz,
    echo,
    mesh,
    phase: Math.random() * Math.PI * 2
  });
  if (!silent) {
    showEchoToast(`ECHO DROPPED: ${echo.name}`, 2.2);
  }
  exposeDebugState();
}

function spawnRandomEchoNearPlayer(): void {
  spawnGroundEchoAt(player.x, player.z, false);
}

function persistPlayerProgress(): void {
  if (player) {
    savePlayerSave({ ...player.exportSaveData(), currentSeed });
  }
}

function updateGroundEchoes(dt: number): void {
  const collectRadiusSq = 1.65 * 1.65;
  for (let i = groundEchoes.length - 1; i >= 0; i--) {
    const item = groundEchoes[i];
    item.phase += dt * 3.2;
    item.mesh.rotation.y += dt * 2.1;
    item.mesh.position.y = 0.52 + Math.sin(item.phase) * 0.14;

    const dx = item.x - player.x;
    const dz = item.z - player.z;
    if (dx * dx + dz * dz <= collectRadiusSq) {
      player.addRunEcho(item.echo.id, 1);
      pixelRenderer.scene.remove(item.mesh);
      groundEchoes.splice(i, 1);
      const colorHex = item.echo.category === 'long_range' ? 0x7be0e8 : 0xf4ae52;
      fx.spawnChipBurst(item.x, 0.55, item.z, 0, 1, 8, colorHex, 0.9);
      showEchoToast(`RUN ECHO ACQUIRED: ${item.echo.name} [Press I]`, 3.0);
    }
  }
}

function renderSlotCard(
  el: HTMLButtonElement,
  slotIdx: 0 | 1,
  echo: WeaponEchoDef | null,
  weaponId: WeaponId
): void {
  const themeClass = weaponId === 'pistol' ? 'theme-shotgun' : 'theme-rifle';
  el.replaceChildren();
  if (echo) {
    el.className = `inv-slot-card occupied ${themeClass}`;
    el.disabled = true;
    const top = document.createElement('div');
    top.className = 'inv-slot-top';
    const lbl = document.createElement('span');
    lbl.className = 'inv-slot-label';
    lbl.textContent = `SLOT ${slotIdx + 1}`;
    top.appendChild(lbl);

    const name = document.createElement('div');
    name.className = 'inv-slot-name';
    name.textContent = echo.name;

    const desc = document.createElement('div');
    desc.className = 'inv-slot-desc';
    desc.textContent = echo.description;

    const hint = document.createElement('div');
    hint.className = 'inv-slot-hint locked-hint';
    hint.textContent = 'LOCKED UNTIL EVOLVED';

    el.append(top, name, desc, hint);
  } else {
    el.className = `inv-slot-card empty ${themeClass}`;
    el.disabled = false;
    const top = document.createElement('div');
    top.className = 'inv-slot-top';
    const lbl = document.createElement('span');
    lbl.className = 'inv-slot-label';
    lbl.textContent = `SLOT ${slotIdx + 1}`;
    top.appendChild(lbl);

    const name = document.createElement('div');
    name.className = 'inv-slot-name';
    name.textContent = 'EMPTY SLOT';

    const desc = document.createElement('div');
    desc.className = 'inv-slot-desc';
    desc.textContent = 'Click an Echo below to slot';

    el.append(top, name, desc);
  }
}

function renderInventoryUI(): void {
  const pSlots = player.weaponProg.pistol.slots;
  const rSlots = player.weaponProg.rifle.slots;
  const pCount = (pSlots[0] ? 1 : 0) + (pSlots[1] ? 1 : 0);
  const rCount = (rSlots[0] ? 1 : 0) + (rSlots[1] ? 1 : 0);

  invTabPistolEl.classList.toggle('active', selectedInventoryWeapon === 'pistol');
  invTabRifleEl.classList.toggle('active', selectedInventoryWeapon === 'rifle');
  invTabPistolBadgeEl.textContent = `${pCount}/2`;
  invTabRifleBadgeEl.textContent = `${rCount}/2`;

  const themeClass = selectedInventoryWeapon === 'pistol' ? 'theme-shotgun' : 'theme-rifle';
  const prog = player.weaponProg[selectedInventoryWeapon];
  const mods = player.getEffectiveWeaponMods(selectedInventoryWeapon);
  const liveRes = player.getLiveResonanceLevel(selectedInventoryWeapon);
  invEvolutionsValEl.textContent = String(prog.evolutions);
  invResonanceValEl.textContent = String(liveRes);
  if (liveRes > 0) {
    const dmgPct = Math.round(liveRes * scarConfig.resonanceDamageBonus * 100);
    const redPct = Math.min(80, Math.round(liveRes * scarConfig.resonanceReloadBonus * 100));
    invResonanceBonusEl.textContent = `(+${dmgPct}% DMG · -${redPct}% Reload/Heat)`;
  } else {
    const perRes = Math.max(1, Math.round(scarConfig.evolutionsPerResonance));
    invResonanceBonusEl.textContent = `(Next at ${perRes} Evolutions)`;
  }

  renderSlotCard(invSlot0El, 0, prog.slots[0] ? (getLiveEchoById(prog.slots[0].id) ?? prog.slots[0]) : null, selectedInventoryWeapon);
  renderSlotCard(invSlot1El, 1, prog.slots[1] ? (getLiveEchoById(prog.slots[1].id) ?? prog.slots[1]) : null, selectedInventoryWeapon);

  const syn = mods.synergy;
  invSynergyBoxEl.classList.toggle('active', syn.kind !== 'none');
  invSynergyBoxEl.replaceChildren();
  if (syn.kind !== 'none') {
    const sName = document.createElement('span');
    sName.className = 'inv-synergy-name';
    sName.textContent = syn.name;
    const sSum = document.createElement('span');
    sSum.className = 'inv-synergy-summary';
    sSum.textContent = syn.summary;
    invSynergyBoxEl.append(sName, sSum);
  } else {
    invSynergyBoxEl.textContent = syn.summary;
  }

  const inHubForEvolve = currentLocation === 'HUB';
  const scarsMaxed = prog.scars.length >= MAX_WEAPON_SCARS;
  const canEvolve = inHubForEvolve && !scarsMaxed && prog.slots[0] !== null && prog.slots[1] !== null;
  btnEvolveWeaponEl.disabled = !canEvolve;
  if (scarsMaxed) {
    btnEvolveWeaponEl.textContent = `MAX SCARS REACHED (${MAX_WEAPON_SCARS}/${MAX_WEAPON_SCARS})`;
  } else if (!inHubForEvolve) {
    btnEvolveWeaponEl.textContent = 'RETURN TO TOWN HALL TO EVOLVE';
  } else {
    btnEvolveWeaponEl.textContent = 'EVOLVE WEAPON (FUSE SCAR)';
  }
  invZoneFeedbackEl.textContent = invFeedbackMsg;

  invScarsCountEl.textContent = String(prog.scars.length);
  invScarsListEl.replaceChildren();
  if (prog.scars.length === 0) {
    const emptyScar = document.createElement('span');
    emptyScar.className = 'inv-scar-empty';
    emptyScar.textContent = 'No permanent Scars yet. Fill 2 slots & Evolve.';
    invScarsListEl.appendChild(emptyScar);
  } else {
    for (let i = 0; i < prog.scars.length; i++) {
      const liveScar = createScarFromEcho(prog.scars[i], scarConfig.scarStrengthMul);
      const chip = document.createElement('span');
      chip.className = `inv-scar-chip ${themeClass}`;
      chip.textContent = `${liveScar.name} (${liveScar.description})`;
      chip.title = liveScar.description;
      invScarsListEl.appendChild(chip);
    }
  }

  const inHub = currentLocation === 'HUB';
  const source: 'vault' | 'run' = inHub ? 'vault' : 'run';
  const sourceMap = inHub ? player.vaultEchoes : player.runEchoes;
  const totalCount = countEchoStackTotal(sourceMap);

  const targetName = selectedInventoryWeapon === 'pistol' ? 'SHOTGUN' : 'HEAVY RIFLE';
  invStashTitleEl.textContent = inHub ? 'ECHO VAULT (ROTUŠĖ)' : 'RUN ECHOES (UNBANKED)';
  invStashCountEl.textContent = String(totalCount);
  invStashTargetEl.className = `inv-stash-target ${themeClass}`;
  invStashTargetEl.textContent = `Click Echo to slot into: ${targetName}`;
  invStashGridEl.replaceChildren();

  const stackedItems: Array<{ echo: WeaponEchoDef; qty: number; compatible: boolean }> = [];
  for (let i = 0; i < WEAPON_ECHO_POOL.length; i++) {
    const echo = WEAPON_ECHO_POOL[i];
    const qty = Math.floor(sourceMap[echo.id] ?? 0);
    if (qty > 0) {
      stackedItems.push({
        echo,
        qty,
        compatible: player.isEchoCompatible(selectedInventoryWeapon, echo)
      });
    }
  }
  stackedItems.sort((a, b) => Number(b.compatible) - Number(a.compatible));

  if (stackedItems.length === 0) {
    const emptyStash = document.createElement('div');
    emptyStash.className = 'inv-stash-empty';
    emptyStash.textContent = inHub
      ? 'Echo Vault is empty. Extract from Rotušės aikštė after Wave 4 to bank Echoes!'
      : 'No unbanked Run Echoes yet. Clear waves or press J -> Spawn Random Echo!';
    invStashGridEl.appendChild(emptyStash);
  } else {
    for (let i = 0; i < stackedItems.length; i++) {
      const { echo, qty, compatible } = stackedItems[i];
      const echoTheme = echo.category === 'short_range' ? 'theme-shotgun' : 'theme-rifle';
      const card = document.createElement('button');
      card.type = 'button';
      card.className = compatible
        ? `inv-stash-card echo-card ${echoTheme}`
        : `inv-stash-card echo-card ${echoTheme} incompatible`;
      card.disabled = !compatible;

      const top = document.createElement('div');
      top.className = 'inv-stash-card-top';
      const name = document.createElement('span');
      name.className = 'inv-stash-card-name';
      name.textContent = echo.name;

      const qtyBadge = document.createElement('span');
      qtyBadge.className = 'inv-stash-qty-badge';
      qtyBadge.textContent = `x${qty}`;

      top.append(name, qtyBadge);

      const desc = document.createElement('div');
      desc.className = 'inv-stash-card-desc';
      desc.textContent = echo.description;

      card.append(top, desc);
      card.addEventListener('click', () => {
        if (!compatible) return;
        const slotted = player.equipEchoFromSource(selectedInventoryWeapon, echo.id, source, settings);
        if (slotted) {
          persistPlayerProgress();
          invFeedbackMsg = `Slotted ${echo.name} into ${targetName} (Locked until Evolved).`;
        } else {
          invFeedbackMsg = `${targetName} slots are full (2/2). Evolve weapon to fuse them into a Scar!`;
        }
        renderInventoryUI();
        updateHudAndReticle();
        exposeDebugState();
      });
      invStashGridEl.appendChild(card);
    }
  }
}

const WAVE_ANGLE_OFFSETS = [
  0, 0.16, -0.16, 0.34, -0.34, 0.54, -0.54, 0.8, -0.8, 1.1, -1.1, 1.45, -1.45, 1.85, -1.85, 2.3, -2.3, 2.8, Math.PI
];
const CLUSTER_MEMBER_OFFSETS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [
    [0, 0],
    [1.8, 1.2],
    [-1.8, 1.2],
    [0, 2.2],
    [2.8, 2.0],
    [-2.8, 2.0]
  ],
  [
    [2.3, 0.8],
    [3.2, 1.8],
    [1.7, 2.3],
    [-2.3, 0.8],
    [3.6, -0.4],
    [0, 2.5]
  ],
  [
    [-2.3, 0.8],
    [-3.2, 1.8],
    [-1.7, 2.3],
    [2.3, 0.8],
    [-3.6, -0.4],
    [0, 2.5]
  ]
];
const spawnScreen = { x: 0, y: 0 };

function isPointOffScreen(wx: number, wz: number, paddingPx = 44): boolean {
  if (pixelRenderer.isWorldPointOnScreen(wx, 1.1, wz, 1.05)) {
    return false;
  }
  if (paddingPx > 0) {
    pixelRenderer.worldToScreen(wx, 1.1, wz, spawnScreen);
    if (
      spawnScreen.x >= -paddingPx &&
      spawnScreen.x <= window.innerWidth + paddingPx &&
      spawnScreen.y >= -paddingPx &&
      spawnScreen.y <= window.innerHeight + paddingPx
    ) {
      return false;
    }
  }
  return true;
}

function findOffScreenClusterAnchor(
  basePt: { x: number; z: number; yaw: number },
  street: 0 | 1 | 2,
  clusterIdx: number,
  playerX: number,
  playerZ: number
): { x: number; z: number; ang: number } {
  const g = builtWorld.grid;
  const spatialHash = builtWorld.spatialHash;
  const maxBound = g.halfWorld - 2.2;

  let dx = basePt.x - playerX;
  let dz = basePt.z - playerZ;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.5) {
    dx = street === 0 ? -0.75 : street === 1 ? 0.75 : 0.95;
    dz = street === 2 ? -0.25 : 0.66;
  }
  const clusterAngOffset =
    clusterIdx === 0 ? 0 : clusterIdx % 2 === 1 ? 0.28 : -0.28;
  const baseAng = Math.atan2(dx, dz) + clusterAngOffset;

  const radii = [22.5, 24.5, 21.0, 26.5, 28.0, 20.0];
  for (let ri = 0; ri < radii.length; ri++) {
    const r = radii[ri];
    for (let ai = 0; ai < WAVE_ANGLE_OFFSETS.length; ai++) {
      const ang = baseAng + WAVE_ANGLE_OFFSETS[ai];
      const cx = playerX + Math.sin(ang) * r;
      const cz = playerZ + Math.cos(ang) * r;
      if (Math.abs(cx) > maxBound || Math.abs(cz) > maxBound) continue;
      if (spatialHash.isPointBlocked(cx, cz, 0.65)) continue;
      if (!isPointOffScreen(cx, cz, 44)) continue;
      return { x: cx, z: cz, ang };
    }
  }

  // Fallback pass relaxing viewport pixel padding if at extreme aspect/corner
  const fallbackRadii = [26.0, 24.0, 22.0, 20.0, 18.5];
  for (let ri = 0; ri < fallbackRadii.length; ri++) {
    const r = fallbackRadii[ri];
    for (let ai = 0; ai < WAVE_ANGLE_OFFSETS.length; ai++) {
      const ang = baseAng + WAVE_ANGLE_OFFSETS[ai];
      const cx = playerX + Math.sin(ang) * r;
      const cz = playerZ + Math.cos(ang) * r;
      if (Math.abs(cx) > maxBound || Math.abs(cz) > maxBound) continue;
      if (spatialHash.isPointBlocked(cx, cz, 0.6)) continue;
      if (!pixelRenderer.isWorldPointOnScreen(cx, 1.1, cz, 1.0)) {
        return { x: cx, z: cz, ang };
      }
    }
  }

  const clampX = Math.max(-maxBound, Math.min(maxBound, basePt.x));
  const clampZ = Math.max(-maxBound, Math.min(maxBound, basePt.z));
  return {
    x: clampX,
    z: clampZ,
    ang: Math.atan2(clampX - playerX, clampZ - playerZ)
  };
}

function findClusterMemberSpawn(
  anchor: { x: number; z: number; ang: number },
  memberSlot: number,
  usedSpawns: Array<{ x: number; z: number }>,
  playerX: number,
  playerZ: number
): { x: number; z: number; yaw: number } {
  const g = builtWorld.grid;
  const spatialHash = builtWorld.spatialHash;
  const maxBound = g.halfWorld - 2.2;

  const fwdX = Math.sin(anchor.ang);
  const fwdZ = Math.cos(anchor.ang);
  const rightX = fwdZ;
  const rightZ = -fwdX;

  const offsets = CLUSTER_MEMBER_OFFSETS[memberSlot % CLUSTER_MEMBER_OFFSETS.length];
  for (let pass = 0; pass < 2; pass++) {
    const pad = pass === 0 ? 36 : 0;
    const minDist = pass === 0 ? 19.5 : 18.0;
    for (let k = 0; k < offsets.length; k++) {
      const lat = offsets[k][0];
      const depth = offsets[k][1];
      const cx = anchor.x + rightX * lat + fwdX * depth;
      const cz = anchor.z + rightZ * lat + fwdZ * depth;
      if (Math.abs(cx) > maxBound || Math.abs(cz) > maxBound) continue;
      const distP = Math.hypot(cx - playerX, cz - playerZ);
      if (distP < minDist || distP > 28.5) continue;
      if (spatialHash.isPointBlocked(cx, cz, 0.58)) continue;
      if (!isPointOffScreen(cx, cz, pad)) continue;

      let tooClose = false;
      for (let j = 0; j < usedSpawns.length; j++) {
        const sdx = cx - usedSpawns[j].x;
        const sdz = cz - usedSpawns[j].z;
        if (sdx * sdx + sdz * sdz < 1.7 * 1.7) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      return {
        x: cx,
        z: cz,
        yaw: Math.atan2(playerX - cx, playerZ - cz)
      };
    }
  }

  // Fallback radial search around the cluster's approach angle
  const radii = [22.0, 24.0, 26.0, 20.5, 27.8];
  const smallAngles = [
    0, 0.12, -0.12, 0.24, -0.24, 0.38, -0.38, 0.55, -0.55, 0.8, -0.8, 1.15, -1.15, 1.6, -1.6, 2.2, -2.2, Math.PI
  ];
  for (let pass = 0; pass < 2; pass++) {
    const pad = pass === 0 ? 32 : 0;
    for (let ri = 0; ri < radii.length; ri++) {
      const r = radii[ri];
      for (let ai = 0; ai < smallAngles.length; ai++) {
        const ang = anchor.ang + smallAngles[ai];
        const cx = playerX + Math.sin(ang) * r;
        const cz = playerZ + Math.cos(ang) * r;
        if (Math.abs(cx) > maxBound || Math.abs(cz) > maxBound) continue;
        if (spatialHash.isPointBlocked(cx, cz, 0.58)) continue;
        if (!isPointOffScreen(cx, cz, pad)) continue;

        let tooClose = false;
        for (let j = 0; j < usedSpawns.length; j++) {
          const sdx = cx - usedSpawns[j].x;
          const sdz = cz - usedSpawns[j].z;
          if (sdx * sdx + sdz * sdz < 1.7 * 1.7) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;

        return {
          x: cx,
          z: cz,
          yaw: Math.atan2(playerX - cx, playerZ - cz)
        };
      }
    }
  }

  return {
    x: anchor.x,
    z: anchor.z,
    yaw: Math.atan2(playerX - anchor.x, playerZ - anchor.z)
  };
}

function spawnUnitBatch(units: WaveUnitSpec[]): void {
  const g = builtWorld.grid;
  const perStreetCursor = [0, 0, 0];
  const clusterAnchors = new Map<string, { x: number; z: number; ang: number }>();
  const usedSpawns: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < enemyMgr.enemies.length; i++) {
    const existing = enemyMgr.enemies[i];
    if (existing.alive) usedSpawns.push({ x: existing.x, z: existing.z });
  }
  const clusterSize = 3;

  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    const pts = g.streetSpawns[u.street];
    const spIdx = perStreetCursor[u.street]++;
    const clusterIdx = Math.floor(spIdx / clusterSize);
    const memberSlot = spIdx % clusterSize;
    const basePt = pts[(clusterIdx * clusterSize) % pts.length];

    const clusterKey = `${u.street}:${clusterIdx}`;
    let anchor = clusterAnchors.get(clusterKey);
    if (!anchor) {
      anchor = findOffScreenClusterAnchor(basePt, u.street, clusterIdx, player.x, player.z);
      clusterAnchors.set(clusterKey, anchor);
    }

    const placed = findClusterMemberSpawn(anchor, memberSlot, usedSpawns, player.x, player.z);
    usedSpawns.push({ x: placed.x, z: placed.z });

    const spawn: EnemySpawn = {
      x: placed.x,
      z: placed.z,
      yaw: placed.yaw,
      armored:
        u.archetype === 'heavy' ||
        u.bossKind === 'pirotechnikas' ||
        u.bossKind === 'budelis' ||
        u.bossKind === 'twin_heavy',
      archetype: u.archetype,
      bossKind: u.bossKind,
      isSquadLeader: u.isSquadLeader,
      actIndex: Math.ceil(currentWave / 4),
      weapon:
        u.archetype === 'heavy' || u.archetype === 'grenadier' || u.isSquadLeader
          ? 'rifle'
          : u.archetype === 'rusher' || u.archetype === 'shield'
            ? 'pistol'
            : i % 2 === 0
              ? 'pistol'
              : 'rifle',
      subArea: basePt.subArea,
      coverX: placed.x,
      coverZ: placed.z,
      hasCover: false,
      startAlerted: true
    };
    enemyMgr.spawnWaveUnit(spawn, player.x, player.z, settings);
  }
}

function countWavePendingSpawns(): number {
  let sum = 0;
  for (let i = 0; i < waveQueue.length; i++) {
    sum += waveQueue[i].units.length;
  }
  return sum;
}

function stepWaveSpawner(dt: number): void {
  if (waveQueue.length === 0) {
    wavePendingSpawns = 0;
    return;
  }
  waveSpawnTimer -= dt;
  while (waveQueue.length > 0 && waveSpawnTimer <= 0) {
    const entry = waveQueue.shift()!;
    wavePendingSpawns = Math.max(0, wavePendingSpawns - entry.units.length);
    spawnUnitBatch(entry.units);
    if (waveQueue.length > 0) {
      waveSpawnTimer += waveQueue[0].delay;
    } else {
      waveSpawnTimer = 0;
    }
  }
}

function startWave(waveNum: number): void {
  currentWave = Math.max(1, Math.min(TOTAL_WAVES, waveNum));
  if (enemyMgr) enemyMgr.setCurrentWave(currentWave);
  sandboxWaveHold = false;
  waveQueue = [];
  relentlessSubWaves = [];
  relentlessStage = 0;
  clearSupplyCrate();

  switch (currentWave) {
    // ── ACT 1 (Waves 1–4): Preserved Opening Arc ───────────────────────────────────────
    case 1: {
      for (let i = 0; i < 4; i++) {
        const sA = (i % 2) as 0 | 1;
        const sB = ((i + 1) % 2) as 0 | 1;
        waveQueue.push({
          delay: i === 0 ? 0 : 2.1,
          units: [
            { archetype: 'rusher', street: sA },
            { archetype: 'rusher', street: sB },
            { archetype: 'rusher', street: 2 }
          ]
        });
      }
      showWaveBanner('WAVE 1 · THE FIRST SWARM');
      break;
    }
    case 2: {
      for (let i = 0; i < 5; i++) {
        const sA = (i % 3) as 0 | 1 | 2;
        const sB = ((i + 1) % 3) as 0 | 1 | 2;
        const batch: WaveUnitSpec[] = [
          { archetype: 'rusher', street: sA },
          { archetype: 'rusher', street: sB },
          { archetype: 'rusher', street: ((i + 2) % 3) as 0 | 1 | 2 }
        ];
        if (i === 1 || i === 3) {
          batch.push({ archetype: 'trooper', street: sA });
        }
        waveQueue.push({
          delay: i === 0 ? 0 : 2.2,
          units: batch
        });
      }
      showWaveBanner('WAVE 2 · ESCALATED PRESSURE');
      break;
    }
    case 3: {
      waveQueue.push({
        delay: 0,
        units: [
          { archetype: 'shield', street: 0 },
          { archetype: 'rusher', street: 1 }
        ]
      });
      waveQueue.push({ delay: 1.5, units: [{ archetype: 'rusher', street: 2 }] });
      waveQueue.push({ delay: 1.5, units: [{ archetype: 'rusher', street: 0 }] });
      waveQueue.push({
        delay: 1.5,
        units: [
          { archetype: 'rusher', street: 1 },
          { archetype: 'rusher', street: 2 }
        ]
      });
      waveQueue.push({
        delay: 1.5,
        units: [
          { archetype: 'rusher', street: 0 },
          { archetype: 'rusher', street: 1 }
        ]
      });
      waveQueue.push({
        delay: 1.5,
        units: [
          { archetype: 'rusher', street: 2 },
          { archetype: 'rusher', street: 0 }
        ]
      });
      waveQueue.push({
        delay: 1.5,
        units: [
          { archetype: 'shield', street: 1 },
          { archetype: 'rusher', street: 0 },
          { archetype: 'rusher', street: 2 }
        ]
      });
      waveQueue.push({
        delay: 1.5,
        units: [
          { archetype: 'rusher', street: 1 },
          { archetype: 'rusher', street: 2 }
        ]
      });
      waveQueue.push({ delay: 1.5, units: [{ archetype: 'rusher', street: 0 }] });
      waveQueue.push({ delay: 1.5, units: [{ archetype: 'rusher', street: 1 }] });
      waveQueue.push({ delay: 1.5, units: [{ archetype: 'rusher', street: 2 }] });
      showWaveBanner('WAVE 3 · ENTER THE RIOT SHIELDS');
      break;
    }
    case 4: {
      waveQueue.push({
        delay: 0,
        units: [
          { archetype: 'shield', street: 0 },
          { archetype: 'shield', street: 1 },
          { archetype: 'heavy', street: 2 }
        ]
      });
      waveQueue.push({
        delay: 4.0,
        units: [{ archetype: 'shield', street: 0 }]
      });
      showWaveBanner('WAVE 4 · THE HEAVY SUPPRESSOR');
      break;
    }

    // ── ACT 2 (Waves 5–8 · Urban Firefight) ────────────────────────────────────────────
    case 5: {
      // Trooper squads using cover & suppression alongside Rusher pressure
      waveQueue.push({
        delay: 0,
        units: [
          { archetype: 'trooper', street: 0 },
          { archetype: 'trooper', street: 1 },
          { archetype: 'rusher', street: 0 },
          { archetype: 'rusher', street: 2 }
        ]
      });
      waveQueue.push({
        delay: 2.2,
        units: [
          { archetype: 'trooper', street: 0 },
          { archetype: 'trooper', street: 2 },
          { archetype: 'rusher', street: 1 },
          { archetype: 'rusher', street: 1 }
        ]
      });
      waveQueue.push({
        delay: 2.4,
        units: [
          { archetype: 'trooper', street: 1 },
          { archetype: 'trooper', street: 2 },
          { archetype: 'rusher', street: 0 },
          { archetype: 'rusher', street: 2 }
        ]
      });
      waveQueue.push({
        delay: 2.4,
        units: [
          { archetype: 'trooper', street: 0 },
          { archetype: 'trooper', street: 1 },
          { archetype: 'rusher', street: 0 },
          { archetype: 'rusher', street: 1 },
          { archetype: 'rusher', street: 2 },
          { archetype: 'rusher', street: 2 }
        ]
      });
      showWaveBanner('ACT II · WAVE 5 · URBAN FIREFIGHT');
      break;
    }
    case 6: {
      // Grenadiers flushing cover, supported by Shields & Troopers
      waveQueue.push({
        delay: 0,
        units: [
          { archetype: 'shield', street: 0 },
          { archetype: 'trooper', street: 0 },
          { archetype: 'trooper', street: 1 },
          { archetype: 'grenadier', street: 1 }
        ]
      });
      waveQueue.push({
        delay: 3.0,
        units: [
          { archetype: 'shield', street: 1 },
          { archetype: 'trooper', street: 2 },
          { archetype: 'trooper', street: 2 },
          { archetype: 'grenadier', street: 2 }
        ]
      });
      waveQueue.push({
        delay: 3.4,
        units: [
          { archetype: 'trooper', street: 0 },
          { archetype: 'trooper', street: 1 },
          { archetype: 'grenadier', street: 0 }
        ]
      });
      showWaveBanner('WAVE 6 · FLUSH OUT');
      break;
    }
    case 7: {
      // Event: Timed Echo Drop crate + Rushers & Troopers from all 3 streets
      supplyCrateDelay = 6.0;
      waveQueue.push({
        delay: 0,
        units: [
          { archetype: 'trooper', street: 0 },
          { archetype: 'trooper', street: 1 },
          { archetype: 'rusher', street: 2 },
          { archetype: 'rusher', street: 0 }
        ]
      });
      waveQueue.push({
        delay: 2.4,
        units: [
          { archetype: 'rusher', street: 0 },
          { archetype: 'rusher', street: 1 },
          { archetype: 'rusher', street: 2 },
          { archetype: 'trooper', street: 2 }
        ]
      });
      waveQueue.push({
        delay: 2.8,
        units: [
          { archetype: 'trooper', street: 0 },
          { archetype: 'trooper', street: 1 },
          { archetype: 'rusher', street: 1 },
          { archetype: 'rusher', street: 2 },
          { archetype: 'rusher', street: 0 }
        ]
      });
      waveQueue.push({
        delay: 3.0,
        units: [
          { archetype: 'trooper', street: 0 },
          { archetype: 'trooper', street: 1 },
          { archetype: 'trooper', street: 2 },
          { archetype: 'rusher', street: 0 },
          { archetype: 'rusher', street: 1 },
          { archetype: 'rusher', street: 2 },
          { archetype: 'rusher', street: 1 }
        ]
      });
      showWaveBanner('WAVE 7 · TIMED ECHO DROP');
      break;
    }
    case 8: {
      // BOSS #1 · TARANAS
      waveQueue.push({
        delay: 0,
        units: [
          { archetype: 'shield', street: 1, bossKind: 'taranas' },
          { archetype: 'rusher', street: 0 },
          { archetype: 'rusher', street: 2 }
        ]
      });
      showWaveBanner('BOSS · WAVE 8 · TARANAS', 4.0);
      break;
    }

    // ── ACT 3 (Waves 9–12 · Tactical Shift) ────────────────────────────────────────────
    case 9: {
      // Pincer: Shield + Trooper front from Vokiečių & Didžioji while Rushers flank Stiklių alley
      waveQueue.push({
        delay: 0,
        units: [
          { archetype: 'shield', street: 0 },
          { archetype: 'trooper', street: 0 },
          { archetype: 'trooper', street: 0 },
          { archetype: 'shield', street: 1 },
          { archetype: 'trooper', street: 1 },
          { archetype: 'trooper', street: 1 }
        ]
      });
      waveQueue.push({
        delay: 1.8,
        units: [
          { archetype: 'rusher', street: 2 },
          { archetype: 'rusher', street: 2 },
          { archetype: 'rusher', street: 2 },
          { archetype: 'rusher', street: 2 }
        ]
      });
      waveQueue.push({
        delay: 2.6,
        units: [
          { archetype: 'shield', street: 0 },
          { archetype: 'trooper', street: 0 },
          { archetype: 'trooper', street: 1 },
          { archetype: 'rusher', street: 2 },
          { archetype: 'rusher', street: 2 },
          { archetype: 'rusher', street: 2 },
          { archetype: 'rusher', street: 2 }
        ]
      });
      waveQueue.push({
        delay: 2.8,
        units: [
          { archetype: 'trooper', street: 0 },
          { archetype: 'trooper', street: 1 },
          { archetype: 'rusher', street: 2 },
          { archetype: 'rusher', street: 2 },
          { archetype: 'rusher', street: 2 },
          { archetype: 'rusher', street: 2 }
        ]
      });
      showWaveBanner('ACT III · WAVE 9 · PINCER MANEUVER');
      break;
    }
    case 10: {
      // Artillery: 3-4 Grenadiers behind Shield blockers
      if (Math.random() < 0.3) {
        supplyCrateDelay = 8.0;
      }
      waveQueue.push({
        delay: 0,
        units: [
          { archetype: 'shield', street: 0 },
          { archetype: 'shield', street: 1 },
          { archetype: 'grenadier', street: 0 },
          { archetype: 'grenadier', street: 1 },
          { archetype: 'trooper', street: 2 }
        ]
      });
      waveQueue.push({
        delay: 3.4,
        units: [
          { archetype: 'shield', street: 2 },
          { archetype: 'grenadier', street: 2 },
          { archetype: 'grenadier', street: 0 },
          { archetype: 'trooper', street: 0 },
          { archetype: 'trooper', street: 1 },
          { archetype: 'trooper', street: 1 }
        ]
      });
      showWaveBanner('WAVE 10 · ARTILLERY BARRAGE');
      break;
    }
    case 11: {
      // Elite Pairs: 3 coordinated Shield + Heavy pairs (zero Rushers)
      waveQueue.push({
        delay: 0,
        units: [
          { archetype: 'shield', street: 0 },
          { archetype: 'heavy', street: 0 }
        ]
      });
      waveQueue.push({
        delay: 2.6,
        units: [
          { archetype: 'shield', street: 1 },
          { archetype: 'heavy', street: 1 }
        ]
      });
      waveQueue.push({
        delay: 3.4,
        units: [
          { archetype: 'shield', street: 2 },
          { archetype: 'heavy', street: 2 }
        ]
      });
      showWaveBanner('WAVE 11 · ELITE PAIRS');
      break;
    }
    case 12: {
      // MINI-BOSS · DVYNIAI (Linked Twin Heavy + Twin Grenadier)
      waveQueue.push({
        delay: 0,
        units: [
          { archetype: 'heavy', street: 0, bossKind: 'twin_heavy' },
          { archetype: 'grenadier', street: 1, bossKind: 'twin_grenadier' }
        ]
      });
      waveQueue.push({
        delay: 5.0,
        units: [
          { archetype: 'trooper', street: 2 },
          { archetype: 'trooper', street: 0 }
        ]
      });
      showWaveBanner('MINI-BOSS · WAVE 12 · DVYNIAI', 4.0);
      break;
    }

    // ── ACT 4 (Waves 13–16 · Shattered Square) ─────────────────────────────────────────
    case 13: {
      // Swarm: 34 Rushers backed by Trooper sharpshooters
      for (let i = 0; i < 6; i++) {
        const batch: WaveUnitSpec[] = [
          { archetype: 'rusher', street: 0 },
          { archetype: 'rusher', street: 1 },
          { archetype: 'rusher', street: 2 },
          { archetype: 'rusher', street: (i % 3) as 0 | 1 | 2 },
          { archetype: 'rusher', street: ((i + 1) % 3) as 0 | 1 | 2 }
        ];
        if (i === 5) {
          batch.push(
            { archetype: 'rusher', street: 0 },
            { archetype: 'rusher', street: 1 },
            { archetype: 'rusher', street: 2 },
            { archetype: 'rusher', street: 2 }
          );
        }
        if (i % 2 === 1) {
          batch.push({ archetype: 'trooper', street: ((i + 2) % 3) as 0 | 1 | 2 });
        }
        if (i === 4) {
          batch.push({ archetype: 'trooper', street: 0 });
        }
        waveQueue.push({
          delay: i === 0 ? 0 : 1.7,
          units: batch
        });
      }
      showWaveBanner('ACT IV · WAVE 13 · SHATTERED SWARM');
      break;
    }
    case 14: {
      // Crossfire: 2 Heavies on opposite streets + Troopers + marked Squad Leader
      if (Math.random() < 0.3) {
        supplyCrateDelay = 8.0;
      }
      waveQueue.push({
        delay: 0,
        units: [
          { archetype: 'heavy', street: 0 },
          { archetype: 'heavy', street: 1 },
          { archetype: 'trooper', street: 2, isSquadLeader: true },
          { archetype: 'trooper', street: 0 },
          { archetype: 'trooper', street: 1 }
        ]
      });
      waveQueue.push({
        delay: 3.4,
        units: [
          { archetype: 'trooper', street: 0 },
          { archetype: 'trooper', street: 1 },
          { archetype: 'trooper', street: 2 },
          { archetype: 'trooper', street: 2 }
        ]
      });
      showWaveBanner('WAVE 14 · CROSSFIRE · SQUAD LEADER');
      break;
    }
    case 15: {
      // The Wall: 4 Shields advancing abreast with 2 Heavies & 2 Grenadiers behind
      waveQueue.push({
        delay: 0,
        units: [
          { archetype: 'shield', street: 0 },
          { archetype: 'shield', street: 0 },
          { archetype: 'shield', street: 1 },
          { archetype: 'shield', street: 1 }
        ]
      });
      waveQueue.push({
        delay: 1.6,
        units: [
          { archetype: 'heavy', street: 0 },
          { archetype: 'heavy', street: 1 },
          { archetype: 'grenadier', street: 0 },
          { archetype: 'grenadier', street: 1 }
        ]
      });
      showWaveBanner('WAVE 15 · THE WALL');
      break;
    }
    case 16: {
      // BOSS #2 · PIROTECHNIKAS
      waveQueue.push({
        delay: 0,
        units: [
          { archetype: 'grenadier', street: 1, bossKind: 'pirotechnikas' },
          { archetype: 'trooper', street: 0 },
          { archetype: 'trooper', street: 2 }
        ]
      });
      showWaveBanner('BOSS · WAVE 16 · PIROTECHNIKAS', 4.0);
      break;
    }

    // ── ACT 5 (Waves 17–20 · Final Assault) ────────────────────────────────────────────
    case 17: {
      // Intense combined-arms assault using all 5 archetypes from all 3 streets
      waveQueue.push({
        delay: 0,
        units: [
          { archetype: 'shield', street: 0 },
          { archetype: 'heavy', street: 1 },
          { archetype: 'grenadier', street: 2 },
          { archetype: 'trooper', street: 0 },
          { archetype: 'rusher', street: 2 },
          { archetype: 'rusher', street: 2 }
        ]
      });
      waveQueue.push({
        delay: 2.6,
        units: [
          { archetype: 'shield', street: 1 },
          { archetype: 'trooper', street: 1 },
          { archetype: 'trooper', street: 2 },
          { archetype: 'rusher', street: 0 },
          { archetype: 'rusher', street: 0 },
          { archetype: 'rusher', street: 1 }
        ]
      });
      waveQueue.push({
        delay: 3.2,
        units: [
          { archetype: 'shield', street: 2 },
          { archetype: 'heavy', street: 0 },
          { archetype: 'grenadier', street: 1 },
          { archetype: 'trooper', street: 2 },
          { archetype: 'rusher', street: 0 },
          { archetype: 'rusher', street: 1 }
        ]
      });
      showWaveBanner('ACT V · WAVE 17 · COMBINED ASSAULT');
      break;
    }
    case 18: {
      // Event: Relentless — 3 fast micro-waves triggered immediately at <= 3 living hostiles
      relentlessStage = 1;
      waveQueue.push({
        delay: 0,
        units: [
          { archetype: 'shield', street: 0 },
          { archetype: 'trooper', street: 1 },
          { archetype: 'trooper', street: 2 },
          { archetype: 'rusher', street: 0 },
          { archetype: 'rusher', street: 1 },
          { archetype: 'rusher', street: 2 },
          { archetype: 'rusher', street: 2 }
        ]
      });
      relentlessSubWaves.push(
        [
          {
            delay: 0,
            units: [
              { archetype: 'shield', street: 1 },
              { archetype: 'grenadier', street: 0 },
              { archetype: 'trooper', street: 0 },
              { archetype: 'trooper', street: 2 },
              { archetype: 'rusher', street: 1 },
              { archetype: 'rusher', street: 2 },
              { archetype: 'rusher', street: 0 },
              { archetype: 'rusher', street: 2 }
            ]
          }
        ],
        [
          {
            delay: 0,
            units: [
              { archetype: 'shield', street: 0 },
              { archetype: 'shield', street: 1 },
              { archetype: 'heavy', street: 2 },
              { archetype: 'grenadier', street: 1 },
              { archetype: 'rusher', street: 0 },
              { archetype: 'rusher', street: 1 },
              { archetype: 'rusher', street: 2 },
              { archetype: 'rusher', street: 0 }
            ]
          }
        ]
      );
      showWaveBanner('WAVE 18 · RELENTLESS (1/3)');
      break;
    }
    case 19: {
      // Honor Guard: Pure elites (4 Shields, 3 Heavies, 2 Grenadiers)
      waveQueue.push({
        delay: 0,
        units: [
          { archetype: 'shield', street: 0 },
          { archetype: 'shield', street: 1 },
          { archetype: 'heavy', street: 0 },
          { archetype: 'grenadier', street: 2 }
        ]
      });
      waveQueue.push({
        delay: 3.4,
        units: [
          { archetype: 'shield', street: 1 },
          { archetype: 'shield', street: 2 },
          { archetype: 'heavy', street: 1 },
          { archetype: 'heavy', street: 2 },
          { archetype: 'grenadier', street: 0 }
        ]
      });
      showWaveBanner('WAVE 19 · HONOR GUARD');
      break;
    }
    case 20:
    default: {
      // FINAL BOSS · ROTUŠĖS BUDELIS
      waveQueue.push({
        delay: 0,
        units: [
          { archetype: 'heavy', street: 1, bossKind: 'budelis' },
          { archetype: 'shield', street: 0 },
          { archetype: 'shield', street: 2 }
        ]
      });
      showWaveBanner('FINAL BOSS · WAVE 20 · ROTUŠĖS BUDELIS', 4.5);
      break;
    }
  }

  wavePendingSpawns = countWavePendingSpawns();
  waveSpawnTimer = waveQueue.length > 0 ? waveQueue[0].delay : 0;
  stepWaveSpawner(0);
}

function loadLocation(
  location: LocationId,
  options: { seed?: number; startCombat?: boolean; clearRunEchoes?: boolean } = {}
): void {
  cancelExecutionSequence();
  const seed = options.seed ?? currentSeed;
  const startCombat = options.startCombat ?? false;
  const clearRunEchoes = options.clearRunEchoes ?? false;

  if (builtWorld) {
    pixelRenderer.scene.remove(builtWorld.group);
    builtWorld.dispose();
  }
  if (enemyMgr) {
    enemyMgr.clearCallouts();
    pixelRenderer.scene.remove(enemyMgr.group);
    enemyMgr.dispose();
  }
  hideAllCallouts();
  latestHubCallouts = [];
  clearGroundEchoes();
  clearSupplyCrate();
  echoToastEl.classList.add('hidden');
  echoToastTimer = 0;
  invFeedbackMsg = '';
  fx.clearPersistentClutter();

  currentLocation = location;
  gameRootEl.classList.toggle('in-hub', location === 'HUB');
  hudHintsEl.textContent =
    location === 'HUB'
      ? 'WASD Move · Space Dash · E Interact · I Echo Vault / Inventory · J Settings'
      : 'WASD Judėti · SPACE Dash · E Veiksmas/Finisher · F Stūmimas · RMB Granata · 1/2 Ginklas · I Inventorius';

  const grid = location === 'HUB' ? generateTownHallHub(seed) : generateWorld(seed, settings.arenaSize);
  builtWorld = buildWorldScene(grid, settings);
  pixelRenderer.scene.add(builtWorld.group);
  pixelRenderer.applyAtmosphere(builtWorld.grid.atmosphere, location === 'HUB');
  fx.setWeatherAtmosphere(builtWorld.grid.atmosphere, location === 'HUB');

  enemyMgr = new EnemyManager([]);
  enemyMgr.setCallbacks({
    onEnemyKilled: (enemy: EnemyUnit) => {
      if (currentLocation !== 'SQUARE') return;
      const isEliteUnit =
        enemy.archetype === 'shield' ||
        enemy.archetype === 'heavy' ||
        enemy.archetype === 'grenadier';
      const distToPlayer = Math.hypot(enemy.x - player.x, enemy.z - player.z);
      const autoPull = distToPlayer <= 4.2;
      if (enemy.bossKind) {
        for (let sx = 0; sx < 6; sx++) {
          spawnXpShard(enemy.x, enemy.z, 26, true, true);
        }
      } else if (isEliteUnit) {
        spawnXpShard(enemy.x, enemy.z, 34, true, autoPull);
      } else {
        spawnXpShard(enemy.x, enemy.z, 13, false, autoPull);
      }
      const streakMul = 1 + continueStreak * 0.25;
      if (enemy.bossKind) {
        if (enemy.bossKind === 'twin_heavy' || enemy.bossKind === 'twin_grenadier') {
          spawnGroundEchoAt(enemy.x, enemy.z, false);
        } else {
          spawnGroundEchoAt(enemy.x, enemy.z, true);
          spawnGroundEchoAt(enemy.x, enemy.z, true);
          showEchoToast('BOSS SLAIN · 2 ECHOES DROPPED!', 3.0);
        }
        return;
      }
      const isElite =
        enemy.archetype === 'shield' ||
        enemy.archetype === 'heavy' ||
        enemy.archetype === 'grenadier';
      if (!isElite) return;
      const chance = Math.min(0.28, 0.1 * streakMul);
      if (Math.random() < chance) {
        spawnGroundEchoAt(enemy.x, enemy.z, false);
      }
    },
    onBossSummon: (
      _boss: EnemyUnit,
      units: Array<{ archetype: EnemyArchetype; count: number }>,
      bannerText?: string
    ) => {
      if (currentLocation !== 'SQUARE') return;
      const specs: WaveUnitSpec[] = [];
      let cursor = 0;
      for (let u = 0; u < units.length; u++) {
        const entry = units[u];
        for (let c = 0; c < entry.count; c++) {
          specs.push({
            archetype: entry.archetype,
            street: (cursor++ % 3) as 0 | 1 | 2
          });
        }
      }
      if (specs.length > 0) {
        spawnUnitBatch(specs);
      }
      if (bannerText) {
        showWaveBanner(bannerText, 3.0);
      }
    },
    onBossBanner: (text: string, duration?: number) => {
      if (currentLocation === 'SQUARE') {
        showWaveBanner(text, duration ?? 3.2);
      }
    }
  });
  pixelRenderer.scene.add(enemyMgr.group);

  if (!player) {
    player = new PlayerController(
      grid.playerSpawn.x,
      grid.playerSpawn.z,
      grid.playerSpawn.yaw,
      settings,
      scarConfig
    );
    pixelRenderer.scene.add(player.root);
    playerMaxHp = Math.max(1, player.hp);
    if (!loadedInitialSave) {
      loadedInitialSave = true;
      const saved = loadPlayerSave();
      if (saved) {
        player.importSaveData(saved, settings);
      }
    }
  } else {
    player.resetForNewMap(
      grid.playerSpawn.x,
      grid.playerSpawn.z,
      grid.playerSpawn.yaw,
      settings,
      clearRunEchoes
    );
    player.hp = playerMaxHp;
  }

  currentWave = 1;
  betweenWaveTimer = 0;
  lastIntermissionSec = -1;
  waveQueue = [];
  waveSpawnTimer = 0;
  wavePendingSpawns = 0;
  relentlessSubWaves = [];
  relentlessStage = 0;
  sandboxWaveHold = false;
  hitMarkerTimer = 0;
  reticleGoldFlashTimer = 0;
  hitstopTimer = 0;
  if (location === 'SQUARE' && startCombat) {
    runTimeSeconds = 0;
    runKills = 0;
    runExecutions = 0;
    wavesCleared = 0;
    continueStreak = 0;
  }

  enemyMgr.setCurrentWave(currentWave);
  pixelRenderer.snapFocus(player.x, player.z);
  flowFieldAccum = 0;
  if (location === 'SQUARE') {
    builtWorld.spatialHash.updateFlowField(player.x, player.z);
  }
  if (location === 'SQUARE' && startCombat) {
    if (clearRunEchoes) {
      resetRunDirector();
    } else {
      clearXpShards();
      clearExpeditionObjects();
    }
    playerMaxHp = player.maxHp;
    populateExpeditionZone();
  } else {
    clearXpShards();
    clearExpeditionObjects();
    minimapWrap.style.display = 'none';
    levelUpOpen = false;
    levelUpOverlayEl.style.display = 'none';
    waveBannerEl.classList.add('hidden');
    waveBannerTimer = 0;
  }

  damageVignetteOpacity = 0;
  lastVignetteOpacity = 0;
  lastVignetteHpKey = -1;
  syncVignetteTheme(1);
  damageVignetteEl.style.opacity = '0';
  endScreenOverlayEl.classList.add('hidden');
  checkpointOverlayEl.classList.add('hidden');
  if (inventoryOpen) {
    renderInventoryUI();
  }
}

loadLocation('HUB', { seed: currentSeed, startCombat: false, clearRunEchoes: true });

function regenerateMap(startCombat = true): void {
  advanceWorldSeed();
  persistPlayerProgress();
  loadLocation(currentLocation, {
    seed: currentSeed,
    startCombat: currentLocation === 'SQUARE' && startCombat,
    clearRunEchoes: false
  });
  showEchoToast(`WORLD SHIFTED · ${ATMOSPHERE_LABELS[builtWorld.grid.atmosphere]}`, 2.6);
}

const settingsUI = new SettingsUI(settings, scarConfig, {
  onSettingChanged: (key, needsRegen) => {
    if (key === 'dirtGrassDensity') {
      builtWorld.updateGrassDensity(settings.dirtGrassDensity);
    } else if (key === 'renderHeight') {
      pixelRenderer.setRenderHeight(settings.renderHeight);
    } else if (key === 'rusherHp') {
      enemyMgr.syncRusherHp(settings.rusherHp);
    } else if (needsRegen && currentLocation === 'SQUARE') {
      loadLocation('SQUARE', {
        seed: currentSeed,
        startCombat: gameState === 'PLAYING' || gameState === 'PAUSED',
        clearRunEchoes: false
      });
    }
  },
  onTuningChanged: () => {
    player.syncAmmoCaps(settings);
    if (inventoryOpen) {
      renderInventoryUI();
    }
    updateHudAndReticle();
    exposeDebugState();
  },
  onRegenerateMap: () => {
    regenerateMap(gameState === 'PLAYING' || gameState === 'PAUSED');
  },
  onReset: () => {
    builtWorld.updateGrassDensity(settings.dirtGrassDensity);
    pixelRenderer.setRenderHeight(settings.renderHeight);
    loadLocation(currentLocation, {
      seed: currentSeed,
      startCombat: currentLocation === 'SQUARE' && (gameState === 'PLAYING' || gameState === 'PAUSED'),
      clearRunEchoes: false
    });

  },
  onSandboxSpawn: (archetype, count) => {
    if (currentLocation !== 'SQUARE') {
      showEchoToast('SANDBOX COMBAT TOOLS AVAILABLE IN ROTUŠĖS AIKŠTĖ', 2.2);
      return;
    }
    const units: WaveUnitSpec[] = [];
    for (let i = 0; i < count; i++) {
      units.push({
        archetype,
        street: (sandboxStreetCursor++ % 3) as 0 | 1 | 2
      });
    }
    betweenWaveTimer = 0;
    lastIntermissionSec = -1;
    spawnUnitBatch(units);
    updateHudAndReticle();
    exposeDebugState();
  },
  onSandboxNextWave: () => {
    if (currentLocation !== 'SQUARE') {
      showEchoToast('WAVE CONTROLS AVAILABLE IN ROTUŠĖS AIKŠTĖ', 2.2);
      return;
    }
    cancelExecutionSequence();
    hitstopTimer = 0;
    enemyMgr.clearAllLiving();
    waveQueue = [];
    waveSpawnTimer = 0;
    wavePendingSpawns = 0;
    relentlessSubWaves = [];
    relentlessStage = 0;
    clearSupplyCrate();
    betweenWaveTimer = 0;
    lastIntermissionSec = -1;
    checkpointOverlayEl.classList.add('hidden');
    endScreenOverlayEl.classList.add('hidden');
    if (gameState === 'GAME_OVER' || gameState === 'CHECKPOINT' || gameState === 'VICTORY') {
      gameState = settingsUI.isOpen || inventoryOpen ? 'PAUSED' : 'PLAYING';
      syncOverlayUi();
    }
    const nextWave = currentWave >= TOTAL_WAVES ? 1 : currentWave + 1;
    wavesCleared = nextWave === 1 ? 0 : Math.max(wavesCleared, currentWave);
    startWave(nextWave);
    updateHudAndReticle();
    exposeDebugState();
  },
  onSandboxClearAll: () => {
    if (currentLocation !== 'SQUARE') {
      showEchoToast('SANDBOX COMBAT TOOLS AVAILABLE IN ROTUŠĖS AIKŠTĖ', 2.2);
      return;
    }
    cancelExecutionSequence();
    hitstopTimer = 0;
    enemyMgr.clearAllLiving();
    waveQueue = [];
    waveSpawnTimer = 0;
    wavePendingSpawns = 0;
    relentlessSubWaves = [];
    relentlessStage = 0;
    clearSupplyCrate();
    betweenWaveTimer = 0;
    lastIntermissionSec = -1;
    sandboxWaveHold = true;
    showWaveBanner('ARENA CLEARED · SANDBOX READY', 2.4);
    updateHudAndReticle();
    exposeDebugState();
  },
  onSandboxHeal: () => {
    player.hp = playerMaxHp;
    player.contestedHp = 0;
    player.contestedDecayDelay = 0;
    player.suppression = 0;
    player.suppressionHoldTimer = 0;
    damageVignetteOpacity = 0;
    lastVignetteOpacity = -1;
    lastVignetteHpKey = -1;
    damageVignetteEl.style.opacity = '0';
    endScreenOverlayEl.classList.add('hidden');
    checkpointOverlayEl.classList.add('hidden');
    if (gameState === 'GAME_OVER' || gameState === 'CHECKPOINT' || gameState === 'VICTORY') {
      gameState = settingsUI.isOpen || inventoryOpen ? 'PAUSED' : 'PLAYING';
      syncOverlayUi();
    }
    updateHudAndReticle();
    exposeDebugState();
  },
  onSandboxSpawnEcho: () => {
    if (currentLocation !== 'SQUARE') {
      showEchoToast('ECHO DROPS AVAILABLE IN ROTUŠĖS AIKŠTĖ', 2.2);
      return;
    }
    spawnRandomEchoNearPlayer();
  },
  onResetEverything: () => {
    cancelExecutionSequence();
    hitstopTimer = 0;
    clearPlayerSave();
    player.resetAllProgression(settings);
    keys.clear();
    leftMouseDown = false;
    inventoryOpen = false;
    runTimeSeconds = 0;
    runKills = 0;
    runExecutions = 0;
    wavesCleared = 0;
    continueStreak = 0;
    relentlessSubWaves = [];
    relentlessStage = 0;
    clearSupplyCrate();
    gameState = 'PLAYING';
    loadLocation('HUB', { seed: currentSeed, startCombat: false, clearRunEchoes: true });
    syncOverlayUi();
    updateHudAndReticle();
    showEchoToast('NEW GAME · ALL PROGRESS RESET', 3.0);
    debugStateAccum = 0;
    exposeDebugState();
  }
});

// Live Visuals & Lighting Sliders injected directly into the J Engine Tuning panel (saved in localStorage)
const VISUAL_STORAGE_KEY = 'vilnius_visual_overrides_v1';
function loadVisualOverrides(): VisualOverrides {
  try {
    const raw = localStorage.getItem(VISUAL_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_VISUAL_OVERRIDES };
    const parsed = JSON.parse(raw) as Partial<VisualOverrides>;
    return {
      brightness: typeof parsed.brightness === 'number' ? parsed.brightness : DEFAULT_VISUAL_OVERRIDES.brightness,
      ambient: typeof parsed.ambient === 'number' ? parsed.ambient : DEFAULT_VISUAL_OVERRIDES.ambient,
      contrast: typeof parsed.contrast === 'number' ? parsed.contrast : DEFAULT_VISUAL_OVERRIDES.contrast,
      saturation: typeof parsed.saturation === 'number' ? parsed.saturation : DEFAULT_VISUAL_OVERRIDES.saturation,
      shadows: typeof parsed.shadows === 'boolean' ? parsed.shadows : DEFAULT_VISUAL_OVERRIDES.shadows
    };
  } catch {
    return { ...DEFAULT_VISUAL_OVERRIDES };
  }
}

const visualOverrides: VisualOverrides = loadVisualOverrides();
pixelRenderer.setVisualOverrides(visualOverrides);

function saveVisualOverrides(): void {
  try {
    localStorage.setItem(VISUAL_STORAGE_KEY, JSON.stringify(visualOverrides));
  } catch {
    // ignore storage errors
  }
}

(function mountVisualSlidersInSettingsPanel(): void {
  const findSettingsPanel = (): HTMLElement | null => {
    const direct =
      document.getElementById('settings-panel') ||
      document.getElementById('settings-drawer') ||
      document.getElementById('tuning-panel');
    if (direct) return direct;
    const allEls = document.querySelectorAll<HTMLElement>('div, aside, section');
    for (let i = 0; i < allEls.length; i++) {
      const el = allEls[i];
      if (el.childElementCount >= 2 && el.textContent && el.textContent.includes('ENGINE TUNING')) {
        if (el.querySelector('input[type="range"]')) {
          return el;
        }
      }
    }
    const anyRange = document.querySelector<HTMLElement>('input[type="range"]');
    return anyRange ? (anyRange.closest('aside, section, div') as HTMLElement | null) : null;
  };

  const panel = findSettingsPanel();
  if (!panel) return;

  const box = document.createElement('div');
  box.id = 'visual-lighting-controls';
  box.style.cssText =
    'margin:8px 12px;padding:9px 11px;border:1px solid rgba(130,175,230,0.35);' +
    'border-radius:6px;background:rgba(12,20,34,0.82);font-family:inherit;flex-shrink:0;';

  const hdr = document.createElement('div');
  hdr.style.cssText =
    'display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;' +
    'font-size:11px;font-weight:700;letter-spacing:0.08em;color:#a8cef5;text-transform:uppercase;';
  const title = document.createElement('span');
  title.textContent = 'Visuals & Lighting';
  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.textContent = 'Reset';
  resetBtn.style.cssText =
    'background:rgba(255,255,255,0.08);color:#d7e5f5;border:1px solid rgba(255,255,255,0.2);' +
    'border-radius:4px;padding:2px 8px;font-size:10px;cursor:pointer;';
  hdr.append(title, resetBtn);
  box.appendChild(hdr);

  const updaters: Array<() => void> = [];

  const addSlider = (
    label: string,
    key: 'brightness' | 'ambient' | 'contrast' | 'saturation',
    min: number,
    max: number,
    step: number
  ) => {
    const row = document.createElement('div');
    row.style.cssText = 'margin-bottom:5px;';
    const top = document.createElement('div');
    top.style.cssText = 'display:flex;justify-content:space-between;font-size:11px;color:#d8e2ec;margin-bottom:2px;';
    const lbl = document.createElement('span');
    lbl.textContent = label;
    const valEl = document.createElement('span');
    valEl.style.color = '#8bc2ff';
    top.append(lbl, valEl);

    const inp = document.createElement('input');
    inp.type = 'range';
    inp.min = String(min);
    inp.max = String(max);
    inp.step = String(step);
    inp.value = String(visualOverrides[key]);
    inp.style.cssText = 'width:100%;accent-color:#e8a848;cursor:pointer;';

    const sync = () => {
      inp.value = String(visualOverrides[key]);
      valEl.textContent = visualOverrides[key].toFixed(2);
    };
    sync();
    updaters.push(sync);

    inp.addEventListener('input', () => {
      visualOverrides[key] = parseFloat(inp.value);
      valEl.textContent = visualOverrides[key].toFixed(2);
      pixelRenderer.setVisualOverrides(visualOverrides);
      saveVisualOverrides();
    });

    row.append(top, inp);
    box.appendChild(row);
  };

  addSlider('Brightness (Šviesumas)', 'brightness', 0.6, 2.2, 0.02);
  addSlider('Ambient Fill (Šešėlių šviesumas)', 'ambient', 0.5, 2.2, 0.05);
  addSlider('Contrast (Kontrastas)', 'contrast', 0.8, 1.5, 0.02);
  addSlider('Saturation (Spalvų sodrumas)', 'saturation', 0.0, 1.8, 0.04);

  const shadowRow = document.createElement('label');
  shadowRow.style.cssText =
    'display:flex;align-items:center;gap:8px;font-size:11px;color:#d8e2ec;cursor:pointer;margin-top:4px;';
  const shadowCb = document.createElement('input');
  shadowCb.type = 'checkbox';
  shadowCb.checked = visualOverrides.shadows;
  const shadowTxt = document.createElement('span');
  shadowTxt.textContent = 'Real-Time Shadows (Tikri šešėliai)';
  shadowRow.append(shadowCb, shadowTxt);
  box.appendChild(shadowRow);

  updaters.push(() => {
    shadowCb.checked = visualOverrides.shadows;
  });

  shadowCb.addEventListener('change', () => {
    visualOverrides.shadows = shadowCb.checked;
    pixelRenderer.setVisualOverrides(visualOverrides);
    saveVisualOverrides();
  });

  resetBtn.addEventListener('click', () => {
    Object.assign(visualOverrides, DEFAULT_VISUAL_OVERRIDES);
    for (let i = 0; i < updaters.length; i++) updaters[i]();
    pixelRenderer.setVisualOverrides(visualOverrides);
    saveVisualOverrides();
  });

  // Insert directly into the panel (outside tab-rebuilt body so switching tabs keeps it visible)
  panel.appendChild(box);
})();


// Input tracking
const keys = new Set<string>();
let mouseScreenX = window.innerWidth * 0.56;
let mouseScreenY = window.innerHeight * 0.44;
let leftMouseDown = false;
const aimWorld = { x: player.x, z: player.z + 6 };

function getMoveInput(): { moveX: number; moveZ: number } {
  let inUp = 0;
  let inRight = 0;
  if (gameState === 'PLAYING') {
    if (keys.has('KeyW') || keys.has('ArrowUp')) inUp += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) inUp -= 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) inRight -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) inRight += 1;
  }
  // Dynamically align WASD to the active camera angle so controls never desync
  const camBack = pixelRenderer.getCamForwardXZ();
  const len = Math.hypot(camBack.x, camBack.z) || 1;
  const bx = camBack.x / len;
  const bz = camBack.z / len;
  const moveX = inRight * bz - inUp * bx;
  const moveZ = -inRight * bx - inUp * bz;
  return { moveX, moveZ };
}

// FPS & HUD update helpers
let lastTime = performance.now();
let fpsAccum = 0;
let fpsFrames = 0;
let currentFps = 60;
let debugStateAccum = 0.25;
const finisherLungeOut = { x: 0, z: 0 };

function syncOverlayUi(): void {
  const onMenu = gameState === 'MAIN_MENU';
  const onCheckpoint = gameState === 'CHECKPOINT';
  const onEnd = gameState === 'GAME_OVER' || gameState === 'VICTORY';
  mainMenuOverlayEl.classList.toggle('hidden', !onMenu);
  checkpointOverlayEl.classList.toggle('hidden', !onCheckpoint);
  endScreenOverlayEl.classList.toggle('hidden', !onEnd);
  inventoryOverlayEl.classList.toggle('hidden', !inventoryOpen);
  gameRootEl.classList.toggle('menu-open', onMenu || onCheckpoint || onEnd || inventoryOpen || levelUpOpen || anomalyModalOpen);
}

function syncGameState(): void {
  if (gameState === 'PLAYING' || gameState === 'PAUSED') {
    gameState = settingsUI.isOpen || inventoryOpen || levelUpOpen || anomalyModalOpen ? 'PAUSED' : 'PLAYING';
  }
  syncOverlayUi();
}

function setInventoryOpen(open: boolean): void {
  if (open && gameState !== 'PLAYING' && gameState !== 'PAUSED') return;
  inventoryOpen = open;
  if (open) {
    if (settingsUI.isOpen) {
      settingsUI.setOpen(false);
    }
    selectedInventoryWeapon = player.weapon;
    invFeedbackMsg = '';
    leftMouseDown = false;
    keys.clear();
    renderInventoryUI();
  } else {
    leftMouseDown = false;
    keys.clear();
  }
  syncGameState();
  updateHudAndReticle();
  exposeDebugState();
}

function formatRunTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatRunEchoSummary(): string {
  const parts: string[] = [];
  for (let i = 0; i < WEAPON_ECHO_POOL.length; i++) {
    const echo = WEAPON_ECHO_POOL[i];
    const qty = Math.floor(player.runEchoes[echo.id] ?? 0);
    if (qty > 0) {
      parts.push(`${echo.name} x${qty}`);
    }
  }
  return parts.length > 0 ? parts.join(' · ') : 'None';
}

function enterCheckpointState(bonusEchoName?: string): void {
  if (gameState === 'CHECKPOINT') return;
  cancelExecutionSequence();
  hitstopTimer = 0;
  gameState = 'CHECKPOINT';
  leftMouseDown = false;
  keys.clear();
  inventoryOpen = false;
  if (settingsUI.isOpen) {
    settingsUI.setOpen(false);
  }
  hideAllCallouts();
  waveBannerEl.classList.add('hidden');
  waveBannerTimer = 0;

  const runTotal = player.getRunEchoTotal();
  const nextBonusPct = (continueStreak + 1) * 25;
  const streakNote = continueStreak > 0 ? ` · ACTIVE STREAK +${continueStreak * 25}%` : '';
  checkpointTitleEl.textContent = `WAVE ${wavesCleared}/${TOTAL_WAVES} CLEARED`;
  checkpointSubtitleEl.textContent = bonusEchoName
    ? `BONUS ECHO EARNED: ${bonusEchoName.toUpperCase()}${streakNote} · EXTRACT TO VAULT OR CONTINUE`
    : `BANK RUN ECHOES AT TOWN HALL OR CONTINUE INTO NEXT 4 WAVES${streakNote}`;
  btnCheckpointExtractEl.textContent = 'RETURN TO TOWN HALL';
  btnCheckpointContinueEl.textContent = `CONTINUE (+${nextBonusPct}% ECHO DROPS)`;
  cpStatWavesEl.textContent = `${wavesCleared}/${TOTAL_WAVES}`;
  cpStatKillsEl.textContent = String(runKills);
  cpStatEchoesEl.textContent = String(runTotal);
  cpStatTimeEl.textContent = formatRunTime(runTimeSeconds);
  cpEchoListEl.textContent = `UNBANKED RUN ECHOES: ${formatRunEchoSummary()}`;

  syncOverlayUi();
  updateHudAndReticle();
  debugStateAccum = 0;
  exposeDebugState();
}

function enterEndState(): void {
  if (gameState === 'GAME_OVER') return;
  cancelExecutionSequence();
  hitstopTimer = 0;
  gameState = 'GAME_OVER';
  continueStreak = 0;
  leftMouseDown = false;
  keys.clear();
  inventoryOpen = false;
  if (settingsUI.isOpen) {
    settingsUI.setOpen(false);
  }
  hideAllCallouts();
  clearSupplyCrate();
  waveBannerEl.classList.add('hidden');
  waveBannerTimer = 0;
  echoToastEl.classList.add('hidden');
  echoToastTimer = 0;

  const lostEchoCount = player.getRunEchoTotal();
  player.clearRunEchoes();
  advanceWorldSeed();
  persistPlayerProgress();

  endScreenTitleEl.textContent = 'GAME OVER // DOWN';
  endScreenTitleEl.classList.remove('victory');
  endScreenTitleEl.classList.add('gameover');
  endScreenSubtitleEl.textContent =
    lostEchoCount > 0
      ? `FELL ON WAVE ${currentWave}/${TOTAL_WAVES} · ${lostEchoCount} UNBANKED ECHO${lostEchoCount === 1 ? '' : 'ES'} LOST · THE SQUARE HAS SHIFTED`
      : `FELL ON WAVE ${currentWave}/${TOTAL_WAVES} · VAULT PRESERVED · THE SQUARE HAS SHIFTED`;

  statTimeEl.textContent = formatRunTime(runTimeSeconds);
  statKillsEl.textContent = String(runKills);
  statExecutionsEl.textContent = String(runExecutions);
  statWavesEl.textContent = `${wavesCleared}/${TOTAL_WAVES}`;

  syncOverlayUi();
  updateHudAndReticle();
  debugStateAccum = 0;
  exposeDebugState();
}

function enterVictoryState(): void {
  if (gameState === 'VICTORY') return;
  cancelExecutionSequence();
  hitstopTimer = 0;
  gameState = 'VICTORY';
  continueStreak = 0;
  leftMouseDown = false;
  keys.clear();
  inventoryOpen = false;
  if (settingsUI.isOpen) {
    settingsUI.setOpen(false);
  }
  hideAllCallouts();
  clearSupplyCrate();
  waveBannerEl.classList.add('hidden');
  waveBannerTimer = 0;
  echoToastEl.classList.add('hidden');
  echoToastTimer = 0;

  const banked = player.bankRunEchoesToVault();
  persistPlayerProgress();

  endScreenTitleEl.textContent = 'VICTORY // 20/20 WAVES CLEARED';
  endScreenTitleEl.classList.remove('gameover');
  endScreenTitleEl.classList.add('victory');
  endScreenSubtitleEl.textContent =
    banked > 0
      ? `VILNIUS TOWN HALL SQUARE LIBERATED · ${banked} ECHO${banked === 1 ? '' : 'ES'} BANKED TO VAULT`
      : 'VILNIUS TOWN HALL SQUARE LIBERATED · TOWN HALL VAULT & SCARS PRESERVED';

  statTimeEl.textContent = formatRunTime(runTimeSeconds);
  statKillsEl.textContent = String(runKills);
  statExecutionsEl.textContent = String(runExecutions);
  statWavesEl.textContent = `${TOTAL_WAVES}/${TOTAL_WAVES}`;

  syncOverlayUi();
  updateHudAndReticle();
  debugStateAccum = 0;
  exposeDebugState();
}

function startPlayFromMenu(): void {
  keys.clear();
  leftMouseDown = false;
  inventoryOpen = false;
  if (settingsUI.isOpen) {
    settingsUI.setOpen(false);
  }
  gameState = 'PLAYING';
  if (currentLocation !== 'HUB') {
    loadLocation('HUB', { seed: currentSeed, startCombat: false, clearRunEchoes: true });
  }
  syncOverlayUi();
  updateHudAndReticle();
  showWaveBanner('VILNIUS TOWN HALL · SAFE HUB', 2.6);
  debugStateAccum = 0;
  exposeDebugState();
}

function enterSquareCombat(): void {
  keys.clear();
  leftMouseDown = false;
  inventoryOpen = false;
  if (settingsUI.isOpen) {
    settingsUI.setOpen(false);
  }
  echoToastEl.classList.add('hidden');
  echoToastTimer = 0;
  gameState = 'PLAYING';
  loadLocation('SQUARE', { seed: currentSeed, startCombat: true, clearRunEchoes: true });
  aimWorld.x = player.x;
  aimWorld.z = player.z + 6;
  syncOverlayUi();
  updateHudAndReticle();
  debugStateAccum = 0;
  exposeDebugState();
}

function returnToTownHall(): void {
  keys.clear();
  leftMouseDown = false;
  inventoryOpen = false;
  continueStreak = 0;
  if (settingsUI.isOpen) {
    settingsUI.setOpen(false);
  }
  gameState = 'PLAYING';
  loadLocation('HUB', { seed: currentSeed, startCombat: false, clearRunEchoes: false });
  syncOverlayUi();
  updateHudAndReticle();
  showWaveBanner('VILNIUS TOWN HALL · SAFE HUB', 2.6);
  debugStateAccum = 0;
  exposeDebugState();
}

function returnToMainMenu(): void {
  keys.clear();
  leftMouseDown = false;
  inventoryOpen = false;
  if (settingsUI.isOpen) {
    settingsUI.setOpen(false);
  }
  echoToastEl.classList.add('hidden');
  echoToastTimer = 0;
  runTimeSeconds = 0;
  runKills = 0;
  runExecutions = 0;
  wavesCleared = 0;
  continueStreak = 0;
  gameState = 'MAIN_MENU';
  loadLocation('HUB', { seed: currentSeed, startCombat: false, clearRunEchoes: false });
  waveBannerEl.classList.add('hidden');
  waveBannerTimer = 0;
  syncOverlayUi();
  updateHudAndReticle();
  debugStateAccum = 0;
  exposeDebugState();
}

btnPlayGameEl.addEventListener('click', () => {
  startPlayFromMenu();
});

const btnStudioMenuEl = document.createElement('button');
btnStudioMenuEl.type = 'button';
btnStudioMenuEl.className = btnPlayGameEl.className;
btnStudioMenuEl.textContent = '3D ENGINE STUDIO';
btnStudioMenuEl.style.marginTop = '10px';
btnStudioMenuEl.style.background = '#1b2430';
btnStudioMenuEl.style.borderColor = '#3a4b63';
btnStudioMenuEl.style.color = '#f0b85a';
btnPlayGameEl.insertAdjacentElement('afterend', btnStudioMenuEl);
btnStudioMenuEl.addEventListener('click', () => {
  studioLaunched = true;
  launchEngineStudio((saved) => {
    studioLaunched = false;
    if (saved && player) {
      loadLocation(currentLocation, { seed: currentSeed, startCombat: false, clearRunEchoes: false });
      showEchoToast('STUDIO CHANGES APPLIED!', 2.4);
    }
    lastTime = performance.now();
    requestAnimationFrame(tick);
  });
});

btnRetryGameEl.addEventListener('click', () => {
  returnToTownHall();
});

btnMainMenuEl.addEventListener('click', () => {
  returnToMainMenu();
});

for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'wheel']) {
  checkpointOverlayEl.addEventListener(ev, (e) => e.stopPropagation());
}

btnCheckpointExtractEl.addEventListener('click', () => {
  continueStreak = 0;
  const banked = player.bankRunEchoesToVault();
  persistPlayerProgress();
  returnToTownHall();
  showEchoToast(
    banked > 0
      ? `EXTRACTED! BANKED ${banked} ECHO${banked === 1 ? '' : 'ES'} TO VAULT`
      : 'EXTRACTED TO TOWN HALL · PROGRESS SAVED',
    3.2
  );
});

btnCheckpointContinueEl.addEventListener('click', () => {
  continueStreak++;
  gameState = 'PLAYING';
  keys.clear();
  leftMouseDown = false;
  syncOverlayUi();
  directorSpawnTimer = 0.8;
  recomputeThreatLevel();
  showEchoToast(`PUSHING DEEPER · THREAT ${threatLevel.toFixed(1)}x · ECHO +${continueStreak * 25}%`, 2.8);
  updateHudAndReticle();
  debugStateAccum = 0;
  exposeDebugState();
});

for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'wheel']) {
  inventoryOverlayEl.addEventListener(ev, (e) => e.stopPropagation());
}

btnCloseInventoryEl.addEventListener('click', () => {
  setInventoryOpen(false);
});

invTabPistolEl.addEventListener('click', () => {
  selectedInventoryWeapon = 'pistol';
  invFeedbackMsg = '';
  renderInventoryUI();
  exposeDebugState();
});

invTabRifleEl.addEventListener('click', () => {
  selectedInventoryWeapon = 'rifle';
  invFeedbackMsg = '';
  renderInventoryUI();
  exposeDebugState();
});

btnEvolveWeaponEl.addEventListener('click', () => {
  if (currentLocation !== 'HUB') {
    invFeedbackMsg = 'Return to Town Hall (Hub) to fuse Echoes into permanent Scars.';
    renderInventoryUI();
    return;
  }
  const scar = player.evolveWeapon(selectedInventoryWeapon, settings);
  if (scar) {
    persistPlayerProgress();
    invFeedbackMsg = `EVOLVED! Permanent Scar fused: ${scar.name} (${scar.description})`;
    renderInventoryUI();
    updateHudAndReticle();
    exposeDebugState();
  }
});

syncOverlayUi();

function updateCursorDotPos(): void {
  barrelMarkerEl.style.left = `${mouseScreenX}px`;
  barrelMarkerEl.style.top = `${mouseScreenY}px`;
}
updateCursorDotPos();

window.addEventListener('pointermove', (e) => {
  mouseScreenX = e.clientX;
  mouseScreenY = e.clientY;
  updateCursorDotPos();
});

window.addEventListener('pointerdown', (e) => {
  syncGameState();
  if (gameState !== 'PLAYING') return;
  if (currentLocation === 'HUB' || executionState.active) return;
  if (e.button === 0) {
    leftMouseDown = true;
  } else if (e.button === 2) {
    pixelRenderer.screenToAimWorld(e.clientX, e.clientY, aimWorld);
    player.throwCryoGrenade(aimWorld.x, aimWorld.z, fx);
  }
});

window.addEventListener('pointerup', (e) => {
  if (e.button === 0) leftMouseDown = false;
});

window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
});

window.addEventListener('wheel', (e) => {
  syncGameState();
  if (gameState !== 'PLAYING' || executionState.active) return;
  if (Math.abs(e.deltaY) > 4) {
    player.switchWeapon(player.weapon === 'pistol' ? 'rifle' : 'pistol');
  }
});

function findNearestHubAnchorInRange(): HubInteractAnchor | null {
  const anchors = builtWorld.grid.hubMeta?.anchors;
  if (!anchors || anchors.length === 0) return null;
  let best: HubInteractAnchor | null = null;
  let bestDistSq = Infinity;
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const dx = a.x - player.x;
    const dz = a.z - player.z;
    const dSq = dx * dx + dz * dz;
    if (dSq <= a.radius * a.radius && dSq < bestDistSq) {
      bestDistSq = dSq;
      best = a;
    }
  }
  return best;
}

window.addEventListener('keydown', (e) => {
  const code = e.code;
  if (gameState === 'GAME_OVER' || gameState === 'VICTORY') {
    if ((code === 'KeyR' || code === 'Space') && !e.repeat) {
      e.preventDefault();
      returnToTownHall();
    } else if (code === 'Escape' && !e.repeat) {
      e.preventDefault();
      returnToMainMenu();
    }
    return;
  }
  if (gameState === 'CHECKPOINT') {
    return;
  }
  if (anomalyModalOpen) {
    const btns = anomalyBtnRow.querySelectorAll('button');
    if (code === 'Digit1' && !e.repeat && btns[0]) {
      e.preventDefault();
      btns[0].click();
    } else if ((code === 'Digit2' || code === 'Escape') && !e.repeat && btns[1]) {
      e.preventDefault();
      btns[1].click();
    }
    return;
  }
  if (levelUpOpen) {
    if (code === 'Digit1' && !e.repeat) {
      e.preventDefault();
      selectLevelUpChoice(0);
    } else if (code === 'Digit2' && !e.repeat) {
      e.preventDefault();
      selectLevelUpChoice(1);
    } else if (code === 'Digit3' && !e.repeat) {
      e.preventDefault();
      selectLevelUpChoice(2);
    }
    return;
  }
  if (code === 'KeyI' && !e.repeat && (gameState === 'PLAYING' || gameState === 'PAUSED')) {
    e.preventDefault();
    setInventoryOpen(!inventoryOpen);
    return;
  }
  if (code === 'KeyJ') {
    if (inventoryOpen) {
      inventoryOpen = false;
    }
    settingsUI.toggle();
    syncGameState();
    leftMouseDown = false;
    keys.clear();
    return;
  }
  if (code === 'Escape' && inventoryOpen) {
    e.preventDefault();
    setInventoryOpen(false);
    return;
  }
  if (code === 'Escape' && settingsUI.isOpen) {
    settingsUI.setOpen(false);
    syncGameState();
    return;
  }
  if (inventoryOpen) {
    if (code === 'Digit1' && !e.repeat) {
      selectedInventoryWeapon = 'pistol';
      invFeedbackMsg = '';
      renderInventoryUI();
      exposeDebugState();
    } else if (code === 'Digit2' && !e.repeat) {
      selectedInventoryWeapon = 'rifle';
      invFeedbackMsg = '';
      renderInventoryUI();
      exposeDebugState();
    }
    return;
  }
  if (code === 'KeyN' && !executionState.active) {
    regenerateMap(gameState === 'PLAYING' || gameState === 'PAUSED');
    return;
  }
  syncGameState();
  if (gameState !== 'PLAYING') return;

  if (code === 'Space') {
    e.preventDefault();
    if (executionState.active) return;
    const mv = getMoveInput();
    player.triggerDash(mv.moveX, mv.moveZ, settings, fx);
    return;
  }

  if ((code === 'KeyF' || code === 'ShiftLeft' || code === 'ShiftRight') && !e.repeat) {
    if (currentLocation === 'HUB' || executionState.active) return;
    player.triggerShove(
      enemyMgr,
      builtWorld.spatialHash,
      fx,
      pixelRenderer,
      settings,
      combatFeedback
    );
    return;
  }

  keys.add(code);

  if (code === 'KeyR') {
    if (currentLocation === 'SQUARE' && !executionState.active) {
      player.startReload(settings, fx);
    }
  } else if (code === 'KeyE' && !e.repeat) {
    if (currentLocation === 'HUB') {
      const anchor = findNearestHubAnchorInRange();
      if (anchor) {
        if (anchor.kind === 'exit_square') {
          enterSquareCombat();
        } else if (anchor.kind === 'echo_vault') {
          setInventoryOpen(true);
        } else if (anchor.locked) {
          showEchoToast('UŽRAKINTA · STAIRS LOCKED', 1.8);
        }
      }
      return;
    }
    if (executionState.active) return;
    if (tryInteractExpeditionObject()) return;
    const target = enemyMgr.findFinisherTarget(player.x, player.z, 4.0);
    if (target) {
      const dx = target.x - player.x;
      const dz = target.z - player.z;
      const dist = Math.hypot(dx, dz);
      const dirX = dist > 0.001 ? dx / dist : Math.sin(player.torsoYaw);
      const dirZ = dist > 0.001 ? dz / dist : Math.cos(player.torsoYaw);
      const desiredDist = Math.max(0, dist - 0.9);
      let endX = player.x;
      let endZ = player.z;
      const stepDist = desiredDist / 4;
      for (let s = 0; s < 4; s++) {
        builtWorld.spatialHash.resolveCircleMove(
          endX,
          endZ,
          endX + dirX * stepDist,
          endZ + dirZ * stepDist,
          0.46,
          finisherLungeOut
        );
        endX = finisherLungeOut.x;
        endZ = finisherLungeOut.z;
      }

      enemyMgr.setExecutionLock(target.id, true);
      executionState.active = true;
      executionState.targetId = target.id;
      executionState.elapsedReal = 0;
      executionState.durationReal = EXECUTION_LUNGE_DURATION;
      executionState.startX = player.x;
      executionState.startZ = player.z;
      executionState.endX = endX;
      executionState.endZ = endZ;
      executionState.dirX = dirX;
      executionState.dirZ = dirZ;
      executionState.impactDone = false;
      executionState.recovering = false;
      executionState.recoverElapsed = 0;

      leftMouseDown = false;
      player.torsoYaw = Math.atan2(dirX, dirZ);
      player.legYaw = player.torsoYaw;
      player.aimYaw = player.torsoYaw;
      player.dashIframeTimer = Math.max(player.dashIframeTimer, 0.55);
      player.setExecutionPose('lunge', 0);
      player.syncVisualPose(8);
      fx.spawnChipBurst(player.x, 0.14, player.z, -dirX, -dirZ, 6, 0xc4c9ce, 0.85);
    } else if (supplyCrate.active) {
      const cdx = supplyCrate.x - player.x;
      const cdz = supplyCrate.z - player.z;
      if (cdx * cdx + cdz * cdz <= 3.1 * 3.1) {
        collectSupplyCrate();
      }
    }
  } else if (code === 'Digit1') {
    if (!executionState.active) player.switchWeapon('pistol');
  } else if (code === 'Digit2') {
    if (!executionState.active) player.switchWeapon('rifle');
  } else if (code === 'KeyQ') {
    if (!executionState.active) player.switchWeapon(player.weapon === 'pistol' ? 'rifle' : 'pistol');
  } else if (code === 'KeyC') {
    if (!executionState.active) player.manualCrouch = !player.manualCrouch;
  } else if (code === 'KeyG') {
    if (currentLocation === 'SQUARE' && !executionState.active) {
      pixelRenderer.screenToAimWorld(mouseScreenX, mouseScreenY, aimWorld);
      player.throwCryoGrenade(aimWorld.x, aimWorld.z, fx);
    }
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

window.addEventListener('resize', () => {
  pixelRenderer.resize();
});

window.addEventListener('blur', () => {
  keys.clear();
  leftMouseDown = false;
});

function updateHudAndReticle(): void {
  const maxMag = player.getEffectiveMagSize(player.weapon, settings);
  const curAmmo = player.ammo[player.weapon];

  weaponNameEl.textContent = player.weapon === 'pistol' ? 'SHOTGUN' : 'HEAVY RIFLE';
  momentumBadgeEl.classList.toggle('hidden', !player.isMomentumActive());
  ammoCurrentEl.textContent = String(curAmmo);
  ammoMaxEl.textContent = String(maxMag);
  ammoCurrentEl.classList.toggle('low', curAmmo > 0 && curAmmo <= Math.ceil(maxMag * 0.25));
  ammoCurrentEl.classList.toggle('empty', curAmmo === 0);

  if (player.reloading) {
    const pct = Math.max(0, Math.min(100, (1 - player.reloadTimer / player.reloadDuration) * 100));
    reloadTrackEl.classList.add('active');
    reloadFillEl.style.width = `${pct.toFixed(1)}%`;

    retReloadRing.classList.remove('hidden');
    const dashOffset = 113.1 * (player.reloadTimer / player.reloadDuration);
    retReloadRing.style.strokeDashoffset = dashOffset.toFixed(1);
  } else {
    reloadTrackEl.classList.remove('active');
    reloadFillEl.style.width = '0%';
    retReloadRing.classList.add('hidden');
  }

  const activeProg = player.weaponProg[player.weapon];
  const showHeat = activeProg.heat > 0.1 || activeProg.overheated;
  heatRowEl.classList.toggle('hidden', !showHeat);
  if (showHeat) {
    const heatPct = Math.max(0, Math.min(100, activeProg.heat));
    heatBarFillEl.style.width = `${heatPct.toFixed(1)}%`;
    heatRowEl.classList.toggle('overheat', activeProg.overheated);
    heatStatusEl.textContent = activeProg.overheated ? 'OVERHEAT' : `${Math.round(heatPct)}%`;
  } else {
    heatRowEl.classList.remove('overheat');
  }

  // DASH HUD status
  const dashMaxCd = Math.max(0.8, settings.dashCooldown);
  if (player.dashCooldownTimer <= 0.01) {
    dashBarFillEl.style.width = '100%';
    dashStatusEl.textContent = 'RDY';
    dashStatusEl.classList.add('ready');
  } else {
    const readyFrac = Math.max(0, Math.min(1, 1 - player.dashCooldownTimer / dashMaxCd));
    dashBarFillEl.style.width = `${(readyFrac * 100).toFixed(1)}%`;
    dashStatusEl.textContent = `${player.dashCooldownTimer.toFixed(1)}s`;
    dashStatusEl.classList.remove('ready');
  }

  for (let i = 0; i < cryoPips.length; i++) {
    cryoPips[i].classList.toggle('ready', i < player.cryoCharges);
  }

  // Manual Crouch status
  if (player.manualCrouch) {
    coverBadgeEl.classList.remove('hidden');
    coverBadgeEl.textContent = 'CROUCH';
    coverBadgeEl.classList.remove('peeking');
  } else {
    coverBadgeEl.classList.add('hidden');
  }

  // Suppression meter (directly above HP bar)
  const supPct = Math.max(0, Math.min(100, player.suppression));
  const supHigh = supPct >= 50;
  suppressionFillEl.style.width = `${supPct.toFixed(1)}%`;
  suppressionFillEl.classList.toggle('high', supHigh);
  suppressionStatusEl.classList.toggle('high', supHigh);
  if (supHigh) {
    suppressionStatusEl.textContent = 'SUPPRESSED';
  } else if (player.inCoverForSuppression || player.manualCrouch) {
    suppressionStatusEl.textContent = supPct > 1 ? 'RECOVERING' : 'IN COVER';
  } else if (supPct > 1) {
    suppressionStatusEl.textContent = `${Math.round(supPct)}%`;
  } else {
    suppressionStatusEl.textContent = 'CLEAR';
  }

  // Health bar, contested health & damage vignette
  playerMaxHp = Math.max(1, player.maxHp);
  const clampedHp = Math.max(0, Math.min(playerMaxHp, player.hp));
  const clampedContested = Math.max(0, Math.min(playerMaxHp - clampedHp, player.contestedHp));
  const hpFrac = playerMaxHp > 0 ? clampedHp / playerMaxHp : 0;
  const contestedFrac = playerMaxHp > 0 ? (clampedHp + clampedContested) / playerMaxHp : 0;
  hpValueEl.textContent = String(Math.ceil(clampedHp));
  hpBarFillEl.style.width = `${(hpFrac * 100).toFixed(1)}%`;
  hpContestedFillEl.style.width = `${(contestedFrac * 100).toFixed(1)}%`;
  const hpMid = hpFrac > 0.3 && hpFrac <= 0.55;
  const hpLow = hpFrac <= 0.3;
  hpValueEl.classList.toggle('mid', hpMid);
  hpValueEl.classList.toggle('low', hpLow);
  hpBarFillEl.classList.toggle('mid', hpMid);
  hpBarFillEl.classList.toggle('low', hpLow);

  syncVignetteTheme(hpFrac);
  let finalVignetteOpacity = Math.min(0.96, damageVignetteOpacity);
  if (gameState === 'PLAYING' && hpFrac < 0.35) {
    const lowIntensity = Math.min(1, (0.35 - hpFrac) / 0.35);
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.0042);
    const lowBase = Math.min(
      0.68,
      (0.22 + lowIntensity * 0.14 + pulse * 0.08) * settings.hitVignetteStrength
    );
    finalVignetteOpacity = Math.min(0.96, Math.max(finalVignetteOpacity, lowBase));
  }
  if (Math.abs(finalVignetteOpacity - lastVignetteOpacity) > 0.003) {
    lastVignetteOpacity = finalVignetteOpacity;
    damageVignetteEl.style.opacity = finalVignetteOpacity.toFixed(3);
  }

  // Dynamic reticle spread brackets + empowered Perfect Dodge glow + hit-markers
  const spreadPx = 6 + player.currentSpread * 185;
  const inner = spreadPx.toFixed(1);
  const outer = (spreadPx + 8).toFixed(1);
  retTop.setAttribute('y1', `-${outer}`);
  retTop.setAttribute('y2', `-${inner}`);
  retBottom.setAttribute('y1', `${inner}`);
  retBottom.setAttribute('y2', `${outer}`);
  retLeft.setAttribute('x1', `-${outer}`);
  retLeft.setAttribute('x2', `-${inner}`);
  retRight.setAttribute('x1', `${inner}`);
  retRight.setAttribute('x2', `${outer}`);

  reticleSvg.classList.toggle('empowered', player.empoweredShotTimer > 0 || reticleGoldFlashTimer > 0);
  if (hitMarkerTimer > 0) {
    retHitMarkerEl.classList.remove('hidden', 'hit-normal', 'hit-shield', 'hit-kill');
    retHitMarkerEl.classList.add(`hit-${hitMarkerKind}`);
  } else {
    retHitMarkerEl.classList.add('hidden');
  }

  // Direct low-latency reticle locked to mouse cursor (Square combat only)
  if (gameState === 'PLAYING' && currentLocation === 'SQUARE') {
    reticleSvg.style.display = 'block';
    reticleSvg.style.left = `${mouseScreenX}px`;
    reticleSvg.style.top = `${mouseScreenY}px`;
    barrelMarkerEl.style.display = 'none';
  } else {
    reticleSvg.style.display = 'none';
    barrelMarkerEl.style.display = 'none';
  }

  // Sub-area name, 20-wave act indicator, streak badge, Boss HUD & remaining hostiles
  if (currentLocation === 'HUB') {
    xpHudWrap.style.display = 'none';
    subareaLabelEl.textContent = 'VILNIUS TOWN HALL · INTERIOR';
    streakBadgeEl.classList.add('hidden');
    bossHudEl.classList.add('hidden');
    gameRootEl.classList.remove('boss-active');
  } else {
    xpHudWrap.style.display = gameState === 'PLAYING' || gameState === 'PAUSED' ? 'block' : 'none';
    xpHudLeft.textContent = `LVL ${runLevel} (${Math.floor(runXp)}/${runXpToNext} XP)`;
    xpHudCenter.textContent = `THREAT ${threatLevel.toFixed(1)}x`;
    xpHudRight.textContent = formatRunTime(runTimeSeconds);
    xpFill.style.width = `${Math.max(0, Math.min(100, (runXp / Math.max(1, runXpToNext)) * 100)).toFixed(1)}%`;
    const g = builtWorld.grid;
    const gx = Math.max(0, Math.min(g.gridSize - 1, Math.floor((player.x + g.halfWorld) / g.cellSize)));
    const gz = Math.max(0, Math.min(g.gridSize - 1, Math.floor((player.z + g.halfWorld) / g.cellSize)));
    const cIdx = gz * g.gridSize + gx;
    const subId = INDEX_TO_SUBAREA[g.subAreas[cIdx]] || 'rotuses_plaza';
    subareaLabelEl.textContent = `${SUBAREA_NAMES[subId]} · ${ATMOSPHERE_LABELS[g.atmosphere]}`;

    const zMeta = EXPEDITION_ZONES[Math.max(0, Math.min(EXPEDITION_ZONES.length - 1, expeditionZone - 1))];
    waveLabelEl.textContent = `ZONA ${expeditionZone}/4 · ${zMeta.name}`;
    if (continueStreak > 0) {
      streakBadgeEl.textContent = `+${continueStreak * 25}% ECHO`;
      streakBadgeEl.classList.remove('hidden');
    } else {
      streakBadgeEl.classList.add('hidden');
    }

    const blockStart = Math.floor((currentWave - 1) / 4) * 4;
    const clearedInBlock = Math.max(0, Math.min(4, wavesCleared - blockStart));
    const activeInBlock = ((currentWave - 1) % 4) + 1;
    for (let i = 0; i < wavePips.length; i++) {
      const wNum = i + 1;
      const isCleared = wNum <= clearedInBlock;
      const isActive = !isCleared && wNum === activeInBlock;
      wavePips[i].classList.toggle('cleared', isCleared);
      wavePips[i].classList.toggle('active', isActive);
    }

    let relentlessPending = 0;
    for (let s = 0; s < relentlessSubWaves.length; s++) {
      const sub = relentlessSubWaves[s];
      for (let k = 0; k < sub.length; k++) {
        relentlessPending += sub[k].units.length;
      }
    }
    enemyRemainingEl.textContent = `HOSTILES: ${enemyMgr.getLivingCount() + wavePendingSpawns + relentlessPending}`;

    let singleBoss: EnemyUnit | null = null;
    let twinHeavy: EnemyUnit | null = null;
    let twinGren: EnemyUnit | null = null;
    const eList = enemyMgr.enemies;
    for (let i = 0; i < eList.length; i++) {
      const be = eList[i];
      if (!be.alive || !be.bossKind) continue;
      if (be.bossKind === 'twin_heavy') twinHeavy = be;
      else if (be.bossKind === 'twin_grenadier') twinGren = be;
      else singleBoss = be;
    }

    if (singleBoss) {
      bossHudEl.classList.remove('hidden');
      gameRootEl.classList.add('boss-active');
      bossSingleBarEl.classList.remove('hidden');
      bossTwinsBarsEl.classList.add('hidden');

      if (singleBoss.bossKind === 'taranas') {
        bossNameEl.textContent = 'TARANAS';
        bossSubtitleEl.textContent =
          singleBoss.bossPhase >= 2 ? 'PHASE 2 · SHIELD SHATTERED' : 'PHASE 1 · RIOT CHARGER';
        bossTick1El.classList.remove('hidden');
        bossTick1El.style.left = '50%';
        bossTick2El.classList.add('hidden');
        if (singleBoss.bossSubState === 'stunned') {
          bossStateBadgeEl.textContent = 'STUNNED';
          bossStateBadgeEl.className = 'boss-state-badge stunned';
        } else if (
          singleBoss.bossSubState === 'charge_telegraph' ||
          singleBoss.bossSubState === 'charging'
        ) {
          bossStateBadgeEl.textContent = 'BULL RUSH';
          bossStateBadgeEl.className = 'boss-state-badge enraged';
        } else if (singleBoss.bossPhase >= 2) {
          bossStateBadgeEl.textContent = 'FRENZY';
          bossStateBadgeEl.className = 'boss-state-badge enraged';
        } else {
          bossStateBadgeEl.className = 'boss-state-badge hidden';
        }
      } else if (singleBoss.bossKind === 'pirotechnikas') {
        bossNameEl.textContent = 'PIROTECHNIKAS';
        bossSubtitleEl.textContent = `PHASE ${singleBoss.bossPhase} · DEMOLITIONS`;
        bossTick1El.classList.remove('hidden');
        bossTick1El.style.left = '65%';
        bossTick2El.classList.remove('hidden');
        bossTick2El.style.left = '30%';
        if (singleBoss.bossSubState === 'smoke_reposition') {
          bossStateBadgeEl.textContent = 'REPOSITIONING';
          bossStateBadgeEl.className = 'boss-state-badge stunned';
        } else if (singleBoss.bossPhase >= 3) {
          bossStateBadgeEl.textContent = 'BARRAGE';
          bossStateBadgeEl.className = 'boss-state-badge enraged';
        } else {
          bossStateBadgeEl.className = 'boss-state-badge hidden';
        }
      } else {
        bossNameEl.textContent = 'ROTUŠĖS BUDELIS';
        bossSubtitleEl.textContent = singleBoss.bossFinalKneel
          ? 'ARMOR BROKEN · PRESS [E] TO EXECUTE'
          : singleBoss.bossPhase === 1
            ? 'PHASE 1 · SWEEP AUTOCANNON'
            : singleBoss.bossPhase === 2
              ? 'PHASE 2 · SHATTERING'
              : 'PHASE 3 · BERSERK';
        bossTick1El.classList.remove('hidden');
        bossTick1El.style.left = '65%';
        bossTick2El.classList.remove('hidden');
        bossTick2El.style.left = '30%';
        if (singleBoss.bossFinalKneel) {
          bossStateBadgeEl.textContent = '[E] EXECUTE';
          bossStateBadgeEl.className = 'boss-state-badge execute';
        } else if (
          singleBoss.bossSubState === 'sweep_telegraph' ||
          singleBoss.bossSubState === 'sweeping'
        ) {
          bossStateBadgeEl.textContent = 'SWEEP ARC';
          bossStateBadgeEl.className = 'boss-state-badge enraged';
        } else if (singleBoss.bossPhase >= 3) {
          bossStateBadgeEl.textContent = 'BERSERK';
          bossStateBadgeEl.className = 'boss-state-badge enraged';
        } else {
          bossStateBadgeEl.className = 'boss-state-badge hidden';
        }
      }

      const hpPct = Math.max(0, Math.min(100, (singleBoss.hp / Math.max(1, singleBoss.maxHp)) * 100));
      bossHpFillEl.style.width = `${hpPct.toFixed(1)}%`;
      bossHpFillEl.classList.toggle('execute', singleBoss.bossFinalKneel);
      bossHpFillEl.classList.toggle(
        'enraged',
        !singleBoss.bossFinalKneel &&
          ((singleBoss.bossKind === 'taranas' && singleBoss.bossPhase >= 2) ||
            (singleBoss.bossKind === 'budelis' && singleBoss.bossPhase >= 3))
      );
    } else if (twinHeavy || twinGren) {
      bossHudEl.classList.remove('hidden');
      gameRootEl.classList.add('boss-active');
      bossSingleBarEl.classList.add('hidden');
      bossTwinsBarsEl.classList.remove('hidden');

      const enraged = Boolean((twinHeavy && twinHeavy.bossEnraged) || (twinGren && twinGren.bossEnraged));
      bossNameEl.textContent = 'DVYNIAI';
      bossSubtitleEl.textContent = enraged
        ? 'ENRAGED · SURVIVOR OVERDRIVE'
        : 'LINKED TWIN ELITES';
      if (enraged) {
        bossStateBadgeEl.textContent = 'ENRAGED +30%';
        bossStateBadgeEl.className = 'boss-state-badge enraged';
      } else {
        bossStateBadgeEl.className = 'boss-state-badge hidden';
      }

      const hFrac = twinHeavy ? Math.max(0, Math.min(1, twinHeavy.hp / Math.max(1, twinHeavy.maxHp))) : 0;
      bossTwinHeavyFillEl.style.width = `${(hFrac * 100).toFixed(1)}%`;
      bossTwinHeavyFillEl.classList.toggle('enraged', Boolean(twinHeavy?.bossEnraged));
      bossTwinHeavyLabelEl.textContent = twinHeavy
        ? twinHeavy.bossEnraged
          ? 'ŠARVUOTIS · ENRAGED'
          : 'ŠARVUOTIS'
        : 'ŠARVUOTIS · SLAIN';

      const gFrac = twinGren ? Math.max(0, Math.min(1, twinGren.hp / Math.max(1, twinGren.maxHp))) : 0;
      bossTwinGrenFillEl.style.width = `${(gFrac * 100).toFixed(1)}%`;
      bossTwinGrenFillEl.classList.toggle('enraged', Boolean(twinGren?.bossEnraged));
      bossTwinGrenLabelEl.textContent = twinGren
        ? twinGren.bossEnraged
          ? 'MINOSVAIDIS · ENRAGED'
          : 'MINOSVAIDIS'
        : 'MINOSVAIDIS · SLAIN';
    } else {
      bossHudEl.classList.add('hidden');
      gameRootEl.classList.remove('boss-active');
    }
  }
}

function updateEnemyCallouts(): void {
  if (gameState !== 'PLAYING') {
    hideAllCallouts();
    return;
  }

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const list = currentLocation === 'HUB' ? latestHubCallouts : enemyMgr.callouts;

  for (let i = 0; i < CALLOUT_POOL_SIZE; i++) {
    const c = list[i];
    const el = calloutEls[i];

    if (!c || !c.active || !pixelRenderer.isWorldPointOnScreen(c.anchorX, c.anchorY, c.anchorZ, 0.99)) {
      if (calloutVisible[i]) {
        el.style.display = 'none';
        calloutVisible[i] = false;
      }
      continue;
    }

    pixelRenderer.worldToScreen(c.anchorX, c.anchorY, c.anchorZ, calloutScreen);
    const t = Math.max(0, Math.min(1, c.age / Math.max(0.01, c.duration)));
    let alpha = 0.88;
    if (t < 0.1) {
      alpha = (t / 0.1) * 0.88;
    } else if (t > 0.7) {
      alpha = Math.max(0, ((1 - t) / 0.3) * 0.88);
    }

    const liftPx = 8 + t * 8;
    const sx = Math.max(58, Math.min(vw - 58, Math.round(calloutScreen.x)));
    const sy = Math.max(26, Math.min(vh - 26, Math.round(calloutScreen.y - liftPx)));

    if (calloutLastText[i] !== c.text) {
      el.textContent = c.text;
      calloutLastText[i] = c.text;
    }
    if (!calloutVisible[i]) {
      el.style.display = 'block';
      calloutVisible[i] = true;
    }
    el.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -100%)`;
    el.style.opacity = alpha.toFixed(2);
  }

  if (currentLocation === 'HUB') {
    if (finisherPromptVisible) {
      finisherPromptVisible = false;
      finisherPromptInRange = false;
      finisherPromptEl.classList.add('hidden');
      finisherPromptEl.classList.remove('in-range');
    }

    const anchor = findNearestHubAnchorInRange();
    if (anchor && pixelRenderer.isWorldPointOnScreen(anchor.x, anchor.y, anchor.z, 0.99)) {
      pixelRenderer.worldToScreen(anchor.x, anchor.y, anchor.z, calloutScreen);
      const sx = Math.max(80, Math.min(vw - 80, Math.round(calloutScreen.x)));
      const sy = Math.max(26, Math.min(vh - 26, Math.round(calloutScreen.y - 8)));
      hubPromptEl.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -100%)`;
      if (hubPromptLastText !== anchor.promptText) {
        hubPromptEl.textContent = anchor.promptText;
        hubPromptLastText = anchor.promptText;
      }
      const isLocked = Boolean(anchor.locked);
      if (!hubPromptVisible || hubPromptLastLocked !== isLocked) {
        hubPromptEl.classList.toggle('locked', isLocked);
        hubPromptEl.classList.toggle('interactable', !isLocked);
        hubPromptLastLocked = isLocked;
      }
      if (!hubPromptVisible) {
        hubPromptVisible = true;
        hubPromptEl.classList.remove('hidden');
      }
    } else {
      hideHubPrompt();
    }
    return;
  }

  hideHubPrompt();

  if (executionState.active) {
    hideCratePrompt();
    if (finisherPromptVisible) {
      finisherPromptVisible = false;
      finisherPromptInRange = false;
      finisherPromptEl.classList.add('hidden');
      finisherPromptEl.classList.remove('in-range');
    }
    return;
  }

  if (
    supplyCrate.active &&
    pixelRenderer.isWorldPointOnScreen(supplyCrate.x, 1.55, supplyCrate.z, 0.99)
  ) {
    pixelRenderer.worldToScreen(supplyCrate.x, 1.55, supplyCrate.z, calloutScreen);
    const sx = Math.max(76, Math.min(vw - 76, Math.round(calloutScreen.x)));
    const sy = Math.max(26, Math.min(vh - 26, Math.round(calloutScreen.y - 10)));
    const secs = Math.max(1, Math.ceil(supplyCrate.timer));
    const cdx = supplyCrate.x - player.x;
    const cdz = supplyCrate.z - player.z;
    const label =
      cdx * cdx + cdz * cdz <= 3.1 * 3.1
        ? `[E] ECHO CRATE · ${secs}s`
        : `ECHO CRATE · ${secs}s`;
    const urgent = supplyCrate.timer <= 5.0;
    if (cratePromptLastText !== label) {
      cratePromptEl.textContent = label;
      cratePromptLastText = label;
    }
    if (cratePromptLastUrgent !== urgent) {
      cratePromptEl.classList.toggle('urgent', urgent);
      cratePromptLastUrgent = urgent;
    }
    cratePromptEl.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -100%)`;
    if (!cratePromptVisible) {
      cratePromptVisible = true;
      cratePromptEl.classList.remove('hidden');
    }
  } else {
    hideCratePrompt();
  }

  // Project pooled [E] prompt over closest alive finishable enemy within 9.5 units
  let bestFinIdx = -1;
  let bestFinDistSq = 9.5 * 9.5;
  const enemyList = enemyMgr.enemies;
  for (let i = 0; i < enemyList.length; i++) {
    const e = enemyList[i];
    if (!e.alive || !e.finishable) continue;
    const dx = e.x - player.x;
    const dz = e.z - player.z;
    const dSq = dx * dx + dz * dz;
    if (dSq <= bestFinDistSq) {
      bestFinDistSq = dSq;
      bestFinIdx = i;
    }
  }

  if (bestFinIdx >= 0) {
    const fe = enemyList[bestFinIdx];
    const fy = 2.08 - fe.crouchAmount * 0.34;
    if (pixelRenderer.isWorldPointOnScreen(fe.x, fy, fe.z, 0.99)) {
      pixelRenderer.worldToScreen(fe.x, fy, fe.z, calloutScreen);
      const sx = Math.max(36, Math.min(vw - 36, Math.round(calloutScreen.x)));
      const sy = Math.max(24, Math.min(vh - 24, Math.round(calloutScreen.y - 8)));
      finisherPromptEl.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -100%)`;
      const inRangeDist = fe.bossKind ? 4.6 : 4.0;
      const inRange = bestFinDistSq <= inRangeDist * inRangeDist;
      const finLabel = fe.bossFinalKneel ? '[E] EXECUTE' : '[E]';
      if (finLabel !== finisherPromptLastText) {
        finisherPromptEl.textContent = finLabel;
        finisherPromptLastText = finLabel;
      }
      if (inRange !== finisherPromptInRange) {
        finisherPromptInRange = inRange;
        finisherPromptEl.classList.toggle('in-range', inRange);
      }
      if (!finisherPromptVisible) {
        finisherPromptVisible = true;
        finisherPromptEl.classList.remove('hidden');
      }
    } else if (finisherPromptVisible) {
      finisherPromptVisible = false;
      finisherPromptInRange = false;
      finisherPromptEl.classList.add('hidden');
      finisherPromptEl.classList.remove('in-range');
    }
  } else if (finisherPromptVisible) {
    finisherPromptVisible = false;
    finisherPromptInRange = false;
    finisherPromptEl.classList.add('hidden');
    finisherPromptEl.classList.remove('in-range');
  }
}

const canopyEnemyTargets: EnemyCanopyTarget[] = [];

function exposeDebugState(): void {
  const g = builtWorld.grid;
  const list = enemyMgr.enemies;
  let living = 0;
  let alertedCount = 0;
  let onScreenCount = 0;
  let suppressedCount = 0;
  let reloadingCount = 0;
  let maxDistFromPlayer = 0;
  let bossCount = 0;
  let bossHpSum = 0;
  let bossMaxHpSum = 0;
  let activeBossKind: BossKind | 'dvyniai' | null = null;
  const archetypeCounts: Record<string, number> = {};

  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (!e.alive) continue;
    living++;
    if (e.alerted) alertedCount++;
    if (e.onScreen) onScreenCount++;
    if (e.suppression > 0.05) suppressedCount++;
    if (e.reloading) reloadingCount++;
    const d = Math.hypot(e.x - player.x, e.z - player.z);
    if (d > maxDistFromPlayer) maxDistFromPlayer = d;
    archetypeCounts[e.archetype] = (archetypeCounts[e.archetype] || 0) + 1;
    if (e.bossKind) {
      bossCount++;
      bossHpSum += Math.max(0, e.hp);
      bossMaxHpSum += Math.max(1, e.maxHp);
      activeBossKind = bossCount > 1 ? 'dvyniai' : e.bossKind;
    }
  }

  let activeCallouts = 0;
  for (let i = 0; i < enemyMgr.callouts.length; i++) {
    if (enemyMgr.callouts[i].active) activeCallouts++;
  }

  const headlightsOnCount = g.cars.filter((c) => c.headlightsOn).length;
  let carsBurning = 0;
  let carsBurnedOut = 0;
  let carsExploded = 0;
  for (let i = 0; i < builtWorld.carStates.length; i++) {
    const st = builtWorld.carStates[i].state;
    if (st === 'burning') carsBurning++;
    else if (st === 'burned_out') carsBurnedOut++;
    else if (st === 'exploded') carsExploded++;
  }

  const vaultEchoCount = player.getVaultEchoTotal();
  const runEchoCount = player.getRunEchoTotal();

  (window as unknown as Record<string, unknown>).__GAME_DEBUG__ = {
    currentLocation,
    vaultEchoCount,
    runEchoCount,
    worldSize: g.worldSize,
    gridSize: g.gridSize,
    seed: g.seed,
    atmosphere: g.atmosphere,
    centerLayout: g.centerLayout,
    roadworkZones: g.roadworkZones.length,
    cafeItems: g.cafeItems.length,
    streetClutter: g.streetClutter.length,
    fps: Math.round(currentFps),
    wave: currentWave,
    totalWaves: TOTAL_WAVES,
    wavePendingSpawns,
    betweenWaveTimer: Number(betweenWaveTimer.toFixed(1)),
    bossActive: bossCount > 0,
    bossKind: activeBossKind,
    bossHpFrac: bossCount > 0 ? Number((bossHpSum / Math.max(1, bossMaxHpSum)).toFixed(3)) : 0,
    continueStreak,
    supplyCrateActive: supplyCrate.active,
    supplyCrateTimer: Number(supplyCrate.timer.toFixed(1)),
    relentlessStage,
    carsTotal: g.cars.length,
    carsHeadlightsOn: headlightsOnCount,
    carsBurning,
    carsBurnedOut,
    carsExploded,
    player: {
      x: Number(player.x.toFixed(2)),
      z: Number(player.z.toFixed(2)),
      hp: Math.round(player.hp),
      contestedHp: Math.round(player.contestedHp),
      suppression: Math.round(player.suppression),
      weapon: player.weapon,
      ammo: player.ammo[player.weapon],
      dashCooldownTimer: Number(player.dashCooldownTimer.toFixed(2)),
      dashActive: player.dashTimer > 0,
      invulnerable: player.isInvulnerable(),
      vaultEchoCount,
      runEchoCount,
      pistolProg: {
        slots: (player.weaponProg.pistol.slots[0] ? 1 : 0) + (player.weaponProg.pistol.slots[1] ? 1 : 0),
        scars: player.weaponProg.pistol.scars.length,
        evolutions: player.weaponProg.pistol.evolutions,
        resonanceLevel: player.getLiveResonanceLevel('pistol'),
        heat: Number(player.weaponProg.pistol.heat.toFixed(1)),
        overheated: player.weaponProg.pistol.overheated
      },
      rifleProg: {
        slots: (player.weaponProg.rifle.slots[0] ? 1 : 0) + (player.weaponProg.rifle.slots[1] ? 1 : 0),
        scars: player.weaponProg.rifle.scars.length,
        evolutions: player.weaponProg.rifle.evolutions,
        resonanceLevel: player.getLiveResonanceLevel('rifle'),
        heat: Number(player.weaponProg.rifle.heat.toFixed(1)),
        overheated: player.weaponProg.rifle.overheated
      }
    },
    run: {
      timeSeconds: Number(runTimeSeconds.toFixed(1)),
      kills: runKills,
      executions: runExecutions,
      wavesCleared
    },
    enemies: {
      total: list.length,
      living,
      alertedCount,
      onScreenCount,
      suppressedCount,
      reloadingCount,
      activeCallouts,
      maxDistFromPlayer: Number(maxDistFromPlayer.toFixed(2)),
      shotsFiredOffScreen: enemyMgr.shotsFiredOffScreen,
      archetypeCounts
    },
    occlusion: {
      fadedTrees: builtWorld.getFadedTreeCount(),
      fadedOccluders: builtWorld.getFadedOccluderCount()
    },
    settings: {
      arenaSize: settings.arenaSize,
      dashCooldown: settings.dashCooldown,
      playerMoveSpeed: settings.playerMoveSpeed,
      firingSpeedMul: settings.firingSpeedMul,
      shotgunEffectiveRange: settings.shotgunEffectiveRange,
      rifleEffectiveRange: settings.rifleEffectiveRange,
      groundSpreadScale: settings.groundSpreadScale,
      rusherSpeed: settings.rusherSpeed,
      enemyProjectileSpeedMul: settings.enemyProjectileSpeedMul,
      rifleFireInterval: settings.rifleFireInterval,
      impactForceMul: settings.impactForceMul,
      hitVignetteStrength: settings.hitVignetteStrength,
      rusherHp: settings.rusherHp,
      shieldHeatCapacity: settings.shieldHeatCapacity,
      shieldRestDuration: settings.shieldRestDuration
    },
    scarConfig: { ...scarConfig },
    fxActive: fx.getActiveCount(),
    groundEchoCount: groundEchoes.length,
    timeScale: Number(timeScale.toFixed(2)),
    executionActive: executionState.active,
    gameState,
    settingsOpen: settingsUI.isOpen,
    inventoryOpen,
    selectedInventoryWeapon
  };
}

const explodingCarColliderIds = new Set<number>();

function applyPlayerDamage(
  damage: number,
  dirX: number,
  dirZ: number,
  kickStrength: number
): void {
  if (gameState !== 'PLAYING' || player.isInvulnerable() || damage <= 0) return;
  const prevHp = player.hp;
  const effDmg = Math.round(damage * player.cursedFragileMul);
  player.hp = Math.max(0, player.hp - effDmg);
  const applied = prevHp - player.hp;
  player.contestedHp = Math.min(playerMaxHp - player.hp, player.contestedHp + applied);
  player.contestedDecayDelay = 2.6;
  player.triggerHitFlinch(dirX, dirZ);

  const hpFrac = playerMaxHp > 0 ? player.hp / playerMaxHp : 0;
  syncVignetteTheme(hpFrac);
  damageVignetteOpacity = Math.min(
    0.96,
    damageVignetteOpacity +
      Math.max(0.42, Math.min(0.7, damage * 0.028)) * settings.hitVignetteStrength
  );
  pixelRenderer.addDirectionalKick(dirX, dirZ, kickStrength);

  const impactY = 1.12 - player.crouchAmount * 0.28;
  if (hpFrac > 0.45) {
    fx.spawnChipBurst(player.x, impactY, player.z, -dirX, -dirZ, 8, 0xd4e2ec, 1.15);
    fx.triggerPointLight(player.x, 1.15, player.z, 0xc8dce8, 3.2, 0.045);
    if (hpFrac <= 0.65) {
      fx.spawnBloodSplatter(player.x, impactY, player.z, dirX, dirZ, 0.6);
    }
  } else {
    if (hpFrac > 0.2) {
      fx.spawnChipBurst(player.x, impactY, player.z, -dirX, -dirZ, 4, 0xd4e2ec, 1.0);
    }
    fx.spawnBloodSplatter(
      player.x,
      impactY,
      player.z,
      dirX,
      dirZ,
      damage >= 24 ? 1.25 : 0.95
    );
  }

  if (player.hp <= 0) {
    player.contestedHp = 0;
    player.contestedDecayDelay = 0;
    enterEndState();
  }
}

const fragEmptyColliderIds = new Set<number>();

function handlePerfectDodge(): void {
  if (player.triggerPerfectDodge()) {
    reticleGoldFlashTimer = 0.35;
    triggerHitstop(0.032);
    fx.spawnChipBurst(player.x, 1.05, player.z, -Math.sin(player.torsoYaw), -Math.cos(player.torsoYaw), 10, 0xffe49a, 1.35);
    fx.triggerPointLight(player.x, 1.25, player.z, 0xffe08a, 5.2, 0.08);
  }
}

function handleEnemyExplosion(cx: number, cz: number, radius: number): void {
  triggerShockwave(cx, cz, 0.92);
  builtWorld.damageStructuresInRadius(cx, cz, radius + 1.4, 90, (hx, hy, hz, dx, dz, info) => {
    fx.spawnStructureHitEffects(hx, hy, hz, dx, dz, info, false);
  });
}

function handleFragDetonation(cx: number, cz: number, _radius: number): void {
  triggerShockwave(cx, cz, 0.95);
  builtWorld.damageStructuresInRadius(cx, cz, 6.2, 120, (hx, hy, hz, dx, dz, info) => {
    fx.spawnStructureHitEffects(hx, hy, hz, dx, dz, info, true);
  });
  enemyMgr.alertNearby(cx, cz, 26, cx, cz);
  const res = enemyMgr.applyExplosionDamage(
    cx,
    cz,
    5.2,
    fragEmptyColliderIds,
    builtWorld.spatialHash,
    settings,
    fx,
    true
  );

  if (res.killCount > 0) {
    player.recordKills(res.killCount);
    if (gameState === 'PLAYING') {
      runKills += res.killCount;
    }
    triggerHitMarker('kill');
  } else if (res.hitCount > 0) {
    triggerHitMarker('normal');
  }

  // Damage/ignite any vehicle within 5.6 units for chain explosions
  for (let j = 0; j < builtWorld.carStates.length; j++) {
    const cs = builtWorld.carStates[j];
    if (cs.state === 'burned_out' || cs.state === 'exploded') continue;
    const cdx = cs.placement.x - cx;
    const cdz = cs.placement.z - cz;
    const cDist = Math.hypot(cdx, cdz);
    if (cDist <= 5.6) {
      const cnx = cDist > 0.001 ? cdx / cDist : 0;
      const cnz = cDist > 0.001 ? cdz / cDist : 1;
      const dmg = Math.round(160 * Math.max(0.55, 1 - cDist / 7.5));
      const carRes = builtWorld.hitCar(j, cs.placement.x, cs.placement.z, cnx, cnz, dmg);
      fx.spawnCarHitEffects(
        cs.placement.x,
        0.95,
        cs.placement.z,
        cnx,
        cnz,
        carRes.carX,
        carRes.carZ,
        carRes.colorHex,
        carRes.brokeHeadlights,
        carRes.brokeGlass,
        carRes.detachedParts,
        carRes.ignited,
        false,
        carRes.detachStage,
        carRes.tireBurst,
        carRes.tireX,
        carRes.tireZ
      );
    }
  }

  triggerHitstop(0.025);
}

function handleCarExplosion(cx: number, cz: number, radius: number, carIdx: number): void {
  triggerShockwave(cx, cz, 1.35);
  fx.spawnCarExplosion(cx, cz, radius);
  builtWorld.damageStructuresInRadius(cx, cz, radius + 1.5, 160, (hx, hy, hz, dx, dz, info) => {
    fx.spawnStructureHitEffects(hx, hy, hz, dx, dz, info, true);
  });
  enemyMgr.alertNearby(cx, cz, 28, cx, cz);

  explodingCarColliderIds.clear();
  const colliders = builtWorld.grid.colliders;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.kind === 'car' && c.refIndex === carIdx) {
      explodingCarColliderIds.add(c.id);
    }
  }

  const expRes = enemyMgr.applyExplosionDamage(
    cx,
    cz,
    radius,
    explodingCarColliderIds,
    builtWorld.spatialHash,
    settings,
    fx,
    false
  );
  if (expRes.killCount > 0) {
    player.recordKills(expRes.killCount);
    if (gameState === 'PLAYING') {
      runKills += expRes.killCount;
    }
    triggerHitMarker('kill');
  } else if (expRes.hitCount > 0) {
    triggerHitMarker('normal');
  }
  triggerHitstop(0.03);

  // Chain blast damage to nearby intact/burning vehicles
  for (let j = 0; j < builtWorld.carStates.length; j++) {
    if (j === carIdx) continue;
    const other = builtWorld.carStates[j];
    if (other.state === 'burned_out' || other.state === 'exploded') continue;
    const cdx = other.placement.x - cx;
    const cdz = other.placement.z - cz;
    const cDist = Math.hypot(cdx, cdz);
    if (cDist <= radius + 1.4) {
      const cnx = cDist > 0.001 ? cdx / cDist : 0;
      const cnz = cDist > 0.001 ? cdz / cDist : 1;
      const falloff = Math.max(0.35, 1 - cDist / (radius + 2.0));
      const res = builtWorld.hitCar(
        j,
        other.placement.x,
        other.placement.z,
        cnx,
        cnz,
        Math.round(58 * falloff)
      );
      fx.spawnCarHitEffects(
        other.placement.x,
        0.9,
        other.placement.z,
        cnx,
        cnz,
        res.carX,
        res.carZ,
        res.colorHex,
        res.brokeHeadlights,
        res.brokeGlass,
        res.detachedParts,
        res.ignited,
        false
      );
    }
  }

  if (gameState === 'PLAYING') {
    const pdx = player.x - cx;
    const pdz = player.z - cz;
    const pDist = Math.hypot(pdx, pdz);
    const pnx = pDist > 0.001 ? pdx / pDist : 0;
    const pnz = pDist > 0.001 ? pdz / pDist : 1;

    const kickScale = Math.max(0.45, settings.cameraKickback);
    pixelRenderer.addDirectionalKick(
      pnx,
      pnz,
      (0.45 + 0.95 * Math.max(0, 1 - pDist / 20)) * kickScale
    );

    if (pDist <= radius) {
      if (player.isInvulnerable()) {
        handlePerfectDodge();
      } else {
        const playerCrouched = player.crouchAmount > 0.45 && player.peekAmount < 0.35;
        const rayDist = Math.max(0.1, pDist - 0.35);
        const highBlock = builtWorld.spatialHash.raycast2D(
          cx,
          cz,
          pnx,
          pnz,
          rayDist,
          -1,
          true,
          explodingCarColliderIds
        );
        const anyBlock =
          highBlock ??
          builtWorld.spatialHash.raycast2D(
            cx,
            cz,
            pnx,
            pnz,
            rayDist,
            -1,
            false,
            explodingCarColliderIds
          );
        const coverMul = anyBlock && playerCrouched ? 0.65 : highBlock ? 0.7 : 1.0;
        const falloff = Math.max(
          0.3,
          1 - (Math.max(0, pDist - 1.5) / Math.max(0.5, radius - 1.5)) * 0.7
        );
        player.applyKnockback(pnx, pnz, 8.8 * falloff * coverMul, builtWorld.spatialHash);
        applyPlayerDamage(Math.round(58 * falloff * coverMul), pnx, pnz, 0.35);
      }
    }
  }
}

const carUpdateCallbacks: CarUpdateCallbacks = {
  emitSmoke: (x, y, z, vx, vy, vz, size, colorHex, maxLife = 1.4, grow = 1.1) => {
    fx.spawnSmoke(x, y, z, vx, vy, vz, size, colorHex, maxLife, grow);
  },
  emitFlame: (x, y, z, vx, vy, vz, size, colorHex, maxLife) => {
    fx.spawnFlame(x, y, z, vx, vy, vz, size, colorHex, maxLife);
  },
  emitSparkBurst: (x, y, z, dirX, dirZ, count, colorHex, speedMul = 1.0) => {
    fx.spawnChipBurst(x, y, z, dirX, dirZ, count, colorHex, speedMul);
  },
  requestFireLight: (x, y, z, colorHex, intensity, distance = 12) => {
    fx.requestFireLight(x, y, z, colorHex, intensity, distance);
  },
  onCarBurnout: (x, z, halfL, halfW) => {
    fx.spawnScorchPatch(x, z, halfL, halfW, 8);
  },
  onCarExplode: (x, z, radius, carIdx) => {
    handleCarExplosion(x, z, radius, carIdx);
  }
};

let studioLaunched = false;

function tick(now: number): void {
  if (studioLaunched) return;
  requestAnimationFrame(tick);

  const rawDt = (now - lastTime) * 0.001;
  lastTime = now;
  const dt = Math.min(0.05, Math.max(0.0005, rawDt));

  // FPS counter
  fpsAccum += rawDt;
  fpsFrames++;
  if (fpsAccum >= 0.4) {
    currentFps = fpsFrames / fpsAccum;
    fpsAccum = 0;
    fpsFrames = 0;
    diagFpsEl.textContent = `${Math.round(currentFps)} FPS`;
    const activeBodies = enemyMgr.getLivingCount() + 1;
    diagCountsEl.textContent = `${activeBodies} bodies · ${fx.getActiveCount()} fx`;
  }

  syncGameState();

  if (hitMarkerTimer > 0) {
    hitMarkerTimer = Math.max(0, hitMarkerTimer - dt);
  }
  if (reticleGoldFlashTimer > 0) {
    reticleGoldFlashTimer = Math.max(0, reticleGoldFlashTimer - dt);
  }
  if (echoToastTimer > 0) {
    echoToastTimer = Math.max(0, echoToastTimer - dt);
    if (echoToastTimer <= 0) {
      echoToastEl.classList.add('hidden');
    }
  }

  // Smoothly decay radial damage vignette
  if (damageVignetteOpacity > 0) {
    damageVignetteOpacity *= Math.exp(-dt * 3.2);
    if (damageVignetteOpacity < 0.005) damageVignetteOpacity = 0;
  }

  // Smoothly decay peripheral radial blast blur (keeps screen center sharp & steady)
  if (shockwaveTimer > 0) {
    shockwaveTimer = Math.max(0, shockwaveTimer - dt);
    const frac = shockwaveTimer / Math.max(0.01, shockwaveMax);
    const ease = frac * frac;
    const op = Math.min(0.95, ease * 0.9 * shockwaveStrength).toFixed(3);
    blastRadialOverlayEl.style.opacity = op;
    shockwaveActiveStyle = true;
  } else if (shockwaveActiveStyle) {
    blastRadialOverlayEl.style.opacity = '0';
    shockwaveActiveStyle = false;
  }

  if (gameState === 'PLAYING') {
    if (hitstopTimer > 0) {
      hitstopTimer = Math.max(0, hitstopTimer - dt);
      pixelRenderer.screenToAimWorld(mouseScreenX, mouseScreenY, aimWorld);
      if (hitstopTimer <= 0 && executionState.active && executionState.impactDone) {
        executionState.active = false;
        executionState.targetId = -1;
        executionState.impactDone = false;
        executionState.recovering = true;
        executionState.recoverElapsed = 0;
        player.setExecutionPose('none', 0);
      }
    } else if (currentLocation === 'HUB') {
      if (waveBannerTimer > 0) {
        waveBannerTimer = Math.max(0, waveBannerTimer - dt);
        if (waveBannerTimer <= 0) {
          waveBannerEl.classList.add('hidden');
        }
      }

      pixelRenderer.screenToAimWorld(mouseScreenX, mouseScreenY, aimWorld);
      const { moveX, moveZ } = getMoveInput();

      player.update(
        dt,
        {
          moveX,
          moveZ,
          firing: false,
          aimWorldX: aimWorld.x,
          aimWorldZ: aimWorld.z
        },
        settings,
        builtWorld,
        builtWorld.spatialHash,
        enemyMgr,
        fx,
        pixelRenderer,
        combatFeedback,
        true
      );

      pixelRenderer.updateFollow(
        dt,
        player.x,
        player.z,
        aimWorld.x,
        aimWorld.z,
        settings.cameraLookAhead * 0.5
      );

      latestHubCallouts = builtWorld.updateHub ? builtWorld.updateHub(dt, player.x, player.z) : [];
      fx.update(dt, handleFragDetonation);
    } else {
      if (executionState.active) {
        const status = enemyMgr.getFinisherTargetStatus(executionState.targetId);
        if (!status.valid) {
          cancelExecutionSequence();
        }
      }

      if (executionState.active && !executionState.impactDone) {
        const status = enemyMgr.getFinisherTargetStatus(executionState.targetId);
        executionState.elapsedReal += dt;
        const rawT = Math.min(
          1,
          executionState.elapsedReal / Math.max(0.01, executionState.durationReal)
        );
        const rampIn = Math.min(1, executionState.elapsedReal / 0.035);
        timeScale = 1.0 + (EXECUTION_SLOWMO_SCALE - 1.0) * rampIn;
        const scaledDt = dt * timeScale;

        const easeT = 1 - Math.pow(1 - rawT, 2.4);
        const desiredX =
          executionState.startX + (executionState.endX - executionState.startX) * easeT;
        const desiredZ =
          executionState.startZ + (executionState.endZ - executionState.startZ) * easeT;
        builtWorld.spatialHash.resolveCircleMove(
          player.x,
          player.z,
          desiredX,
          desiredZ,
          0.46,
          finisherLungeOut
        );
        player.x = finisherLungeOut.x;
        player.z = finisherLungeOut.z;

        const toTx = status.x - player.x;
        const toTz = status.z - player.z;
        if (toTx * toTx + toTz * toTz > 0.0001) {
          const faceYaw = Math.atan2(toTx, toTz);
          player.torsoYaw = faceYaw;
          player.legYaw = faceYaw;
          player.aimYaw = faceYaw;
        }
        player.dashIframeTimer = Math.max(player.dashIframeTimer, 0.35);
        player.setExecutionPose('lunge', easeT);
        player.syncVisualPose(14 * (1 - rawT * 0.5), dt * 22);

        pixelRenderer.screenToAimWorld(mouseScreenX, mouseScreenY, aimWorld);
        pixelRenderer.updateFollow(
          dt,
          player.x,
          player.z,
          status.x,
          status.z,
          settings.cameraLookAhead * 0.75
        );

        runTimeSeconds += scaledDt;
        stepWaveSpawner(scaledDt);
        updateGroundEchoes(scaledDt);
        updateSupplyCrate(scaledDt);

        enemyMgr.update(
          scaledDt,
          player.x,
          player.z,
          false,
          true,
          builtWorld,
          builtWorld.spatialHash,
          fx,
          settings,
          (wx, wy, wz) => pixelRenderer.isWorldPointOnScreen(wx, wy, wz, 0.96),
          (damage, dirX, dirZ) => applyPlayerDamage(damage, dirX, dirZ, 0.28),
          handlePerfectDodge,
          (_isElite) => {
            player.recordKills(1);
            if (gameState === 'PLAYING') {
              runKills++;
            }
          },
          (amount) => {
            player.addSuppression(amount);
          },
          handleEnemyExplosion
        );

        builtWorld.updateCars(scaledDt, carUpdateCallbacks);
        fx.update(scaledDt, handleFragDetonation);

        if (rawT >= 1) {
          player.setExecutionPose('strike', 1.0);
          player.syncVisualPose(0);
          const res = enemyMgr.executeFinisherTarget(
            executionState.targetId,
            player.x,
            player.z,
            builtWorld.spatialHash,
            fx,
            settings
          );
          if (res.executed) {
            const nx = executionState.dirX;
            const nz = executionState.dirZ;
            player.torsoYaw = Math.atan2(nx, nz);
            player.legYaw = player.torsoYaw;
            player.aimYaw = player.torsoYaw;
            player.hp = Math.min(playerMaxHp, player.hp + 25 + player.contestedHp);
            player.contestedHp = 0;
            player.contestedDecayDelay = 0;
            player.refillActiveMagazine(settings);
            runExecutions++;
            runKills++;
            if (res.bossKind === 'budelis') {
              enemyMgr.clearNonBossLiving(fx);
              waveQueue = [];
              wavePendingSpawns = 0;
              waveSpawnTimer = 0;
            }
            if (res.isElite) {
              player.grantFinisherFragCharge();
            } else {
              player.recordKills(1);
            }
            triggerHitMarker('kill');
            triggerHitstop(EXECUTION_HITSTOP_DURATION);
            player.dashIframeTimer = Math.max(player.dashIframeTimer, 0.45);
            pixelRenderer.addDirectionalKick(
              nx,
              nz,
              0.58 * Math.max(0.5, settings.cameraKickback)
            );
            fx.triggerPointLight(res.targetX, 1.2, res.targetZ, 0xffae62, 5.2, 0.09);
            executionState.impactDone = true;
          } else {
            cancelExecutionSequence();
          }
        }
      } else {
        if (executionState.recovering) {
          executionState.recoverElapsed += dt;
          const recT = Math.min(
            1,
            executionState.recoverElapsed / Math.max(0.01, executionState.recoverDuration)
          );
          timeScale = EXECUTION_SLOWMO_SCALE + (1.0 - EXECUTION_SLOWMO_SCALE) * recT;
          if (recT >= 1) {
            executionState.recovering = false;
            timeScale = 1.0;
          }
        } else {
          timeScale = 1.0;
        }

        const scaledDt = dt * timeScale;
        runTimeSeconds += scaledDt;
        stepWaveSpawner(scaledDt);

        // Wave 18 Relentless event: trigger next micro-wave immediately when <= 3 hostiles remain
        if (
          !sandboxWaveHold &&
          relentlessSubWaves.length > 0 &&
          waveQueue.length === 0 &&
          wavePendingSpawns === 0 &&
          enemyMgr.getLivingCount() <= 3
        ) {
          const nextSub = relentlessSubWaves.shift()!;
          relentlessStage++;
          waveQueue = nextSub;
          wavePendingSpawns = countWavePendingSpawns();
          waveSpawnTimer = 0;
          stepWaveSpawner(0);
          showWaveBanner(`WAVE 18 · RELENTLESS (${relentlessStage}/3)`, 2.6);
        }

        // Continuous Run Director (calm opening -> smooth 360° pressure -> timed boss milestones)
        stepContinuousDirector(scaledDt);
        if (waveBannerTimer > 0) {
          waveBannerTimer = Math.max(0, waveBannerTimer - dt);
          if (waveBannerTimer <= 0) {
            waveBannerEl.classList.add('hidden');
          }
        }

        if (gameState === 'PLAYING') {
          // Project cursor onto aim plane every frame
          pixelRenderer.screenToAimWorld(mouseScreenX, mouseScreenY, aimWorld);

          const { moveX, moveZ } = getMoveInput();

          // Update player & weapons
          player.update(
            scaledDt,
            {
              moveX,
              moveZ,
              firing: leftMouseDown,
              aimWorldX: aimWorld.x,
              aimWorldZ: aimWorld.z
            },
            settings,
            builtWorld,
            builtWorld.spatialHash,
            enemyMgr,
            fx,
            pixelRenderer,
            combatFeedback,
            false
          );

          // Running feet physically kick up & scatter decomposed corpse dust piles
          const pMoveSpd = Math.hypot(player.vx, player.vz);
          if (pMoveSpd > 0.35) {
            fx.disturbDustMounds(
              player.x,
              player.z,
              0.92,
              player.vx,
              player.vz,
              Math.min(0.65, scaledDt * pMoveSpd * 0.95)
            );
          }

          updateGroundEchoes(scaledDt);
          updateSupplyCrate(scaledDt);
          updateXpShards(scaledDt);
          updateDashMines(scaledDt);

          // Update smooth follow camera BEFORE enemy viewport visibility checks
          pixelRenderer.updateFollow(
            dt,
            player.x,
            player.z,
            aimWorld.x,
            aimWorld.z,
            settings.cameraLookAhead
          );

          // Refresh BFS Flow Field ~4Hz so enemies smoothly path around obstacles
          flowFieldAccum -= scaledDt;
          if (flowFieldAccum <= 0) {
            flowFieldAccum = 0.25;
            builtWorld.spatialHash.updateFlowField(player.x, player.z);
          }

          // Update enemies & tactical AI
          enemyMgr.update(
            scaledDt,
            player.x,
            player.z,
            player.crouchAmount > 0.5 && player.peekAmount < 0.25,
            player.isInvulnerable(),
            builtWorld,
            builtWorld.spatialHash,
            fx,
            settings,
            (wx, wy, wz) => pixelRenderer.isWorldPointOnScreen(wx, wy, wz, 0.96),
            (damage, dirX, dirZ) => applyPlayerDamage(damage, dirX, dirZ, 0.28),
            handlePerfectDodge,
            (_isElite) => {
              player.recordKills(1);
              if (gameState === 'PLAYING') {
                runKills++;
              }
            },
            (amount) => {
              player.addSuppression(amount);
            },
            handleEnemyExplosion
          );

          // Update cars (wobble, smoking, fire, burnout & 100% explosions)
          builtWorld.updateCars(scaledDt, carUpdateCallbacks);

          // Update FX pools & handle Frag grenade detonations
          fx.update(scaledDt, handleFragDetonation);
        }
      }
    }
  } else if (gameState === 'GAME_OVER' || gameState === 'CHECKPOINT' || gameState === 'VICTORY') {
    if (currentLocation === 'SQUARE') {
      builtWorld.updateCars(dt, carUpdateCallbacks);
    }
    fx.update(dt, handleFragDetonation);
  }

  // Update tree canopy & high wall/column occlusion fade (player + combat enemies)
  const camDir = pixelRenderer.getCamForwardXZ();
  enemyMgr.collectCanopyFadeTargets(player.x, player.z, canopyEnemyTargets);
  builtWorld.updateTrees(
    dt,
    player.x,
    player.z,
    aimWorld.x,
    aimWorld.z,
    camDir.x,
    camDir.z,
    canopyEnemyTargets,
    settings
  );
  builtWorld.updateOccluders(
    dt,
    player.x,
    player.z,
    aimWorld.x,
    aimWorld.z,
    camDir.x,
    camDir.z,
    canopyEnemyTargets
  );

  if (currentLocation === 'SQUARE' && gameState !== 'PAUSED') {
    fx.updateWeather(dt, player.x, player.z);
  }

  updateHudAndReticle();
  updateEnemyCallouts();

  debugStateAccum += Math.max(0, rawDt);
  if (debugStateAccum >= 0.25) {
    debugStateAccum = 0;
    exposeDebugState();
  }

  pixelRenderer.render();
}

requestAnimationFrame(tick);

}
