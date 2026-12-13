import { EnemyManager } from './enemies';
import { FxPoolManager } from './particles';
import { PlayerController } from './player';
import { PixelRenderer } from './renderer';
import { SettingsUI } from './settingsUI';
import {
  DEFAULT_SETTINGS,
  EnemyCanopyTarget,
  GameSettings,
  SUBAREA_NAMES,
  SurfaceType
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
const enemyRemainingEl = document.getElementById('enemy-remaining')!;
const coverBadgeEl = document.getElementById('cover-badge')!;
const weaponNameEl = document.getElementById('weapon-name')!;
const ammoCurrentEl = document.getElementById('ammo-current')!;
const ammoMaxEl = document.getElementById('ammo-max')!;
const reloadTrackEl = document.getElementById('reload-bar-track')!;
const reloadFillEl = document.getElementById('reload-bar-fill')!;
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

  const grid = generateWorld(seed, settings.mapSizeScale);
  builtWorld = buildWorldScene(grid, settings);
  pixelRenderer.scene.add(builtWorld.group);

  enemyMgr = new EnemyManager(grid.enemySpawns);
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
const aimWorld = { x: player.x + 4, z: player.z };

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

  // Sub-area name & remaining hostiles
  const g = builtWorld.grid;
  const gx = Math.max(0, Math.min(g.gridSize - 1, Math.floor((player.x + g.halfWorld) / g.cellSize)));
  const gz = Math.max(0, Math.min(g.gridSize - 1, Math.floor((player.z + g.halfWorld) / g.cellSize)));
  const cIdx = gz * g.gridSize + gx;
  const subId = INDEX_TO_SUBAREA[g.subAreas[cIdx]] || 'road_checkpoint';
  const surf = g.surfaces[cIdx];
  subareaLabelEl.textContent =
    surf === SurfaceType.ASPHALT && subId === 'road_checkpoint'
      ? 'QUARANTINE CHECKPOINT'
      : SUBAREA_NAMES[subId];
  enemyRemainingEl.textContent = `HOSTILES: ${enemyMgr.getLivingCount()}`;
}

const canopyEnemyTargets: EnemyCanopyTarget[] = [];

function exposeDebugState(): void {
  const g = builtWorld.grid;
  const list = enemyMgr.enemies;
  let living = 0;
  let alertedCount = 0;
  let onScreenCount = 0;
  let moraleSum = 0;
  let suppSum = 0;
  const stateCounts: Record<string, number> = {};
  const sample: Array<{
    id: number;
    aiState: string;
    alerted: boolean;
    onScreen: boolean;
    morale: number;
    suppression: number;
    aimTelegraphTimer: number;
    crouchAmount: number;
    x: number;
    z: number;
    dist: number;
  }> = [];

  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (!e.alive) continue;
    living++;
    if (e.alerted) alertedCount++;
    if (e.onScreen) onScreenCount++;
    moraleSum += e.morale;
    suppSum += e.suppression;
    stateCounts[e.aiState] = (stateCounts[e.aiState] || 0) + 1;
    const dist = Math.hypot(e.x - player.x, e.z - player.z);
    if (sample.length < 10 || dist < 24) {
      sample.push({
        id: e.id,
        aiState: e.aiState,
        alerted: e.alerted,
        onScreen: e.onScreen,
        morale: Number(e.morale.toFixed(2)),
        suppression: Number(e.suppression.toFixed(2)),
        aimTelegraphTimer: Number(e.aimTelegraphTimer.toFixed(2)),
        crouchAmount: Number(e.crouchAmount.toFixed(2)),
        x: Number(e.x.toFixed(2)),
        z: Number(e.z.toFixed(2)),
        dist: Number(dist.toFixed(2))
      });
    }
  }
  sample.sort((a, b) => a.dist - b.dist);
  if (sample.length > 10) sample.length = 10;

  (window as unknown as Record<string, unknown>).__GAME_DEBUG__ = {
    worldSize: g.worldSize,
    gridSize: g.gridSize,
    seed: g.seed,
    fps: Math.round(currentFps),
    audit: g.audit,
    player: {
      x: Number(player.x.toFixed(2)),
      z: Number(player.z.toFixed(2)),
      hp: Math.round(player.hp),
      weapon: player.weapon,
      ammo: player.ammo[player.weapon],
      reloading: player.reloading,
      torsoYaw: Number(player.torsoYaw.toFixed(3)),
      aimYaw: Number(player.aimYaw.toFixed(3)),
      currentSpread: Number(player.currentSpread.toFixed(4)),
      inAutoCover: player.inAutoCover,
      crouchAmount: Number(player.crouchAmount.toFixed(2)),
      peekAmount: Number(player.peekAmount.toFixed(2)),
      ownLowCoverCount: player.ownLowCoverIds.size,
      lastMuzzleWorld: {
        x: Number(player.lastMuzzleWorld.x.toFixed(3)),
        y: Number(player.lastMuzzleWorld.y.toFixed(3)),
        z: Number(player.lastMuzzleWorld.z.toFixed(3))
      },
      lastEjectWorld: {
        x: Number(player.lastEjectWorld.x.toFixed(3)),
        y: Number(player.lastEjectWorld.y.toFixed(3)),
        z: Number(player.lastEjectWorld.z.toFixed(3))
      }
    },
    enemies: {
      total: list.length,
      living,
      alertedCount,
      onScreenCount,
      shotsFiredOffScreen: enemyMgr.shotsFiredOffScreen,
      avgMorale: living > 0 ? Number((moraleSum / living).toFixed(2)) : 1,
      avgSuppression: living > 0 ? Number((suppSum / living).toFixed(2)) : 0,
      stateCounts,
      nearbySample: sample
    },
    trees: {
      total: builtWorld.treeStates.length,
      fadedCount: builtWorld.getFadedTreeCount()
    },
    settings: {
      enemyAccuracy: settings.enemyAccuracy,
      enemyCourage: settings.enemyCourage,
      canopyFadeOpacity: settings.canopyFadeOpacity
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
    const activeBodies = enemyMgr.enemies.length + 1;
    diagCountsEl.textContent = `${activeBodies} bodies · ${fx.getActiveCount()} fx`;
  }

  syncGameState();

  // Smoothly decay radial damage vignette
  if (damageVignetteOpacity > 0) {
    damageVignetteOpacity *= Math.exp(-dt * 3.2);
    if (damageVignetteOpacity < 0.005) damageVignetteOpacity = 0;
  }

  if (gameState === 'PLAYING') {
    // Project cursor onto aim plane every frame
    pixelRenderer.screenToAimWorld(mouseScreenX, mouseScreenY, aimWorld);

    // Movement vector
    let moveX = 0;
    let moveZ = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) moveZ -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) moveZ += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) moveX -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) moveX += 1;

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

    // Update enemies & tactical AI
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
        if (gameState !== 'PLAYING') return;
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

  // Update tree height scale, sway, and per-tree canopy occlusion fade (player + combat enemies)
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

  updateHudAndReticle();

  debugStateAccum += Math.max(0, rawDt);
  if (debugStateAccum >= 0.25) {
    debugStateAccum = 0;
    exposeDebugState();
  }

  pixelRenderer.render();
}

requestAnimationFrame(tick);
