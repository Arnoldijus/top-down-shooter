import { EnemyManager } from './enemies';
import { FxPoolManager } from './particles';
import { PlayerController } from './player';
import { PixelRenderer } from './renderer';
import { SettingsUI } from './settingsUI';
import {
  DEFAULT_SETTINGS,
  EnemyArchetype,
  EnemyCanopyTarget,
  EnemySpawn,
  GameSettings,
  SUBAREA_NAMES
} from './types';
import { buildWorldScene, BuiltWorld, CarUpdateCallbacks } from './worldBuilder';
import { generateWorld, INDEX_TO_SUBAREA } from './worldGen';

type GameState = 'PLAYING' | 'PAUSED' | 'DEAD';

const diagDot = document.getElementById('diag-webgl-dot')!;
const diagWebglText = document.getElementById('diag-webgl-text')!;
const diagFpsEl = document.getElementById('diag-fps')!;
const diagCountsEl = document.getElementById('diag-counts')!;
const diagErrorEl = document.getElementById('diag-error')!;

const subareaLabelEl = document.getElementById('subarea-label')!;
const waveLabelEl = document.getElementById('wave-label')!;
const waveBannerEl = document.getElementById('wave-banner')!;
const enemyRemainingEl = document.getElementById('enemy-remaining')!;
const coverBadgeEl = document.getElementById('cover-badge')!;
const weaponNameEl = document.getElementById('weapon-name')!;
const ammoCurrentEl = document.getElementById('ammo-current')!;
const ammoMaxEl = document.getElementById('ammo-max')!;
const reloadTrackEl = document.getElementById('reload-bar-track')!;
const reloadFillEl = document.getElementById('reload-bar-fill')!;
const dashBarFillEl = document.getElementById('dash-bar-fill')!;
const dashStatusEl = document.getElementById('dash-status')!;
const cryoPips = Array.from(document.querySelectorAll<HTMLElement>('.cryo-pip'));
const hpValueEl = document.getElementById('hp-value')!;
const hpBarFillEl = document.getElementById('hp-bar-fill')!;
const damageVignetteEl = document.getElementById('damage-vignette')!;
const calloutLayerEl = document.getElementById('callout-layer')!;
const deathOverlayEl = document.getElementById('death-overlay')!;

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

function hideAllCallouts(): void {
  for (let i = 0; i < CALLOUT_POOL_SIZE; i++) {
    if (calloutVisible[i]) {
      calloutEls[i].style.display = 'none';
      calloutVisible[i] = false;
    }
  }
}

const reticleSvg = document.getElementById('reticle-svg') as unknown as SVGSVGElement;
const retTop = document.getElementById('ret-top')!;
const retBottom = document.getElementById('ret-bottom')!;
const retLeft = document.getElementById('ret-left')!;
const retRight = document.getElementById('ret-right')!;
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

const fx = new FxPoolManager();
pixelRenderer.scene.add(fx.group);

let currentSeed = 20261211;
let builtWorld!: BuiltWorld;
let enemyMgr!: EnemyManager;
let player!: PlayerController;
let gameState: GameState = 'PLAYING';
let playerMaxHp = 100;
let damageVignetteOpacity = 0;
let lastVignetteOpacity = -1;

// Staged street-by-street wave state
let currentWave = 1;
let betweenWaveTimer = 0;
let waveBannerTimer = 0;

function showWaveBanner(text: string, duration = 3.2): void {
  waveBannerEl.textContent = text;
  waveBannerEl.classList.remove('hidden');
  waveBannerTimer = duration;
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

function spawnWave(waveNum: number): void {
  currentWave = waveNum;
  const g = builtWorld.grid;

  // Staged street-by-street wave plan:
  // Wave 1: Basic Troopers ONLY from 1 street (Street 0: Vokiečių g. bottom-left)
  // Wave 2: Basic Troopers from 2 streets (Street 0 + Street 1: Didžioji g. bottom-right)
  // Wave 3+: Introduce Rushers & Heavies and open Street 2 (Stiklių alley east side)
  const units: Array<{ archetype: EnemyArchetype; street: 0 | 1 | 2 }> = [];
  if (waveNum === 1) {
    for (let i = 0; i < 5; i++) units.push({ archetype: 'trooper', street: 0 });
    showWaveBanner('WAVE 1 · VOKIEČIŲ G.');
  } else if (waveNum === 2) {
    for (let i = 0; i < 7; i++) {
      units.push({ archetype: 'trooper', street: (i % 2) as 0 | 1 });
    }
    showWaveBanner('WAVE 2 · VOKIEČIŲ G. + DIDŽIOJI G.');
  } else {
    const troopers = Math.min(8, 4 + (waveNum - 2));
    const rushers = Math.min(4, 1 + Math.floor((waveNum - 2) * 0.8));
    const heavies = Math.min(3, Math.floor((waveNum - 1) * 0.6));
    let cursor = 0;
    for (let i = 0; i < troopers; i++) {
      units.push({ archetype: 'trooper', street: (cursor++ % 3) as 0 | 1 | 2 });
    }
    for (let i = 0; i < rushers; i++) {
      units.push({ archetype: 'rusher', street: (cursor++ % 3) as 0 | 1 | 2 });
    }
    for (let i = 0; i < heavies; i++) {
      units.push({ archetype: 'heavy', street: (cursor++ % 3) as 0 | 1 | 2 });
    }
    showWaveBanner(`WAVE ${waveNum} · ALL 3 STREETS ACTIVE`);
  }

  const perStreetCursor = [0, 0, 0];
  const clusterAnchors = new Map<string, { x: number; z: number; ang: number }>();
  const usedSpawns: Array<{ x: number; z: number }> = [];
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
      weapon: u.archetype === 'heavy' ? 'rifle' : u.archetype === 'rusher' ? 'pistol' : i % 2 === 0 ? 'pistol' : 'rifle',
      subArea: basePt.subArea,
      coverX: placed.x,
      coverZ: placed.z,
      hasCover: false,
      startAlerted: true
    };
    enemyMgr.spawnWaveUnit(spawn, player.x, player.z);
  }
}

function buildOrRebuildWorld(seed: number): void {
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
  fx.clearPersistentClutter();

  const grid = generateWorld(seed, settings.arenaSize);
  builtWorld = buildWorldScene(grid, settings);
  pixelRenderer.scene.add(builtWorld.group);

  enemyMgr = new EnemyManager([]);
  pixelRenderer.scene.add(enemyMgr.group);

  if (!player) {
    player = new PlayerController(
      grid.playerSpawn.x,
      grid.playerSpawn.z,
      grid.playerSpawn.yaw,
      settings
    );
    pixelRenderer.scene.add(player.root);
    playerMaxHp = Math.max(1, player.hp);
  } else {
    player.resetForNewMap(
      grid.playerSpawn.x,
      grid.playerSpawn.z,
      grid.playerSpawn.yaw,
      settings
    );
    player.hp = playerMaxHp;
  }

  betweenWaveTimer = 0;
  pixelRenderer.snapFocus(player.x, player.z);
  spawnWave(1);
  damageVignetteOpacity = 0;
  lastVignetteOpacity = 0;
  damageVignetteEl.style.opacity = '0';
  deathOverlayEl.classList.add('hidden');
  if (gameState === 'DEAD') {
    gameState = 'PLAYING';
  }
}

buildOrRebuildWorld(currentSeed);

function regenerateMap(): void {
  currentSeed = ((currentSeed * 1664525 + 1013904223) >>> 0) || 1337;
  buildOrRebuildWorld(currentSeed);
}

const settingsUI = new SettingsUI(settings, {
  onSettingChanged: (key, needsRegen) => {
    if (key === 'dirtGrassDensity') {
      builtWorld.updateGrassDensity(settings.dirtGrassDensity);
    } else if (key === 'renderHeight') {
      pixelRenderer.setRenderHeight(settings.renderHeight);
    } else if (needsRegen) {
      buildOrRebuildWorld(currentSeed);
    }
  },
  onRegenerateMap: () => {
    regenerateMap();
  },
  onReset: () => {
    builtWorld.updateGrassDensity(settings.dirtGrassDensity);
    pixelRenderer.setRenderHeight(settings.renderHeight);
    buildOrRebuildWorld(currentSeed);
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

function syncGameState(): void {
  if (gameState !== 'DEAD') {
    gameState = settingsUI.isOpen ? 'PAUSED' : 'PLAYING';
  }
}

function enterDeadState(): void {
  if (gameState === 'DEAD') return;
  gameState = 'DEAD';
  leftMouseDown = false;
  keys.clear();
  if (settingsUI.isOpen) {
    settingsUI.setOpen(false);
  }
  hideAllCallouts();
  deathOverlayEl.classList.remove('hidden');
  debugStateAccum = 0;
  exposeDebugState();
}

function restartSession(): void {
  keys.clear();
  leftMouseDown = false;
  buildOrRebuildWorld(currentSeed);
  gameState = 'PLAYING';
  debugStateAccum = 0;
  exposeDebugState();
}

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
  if (gameState !== 'PLAYING') return;
  if (Math.abs(e.deltaY) > 4) {
    player.switchWeapon(player.weapon === 'pistol' ? 'rifle' : 'pistol');
  }
});

window.addEventListener('keydown', (e) => {
  const code = e.code;
  if (gameState === 'DEAD') {
    if ((code === 'KeyR' || code === 'Space') && !e.repeat) {
      e.preventDefault();
      restartSession();
    }
    return;
  }
  if (code === 'KeyJ') {
    settingsUI.toggle();
    syncGameState();
    leftMouseDown = false;
    keys.clear();
    return;
  }
  if (code === 'Escape' && settingsUI.isOpen) {
    settingsUI.setOpen(false);
    syncGameState();
    return;
  }
  if (code === 'KeyN') {
    regenerateMap();
    return;
  }
  syncGameState();
  if (gameState !== 'PLAYING') return;

  if (code === 'Space') {
    e.preventDefault();
    const mv = getMoveInput();
    player.triggerDash(mv.moveX, mv.moveZ, settings, fx);
    return;
  }

  keys.add(code);

  if (code === 'KeyR') {
    player.startReload(settings, fx);
  } else if (code === 'Digit1') {
    player.switchWeapon('pistol');
  } else if (code === 'Digit2') {
    player.switchWeapon('rifle');
  } else if (code === 'KeyQ') {
    player.switchWeapon(player.weapon === 'pistol' ? 'rifle' : 'pistol');
  } else if (code === 'KeyC') {
    player.manualCrouch = !player.manualCrouch;
  } else if (code === 'KeyG') {
    pixelRenderer.screenToAimWorld(mouseScreenX, mouseScreenY, aimWorld);
    player.throwCryoGrenade(aimWorld.x, aimWorld.z, fx);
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
  const maxMag = player.weapon === 'pistol' ? settings.pistolMagSize : settings.rifleMagSize;
  const curAmmo = player.ammo[player.weapon];

  weaponNameEl.textContent = player.weapon === 'pistol' ? 'PISTOL' : 'RIFLE';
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

  // DASH HUD status
  const dashMaxCd = Math.max(4, settings.dashCooldown);
  if (player.dashCooldownTimer <= 0.01) {
    dashBarFillEl.style.width = '100%';
    dashStatusEl.textContent = 'RDY';
    dashStatusEl.classList.add('ready');
  } else {
    const readyFrac = Math.max(0, Math.min(1, 1 - player.dashCooldownTimer / dashMaxCd));
    dashBarFillEl.style.width = `${(readyFrac * 100).toFixed(1)}%`;
    dashStatusEl.textContent = `${Math.ceil(player.dashCooldownTimer)}s`;
    dashStatusEl.classList.remove('ready');
  }

  for (let i = 0; i < cryoPips.length; i++) {
    cryoPips[i].classList.toggle('ready', i < player.cryoCharges);
  }

  // Cover status
  if (player.inAutoCover) {
    coverBadgeEl.classList.remove('hidden');
    if (player.peekAmount > 0.3) {
      coverBadgeEl.textContent = 'PEEK';
      coverBadgeEl.classList.add('peeking');
    } else {
      coverBadgeEl.textContent = 'COVER';
      coverBadgeEl.classList.remove('peeking');
    }
  } else if (player.manualCrouch) {
    coverBadgeEl.classList.remove('hidden');
    coverBadgeEl.textContent = 'CROUCH';
    coverBadgeEl.classList.remove('peeking');
  } else {
    coverBadgeEl.classList.add('hidden');
  }

  // Health bar & damage vignette
  const clampedHp = Math.max(0, Math.min(playerMaxHp, player.hp));
  const hpFrac = playerMaxHp > 0 ? clampedHp / playerMaxHp : 0;
  hpValueEl.textContent = String(Math.ceil(clampedHp));
  hpBarFillEl.style.width = `${(hpFrac * 100).toFixed(1)}%`;
  const hpMid = hpFrac > 0.3 && hpFrac <= 0.55;
  const hpLow = hpFrac <= 0.3;
  hpValueEl.classList.toggle('mid', hpMid);
  hpValueEl.classList.toggle('low', hpLow);
  hpBarFillEl.classList.toggle('mid', hpMid);
  hpBarFillEl.classList.toggle('low', hpLow);

  if (damageVignetteOpacity !== lastVignetteOpacity) {
    lastVignetteOpacity = damageVignetteOpacity;
    damageVignetteEl.style.opacity = damageVignetteOpacity.toFixed(3);
  }

  // Dynamic reticle spread brackets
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

  // Unified spread reticle at projected barrel aim point + subtle cursor dot
  if (gameState === 'PLAYING') {
    const aimDist = Math.hypot(aimWorld.x - player.x, aimWorld.z - player.z);
    const bp = player.getBarrelPointAtDistance(aimDist);
    pixelRenderer.worldToScreen(bp.x, bp.y, bp.z, barrelScreen);
    reticleSvg.style.display = 'block';
    reticleSvg.style.left = `${barrelScreen.x}px`;
    reticleSvg.style.top = `${barrelScreen.y}px`;
    barrelMarkerEl.style.display = 'block';
  } else {
    reticleSvg.style.display = 'none';
    barrelMarkerEl.style.display = 'none';
  }

  // Sub-area name, wave & remaining hostiles
  const g = builtWorld.grid;
  const gx = Math.max(0, Math.min(g.gridSize - 1, Math.floor((player.x + g.halfWorld) / g.cellSize)));
  const gz = Math.max(0, Math.min(g.gridSize - 1, Math.floor((player.z + g.halfWorld) / g.cellSize)));
  const cIdx = gz * g.gridSize + gx;
  const subId = INDEX_TO_SUBAREA[g.subAreas[cIdx]] || 'rotuses_plaza';
  subareaLabelEl.textContent = SUBAREA_NAMES[subId];
  waveLabelEl.textContent = `WAVE ${currentWave}`;
  enemyRemainingEl.textContent = `HOSTILES: ${enemyMgr.getLivingCount()}`;
}

function updateEnemyCallouts(): void {
  if (gameState !== 'PLAYING') {
    hideAllCallouts();
    return;
  }

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const list = enemyMgr.callouts;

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

  (window as unknown as Record<string, unknown>).__GAME_DEBUG__ = {
    worldSize: g.worldSize,
    gridSize: g.gridSize,
    seed: g.seed,
    fps: Math.round(currentFps),
    wave: currentWave,
    carsTotal: g.cars.length,
    carsHeadlightsOn: headlightsOnCount,
    carsBurning,
    carsBurnedOut,
    carsExploded,
    player: {
      x: Number(player.x.toFixed(2)),
      z: Number(player.z.toFixed(2)),
      hp: Math.round(player.hp),
      weapon: player.weapon,
      ammo: player.ammo[player.weapon],
      dashCooldownTimer: Number(player.dashCooldownTimer.toFixed(2)),
      dashActive: player.dashTimer > 0,
      invulnerable: player.isInvulnerable()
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
      dashCooldown: settings.dashCooldown
    },
    fxActive: fx.getActiveCount(),
    gameState,
    settingsOpen: settingsUI.isOpen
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
  player.hp = Math.max(0, player.hp - damage);
  damageVignetteOpacity = Math.min(
    0.95,
    damageVignetteOpacity + Math.max(0.38, Math.min(0.65, damage * 0.025))
  );
  pixelRenderer.addDirectionalKick(dirX, dirZ, kickStrength);
  fx.spawnBloodSplatter(
    player.x,
    1.12 - player.crouchAmount * 0.28,
    player.z,
    dirX,
    dirZ,
    damage >= 24 ? 1.25 : 0.95
  );
  if (player.hp <= 0) {
    enterDeadState();
  }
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

  enemyMgr.applyExplosionDamage(
    cx,
    cz,
    radius,
    explodingCarColliderIds,
    builtWorld.spatialHash,
    settings,
    fx
  );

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

    if (pDist <= radius && !player.isInvulnerable()) {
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

  // Smoothly decay radial damage vignette
  if (damageVignetteOpacity > 0) {
    damageVignetteOpacity *= Math.exp(-dt * 3.2);
    if (damageVignetteOpacity < 0.005) damageVignetteOpacity = 0;
  }

  if (gameState === 'PLAYING') {
    // Wave banner fadeout & between-wave progression
    if (waveBannerTimer > 0) {
      waveBannerTimer = Math.max(0, waveBannerTimer - dt);
      if (waveBannerTimer <= 0) {
        waveBannerEl.classList.add('hidden');
      }
    }
    if (enemyMgr.getLivingCount() === 0) {
      if (betweenWaveTimer <= 0) {
        betweenWaveTimer = 3.0;
        showWaveBanner(`WAVE ${currentWave} CLEARED — NEXT WAVE IN 3s`, 3.0);
      } else {
        betweenWaveTimer -= dt;
        if (betweenWaveTimer <= 0) {
          spawnWave(currentWave + 1);
        }
      }
    }

    // Project cursor onto aim plane every frame
    pixelRenderer.screenToAimWorld(mouseScreenX, mouseScreenY, aimWorld);

    const { moveX, moveZ } = getMoveInput();

    // Update player & heavy gunplay
    player.update(
      dt,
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
      pixelRenderer
    );

    // Update smooth follow camera BEFORE enemy viewport visibility checks
    pixelRenderer.updateFollow(
      dt,
      player.x,
      player.z,
      aimWorld.x,
      aimWorld.z,
      settings.cameraLookAhead
    );

    // Update enemies & tactical AI (respect Dash ~0.25s i-frames)
    enemyMgr.update(
      dt,
      player.x,
      player.z,
      player.crouchAmount > 0.5 && player.peekAmount < 0.25,
      builtWorld,
      builtWorld.spatialHash,
      fx,
      settings,
      (wx, wy, wz) => pixelRenderer.isWorldPointOnScreen(wx, wy, wz, 0.96),
      (damage, dirX, dirZ) => applyPlayerDamage(damage, dirX, dirZ, 0.28)
    );

    // Update cars (wobble, smoking, fire, burnout & explosions)
    builtWorld.updateCars(dt, carUpdateCallbacks);

    // Update FX pools & handle cryo detonations
    fx.update(dt, (cx, cz, radius) => {
      enemyMgr.freezeInRadius(cx, cz, radius, fx);
    });
  } else if (gameState === 'DEAD') {
    builtWorld.updateCars(dt, carUpdateCallbacks);
    fx.update(dt, (cx, cz, radius) => {
      enemyMgr.freezeInRadius(cx, cz, radius, fx);
    });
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
