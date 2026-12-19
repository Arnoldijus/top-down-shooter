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
import { PhysicsWorld, WorldBox, WorldPoi } from './physicsWorld';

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
document.body.style.background = '#181e27';
document.body.style.userSelect = 'none';

// ============================================================================
// 120 FPS CHROMEBOOK-SAFE RENDERER (WIDE HORDE-SCALE CAMERA)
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
scene.fog = new THREE.Fog(BG_HEX, 84, 168);

const camera = new THREE.PerspectiveCamera(
  38,
  window.innerWidth / Math.max(1, window.innerHeight),
  0.5,
  205
);
const CAM_OFF_X = -17.0;
const CAM_OFF_Y = 30.2;
const CAM_OFF_Z = 20.4;

const hemiLight = new THREE.HemisphereLight(0xa6b9d0, 0x2c323b, 1.15);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xf4efe4, 1.68);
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

const playerLight = new THREE.PointLight(0xffd29a, 1.25, 24, 1.5);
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
const MAX_XP = 160;
const xpMesh = new THREE.InstancedMesh(
  new THREE.OctahedronGeometry(0.17, 0),
  new THREE.MeshBasicMaterial({ color: 0xe6c882 }),
  MAX_XP
);
xpMesh.frustumCulled = false;
xpMesh.count = 0;
xpMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
scene.add(xpMesh);
const xpShards: XpShard[] = [];
for (let i = 0; i < MAX_XP; i++) {
  xpShards.push({ active: false, x: 0, z: 0, vx: 0, vz: 0, xp: 6, magnet: false, phase: 0 });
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
// MINIMAL-TEXT HUD (NUMBERS, BARS, ICONS)
// ============================================================================
const uiRoot = document.createElement('div');
uiRoot.style.cssText =
  'position:fixed;inset:0;pointer-events:none;z-index:30;font-family:monospace;color:#dce4ec;';
document.body.appendChild(uiRoot);

const topHudEl = document.createElement('div');
topHudEl.style.cssText =
  'position:fixed;top:14px;left:50%;transform:translateX(-50%);padding:4px 12px;' +
  'background:rgba(12,16,22,0.74);border:1px solid rgba(180,196,215,0.2);border-radius:4px;' +
  'font-size:12px;letter-spacing:0.12em;color:#e0e8f0;display:none;';
uiRoot.appendChild(topHudEl);

const bannerEl = document.createElement('div');
bannerEl.style.cssText =
  'position:fixed;top:46px;left:50%;transform:translateX(-50%);padding:5px 14px;' +
  'background:rgba(18,14,14,0.88);border:1px solid rgba(232,125,74,0.65);border-radius:4px;' +
  'font-size:13px;font-weight:700;letter-spacing:0.16em;color:#ffd8a8;opacity:0;transition:opacity 0.2s;';
uiRoot.appendChild(bannerEl);

const bossBarWrap = document.createElement('div');
bossBarWrap.style.cssText =
  'position:fixed;top:46px;left:50%;transform:translateX(-50%);width:min(380px,64vw);display:none;';
const bossBarTrack = document.createElement('div');
bossBarTrack.style.cssText = 'height:8px;background:rgba(10,13,18,0.88);border:1px solid rgba(232,155,74,0.5);border-radius:2px;overflow:hidden;';
const bossBarFill = document.createElement('div');
bossBarFill.style.cssText = 'height:100%;width:100%;background:#d86b3a;';
bossBarTrack.appendChild(bossBarFill);
bossBarWrap.appendChild(bossBarTrack);
uiRoot.appendChild(bossBarWrap);

const bottomLeft = document.createElement('div');
bottomLeft.style.cssText =
  'position:fixed;bottom:16px;left:20px;width:210px;display:flex;flex-direction:column;gap:5px;';

function makeBar(label: string, col: string): { row: HTMLDivElement; val: HTMLSpanElement; fill: HTMLDivElement } {
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;flex-direction:column;gap:2px;';
  const top = document.createElement('div');
  top.style.cssText = 'display:flex;justify-content:space-between;font-size:10px;letter-spacing:0.08em;color:#a8b8c8;';
  const l = document.createElement('span');
  l.textContent = label;
  const v = document.createElement('span');
  top.append(l, v);
  const tr = document.createElement('div');
  tr.style.cssText = 'height:6px;background:rgba(10,13,18,0.85);border:1px solid rgba(255,255,255,0.14);border-radius:2px;overflow:hidden;';
  const fl = document.createElement('div');
  fl.style.cssText = `height:100%;width:100%;background:${col};transition:width 0.08s;`;
  tr.appendChild(fl);
  row.append(top, tr);
  return { row, val: v, fill: fl };
}

const hpUi = makeBar('HP', '#c23a3a');
const braceUi = makeBar('TVIRTOVĖ', '#8ac6e8');
const blastUi = makeBar('BANGA [RMB]', '#e6c882');
const wepTagRow = document.createElement('div');
wepTagRow.style.cssText = 'display:flex;justify-content:space-between;font-size:10px;letter-spacing:0.1em;color:#e8d6b2;margin-top:2px;';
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
lvlEl.style.cssText = 'font-size:10px;letter-spacing:0.12em;color:#b8c6d4;margin-bottom:3px;';
const xpTrack = document.createElement('div');
xpTrack.style.cssText = 'height:4px;background:rgba(10,13,18,0.85);border:1px solid rgba(255,255,255,0.14);border-radius:2px;overflow:hidden;';
const xpFill = document.createElement('div');
xpFill.style.cssText = 'height:100%;width:0%;background:#e2bd72;transition:width 0.12s;';
xpTrack.appendChild(xpFill);
bottomCenter.append(lvlEl, xpTrack);
uiRoot.appendChild(bottomCenter);

const compassPips: HTMLDivElement[] = [];
for (let i = 0; i < 3; i++) {
  const el = document.createElement('div');
  el.style.cssText =
    'position:fixed;left:0;top:0;display:none;padding:3px 7px;border-radius:4px;' +
    'background:rgba(12,16,24,0.86);border:1px solid #f2b84b;font-size:10px;font-weight:700;' +
    'letter-spacing:0.06em;white-space:nowrap;transform:translate(-50%,-50%);';
  uiRoot.appendChild(el);
  compassPips.push(el);
}

const poiPromptEl = document.createElement('div');
poiPromptEl.style.cssText =
  'position:fixed;left:0;top:0;display:none;padding:4px 9px;border-radius:4px;' +
  'background:rgba(12,16,22,0.92);border:1px solid #f2b84b;color:#fff4dc;' +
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
  'background:rgba(9,12,18,0.78);backdrop-filter:blur(3px);pointer-events:auto;z-index:45;';
const modalBox = document.createElement('div');
modalBox.style.cssText =
  'width:min(640px,90vw);padding:22px 24px;border-radius:6px;' +
  'background:rgba(17,22,30,0.97);border:1px solid rgba(226,189,114,0.38);' +
  'box-shadow:0 20px 55px rgba(0,0,0,0.72);text-align:center;';
modalOverlay.appendChild(modalBox);
uiRoot.appendChild(modalOverlay);

// ============================================================================
// RUN STATE & SURPRISE HORDE EVENTS
// ============================================================================
let state: RunState = 'MENU';
let runTime = 0;
let kills = 0;
let dataEarnedRun = 0;
let level = 1;
let xp = 0;
let xpNext = 100;
let weaponEvolved = false;
let climaxBossSpawned = false;
let workshopsUsed = 0;
let swarmTimer = 0.35;
let phalanxTimer = 55.0;
let ramTimer = 150.0;
let surpriseTimer = 68.0;
let surpriseCount = 0;
let hitstopTimer = 0;
let bannerTimer = 0;
let dmgFlash = 0;
let modalKeyHandlers: Array<() => void> = [];

let camFocusX = 0;
let camFocusZ = 0;
let kickX = 0;
let kickZ = 0;
let kickVx = 0;
let kickVz = 0;

function showBanner(text: string, sec = 2.2): void {
  bannerEl.textContent = text;
  bannerEl.style.opacity = '1';
  bannerTimer = sec;
}

function addKick(dirX: number, dirZ: number, strength: number): void {
  kickVx += dirX * strength * 22;
  kickVz += dirZ * strength * 22;
}

// ============================================================================
// MODALS (MENU, PAUSE [J], EVOLUTION, LEVEL-UP)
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
  sub.style.cssText = 'font-size:12px;color:#9eb0c2;margin-bottom:16px;letter-spacing:0.08em;';

  const metaGrid = document.createElement('div');
  metaGrid.style.cssText = 'display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-bottom:18px;text-align:left;';

  const metaItems: Array<{ key: keyof MetaSaveData['unlocks']; name: string; stat: string; max: number; cost: number }> = [
    { key: 'baseVelocity', name: 'GREITIS', stat: '+12% KULKŲ GREITIS', max: 3, cost: 40 },
    { key: 'baseBlast', name: 'BANGA [RMB]', stat: '-0.35s LAUKIMAS', max: 2, cost: 55 },
    { key: 'baseHp', name: 'GYVYBĖS', stat: '+20 MAX HP', max: 3, cost: 35 },
    { key: 'worldRichness', name: 'DIRBTUVĖS', stat: '+DAŽNESNĖS', max: 2, cost: 50 }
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

  const startBtn = document.createElement('button');
  startBtn.textContent = 'ŽAISTI';
  startBtn.style.cssText =
    'padding:11px 38px;font-family:inherit;font-size:14px;font-weight:700;letter-spacing:0.16em;' +
    'background:#d9a44b;color:#12161d;border:none;border-radius:4px;cursor:pointer;';
  startBtn.addEventListener('click', startNewRun);

  modalBox.append(title, sub, metaGrid, startBtn);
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
    keysInfo.textContent = 'WASD · LMB/[T] Šaudyti · RMB Banga · SPACE Slydimas · E Dirbtuvė · J Pauzė';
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
    { form: 'uzi', name: '[1] UZI', stat: 'GREITAS · +RIKOŠETAS', col: '#8ac6e8' },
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

  // Guarantee at least 1 Auto-Skill option early so the Halls-of-Torment arsenal builds fast!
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
      `padding:16px 12px;border-radius:5px;cursor:pointer;font-family:inherit;text-align:center;` +
      `background:rgba(24,31,42,0.96);border:1px solid ${u.color};color:#ffffff;`;
    btn.innerHTML =
      `<div style="font-size:10px;color:${u.color};margin-bottom:6px;">[${idx + 1}] ${u.tag} · ${nextR}/${u.maxRank}</div>` +
      `<div style="font-size:14px;font-weight:700;margin-bottom:8px;">${u.name}</div>` +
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
  if (!weaponEvolved) {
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
      'padding:16px 12px;border-radius:5px;cursor:pointer;font-family:inherit;text-align:center;' +
      'background:rgba(32,28,22,0.96);border:1px solid #f2b84b;color:#ffffff;';
    btn.innerHTML =
      `<div style="font-size:10px;color:#f2b84b;margin-bottom:6px;">[${idx + 1}]</div>` +
      `<div style="font-size:14px;font-weight:700;margin-bottom:8px;">${w.name}</div>` +
      `<div style="font-size:11px;color:#d6cbb8;">${w.stat}</div>`;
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
// WEAPON FIRE, FUEL CISTERN CHAIN BLASTS & HALLS-OF-TORMENT AUTO-SKILLS
// ============================================================================
function handleFuelDetonation(box: WorldBox): void {
  const bx = box.x;
  const bz = box.z;
  const rad = 8.4;

  fx.spawnShockRing(bx, bz, rad, 0xff7838, 0.34);
  fx.spawnChips(bx, 1.1, bz, 0, 1, 24, 0xff9842, 10.5, 1.35);
  fx.triggerFlash(bx, 1.8, bz, 0xff8c38, 10.0, 0.12);
  addKick(player.x - bx, player.z - bz, 0.55);
  hitstopTimer = Math.max(hitstopTimer, 0.032);

  enemies.applyExplosion(bx, bz, rad, 22, 145, fx, enemyCbs, player);

  // Chain-detonate nearby fuel cisterns!
  const chained = world.damageFuelInRadius(bx, bz, rad + 1.0);
  for (const nb of chained) {
    if (nb.id !== box.id) handleFuelDetonation(nb);
  }
}

function stepAutoSkills(dt: number): void {
  // 1. AUTOMATIC MORTAR (targets densest horde cluster!)
  const mortarRank = player.getRank('mortar');
  if (mortarRank > 0) {
    player.mortarTimer -= dt;
    if (player.mortarTimer <= 0) {
      const cluster = enemies.findDensestCluster(player.x, player.z, 25);
      if (cluster) {
        player.mortarTimer = Math.max(1.9, 4.3 - mortarRank * 0.55);
        fx.queueMortar(cluster.x, cluster.z, 4.8 + mortarRank * 0.75, 75 + mortarRank * 25, 0.62);
      } else {
        player.mortarTimer = 0.4;
      }
    }
  }

  // 2. AUTOMATIC FLECHETTE BURST (fires piercing steel needles into closest approaching flank!)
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
          30,
          0x8ac6e8
        );
      } else {
        player.flechetteTimer = 0.35;
      }
    }
  }

  // 3. AUTOMATIC RAIL STRIKE (punches straight through 40+ enemies & shields in a line!)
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
        enemies.applyRailLine(
          player.x,
          player.z,
          dx / l,
          dz / l,
          28,
          60 + railRank * 28,
          player,
          fx,
          enemyCbs
        );
      } else {
        player.railTimer = 0.45;
      }
    }
  }

  // 4. AUTOMATIC FORTRESS SHOCK RING (360° kinetic wave bowling surrounding hordes backward!)
  const ringRank = player.getRank('shock_ring');
  if (ringRank > 0) {
    player.shockRingTimer -= dt;
    if (player.shockRingTimer <= 0) {
      const near = enemies.findNearestEnemy(player.x, player.z, 6.2 + ringRank * 0.6);
      if (near) {
        player.shockRingTimer = Math.max(2.3, 4.6 - ringRank * 0.55);
        const r = 5.4 + ringRank * 0.85;
        fx.spawnShockRing(player.x, player.z, r, 0x9f96e8, 0.3);
        enemies.applyExplosion(player.x, player.z, r, 18 + ringRank * 2.5, 28 + ringRank * 10, fx, enemyCbs, player);
      } else {
        player.shockRingTimer = 0.35;
      }
    }
  }
}

function fireWeapon(): void {
  const form = player.weaponForm;
  const braceFrac = player.brace / 100;
  const isBracedFull = player.brace >= 85;
  const rateMul = 1 + player.getRank('pierce') * 0.10 + braceFrac * 0.14;
  const isHeavyMod = player.hasWorkshop('heavy_caliber');
  const isTri = player.hasWorkshop('tri_fan');

  let baseInterval = form === 'pistol' ? 0.34 : form === 'uzi' ? 0.095 : 0.22;
  let baseSpeed = form === 'pistol' ? 42 : form === 'uzi' ? 36 : 54;
  let baseDmg = form === 'pistol' ? 28 : form === 'uzi' ? 13 : 36;
  let baseKb = form === 'pistol' ? 6.8 : form === 'uzi' ? 2.9 : 8.5;
  let basePierce = form === 'pistol' ? 2 : form === 'uzi' ? 2 : 4;
  let baseSpread = (form === 'pistol' ? 0.015 : form === 'uzi' ? 0.068 : 0.014) * (1 - braceFrac * 0.5);

  if (isHeavyMod) {
    baseKb *= 1.45;
    basePierce += 1;
    baseDmg *= 1.18;
  }
  if (isTri) {
    baseDmg *= 0.8;
  }

  player.fireCooldown = Math.max(0.055, baseInterval / rateMul);
  player.muzzleTimer = 0.04;
  player.recoilKick = (form === 'uzi' ? 0.25 : form === 'rifle' ? 0.72 : 0.58) * (1 - braceFrac * 0.35);

  const muzzle = player.getMuzzleWorld();
  const ej = player.getEjectWorld();
  fx.spawnShell(ej.x, ej.y, ej.z, ej.ejectX, ej.ejectZ);
  fx.triggerFlash(muzzle.x, muzzle.y, muzzle.z, isBracedFull ? 0xffe49c : 0xffd594, form === 'rifle' ? 5.8 : 4.0, 0.045);

  const fwdX = Math.sin(player.yaw);
  const fwdZ = Math.cos(player.yaw);
  addKick(-fwdX, -fwdZ, form === 'uzi' ? 0.04 : 0.11);

  if (isBracedFull) {
    player.braceShotCounter++;
    if (player.braceShotCounter >= 5) {
      player.braceShotCounter = 0;
      const px = player.x + fwdX * 1.4;
      const pz = player.z + fwdZ * 1.4;
      fx.spawnShockRing(px, pz, 3.8, 0xffe28a, 0.22);
      enemies.applyExplosion(px, pz, 3.8, 14, 18, fx, enemyCbs, player);
    }
  }

  const speed = baseSpeed * (1 + player.metaVelocityRank * 0.12 + braceFrac * 0.25);
  const kb = baseKb * (1 + braceFrac * 0.55);
  const pierce = basePierce + player.getRank('pierce') + (isBracedFull ? 1 : 0);
  const bounces = form === 'uzi' ? 2 : 1;
  const col = isBracedFull ? 0xffe49c : form === 'rifle' ? 0xf7e3b5 : 0xf2e4c2;

  if (isTri) {
    const offsets = [-0.14, 0, 0.14];
    for (const off of offsets) {
      const a = player.yaw + off + (Math.random() - 0.5) * baseSpread;
      ballistics.spawnBullet({
        isHeavy: isHeavyMod || form === 'rifle',
        x: muzzle.x,
        z: muzzle.z,
        dirX: Math.sin(a),
        dirZ: Math.cos(a),
        speed,
        damage: baseDmg,
        knockback: kb * 0.85,
        pierceLeft: pierce,
        bouncesLeft: bounces,
        color: col
      });
    }
  } else {
    const a = player.yaw + (Math.random() - 0.5) * baseSpread;
    ballistics.spawnBullet({
      isHeavy: isHeavyMod || form === 'rifle',
      x: muzzle.x,
      z: muzzle.z,
      dirX: Math.sin(a),
      dirZ: Math.cos(a),
      speed,
      damage: baseDmg,
      knockback: kb,
      pierceLeft: pierce,
      bouncesLeft: bounces,
      color: col
    });
  }
}

function triggerKineticBlast(): void {
  if (player.blastCooldown > 0) return;
  player.blastCooldown = player.blastMaxCooldown;
  player.recoilKick = 1.1;

  const fwdX = Math.sin(player.yaw);
  const fwdZ = Math.cos(player.yaw);
  const bx = player.x + fwdX * 1.2;
  const bz = player.z + fwdZ * 1.2;

  fx.spawnShockRing(bx, bz, 5.4, 0xffe28a, 0.26);
  fx.spawnChips(bx, 1.0, bz, fwdX, fwdZ, 14, 0xffe28a, 8.8, 1.1);
  fx.triggerFlash(bx, 1.2, bz, 0xffe28a, 7.5, 0.08);
  addKick(-fwdX, -fwdZ, 0.45);

  const hits = enemies.applyKineticBlast(player, fx, enemyCbs);
  if (hits >= 4) hitstopTimer = Math.max(hitstopTimer, 0.025);
}

// ============================================================================
// MASSIVE HORDE + SURPRISE EVENTS DIRECTOR (UP TO 550+ ENEMIES @ 120 FPS)
// ============================================================================
const enemyCbs: EnemyCallbacks = {
  onPlayerDamaged: (dmg, dirX, dirZ) => {
    if (state !== 'PLAYING' || player.slideIframe > 0) return;
    player.hp = Math.max(0, player.hp - dmg);
    dmgFlash = Math.min(0.9, dmgFlash + 0.55);
    addKick(dirX, dirZ, 0.32);
    fx.spawnChips(player.x, 1.0, player.z, -dirX, -dirZ, 6, 0xb8242a, 5.2, 0.9);
    if (player.hp <= 0) finishRun(false);
  },
  onEnemyKilled: (enemy) => {
    kills++;
    const dataAmt = enemy.kind === 'boss' ? 150 : enemy.kind === 'ram' ? 6 : enemy.kind === 'shield' ? 3 : 1;
    dataEarnedRun += dataAmt;
    // Drop XP shards cleanly (always for elites, 50% for massive swarmers to keep XP crisp)
    if (enemy.kind !== 'swarm' || kills % 2 === 0) {
      const xpAmt = enemy.kind === 'boss' ? 160 : enemy.kind === 'ram' ? 32 : enemy.kind === 'shield' ? 16 : 8;
      spawnXp(enemy.x, enemy.z, xpAmt);
    }
    if (enemy.kind === 'boss') {
      world.clearTemporaryWalls();
      finishRun(true);
    }
  },
  onBossBanner: (text) => showBanner(text, 2.8)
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
  dataEarnedRun = 0;
  level = 1;
  xp = 0;
  xpNext = 95;
  weaponEvolved = false;
  climaxBossSpawned = false;
  workshopsUsed = 0;
  swarmTimer = 0.3;
  phalanxTimer = 50.0;
  ramTimer = 145.0;
  surpriseTimer = 65.0;
  surpriseCount = 0;
  hitstopTimer = 0;
  dmgFlash = 0;
  camFocusX = 0;
  camFocusZ = 0;
  kickX = 0;
  kickZ = 0;
  kickVx = 0;
  kickVz = 0;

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
    victory ? 'PERGALĖ' : 'KRITAI',
    `${formatMMSS(runTime)} · ☠ ${kills} · +${dataEarnedRun} D · IŠ VISO: ${meta.dataPoints} D`,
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

function stepHordeDirector(dt: number): void {
  const diff = 1 + runTime / 340;

  if (runTime >= BOSS_CLIMAX_SECONDS && !climaxBossSpawned) {
    climaxBossSpawned = true;
    const ang = player.yaw;
    enemies.spawn('boss', player.x + Math.sin(ang) * 22, player.z + Math.cos(ang) * 22, diff);
    showBanner('ARCHITEKTAS', 3.0);
  }

  // SURPRISE EVENTS (Avalanche of 120-180, Shield Encirclement Ring, Ram Stampede!)
  surpriseTimer -= dt;
  if (surpriseTimer <= 0) {
    surpriseTimer = Math.max(55, 76 - runTime / 45);
    const kindIdx = surpriseCount++ % 3;
    if (kindIdx === 0) {
      const count = Math.min(180, 95 + Math.floor(runTime * 0.22));
      enemies.spawnAvalanche(player.x, player.z, Math.random() * Math.PI * 2, count, diff, world);
      showBanner(`LAVINA · +${count}`, 2.6);
    } else if (kindIdx === 1) {
      const ringCount = Math.min(20, 12 + Math.floor(runTime / 90));
      enemies.spawnShieldRing(player.x, player.z, ringCount, 22, diff, world);
      showBanner('SKYDŲ APSUPTIS', 2.6);
    } else {
      const ramCount = Math.min(6, 3 + Math.floor(runTime / 150));
      const baseA = Math.random() * Math.PI * 2;
      for (let r = 0; r < ramCount; r++) {
        const a = baseA + (r - (ramCount - 1) * 0.5) * 0.22;
        const rx = player.x + Math.sin(a) * 27;
        const rz = player.z + Math.cos(a) * 27;
        if (!world.isPointBlocked(rx, rz, 0.9)) enemies.spawn('ram', rx, rz, diff);
      }
      enemies.spawnAvalanche(player.x, player.z, baseA, 55, diff, world);
      showBanner('TARANŲ ŠTURMAS', 2.6);
    }
  }

  const living = enemies.getLivingCount();

  // 1. Massive liquid swarm streams (scales smoothly from 45 up to 520 active enemies!)
  swarmTimer -= dt;
  const targetMax = Math.min(520, 45 + Math.floor(runTime * 0.85));
  if (swarmTimer <= 0 && living < targetMax) {
    const batch = runTime < 45 ? 14 : runTime < 150 ? 24 : 34;
    const baseAng = Math.random() * Math.PI * 2;
    const dist = 28 + Math.random() * 6;
    const cx = player.x + Math.sin(baseAng) * dist;
    const cz = player.z + Math.cos(baseAng) * dist;

    for (let k = 0; k < batch; k++) {
      const sx = cx + (Math.random() - 0.5) * 11;
      const sz = cz + (Math.random() - 0.5) * 11;
      if (world.isPointBlocked(sx, sz, 0.45)) continue;
      enemies.spawn('swarm', sx, sz, diff);
    }
    swarmTimer = Math.max(1.0, 2.2 - runTime / 450);
  }

  // 2. Frequent Shield Phalanxes with swarmers pushing behind them!
  phalanxTimer -= dt;
  if (phalanxTimer <= 0 && living < targetMax + 30) {
    const phCount = runTime < 180 ? 5 : runTime < 360 ? 7 : 9;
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
    phalanxTimer = Math.max(6.5, 12.5 - runTime / 90);
  }

  // 3. Heavy Battering Rams
  ramTimer -= dt;
  if (ramTimer <= 0 && living < targetMax + 15) {
    const ang = Math.random() * Math.PI * 2;
    const rx = player.x + Math.sin(ang) * 29;
    const rz = player.z + Math.cos(ang) * 29;
    if (!world.isPointBlocked(rx, rz, 0.9)) enemies.spawn('ram', rx, rz, diff);
    ramTimer = Math.max(8.5, 16.0 - runTime / 75);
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
    if (dSq < 6.8 * 6.8) s.magnet = true;
    if (s.magnet) {
      const d = Math.sqrt(dSq) || 0.001;
      s.x += (dx / d) * 18.0 * dt;
      s.z += (dz / d) * 18.0 * dt;
      if (dSq < 0.85 * 0.85) {
        s.active = false;
        xp += s.xp;
        if (xp >= xpNext) {
          xp -= xpNext;
          level++;
          xpNext = Math.round(95 + (level - 1) * 135 + (level - 1) * (level - 1) * 42);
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
  else if (e.button === 2) triggerKineticBlast();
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
    const poi = findNearestPoi(3.4);
    if (poi) {
      if (poi.kind === 'workshop') openWorkshopModal(poi);
      else if (poi.kind === 'boss_beacon') {
        world.markPoiUsed(poi);
        climaxBossSpawned = true;
        enemies.spawn('boss', poi.x + 3.5, poi.z - 3.5, 1 + runTime / 280);
        showBanner('ARCHITEKTAS', 3.0);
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
    const clock = climaxBossSpawned ? formatMMSS(runTime) : formatMMSS(rem);
    topHudEl.textContent = `${clock}  ·  ☠ ${kills}  ·  ⚔ ${enemies.getLivingCount()}`;
  } else {
    topHudEl.style.display = 'none';
  }

  hpUi.val.textContent = `${Math.ceil(player.hp)}/${player.maxHp}`;
  hpUi.fill.style.width = `${Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100)).toFixed(1)}%`;

  braceUi.val.textContent = `${Math.round(player.brace)}%`;
  braceUi.fill.style.width = `${Math.min(100, player.brace).toFixed(1)}%`;
  braceUi.fill.style.background = player.brace >= 85 ? '#ffe28a' : '#8ac6e8';

  const blastFrac = player.blastCooldown <= 0 ? 1 : Math.max(0, 1 - player.blastCooldown / player.blastMaxCooldown);
  blastUi.val.textContent = player.blastCooldown <= 0 ? 'RDY' : `${player.blastCooldown.toFixed(1)}s`;
  blastUi.fill.style.width = `${(blastFrac * 100).toFixed(1)}%`;

  wepNameEl.textContent =
    player.weaponForm === 'pistol' ? 'PISTOLETAS' : player.weaponForm === 'uzi' ? 'UZI' : 'RIFLE';
  autoBadgeEl.textContent = player.autoFire ? 'AUTO [T]' : '[J] PAUZĖ';

  lvlEl.textContent = `LVL ${level}`;
  xpFill.style.width = `${Math.min(100, (xp / Math.max(1, xpNext)) * 100).toFixed(1)}%`;

  const boss = enemies.getActiveBoss();
  if (boss && state === 'PLAYING') {
    bossBarWrap.style.display = 'block';
    bossBarFill.style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100).toFixed(1)}%`;
  } else {
    bossBarWrap.style.display = 'none';
  }

  reticleEl.style.display = state === 'PLAYING' ? 'block' : 'none';
  if (state === 'PLAYING') {
    reticleEl.style.left = `${mouseX}px`;
    reticleEl.style.top = `${mouseY}px`;
    reticleEl.style.borderColor = player.brace >= 85 ? '#ffe28a' : 'rgba(242,230,200,0.85)';
  }

  const nearPoi = state === 'PLAYING' ? findNearestPoi(3.4) : null;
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
  const pad = 42;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  for (let i = 0; i < pois.length && pipIdx < compassPips.length; i++) {
    const p = pois[i];
    if (p.kind === 'terminal') continue;
    const dist = Math.hypot(p.x - player.x, p.z - player.z);
    if (dist > 72 || dist < 6) continue;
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
    el.textContent = `${p.kind === 'workshop' ? '⚒' : '☠'} ${Math.round(dist)}m`;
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
// MAIN LOOP (120 FPS READY EVEN WITH 550+ ENEMIES)
// ============================================================================
let lastTime = performance.now();
renderMetaMenu('ORDA // VILNIUS', `DUOMENYS: ${meta.dataPoints} · PERGALĖS: ${meta.victories}`);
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
    fx.spawnShockRing(mx, mz, rad, 0xe87d4a, 0.34);
    fx.spawnChips(mx, 1.0, mz, 0, 1, 20, 0xffaa5c, 9.5, 1.25);
    fx.triggerFlash(mx, 1.5, mz, 0xff9842, 9.0, 0.1);
    addKick(player.x - mx, player.z - mz, 0.32);
    enemies.applyExplosion(mx, mz, rad, 20, dmg, fx, enemyCbs, player);
    const chained = world.damageFuelInRadius(mx, mz, rad);
    for (const nb of chained) handleFuelDetonation(nb);
  };

  if (state === 'PLAYING') {
    if (hitstopTimer > 0) {
      hitstopTimer = Math.max(0, hitstopTimer - dt);
    } else {
      runTime += dt;
      updateAimWorld();
      const mv = getMoveInput();

      player.update(dt, mv.moveX, mv.moveZ, aimWorld.x, aimWorld.z, world);
      if ((leftMouseDown || player.autoFire) && player.fireCooldown <= 0) {
        fireWeapon();
      }

      world.update(dt, player.x, player.z);
      stepHordeDirector(dt);
      stepAutoSkills(dt);

      ballistics.update(dt, player, world, fx, {
        queryEnemyCandidates: (minX, maxX, minZ, maxZ, out) =>
          enemies.queryCandidates(minX, maxX, minZ, maxZ, out),
        onBulletHitEnemy: (enemyId, bullet, hx, hz, dx, dz) =>
          enemies.handleBulletHit(enemyId, bullet, hx, hz, dx, dz, player, fx, enemyCbs),
        onBoxShattered: (box, dx, dz) => {
          addKick(dx, dz, box.material === 'concrete' ? 0.2 : 0.1);
        },
        onFuelDetonated: (box) => handleFuelDetonation(box)
      });

      enemies.update(dt, player, world, fx, enemyCbs);
      updateXp(dt);
      fx.update(dt, onMortarLand);
    }
  } else if (state !== 'PAUSED') {
    fx.update(dt);
  }

  const aimDx = aimWorld.x - player.x;
  const aimDz = aimWorld.z - player.z;
  const aimDist = Math.hypot(aimDx, aimDz);
  const lead = state === 'PLAYING' && aimDist > 0.3 ? Math.min(2.8, aimDist * 0.14) : 0;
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
