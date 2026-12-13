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
import { buildWorldScene, BuiltWorld } from './worldBuilder';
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
const deathOverlayEl = document.getElementById('death-overlay')!;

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
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    const pts = g.streetSpawns[u.street];
    const spIdx = perStreetCursor[u.street]++;
    const basePt = pts[spIdx % pts.length];
    const rowOffset = Math.floor(spIdx / pts.length) * 1.9;
    const jitterX = ((i * 73) % 11 - 5) * 0.22;
    const jitterZ = ((i * 41) % 11 - 5) * 0.22;

    const sx = basePt.x + jitterX;
    const sz = basePt.z + jitterZ + (u.street < 2 ? rowOffset * 0.3 : 0);

    const spawn: EnemySpawn = {
      x: sx,
      z: sz,
      yaw: basePt.yaw,
      armored: u.archetype === 'heavy',
      archetype: u.archetype,
      weapon: u.archetype === 'heavy' ? 'rifle' : u.archetype === 'rusher' ? 'pistol' : i % 2 === 0 ? 'pistol' : 'rifle',
      subArea: basePt.subArea,
      coverX: sx,
      coverZ: sz,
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
    pixelRenderer.scene.remove(enemyMgr.group);
    enemyMgr.dispose();
  }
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
  spawnWave(1);
  pixelRenderer.snapFocus(player.x, player.z);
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

const canopyEnemyTargets: EnemyCanopyTarget[] = [];

function exposeDebugState(): void {
  const g = builtWorld.grid;
  const list = enemyMgr.enemies;
  let living = 0;
  let alertedCount = 0;
  let onScreenCount = 0;
  const archetypeCounts: Record<string, number> = {};

  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (!e.alive) continue;
    living++;
    if (e.alerted) alertedCount++;
    if (e.onScreen) onScreenCount++;
    archetypeCounts[e.archetype] = (archetypeCounts[e.archetype] || 0) + 1;
  }

  const headlightsOnCount = g.cars.filter((c) => c.headlightsOn).length;

  (window as unknown as Record<string, unknown>).__GAME_DEBUG__ = {
    worldSize: g.worldSize,
    gridSize: g.gridSize,
    seed: g.seed,
    fps: Math.round(currentFps),
    wave: currentWave,
    carsTotal: g.cars.length,
    carsHeadlightsOn: headlightsOnCount,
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
      builtWorld.spatialHash,
      fx,
      settings,
      (wx, wy, wz) => pixelRenderer.isWorldPointOnScreen(wx, wy, wz, 0.96),
      (damage, dirX, dirZ) => {
        if (gameState !== 'PLAYING' || player.isInvulnerable()) return;
        player.hp = Math.max(0, player.hp - damage);
        damageVignetteOpacity = Math.min(
          0.95,
          damageVignetteOpacity + Math.max(0.38, Math.min(0.65, damage * 0.025))
        );
        pixelRenderer.addDirectionalKick(dirX, dirZ, 0.28);
        if (player.hp <= 0) {
          enterDeadState();
        }
      }
    );

    // Update cars (wobble & damaged hood smoke)
    builtWorld.updateCars(dt, (x, y, z, vx, vy, vz, size, color) => {
      fx.spawnSmoke(x, y, z, vx, vy, vz, size, color, 1.4, 1.1);
    });

    // Update FX pools & handle cryo detonations
    fx.update(dt, (cx, cz, radius) => {
      enemyMgr.freezeInRadius(cx, cz, radius, fx);
    });
  } else if (gameState === 'DEAD') {
    builtWorld.updateCars(dt, (x, y, z, vx, vy, vz, size, color) => {
      fx.spawnSmoke(x, y, z, vx, vy, vz, size, color, 1.4, 1.1);
    });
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

  debugStateAccum += Math.max(0, rawDt);
  if (debugStateAccum >= 0.25) {
    debugStateAccum = 0;
    exposeDebugState();
  }

  pixelRenderer.render();
}

requestAnimationFrame(tick);
