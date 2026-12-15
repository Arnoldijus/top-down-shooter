import * as THREE from 'three';
import { EnemyManager } from './enemies';
import { FxPoolManager } from './particles';
import { PlayerController } from './player';
import { PixelRenderer } from './renderer';
import { SettingsUI } from './settingsUI';
import {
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

type GameState = 'MAIN_MENU' | 'PLAYING' | 'PAUSED' | 'CHECKPOINT' | 'GAME_OVER';

const gameRootEl = document.getElementById('game-root')!;
const diagDot = document.getElementById('diag-webgl-dot')!;
const diagWebglText = document.getElementById('diag-webgl-text')!;
const diagFpsEl = document.getElementById('diag-fps')!;
const diagCountsEl = document.getElementById('diag-counts')!;
const diagErrorEl = document.getElementById('diag-error')!;

const subareaLabelEl = document.getElementById('subarea-label')!;
const waveLabelEl = document.getElementById('wave-label')!;
const wavePips = Array.from(document.querySelectorAll<HTMLElement>('#wave-pips .wave-pip'));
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
let hubPromptVisible = false;
let hubPromptLastText = '';
let hubPromptLastLocked = false;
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

let sceneHemiLight: THREE.HemisphereLight | null = null;
let sceneDirLight: THREE.DirectionalLight | null = null;
for (let i = 0; i < pixelRenderer.scene.children.length; i++) {
  const ch = pixelRenderer.scene.children[i];
  if (ch instanceof THREE.HemisphereLight) sceneHemiLight = ch;
  else if (ch instanceof THREE.DirectionalLight) sceneDirLight = ch;
}

const fx = new FxPoolManager();
pixelRenderer.scene.add(fx.group);

let currentSeed = 20261211;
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

function applyLocationLighting(loc: LocationId): void {
  if (loc === 'HUB') {
    if (sceneHemiLight) {
      sceneHemiLight.color.setHex(0x6c7482);
      sceneHemiLight.groundColor.setHex(0x2d241c);
      sceneHemiLight.intensity = 0.56;
    }
    if (sceneDirLight) {
      sceneDirLight.color.setHex(0x9fb8d2);
      sceneDirLight.intensity = 0.42;
    }
    pixelRenderer.scene.background = new THREE.Color(0x121519);
    pixelRenderer.scene.fog = new THREE.FogExp2(0x121519, 0.0075);
    pixelRenderer.renderer.setClearColor(0x121519, 1);
  } else {
    if (sceneHemiLight) {
      sceneHemiLight.color.setHex(0xb2c5d1);
      sceneHemiLight.groundColor.setHex(0x454d44);
      sceneHemiLight.intensity = 1.32;
    }
    if (sceneDirLight) {
      sceneDirLight.color.setHex(0xdce6ec);
      sceneDirLight.intensity = 1.12;
    }
    pixelRenderer.scene.background = new THREE.Color(0x242c32);
    pixelRenderer.scene.fog = new THREE.FogExp2(0x242c32, 0.0105);
    pixelRenderer.renderer.setClearColor(0x232b31, 1);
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

const combatFeedback: CombatFeedback = {
  onHitMarker: (kind) => triggerHitMarker(kind),
  onHitstop: (duration) => triggerHitstop(duration),
  onKill: (count) => {
    if (gameState === 'PLAYING' && count > 0) {
      runKills += count;
    }
  }
};

// Strictly 4-wave timed spawn architecture & run statistics
type WaveUnitSpec = { archetype: EnemyArchetype; street: 0 | 1 | 2 };
type TimedSpawnEntry = { delay: number; units: WaveUnitSpec[] };
let currentWave = 1;
let betweenWaveTimer = 0;
let lastIntermissionSec = -1;
let waveBannerTimer = 0;
let waveQueue: TimedSpawnEntry[] = [];
let waveSpawnTimer = 0;
let wavePendingSpawns = 0;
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

let inventoryOpen = false;
let selectedInventoryWeapon: WeaponId = 'pistol';
let invFeedbackMsg = '';

function showEchoToast(text: string, duration = 2.8): void {
  echoToastEl.textContent = text;
  echoToastEl.classList.remove('hidden');
  echoToastTimer = duration;
}

function clearGroundEchoes(): void {
  for (let i = 0; i < groundEchoes.length; i++) {
    pixelRenderer.scene.remove(groundEchoes[i].mesh);
  }
  groundEchoes.length = 0;
}

function spawnRandomEchoNearPlayer(): void {
  const echo = rollWeightedEcho();
  const sh = builtWorld.spatialHash;
  const maxBound = builtWorld.grid.halfWorld - 1.5;
  const baseAng = Math.random() * Math.PI * 2;
  let sx = player.x;
  let sz = player.z;
  let placed = false;

  for (let i = 0; i < 12; i++) {
    const ang = baseAng + (i * Math.PI * 2) / 12;
    const dist = 2.0 + Math.random() * 0.8;
    const tx = player.x + Math.cos(ang) * dist;
    const tz = player.z + Math.sin(ang) * dist;
    if (Math.abs(tx) > maxBound || Math.abs(tz) > maxBound) continue;
    if (!sh.isWalkableCell(tx, tz) || sh.isPointBlocked(tx, tz, 0.45)) continue;
    sx = tx;
    sz = tz;
    placed = true;
    break;
  }

  if (!placed) {
    sh.resolveCircleMove(
      player.x,
      player.z,
      player.x + Math.cos(baseAng) * 2.2,
      player.z + Math.sin(baseAng) * 2.2,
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
  showEchoToast(`ECHO DROPPED: ${echo.name}`, 2.2);
  exposeDebugState();
}

function persistPlayerProgress(): void {
  if (player) {
    savePlayerSave(player.exportSaveData());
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

  const canEvolve = prog.slots[0] !== null && prog.slots[1] !== null;
  btnEvolveWeaponEl.disabled = !canEvolve;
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
      armored: u.archetype === 'heavy',
      archetype: u.archetype,
      weapon:
        u.archetype === 'heavy' || u.archetype === 'grenadier'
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
  currentWave = Math.max(1, waveNum);
  const cycle = Math.floor((currentWave - 1) / 4);
  const archetypeIdx = (currentWave - 1) % 4;
  sandboxWaveHold = false;
  waveQueue = [];

  if (archetypeIdx === 0) {
    // Wave 1 archetype: Rushers (scales smoothly across cycles)
    const count = 12 + Math.min(20, cycle * 4);
    const interval = Math.max(0.95, 1.5 - cycle * 0.12);
    for (let i = 0; i < count; i++) {
      const units: WaveUnitSpec[] = [{ archetype: 'rusher', street: (i % 2) as 0 | 1 }];
      if (cycle > 0 && i === Math.floor(count * 0.5)) {
        const extraGren = Math.min(2, cycle);
        for (let g = 0; g < extraGren; g++) {
          units.push({ archetype: 'grenadier', street: ((g + 1) % 3) as 0 | 1 | 2 });
        }
      }
      waveQueue.push({
        delay: i === 0 ? 0 : interval,
        units
      });
    }
    showWaveBanner(
      cycle === 0
        ? `WAVE ${currentWave} · THE FIRST SWARM`
        : `WAVE ${currentWave} · CYCLE ${cycle + 1} SWARM`
    );
  } else if (archetypeIdx === 1) {
    // Wave 2 archetype: Paired Rushers across all 3 streets
    const pairs = 12 + Math.min(8, cycle * 2);
    const interval = Math.max(1.0, 1.5 - cycle * 0.1);
    for (let i = 0; i < pairs; i++) {
      const sA = (i % 3) as 0 | 1 | 2;
      const sB = ((i + 1) % 3) as 0 | 1 | 2;
      const units: WaveUnitSpec[] = [
        { archetype: 'rusher', street: sA },
        { archetype: 'rusher', street: sB }
      ];
      if (cycle > 0 && i === Math.floor(pairs * 0.5)) {
        const extraGren = Math.min(3, cycle);
        for (let g = 0; g < extraGren; g++) {
          units.push({ archetype: 'grenadier', street: (g % 3) as 0 | 1 | 2 });
        }
      }
      waveQueue.push({
        delay: i === 0 ? 0 : interval,
        units
      });
    }
    showWaveBanner(`WAVE ${currentWave} · ESCALATED PRESSURE`);
  } else if (archetypeIdx === 2) {
    // Wave 3 archetype: Rushers + Riot Shields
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

    if (cycle > 0) {
      const extraShields = Math.min(4, cycle);
      const extraRushers = Math.min(12, cycle * 4);
      for (let es = 0; es < extraShields; es++) {
        waveQueue.push({
          delay: 1.5,
          units: [
            { archetype: 'shield', street: (es % 3) as 0 | 1 | 2 },
            { archetype: 'rusher', street: ((es + 1) % 3) as 0 | 1 | 2 }
          ]
        });
      }
      for (let er = 0; er < extraRushers; er += 2) {
        waveQueue.push({
          delay: 1.4,
          units: [
            { archetype: 'rusher', street: (er % 3) as 0 | 1 | 2 },
            { archetype: 'rusher', street: ((er + 2) % 3) as 0 | 1 | 2 }
          ]
        });
      }
    }
    showWaveBanner(`WAVE ${currentWave} · ENTER THE RIOT SHIELDS`);
  } else {
    // Wave 4 archetype: Riot Shields + Heavy Suppressors (zero Rushers)
    const firstBatch: WaveUnitSpec[] = [
      { archetype: 'shield', street: 0 },
      { archetype: 'shield', street: 1 },
      { archetype: 'heavy', street: 2 }
    ];
    const extraHeavies = Math.min(3, cycle);
    for (let h = 0; h < extraHeavies; h++) {
      firstBatch.push({ archetype: 'heavy', street: (h % 2) as 0 | 1 });
    }
    waveQueue.push({ delay: 0, units: firstBatch });

    const secondBatch: WaveUnitSpec[] = [{ archetype: 'shield', street: 0 }];
    const extraShields = Math.min(4, cycle);
    for (let sh = 0; sh < extraShields; sh++) {
      secondBatch.push({ archetype: 'shield', street: ((sh + 1) % 3) as 0 | 1 | 2 });
    }
    waveQueue.push({ delay: 4.0, units: secondBatch });

    showWaveBanner(`WAVE ${currentWave} · THE HEAVY SUPPRESSOR`);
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
  echoToastEl.classList.add('hidden');
  echoToastTimer = 0;
  invFeedbackMsg = '';
  fx.clearPersistentClutter();

  currentLocation = location;
  applyLocationLighting(location);
  gameRootEl.classList.toggle('in-hub', location === 'HUB');
  hudHintsEl.textContent =
    location === 'HUB'
      ? 'WASD Move · Space Dash · E Interact · I Echo Vault / Inventory · J Settings'
      : 'WASD Move · Space Dash · F/Shift Shove · E Finisher · LMB Fire · RMB/G Frag · R Reload · 1/2 Weapon · C Crouch · I Inventory · J Settings';

  const grid = location === 'HUB' ? generateTownHallHub(seed) : generateWorld(seed, settings.arenaSize);
  builtWorld = buildWorldScene(grid, settings);
  pixelRenderer.scene.add(builtWorld.group);

  enemyMgr = new EnemyManager([]);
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
  sandboxWaveHold = false;
  hitMarkerTimer = 0;
  reticleGoldFlashTimer = 0;
  hitstopTimer = 0;
  if (location === 'SQUARE' && startCombat) {
    runTimeSeconds = 0;
    runKills = 0;
    runExecutions = 0;
    wavesCleared = 0;
  }

  pixelRenderer.snapFocus(player.x, player.z);
  if (location === 'SQUARE' && startCombat) {
    startWave(1);
  } else {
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
  if (currentLocation !== 'SQUARE') {
    showEchoToast('MAP REGENERATION AVAILABLE IN ROTUŠĖS AIKŠTĖ', 2.2);
    return;
  }
  currentSeed = ((currentSeed * 1664525 + 1013904223) >>> 0) || 1337;
  loadLocation('SQUARE', { seed: currentSeed, startCombat, clearRunEchoes: false });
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
    enemyMgr.clearAllLiving();
    waveQueue = [];
    waveSpawnTimer = 0;
    wavePendingSpawns = 0;
    betweenWaveTimer = 0;
    lastIntermissionSec = -1;
    const nextWave = currentWave + 1;
    wavesCleared = Math.max(wavesCleared, currentWave);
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
    if (gameState === 'GAME_OVER' || gameState === 'CHECKPOINT') {
      gameState = settingsUI.isOpen || inventoryOpen ? 'PAUSED' : 'PLAYING';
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
    gameState = 'PLAYING';
    loadLocation('HUB', { seed: currentSeed, startCombat: false, clearRunEchoes: true });
    syncOverlayUi();
    updateHudAndReticle();
    showEchoToast('NEW GAME · ALL PROGRESS RESET', 3.0);
    debugStateAccum = 0;
    exposeDebugState();
  }
});

// Input tracking
const keys = new Set<string>();
let mouseScreenX = window.innerWidth * 0.56;
let mouseScreenY = window.innerHeight * 0.44;
let leftMouseDown = false;
const aimWorld = { x: player.x, z: player.z + 6 };

function getMoveInput(): { moveX: number; moveZ: number } {
  let moveX = 0;
  let moveZ = 0;
  if (gameState === 'PLAYING') {
    if (keys.has('KeyW') || keys.has('ArrowUp')) moveZ -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) moveZ += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) moveX -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) moveX += 1;
  }
  return { moveX, moveZ };
}

// FPS & HUD update helpers
let lastTime = performance.now();
let fpsAccum = 0;
let fpsFrames = 0;
let currentFps = 60;
let debugStateAccum = 0.25;
const barrelScreen = { x: 0, y: 0 };
const finisherLungeOut = { x: 0, z: 0 };

function syncOverlayUi(): void {
  const onMenu = gameState === 'MAIN_MENU';
  const onCheckpoint = gameState === 'CHECKPOINT';
  const onEnd = gameState === 'GAME_OVER';
  mainMenuOverlayEl.classList.toggle('hidden', !onMenu);
  checkpointOverlayEl.classList.toggle('hidden', !onCheckpoint);
  endScreenOverlayEl.classList.toggle('hidden', !onEnd);
  inventoryOverlayEl.classList.toggle('hidden', !inventoryOpen);
  gameRootEl.classList.toggle('menu-open', onMenu || onCheckpoint || onEnd || inventoryOpen);
}

function syncGameState(): void {
  if (gameState === 'PLAYING' || gameState === 'PAUSED') {
    gameState = settingsUI.isOpen || inventoryOpen ? 'PAUSED' : 'PLAYING';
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
  checkpointTitleEl.textContent = `WAVE ${wavesCleared} CLEARED`;
  checkpointSubtitleEl.textContent = bonusEchoName
    ? `BONUS ECHO EARNED: ${bonusEchoName.toUpperCase()} · EXTRACT TO VAULT OR CONTINUE`
    : 'BANK RUN ECHOES AT TOWN HALL OR CONTINUE INTO NEXT 4 WAVES';
  cpStatWavesEl.textContent = String(wavesCleared);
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
  leftMouseDown = false;
  keys.clear();
  inventoryOpen = false;
  if (settingsUI.isOpen) {
    settingsUI.setOpen(false);
  }
  hideAllCallouts();
  waveBannerEl.classList.add('hidden');
  waveBannerTimer = 0;
  echoToastEl.classList.add('hidden');
  echoToastTimer = 0;

  const lostEchoCount = player.getRunEchoTotal();
  player.clearRunEchoes();
  persistPlayerProgress();

  endScreenTitleEl.textContent = 'GAME OVER // DOWN';
  endScreenTitleEl.classList.remove('victory');
  endScreenTitleEl.classList.add('gameover');
  endScreenSubtitleEl.textContent =
    lostEchoCount > 0
      ? `FELL ON WAVE ${currentWave} · ${lostEchoCount} UNBANKED ECHO${lostEchoCount === 1 ? '' : 'ES'} LOST (VAULT SAFE)`
      : `FELL ON WAVE ${currentWave} · TOWN HALL VAULT & SCARS PRESERVED`;

  statTimeEl.textContent = formatRunTime(runTimeSeconds);
  statKillsEl.textContent = String(runKills);
  statExecutionsEl.textContent = String(runExecutions);
  statWavesEl.textContent = String(wavesCleared);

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
  gameState = 'PLAYING';
  keys.clear();
  leftMouseDown = false;
  syncOverlayUi();
  startWave(currentWave + 1);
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
  if (gameState === 'GAME_OVER') {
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
  if (code === 'KeyN' && currentLocation === 'SQUARE' && !executionState.active) {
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

  // Unified spread reticle at projected barrel aim point + subtle cursor dot (Square combat only)
  if (gameState === 'PLAYING' && currentLocation === 'SQUARE') {
    const aimDist = Math.hypot(aimWorld.x - player.x, aimWorld.z - player.z);
    const maxEffRange = player.getEffectiveRange(player.weapon, settings);
    const bp = player.getBarrelPointAtDistance(aimDist, maxEffRange);
    pixelRenderer.worldToScreen(bp.x, bp.y, bp.z, barrelScreen);
    reticleSvg.style.display = 'block';
    reticleSvg.style.left = `${barrelScreen.x}px`;
    reticleSvg.style.top = `${barrelScreen.y}px`;
    barrelMarkerEl.style.display = 'block';
  } else {
    reticleSvg.style.display = 'none';
    barrelMarkerEl.style.display = 'none';
  }

  // Sub-area name, 4-wave block progress indicator & remaining hostiles
  if (currentLocation === 'HUB') {
    subareaLabelEl.textContent = 'VILNIUS TOWN HALL · INTERIOR';
  } else {
    const g = builtWorld.grid;
    const gx = Math.max(0, Math.min(g.gridSize - 1, Math.floor((player.x + g.halfWorld) / g.cellSize)));
    const gz = Math.max(0, Math.min(g.gridSize - 1, Math.floor((player.z + g.halfWorld) / g.cellSize)));
    const cIdx = gz * g.gridSize + gx;
    const subId = INDEX_TO_SUBAREA[g.subAreas[cIdx]] || 'rotuses_plaza';
    subareaLabelEl.textContent = SUBAREA_NAMES[subId];

    waveLabelEl.textContent = `WAVE ${currentWave}`;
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
    enemyRemainingEl.textContent = `HOSTILES: ${enemyMgr.getLivingCount() + wavePendingSpawns}`;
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
    if (finisherPromptVisible) {
      finisherPromptVisible = false;
      finisherPromptInRange = false;
      finisherPromptEl.classList.add('hidden');
      finisherPromptEl.classList.remove('in-range');
    }
    return;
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
      const inRange = bestFinDistSq <= 4.0 * 4.0;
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
    fps: Math.round(currentFps),
    wave: currentWave,
    wavePendingSpawns,
    betweenWaveTimer: Number(betweenWaveTimer.toFixed(1)),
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
  player.hp = Math.max(0, player.hp - damage);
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
    reticleGoldFlashTimer = 0.25;
  }
}

function handleFragDetonation(cx: number, cz: number, _radius: number): void {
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

  const pdx = player.x - cx;
  const pdz = player.z - cz;
  const pDist = Math.hypot(pdx, pdz);
  const pnx = pDist > 0.001 ? pdx / pDist : 0;
  const pnz = pDist > 0.001 ? pdz / pDist : 1;
  pixelRenderer.addDirectionalKick(
    pnx,
    pnz,
    (0.32 + 0.65 * Math.max(0, 1 - pDist / 18)) * Math.max(0.45, settings.cameraKickback)
  );
  triggerHitstop(0.03);
}

function handleCarExplosion(cx: number, cz: number, radius: number, carIdx: number): void {
  fx.spawnCarExplosion(cx, cz, radius);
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

function tick(now: number): void {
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
          }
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

        // Wave banner fadeout, 3.5-second between-wave intermission, or 4-Wave Extraction Checkpoint
        if (
          !sandboxWaveHold &&
          waveQueue.length === 0 &&
          wavePendingSpawns === 0 &&
          enemyMgr.getLivingCount() === 0
        ) {
          if (currentWave % 4 === 0) {
            wavesCleared = Math.max(wavesCleared, currentWave);
            for (let i = groundEchoes.length - 1; i >= 0; i--) {
              player.addRunEcho(groundEchoes[i].echo.id, 1);
              pixelRenderer.scene.remove(groundEchoes[i].mesh);
            }
            groundEchoes.length = 0;
            const bonusEcho = rollWeightedEcho();
            player.addRunEcho(bonusEcho.id, 1);
            enterCheckpointState(bonusEcho.name);
          } else if (betweenWaveTimer <= 0) {
            wavesCleared = Math.max(wavesCleared, currentWave);
            spawnRandomEchoNearPlayer();
            betweenWaveTimer = 3.5;
            lastIntermissionSec = Math.ceil(betweenWaveTimer);
            waveBannerTimer = 0;
            waveBannerEl.textContent = `WAVE ${currentWave} CLEARED · NEXT WAVE IN ${lastIntermissionSec}s`;
            waveBannerEl.classList.remove('hidden');
          } else {
            betweenWaveTimer -= scaledDt;
            if (betweenWaveTimer <= 0) {
              betweenWaveTimer = 0;
              lastIntermissionSec = -1;
              startWave(currentWave + 1);
            } else {
              const secs = Math.max(1, Math.ceil(betweenWaveTimer));
              if (secs !== lastIntermissionSec) {
                lastIntermissionSec = secs;
                waveBannerEl.textContent = `WAVE ${currentWave} CLEARED · NEXT WAVE IN ${secs}s`;
              }
              waveBannerEl.classList.remove('hidden');
            }
          }
        } else if (waveBannerTimer > 0) {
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

          updateGroundEchoes(scaledDt);

          // Update smooth follow camera BEFORE enemy viewport visibility checks
          pixelRenderer.updateFollow(
            dt,
            player.x,
            player.z,
            aimWorld.x,
            aimWorld.z,
            settings.cameraLookAhead
          );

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
            }
          );

          // Update cars (wobble, smoking, fire, burnout & 100% explosions)
          builtWorld.updateCars(scaledDt, carUpdateCallbacks);

          // Update FX pools & handle Frag grenade detonations
          fx.update(scaledDt, handleFragDetonation);
        }
      }
    }
  } else if (gameState === 'GAME_OVER' || gameState === 'CHECKPOINT') {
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
