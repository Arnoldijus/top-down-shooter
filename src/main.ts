import * as THREE from 'three';
import {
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
} from './physicsCombat';
import { EnemyCallbacks, HordeEnemyManager } from './physicsEnemies';
import { PhysicsWorld, WorldBox, WorldPoi, WorldProp } from './physicsWorld';

type RunState = 'MENU' | 'PLAYING' | 'PAUSED' | 'MODAL' | 'DEAD' | 'VICTORY';

const BOSS_CLIMAX_SECONDS = 600; // 10:00 climax

const mount = document.getElementById('canvas-mount') || document.body;
const legacyRoot = document.getElementById('game-root');
if (legacyRoot) {
  for (const child of Array.from(legacyRoot.children)) {
    if (child.id !== 'canvas-mount') (child as HTMLElement).style.display = 'none';
  }
}
document.body.style.margin = '0';
document.body.style.overflow = 'hidden';
document.body.style.background = '#202226';
document.body.style.userSelect = 'none';

// ============================================================================
// 120 FPS CHROMEBOOK-SAFE RENDERER (ZERO SCREEN SHAKE, WARM VILNIUS LIGHT)
// ============================================================================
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

const scene = new THREE.Scene();
const BG_HEX = 0x22252b;
scene.background = new THREE.Color(BG_HEX);
scene.fog = new THREE.Fog(BG_HEX, 86, 175);

const camera = new THREE.PerspectiveCamera(
  38,
  window.innerWidth / Math.max(1, window.innerHeight),
  0.5,
  210
);
const CAM_OFF_X = -17.0;
const CAM_OFF_Y = 30.2;
const CAM_OFF_Z = 20.4;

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

// ============================================================================
// CORE SYSTEMS
// ============================================================================
let meta: MetaSaveData = loadMetaSave();
let worldSeed = Math.floor(Math.random() * 900000) + 10000;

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
}
const MAX_XP = 260;
const xpMesh = new THREE.InstancedMesh(
  new THREE.OctahedronGeometry(0.18, 0),
  new THREE.MeshBasicMaterial({ color: 0xf2cf72 }),
  MAX_XP
);
xpMesh.frustumCulled = false;
xpMesh.count = 0;
xpMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
scene.add(xpMesh);
const xpShards: XpShard[] = [];
for (let i = 0; i < MAX_XP; i++) {
  xpShards.push({ active: false, x: 0, z: 0, vx: 0, vz: 0, xp: 10, magnet: false, phase: 0 });
}
let prevXpCount = 0;
const xpMat = new THREE.Matrix4();
const xpPos = new THREE.Vector3();
const xpQuat = new THREE.Quaternion();
const xpEuler = new THREE.Euler();
const xpScale = new THREE.Vector3(1, 1, 1);

function clearXp(): void {
  for (const s of xpShards) s.active = false;
  xpMesh.count = 0;
  prevXpCount = 0;
  xpMesh.instanceMatrix.needsUpdate = true;
}

function spawnXp(x: number, z: number, amount: number): void {
  // Merge into a nearby un-magnetized shard so massive 1000+ kills never overflow MAX_XP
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

// ============================================================================
// MINIMAL-TEXT HUD
// ============================================================================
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
  'position:fixed;top:46px;left:50%;transform:translateX(-50%);width:min(400px,66vw);display:none;';
const bossBarLabel = document.createElement('div');
bossBarLabel.style.cssText = 'font-size:10px;letter-spacing:0.16em;color:#ff9e54;text-align:center;margin-bottom:3px;font-weight:700;';
bossBarLabel.textContent = 'ARCHITEKTAS';
const bossBarTrack = document.createElement('div');
bossBarTrack.style.cssText = 'height:9px;background:rgba(10,13,18,0.9);border:1px solid rgba(255,140,66,0.65);border-radius:2px;overflow:hidden;';
const bossBarFill = document.createElement('div');
bossBarFill.style.cssText = 'height:100%;width:100%;background:linear-gradient(90deg,#d84a2a,#ff9838);';
bossBarTrack.appendChild(bossBarFill);
bossBarWrap.append(bossBarLabel, bossBarTrack);
uiRoot.appendChild(bossBarWrap);

const bottomLeft = document.createElement('div');
bottomLeft.style.cssText =
  'position:fixed;bottom:16px;left:20px;width:216px;display:flex;flex-direction:column;gap:5px;';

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

const hpUi = makeBar('HP', '#c93c3c');
const braceUi = makeBar('STOVĖSENA', '#8ac6e8');
const blastUi = makeBar('BANGA [RMB] · TVERKMĖ', '#e6c882');
const wepTagRow = document.createElement('div');
wepTagRow.style.cssText = 'display:flex;justify-content:space-between;font-size:10px;letter-spacing:0.1em;color:#f0dcb4;margin-top:2px;';
const wepNameEl = document.createElement('span');
const autoBadgeEl = document.createElement('span');
autoBadgeEl.style.color = '#8ac6e8';
wepTagRow.append(wepNameEl, autoBadgeEl);
bottomLeft.append(hpUi.row, braceUi.row, blastUi.row, wepTagRow);
uiRoot.appendChild(bottomLeft);

const bottomCenter = document.createElement('div');
bottomCenter.style.cssText =
  'position:fixed;bottom:16px;left:50%;transform:translateX(-50%);width:min(360px,50vw);text-align:center;';
const lvlEl = document.createElement('div');
lvlEl.style.cssText = 'font-size:10px;letter-spacing:0.12em;color:#cfdbe6;margin-bottom:3px;';
const xpTrack = document.createElement('div');
xpTrack.style.cssText = 'height:5px;background:rgba(10,13,18,0.85);border:1px solid rgba(255,255,255,0.16);border-radius:2px;overflow:hidden;';
const xpFill = document.createElement('div');
xpFill.style.cssText = 'height:100%;width:0%;background:#e8c468;transition:width 0.12s;';
xpTrack.appendChild(xpFill);
bottomCenter.append(lvlEl, xpTrack);
uiRoot.appendChild(bottomCenter);

const compassPips: HTMLDivElement[] = [];
for (let i = 0; i < 3; i++) {
  const el = document.createElement('div');
  el.style.cssText =
    'position:fixed;left:0;top:0;display:none;padding:4px 8px;border-radius:4px;' +
    'background:rgba(12,16,24,0.9);border:1px solid #f2b84b;font-size:10px;font-weight:700;' +
    'letter-spacing:0.06em;white-space:nowrap;transform:translate(-50%,-50%);';
  uiRoot.appendChild(el);
  compassPips.push(el);
}

const poiPromptEl = document.createElement('div');
poiPromptEl.style.cssText =
  'position:fixed;left:0;top:0;display:none;padding:4px 9px;border-radius:4px;' +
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
  'background:rgba(9,12,18,0.80);backdrop-filter:blur(3px);pointer-events:auto;z-index:45;';
const modalBox = document.createElement('div');
modalBox.style.cssText =
  'width:min(680px,92vw);padding:22px 24px;border-radius:6px;' +
  'background:rgba(17,22,30,0.97);border:1px solid rgba(226,189,114,0.4);' +
  'box-shadow:0 20px 55px rgba(0,0,0,0.72);text-align:center;';
modalOverlay.appendChild(modalBox);
uiRoot.appendChild(modalOverlay);

// ============================================================================
// RUN STATE
// ============================================================================
let state: RunState = 'MENU';
let runTime = 0;
let kills = 0;
let swarmKillCount = 0;
let dataEarnedRun = 0;
let level = 1;
let xp = 0;
let xpNext = 75;
let weaponEvolved = false;
let climaxBossSpawned = false;
let workshopsUsed = 0;
let swarmTimer = 0.35;
let phalanxTimer = 50.0;
let ramTimer = 140.0;
let surpriseTimer = 65.0;
let surpriseCount = 0;
let hitstopTimer = 0;
let bannerTimer = 0;
let dmgFlash = 0;
let modalKeyHandlers: Array<() => void> = [];

let camFocusX = 0;
let camFocusZ = 0;
let camKickX = 0;
let camKickZ = 0;
let camKickVx = 0;
let camKickVz = 0;
let camDropY = 0;
let camDropVy = 0;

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

// ============================================================================
// META SHOP + VISUAL SVG UPGRADE MODALS
// ============================================================================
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
    { form: 'pistol', name: 'PISTOLETAS', unlocked: true, cost: 0 },
    { form: 'uzi', name: 'UZI', unlocked: meta.unlockedUzi, cost: 140 },
    { form: 'rifle', name: 'RIFLE', unlocked: meta.unlockedRifle, cost: 200 }
  ];

  for (const w of weps) {
    const selected = meta.selectedWeapon === w.form;
    const canBuy = !w.unlocked && meta.dataPoints >= w.cost;
    const btn = document.createElement('button');
    btn.style.cssText =
      `padding:8px 10px;border-radius:5px;font-family:inherit;font-size:11px;font-weight:700;cursor:${w.unlocked || canBuy ? 'pointer' : 'default'};` +
      `background:${selected ? 'rgba(217,164,75,0.22)' : 'rgba(24,31,42,0.9)'};` +
      `border:1px solid ${selected ? '#f2b84b' : w.unlocked ? '#6c7c8c' : canBuy ? '#8ac6e8' : 'rgba(255,255,255,0.12)'};` +
      `color:${selected ? '#ffe49c' : w.unlocked ? '#dce4ec' : canBuy ? '#8ac6e8' : '#6c7c8c'};`;
    btn.textContent = w.unlocked ? (selected ? `✓ ${w.name}` : w.name) : `${w.name} (${w.cost} D)`;
    btn.addEventListener('click', () => {
      if (w.unlocked) {
        meta.selectedWeapon = w.form;
        saveMetaSave(meta);
        renderMetaMenu(titleText, `DUOMENYS: ${meta.dataPoints} · PERGALĖS: ${meta.victories}`, isVictory);
      } else if (canBuy) {
        meta.dataPoints -= w.cost;
        if (w.form === 'uzi') meta.unlockedUzi = true;
        if (w.form === 'rifle') meta.unlockedRifle = true;
        meta.selectedWeapon = w.form;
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
    lastTime = performance.now();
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
      showBanner(o.form === 'uzi' ? 'UZI' : 'RIFLE', 1.8);
    };
    btn.addEventListener('click', pick);
    modalKeyHandlers.push(pick);
    grid.appendChild(btn);
  });

  modalBox.append(title, grid);
}

function openLevelUpModal(): void {
  const avail = UPGRADE_POOL.filter((u) => player.getRank(u.id) < u.maxRank);
  if (avail.length === 0) {
    player.hp = Math.min(player.maxHp, player.hp + 25);
    return;
  }

  state = 'MODAL';
  leftMouseDown = false;
  keys.clear();
  modalOverlay.style.display = 'flex';
  modalBox.innerHTML = '';
  modalKeyHandlers = [];

  const skills = avail.filter((u) => u.tag === 'ĮGŪDIS');
  const pool = [...avail];
  const choices: UpgradeDef[] = [];
  if (skills.length > 0 && level <= 5) {
    const pickedSkill = skills[Math.floor(Math.random() * skills.length)];
    choices.push(pickedSkill);
    const rmIdx = pool.indexOf(pickedSkill);
    if (rmIdx >= 0) pool.splice(rmIdx, 1);
  }
  while (choices.length < 3 && pool.length > 0) {
    choices.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  }

  const title = document.createElement('div');
  title.textContent = `LVL ${level}`;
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
      fx.spawnShockRing(player.x, player.z, 3.0, 0xe8d0a0, 0.25);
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

// ============================================================================
// WEAPON FIRE, FUEL PRESSURE BOMBS, PROP DESTRUCTION & AUTO-SKILLS
// ============================================================================
function handlePropBroken(pr: WorldProp): void {
  if (pr.kind === 'bench') {
    fx.spawnChips(pr.x, 0.6, pr.z, 0, 1, 14, 0x8a6444, 8.2, 1.1);
  } else {
    fx.spawnShockRing(pr.x, pr.z, 3.6, 0x9ee2ff, 0.25);
    fx.spawnChips(pr.x, 1.2, pr.z, 0, 1, 14, 0xffe48a, 8.6, 1.0);
  }
}

function handleFuelDetonation(box: WorldBox): void {
  const bx = box.x;
  const bz = box.z;
  const rad = 9.8;

  world.stampCrater(bx, bz, 4.4, 0x141315, 0x3b261d);
  world.damagePropsInArea(bx, bz, rad * 0.75, 0, 1, handlePropBroken);
  fx.spawnShockRing(bx, bz, rad, 0xff7838, 0.36);
  fx.spawnChips(bx, 1.1, bz, 0, 1, 30, 0xff9842, 11.5, 1.45);
  fx.triggerFlash(bx, 1.8, bz, 0xff8c38, 11.0, 0.12);

  const blastKills = enemies.applyExplosion(bx, bz, rad, 26, 175, fx, enemyCbs, player, 7.5);
  addCameraKick(bx - player.x, bz - player.z, 11.5, 4.2);
  hitstopTimer = Math.max(hitstopTimer, blastKills >= 3 ? 0.04 : 0.03);

  const chained = world.damageFuelInRadius(bx, bz, rad + 1.2);
  for (const nb of chained) {
    if (nb.id !== box.id) handleFuelDetonation(nb);
  }
}

function stepAutoSkills(dt: number): void {
  // 1. MINOSVAIDIS (Heavy cratering mortar scattering bowling pins)
  const mortarRank = player.getRank('mortar');
  if (mortarRank > 0) {
    player.mortarTimer -= dt;
    if (player.mortarTimer <= 0) {
      const cluster = enemies.findDensestCluster(player.x, player.z, 26);
      if (cluster) {
        player.mortarTimer = Math.max(1.9, 4.3 - mortarRank * 0.55);
        fx.queueMortar(cluster.x, cluster.z, 5.2 + mortarRank * 0.75, 85 + mortarRank * 26, 0.62);
      } else {
        player.mortarTimer = 0.4;
      }
    }
  }

  // 2. ADATŲ SALVĖ
  const flechRank = player.getRank('flechette');
  if (flechRank > 0) {
    player.flechetteTimer -= dt;
    if (player.flechetteTimer <= 0) {
      const near = enemies.findNearestEnemy(player.x, player.z, 15.5);
      if (near) {
        player.flechetteTimer = Math.max(1.05, 2.5 - flechRank * 0.35);
        const dx = near.x - player.x;
        const dz = near.z - player.z;
        const l = Math.hypot(dx, dz) || 1;
        ballistics.spawnFragmentCone(
          player.x + (dx / l) * 0.6,
          player.z + (dz / l) * 0.6,
          dx / l,
          dz / l,
          4 + flechRank * 2,
          18 + flechRank * 6,
          32,
          0x8ac6e8
        );
      } else {
        player.flechetteTimer = 0.35;
      }
    }
  }

  // 3. LINIJINIS SMŪGIS (Skewers & drags enemies 8m back into one crushed pile!)
  const railRank = player.getRank('rail_strike');
  if (railRank > 0) {
    player.railTimer -= dt;
    if (player.railTimer <= 0) {
      const cluster = enemies.findDensestCluster(player.x, player.z, 26);
      if (cluster) {
        player.railTimer = Math.max(2.6, 5.4 - railRank * 0.65);
        const dx = cluster.x - player.x;
        const dz = cluster.z - player.z;
        const l = Math.hypot(dx, dz) || 1;
        const railHits = enemies.applyRailLine(
          player.x,
          player.z,
          dx / l,
          dz / l,
          28,
          68 + railRank * 28,
          player,
          world,
          fx,
          enemyCbs
        );
        if (railHits >= 10) {
          hitstopTimer = Math.max(hitstopTimer, 0.04);
          addCameraKick(-dx / l, -dz / l, 7.5, 2.4);
        }
      } else {
        player.railTimer = 0.45;
      }
    }
  }

  // 4. TVIRTOVĖS ŽIEDAS (Gravitational tar press + periodic heavy crush pulse!)
  const ringRank = player.getRank('shock_ring');
  if (ringRank > 0) {
    player.shockRingTimer -= dt;
    if (player.shockRingTimer <= 0) {
      const r = player.getTarRadius();
      const near = enemies.findNearestEnemy(player.x, player.z, r);
      if (near) {
        player.shockRingTimer = Math.max(2.4, 4.6 - ringRank * 0.5);
        fx.spawnShockRing(player.x, player.z, r, 0x9f96e8, 0.3);
        enemies.applyExplosion(player.x, player.z, r, 16 + ringRank * 2.5, 24 + ringRank * 10, fx, enemyCbs, player, 3.0);
      } else {
        player.shockRingTimer = 0.35;
      }
    }
  }
}

function fireWeapon(): void {
  const form = player.weaponForm;
  const braceMul = player.braceMultiplier; // 1.0x .. 2.0x when braced!
  const isBracedFull = braceMul >= 1.75;
  const isOvercharged = player.overchargeTimer > 0;
  const rateMul = 1 + player.getRank('pierce') * 0.10 + (isOvercharged ? 0.18 : 0);
  const isHeavyMod = player.hasWorkshop('heavy_caliber');
  const isTri = player.hasWorkshop('tri_fan');

  let baseInterval = form === 'pistol' ? 0.34 : form === 'uzi' ? 0.095 : 0.22;
  let baseSpeed = form === 'pistol' ? 42 : form === 'uzi' ? 37 : 54;
  let baseDmg = form === 'pistol' ? 28 : form === 'uzi' ? 13 : 36;
  let baseKb = form === 'pistol' ? 7.8 : form === 'uzi' ? 3.5 : 10.5;
  let basePierce = form === 'pistol' ? 2 : form === 'uzi' ? 2 : 4;
  let baseRecoil = form === 'pistol' ? 0.75 : form === 'uzi' ? 0.85 : 2.1;
  let baseSpread = (form === 'pistol' ? 0.015 : form === 'uzi' ? 0.065 : 0.014) / braceMul;

  if (isHeavyMod) {
    baseKb *= 1.45;
    basePierce += 2;
    baseDmg *= 1.22;
    baseRecoil *= 1.35;
  }
  if (isTri) {
    baseDmg *= 0.85;
  }
  if (isOvercharged) {
    baseDmg *= 1.65;
    baseKb *= 1.4;
    basePierce += 3;
  }

  player.fireCooldown = Math.max(0.055, baseInterval / rateMul);
  player.muzzleTimer = 0.045;
  player.recoilKick = (form === 'uzi' ? 0.25 : form === 'rifle' ? 0.72 : 0.58) / braceMul;
  player.tverkme = Math.min(100, player.tverkme + (form === 'uzi' ? 2.5 : 5.5));

  const fwdX = Math.sin(player.yaw);
  const fwdZ = Math.cos(player.yaw);

  // Physical Shooting Recoil: firing forward slows advance; firing backward boosts retreat!
  player.applyWeaponRecoil(fwdX, fwdZ, baseRecoil);

  // Subtle directional camera recoil opposite to fire direction (stronger for rifle & braced shots)
  const camImp = (form === 'rifle' ? 2.3 : form === 'pistol' ? 1.05 : 0.55) * (isBracedFull ? 1.35 : 1.0) * (isHeavyMod ? 1.25 : 1.0);
  addCameraKick(-fwdX, -fwdZ, camImp, isBracedFull && form === 'rifle' ? 0.65 : 0.18);

  const muzzle = player.getMuzzleWorld();
  const ej = player.getEjectWorld();
  fx.spawnShell(ej.x, ej.y, ej.z, ej.ejectX, ej.ejectZ, isBracedFull ? 1.55 : 1.0);
  fx.triggerFlash(
    muzzle.x,
    muzzle.y,
    muzzle.z,
    isOvercharged ? 0xff9e3d : form === 'uzi' ? 0x9ee2ff : 0xffd97d,
    isOvercharged ? 7.2 : form === 'rifle' ? 6.0 : 4.2,
    0.05
  );

  const speed = baseSpeed * (1 + player.metaVelocityRank * 0.10 + (braceMul - 1) * 0.25);
  const kb = baseKb * braceMul * (isBracedFull ? 1.18 : 1.0); // Extra punch when braced!
  const pierce = Math.round(basePierce * braceMul) + player.getRank('pierce');
  const bounces = form === 'uzi' ? 2 : 1;

  const col = isOvercharged ? 0xff9e3d : isBracedFull ? 0xfff4c2 : form === 'uzi' ? 0x9ee2ff : form === 'rifle' ? 0xfff0b8 : 0xffd97d;
  const sw = (isOvercharged ? 1.55 : isHeavyMod || form === 'rifle' ? 1.35 : form === 'uzi' ? 0.92 : 1.1) * (0.85 + braceMul * 0.22);
  const sl = (isOvercharged ? 1.85 : isHeavyMod || form === 'rifle' ? 1.65 : form === 'uzi' ? 0.9 : 1.15) * (0.9 + braceMul * 0.15);

  if (isTri) {
    const offsets = [-0.14, 0, 0.14];
    for (const off of offsets) {
      const a = player.yaw + off + (Math.random() - 0.5) * baseSpread;
      ballistics.spawnBullet({
        isHeavy: isHeavyMod || form === 'rifle' || isBracedFull,
        isOvercharged,
        isBraced: isBracedFull,
        x: muzzle.x,
        z: muzzle.z,
        dirX: Math.sin(a),
        dirZ: Math.cos(a),
        speed,
        damage: baseDmg * (0.9 + braceMul * 0.15),
        knockback: kb * 0.85,
        pierceLeft: pierce,
        bouncesLeft: bounces,
        color: col,
        scaleW: sw,
        scaleL: sl
      });
    }
  } else {
    const a = player.yaw + (Math.random() - 0.5) * baseSpread;
    ballistics.spawnBullet({
      isHeavy: isHeavyMod || form === 'rifle' || isBracedFull,
      isOvercharged,
      isBraced: isBracedFull,
      x: muzzle.x,
      z: muzzle.z,
      dirX: Math.sin(a),
      dirZ: Math.cos(a),
      speed,
      damage: baseDmg * (0.9 + braceMul * 0.15),
      knockback: kb,
      pierceLeft: pierce,
      bouncesLeft: bounces,
      color: col,
      scaleW: sw,
      scaleL: sl
    });
  }
}

/**
 * BANGA [RMB]: Hydraulic Shock Crater scaling with accumulated TVERKMĖ + crowd pressure!
 * Lifts ~50 enemies into the air, smashes benches, topples lamps, rolls fuel cisterns & stamps cracked-stone crater!
 */
function triggerHydraulicCraterBlast(): void {
  if (player.blastCooldown > 0) return;
  player.blastCooldown = player.blastMaxCooldown;
  player.recoilKick = 1.15;

  const nearbyDensity = enemies.countNearbyLiving(player.x, player.z, 7.5);
  const densityBonus = Math.min(0.45, nearbyDensity * 0.015);
  const powerMul = 1.0 + (player.tverkme / 100) * 0.65 + densityBonus;
  player.tverkme = 0;

  const fwdX = Math.sin(player.yaw);
  const fwdZ = Math.cos(player.yaw);
  const bx = player.x + fwdX * 2.4;
  const bz = player.z + fwdZ * 2.4;

  // Stamp permanent cracked-stone crater decal onto the cobblestones!
  world.stampCrater(bx, bz, 2.8 * powerMul, 0x1b1c20, 0x34322e);
  // Smash benches into splinters & topple lamps into electric hazards!
  world.damagePropsInArea(bx, bz, 6.2 * powerMul, fwdX, fwdZ, handlePropBroken);
  // Shove Fuel Cisterns rolling straight into the densest horde!
  world.pushFuelInCone(player.x, player.z, fwdX, fwdZ, 9.5 * powerMul, 0.45, 16.5 * powerMul);

  fx.spawnShockRing(bx, bz, 6.2 * powerMul, 0xffe28a, 0.3);
  fx.spawnChips(bx, 0.8, bz, fwdX, fwdZ, 22, 0xd8cfc2, 10.5, 1.25);
  fx.triggerFlash(bx, 1.2, bz, 0xffe28a, 8.5, 0.09);

  addCameraKick(-fwdX, -fwdZ, 8.5 * powerMul, 3.2 * powerMul);
  const hits = enemies.applyKineticBlast(player, fx, enemyCbs, powerMul);
  if (hits >= 12) hitstopTimer = Math.max(hitstopTimer, 0.038);
}

// ============================================================================
// HORDE & CLIMAX ARENA LOCK DIRECTOR
// ============================================================================
const enemyCbs: EnemyCallbacks = {
  onPlayerDamaged: (dmg, dirX, dirZ) => {
    if (state !== 'PLAYING' || player.slideIframe > 0) return;
    player.hp = Math.max(0, player.hp - dmg);
    dmgFlash = Math.min(0.9, dmgFlash + 0.55);
    fx.spawnChips(player.x, 1.0, player.z, -dirX, -dirZ, 6, 0xb8242a, 5.2, 0.9);
    addCameraKick(dirX, dirZ, 4.2, 1.4);
    if (player.hp <= 0) finishRun(false);
  },
  onEnemyKilled: (enemy) => {
    kills++;
    const dataAmt = enemy.kind === 'boss' ? 160 : enemy.kind === 'ram' ? 6 : enemy.kind === 'shield' ? 3 : 1;
    dataEarnedRun += dataAmt;
    if (enemy.kind === 'swarm') {
      swarmKillCount++;
      if (swarmKillCount % 4 === 0) {
        spawnXp(enemy.x, enemy.z, 22);
      }
    } else {
      const xpAmt = enemy.kind === 'boss' ? 180 : enemy.kind === 'ram' ? 38 : 20;
      spawnXp(enemy.x, enemy.z, xpAmt);
    }
    if (enemy.kind === 'boss') {
      world.clearTemporaryWalls();
      world.unlockArena();
      finishRun(true);
    }
  },
  onBossBanner: (text) => showBanner(text, 2.8),
  onHeavyImpact: (strength, dirX, dirZ, hitstopSec) => {
    addCameraKick(dirX, dirZ, strength * 7.5, strength * 2.6);
    if (hitstopSec > 0) hitstopTimer = Math.max(hitstopTimer, hitstopSec);
  }
};

function startNewRun(): void {
  worldSeed = ((worldSeed * 1664525 + 1013904223) >>> 0) || 1337;
  world.reset(worldSeed, 0, meta.extraFuelMod);
  fx.clear();
  ballistics.clear();
  enemies.clear();
  clearXp();
  player.reset(meta);
  world.update(0, 0, 0);

  runTime = 0;
  kills = 0;
  swarmKillCount = 0;
  dataEarnedRun = 0;
  level = 1;
  xp = 0;
  xpNext = 75;
  weaponEvolved = meta.selectedWeapon !== 'pistol';
  climaxBossSpawned = false;
  workshopsUsed = 0;
  swarmTimer = 0.3;
  phalanxTimer = 48.0;
  ramTimer = 140.0;
  surpriseTimer = 64.0;
  surpriseCount = 0;
  hitstopTimer = 0;
  dmgFlash = 0;
  camFocusX = 0;
  camFocusZ = 0;
  camKickX = 0;
  camKickZ = 0;
  camKickVx = 0;
  camKickVz = 0;
  camDropY = 0;
  camDropVy = 0;

  modalOverlay.style.display = 'none';
  state = 'PLAYING';
}

function finishRun(victory: boolean): void {
  state = victory ? 'VICTORY' : 'DEAD';
  leftMouseDown = false;
  keys.clear();

  meta.runsPlayed++;
  if (victory) meta.victories++;
  meta.dataPoints += dataEarnedRun;
  if (runTime > meta.bestTime) meta.bestTime = runTime;
  saveMetaSave(meta);

  renderMetaMenu(
    victory ? 'PERGALĖ · +1' : 'KRITAI',
    `${formatMMSS(runTime)} · ☠ ${kills} · +${dataEarnedRun} D · DUOMENYS: ${meta.dataPoints} · PERGALĖS: ${meta.victories}`,
    victory
  );
}

function findNearestPoi(maxDist: number): WorldPoi | null {
  const list = world.getActivePois();
  let best: WorldPoi | null = null;
  let bestD = maxDist * maxDist;
  for (const p of list) {
    if (p.kind === 'terminal') continue;
    const dSq = (p.x - player.x) ** 2 + (p.z - player.z) ** 2;
    if (dSq < bestD) {
      bestD = dSq;
      best = p;
    }
  }
  return best;
}

function triggerBossClimax(bx: number, bz: number, diff: number): void {
  if (climaxBossSpawned) return;
  climaxBossSpawned = true;
  world.lockArena(player.x, player.z, 26);
  enemies.spawn('boss', bx, bz, diff);
  showBanner('ARCHITEKTAS · ARENA UŽDARYTA', 3.4);
}

function stepHordeDirector(dt: number): void {
  const diff = 1 + runTime / 340;

  if (runTime >= BOSS_CLIMAX_SECONDS && !climaxBossSpawned) {
    const ang = player.yaw;
    triggerBossClimax(player.x + Math.sin(ang) * 18, player.z + Math.cos(ang) * 18, diff);
  }

  if (!climaxBossSpawned) {
    surpriseTimer -= dt;
    if (surpriseTimer <= 0) {
      surpriseTimer = Math.max(52, 74 - runTime / 45);
      const kindIdx = surpriseCount++ % 3;
      if (kindIdx === 0) {
        const count = Math.min(420, 260 + Math.floor(runTime * 0.35));
        enemies.spawnAvalanche(player.x, player.z, Math.random() * Math.PI * 2, count, diff, world);
        showBanner(`LAVINA · +${count}`, 2.6);
      } else if (kindIdx === 1) {
        const ringCount = Math.min(28, 14 + Math.floor(runTime / 75));
        enemies.spawnShieldRing(player.x, player.z, ringCount, 22, diff, world);
        showBanner('SKYDŲ APSUPTIS', 2.6);
      } else {
        const ramCount = Math.min(8, 3 + Math.floor(runTime / 120));
        const baseA = Math.random() * Math.PI * 2;
        for (let r = 0; r < ramCount; r++) {
          const a = baseA + (r - (ramCount - 1) * 0.5) * 0.22;
          const rx = player.x + Math.sin(a) * 27;
          const rz = player.z + Math.cos(a) * 27;
          if (!world.isPointBlocked(rx, rz, 0.9)) enemies.spawn('ram', rx, rz, diff);
        }
        enemies.spawnAvalanche(player.x, player.z, baseA, 140, diff, world);
        showBanner('TARANŲ ŠTURMAS', 2.6);
      }
    }
  }

  const living = enemies.getLivingCount();
  const tMin = runTime / 60;
  const targetMax = climaxBossSpawned ? 180 : Math.min(1850, Math.round(90 + runTime * 2.2 + tMin * tMin * 14));

  swarmTimer -= dt;
  if (swarmTimer <= 0 && living < targetMax) {
    const batch = climaxBossSpawned ? 14 : runTime < 45 ? 24 : runTime < 150 ? 48 : runTime < 300 ? 78 : 110;
    const baseAng = Math.random() * Math.PI * 2;
    const dist = climaxBossSpawned ? 21 : 28 + Math.random() * 6;
    const cx = (climaxBossSpawned ? world.arenaCenterX : player.x) + Math.sin(baseAng) * dist;
    const cz = (climaxBossSpawned ? world.arenaCenterZ : player.z) + Math.cos(baseAng) * dist;

    for (let k = 0; k < batch; k++) {
      const sx = cx + (Math.random() - 0.5) * 14;
      const sz = cz + (Math.random() - 0.5) * 14;
      if (world.isPointBlocked(sx, sz, 0.45)) continue;
      enemies.spawn('swarm', sx, sz, diff);
    }
    swarmTimer = climaxBossSpawned ? 2.6 : Math.max(0.55, 1.8 - runTime / 420);
  }

  if (!climaxBossSpawned) {
    phalanxTimer -= dt;
    if (phalanxTimer <= 0 && living < targetMax + 40) {
      const phCount = runTime < 180 ? 5 : runTime < 360 ? 8 : 10;
      const ang = Math.random() * Math.PI * 2;
      const dist = 29;
      enemies.spawnShieldPhalanx(
        player.x + Math.sin(ang) * dist,
        player.z + Math.cos(ang) * dist,
        player.x,
        player.z,
        phCount,
        diff,
        world
      );
      phalanxTimer = Math.max(6.0, 12.0 - runTime / 90);
    }

    ramTimer -= dt;
    if (ramTimer <= 0 && living < targetMax + 20) {
      const ang = Math.random() * Math.PI * 2;
      const rx = player.x + Math.sin(ang) * 29;
      const rz = player.z + Math.cos(ang) * 29;
      if (!world.isPointBlocked(rx, rz, 0.9)) enemies.spawn('ram', rx, rz, diff);
      ramTimer = Math.max(8.0, 15.0 - runTime / 75);
    }
  }
}

function updateXp(dt: number): void {
  let c = 0;
  const magR = 9.5 + player.metaMagnetRank * 2.5;
  const magRSq = magR * magR;

  for (let i = 0; i < xpShards.length; i++) {
    const s = xpShards[i];
    if (!s.active) continue;
    s.phase += dt * 4.2;
    const dx = player.x - s.x;
    const dz = player.z - s.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < magRSq) s.magnet = true;
    if (s.magnet) {
      const d = Math.sqrt(dSq) || 0.001;
      s.x += (dx / d) * 20.0 * dt;
      s.z += (dz / d) * 20.0 * dt;
      if (dSq < 0.9 * 0.9) {
        s.active = false;
        xp += s.xp;
        if (xp >= xpNext) {
          xp -= xpNext;
          level++;
          xpNext = Math.round(75 + (level - 1) * 72 + (level - 1) * (level - 1) * 14);
          if (level === 3 && !weaponEvolved) openWeaponEvolutionModal();
          else openLevelUpModal();
        }
        continue;
      }
    } else {
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      s.vx *= Math.max(0, 1 - dt * 6);
      s.vz *= Math.max(0, 1 - dt * 6);
    }
    xpPos.set(s.x, 0.24 + Math.sin(s.phase) * 0.06, s.z);
    xpEuler.set(0.3, s.phase, 0.2);
    xpQuat.setFromEuler(xpEuler);
    xpMat.compose(xpPos, xpQuat, xpScale);
    xpMesh.setMatrixAt(c, xpMat);
    c++;
  }
  xpMesh.count = c;
  if (c > 0 || prevXpCount > 0) xpMesh.instanceMatrix.needsUpdate = true;
  prevXpCount = c;
}

// ============================================================================
// INPUT
// ============================================================================
const keys = new Set<string>();
let mouseX = window.innerWidth * 0.56;
let mouseY = window.innerHeight * 0.44;
let leftMouseDown = false;
const raycaster = new THREE.Raycaster();
const aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.1);
const ndcVec = new THREE.Vector2();
const aimHit = new THREE.Vector3();
const aimWorld = { x: 0, z: 6 };

function updateAimWorld(): void {
  ndcVec.set((mouseX / window.innerWidth) * 2 - 1, -(mouseY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndcVec, camera);
  if (raycaster.ray.intersectPlane(aimPlane, aimHit)) {
    aimWorld.x = aimHit.x;
    aimWorld.z = aimHit.z;
  }
}

window.addEventListener('pointermove', (e) => {
  mouseX = e.clientX;
  mouseY = e.clientY;
});
window.addEventListener('pointerdown', (e) => {
  if (state !== 'PLAYING') return;
  if (e.button === 0) leftMouseDown = true;
  else if (e.button === 2) triggerHydraulicCraterBlast();
});
window.addEventListener('pointerup', (e) => {
  if (e.button === 0) leftMouseDown = false;
});
window.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  const code = e.code;

  if (code === 'KeyJ' && !e.repeat && (state === 'PLAYING' || state === 'PAUSED')) {
    e.preventDefault();
    togglePause();
    return;
  }

  if (state === 'MODAL') {
    if (code === 'Digit1' && !e.repeat && modalKeyHandlers[0]) modalKeyHandlers[0]();
    else if (code === 'Digit2' && !e.repeat && modalKeyHandlers[1]) modalKeyHandlers[1]();
    else if (code === 'Digit3' && !e.repeat && modalKeyHandlers[2]) modalKeyHandlers[2]();
    return;
  }
  if (state !== 'PLAYING') return;

  if (code === 'Space') {
    e.preventDefault();
    const mv = getMoveInput();
    player.triggerSlide(mv.moveX, mv.moveZ, fx);
    return;
  }
  if (code === 'KeyT' && !e.repeat) {
    player.autoFire = !player.autoFire;
    return;
  }
  if (code === 'KeyE' && !e.repeat) {
    const poi = findNearestPoi(3.6);
    if (poi) {
      if (poi.kind === 'workshop') openWorkshopModal(poi);
      else if (poi.kind === 'boss_beacon') {
        world.markPoiUsed(poi);
        triggerBossClimax(poi.x + 3.5, poi.z - 3.5, 1 + runTime / 280);
      }
    }
    return;
  }
  keys.add(code);
});

window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => {
  keys.clear();
  leftMouseDown = false;
});
window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camera.updateProjectionMatrix();
});

function getMoveInput(): { moveX: number; moveZ: number } {
  let up = 0;
  let right = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) up += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) up -= 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) right -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) right += 1;
  const len = Math.hypot(CAM_OFF_X, CAM_OFF_Z);
  const bx = CAM_OFF_X / len;
  const bz = CAM_OFF_Z / len;
  return { moveX: right * bz - up * bx, moveZ: -right * bx - up * bz };
}

// ============================================================================
// HUD UPDATE
// ============================================================================
const projVec = new THREE.Vector3();
function formatMMSS(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function updateHud(): void {
  const activeRun = state === 'PLAYING' || state === 'PAUSED' || state === 'MODAL';
  if (activeRun) {
    topHudEl.style.display = 'block';
    const rem = Math.max(0, BOSS_CLIMAX_SECONDS - runTime);
    const status = climaxBossSpawned ? 'BOSAS · NUGALK' : formatMMSS(rem);
    topHudEl.textContent = `${status}  ·  ☠ ${kills}  ·  ⚔ ${enemies.getLivingCount()}`;
  } else {
    topHudEl.style.display = 'none';
  }

  hpUi.val.textContent = `${Math.ceil(player.hp)}/${player.maxHp}`;
  hpUi.fill.style.width = `${Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100)).toFixed(1)}%`;

  if (player.overchargeTimer > 0) {
    braceUi.val.textContent = 'PERKRAUTA!';
    braceUi.fill.style.width = `${Math.min(100, (player.overchargeTimer / 2.4) * 100).toFixed(1)}%`;
    braceUi.fill.style.background = '#ff9e3d';
  } else {
    braceUi.val.textContent = `${player.braceMultiplier.toFixed(1)}X`;
    braceUi.fill.style.width = `${Math.min(100, player.brace).toFixed(1)}%`;
    braceUi.fill.style.background = player.brace >= 80 ? '#ffe28a' : '#8ac6e8';
  }

  const blastReady = player.blastCooldown <= 0;
  blastUi.val.textContent = blastReady ? `${Math.round(player.tverkme)}%` : `${player.blastCooldown.toFixed(1)}s`;
  blastUi.fill.style.width = blastReady
    ? `${Math.max(15, player.tverkme).toFixed(1)}%`
    : `${Math.max(0, (1 - player.blastCooldown / player.blastMaxCooldown) * 100).toFixed(1)}%`;
  blastUi.fill.style.background = blastReady && player.tverkme >= 70 ? '#ff9e3d' : '#e6c882';

  wepNameEl.textContent =
    player.weaponForm === 'pistol' ? 'PISTOLETAS' : player.weaponForm === 'uzi' ? 'UZI' : 'RIFLE';
  autoBadgeEl.textContent = player.autoFire ? 'AUTO [T]' : '[J] PAUZĖ';

  lvlEl.textContent = `LVL ${level}`;
  xpFill.style.width = `${Math.min(100, (xp / Math.max(1, xpNext)) * 100).toFixed(1)}%`;

  const boss = enemies.getActiveBoss();
  if (boss && state === 'PLAYING') {
    bossBarWrap.style.display = 'block';
    bossBarLabel.textContent = boss.bossPhase >= 2 ? 'ARCHITEKTAS · 2 FAZĖ' : 'ARCHITEKTAS';
    bossBarFill.style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100).toFixed(1)}%`;
  } else {
    bossBarWrap.style.display = 'none';
  }

  reticleEl.style.display = state === 'PLAYING' ? 'block' : 'none';
  if (state === 'PLAYING') {
    reticleEl.style.left = `${mouseX}px`;
    reticleEl.style.top = `${mouseY}px`;
    reticleEl.style.borderColor =
      player.overchargeTimer > 0 ? '#ff9e3d' : player.brace >= 80 ? '#ffe28a' : 'rgba(242,230,200,0.88)';
  }

  const nearPoi = state === 'PLAYING' ? findNearestPoi(3.6) : null;
  if (nearPoi) {
    projVec.set(nearPoi.x, 3.1, nearPoi.z).project(camera);
    const sx = (projVec.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-projVec.y * 0.5 + 0.5) * window.innerHeight;
    poiPromptEl.textContent = nearPoi.kind === 'workshop' ? '[E] DIRBTUVĖ' : '[E] BOSAS';
    poiPromptEl.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy - 10)}px, 0) translate(-50%,-100%)`;
    poiPromptEl.style.display = 'block';
  } else {
    poiPromptEl.style.display = 'none';
  }

  const pois = state === 'PLAYING' ? world.getActivePois() : [];
  let pipIdx = 0;
  const pad = 48;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  for (let i = 0; i < pois.length && pipIdx < compassPips.length; i++) {
    const p = pois[i];
    if (p.kind === 'terminal') continue;
    const dist = Math.hypot(p.x - player.x, p.z - player.z);
    if (dist > 75 || dist < 6) continue;
    projVec.set(p.x, 2.0, p.z).project(camera);
    const onScreen =
      projVec.z >= -1 && projVec.z <= 1 && Math.abs(projVec.x) <= 0.92 && Math.abs(projVec.y) <= 0.92;
    if (onScreen) continue;

    let sx = (projVec.x * 0.5 + 0.5) * vw;
    let sy = (-projVec.y * 0.5 + 0.5) * vh;
    if (projVec.z > 1) {
      sx = vw - sx;
      sy = vh - sy;
    }
    const cx = vw * 0.5;
    const cy = vh * 0.5;
    const dx = sx - cx;
    const dy = sy - cy;
    const maxScale = Math.max(Math.abs(dx) / (cx - pad), Math.abs(dy) / (cy - pad), 1);
    const ex = cx + dx / maxScale;
    const ey = cy + dy / maxScale;

    const el = compassPips[pipIdx++];
    const col = p.kind === 'workshop' ? '#f2b84b' : '#e8564a';
    const tag = p.kind === 'workshop' ? '⚒ DIRBTUVĖ' : '☠ BOSAS';
    el.textContent = `${tag} · ${Math.round(dist)}m`;
    el.style.borderColor = col;
    el.style.color = col;
    el.style.left = `${Math.round(ex)}px`;
    el.style.top = `${Math.round(ey)}px`;
    el.style.display = 'block';
  }
  for (let i = pipIdx; i < compassPips.length; i++) {
    compassPips[i].style.display = 'none';
  }
}

// ============================================================================
// MAIN LOOP (120 FPS LOCKED, DIRECTIONAL SPRING CAMERA + 0.14X HITSTOP)
// ============================================================================
let lastTime = performance.now();
renderMetaMenu('ROTUŠĖS AIKŠTĖ // KINETINĖ SPŪSTIS', `DUOMENYS: ${meta.dataPoints} · PERGALĖS: ${meta.victories}`);
world.update(0, 0, 0);

function tick(now: number): void {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
  lastTime = now;

  if (bannerTimer > 0) {
    bannerTimer -= dt;
    if (bannerTimer <= 0) bannerEl.style.opacity = '0';
  }
  if (dmgFlash > 0) {
    dmgFlash = Math.max(0, dmgFlash - dt * 2.4);
    dmgVignetteEl.style.opacity = dmgFlash.toFixed(3);
  }

  const onMortarLand = (mx: number, mz: number, rad: number, dmg: number) => {
    world.stampCrater(mx, mz, rad * 0.45, 0x17181c, 0x383430);
    world.damagePropsInArea(mx, mz, rad * 0.7, 0, 1, handlePropBroken);
    fx.spawnShockRing(mx, mz, rad, 0xe87d4a, 0.34);
    fx.spawnChips(mx, 1.0, mz, 0, 1, 24, 0xffaa5c, 10.5, 1.35);
    fx.triggerFlash(mx, 1.5, mz, 0xff9842, 9.5, 0.1);
    enemies.applyExplosion(mx, mz, rad, 24, dmg, fx, enemyCbs, player, 6.8);
    addCameraKick(mx - player.x, mz - player.z, 8.2, 3.0);
    const chained = world.damageFuelInRadius(mx, mz, rad);
    for (const nb of chained) handleFuelDetonation(nb);
  };

  if (state === 'PLAYING') {
    let simDt = dt;
    if (hitstopTimer > 0) {
      hitstopTimer = Math.max(0, hitstopTimer - dt);
      simDt = dt * 0.14;
    }

    runTime += simDt;
    updateAimWorld();
    const mv = getMoveInput();

    player.update(simDt, mv.moveX, mv.moveZ, aimWorld.x, aimWorld.z, world);
    if ((leftMouseDown || player.autoFire) && player.fireCooldown <= 0) {
      fireWeapon();
    }

    // Passive Tverkmė buildup when surrounded closely by horde pressure!
    const closePressure = enemies.countNearbyLiving(player.x, player.z, 6.5);
    if (closePressure > 0) {
      player.tverkme = Math.min(100, player.tverkme + Math.min(28, closePressure * 1.4) * simDt);
    }

    world.update(simDt, player.x, player.z, {
      onFuelDetonate: (box) => handleFuelDetonation(box),
      onLampZap: (lx, lz, rad) => {
        fx.spawnChips(lx, 0.4, lz, 0, 1, 5, 0x8ae2ff, 6.0, 0.8);
        fx.spawnShockRing(lx, lz, rad, 0x8ae2ff, 0.18);
        enemies.applyExplosion(lx, lz, rad, 5, 22, fx, enemyCbs, player, 0);
      },
      onPropHit: handlePropBroken
    });

    stepHordeDirector(simDt);
    stepAutoSkills(simDt);

    ballistics.update(simDt, player, world, fx, {
      queryEnemyCandidates: (minX, maxX, minZ, maxZ, out) =>
        enemies.queryCandidates(minX, maxX, minZ, maxZ, out),
      onBulletHitEnemy: (enemyId, bullet, hx, hz, dx, dz) =>
        enemies.handleBulletHit(enemyId, bullet, hx, hz, dx, dz, player, fx, enemyCbs),
      onBoxShattered: (box, _dx, _dz) => {
        world.stampDecal(box.x, box.z, 1.4, 1.4, Math.random() * 3.14, 0x5c5852, 0.02);
      },
      onFuelDetonated: (box) => handleFuelDetonation(box)
    });

    enemies.update(simDt, player, world, fx, enemyCbs);
    updateXp(simDt);
    fx.update(simDt, world, onMortarLand);
  } else if (state !== 'PAUSED') {
    fx.update(dt, world);
  }

  // Smooth Follow + Directional Harmonic Spring Kick Camera (stiffness=150, damping=18)
  const stiffness = 150;
  const damping = 18;
  camKickVx += (-stiffness * camKickX - damping * camKickVx) * dt;
  camKickVz += (-stiffness * camKickZ - damping * camKickVz) * dt;
  camDropVy += (-stiffness * camDropY - damping * camDropVy) * dt;
  camKickX += camKickVx * dt;
  camKickZ += camKickVz * dt;
  camDropY += camDropVy * dt;

  const aimDx = aimWorld.x - player.x;
  const aimDz = aimWorld.z - player.z;
  const aimDist = Math.hypot(aimDx, aimDz);
  const lead = state === 'PLAYING' && aimDist > 0.3 ? Math.min(2.6, aimDist * 0.13) : 0;
  const desiredX = player.x + (aimDist > 0.3 ? (aimDx / aimDist) * lead : 0);
  const desiredZ = player.z + (aimDist > 0.3 ? (aimDz / aimDist) * lead : 0);

  const alpha = 1 - Math.exp(-dt * 8.0);
  camFocusX += (desiredX - camFocusX) * alpha;
  camFocusZ += (desiredZ - camFocusZ) * alpha;

  camera.position.set(
    camFocusX + CAM_OFF_X + camKickX,
    CAM_OFF_Y + camDropY,
    camFocusZ + CAM_OFF_Z + camKickZ
  );
  camera.lookAt(camFocusX + camKickX * 0.55, 0.85 + camDropY * 0.25, camFocusZ + camKickZ * 0.55);

  const texel = 76 / 1024;
  const sx = Math.round(camFocusX / texel) * texel;
  const sz = Math.round(camFocusZ / texel) * texel;
  dirLight.position.set(sx + 18, 52, sz + 16);
  dirLight.target.position.set(sx, 0, sz);
  dirLight.target.updateMatrixWorld();

  playerLight.position.set(player.x, 3.0, player.z);

  updateHud();
  renderer.render(scene, camera);
}

requestAnimationFrame(tick);
