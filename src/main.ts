
import * as THREE from 'three';import {
  BallisticSystem,
  loadMetaSave,
  MetaSaveData,
  PhysicsFx,
  PhysicsPlayer,
  saveMetaSave,
  UPGRADE_POOL,
  UpgradeDef,
  WeaponForm,
  WORKSHOP_MODS,
  WorkshopModDef
} from './physicsCombat';import { EnemyCallbacks, HordeEnemy, HordeEnemyManager } from './physicsEnemies';import { PhysicsWorld, WorldBox, WorldPoi, WorldProp } from './physicsWorld';
type RunState = 'MENU' | 'PLAYING' | 'PAUSED' | 'MODAL' | 'DEAD' | 'VICTORY';
const BOSS_CLIMAX_SECONDS = 600; // 10:00 climax
const mount = document.getElementById('canvas-mount') || document.body;const legacyRoot = document.getElementById('game-root');if (legacyRoot) {
  for (const child of Array.from(legacyRoot.children)) {
    if (child.id !== 'canvas-mount') (child as HTMLElement).style.display = 'none';
  }
}
document.body.style.margin = '0';
document.body.style.overflow = 'hidden';
document.body.style.background = '#202226';
document.body.style.userSelect = 'none';
// ============================================================================// 120 FPS CHROMEBOOK-SAFE RENDERER (ZERO SCREEN SHAKE, WARM VILNIUS LIGHT)// ============================================================================
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
  alpha: false,
  stencil: false
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;
renderer.domElement.style.display = 'block';
mount.innerHTML = '';
mount.appendChild(renderer.domElement);
const scene = new THREE.Scene();const BG_HEX = 0x22252b;
scene.background = new THREE.Color(BG_HEX);
scene.fog = new THREE.Fog(BG_HEX, 86, 175);
const camera = new THREE.PerspectiveCamera(
  38,
  window.innerWidth / Math.max(1, window.innerHeight),
  0.5,
  210
);const CAM_OFF_X = -17.0;const CAM_OFF_Y = 30.2;const CAM_OFF_Z = 20.4;
const hemiLight = new THREE.HemisphereLight(0xc2cad6, 0x3b3936, 1.18);
scene.add(hemiLight);
const dirLight = new THREE.DirectionalLight(0xfff1dc, 1.72);
dirLight.position.set(18, 52, 16);
dirLight.castShadow = true;
dirLight.shadow.mapSize.set(1024, 1024);
dirLight.shadow.camera.near = 8;
dirLight.shadow.camera.far = 140;
dirLight.shadow.camera.left = -38;
dirLight.shadow.camera.right = 38;
dirLight.shadow.camera.top = 38;
dirLight.shadow.camera.bottom = -38;
dirLight.shadow.bias = -0.0007;
scene.add(dirLight);
scene.add(dirLight.target);
const playerLight = new THREE.PointLight(0xffd79e, 1.35, 24, 1.5);
scene.add(playerLight);
// ============================================================================// CORE SYSTEMS// ============================================================================
let meta: MetaSaveData = loadMetaSave();let worldSeed = Math.floor(Math.random() * 900000) + 10000;
const world = new PhysicsWorld(worldSeed, 0, meta.extraFuelMod);
scene.add(world.group);
const fx = new PhysicsFx();
scene.add(fx.group);
const ballistics = new BallisticSystem();
scene.add(ballistics.group);
const player = new PhysicsPlayer();
scene.add(player.root);
const enemies = new HordeEnemyManager();
scene.add(enemies.group);
// XP Shards (1 InstancedMesh draw call)
interface XpShard {
  active: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  xp: number;
  magnet: boolean;
  phase: number;
}const MAX_XP = 260;const xpMesh = new THREE.InstancedMesh(
  new THREE.OctahedronGeometry(0.18, 0),
  new THREE.MeshBasicMaterial({ color: 0xf2cf72 }),
  MAX_XP
);
xpMesh.frustumCulled = false;
xpMesh.count = 0;
xpMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
scene.add(xpMesh);const xpShards: XpShard[] = [];for (let i = 0; i < MAX_XP; i++) {
  xpShards.push({ active: false, x: 0, z: 0, vx: 0, vz: 0, xp: 10, magnet: false, phase: 0 });
}let prevXpCount = 0;const xpMat = new THREE.Matrix4();const xpPos = new THREE.Vector3();const xpQuat = new THREE.Quaternion();const xpEuler = new THREE.Euler();const xpScale = new THREE.Vector3(1, 1, 1);
function clearXp(): void {
  for (const s of xpShards) s.active = false;
  xpMesh.count = 0;
  prevXpCount = 0;
  xpMesh.instanceMatrix.needsUpdate = true;
}
function spawnXp(x: number, z: number, amount: number): void {
  for (let i = 0; i < xpShards.length; i++) {
    const s = xpShards[i];
    if (!s.active || s.magnet) continue;
    const dx = s.x - x;
    const dz = s.z - z;
    if (dx * dx + dz * dz < 5.76) {
      s.xp += amount;
      return;
    }
  }
  const slot = xpShards.find((s) => !s.active) ?? xpShards[Math.floor(Math.random() * xpShards.length)];
  const a = Math.random() * Math.PI * 2;
  const spd = 1.6 + Math.random() * 1.6;
  slot.active = true;
  slot.x = x;
  slot.z = z;
  slot.vx = Math.cos(a) * spd;
  slot.vz = Math.sin(a) * spd;
  slot.xp = amount;
  slot.magnet = false;
  slot.phase = Math.random() * 6.28;
}
// ============================================================================// MINIMAL-TEXT HUD (WITH KINETIC SHIELD & STEEL ARMOR BARS)// ============================================================================
const uiRoot = document.createElement('div');
uiRoot.style.cssText =
  'position:fixed;inset:0;pointer-events:none;z-index:30;font-family:monospace;color:#dce4ec;';
document.body.appendChild(uiRoot);
const topHudEl = document.createElement('div');
topHudEl.style.cssText =
  'position:fixed;top:14px;left:50%;transform:translateX(-50%);padding:4px 14px;' +
  'background:rgba(12,16,22,0.78);border:1px solid rgba(200,210,224,0.24);border-radius:4px;' +
  'font-size:12px;letter-spacing:0.12em;color:#e6edf5;display:none;';
uiRoot.appendChild(topHudEl);
const bannerEl = document.createElement('div');
bannerEl.style.cssText =
  'position:fixed;top:46px;left:50%;transform:translateX(-50%);padding:5px 14px;' +
  'background:rgba(18,14,14,0.9);border:1px solid rgba(232,125,74,0.7);border-radius:4px;' +
  'font-size:13px;font-weight:700;letter-spacing:0.16em;color:#ffd8a8;opacity:0;transition:opacity 0.2s;';
uiRoot.appendChild(bannerEl);
const bossBarWrap = document.createElement('div');
bossBarWrap.style.cssText =
  'position:fixed;top:46px;left:50%;transform:translateX(-50%);width:min(400px,66vw);display:none;';const bossBarLabel = document.createElement('div');
bossBarLabel.style.cssText = 'font-size:10px;letter-spacing:0.16em;color:#ff9e54;text-align:center;margin-bottom:3px;font-weight:700;';
bossBarLabel.textContent = 'ARCHITEKTAS';const bossBarTrack = document.createElement('div');
bossBarTrack.style.cssText = 'height:9px;background:rgba(10,13,18,0.9);border:1px solid rgba(255,140,66,0.65);border-radius:2px;overflow:hidden;';const bossBarFill = document.createElement('div');
bossBarFill.style.cssText = 'height:100%;width:100%;background:linear-gradient(90deg,#d84a2a,#ff9838);';
bossBarTrack.appendChild(bossBarFill);
bossBarWrap.append(bossBarLabel, bossBarTrack);
uiRoot.appendChild(bossBarWrap);
const bottomLeft = document.createElement('div');
bottomLeft.style.cssText =
  'position:fixed;bottom:16px;left:20px;width:236px;display:flex;flex-direction:column;gap:5px;';
function makeBar(label: string, col: string): { row: HTMLDivElement; val: HTMLSpanElement; fill: HTMLDivElement } {
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;flex-direction:column;gap:2px;';
  const top = document.createElement('div');
  top.style.cssText = 'display:flex;justify-content:space-between;font-size:10px;letter-spacing:0.08em;color:#b8c6d4;';
  const l = document.createElement('span');
  l.textContent = label;
  const v = document.createElement('span');
  top.append(l, v);
  const tr = document.createElement('div');
  tr.style.cssText = 'height:6px;background:rgba(10,13,18,0.85);border:1px solid rgba(255,255,255,0.16);border-radius:2px;overflow:hidden;';
  const fl = document.createElement('div');
  fl.style.cssText = `height:100%;width:100%;background:${col};transition:width 0.08s;`;
  tr.appendChild(fl);
  row.append(top, tr);
  return { row, val: v, fill: fl };
}
const shieldUi = makeBar('SKYDAS (REGEN 3.5s)', '#6ec6ff');const armorUi = makeBar('ŠARVAI (LVL UP)', '#e8b86a');const hpUi = makeBar('GYVYBĖS (HP)', '#c93c3c');const braceUi = makeBar('STOVĖSENA', '#8ac6e8');const blastUi = makeBar('BANGA [RMB]', '#e6c882');
const wepTagRow = document.createElement('div');
wepTagRow.style.cssText = 'display:flex;justify-content:space-between;font-size:10px;letter-spacing:0.1em;color:#f0dcb4;margin-top:2px;';const wepNameEl = document.createElement('span');const autoBadgeEl = document.createElement('span');
autoBadgeEl.style.color = '#8ac6e8';
wepTagRow.append(wepNameEl, autoBadgeEl);
bottomLeft.append(shieldUi.row, armorUi.row, hpUi.row, braceUi.row, blastUi.row, wepTagRow);
uiRoot.appendChild(bottomLeft);
const bottomCenter = document.createElement('div');
bottomCenter.style.cssText =
  'position:fixed;bottom:16px;left:50%;transform:translateX(-50%);width:min(360px,50vw);text-align:center;';const lvlEl = document.createElement('div');
lvlEl.style.cssText = 'font-size:10px;letter-spacing:0.12em;color:#cfdbe6;margin-bottom:3px;';const xpTrack = document.createElement('div');
xpTrack.style.cssText = 'height:5px;background:rgba(10,13,18,0.85);border:1px solid rgba(255,255,255,0.16);border-radius:2px;overflow:hidden;';const xpFill = document.createElement('div');
xpFill.style.cssText = 'height:100%;width:0%;background:#e8c468;transition:width 0.12s;';
xpTrack.appendChild(xpFill);
bottomCenter.append(lvlEl, xpTrack);
uiRoot.appendChild(bottomCenter);
const poiPromptEl = document.createElement('div');
poiPromptEl.style.cssText =
  'position:fixed;left:50%;bottom:74px;transform:translateX(-50%);display:none;padding:5px 12px;border-radius:4px;' +
  'background:rgba(12,16,22,0.94);border:1px solid #f2b84b;color:#fff4dc;' +
  'font-size:11px;font-weight:700;letter-spacing:0.08em;white-space:nowrap;';
uiRoot.appendChild(poiPromptEl);
const reticleEl = document.createElement('div');
reticleEl.style.cssText =
  'position:fixed;left:0;top:0;width:16px;height:16px;transform:translate(-50%,-50%);' +
  'border:1.5px solid rgba(242,230,200,0.88);border-radius:50%;display:none;';
uiRoot.appendChild(reticleEl);
const dmgVignetteEl = document.createElement('div');
dmgVignetteEl.style.cssText =
  'position:fixed;inset:0;opacity:0;pointer-events:none;' +
  'background:radial-gradient(circle at 50% 50%, transparent 52%, rgba(165,24,24,0.75) 100%);';
uiRoot.appendChild(dmgVignetteEl);
const modalOverlay = document.createElement('div');
modalOverlay.style.cssText =
  'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;' +
  'background:rgba(9,12,18,0.80);backdrop-filter:blur(3px);pointer-events:auto;z-index:45;';const modalBox = document.createElement('div');
modalBox.style.cssText =
  'width:min(680px,92vw);padding:22px 24px;border-radius:6px;' +
  'background:rgba(17,22,30,0.97);border:1px solid rgba(226,189,114,0.4);' +
  'box-shadow:0 20px 55px rgba(0,0,0,0.72);text-align:center;';
modalOverlay.appendChild(modalBox);
uiRoot.appendChild(modalOverlay);
// ============================================================================// RUN STATE & INPUTS// ============================================================================
let state: RunState = 'MENU';let runTime = 0;let kills = 0;let dataEarnedRun = 0;let level = 1;let xp = 0;let xpNext = 95; // Slightly higher initial XP threshold for paced early game
let weaponEvolved = false;let climaxBossSpawned = false;let workshopsUsed = 0;
let swarmTimer = 0.6;let phalanxTimer = 55.0;let ramTimer = 135.0;let avalancheTimer = 95.0;
let hitstopTimer = 0;let bannerTimer = 0;let dmgFlash = 0;let shieldFlash = 0;let modalKeyHandlers: Array<() => void> = [];let activePoi: WorldPoi | null = null;
let camFocusX = 0;let camFocusZ = 0;let camKickX = 0;let camKickZ = 0;let camKickVx = 0;let camKickVz = 0;let camDropY = 0;let camDropVy = 0;
const keys = new Set<string>();let leftMouseDown = false;let autoFire = false;let mouseNdcX = 0;let mouseNdcY = 0;const raycaster = new THREE.Raycaster();const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.0);const aimPoint = new THREE.Vector3();
function addCameraKick(dirX: number, dirZ: number, impulse: number, drop = 0): void {
  const len = Math.hypot(dirX, dirZ);
  if (len > 0.001) {
    camKickVx += (dirX / len) * impulse;
    camKickVz += (dirZ / len) * impulse;
  }
  camDropVy -= drop;
  const maxV = 22;
  const vLen = Math.hypot(camKickVx, camKickVz);
  if (vLen > maxV) {
    camKickVx = (camKickVx / vLen) * maxV;
    camKickVz = (camKickVz / vLen) * maxV;
  }
  camDropVy = Math.max(-12, Math.min(12, camDropVy));
}
function showBanner(text: string, sec = 2.2): void {
  bannerEl.textContent = text;
  bannerEl.style.opacity = '1';
  bannerTimer = sec;
}
// ============================================================================// META SHOP + VISUAL SVG UPGRADE MODALS// ============================================================================
function renderMetaMenu(titleText: string, statLine: string, isVictory = false): void {
  modalOverlay.style.display = 'flex';
  modalBox.innerHTML = '';
  modalKeyHandlers = [];

  const title = document.createElement('div');
  title.textContent = titleText;
  title.style.cssText = `font-size:20px;font-weight:700;letter-spacing:0.16em;color:${isVictory ? '#8fe0a4' : '#f0dcb4'};margin-bottom:6px;`;
  const sub = document.createElement('div');
  sub.textContent = statLine;
  sub.style.cssText = 'font-size:12px;color:#9eb0c2;margin-bottom:14px;letter-spacing:0.08em;';

  const wepRow = document.createElement('div');
  wepRow.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:12px;';

  const weps: Array<{ form: WeaponForm; name: string; unlocked: boolean; cost: number }> = [
    { form: 'pistol', name: 'PISTOLETAS (PRADINIS)', unlocked: true, cost: 0 },
    { form: 'uzi', name: 'UZI EVOLIUCIJA', unlocked: meta.unlockedUzi, cost: 140 },
    { form: 'rifle', name: 'RIFLE EVOLIUCIJA', unlocked: meta.unlockedRifle, cost: 200 }
  ];

  for (const w of weps) {
    const canBuy = !w.unlocked && meta.dataPoints >= w.cost;
    const btn = document.createElement('button');
    btn.style.cssText =
      `padding:8px 10px;border-radius:5px;font-family:inherit;font-size:11px;font-weight:700;cursor:${canBuy ? 'pointer' : 'default'};` +
      `background:${w.unlocked ? 'rgba(217,164,75,0.18)' : 'rgba(24,31,42,0.9)'};` +
      `border:1px solid ${w.unlocked ? '#8fe0a4' : canBuy ? '#8ac6e8' : 'rgba(255,255,255,0.12)'};` +
      `color:${w.unlocked ? '#dce4ec' : canBuy ? '#8ac6e8' : '#6c7c8c'};`;
    btn.textContent = w.unlocked ? `✓ ${w.name}` : `${w.name} (${w.cost} D)`;
    btn.addEventListener('click', () => {
      if (canBuy) {
        meta.dataPoints -= w.cost;
        if (w.form === 'uzi') meta.unlockedUzi = true;
        if (w.form === 'rifle') meta.unlockedRifle = true;
        saveMetaSave(meta);
        renderMetaMenu(titleText, `DUOMENYS: ${meta.dataPoints} · PERGALĖS: ${meta.victories}`, isVictory);
      }
    });
    wepRow.appendChild(btn);
  }

  const metaGrid = document.createElement('div');
  metaGrid.style.cssText = 'display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-bottom:16px;text-align:left;';

  const costs5 = [45, 95, 165, 260, 400];
  const metaItems: Array<{ key: keyof MetaSaveData['unlocks']; name: string; stat: string; max: number }> = [
    { key: 'baseVelocity', name: 'GREITIS', stat: '+10% KULKŲ GREITIS', max: 5 },
    { key: 'baseBlast', name: 'BANGA [RMB]', stat: '-0.26s LAUKIMAS', max: 5 },
    { key: 'baseHp', name: 'GYVYBĖS', stat: '+20 MAX HP', max: 5 },
    { key: 'magnetRange', name: 'MAGNETAS', stat: '+2.5m XP TRAUKA', max: 3 }
  ];

  for (const item of metaItems) {
    const cur = meta.unlocks[item.key];
    const maxed = cur >= item.max;
    const price = costs5[Math.min(costs5.length - 1, cur)];
    const canBuy = !maxed && meta.dataPoints >= price;

    const card = document.createElement('button');
    card.disabled = !canBuy;
    card.style.cssText =
      `padding:9px 11px;border-radius:5px;font-family:inherit;text-align:left;cursor:${canBuy ? 'pointer' : 'default'};` +
      `background:rgba(24,31,42,0.92);border:1px solid ${maxed ? '#5c7c66' : canBuy ? '#8ac6e8' : 'rgba(255,255,255,0.12)'};` +
      `color:#dce4ec;opacity:${maxed ? '0.85' : canBuy ? '1' : '0.5'};`;
    card.innerHTML =
      `<div style="display:flex;justify-content:space-between;font-size:11px;font-weight:700;margin-bottom:3px;color:${maxed ? '#8fe0a4' : '#f0dcb4'}">` +
      `<span>${item.name} ${cur}/${item.max}</span><span>${maxed ? 'MAX' : `${price} D`}</span></div>` +
      `<div style="font-size:10px;color:#9eb0c2;">${item.stat}</div>`;
    if (canBuy) {
      card.addEventListener('click', () => {
        meta.dataPoints -= price;
        meta.unlocks[item.key]++;
        saveMetaSave(meta);
        renderMetaMenu(titleText, `DUOMENYS: ${meta.dataPoints} · PERGALĖS: ${meta.victories}`, isVictory);
      });
    }
    metaGrid.appendChild(card);
  }

  const fuelPrice = 110;
  const canBuyFuel = !meta.extraFuelMod && meta.dataPoints >= fuelPrice;
  const fuelBtn = document.createElement('button');
  fuelBtn.disabled = !canBuyFuel && !meta.extraFuelMod;
  fuelBtn.style.cssText =
    `grid-column:span 2;padding:8px 12px;border-radius:5px;font-family:inherit;display:flex;justify-content:space-between;align-items:center;` +
    `cursor:${canBuyFuel ? 'pointer' : 'default'};background:rgba(38,22,22,0.88);` +
    `border:1px solid ${meta.extraFuelMod ? '#8fe0a4' : canBuyFuel ? '#e87d4a' : 'rgba(255,255,255,0.12)'};color:#f0dcb4;font-size:11px;font-weight:700;`;
  fuelBtn.innerHTML = `<span>AIKŠTĖS MODIFIKATORIUS: DAUGIAU KURO CISTERNŲ</span><span>${meta.extraFuelMod ? 'AKTYVU' : `${fuelPrice} D`}</span>`;
  if (canBuyFuel) {
    fuelBtn.addEventListener('click', () => {
      meta.dataPoints -= fuelPrice;
      meta.extraFuelMod = true;
      saveMetaSave(meta);
      renderMetaMenu(titleText, `DUOMENYS: ${meta.dataPoints} · PERGALĖS: ${meta.victories}`, isVictory);
    });
  }
  metaGrid.appendChild(fuelBtn);

  const startBtn = document.createElement('button');
  startBtn.textContent = 'ŽAISTI';
  startBtn.style.cssText =
    'padding:11px 42px;font-family:inherit;font-size:14px;font-weight:700;letter-spacing:0.16em;' +
    'background:#d9a44b;color:#12161d;border:none;border-radius:4px;cursor:pointer;';
  startBtn.addEventListener('click', startNewRun);

  modalBox.append(title, sub, wepRow, metaGrid, startBtn);
}
function togglePause(): void {
  if (state === 'PLAYING') {
    state = 'PAUSED';
    leftMouseDown = false;
    keys.clear();
    modalOverlay.style.display = 'flex';
    modalBox.innerHTML = '';
    modalKeyHandlers = [];

    const title = document.createElement('div');
    title.textContent = 'PAUZĖ';
    title.style.cssText = 'font-size:22px;font-weight:700;letter-spacing:0.2em;color:#f0dcb4;margin-bottom:10px;';

    const keysInfo = document.createElement('div');
    keysInfo.textContent = 'WASD · LMB/[T] Šaudyti · RMB Kraterio Banga · SPACE Slydimas · E Dirbtuvė · J Pauzė';
    keysInfo.style.cssText = 'font-size:11px;color:#9eb0c2;margin-bottom:20px;letter-spacing:0.06em;';

    const row = document.createElement('div');
    row.style.cssText = 'display:flex;justify-content:center;gap:12px;';

    const resumeBtn = document.createElement('button');
    resumeBtn.textContent = '[J] TĘSTI';
    resumeBtn.style.cssText =
      'padding:10px 24px;font-family:inherit;font-size:12px;font-weight:700;letter-spacing:0.12em;' +
      'background:#d9a44b;color:#12161d;border:none;border-radius:4px;cursor:pointer;';
    resumeBtn.addEventListener('click', togglePause);

    const restartBtn = document.createElement('button');
    restartBtn.textContent = 'IŠ NAUJO';
    restartBtn.style.cssText =
      'padding:10px 20px;font-family:inherit;font-size:12px;font-weight:700;letter-spacing:0.12em;' +
      'background:rgba(30,38,50,0.95);color:#dce4ec;border:1px solid #6c7c8c;border-radius:4px;cursor:pointer;';
    restartBtn.addEventListener('click', startNewRun);

    row.append(resumeBtn, restartBtn);
    modalBox.append(title, keysInfo, row);
  } else if (state === 'PAUSED') {
    state = 'PLAYING';
    modalOverlay.style.display = 'none';
  }
}
function openWeaponEvolutionModal(): void {
  state = 'MODAL';
  leftMouseDown = false;
  keys.clear();
  modalOverlay.style.display = 'flex';
  modalBox.innerHTML = '';
  modalKeyHandlers = [];

  const title = document.createElement('div');
  title.textContent = 'GINKLO EVOLIUCIJA';
  title.style.cssText = 'font-size:17px;font-weight:700;letter-spacing:0.16em;color:#f2b84b;margin-bottom:16px;';

  const grid = document.createElement('div');
  grid.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:12px;';

  const opts: Array<{ form: WeaponForm; name: string; stat: string; col: string }> = [
    { form: 'uzi', name: '[1] UZI', stat: 'GREITAS · ATATRANKOS SLYDIMAS', col: '#8ac6e8' },
    { form: 'rifle', name: '[2] RIFLE', stat: 'SUNKUS · +PRAMUŠIMAS · +SKYDŲ ŽALA', col: '#f2b84b' }
  ];

  opts.forEach((o) => {
    const btn = document.createElement('button');
    btn.style.cssText =
      `padding:18px 14px;border-radius:5px;cursor:pointer;font-family:inherit;text-align:center;` +
      `background:rgba(24,31,42,0.96);border:1px solid ${o.col};color:#ffffff;`;
    btn.innerHTML =
      `<div style="font-size:16px;font-weight:700;color:${o.col};margin-bottom:8px;">${o.name}</div>` +
      `<div style="font-size:11px;color:#c2d0de;letter-spacing:0.06em;">${o.stat}</div>`;
    const pick = () => {
      weaponEvolved = true;
      player.setWeaponForm(o.form);
      modalOverlay.style.display = 'none';
      state = 'PLAYING';
      fx.spawnShockRing(player.x, player.z, 3.8, o.form === 'uzi' ? 0x8ac6e8 : 0xf2b84b, 0.32);
      showBanner(o.form === 'uzi' ? 'UZI PARUOŠTAS' : 'RIFLE PARUOŠTAS', 1.8);
    };
    btn.addEventListener('click', pick);
    modalKeyHandlers.push(pick);
    grid.appendChild(btn);
  });

  modalBox.append(title, grid);
}
function openLevelUpModal(): void {
  // Restore Steel Armor & small HP on every Level Up!
  player.onLevelUpRestore();

  const avail = UPGRADE_POOL.filter((u) => player.getRank(u.id) < u.maxRank);
  if (avail.length === 0) {
    player.hp = Math.min(player.maxHp, player.hp + 25);
    showBanner(`LVL ${level} · ŠARVAI ATSTATYTI`, 1.6);
    return;
  }

  state = 'MODAL';
  leftMouseDown = false;
  keys.clear();
  modalOverlay.style.display = 'flex';
  modalBox.innerHTML = '';
  modalKeyHandlers = [];

  const pool = [...avail];
  const choices: UpgradeDef[] = [];
  while (choices.length < 3 && pool.length > 0) {
    choices.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  }

  const title = document.createElement('div');
  title.textContent = `LVL ${level} · ŠARVAI ATSTATYTI`;
  title.style.cssText = 'font-size:17px;font-weight:700;letter-spacing:0.18em;color:#f0dcb4;margin-bottom:14px;';

  const grid = document.createElement('div');
  grid.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:10px;';

  choices.forEach((u, idx) => {
    const nextR = player.getRank(u.id) + 1;
    const btn = document.createElement('button');
    btn.style.cssText =
      `padding:14px 12px;border-radius:6px;cursor:pointer;font-family:inherit;text-align:center;` +
      `background:rgba(22,28,38,0.97);border:1.5px solid ${u.color};color:#ffffff;` +
      `display:flex;flex-direction:column;align-items:center;gap:6px;`;
    btn.innerHTML =
      `<div style="font-size:10px;font-weight:700;color:${u.color};">[${idx + 1}] ${u.tag} · ${nextR}/${u.maxRank}</div>` +
      `<div>${u.svg}</div>` +
      `<div style="font-size:13px;font-weight:700;">${u.name}</div>` +
      `<div style="font-size:10px;color:#c2d0de;">${u.stat}</div>`;
    const pick = () => {
      player.applyUpgrade(u.id);
      modalOverlay.style.display = 'none';
      state = 'PLAYING';
      fx.spawnShockRing(player.x, player.z, 3.0, 0xe8b86a, 0.25);
    };
    btn.addEventListener('click', pick);
    modalKeyHandlers.push(pick);
    grid.appendChild(btn);
  });

  modalBox.append(title, grid);
}
function openWorkshopModal(poi: WorldPoi): void {
  if (!weaponEvolved && player.weaponForm === 'pistol') {
    world.markPoiUsed(poi);
    openWeaponEvolutionModal();
    return;
  }
  const avail = WORKSHOP_MODS.filter((w) => !player.hasWorkshop(w.id));
  if (avail.length === 0 || workshopsUsed >= 2) {
    world.markPoiUsed(poi);
    openLevelUpModal();
    return;
  }

  state = 'MODAL';
  leftMouseDown = false;
  keys.clear();
  modalOverlay.style.display = 'flex';
  modalBox.innerHTML = '';
  modalKeyHandlers = [];

  const title = document.createElement('div');
  title.textContent = 'DIRBTUVĖ';
  title.style.cssText = 'font-size:17px;font-weight:700;letter-spacing:0.18em;color:#f2b84b;margin-bottom:14px;';

  const grid = document.createElement('div');
  grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;';

  avail.forEach((w: WorkshopModDef, idx) => {
    const btn = document.createElement('button');
    btn.style.cssText =
      'padding:14px 12px;border-radius:6px;cursor:pointer;font-family:inherit;text-align:center;' +
      'background:rgba(32,28,22,0.97);border:1.5px solid #f2b84b;color:#ffffff;' +
      'display:flex;flex-direction:column;align-items:center;gap:6px;';
    btn.innerHTML =
      `<div style="font-size:10px;color:#f2b84b;font-weight:700;">[${idx + 1}]</div>` +
      `<div>${w.svg}</div>` +
      `<div style="font-size:13px;font-weight:700;">${w.name}</div>` +
      `<div style="font-size:10px;color:#d6cbb8;">${w.stat}</div>`;
    const pick = () => {
      world.markPoiUsed(poi);
      workshopsUsed++;
      player.workshopMods.add(w.id);
      modalOverlay.style.display = 'none';
      state = 'PLAYING';
      fx.spawnShockRing(poi.x, poi.z, 3.8, 0xf2b84b, 0.32);
      showBanner(w.name, 2.0);
    };
    btn.addEventListener('click', pick);
    modalKeyHandlers.push(pick);
    grid.appendChild(btn);
  });

  modalBox.append(title, grid);
}
// ============================================================================// COMBAT & ENEMY CALLBACKS// ============================================================================
const enemyCallbacks: EnemyCallbacks = {
  onPlayerDamaged(dmg: number, dirX: number, dirZ: number) {
    const res = player.takeDamage(dmg);
    if (res.actualHpLost > 0) {
      dmgFlash = 0.45;
      addCameraKick(dirX, dirZ, 6.5, 0.5);
    } else if (res.armorHit) {
      dmgFlash = 0.22;
      addCameraKick(dirX, dirZ, 4.0, 0.25);
    } else if (res.shieldHit) {
      shieldFlash = 0.35;
      fx.spawnShockRing(player.x, player.z, 1.5, 0x6ec6ff, 0.16);
    }

    if (player.hp <= 0 && state === 'PLAYING') {
      endRun(false);
    }
  },

  onEnemyKilled(enemy: HordeEnemy, viaPhysics: boolean) {
    kills++;
    const bonus = viaPhysics ? 1.25 : 1.0;
    if (enemy.kind === 'boss') {
      dataEarnedRun += 65;
      spawnXp(enemy.x, enemy.z, 250);
      world.unlockArena();
      endRun(true);
      return;
    }

    const baseXp = enemy.kind === 'ram' ? 45 : enemy.kind === 'shield' ? 22 : enemy.kind === 'spitter' ? 16 : 10;
    dataEarnedRun += enemy.kind === 'ram' ? 4 : enemy.kind === 'shield' ? 2 : 1;
    spawnXp(enemy.x, enemy.z, Math.round(baseXp * bonus));
  },

  onBossBanner(text: string) {
    showBanner(text, 2.8);
  },

  onHeavyImpact(strength: number, dirX: number, dirZ: number, hitstopSec: number) {
    addCameraKick(dirX, dirZ, 9.0 * strength, 0.65 * strength);
    if (hitstopSec > 0) hitstopTimer = Math.max(hitstopTimer, hitstopSec);
  }
};
function firePlayerWeapon(): void {
  const stats = player.getWeaponStats(meta);
  player.fireTimer = stats.cooldown;

  const dirX = Math.sin(player.yaw);
  const dirZ = Math.cos(player.yaw);
  const muzzleX = player.x + dirX * 0.85;
  const muzzleZ = player.z + dirZ * 0.85;

  for (let p = 0; p < stats.pellets; p++) {
    const fanOff = stats.pellets > 1 ? (p / (stats.pellets - 1) - 0.5) * 0.26 : 0;
    const ang = player.yaw + fanOff + (Math.random() - 0.5) * stats.spread;
    const bx = Math.sin(ang);
    const bz = Math.cos(ang);

    ballistics.spawnBullet({
      isHeavy: stats.isHeavy,
      isOvercharged: stats.isOvercharged,
      isBraced: player.brace >= 0.85,
      x: muzzleX,
      z: muzzleZ,
      dirX: bx,
      dirZ: bz,
      speed: stats.speed,
      damage: stats.damage,
      knockback: stats.knockback,
      pierceLeft: stats.pierce,
      bouncesLeft: stats.bounces,
      color: stats.color
    });
  }

  // Eject brass shell casing to the right
  const rightX = -dirZ;
  const rightZ = dirX;
  fx.spawnShell(player.x + rightX * 0.3, 1.05, player.z + rightZ * 0.3, rightX, rightZ, 1.0);
  fx.triggerFlash(muzzleX, 1.1, muzzleZ, stats.color, stats.isHeavy ? 6.5 : 4.2, 0.045);

  // Subtle weapon recoil push & camera kickback
  player.vx -= dirX * stats.recoilPush;
  player.vz -= dirZ * stats.recoilPush;
  addCameraKick(-dirX, -dirZ, stats.isHeavy ? 2.8 : 1.3, stats.isHeavy ? 0.15 : 0.05);
}
function triggerKineticBlast(): void {
  if (player.blastCooldown > 0) return;
  const powerMul = 1 + player.brace * 0.65;
  player.blastCooldown = player.blastMaxCooldown;
  player.brace = 0;

  const dirX = Math.sin(player.yaw);
  const dirZ = Math.cos(player.yaw);
  const hits = enemies.applyKineticBlast(player, fx, enemyCallbacks, powerMul);

  // Also shoves nearby fuel barrels into the horde!
  world.pushDynamicFuelFromBody(player.x + dirX * 2.2, player.z + dirZ * 2.2, 3.2, dirX * 16, dirZ * 16, 4.0);

  fx.spawnShockRing(player.x, player.z, 7.5 * powerMul, 0xe6c882, 0.28);
  fx.triggerFlash(player.x + dirX * 1.4, 1.0, player.z + dirZ * 1.4, 0xffe4a0, 8.0, 0.09);
  addCameraKick(-dirX, -dirZ, 8.5 * powerMul, 0.55);
  if (hits >= 6) hitstopTimer = 0.032;
}
function updateAutoSkills(dt: number): void {
  // 1. Rail Strike (Linijinis Smūgis)
  const railRank = player.getRank('rail_strike');
  if (railRank > 0) {
    player.railTimer -= dt;
    if (player.railTimer <= 0) {
      player.railTimer = Math.max(2.2, 5.2 - railRank * 0.55);
      const target = enemies.findNearestEnemy(player.x, player.z, 22);
      const dirX = target ? (target.x - player.x) / (Math.hypot(target.x - player.x, target.z - player.z) || 1) : Math.sin(player.yaw);
      const dirZ = target ? (target.z - player.z) / (Math.hypot(target.x - player.x, target.z - player.z) || 1) : Math.cos(player.yaw);
      enemies.applyRailLine(player.x, player.z, dirX, dirZ, 22, 65 + railRank * 30, player, world, fx, enemyCallbacks);
      addCameraKick(-dirX, -dirZ, 6.0, 0.35);
    }
  }

  // 2. Fortress Shock Ring (Tvirtovės Žiedas)
  const ringRank = player.getRank('shock_ring');
  if (ringRank > 0) {
    player.shockRingTimer -= dt;
    if (player.shockRingTimer <= 0) {
      player.shockRingTimer = Math.max(2.6, 5.6 - ringRank * 0.5);
      const rad = 4.6 + ringRank * 0.85;
      fx.spawnShockRing(player.x, player.z, rad, 0x9f96e8, 0.32);
      enemies.applyExplosion(player.x, player.z, rad, 18 + ringRank * 4, 28 + ringRank * 14, fx, enemyCallbacks, player, 4.5);
    }
  }

  // 3. Mortar (Minosvaidis)
  const mortarRank = player.getRank('mortar');
  if (mortarRank > 0) {
    player.mortarTimer -= dt;
    if (player.mortarTimer <= 0) {
      player.mortarTimer = Math.max(2.8, 6.4 - mortarRank * 0.65);
      const cluster = enemies.findDensestCluster(player.x, player.z, 22);
      const tx = cluster ? cluster.x : player.x + Math.sin(player.yaw) * 10;
      const tz = cluster ? cluster.z : player.z + Math.cos(player.yaw) * 10;
      fx.queueMortar(tx, tz, 4.4 + mortarRank * 0.55, 85 + mortarRank * 38, 0.65);
    }
  }

  // 4. Flechette Salvo (Adatų Salvė)
  const flechRank = player.getRank('flechette');
  if (flechRank > 0) {
    player.flechetteTimer -= dt;
    if (player.flechetteTimer <= 0) {
      player.flechetteTimer = Math.max(1.2, 3.0 - flechRank * 0.35);
      const target = enemies.findNearestEnemy(player.x, player.z, 15);
      if (target) {
        const dx = target.x - player.x;
        const dz = target.z - player.z;
        const d = Math.hypot(dx, dz) || 1;
        ballistics.spawnFragmentCone(player.x, player.z, dx / d, dz / d, 4 + flechRank * 2, 16 + flechRank * 6, 36, 0x8ac6e8);
      }
    }
  }
}
// ============================================================================// PACED 10-MINUTE HORDE DIRECTOR// ============================================================================
function updateHordeDirector(dt: number): void {
  const progress = Math.min(1, runTime / BOSS_CLIMAX_SECONDS); // 0.0 -> 1.0 over 10 mins
  const diffMul = 1.0 + progress * 1.45;

  // 1. Continuous Swarm + Spitter trickle that accelerates smoothly
  swarmTimer -= dt;
  if (swarmTimer <= 0) {
    // Early game: slow trickle (every ~1.45s, 2-3 tough enemies)
    // Late game: dense horde (every ~0.35s, 6-10 enemies)
    swarmTimer = Math.max(0.32, 1.45 - progress * 1.1);
    const batch = 2 + Math.floor(progress * 7);

    for (let i = 0; i < batch; i++) {
      const a = Math.random() * Math.PI * 2;
      const dist = 24 + Math.random() * 10;
      const sx = player.x + Math.sin(a) * dist;
      const sz = player.z + Math.cos(a) * dist;
      if (world.isPointBlocked(sx, sz, 0.5)) continue;

      let kind: 'swarm' | 'spitter' | 'shield' = 'swarm';
      const roll = Math.random();
      if (runTime > 45 && roll < 0.16) kind = 'spitter';
      else if (runTime > 90 && roll < 0.28 + progress * 0.14) kind = 'shield';

      enemies.spawn(kind, sx, sz, diffMul);
    }
  }

  // 2. Shield Phalanx formations (starts after 55s)
  if (runTime > 55) {
    phalanxTimer -= dt;
    if (phalanxTimer <= 0) {
      phalanxTimer = Math.max(22, 48 - progress * 24);
      const a = Math.random() * Math.PI * 2;
      const cx = player.x + Math.sin(a) * 26;
      const cz = player.z + Math.cos(a) * 26;
      enemies.spawnShieldPhalanx(cx, cz, player.x, player.z, 3 + Math.floor(progress * 3), diffMul, world);
      showBanner('SKYDŲ FALANGA', 1.6);
    }
  }

  // 3. Heavy Ram Juggernauts (starts after 2:00)
  if (runTime > 120) {
    ramTimer -= dt;
    if (ramTimer <= 0) {
      ramTimer = Math.max(18, 42 - progress * 22);
      const a = Math.random() * Math.PI * 2;
      const rx = player.x + Math.sin(a) * 28;
      const rz = player.z + Math.cos(a) * 28;
      if (!world.isPointBlocked(rx, rz, 0.9)) {
        enemies.spawn('ram', rx, rz, diffMul);
        showBanner('TARANAS', 1.6);
      }
    }
  }

  // 4. Horde Avalanche Waves (starts after 1:30)
  if (runTime > 90) {
    avalancheTimer -= dt;
    if (avalancheTimer <= 0) {
      avalancheTimer = Math.max(35, 75 - progress * 35);
      const a = Math.random() * Math.PI * 2;
      enemies.spawnAvalanche(player.x, player.z, a, 24 + Math.floor(progress * 45), diffMul, world);
      showBanner('ORDOS LAVINA', 2.0);
    }
  }

  // 5. 10:00 Climax Boss: ARCHITEKTAS
  if (runTime >= BOSS_CLIMAX_SECONDS && !climaxBossSpawned) {
    climaxBossSpawned = true;
    const bx = player.x;
    const bz = player.z - 16;
    world.lockArena(player.x, player.z, 26);
    enemies.spawn('boss', bx, bz, 1.2);
    showBanner('ARCHITEKTAS ATVYKO', 3.2);
  }
}
// ============================================================================// XP SHARDS & LEVEL UP// ============================================================================
function updateXpShards(dt: number): void {
  let count = 0;
  const magSq = player.magnetRange * player.magnetRange;

  for (let i = 0; i < xpShards.length; i++) {
    const s = xpShards[i];
    if (!s.active) continue;

    s.phase += dt * 4.0;
    const dx = player.x - s.x;
    const dz = player.z - s.z;
    const dSq = dx * dx + dz * dz;

    if (dSq <= magSq) s.magnet = true;

    if (s.magnet) {
      const d = Math.sqrt(dSq) || 0.01;
      const pullSpd = 18.0;
      s.x += (dx / d) * pullSpd * dt;
      s.z += (dz / d) * pullSpd * dt;

      if (d <= 0.75) {
        s.active = false;
        xp += s.xp;
        if (xp >= xpNext) {
          xp -= xpNext;
          level++;
          xpNext = Math.round(95 * Math.pow(1.22, level - 1));
          if (level === 4 && !weaponEvolved && player.weaponForm === 'pistol') {
            player.onLevelUpRestore();
            openWeaponEvolutionModal();
          } else {
            openLevelUpModal();
          }
        }
        continue;
      }
    } else {
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      s.vx *= Math.max(0, 1 - dt * 6);
      s.vz *= Math.max(0, 1 - dt * 6);
    }

    xpPos.set(s.x, 0.35 + Math.sin(s.phase) * 0.08, s.z);
    xpEuler.set(0, s.phase * 0.7, 0);
    xpQuat.setFromEuler(xpEuler);
    const sc = Math.min(1.8, 0.9 + s.xp * 0.012);
    xpScale.setScalar(sc);
    xpMat.compose(xpPos, xpQuat, xpScale);
    xpMesh.setMatrixAt(count++, xpMat);
  }

  xpMesh.count = count;
  if (count > 0 || prevXpCount > 0) {
    xpMesh.instanceMatrix.needsUpdate = true;
  }
  prevXpCount = count;
}
// ============================================================================// RUN LIFECYCLE// ============================================================================
function startNewRun(): void {
  worldSeed = Math.floor(Math.random() * 900000) + 10000;
  world.reset(worldSeed, 0, meta.extraFuelMod);
  fx.clear();
  ballistics.clear();
  enemies.clear();
  clearXp();

  player.reset(meta);

  runTime = 0;
  kills = 0;
  dataEarnedRun = 0;
  level = 1;
  xp = 0;
  xpNext = 95;
  weaponEvolved = false;
  climaxBossSpawned = false;
  workshopsUsed = 0;

  swarmTimer = 0.5;
  phalanxTimer = 55.0;
  ramTimer = 135.0;
  avalancheTimer = 95.0;
  hitstopTimer = 0;
  dmgFlash = 0;
  shieldFlash = 0;

  camFocusX = 0;
  camFocusZ = 0;
  camKickX = 0;
  camKickZ = 0;
  camKickVx = 0;
  camKickVz = 0;
  camDropY = 0;
  camDropVy = 0;

  state = 'PLAYING';
  modalOverlay.style.display = 'none';
  topHudEl.style.display = 'block';
  reticleEl.style.display = 'block';
  showBanner('VILNIAUS ROTUŠĖS AIKŠTĖ · IŠGYVENK 10:00', 2.4);
}
function endRun(isVictory: boolean): void {
  state = isVictory ? 'VICTORY' : 'DEAD';
  leftMouseDown = false;
  keys.clear();
  topHudEl.style.display = 'none';
  reticleEl.style.display = 'none';
  bossBarWrap.style.display = 'none';
  poiPromptEl.style.display = 'none';

  meta.runsPlayed++;
  if (isVictory) meta.victories++;
  if (runTime > meta.bestTime) meta.bestTime = runTime;
  meta.dataPoints += dataEarnedRun;
  saveMetaSave(meta);

  const mins = Math.floor(runTime / 60);
  const secs = Math.floor(runTime % 60).toString().padStart(2, '0');
  renderMetaMenu(
    isVictory ? 'SEKTORIUS IŠVALYTAS' : 'ŽUVAI',
    `LAIKAS: ${mins}:${secs} · SUNAIKINTA: ${kills} · GAUTI DUOMENYS: +${dataEarnedRun} (VISO: ${meta.dataPoints})`,
    isVictory
  );
}
// ============================================================================// INPUT LISTENERS// ============================================================================
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

window.addEventListener('mousemove', (e) => {
  mouseNdcX = (e.clientX / window.innerWidth) * 2 - 1;
  mouseNdcY = -(e.clientY / window.innerHeight) * 2 + 1;
  reticleEl.style.left = `${e.clientX}px`;
  reticleEl.style.top = `${e.clientY}px`;
});

window.addEventListener('mousedown', (e) => {
  if (state !== 'PLAYING') return;
  if (e.button === 0) leftMouseDown = true;
  if (e.button === 2) triggerKineticBlast();
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 0) leftMouseDown = false;
});

window.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  const code = e.code;

  if (state === 'MODAL') {
    if (code === 'Digit1' && modalKeyHandlers[0]) modalKeyHandlers[0]();
    else if (code === 'Digit2' && modalKeyHandlers[1]) modalKeyHandlers[1]();
    else if (code === 'Digit3' && modalKeyHandlers[2]) modalKeyHandlers[2]();
    return;
  }

  if (code === 'KeyJ' && (state === 'PLAYING' || state === 'PAUSED')) {
    togglePause();
    return;
  }

  if (state !== 'PLAYING') return;

  keys.add(code);

  if (code === 'KeyT') {
    autoFire = !autoFire;
  } else if (code === 'Space') {
    e.preventDefault();
    let mx = 0;
    let mz = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) mz -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) mz += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
    if (player.triggerSlide(mx, mz)) {
      fx.spawnShockRing(player.x, player.z, 1.8, 0x8ac6e8, 0.18);
    }
  } else if (code === 'KeyE' && activePoi) {
    if (activePoi.kind === 'boss_beacon') {
      world.markPoiUsed(activePoi);
      world.lockArena(activePoi.x, activePoi.z, 26);
      enemies.spawn('boss', activePoi.x, activePoi.z - 8, 1.15);
      showBanner('ARCHITEKTAS IŠKVIESTAS', 2.6);
    } else {
      openWorkshopModal(activePoi);
    }
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});
// ============================================================================// MAIN LOOP// ============================================================================
let lastTime = performance.now();
function animate(now: number): void {
  requestAnimationFrame(animate);

  const rawDt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (state === 'PLAYING') {
    if (hitstopTimer > 0) {
      hitstopTimer -= rawDt;
    } else {
      const dt = rawDt;
      runTime += dt;

      // Aiming via ground plane raycast
      raycaster.setFromCamera(new THREE.Vector2(mouseNdcX, mouseNdcY), camera);
      let aimYaw = player.yaw;
      if (raycaster.ray.intersectPlane(groundPlane, aimPoint)) {
        aimYaw = Math.atan2(aimPoint.x - player.x, aimPoint.z - player.z);
      }

      // Movement vector
      let moveX = 0;
      let moveZ = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) moveZ -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) moveZ += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) moveX -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) moveX += 1;

      player.update(dt, moveX, moveZ, aimYaw, world);

      if ((leftMouseDown || autoFire) && player.fireTimer <= 0) {
        firePlayerWeapon();
      }

      updateAutoSkills(dt);
      updateHordeDirector(dt);

      world.update(dt, player.x, player.z, {
        onFuelDetonate(box: WorldBox) {
          fx.spawnShockRing(box.x, box.z, 6.8, 0xff7838, 0.36);
          fx.triggerFlash(box.x, 1.5, box.z, 0xff8c38, 11.0, 0.14);
          world.stampCrater(box.x, box.z, 4.2);
          enemies.applyExplosion(box.x, box.z, 6.8, 28, 165, fx, enemyCallbacks, player, 7.5);
          addCameraKick(player.x - box.x, player.z - box.z, 10.5, 0.8);
          hitstopTimer = 0.035;
        },
        onLampZap(x: number, z: number, radius: number) {
          fx.spawnShockRing(x, z, radius, 0x8ac6ff, 0.22);
          enemies.applyExplosion(x, z, radius, 6, 22, fx, enemyCallbacks, player, 0);
        },
        onPropHit(prop: WorldProp) {
          fx.spawnChips(prop.x, 0.8, prop.z, 0, 1, 8, prop.kind === 'bench' ? 0x8c6239 : 0xffe0a3, 5.5, 0.9);
        }
      });

      ballistics.update(dt, player, world, fx, {
        queryEnemyCandidates: (minX, maxX, minZ, maxZ, out) => enemies.queryCandidates(minX, maxX, minZ, maxZ, out),
        onBulletHitEnemy: (id, b, hx, hz, dx, dz) =>
          enemies.handleBulletHit(id, b, hx, hz, dx, dz, player, fx, enemyCallbacks),
        onBoxShattered: (box, dx, dz) => {
          fx.spawnChips(box.x, 1.0, box.z, dx, dz, 14, box.material === 'glass' ? 0x9bd6f0 : 0x88847c, 7.0, 1.1);
        },
        onFuelDetonated: (box) => {
          fx.spawnShockRing(box.x, box.z, 6.8, 0xff7838, 0.36);
          fx.triggerFlash(box.x, 1.5, box.z, 0xff8c38, 11.0, 0.14);
          world.stampCrater(box.x, box.z, 4.2);
          enemies.applyExplosion(box.x, box.z, 6.8, 28, 165, fx, enemyCallbacks, player, 7.5);
          addCameraKick(player.x - box.x, player.z - box.z, 10.5, 0.8);
        }
      });

      enemies.update(dt, player, world, fx, enemyCallbacks);

      fx.update(dt, world, (mx, mz, rad, dmg) => {
        fx.spawnShockRing(mx, mz, rad, 0xff8c42, 0.32);
        world.stampCrater(mx, mz, rad * 0.7);
        enemies.applyExplosion(mx, mz, rad, 24, dmg, fx, enemyCallbacks, player, 6.5);
        addCameraKick(player.x - mx, player.z - mz, 7.0, 0.45);
      });

      updateXpShards(dt);

      // Check nearby interactive POI
      activePoi = null;
      let bestPoiD = 3.2 * 3.2;
      const pois = world.getActivePois();
      for (let i = 0; i < pois.length; i++) {
        const p = pois[i];
        const dSq = (p.x - player.x) ** 2 + (p.z - player.z) ** 2;
        if (dSq < bestPoiD) {
          bestPoiD = dSq;
          activePoi = p;
        }
      }
      if (activePoi) {
        poiPromptEl.style.display = 'block';
        poiPromptEl.textContent = `[E] ${activePoi.label}`;
      } else {
        poiPromptEl.style.display = 'none';
      }
    }

    // Smooth camera follow + directional kickback spring
    camFocusX += (player.x - camFocusX) * Math.min(1, rawDt * 11);
    camFocusZ += (player.z - camFocusZ) * Math.min(1, rawDt * 11);

    camKickX += camKickVx * rawDt;
    camKickZ += camKickVz * rawDt;
    camKickVx += (-camKickX * 48 - camKickVx * 11) * rawDt;
    camKickVz += (-camKickZ * 48 - camKickVz * 11) * rawDt;

    camDropY += camDropVy * rawDt;
    camDropVy += (-camDropY * 52 - camDropVy * 12) * rawDt;

    camera.position.set(
      camFocusX + CAM_OFF_X + camKickX,
      CAM_OFF_Y + camDropY,
      camFocusZ + CAM_OFF_Z + camKickZ
    );
    camera.lookAt(camFocusX + camKickX * 0.4, 0.8, camFocusZ + camKickZ * 0.4);

    dirLight.position.set(player.x + 18, 52, player.z + 16);
    dirLight.target.position.set(player.x, 0, player.z);
    playerLight.position.set(player.x, 2.4, player.z);

    // Update HUD
    const mins = Math.floor(runTime / 60).toString().padStart(2, '0');
    const secs = Math.floor(runTime % 60).toString().padStart(2, '0');
    topHudEl.textContent = `${mins}:${secs} · KILLS ${kills} · DUOMENYS +${dataEarnedRun}`;

    shieldUi.val.textContent = `${Math.ceil(player.shield)}/${player.maxShield}`;
    shieldUi.fill.style.width = `${(player.shield / Math.max(1, player.maxShield)) * 100}%`;

    armorUi.val.textContent = `${Math.ceil(player.armor)}/${player.maxArmor} (-${Math.round(player.armorDamageReduction * 100)}%)`;
    armorUi.fill.style.width = `${(player.armor / Math.max(1, player.maxArmor)) * 100}%`;

    hpUi.val.textContent = `${Math.ceil(player.hp)}/${player.maxHp}`;
    hpUi.fill.style.width = `${(player.hp / Math.max(1, player.maxHp)) * 100}%`;

    braceUi.val.textContent = `${Math.round(player.brace * 100)}%`;
    braceUi.fill.style.width = `${player.brace * 100}%`;

    const blastReady = player.blastCooldown <= 0;
    blastUi.val.textContent = blastReady ? 'PARUOŠTA' : `${player.blastCooldown.toFixed(1)}s`;
    blastUi.fill.style.width = `${(1 - player.blastCooldown / player.blastMaxCooldown) * 100}%`;

    wepNameEl.textContent = player.weaponForm.toUpperCase();
    autoBadgeEl.textContent = autoFire ? '[T] AUTO: ĮJUNGTA' : '[T] AUTO: IŠJUNGTA';

    lvlEl.textContent = `LVL ${level} · XP ${xp}/${xpNext}`;
    xpFill.style.width = `${Math.min(100, (xp / Math.max(1, xpNext)) * 100)}%`;

    const boss = enemies.getActiveBoss();
    if (boss) {
      bossBarWrap.style.display = 'block';
      bossBarFill.style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100)}%`;
    } else {
      bossBarWrap.style.display = 'none';
    }

    if (bannerTimer > 0) {
      bannerTimer -= rawDt;
      if (bannerTimer <= 0) bannerEl.style.opacity = '0';
    }

    if (dmgFlash > 0) {
      dmgFlash = Math.max(0, dmgFlash - rawDt * 1.6);
      dmgVignetteEl.style.opacity = `${dmgFlash}`;
    } else if (shieldFlash > 0) {
      shieldFlash = Math.max(0, shieldFlash - rawDt * 2.0);
      dmgVignetteEl.style.opacity = '0';
    }
  }

  renderer.render(scene, camera);
}
// Start in Meta Menu
renderMetaMenu('QUARANTINE SECTOR // VILNIUS', `DUOMENYS: ${meta.dataPoints} · PERGALĖS: ${meta.victories}`);
requestAnimationFrame(animate);


