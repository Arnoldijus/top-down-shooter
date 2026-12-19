import * as THREE from 'three';
import {
  BallisticSystem,
  DOCTRINE_META,
  DOCTRINE_MODULES,
  DoctrineModuleDef,
  DUO_SYNERGIES,
  DuoSynergyDef,
  loadMetaSave,
  MetaSaveData,
  PhysicsFx,
  PhysicsPlayer,
  saveMetaSave,
  WeaponForm,
  WORKSHOP_MODS,
  WorkshopModDef
} from './physicsCombat';
import { EnemyCallbacks, PhysicsEnemy, PhysicsEnemyKind, PhysicsEnemyManager } from './physicsEnemies';
import { PhysicsWorld, WorldPoi } from './physicsWorld';

type RunState = 'MENU' | 'PLAYING' | 'MODAL' | 'DEAD' | 'VICTORY';

const BOSS_CLIMAX_SECONDS = 600; // 10:00 clear run culmination

const mount = document.getElementById('canvas-mount') || document.body;
const legacyRoot = document.getElementById('game-root');
if (legacyRoot) {
  for (const child of Array.from(legacyRoot.children)) {
    if (child.id !== 'canvas-mount') (child as HTMLElement).style.display = 'none';
  }
}
document.body.style.margin = '0';
document.body.style.overflow = 'hidden';
document.body.style.background = '#181e27';
document.body.style.userSelect = 'none';

// ============================================================================
// 120 FPS CHROMEBOOK-SAFE RENDERER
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
const BG_HEX = 0x1a2029;
scene.background = new THREE.Color(BG_HEX);
scene.fog = new THREE.Fog(BG_HEX, 58, 125);

const camera = new THREE.PerspectiveCamera(
  38,
  window.innerWidth / Math.max(1, window.innerHeight),
  0.5,
  155
);
const CAM_OFF_X = -11.4;
const CAM_OFF_Y = 20.0;
const CAM_OFF_Z = 13.6;

const hemiLight = new THREE.HemisphereLight(0xa4b8ce, 0x2c323b, 1.12);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xf4efe4, 1.68);
dirLight.position.set(16, 44, 14);
dirLight.castShadow = true;
dirLight.shadow.mapSize.set(1024, 1024);
dirLight.shadow.camera.near = 8;
dirLight.shadow.camera.far = 110;
dirLight.shadow.camera.left = -28;
dirLight.shadow.camera.right = 28;
dirLight.shadow.camera.top = 28;
dirLight.shadow.camera.bottom = -28;
dirLight.shadow.bias = -0.0007;
scene.add(dirLight);
scene.add(dirLight.target);

const playerLight = new THREE.PointLight(0xffd29a, 1.25, 18, 1.6);
scene.add(playerLight);

// ============================================================================
// CORE SYSTEMS
// ============================================================================
let meta: MetaSaveData = loadMetaSave();
let worldSeed = Math.floor(Math.random() * 900000) + 10000;

const world = new PhysicsWorld(worldSeed, meta.unlocks.worldRichness);
scene.add(world.group);

const fx = new PhysicsFx();
scene.add(fx.group);

const ballistics = new BallisticSystem();
scene.add(ballistics.group);

const player = new PhysicsPlayer();
scene.add(player.root);

const enemies = new PhysicsEnemyManager();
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
const MAX_XP = 110;
const xpMesh = new THREE.InstancedMesh(
  new THREE.OctahedronGeometry(0.15, 0),
  new THREE.MeshBasicMaterial({ color: 0xe6c882 }),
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
// COMPACT HUD + EDGE COMPASS SIGNALS (NEVER BLOCKS THE PLAYFIELD)
// ============================================================================
const uiRoot = document.createElement('div');
uiRoot.style.cssText =
  'position:fixed;inset:0;pointer-events:none;z-index:30;font-family:monospace;color:#dce4ec;';
document.body.appendChild(uiRoot);

// Top-center Run Phase & Boss Climax Countdown
const topClockEl = document.createElement('div');
topClockEl.style.cssText =
  'position:fixed;top:12px;left:50%;transform:translateX(-50%);padding:4px 12px;' +
  'background:rgba(12,16,22,0.72);border:1px solid rgba(180,196,215,0.22);border-radius:4px;' +
  'font-size:11px;letter-spacing:0.12em;color:#cfd9e4;display:none;';
uiRoot.appendChild(topClockEl);

const bannerEl = document.createElement('div');
bannerEl.style.cssText =
  'position:fixed;top:44px;left:50%;transform:translateX(-50%);padding:6px 14px;' +
  'background:rgba(12,16,22,0.85);border:1px solid rgba(230,200,130,0.45);border-radius:4px;' +
  'font-size:12px;letter-spacing:0.14em;color:#f0dcb4;opacity:0;transition:opacity 0.25s;';
uiRoot.appendChild(bannerEl);

const bossBarWrap = document.createElement('div');
bossBarWrap.style.cssText =
  'position:fixed;top:44px;left:50%;transform:translateX(-50%);width:min(420px,70vw);display:none;';
const bossBarTitle = document.createElement('div');
bossBarTitle.style.cssText = 'font-size:11px;letter-spacing:0.14em;color:#e89b4a;margin-bottom:4px;text-align:center;';
bossBarTitle.textContent = 'KULMINACIJA · ARCHITEKTAS';
const bossBarTrack = document.createElement('div');
bossBarTrack.style.cssText = 'height:8px;background:rgba(10,13,18,0.88);border:1px solid rgba(232,155,74,0.45);border-radius:2px;overflow:hidden;';
const bossBarFill = document.createElement('div');
bossBarFill.style.cssText = 'height:100%;width:100%;background:#d86b3a;';
bossBarTrack.appendChild(bossBarFill);
bossBarWrap.append(bossBarTitle, bossBarTrack);
uiRoot.appendChild(bossBarWrap);

const contractEl = document.createElement('div');
contractEl.style.cssText =
  'position:fixed;top:14px;left:18px;display:none;padding:6px 10px;border-radius:4px;' +
  'background:rgba(12,18,26,0.88);border:1px solid #62d6e8;font-size:11px;color:#b8eef7;letter-spacing:0.06em;';
uiRoot.appendChild(contractEl);

// Bottom-left vitals
const bottomLeft = document.createElement('div');
bottomLeft.style.cssText =
  'position:fixed;bottom:16px;left:20px;width:230px;display:flex;flex-direction:column;gap:5px;';

function makeBarRow(label: string, fillCol: string): { row: HTMLDivElement; labelEl: HTMLSpanElement; fillEl: HTMLDivElement } {
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;flex-direction:column;gap:2px;';
  const top = document.createElement('div');
  top.style.cssText = 'display:flex;justify-content:space-between;font-size:10px;letter-spacing:0.08em;color:#b8c6d4;';
  const l = document.createElement('span');
  l.textContent = label;
  const v = document.createElement('span');
  top.append(l, v);
  const track = document.createElement('div');
  track.style.cssText = 'height:6px;background:rgba(10,13,18,0.85);border:1px solid rgba(255,255,255,0.14);border-radius:2px;overflow:hidden;';
  const fill = document.createElement('div');
  fill.style.cssText = `height:100%;width:100%;background:${fillCol};transition:width 0.08s;`;
  track.appendChild(fill);
  row.append(top, track);
  return { row, labelEl: v, fillEl: fill };
}

const hpUi = makeBarRow('GYVYBĖS', '#c23a3a');
const heatUi = makeBarRow('KARŠTIS [R AUŠINTI]', '#e87d4a');
const omegaUi = makeBarRow('OMEGA [RMB LAIKYTI]', '#e6c882');
const abilityRow = document.createElement('div');
abilityRow.style.cssText = 'display:flex;justify-content:space-between;font-size:10px;letter-spacing:0.07em;color:#9eb2c4;margin-top:2px;';
const wepFormEl = document.createElement('span');
wepFormEl.style.color = '#f0dcb4';
const castStatusEl = document.createElement('span');
const autoStatusEl = document.createElement('span');
abilityRow.append(wepFormEl, castStatusEl, autoStatusEl);

bottomLeft.append(hpUi.row, heatUi.row, omegaUi.row, abilityRow);
uiRoot.appendChild(bottomLeft);

// Bottom-center XP bar + Single-Line Compact Build Strip (never covers screen!)
const bottomCenter = document.createElement('div');
bottomCenter.style.cssText =
  'position:fixed;bottom:16px;left:50%;transform:translateX(-50%);width:min(480px,60vw);text-align:center;';
const buildChipsEl = document.createElement('div');
buildChipsEl.style.cssText =
  'display:flex;flex-wrap:nowrap;justify-content:center;gap:4px;margin-bottom:4px;overflow:hidden;';
const xpInfoEl = document.createElement('div');
xpInfoEl.style.cssText = 'display:flex;justify-content:space-between;font-size:10px;letter-spacing:0.08em;color:#a8b6c4;margin-bottom:3px;';
const xpTrack = document.createElement('div');
xpTrack.style.cssText = 'height:5px;background:rgba(10,13,18,0.85);border:1px solid rgba(255,255,255,0.14);border-radius:2px;overflow:hidden;';
const xpFill = document.createElement('div');
xpFill.style.cssText = 'height:100%;width:0%;background:#e2bd72;transition:width 0.14s;';
xpTrack.appendChild(xpFill);
const hintsEl = document.createElement('div');
hintsEl.style.cssText = 'margin-top:4px;font-size:9px;letter-spacing:0.06em;color:#788898;';
hintsEl.textContent = 'WASD · LMB/[T] Šaudyti · RMB Omega · SPACE Slydimas · Q Cast · R Aušinti · E Objektai';
bottomCenter.append(buildChipsEl, xpInfoEl, xpTrack, hintsEl);
uiRoot.appendChild(bottomCenter);

// Edge-of-screen Compass Signals (NO minimap)
const compassPips: HTMLDivElement[] = [];
for (let i = 0; i < 4; i++) {
  const el = document.createElement('div');
  el.style.cssText =
    'position:fixed;left:0;top:0;display:none;padding:4px 8px;border-radius:4px;' +
    'background:rgba(12,16,24,0.86);border:1px solid #e6c882;font-size:10px;font-weight:700;' +
    'letter-spacing:0.07em;white-space:nowrap;transform:translate(-50%,-50%);';
  uiRoot.appendChild(el);
  compassPips.push(el);
}

const poiPromptEl = document.createElement('div');
poiPromptEl.style.cssText =
  'position:fixed;left:0;top:0;display:none;padding:5px 10px;border-radius:4px;' +
  'background:rgba(12,16,22,0.92);border:1px solid #e6bf70;color:#fff4dc;' +
  'font-size:11px;font-weight:700;letter-spacing:0.08em;white-space:nowrap;';
uiRoot.appendChild(poiPromptEl);

const reticleEl = document.createElement('div');
reticleEl.style.cssText =
  'position:fixed;left:0;top:0;width:16px;height:16px;transform:translate(-50%,-50%);' +
  'border:1.5px solid rgba(242,230,200,0.85);border-radius:50%;display:none;';
uiRoot.appendChild(reticleEl);

const dmgVignetteEl = document.createElement('div');
dmgVignetteEl.style.cssText =
  'position:fixed;inset:0;opacity:0;pointer-events:none;' +
  'background:radial-gradient(circle at 50% 50%, transparent 52%, rgba(150,24,24,0.75) 100%);';
uiRoot.appendChild(dmgVignetteEl);

const modalOverlay = document.createElement('div');
modalOverlay.style.cssText =
  'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;' +
  'background:rgba(9,12,18,0.80);backdrop-filter:blur(3px);pointer-events:auto;z-index:45;';
const modalBox = document.createElement('div');
modalBox.style.cssText =
  'width:min(720px,92vw);padding:24px 26px;border-radius:6px;' +
  'background:rgba(17,22,30,0.97);border:1px solid rgba(226,189,114,0.38);' +
  'box-shadow:0 20px 55px rgba(0,0,0,0.72);text-align:center;';
modalOverlay.appendChild(modalBox);
uiRoot.appendChild(modalOverlay);

// ============================================================================
// RUN STATE & 10-MINUTE ESCALATION
// ============================================================================
let state: RunState = 'MENU';
let runTime = 0;
let kills = 0;
let ricochetKills = 0;
let dataEarnedRun = 0;
let level = 1;
let xp = 0;
let xpNext = 95;
let weaponEvolved = false;
let climaxBossSpawned = false;
let lastPhaseNotified = 1;
let workshopsUsed = 0;
let spawnTimer = 0.8;
let hitstopTimer = 0;
let bannerTimer = 0;
let dmgFlash = 0;

let chaosActive = false;
let chaosTimer = 0;
let chaosKind: 'ricochet_only' | 'fragile_surge' = 'ricochet_only';
let modalKeyHandlers: Array<() => void> = [];

let camFocusX = 0;
let camFocusZ = 0;
let kickX = 0;
let kickZ = 0;
let kickVx = 0;
let kickVz = 0;

function showBanner(text: string, sec = 2.6): void {
  bannerEl.textContent = text;
  bannerEl.style.opacity = '1';
  bannerTimer = sec;
}

function addKick(dirX: number, dirZ: number, strength: number): void {
  kickVx += dirX * strength * 22;
  kickVz += dirZ * strength * 22;
}

function refreshBuildChips(): void {
  buildChipsEl.replaceChildren();
  const chips: Array<{ text: string; border: string; color: string; bg: string }> = [];

  for (const w of player.workshopMods) {
    const def = WORKSHOP_MODS.find((x) => x.id === w);
    if (def) chips.push({ text: def.shortName, border: '#f2b84b', color: '#ffe29c', bg: 'rgba(46,34,14,0.9)' });
  }
  for (const d of player.duos) {
    const def = DUO_SYNERGIES.find((x) => x.id === d);
    if (def) chips.push({ text: def.shortName, border: '#b89cf5', color: '#e5d8ff', bg: 'rgba(36,24,52,0.9)' });
  }
  for (const [id, rank] of Object.entries(player.modules)) {
    if (!rank) continue;
    const def = DOCTRINE_MODULES.find((x) => x.id === id);
    if (!def) continue;
    const dm = DOCTRINE_META[def.doctrine];
    chips.push({ text: `${def.shortName} ${rank}`, border: dm.color, color: dm.color, bg: 'rgba(16,22,30,0.85)' });
  }

  const maxShow = 6;
  const shown = chips.slice(0, maxShow);
  for (const ch of shown) {
    const el = document.createElement('span');
    el.textContent = ch.text;
    el.style.cssText =
      `padding:2px 6px;border-radius:3px;font-size:9px;font-weight:700;white-space:nowrap;` +
      `background:${ch.bg};border:1px solid ${ch.border};color:${ch.color};`;
    buildChipsEl.appendChild(el);
  }
  if (chips.length > maxShow) {
    const extra = document.createElement('span');
    extra.textContent = `+${chips.length - maxShow}`;
    extra.style.cssText =
      'padding:2px 6px;border-radius:3px;font-size:9px;background:rgba(20,26,34,0.85);border:1px solid #6c7c8c;color:#b8c6d4;';
    buildChipsEl.appendChild(extra);
  }
}

// ============================================================================
// META MENU, WEAPON EVOLUTION (PISTOL -> UZI / RIFLE) & LEVEL-UP MODALS
// ============================================================================
function renderMetaMenu(titleText: string, subtitleText: string, isVictory = false): void {
  modalOverlay.style.display = 'flex';
  modalBox.innerHTML = '';
  modalKeyHandlers = [];

  const title = document.createElement('div');
  title.textContent = titleText;
  title.style.cssText = `font-size:20px;font-weight:700;letter-spacing:0.15em;color:${isVictory ? '#8fe0a4' : '#f0dcb4'};margin-bottom:6px;`;
  const sub = document.createElement('div');
  sub.textContent = subtitleText;
  sub.style.cssText = 'font-size:11px;line-height:1.5;color:#9eb0c2;margin-bottom:14px;';

  const dataRow = document.createElement('div');
  dataRow.textContent = `DUOMENYS: ${meta.dataPoints}  ·  BĖGIMAI: ${meta.runsPlayed}  ·  PERGALĖS: ${meta.victories}`;
  dataRow.style.cssText = 'font-size:12px;font-weight:700;letter-spacing:0.1em;color:#8ac6e8;margin-bottom:14px;';

  const metaGrid = document.createElement('div');
  metaGrid.style.cssText = 'display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-bottom:18px;text-align:left;';

  const metaItems: Array<{
    key: keyof MetaSaveData['unlocks'];
    name: string;
    max: number;
    cost: number;
    desc: string;
  }> = [
    { key: 'startingRifleVelocity', name: 'PRADINIS GREITIS', max: 3, cost: 40, desc: '+12% kulkų greičio ir pramušimo nuo starto' },
    { key: 'extraCastCharge', name: 'ANTRAS CAST LAUKAS', max: 1, cost: 80, desc: '+1 papildomas [Q] Kinetic Containment Field užtaisas' },
    { key: 'duoChanceBoost', name: 'SINERGIJŲ PAIEŠKA', max: 2, cost: 60, desc: 'Didesnis šansas gauti Doktrinų Duo sinergijas' },
    { key: 'worldRichness', name: 'TURTINGESNIS PASAULIS', max: 2, cost: 55, desc: 'Dažnesnės Dirbtuvės ir Ryšio Terminalai mieste' }
  ];

  for (const item of metaItems) {
    const cur = meta.unlocks[item.key];
    const maxed = cur >= item.max;
    const price = item.cost * (cur + 1);
    const canBuy = !maxed && meta.dataPoints >= price;

    const card = document.createElement('button');
    card.disabled = !canBuy;
    card.style.cssText =
      `padding:10px 12px;border-radius:5px;font-family:inherit;text-align:left;cursor:${canBuy ? 'pointer' : 'default'};` +
      `background:rgba(24,31,42,0.92);border:1px solid ${maxed ? '#5c7c66' : canBuy ? '#8ac6e8' : 'rgba(255,255,255,0.12)'};` +
      `color:#dce4ec;opacity:${maxed ? '0.85' : canBuy ? '1' : '0.55'};`;
    card.innerHTML =
      `<div style="display:flex;justify-content:space-between;font-size:11px;font-weight:700;margin-bottom:4px;color:${maxed ? '#8fe0a4' : '#f0dcb4'}">` +
      `<span>${item.name} (${cur}/${item.max})</span><span>${maxed ? 'MAX' : `${price} D`}</span></div>` +
      `<div style="font-size:10px;color:#9eb0c2;line-height:1.4;">${item.desc}</div>`;
    if (canBuy) {
      card.addEventListener('click', () => {
        meta.dataPoints -= price;
        meta.unlocks[item.key]++;
        saveMetaSave(meta);
        renderMetaMenu(titleText, subtitleText, isVictory);
      });
    }
    metaGrid.appendChild(card);
  }

  const startBtn = document.createElement('button');
  startBtn.textContent = 'PRADĖTI 10 MIN. EKSPEDICIJĄ';
  startBtn.style.cssText =
    'padding:11px 30px;font-family:inherit;font-size:13px;font-weight:700;letter-spacing:0.12em;' +
    'background:#d9a44b;color:#12161d;border:none;border-radius:4px;cursor:pointer;';
  startBtn.addEventListener('click', startNewRun);

  modalBox.append(title, sub, dataRow, metaGrid, startBtn);
}

function openWeaponEvolutionModal(): void {
  state = 'MODAL';
  leftMouseDown = false;
  player.omegaCharging = false;
  keys.clear();
  modalOverlay.style.display = 'flex';
  modalBox.innerHTML = '';
  modalKeyHandlers = [];

  const title = document.createElement('div');
  title.textContent = 'GINKLO EVOLIUCIJA · PASIRINK KRYPTĮ';
  title.style.cssText = 'font-size:18px;font-weight:700;letter-spacing:0.14em;color:#f2b84b;margin-bottom:6px;';
  const sub = document.createElement('div');
  sub.textContent = 'Tavo lėtas Pistoletas pasiruošęs evoliucionuoti. Pasirink [1] arba [2]:';
  sub.style.cssText = 'font-size:11px;color:#9eb0c2;margin-bottom:18px;';

  const grid = document.createElement('div');
  grid.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:14px;';

  const options: Array<{ form: WeaponForm; tag: string; name: string; col: string; desc: string }> = [
    {
      form: 'uzi',
      tag: '[1] GREITAS · KOMPAKTIŠKAS',
      name: 'AUTOMATAS (UZI)',
      col: '#8ac6e8',
      desc: 'Labai greita ugnis, +8% judėjimo greičio, +1 papildomas rikošetas nuo plieno. Idealus minių šlavimui ir rikošetų audrai.'
    },
    {
      form: 'rifle',
      tag: '[2] VIDUTINIS · DIDELIS',
      name: 'SUNKIASIS RIFLE',
      col: '#f2b84b',
      desc: 'Didelis, galingas šautuvas. Milžiniškas kulkos greitis, pramuša kelis priešus kiaurai ir greitai sulamdo priešų skydus bei šarvus.'
    }
  ];

  options.forEach((opt) => {
    const btn = document.createElement('button');
    btn.style.cssText =
      `text-align:left;padding:16px;border-radius:6px;cursor:pointer;font-family:inherit;` +
      `background:rgba(24,31,42,0.96);border:1px solid ${opt.col};color:#eef4fa;`;
    btn.innerHTML =
      `<div style="font-size:10px;font-weight:700;color:${opt.col};margin-bottom:6px;">${opt.tag}</div>` +
      `<div style="font-size:15px;font-weight:700;color:#ffffff;margin-bottom:8px;">${opt.name}</div>` +
      `<div style="font-size:11px;line-height:1.5;color:#c2d0de;">${opt.desc}</div>`;
    const pick = () => {
      weaponEvolved = true;
      player.setWeaponForm(opt.form);
      modalOverlay.style.display = 'none';
      state = 'PLAYING';
      fx.spawnShockRing(player.x, player.z, 3.8, opt.form === 'uzi' ? 0x8ac6e8 : 0xf2b84b, 0.35);
      showBanner(`GINKLAS EVOLIUCIONAVO: ${opt.name}`, 3.0);
    };
    btn.addEventListener('click', pick);
    modalKeyHandlers.push(pick);
    grid.appendChild(btn);
  });

  modalBox.append(title, sub, grid);
}

function openLevelUpModal(header = `LYGIS ${level} · DOKTRINOS MODULIS`): void {
  state = 'MODAL';
  leftMouseDown = false;
  player.omegaCharging = false;
  keys.clear();
  modalOverlay.style.display = 'flex';
  modalBox.innerHTML = '';
  modalKeyHandlers = [];

  type ChoiceCard =
    | { kind: 'duo'; def: DuoSynergyDef }
    | { kind: 'mod'; def: DoctrineModuleDef };

  const cards: ChoiceCard[] = [];
  const eligibleDuos = DUO_SYNERGIES.filter(
    (d) => !player.hasDuo(d.id) && player.hasDoctrine(d.requires[0]) && player.hasDoctrine(d.requires[1])
  );
  const duoChance = 0.45 + meta.unlocks.duoChanceBoost * 0.22;
  if (eligibleDuos.length > 0 && Math.random() < duoChance) {
    cards.push({ kind: 'duo', def: eligibleDuos[Math.floor(Math.random() * eligibleDuos.length)] });
  }

  const availMods = DOCTRINE_MODULES.filter((m) => player.getModRank(m.id) < m.maxRank);
  const pool = [...availMods];
  while (cards.length < 3 && pool.length > 0) {
    const idx = Math.floor(Math.random() * pool.length);
    cards.push({ kind: 'mod', def: pool.splice(idx, 1)[0] });
  }

  if (cards.length === 0) {
    player.hp = Math.min(player.maxHp, player.hp + 35);
    modalOverlay.style.display = 'none';
    state = 'PLAYING';
    showBanner('MAKSIMALI GALIA · +35 HP', 2.2);
    return;
  }

  const title = document.createElement('div');
  title.textContent = header;
  title.style.cssText = 'font-size:17px;font-weight:700;letter-spacing:0.14em;color:#f0dcb4;margin-bottom:4px;';
  const sub = document.createElement('div');
  sub.textContent = 'Pasirink pele arba [1] [2] [3]';
  sub.style.cssText = 'font-size:11px;color:#8fa2b6;margin-bottom:16px;';

  const grid = document.createElement('div');
  grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(195px,1fr));gap:12px;';

  cards.forEach((c, idx) => {
    const btn = document.createElement('button');
    const borderCol = c.kind === 'duo' ? '#b89cf5' : DOCTRINE_META[c.def.doctrine].color;
    const tagTxt = c.kind === 'duo' ? '★ DUO SINERGIJA' : DOCTRINE_META[c.def.doctrine].label;
    const nextR = c.kind === 'mod' ? player.getModRank(c.def.id) + 1 : 1;
    const rankTxt = c.kind === 'mod' ? `${nextR}/${c.def.maxRank}` : 'DUO';
    const descTxt = c.kind === 'mod' ? c.def.desc(nextR) : c.def.desc;

    btn.style.cssText =
      `text-align:left;padding:14px;border-radius:5px;cursor:pointer;font-family:inherit;` +
      `background:rgba(24,31,42,0.95);border:1px solid ${borderCol};color:#e6edf5;`;
    btn.innerHTML =
      `<div style="display:flex;justify-content:space-between;font-size:10px;font-weight:700;color:${borderCol};margin-bottom:6px;">` +
      `<span>[${idx + 1}] ${tagTxt}</span><span>${rankTxt}</span></div>` +
      `<div style="font-size:13px;font-weight:700;color:#ffffff;margin-bottom:7px;">${c.def.name}</div>` +
      `<div style="font-size:11px;line-height:1.45;color:#bccad8;">${descTxt}</div>`;

    const pick = () => {
      if (c.kind === 'duo') player.duos.add(c.def.id);
      else player.addModule(c.def.id);
      refreshBuildChips();
      modalOverlay.style.display = 'none';
      state = 'PLAYING';
      fx.spawnShockRing(player.x, player.z, 3.2, 0xe8d0a0, 0.3);
      showBanner(c.def.name, 2.2);
    };
    btn.addEventListener('click', pick);
    modalKeyHandlers.push(pick);
    grid.appendChild(btn);
  });

  modalBox.append(title, sub, grid);
}

function openWorkshopModal(poi: WorldPoi): void {
  if (!weaponEvolved) {
    world.markPoiUsed(poi);
    openWeaponEvolutionModal();
    return;
  }

  const avail = WORKSHOP_MODS.filter((w) => !player.hasWorkshop(w.id));
  if (avail.length === 0 || workshopsUsed >= 2) {
    world.markPoiUsed(poi);
    openLevelUpModal('DIRBTUVĖS REZERVAS · MODULIS');
    return;
  }

  state = 'MODAL';
  leftMouseDown = false;
  player.omegaCharging = false;
  keys.clear();
  modalOverlay.style.display = 'flex';
  modalBox.innerHTML = '';
  modalKeyHandlers = [];

  const title = document.createElement('div');
  title.textContent = 'GINKLO DIRBTUVĖ · MODIFIKACIJA';
  title.style.cssText = 'font-size:17px;font-weight:700;letter-spacing:0.14em;color:#f2b84b;margin-bottom:4px;';
  const sub = document.createElement('div');
  sub.textContent = 'Keičia tavo ginklo balistiką [1] [2] [3]';
  sub.style.cssText = 'font-size:11px;color:#9eb0c2;margin-bottom:16px;';

  const grid = document.createElement('div');
  grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(195px,1fr));gap:12px;';

  avail.forEach((w: WorkshopModDef, idx) => {
    const btn = document.createElement('button');
    btn.style.cssText =
      'text-align:left;padding:14px;border-radius:5px;cursor:pointer;font-family:inherit;' +
      'background:rgba(32,28,22,0.95);border:1px solid #f2b84b;color:#f2e8d4;';
    btn.innerHTML =
      `<div style="font-size:10px;font-weight:700;color:#f2b84b;margin-bottom:6px;">[${idx + 1}] MODIFIKACIJA</div>` +
      `<div style="font-size:13px;font-weight:700;color:#ffffff;margin-bottom:7px;">${w.name}</div>` +
      `<div style="font-size:11px;line-height:1.45;color:#d6cbb8;">${w.desc}</div>`;
    const pick = () => {
      world.markPoiUsed(poi);
      workshopsUsed++;
      player.workshopMods.add(w.id);
      refreshBuildChips();
      modalOverlay.style.display = 'none';
      state = 'PLAYING';
      fx.spawnShockRing(poi.x, poi.z, 4.0, 0xf2b84b, 0.35);
      showBanner(`MODIFIKACIJA: ${w.name}`, 3.0);
    };
    btn.addEventListener('click', pick);
    modalKeyHandlers.push(pick);
    grid.appendChild(btn);
  });

  modalBox.append(title, sub, grid);
}

function openChaosTerminalModal(poi: WorldPoi): void {
  state = 'MODAL';
  leftMouseDown = false;
  player.omegaCharging = false;
  keys.clear();
  modalOverlay.style.display = 'flex';
  modalBox.innerHTML = '';
  modalKeyHandlers = [];

  const isRic = Math.random() < 0.6;
  const title = document.createElement('div');
  title.textContent = 'RYŠIO TERMINALAS · RIZIKOS SUTARTIS';
  title.style.cssText = 'font-size:17px;font-weight:700;letter-spacing:0.14em;color:#62d6e8;margin-bottom:8px;';
  const desc = document.createElement('div');
  desc.textContent = isRic
    ? '45 sekundes TIESŪS šūviai daro tik 25% žalos — privalai naudoti RIKOŠETUS, STIKLO ŠUKES ar CAST LAUKĄ. Atlygis: +25 Duomenys ir modulis.'
    : '45 sekundes priešai daro +40% žalos, bet tavo šūviai skrenda +30% greičiau. Atlygis: +25 Duomenys ir modulis.';
  desc.style.cssText = 'font-size:12px;line-height:1.5;color:#c2d4e2;margin-bottom:18px;';

  const row = document.createElement('div');
  row.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:12px;';

  const accept = () => {
    world.markPoiUsed(poi);
    chaosActive = true;
    chaosTimer = 45;
    chaosKind = isRic ? 'ricochet_only' : 'fragile_surge';
    modalOverlay.style.display = 'none';
    state = 'PLAYING';
    showBanner('SUTARTIS AKTYVI · IŠLAIKYK 45s', 2.8);
  };
  const decline = () => {
    modalOverlay.style.display = 'none';
    state = 'PLAYING';
  };

  const b1 = document.createElement('button');
  b1.textContent = '[1] PRIIMTI SUTARTĮ';
  b1.style.cssText =
    'padding:12px;border-radius:5px;cursor:pointer;font-family:inherit;font-weight:700;' +
    'background:rgba(20,42,54,0.95);border:1px solid #62d6e8;color:#d6f5fc;';
  b1.addEventListener('click', accept);

  const b2 = document.createElement('button');
  b2.textContent = '[2] ATSISAKYTI';
  b2.style.cssText =
    'padding:12px;border-radius:5px;cursor:pointer;font-family:inherit;font-weight:700;' +
    'background:rgba(24,28,36,0.95);border:1px solid #6c7c8c;color:#a8b6c4;';
  b2.addEventListener('click', decline);

  modalKeyHandlers.push(accept, decline);
  row.append(b1, b2);
  modalBox.append(title, desc, row);
}

// ============================================================================
// WEAPON FIRING (PISTOL -> UZI / LARGE RIFLE) + OMEGA + CAST + VENTING
// ============================================================================
function triggerShockwave(
  cx: number,
  cz: number,
  radius: number,
  force: number,
  damage: number,
  color: number,
  ignites: boolean
): void {
  fx.spawnShockRing(cx, cz, radius, color, 0.28);
  ballistics.displaceBulletsFromShockwave(cx, cz, radius * 1.15, force);
  enemies.applyShockwaveToEnemies(cx, cz, radius, force, damage, ignites, fx, enemyCbs);
}

function fireWeapon(): void {
  const form = player.weaponForm;
  const isSliding = player.slideTimer > 0;
  const ventBoost = player.ventBoostTimer > 0 ? 1 + player.getModRank('term_vent_wave') * 0.18 + 0.2 : 1.0;
  const isRail = player.hasWorkshop('rail_burst');
  const isStorm = player.hasWorkshop('ricochet_storm');
  const isTri = player.hasWorkshop('tri_converger');

  let baseInterval = form === 'pistol' ? 0.40 : form === 'uzi' ? 0.105 : 0.25;
  let baseSpeed = form === 'pistol' ? 38 : form === 'uzi' ? 33 : 49;
  let baseDmg = form === 'pistol' ? 34 : form === 'uzi' ? 13 : 38;
  let baseKb = form === 'pistol' ? 6.2 : form === 'uzi' ? 2.6 : 7.0;
  let baseSpread = form === 'pistol' ? 0.012 : form === 'uzi' ? 0.065 : 0.014;
  let heatGain = form === 'pistol' ? 9.5 : form === 'uzi' ? 4.4 : 8.2;
  let extraFormBounces = form === 'uzi' ? 1 : 0;

  if (isRail) {
    baseInterval *= 1.35;
    baseSpeed *= 1.45;
    baseDmg *= 1.55;
    baseKb *= 1.35;
    baseSpread *= 0.5;
  }
  if (isStorm) {
    baseInterval *= 0.74;
    heatGain *= 0.72;
    extraFormBounces += 2;
  }
  if (isTri) {
    baseDmg *= 0.62;
  }

  player.fireCooldown = Math.max(0.065, baseInterval / ventBoost);
  player.muzzleTimer = 0.04;
  player.recoilKick = form === 'uzi' ? 0.28 : form === 'rifle' ? 0.78 : 0.65;
  player.heat = Math.min(100, player.heat + heatGain);

  const muzzle = player.getMuzzleWorld();
  const ej = player.getEjectWorld();
  const hotShell = player.getModRank('term_hot_casings') > 0 && player.heat >= 35;
  fx.spawnShell(ej.x, ej.y, ej.z, ej.ejectX, ej.ejectZ, hotShell);
  fx.triggerFlash(muzzle.x, muzzle.y, muzzle.z, 0xffd594, form === 'rifle' ? 6.0 : 4.2, 0.045);

  const fwdX = Math.sin(player.yaw);
  const fwdZ = Math.cos(player.yaw);
  addKick(-fwdX, -fwdZ, form === 'uzi' ? 0.05 : form === 'rifle' ? 0.18 : 0.14);

  const skvSpeed = 1 + player.getModRank('skv_tungsten') * 0.22 + player.metaVelocityRank * 0.12;
  const slideBoost = isSliding ? 1 + player.getModRank('kin_slide_boost') * 0.22 + 0.15 : 1.0;
  const chaosSpd = chaosActive && chaosKind === 'fragile_surge' ? 1.3 : 1.0;
  const speed = baseSpeed * skvSpeed * slideBoost * chaosSpd;
  const dmg = baseDmg * (isSliding ? 1.15 : 1.0);
  const bounces = 1 + player.getModRank('geo_ricochet') + extraFormBounces;
  const col = form === 'rifle' ? 0xffe4a0 : form === 'uzi' ? 0xdbe6f2 : 0xf2e4c2;

  if (isSliding && player.getModRank('kin_slide_boost') > 0) {
    triggerShockwave(muzzle.x, muzzle.z, 2.6, 8, 12, 0xe6b86a, false);
  }

  if (isTri) {
    const aimDist = Math.max(4, Math.min(18, Math.hypot(aimWorld.x - player.x, aimWorld.z - player.z)));
    const rightX = -Math.cos(player.yaw);
    const rightZ = Math.sin(player.yaw);
    const offsets = [-0.52, 0, 0.52];
    for (const off of offsets) {
      const sx = muzzle.x + rightX * off;
      const sz = muzzle.z + rightZ * off;
      const tx = player.x + fwdX * aimDist;
      const tz = player.z + fwdZ * aimDist;
      const dx = tx - sx;
      const dz = tz - sz;
      const l = Math.hypot(dx, dz) || 1;
      ballistics.spawnBullet({
        fromPlayer: true,
        x: sx,
        z: sz,
        dirX: dx / l,
        dirZ: dz / l,
        speed,
        damage: dmg,
        knockback: baseKb * 0.8,
        bouncesLeft: bounces,
        color: col
      });
    }
  } else {
    const ang = player.yaw + (Math.random() - 0.5) * baseSpread;
    ballistics.spawnBullet({
      fromPlayer: true,
      x: muzzle.x,
      z: muzzle.z,
      dirX: Math.sin(ang),
      dirZ: Math.cos(ang),
      speed,
      damage: dmg,
      knockback: baseKb,
      bouncesLeft: bounces,
      color: col
    });
  }
}

function fireOmegaShot(): void {
  if (player.omegaEnergy < 35) return;
  player.omegaEnergy = Math.max(0, player.omegaEnergy - 45);
  player.muzzleTimer = 0.08;
  player.recoilKick = 1.15;

  const muzzle = player.getMuzzleWorld();
  const fwdX = Math.sin(player.yaw);
  const fwdZ = Math.cos(player.yaw);
  const slegMul = 1 + player.getModRank('sleg_shock_deflect') * 0.35;
  const skvMul = 1 + player.getModRank('skv_armor_shred') * 0.28;

  fx.triggerFlash(muzzle.x, muzzle.y, muzzle.z, 0xffe8a6, 8.0, 0.09);
  addKick(-fwdX, -fwdZ, 0.42);
  triggerShockwave(muzzle.x + fwdX * 0.5, muzzle.z + fwdZ * 0.5, 3.4 * slegMul, 12 * slegMul, 18, 0xe6c882, false);

  ballistics.spawnBullet({
    fromPlayer: true,
    isOmega: true,
    x: muzzle.x,
    z: muzzle.z,
    dirX: fwdX,
    dirZ: fwdZ,
    speed: 60 * skvMul,
    damage: 85,
    knockback: 12.0,
    bouncesLeft: 2 + player.getModRank('geo_ricochet'),
    maxLife: 1.9,
    color: 0xffe8a6
  });
  hitstopTimer = Math.max(hitstopTimer, 0.025);
}

function triggerActiveVenting(): void {
  if (player.ventCooldown > 0 || player.heat < 25) return;
  const heatUsed = player.heat;
  player.heat = 0;
  player.ventCooldown = 1.4;
  player.ventBoostTimer = 3.5;

  const termRank = player.getModRank('term_vent_wave');
  const slegMul = 1 + player.getModRank('sleg_shock_deflect') * 0.35;
  const rad = (3.8 + (heatUsed / 100) * 2.2) * slegMul;
  const ignites = termRank > 0;

  triggerShockwave(player.x, player.z, rad, 14 * slegMul, 24 + heatUsed * 0.35, 0xe87d4a, ignites);
  fx.spawnChips(player.x, 1.0, player.z, 0, 1, 14, 0xffaa5c, 6.8, 1.0);
  fx.triggerFlash(player.x, 1.2, player.z, 0xff9842, 6.5, 0.08);
  addKick(-Math.sin(player.yaw), -Math.cos(player.yaw), 0.25);

  if (player.hasDuo('kin_term_vent_blast')) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      ballistics.spawnBullet({
        fromPlayer: true,
        isFragment: true,
        x: player.x + Math.sin(a) * 0.6,
        z: player.z + Math.cos(a) * 0.6,
        dirX: Math.sin(a),
        dirZ: Math.cos(a),
        speed: 24,
        damage: 28,
        knockback: 6,
        bouncesLeft: 1,
        maxLife: 0.5,
        color: 0xff8c3c
      });
    }
  }
}

function triggerCastField(): void {
  if (player.castCharges <= 0) return;
  player.castCharges--;
  const dx = aimWorld.x - player.x;
  const dz = aimWorld.z - player.z;
  const d = Math.hypot(dx, dz);
  const maxR = 11.5;
  const tx = d > maxR ? player.x + (dx / d) * maxR : aimWorld.x;
  const tz = d > maxR ? player.z + (dz / d) * maxR : aimWorld.z;
  const fieldR = 3.4 + player.getModRank('sleg_vacuum') * 0.7;
  ballistics.spawnCastField(tx, tz, fieldR, 4.8);
  fx.spawnShockRing(tx, tz, fieldR, 0x8ac6e8, 0.3);
}

// ============================================================================
// CALLBACKS, HORDE ESCALATION & 10-MINUTE BOSS CLIMAX
// ============================================================================
const enemyCbs: EnemyCallbacks = {
  onPlayerDamaged: (dmg, dirX, dirZ) => {
    if (state !== 'PLAYING' || player.slideIframe > 0) return;
    const mul = chaosActive && chaosKind === 'fragile_surge' ? 1.4 : 1.0;
    player.hp = Math.max(0, player.hp - Math.round(dmg * mul));
    dmgFlash = Math.min(0.9, dmgFlash + 0.55);
    addKick(dirX, dirZ, 0.38);
    fx.spawnChips(player.x, 1.0, player.z, -dirX, -dirZ, 6, 0xb8242a, 5.2, 0.9);
    if (player.hp <= 0) finishRun(false);
  },
  onEnemyKilled: (enemy, viaRicochet) => {
    kills++;
    const dataAmt =
      enemy.kind === 'boss' ? 120 : enemy.kind === 'juggernaut' ? 8 : enemy.kind === 'riot' || enemy.kind === 'tether' ? 4 : 1;
    dataEarnedRun += dataAmt;

    if (viaRicochet) {
      ricochetKills++;
      player.hp = Math.min(player.maxHp, player.hp + 2);
    }

    const xpAmt =
      enemy.kind === 'boss' ? 140 : enemy.kind === 'juggernaut' ? 42 : enemy.kind === 'riot' || enemy.kind === 'tether' ? 24 : 11;
    spawnXp(enemy.x, enemy.z, xpAmt);

    if (enemy.kind === 'boss') {
      world.clearTemporaryWalls();
      finishRun(true);
    }
  },
  onShockwave: (x, z, r, force, dmg, col, ignites) => {
    triggerShockwave(x, z, r, force, dmg, col, ignites);
  },
  onBossBanner: (text) => showBanner(text, 3.4)
};

function startNewRun(): void {
  worldSeed = ((worldSeed * 1664525 + 1013904223) >>> 0) || 1337;
  world.reset(worldSeed, meta.unlocks.worldRichness);
  fx.clear();
  ballistics.clear();
  enemies.clear();
  clearXp();
  player.reset(meta);
  world.update(0, 0, 0);

  runTime = 0;
  kills = 0;
  ricochetKills = 0;
  dataEarnedRun = 0;
  level = 1;
  xp = 0;
  xpNext = 95;
  weaponEvolved = false;
  climaxBossSpawned = false;
  lastPhaseNotified = 1;
  workshopsUsed = 0;
  spawnTimer = 0.6;
  hitstopTimer = 0;
  dmgFlash = 0;
  chaosActive = false;
  chaosTimer = 0;
  camFocusX = 0;
  camFocusZ = 0;
  kickX = 0;
  kickZ = 0;
  kickVx = 0;
  kickVz = 0;
  refreshBuildChips();

  modalOverlay.style.display = 'none';
  state = 'PLAYING';
  showBanner('FAZĖ 1 · PISTOLETAS · KIEKVIENAS ŠŪVIS SVARBUS', 3.4);
}

function finishRun(victory: boolean): void {
  state = victory ? 'VICTORY' : 'DEAD';
  leftMouseDown = false;
  player.omegaCharging = false;
  keys.clear();

  meta.runsPlayed++;
  if (victory) meta.victories++;
  meta.dataPoints += dataEarnedRun;
  if (runTime > meta.bestTime) meta.bestTime = runTime;
  saveMetaSave(meta);

  const m = Math.floor(runTime / 60);
  const s = Math.floor(runTime % 60);
  renderMetaMenu(
    victory ? 'PERGALĖ // ARCHITEKTAS NUGALĖTAS' : 'BĖGIMAS BAIGTAS',
    `Laikas: ${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')} · Nukauta: ${kills} (Rikošetais: ${ricochetKills}) · Gauta: +${dataEarnedRun} Duomenų`,
    victory
  );
}

function findNearestPoi(maxDist: number): WorldPoi | null {
  const list = world.getActivePois();
  let best: WorldPoi | null = null;
  let bestD = maxDist * maxDist;
  for (const p of list) {
    const dSq = (p.x - player.x) ** 2 + (p.z - player.z) ** 2;
    if (dSq < bestD) {
      bestD = dSq;
      best = p;
    }
  }
  return best;
}

function spawnClimaxBoss(): void {
  if (climaxBossSpawned) return;
  climaxBossSpawned = true;
  const ang = player.yaw;
  const bx = player.x + Math.sin(ang) * 16;
  const bz = player.z + Math.cos(ang) * 16;
  enemies.spawn('boss', bx, bz, 1 + runTime / 300);
  showBanner('10:00 KULMINACIJA · SEKTORIAUS BOSAS ARCHITEKTAS!', 4.2);
}

function stepHordeDirector(dt: number): void {
  if (chaosActive) {
    chaosTimer -= dt;
    if (chaosTimer <= 0) {
      chaosActive = false;
      dataEarnedRun += 25;
      showBanner('SUTARTIS ĮVYKDYTA · +25 DUOMENYS + MODULIS!', 3.0);
      openLevelUpModal('SUTARTIES ATLYGIS · PASIRINK');
      return;
    }
  }

  if (runTime >= 150 && lastPhaseNotified < 2) {
    lastPhaseNotified = 2;
    showBanner('FAZĖ 2 · PASIRODO SKYDININKAI IR GRAVITACINIAI INKARAI', 3.4);
  } else if (runTime >= 360 && lastPhaseNotified < 3) {
    lastPhaseNotified = 3;
    showBanner('FAZĖ 3 · ŠARVUOTAS SPAUDIMAS · RUOŠKIS KULMINACIJAI', 3.4);
  }
  if (runTime >= BOSS_CLIMAX_SECONDS && !climaxBossSpawned) {
    spawnClimaxBoss();
  }

  spawnTimer -= dt;
  const living = enemies.getLivingCount();
  const hasBoss = enemies.getActiveBoss() !== null;
  const maxLiving = hasBoss
    ? 14
    : runTime < 150
      ? Math.min(20, 11 + Math.floor(runTime / 18))
      : runTime < 360
        ? Math.min(26, 17 + Math.floor((runTime - 150) / 24))
        : Math.min(32, 24 + Math.floor((runTime - 360) / 30));

  if (spawnTimer <= 0 && living < maxLiving) {
    const diff = 1 + runTime / 300;
    const packSize = hasBoss ? 3 : runTime < 90 ? 4 : runTime < 300 ? 5 : 6;
    const mvSpd = Math.hypot(player.vx, player.vz);
    const baseAng =
      mvSpd > 0.8
        ? Math.atan2(player.vx, player.vz) + (Math.random() - 0.5) * 2.2
        : Math.random() * Math.PI * 2;
    const dist = 20 + Math.random() * 5;
    const ax = player.x + Math.sin(baseAng) * dist;
    const az = player.z + Math.cos(baseAng) * dist;

    let activeElites = 0;
    for (let i = 0; i < enemies.enemies.length; i++) {
      const k = enemies.enemies[i].kind;
      if (enemies.enemies[i].alive && (k === 'riot' || k === 'tether' || k === 'juggernaut')) {
        activeElites++;
      }
    }
    const maxElites = runTime < 150 ? 0 : runTime < 360 ? 3 : 5;

    for (let k = 0; k < packSize; k++) {
      const sx = ax + (Math.random() - 0.5) * 6.5;
      const sz = az + (Math.random() - 0.5) * 6.5;
      if (world.isPointBlocked(sx, sz, 0.85)) continue;

      let kind: PhysicsEnemyKind = 'raider';
      const r = Math.random();

      if (runTime < 150) {
        kind = r < 0.28 ? 'skirmisher' : 'raider';
      } else if (runTime < 360) {
        if (k === 0 && activeElites < maxElites && r < 0.45) {
          kind = Math.random() < 0.65 ? 'riot' : 'tether';
          activeElites++;
        } else {
          kind = r < 0.3 ? 'skirmisher' : 'raider';
        }
      } else {
        if (k === 0 && activeElites < maxElites && r < 0.55) {
          const er = Math.random();
          kind = er < 0.35 ? 'juggernaut' : er < 0.72 ? 'riot' : 'tether';
          activeElites++;
        } else {
          kind = r < 0.32 ? 'skirmisher' : 'raider';
        }
      }

      enemies.spawn(kind, sx, sz, diff);
    }

    spawnTimer = hasBoss ? 4.8 : Math.max(1.85, 3.2 - runTime / 360);
  }
}

function updateXp(dt: number): void {
  let c = 0;
  for (let i = 0; i < xpShards.length; i++) {
    const s = xpShards[i];
    if (!s.active) continue;
    s.phase += dt * 4.2;
    const dx = player.x - s.x;
    const dz = player.z - s.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < 5.2 * 5.2) s.magnet = true;
    if (s.magnet) {
      const d = Math.sqrt(dSq) || 0.001;
      s.x += (dx / d) * 14.0 * dt;
      s.z += (dz / d) * 14.0 * dt;
      if (dSq < 0.72 * 0.72) {
        s.active = false;
        xp += s.xp;
        if (xp >= xpNext) {
          xp -= xpNext;
          level++;
          xpNext = Math.round(105 + (level - 1) * 115 + (level - 1) * (level - 1) * 35);
          if (level === 3 && !weaponEvolved) {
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
  else if (e.button === 2 && player.omegaEnergy >= 35) {
    player.omegaCharging = true;
    player.omegaChargeTime = 0;
  }
});
window.addEventListener('pointerup', (e) => {
  if (e.button === 0) leftMouseDown = false;
  else if (e.button === 2 && player.omegaCharging) {
    player.omegaCharging = false;
    if (state === 'PLAYING' && player.omegaChargeTime >= 0.14) {
      fireOmegaShot();
    }
    player.omegaChargeTime = 0;
  }
});
window.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  const code = e.code;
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
  if (code === 'KeyQ' && !e.repeat) {
    triggerCastField();
    return;
  }
  if (code === 'KeyR' && !e.repeat) {
    triggerActiveVenting();
    return;
  }
  if (code === 'KeyT' && !e.repeat) {
    player.autoFire = !player.autoFire;
    showBanner(player.autoFire ? 'AUTO-FIRE: ĮJUNGTA [T]' : 'AUTO-FIRE: IŠJUNGTA [T]', 1.6);
    return;
  }
  if (code === 'KeyE' && !e.repeat) {
    const poi = findNearestPoi(3.4);
    if (poi) {
      if (poi.kind === 'workshop') openWorkshopModal(poi);
      else if (poi.kind === 'terminal') openChaosTerminalModal(poi);
      else if (poi.kind === 'boss_beacon') {
        world.markPoiUsed(poi);
        climaxBossSpawned = true;
        enemies.spawn('boss', poi.x + 3.5, poi.z - 3.5, 1 + runTime / 280);
        showBanner('SEKTORIAUS BOSAS · ARCHITEKTAS PAŽADINTAS!', 3.6);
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
  player.omegaCharging = false;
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
// HUD & EDGE COMPASS SIGNALS
// ============================================================================
const projVec = new THREE.Vector3();
function formatMMSS(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function updateHud(): void {
  if (state === 'PLAYING' || state === 'MODAL') {
    topClockEl.style.display = 'block';
    const phaseLabel = climaxBossSpawned
      ? 'KULMINACIJA · BOSAS'
      : runTime < 150
        ? 'FAZĖ 1 · BEŠARVIAI'
        : runTime < 360
          ? 'FAZĖ 2 · SKYDAI'
          : 'FAZĖ 3 · ŠARVAI';
    const rem = Math.max(0, BOSS_CLIMAX_SECONDS - runTime);
    topClockEl.textContent = climaxBossSpawned
      ? `${phaseLabel} · ${formatMMSS(runTime)}`
      : `${phaseLabel} · BOSAS PO ${formatMMSS(rem)}`;
  } else {
    topClockEl.style.display = 'none';
  }

  hpUi.labelEl.textContent = `${Math.ceil(player.hp)} / ${player.maxHp}`;
  hpUi.fillEl.style.width = `${Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100)).toFixed(1)}%`;

  heatUi.labelEl.textContent = player.heat >= 55 ? 'SPUSTELK [R]!' : `${Math.round(player.heat)}%`;
  heatUi.fillEl.style.width = `${Math.min(100, player.heat).toFixed(1)}%`;
  heatUi.fillEl.style.background = player.heat >= 55 ? '#ff5828' : '#e87d4a';

  omegaUi.labelEl.textContent = player.omegaCharging ? 'KRAUNAMA...' : `${Math.round(player.omegaEnergy)}%`;
  omegaUi.fillEl.style.width = `${Math.min(100, player.omegaEnergy).toFixed(1)}%`;

  wepFormEl.textContent =
    player.weaponForm === 'pistol' ? 'PISTOLETAS' : player.weaponForm === 'uzi' ? 'UZI (GREITAS)' : 'RIFLE (DIDELIS)';
  castStatusEl.textContent = `CAST [Q]: ${player.castCharges}/${player.maxCastCharges}`;
  autoStatusEl.textContent = player.autoFire ? 'AUTO [T]' : '';

  xpInfoEl.innerHTML = `<span>LVL ${level}</span><span>NUKAUTA: ${kills}</span><span>PRIEŠAI: ${enemies.getLivingCount()}</span>`;
  xpFill.style.width = `${Math.min(100, (xp / Math.max(1, xpNext)) * 100).toFixed(1)}%`;

  const boss = enemies.getActiveBoss();
  if (boss && state === 'PLAYING') {
    bossBarWrap.style.display = 'block';
    bossBarFill.style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100).toFixed(1)}%`;
  } else {
    bossBarWrap.style.display = 'none';
  }

  if (chaosActive && state === 'PLAYING') {
    contractEl.style.display = 'block';
    const label = chaosKind === 'ricochet_only' ? 'TIK RIKOŠETAI / CAST' : '+40% PRIEŠŲ ŽALA';
    contractEl.textContent = `SUTARTIS: ${label} · ${Math.ceil(chaosTimer)}s`;
  } else {
    contractEl.style.display = 'none';
  }

  reticleEl.style.display = state === 'PLAYING' ? 'block' : 'none';
  if (state === 'PLAYING') {
    const size = player.omegaCharging ? Math.max(8, 22 - player.omegaChargeTime * 34) : 16;
    reticleEl.style.width = `${size}px`;
    reticleEl.style.height = `${size}px`;
    reticleEl.style.left = `${mouseX}px`;
    reticleEl.style.top = `${mouseY}px`;
    reticleEl.style.borderColor = player.omegaCharging ? '#ffe28a' : 'rgba(242,230,200,0.85)';
  }

  const nearPoi = state === 'PLAYING' ? findNearestPoi(3.4) : null;
  if (nearPoi) {
    projVec.set(nearPoi.x, 3.1, nearPoi.z).project(camera);
    const sx = (projVec.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-projVec.y * 0.5 + 0.5) * window.innerHeight;
    poiPromptEl.textContent = nearPoi.label;
    poiPromptEl.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy - 10)}px, 0) translate(-50%,-100%)`;
    poiPromptEl.style.display = 'block';
  } else {
    poiPromptEl.style.display = 'none';
  }

  const pois = state === 'PLAYING' ? world.getActivePois() : [];
  let pipIdx = 0;
  const pad = 42;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  for (let i = 0; i < pois.length && pipIdx < compassPips.length; i++) {
    const p = pois[i];
    const dist = Math.hypot(p.x - player.x, p.z - player.z);
    if (dist > 65 || dist < 5) continue;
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
    const col = p.kind === 'workshop' ? '#f2b84b' : p.kind === 'terminal' ? '#62d6e8' : '#e8564a';
    const tag = p.kind === 'workshop' ? 'DIRBTUVĖ' : p.kind === 'terminal' ? 'TERMINALAS' : 'BOSAS';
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
// MAIN LOOP (120 FPS READY)
// ============================================================================
let lastTime = performance.now();
renderMetaMenu(
  'VILNIUS // FIZIKOS ARPG',
  'Pradedi lėtu Pistoletu prieš gausias bešarvių minias · 3 lygyje evoliucionuoji į UZI arba didelį RIFLE · 5 stadijų lankstomi skydai · 10:00 Boso kulminacija.'
);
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

  if (state === 'PLAYING') {
    if (hitstopTimer > 0) {
      hitstopTimer = Math.max(0, hitstopTimer - dt);
    } else {
      runTime += dt;
      updateAimWorld();
      const mv = getMoveInput();

      player.update(dt, mv.moveX, mv.moveZ, aimWorld.x, aimWorld.z, world);
      if ((leftMouseDown || player.autoFire) && !player.omegaCharging && player.fireCooldown <= 0) {
        fireWeapon();
      }

      world.update(dt, player.x, player.z);
      stepHordeDirector(dt);

      const straightDmgMul = chaosActive && chaosKind === 'ricochet_only' ? 0.25 : 1.0;
      ballistics.update(dt, player, world, fx, {
        getLivingEnemies: () => enemies.getHitQueries(),
        onBulletHitEnemy: (enemyId, bullet, hx, hz, dx, dz) => {
          const res = enemies.handleBulletHit(enemyId, bullet, hx, hz, dx, dz, player, fx, enemyCbs, straightDmgMul);
          if (res.killed && bullet.isOmega) hitstopTimer = Math.max(hitstopTimer, 0.022);
          return res;
        },
        onBulletHitPlayer: (bullet, dx, dz) => {
          enemyCbs.onPlayerDamaged(bullet.damage, dx, dz);
        },
        onShockwave: (x, z, r, force, dmg, col, ignites) => {
          triggerShockwave(x, z, r, force, dmg, col, ignites);
        },
        onBoxShattered: (box, dx, dz) => {
          addKick(dx, dz, box.material === 'concrete' ? 0.22 : 0.12);
        }
      });

      enemies.update(dt, player, world, ballistics, fx, enemyCbs);
      updateXp(dt);
      fx.update(dt);
    }
  } else {
    fx.update(dt);
  }

  const aimDx = aimWorld.x - player.x;
  const aimDz = aimWorld.z - player.z;
  const aimDist = Math.hypot(aimDx, aimDz);
  const lead = state === 'PLAYING' && aimDist > 0.3 ? Math.min(2.2, aimDist * 0.16) : 0;
  const desiredX = player.x + (aimDist > 0.3 ? (aimDx / aimDist) * lead : 0);
  const desiredZ = player.z + (aimDist > 0.3 ? (aimDz / aimDist) * lead : 0);

  const alpha = 1 - Math.exp(-dt * 8.0);
  camFocusX += (desiredX - camFocusX) * alpha;
  camFocusZ += (desiredZ - camFocusZ) * alpha;

  const ax = -220 * kickX - 24 * kickVx;
  const az = -220 * kickZ - 24 * kickVz;
  kickVx += ax * dt;
  kickVz += az * dt;
  kickX += kickVx * dt;
  kickZ += kickVz * dt;

  const fxCam = camFocusX + kickX;
  const fzCam = camFocusZ + kickZ;
  camera.position.set(fxCam + CAM_OFF_X, CAM_OFF_Y, fzCam + CAM_OFF_Z);
  camera.lookAt(fxCam, 0.85, fzCam);

  const texel = 56 / 1024;
  const sx = Math.round(camFocusX / texel) * texel;
  const sz = Math.round(camFocusZ / texel) * texel;
  dirLight.position.set(sx + 16, 44, sz + 14);
  dirLight.target.position.set(sx, 0, sz);
  dirLight.target.updateMatrixWorld();

  playerLight.position.set(player.x, 2.5, player.z);

  updateHud();
  renderer.render(scene, camera);
}

requestAnimationFrame(tick);
