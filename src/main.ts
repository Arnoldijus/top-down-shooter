import { EnemyManager } from './enemies';
import { FxPoolManager } from './particles';
import { PlayerController } from './player';
import { PixelRenderer } from './renderer';
import { SettingsUI } from './settingsUI';
import { DEFAULT_SETTINGS, GameSettings, SUBAREA_NAMES, SurfaceType } from './types';
import { buildWorldScene, BuiltWorld } from './worldBuilder';
import { generateWorld, INDEX_TO_SUBAREA } from './worldGen';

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
  } else {
    player.resetForNewMap(
      grid.playerSpawn.x,
      grid.playerSpawn.z,
      grid.playerSpawn.yaw,
      settings
    );
  }

  pixelRenderer.snapFocus(player.x, player.z);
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

function updateReticleScreenPos(): void {
  reticleSvg.style.left = `${mouseScreenX}px`;
  reticleSvg.style.top = `${mouseScreenY}px`;
}
updateReticleScreenPos();

window.addEventListener('pointermove', (e) => {
  mouseScreenX = e.clientX;
  mouseScreenY = e.clientY;
  updateReticleScreenPos();
});

window.addEventListener('pointerdown', (e) => {
  if (settingsUI.isOpen) return;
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
  if (settingsUI.isOpen) return;
  if (Math.abs(e.deltaY) > 4) {
    player.switchWeapon(player.weapon === 'pistol' ? 'rifle' : 'pistol');
  }
});

window.addEventListener('keydown', (e) => {
  const code = e.code;
  if (code === 'KeyJ') {
    settingsUI.toggle();
    leftMouseDown = false;
    return;
  }
  if (code === 'Escape' && settingsUI.isOpen) {
    settingsUI.setOpen(false);
    return;
  }
  if (code === 'KeyN') {
    regenerateMap();
    return;
  }
  if (settingsUI.isOpen) return;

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

// FPS & HUD update helpers
let lastTime = performance.now();
let fpsAccum = 0;
let fpsFrames = 0;
let currentFps = 60;
const barrelScreen = { x: 0, y: 0 };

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

  // Barrel turn-lag marker (shows where heavy rifle/pistol barrel is currently pointing)
  if (settings.showBarrelLead && !settingsUI.isOpen) {
    const aimDist = Math.hypot(aimWorld.x - player.x, aimWorld.z - player.z);
    const bp = player.getBarrelPointAtDistance(aimDist);
    pixelRenderer.worldToScreen(bp.x, bp.y, bp.z, barrelScreen);
    barrelMarkerEl.style.display = 'block';
    barrelMarkerEl.style.left = `${barrelScreen.x}px`;
    barrelMarkerEl.style.top = `${barrelScreen.y}px`;
  } else {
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

function exposeDebugState(): void {
  const g = builtWorld.grid;
  const living = enemyMgr.getLivingCount();
  (window as unknown as Record<string, unknown>).__GAME_DEBUG__ = {
    worldSize: g.worldSize,
    gridSize: g.gridSize,
    seed: g.seed,
    fps: Math.round(currentFps),
    audit: g.audit,
    player: {
      x: Number(player.x.toFixed(2)),
      z: Number(player.z.toFixed(2)),
      weapon: player.weapon,
      ammo: player.ammo[player.weapon],
      reloading: player.reloading,
      torsoYaw: Number(player.torsoYaw.toFixed(3)),
      aimYaw: Number(player.aimYaw.toFixed(3)),
      currentSpread: Number(player.currentSpread.toFixed(4)),
      inAutoCover: player.inAutoCover,
      crouchAmount: Number(player.crouchAmount.toFixed(2))
    },
    enemies: {
      total: enemyMgr.enemies.length,
      living,
      subAreasPresent: Array.from(new Set(enemyMgr.enemies.map((e) => e.subArea)))
    },
    fxActive: fx.getActiveCount(),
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

  // Project cursor onto aim plane every frame
  pixelRenderer.screenToAimWorld(mouseScreenX, mouseScreenY, aimWorld);

  // Movement vector
  let moveX = 0;
  let moveZ = 0;
  if (!settingsUI.isOpen) {
    if (keys.has('KeyW') || keys.has('ArrowUp')) moveZ -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) moveZ += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) moveX -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) moveX += 1;
  }

  // Update player & heavy gunplay
  player.update(
    dt,
    {
      moveX,
      moveZ,
      firing: leftMouseDown && !settingsUI.isOpen,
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

  // Update enemies & AI
  enemyMgr.update(
    dt,
    player.x,
    player.z,
    player.crouchAmount > 0.5 && player.peekAmount < 0.25,
    builtWorld.spatialHash,
    fx,
    (damage, dirX, dirZ) => {
      player.hp = Math.max(15, player.hp - damage);
      pixelRenderer.addDirectionalKick(dirX, dirZ, 0.28);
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

  // Update smooth follow camera with look-ahead & directional kickback
  pixelRenderer.updateFollow(
    dt,
    player.x,
    player.z,
    aimWorld.x,
    aimWorld.z,
    settings.cameraLookAhead
  );

  // Update tree height scale, sway, and per-tree canopy occlusion fade (only 1-3 overlapping trees)
  const camDir = pixelRenderer.getCamForwardXZ();
  builtWorld.updateTrees(
    dt,
    player.x,
    player.z,
    aimWorld.x,
    aimWorld.z,
    camDir.x,
    camDir.z,
    settings
  );

  updateHudAndReticle();
  exposeDebugState();
  pixelRenderer.render();
}

requestAnimationFrame(tick);
