import * as THREE from 'three';
import {
  ArpgEnemy,
  ArpgEnemyManager,
  ArpgFx,
  ArpgPlayer,
  CombatEventCallbacks,
  EnemyKind,
  UPGRADE_POOL,
  UpgradeDef
} from './arpgEntities';
import { InfiniteWorld, WorldMonolith } from './arpgWorld';

type RunState = 'MENU' | 'PLAYING' | 'UPGRADE' | 'DEAD';

// Clean slate: hide legacy HTML clutter and mount our crisp minimal ARPG shell
const mount = document.getElementById('canvas-mount') || document.body;
const legacyRoot = document.getElementById('game-root');
if (legacyRoot) {
  for (const child of Array.from(legacyRoot.children)) {
    if (child.id !== 'canvas-mount') {
      (child as HTMLElement).style.display = 'none';
    }
  }
}

document.body.style.margin = '0';
document.body.style.overflow = 'hidden';
document.body.style.background = '#171c24';
document.body.style.userSelect = 'none';

// ============================================================================
// CHROMEBOOK-SAFE WEBGL RENDERER (CLEAN OVERCAST DUSK, ZERO FOG WASHOUT)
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
const BG_COLOR = 0x1a2029;
scene.background = new THREE.Color(BG_COLOR);
// Camera is ~27m away -> keep fog far beyond playable viewport so visuals stay 100% sharp
scene.fog = new THREE.Fog(BG_COLOR, 54, 118);

const camera = new THREE.PerspectiveCamera(
  38,
  window.innerWidth / Math.max(1, window.innerHeight),
  0.5,
  150
);
const CAM_OFF_X = -11.2;
const CAM_OFF_Y = 19.8;
const CAM_OFF_Z = 13.4;

// Clean 3-point bleak daylight/dusk lighting (NO rain, NO blue murk)
const hemiLight = new THREE.HemisphereLight(0x9fb2c8, 0x2c3038, 1.08);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xf2ece0, 1.65);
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

// Subtle warm player lantern for Diablo 2 atmosphere without darkening the screen
const playerLight = new THREE.PointLight(0xffcf94, 1.35, 17, 1.6);
scene.add(playerLight);

// ============================================================================
// CORE GAME SYSTEMS
// ============================================================================
let worldSeed = Math.floor(Math.random() * 900000) + 10000;
const world = new InfiniteWorld(worldSeed);
scene.add(world.group);

const fx = new ArpgFx();
scene.add(fx.group);

const player = new ArpgPlayer();
scene.add(player.root);

const enemies = new ArpgEnemyManager();
scene.add(enemies.group);

// Subtle XP Shards (1 InstancedMesh draw call)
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
const MAX_XP = 90;
const xpMesh = new THREE.InstancedMesh(
  new THREE.OctahedronGeometry(0.16, 0),
  new THREE.MeshBasicMaterial({ color: 0xebd296 }),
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

function spawnXp(x: number, z: number, xp: number): void {
  const slot = xpShards.find((s) => !s.active) ?? xpShards[Math.floor(Math.random() * xpShards.length)];
  const a = Math.random() * Math.PI * 2;
  const spd = 1.6 + Math.random() * 1.6;
  slot.active = true;
  slot.x = x;
  slot.z = z;
  slot.vx = Math.cos(a) * spd;
  slot.vz = Math.sin(a) * spd;
  slot.xp = xp;
  slot.magnet = false;
  slot.phase = Math.random() * 6.28;
}

// ============================================================================
// MINIMAL DARK ARPG HUD (NO MINIMAP, NO DAMAGE NUMBERS, NO INVENTORY CLUTTER)
// ============================================================================
const uiRoot = document.createElement('div');
uiRoot.style.cssText =
  'position:fixed;inset:0;pointer-events:none;z-index:30;font-family:monospace;color:#dce4ec;';
document.body.appendChild(uiRoot);

// Top-center subtle banner
const bannerEl = document.createElement('div');
bannerEl.style.cssText =
  'position:fixed;top:24px;left:50%;transform:translateX(-50%);padding:6px 14px;' +
  'background:rgba(12,16,22,0.78);border:1px solid rgba(235,210,150,0.35);border-radius:4px;' +
  'font-size:12px;letter-spacing:0.14em;color:#f0dcb4;opacity:0;transition:opacity 0.25s;';
uiRoot.appendChild(bannerEl);

// Minimal bottom-left combat bar (HP, Dash, Weapon)
const bottomLeft = document.createElement('div');
bottomLeft.style.cssText =
  'position:fixed;bottom:20px;left:22px;width:230px;display:flex;flex-direction:column;gap:7px;';
const hpLabel = document.createElement('div');
hpLabel.style.cssText = 'display:flex;justify-content:space-between;font-size:11px;letter-spacing:0.08em;';
const hpTrack = document.createElement('div');
hpTrack.style.cssText = 'height:8px;background:rgba(10,13,18,0.85);border:1px solid rgba(255,255,255,0.16);border-radius:2px;overflow:hidden;';
const hpFill = document.createElement('div');
hpFill.style.cssText = 'height:100%;width:100%;background:#b83838;transition:width 0.1s;';
hpTrack.appendChild(hpFill);

const dashRow = document.createElement('div');
dashRow.style.cssText = 'display:flex;align-items:center;gap:8px;font-size:10px;color:#9eb0c2;';
const dashTrack = document.createElement('div');
dashTrack.style.cssText = 'flex:1;height:4px;background:rgba(10,13,18,0.85);border-radius:2px;overflow:hidden;';
const dashFill = document.createElement('div');
dashFill.style.cssText = 'height:100%;width:100%;background:#cfd8e2;';
dashTrack.appendChild(dashFill);
const dashTag = document.createElement('span');
dashTag.textContent = 'DASH';
dashRow.append(dashTag, dashTrack);

const wepRow = document.createElement('div');
wepRow.style.cssText = 'font-size:11px;letter-spacing:0.08em;color:#e8d6b2;';
bottomLeft.append(hpLabel, hpTrack, dashRow, wepRow);
uiRoot.appendChild(bottomLeft);

// Bottom-center XP bar + active upgrades
const bottomCenter = document.createElement('div');
bottomCenter.style.cssText =
  'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);width:min(420px,62vw);text-align:center;';
const upgradeChipsEl = document.createElement('div');
upgradeChipsEl.style.cssText = 'display:flex;flex-wrap:wrap;justify-content:center;gap:5px;margin-bottom:5px;';
const xpInfoEl = document.createElement('div');
xpInfoEl.style.cssText = 'display:flex;justify-content:space-between;font-size:10px;letter-spacing:0.08em;color:#a8b6c4;margin-bottom:3px;';
const xpTrack = document.createElement('div');
xpTrack.style.cssText = 'height:5px;background:rgba(10,13,18,0.85);border:1px solid rgba(255,255,255,0.14);border-radius:2px;overflow:hidden;';
const xpFill = document.createElement('div');
xpFill.style.cssText = 'height:100%;width:0%;background:#e2bd72;transition:width 0.14s;';
xpTrack.appendChild(xpFill);
const hintsEl = document.createElement('div');
hintsEl.style.cssText = 'margin-top:6px;font-size:9px;letter-spacing:0.07em;color:#788898;';
hintsEl.textContent = 'WASD Judėti · LMB / [T] Šaudyti · SPACE Dash · F Stūmimas · E Egzekucija/Monolitas · 1/2 Ginklas';
bottomCenter.append(upgradeChipsEl, xpInfoEl, xpTrack, hintsEl);
uiRoot.appendChild(bottomCenter);

// World-projected [E] prompt
const worldPromptEl = document.createElement('div');
worldPromptEl.style.cssText =
  'position:fixed;left:0;top:0;display:none;padding:5px 10px;border-radius:4px;' +
  'background:rgba(12,16,22,0.9);border:1px solid #e6bf70;color:#fff4dc;' +
  'font-size:11px;font-weight:700;letter-spacing:0.08em;white-space:nowrap;';
uiRoot.appendChild(worldPromptEl);

// Minimal crisp crosshair
const reticleEl = document.createElement('div');
reticleEl.style.cssText =
  'position:fixed;left:0;top:0;width:14px;height:14px;transform:translate(-50%,-50%);' +
  'border:1.5px solid rgba(242,230,200,0.82);border-radius:50%;display:none;';
uiRoot.appendChild(reticleEl);

// Subtle red damage edge vignette
const dmgVignetteEl = document.createElement('div');
dmgVignetteEl.style.cssText =
  'position:fixed;inset:0;opacity:0;pointer-events:none;' +
  'background:radial-gradient(circle at 50% 50%, transparent 52%, rgba(145,22,22,0.75) 100%);';
uiRoot.appendChild(dmgVignetteEl);

// Modal overlay (Menu / Upgrade Choice / Death)
const modalOverlay = document.createElement('div');
modalOverlay.style.cssText =
  'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;' +
  'background:rgba(9,12,18,0.78);backdrop-filter:blur(3px);pointer-events:auto;z-index:40;';
const modalBox = document.createElement('div');
modalBox.style.cssText =
  'width:min(680px,90vw);padding:26px 28px;border-radius:6px;' +
  'background:rgba(17,22,30,0.96);border:1px solid rgba(226,189,114,0.38);' +
  'box-shadow:0 20px 55px rgba(0,0,0,0.7);text-align:center;';
modalOverlay.appendChild(modalBox);
uiRoot.appendChild(modalOverlay);

// ============================================================================
// RUN STATE & PROGRESSION
// ============================================================================
let state: RunState = 'MENU';
let runTime = 0;
let kills = 0;
let level = 1;
let xp = 0;
let xpNext = 110;
let monolithsClaimed = 0;
let spawnTimer = 1.2;
let hitstopTimer = 0;
let bannerTimer = 0;
let dmgFlash = 0;
let upgradeChoices: UpgradeDef[] = [];

// Camera smooth follow & directional recoil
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

function refreshUpgradeChips(): void {
  upgradeChipsEl.replaceChildren();
  for (const [id, rank] of Object.entries(player.upgrades)) {
    if (!rank) continue;
    const def = UPGRADE_POOL.find((u) => u.id === id);
    if (!def) continue;
    const chip = document.createElement('span');
    chip.textContent = `${def.name} ${rank}`;
    chip.style.cssText =
      'padding:2px 7px;border-radius:3px;font-size:9px;letter-spacing:0.06em;' +
      'background:rgba(16,22,30,0.88);border:1px solid rgba(226,189,114,0.4);color:#edd8ad;';
    upgradeChipsEl.appendChild(chip);
  }
}

function showMenuModal(): void {
  state = 'MENU';
  modalOverlay.style.display = 'flex';
  modalBox.innerHTML = '';
  const title = document.createElement('div');
  title.textContent = 'VILNIUS // BEGALINIS TYRINĖJIMAS';
  title.style.cssText = 'font-size:20px;font-weight:700;letter-spacing:0.16em;color:#f0dcb4;margin-bottom:8px;';
  const sub = document.createElement('div');
  sub.textContent =
    'Begalinis procedūrinis pasaulis · Sunki fizinė kova · Sėlintojai, Sunkiasvoriai, Nestabilūs ir Monolitų sargai.';
  sub.style.cssText = 'font-size:12px;line-height:1.55;color:#9eb0c2;margin-bottom:20px;';
  const btn = document.createElement('button');
  btn.textContent = 'PRADĖTI EKSPEDICIJĄ';
  btn.style.cssText =
    'padding:11px 28px;font-family:inherit;font-size:13px;font-weight:700;letter-spacing:0.12em;' +
    'background:#d9a44b;color:#12161d;border:none;border-radius:4px;cursor:pointer;';
  btn.addEventListener('click', startNewRun);
  modalBox.append(title, sub, btn);
}

function showDeathModal(): void {
  state = 'DEAD';
  leftMouseDown = false;
  keys.clear();
  modalOverlay.style.display = 'flex';
  modalBox.innerHTML = '';
  const title = document.createElement('div');
  title.textContent = 'KRITAI';
  title.style.cssText = 'font-size:22px;font-weight:700;letter-spacing:0.18em;color:#d95454;margin-bottom:8px;';
  const mins = Math.floor(runTime / 60);
  const secs = Math.floor(runTime % 60);
  const stats = document.createElement('div');
  stats.textContent = `LAIKAS: ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} · NUKAUTA: ${kills} · LYGIAI: ${level} · MONOLITAI: ${monolithsClaimed}`;
  stats.style.cssText = 'font-size:12px;color:#b8c6d4;margin-bottom:20px;letter-spacing:0.06em;';
  const btn = document.createElement('button');
  btn.textContent = 'BANDYTI DAR KARTĄ (NAUJAS PASAULIS)';
  btn.style.cssText =
    'padding:11px 24px;font-family:inherit;font-size:12px;font-weight:700;letter-spacing:0.1em;' +
    'background:#d9a44b;color:#12161d;border:none;border-radius:4px;cursor:pointer;';
  btn.addEventListener('click', startNewRun);
  modalBox.append(title, stats, btn);
}

function openUpgradeModal(headerText: string): void {
  const choices = player.rollUpgrades(3);
  if (choices.length === 0) {
    player.hp = Math.min(player.maxHp, player.hp + 40);
    showBanner('MAKSIMALI GALIA · +40 HP', 2.2);
    return;
  }
  upgradeChoices = choices;
  state = 'UPGRADE';
  leftMouseDown = false;
  keys.clear();
  modalOverlay.style.display = 'flex';
  modalBox.innerHTML = '';

  const title = document.createElement('div');
  title.textContent = headerText;
  title.style.cssText = 'font-size:17px;font-weight:700;letter-spacing:0.14em;color:#f0dcb4;margin-bottom:4px;';
  const sub = document.createElement('div');
  sub.textContent = 'Pasirink pele arba [1] [2] [3]';
  sub.style.cssText = 'font-size:11px;color:#8fa2b6;margin-bottom:16px;';

  const grid = document.createElement('div');
  grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;';

  choices.forEach((u, idx) => {
    const nextR = player.getRank(u.id) + 1;
    const card = document.createElement('button');
    card.style.cssText =
      'text-align:left;padding:14px;border-radius:5px;cursor:pointer;font-family:inherit;' +
      'background:rgba(26,33,44,0.95);border:1px solid rgba(180,196,215,0.28);color:#e6edf5;' +
      'transition:border-color 0.12s,transform 0.12s;';
    card.addEventListener('mouseenter', () => {
      card.style.borderColor = '#e2bd72';
      card.style.transform = 'translateY(-2px)';
    });
    card.addEventListener('mouseleave', () => {
      card.style.borderColor = 'rgba(180,196,215,0.28)';
      card.style.transform = 'translateY(0)';
    });
    const top = document.createElement('div');
    top.style.cssText = 'display:flex;justify-content:space-between;font-size:10px;color:#e2bd72;margin-bottom:6px;';
    top.innerHTML = `<span>[${idx + 1}] ${u.tag}</span><span>${nextR}/${u.maxRank}</span>`;
    const name = document.createElement('div');
    name.textContent = u.name;
    name.style.cssText = 'font-size:13px;font-weight:700;margin-bottom:7px;color:#ffffff;';
    const desc = document.createElement('div');
    desc.textContent = u.desc(nextR);
    desc.style.cssText = 'font-size:11px;line-height:1.45;color:#b8c7d6;';
    card.append(top, name, desc);
    card.addEventListener('click', () => pickUpgrade(idx));
    grid.appendChild(card);
  });

  modalBox.append(title, sub, grid);
}

function pickUpgrade(idx: number): void {
  if (state !== 'UPGRADE') return;
  const u = upgradeChoices[idx];
  if (!u) return;
  player.applyUpgrade(u.id);
  refreshUpgradeChips();
  fx.spawnShockRing(player.x, player.z, 3.0, 0xe8d0a0, 0.3);
  modalOverlay.style.display = 'none';
  state = 'PLAYING';
  showBanner(u.name, 2.0);
}

function startNewRun(): void {
  worldSeed = ((worldSeed * 1664525 + 1013904223) >>> 0) || 1337;
  world.reset(worldSeed);
  fx.clear();
  enemies.clear();
  clearXp();
  player.reset();
  world.update(0, 0, 0);

  runTime = 0;
  kills = 0;
  level = 1;
  xp = 0;
  xpNext = 110;
  monolithsClaimed = 0;
  spawnTimer = 1.6;
  hitstopTimer = 0;
  dmgFlash = 0;
  camFocusX = 0;
  camFocusZ = 0;
  kickX = 0;
  kickZ = 0;
  kickVx = 0;
  kickVz = 0;
  refreshUpgradeChips();

  modalOverlay.style.display = 'none';
  state = 'PLAYING';
  showBanner('TYRINĖK TOLYN · IEŠKOK MONOLITŲ', 3.2);
}

// ============================================================================
// INPUT
// ============================================================================
const keys = new Set<string>();
let mouseX = window.innerWidth * 0.55;
let mouseY = window.innerHeight * 0.45;
let leftMouseDown = false;
const raycaster = new THREE.Raycaster();
const aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.1);
const ndcVec = new THREE.Vector2();
const aimHit = new THREE.Vector3();
const aimWorld = { x: 0, z: 5 };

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
});
window.addEventListener('pointerup', (e) => {
  if (e.button === 0) leftMouseDown = false;
});
window.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('wheel', (e) => {
  if (state !== 'PLAYING') return;
  if (Math.abs(e.deltaY) > 4) {
    player.switchWeapon(player.weapon === 'shotgun' ? 'rifle' : 'shotgun');
  }
});

window.addEventListener('keydown', (e) => {
  const code = e.code;
  if (state === 'UPGRADE') {
    if (code === 'Digit1' && !e.repeat) pickUpgrade(0);
    else if (code === 'Digit2' && !e.repeat) pickUpgrade(1);
    else if (code === 'Digit3' && !e.repeat) pickUpgrade(2);
    return;
  }
  if (state === 'DEAD' && (code === 'Space' || code === 'KeyR') && !e.repeat) {
    startNewRun();
    return;
  }
  if (state !== 'PLAYING') return;

  if (code === 'Space') {
    e.preventDefault();
    const mv = getMoveInput();
    player.triggerDash(mv.moveX, mv.moveZ, fx);
    return;
  }
  if ((code === 'KeyF' || code === 'ShiftLeft' || code === 'ShiftRight') && !e.repeat) {
    if (player.shoveCooldown <= 0) {
      player.shoveCooldown = 0.85;
      player.shoveAnim = 0.22;
      const dx = Math.sin(player.yaw);
      const dz = Math.cos(player.yaw);
      fx.spawnSparks(player.x + dx * 1.1, 1.0, player.z + dz * 1.1, dx, dz, 8, 0xd8dfe6, 6.2, 1.0);
      addKick(dx, dz, 0.25);
      const hits = enemies.applyShove(player, fx, combatCbs);
      if (hits > 0) hitstopTimer = Math.max(hitstopTimer, 0.032);
    }
    return;
  }
  if (code === 'KeyE' && !e.repeat) {
    // 1. Check nearby unclaimed Monolith
    const monolith = findNearestMonolith(3.4);
    if (monolith) {
      world.claimMonolith(monolith);
      monolithsClaimed++;
      player.hp = Math.min(player.maxHp, player.hp + 25);
      fx.spawnShockRing(monolith.x, monolith.z, 4.2, 0xf0b254, 0.35);
      openUpgradeModal('MONOLITO RELIKVIJA · PASIRINK');
      return;
    }
    // 2. Execute staggered enemy
    const target = enemies.findStaggeredTarget(player.x, player.z, 3.8);
    if (target) {
      executeFinisher(target);
      return;
    }
  }
  if (code === 'Digit1') player.switchWeapon('shotgun');
  else if (code === 'Digit2') player.switchWeapon('rifle');
  else if (code === 'KeyQ') player.switchWeapon(player.weapon === 'shotgun' ? 'rifle' : 'shotgun');
  else if (code === 'KeyT' && !e.repeat) {
    player.autoFire = !player.autoFire;
    showBanner(player.autoFire ? 'AUTO-FIRE ĮJUNGTA [T]' : 'AUTO-FIRE IŠJUNGTA [T]', 1.6);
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
  // Align WASD to isometric camera (-11.2, 13.4)
  const len = Math.hypot(CAM_OFF_X, CAM_OFF_Z);
  const bx = CAM_OFF_X / len;
  const bz = CAM_OFF_Z / len;
  return {
    moveX: right * bz - up * bx,
    moveZ: -right * bx - up * bz
  };
}

function addKick(dirX: number, dirZ: number, strength: number): void {
  kickVx += dirX * strength * 22;
  kickVz += dirZ * strength * 22;
}

// ============================================================================
// COMBAT ACTIONS (DRY BALLISTICS, FINISHER, SPAWN DIRECTOR)
// ============================================================================
const combatCbs: CombatEventCallbacks = {
  onPlayerDamaged: (dmg, dirX, dirZ) => {
    if (state !== 'PLAYING' || player.dashIframe > 0) return;
    const resolveRank = player.getRank('iron_resolve');
    const effDmg = Math.max(4, Math.round(dmg * (1 - resolveRank * 0.1)));
    player.hp = Math.max(0, player.hp - effDmg);
    player.hitFlashTimer = 0.14;
    dmgFlash = Math.min(0.9, dmgFlash + 0.55);
    addKick(dirX, dirZ, 0.42);
    fx.spawnSparks(player.x, 1.0, player.z, -dirX, -dirZ, 7, 0xb8242a, 5.2, 0.95);
    if (player.hp <= 0) showDeathModal();
  },
  onEnemyKilled: (enemy, wasFinisher) => {
    kills++;
    const xpAmt =
      enemy.kind === 'horror' ? 75 : enemy.kind === 'brute' ? 38 : enemy.kind === 'volatile' ? 20 : 14;
    spawnXp(enemy.x, enemy.z, xpAmt);
    if (enemy.kind === 'horror') {
      spawnXp(enemy.x + 0.6, enemy.z, 35);
      showBanner('KLAJOJANTIS SIAUBAS NUKAUTAS · MONOLITAS LAISVAS', 3.0);
    }

    // Close-Range Overcharge upgrade trigger
    const ocRank = player.getRank('close_overcharge');
    if (ocRank > 0 && !wasFinisher) {
      const d = Math.hypot(enemy.x - player.x, enemy.z - player.z);
      if (d <= (ocRank >= 2 ? 5.5 : 4.5)) {
        player.overchargeShots = ocRank;
      }
    }
  },
  onHitstop: (sec) => {
    hitstopTimer = Math.max(hitstopTimer, sec);
  },
  onCameraKick: (dirX, dirZ, str) => {
    const l = Math.hypot(dirX, dirZ) || 1;
    addKick(dirX / l, dirZ / l, str);
  }
};

function executeFinisher(target: ArpgEnemy): void {
  const dx = target.x - player.x;
  const dz = target.z - player.z;
  const dist = Math.hypot(dx, dz) || 1;
  const nx = dx / dist;
  const nz = dz / dist;

  // Snap lunge right up to target with i-frames
  const out = { x: player.x, z: player.z };
  world.resolveCircleMove(player.x, player.z, target.x - nx * 0.85, target.z - nz * 0.85, 0.42, out);
  player.x = out.x;
  player.z = out.z;
  player.yaw = Math.atan2(nx, nz);
  player.dashIframe = 0.42;

  const surgeRank = player.getRank('execution_surge');
  const heal = 18 + surgeRank * 10;
  player.hp = Math.min(player.maxHp, player.hp + heal);
  if (surgeRank > 0) player.surgeTimer = 3.5;

  enemies.killEnemy(target, nx, nz, true, fx, combatCbs);
  fx.spawnShockRing(target.x, target.z, 2.8 + surgeRank * 0.5, 0xe8d0a0, 0.25);
  fx.triggerFlash(target.x, 1.15, target.z, 0xffd79e, 6.2, 0.08);
  addKick(nx, nz, 0.48);
  hitstopTimer = 0.06;

  // Push back nearby foes on finisher
  const pushR = 3.2 + surgeRank * 0.6;
  for (const o of enemies.enemies) {
    if (!o.alive) continue;
    const odx = o.x - target.x;
    const odz = o.z - target.z;
    const od = Math.hypot(odx, odz);
    if (od > 0.01 && od <= pushR) {
      o.knockVx += (odx / od) * 9.5;
      o.knockVz += (odz / od) * 9.5;
    }
  }
}

function fireWeapon(): void {
  const isShotgun = player.weapon === 'shotgun';
  const surgeMul = player.surgeTimer > 0 ? 0.82 : 1.0;
  const slugRank = player.getRank('heavy_slug');
  const concRank = player.getRank('wide_concussion');
  const pierceRank = player.getRank('kinetic_piercer');
  const isOvercharged = player.overchargeShots > 0;
  if (isOvercharged) player.overchargeShots--;

  player.fireCooldown = (isShotgun ? 0.56 : 0.19) * surgeMul;
  player.muzzleTimer = 0.045;
  player.recoilKick = isShotgun ? 1.0 : 0.52;

  const muzzle = player.getMuzzleWorld();
  const baseYaw = player.yaw;
  const fwdX = Math.sin(baseYaw);
  const fwdZ = Math.cos(baseYaw);

  fx.triggerFlash(muzzle.x, muzzle.y, muzzle.z, isOvercharged ? 0xffe49c : 0xffd594, isShotgun ? 6.5 : 4.2, 0.05);
  addKick(-fwdX, -fwdZ, isShotgun ? 0.28 : 0.1);

  // Heavy Slug physical self-recoil pushback for tactile kiting!
  if (isShotgun && slugRank > 0) {
    const out = { x: player.x, z: player.z };
    world.resolveCircleMove(player.x, player.z, player.x - fwdX * 0.55, player.z - fwdZ * 0.55, 0.42, out);
    player.x = out.x;
    player.z = out.z;
  }

  const rays: Array<{
    ang: number;
    range: number;
    dmg: number;
    poise: number;
    kb: number;
    pierce: number;
    interrupt: boolean;
    color: number;
  }> = [];

  if (isShotgun && slugRank > 0) {
    rays.push({
      ang: baseYaw,
      range: 20,
      dmg: (slugRank >= 2 ? 120 : 85) * (isOvercharged ? 1.5 : 1.0),
      poise: slugRank >= 2 ? 120 : 75,
      kb: 11.5 * (1 + concRank * 0.35),
      pierce: isOvercharged ? 12 : slugRank >= 2 ? 6 : 4,
      interrupt: true,
      color: 0xf7e3b5
    });
  } else if (isShotgun) {
    const pellets = 6;
    const spread = 0.28 + concRank * 0.05;
    for (let p = 0; p < pellets; p++) {
      const frac = p / (pellets - 1) - 0.5;
      rays.push({
        ang: baseYaw + frac * spread + (Math.random() - 0.5) * 0.04,
        range: 13.5,
        dmg: 14 * (isOvercharged ? 1.4 : 1.0),
        poise: 11 + concRank * 5,
        kb: 3.4 * (1 + concRank * 0.35),
        pierce: isOvercharged ? 8 : 1,
        interrupt: concRank > 0,
        color: isOvercharged ? 0xffe49c : 0xf2e4c2
      });
    }
  } else {
    rays.push({
      ang: baseYaw + (Math.random() - 0.5) * 0.025,
      range: 24,
      dmg: 26 * (isOvercharged ? 1.5 : 1.0),
      poise: 18 * (1 + pierceRank * 0.45),
      kb: 3.2,
      pierce: isOvercharged ? 10 : 2 + pierceRank * 2,
      interrupt: false,
      color: isOvercharged ? 0xffe49c : 0xdde5ee
    });
  }

  let anyKilled = false;
  let anyStaggered = false;

  for (const r of rays) {
    const dx = Math.sin(r.ang);
    const dz = Math.cos(r.ang);
    const wallHit = world.raycastWalls(player.x, player.z, dx, dz, r.range);
    const maxD = wallHit ? wallHit.dist : r.range;

    // Gather all enemies intersected along ray sorted by distance
    const hits: Array<{ e: ArpgEnemy; d: number }> = [];
    for (let i = 0; i < enemies.enemies.length; i++) {
      const e = enemies.enemies[i];
      if (!e.alive) continue;
      const fxE = e.x - player.x;
      const fzE = e.z - player.z;
      const proj = fxE * dx + fzE * dz;
      if (proj < 0 || proj > maxD) continue;
      const perpSq = fxE * fxE + fzE * fzE - proj * proj;
      const hr = e.radius + 0.16;
      if (perpSq <= hr * hr) {
        hits.push({ e, d: proj });
      }
    }
    hits.sort((a, b) => a.d - b.d);

    let endX = wallHit ? wallHit.x : player.x + dx * maxD;
    let endZ = wallHit ? wallHit.z : player.z + dz * maxD;
    const hitLimit = Math.min(r.pierce, hits.length);

    for (let h = 0; h < hitLimit; h++) {
      const target = hits[h];
      const out = enemies.applyDamage(
        target.e,
        r.dmg,
        r.poise,
        dx,
        dz,
        r.kb,
        fx,
        combatCbs,
        r.interrupt
      );
      if (out.killed) anyKilled = true;
      if (out.staggered) anyStaggered = true;
      if (h === r.pierce - 1) {
        endX = player.x + dx * target.d;
        endZ = player.z + dz * target.d;
      }
    }

    if (wallHit && hitLimit < r.pierce) {
      fx.spawnSparks(wallHit.x, 1.05, wallHit.z, -dx, -dz, 3, 0xb8bec6, 3.8, 0.7);
    }

    fx.spawnTracer(muzzle.x, muzzle.y, muzzle.z, endX, 1.08, endZ, r.color);
  }

  if (anyKilled || anyStaggered) {
    hitstopTimer = Math.max(hitstopTimer, isShotgun ? 0.028 : 0.016);
  }
}

function findNearestMonolith(maxDist: number): WorldMonolith | null {
  const list = world.getActiveMonoliths();
  let best: WorldMonolith | null = null;
  let bestD = maxDist * maxDist;
  for (const m of list) {
    if (m.claimed) continue;
    const dSq = (m.x - player.x) ** 2 + (m.z - player.z) ** 2;
    if (dSq < bestD) {
      bestD = dSq;
      best = m;
    }
  }
  return best;
}

function stepExplorationDirector(dt: number): void {
  // 1. Spawn Wandering Horror guardians when player approaches an untouched Monolith
  const monoliths = world.getActiveMonoliths();
  for (const m of monoliths) {
    if (m.claimed || m.guardianSpawned) continue;
    const d = Math.hypot(m.x - player.x, m.z - player.z);
    if (d <= 22.0) {
      m.guardianSpawned = true;
      const diff = 1 + runTime / 240;
      enemies.spawn('horror', m.x + 2.2, m.z + 2.2, diff, m.id);
      enemies.spawn('stalker', m.x - 2.4, m.z - 1.5, diff, null);
      showBanner('KLAJOJANTIS SIAUBAS SAUGO MONOLITĄ', 2.8);
    }
  }

  // 2. Clean, readable pack spawns ahead/around player (4..14 living enemies max)
  spawnTimer -= dt;
  const living = enemies.getLivingCount();
  const targetMax = Math.min(14, 4 + Math.floor(runTime / 24));
  if (spawnTimer <= 0 && living < targetMax) {
    const diff = 1 + runTime / 220;
    const packSize = runTime < 25 ? 2 : Math.min(4, 2 + Math.floor(runTime / 60));
    // Bias spawn slightly toward movement direction so running forward discovers new threats
    const moveSpd = Math.hypot(player.vx, player.vz);
    const baseAng =
      moveSpd > 0.8
        ? Math.atan2(player.vx, player.vz) + (Math.random() - 0.5) * 1.9
        : Math.random() * Math.PI * 2;
    const dist = 21 + Math.random() * 5;
    const anchorX = player.x + Math.sin(baseAng) * dist;
    const anchorZ = player.z + Math.cos(baseAng) * dist;

    for (let k = 0; k < packSize; k++) {
      const sx = anchorX + (Math.random() - 0.5) * 4.2;
      const sz = anchorZ + (Math.random() - 0.5) * 4.2;
      if (world.isPointBlocked(sx, sz, 0.8)) continue;
      const r = Math.random();
      let kind: EnemyKind = 'stalker';
      if (runTime > 40 && r < 0.2) kind = 'brute';
      else if (runTime > 18 && r < 0.48) kind = 'volatile';
      enemies.spawn(kind, sx, sz, diff);
    }
    spawnTimer = Math.max(3.0, 5.2 - runTime / 140);
  }
}

function updateXpShards(dt: number): void {
  let c = 0;
  const magR = 4.6;
  for (let i = 0; i < xpShards.length; i++) {
    const s = xpShards[i];
    if (!s.active) continue;
    s.phase += dt * 4.0;
    const dx = player.x - s.x;
    const dz = player.z - s.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < magR * magR) s.magnet = true;
    if (s.magnet) {
      const d = Math.sqrt(dSq) || 0.001;
      const pull = 12.5;
      s.x += (dx / d) * pull * dt;
      s.z += (dz / d) * pull * dt;
      if (dSq < 0.7 * 0.7) {
        s.active = false;
        xp += s.xp;
        if (xp >= xpNext) {
          xp -= xpNext;
          level++;
          xpNext = Math.round(110 + (level - 1) * 95 + (level - 1) * (level - 1) * 28);
          openUpgradeModal(`LYGIS ${level} · PASIRINK POKYTĮ`);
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

const projVec = new THREE.Vector3();
function updateHud(): void {
  hpLabel.innerHTML = `<span>GYVYBĖS</span><span>${Math.ceil(player.hp)} / ${player.maxHp}</span>`;
  hpFill.style.width = `${Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100)).toFixed(1)}%`;

  const dashFrac = player.dashCooldown <= 0 ? 1 : Math.max(0, 1 - player.dashCooldown / 1.25);
  dashFill.style.width = `${(dashFrac * 100).toFixed(1)}%`;

  const wLabel = player.weapon === 'shotgun' ? '[1] ŠRATINIS' : '[2] AUTOMATAS';
  const ocTag = player.overchargeShots > 0 ? ' · PERKRAUTAS' : '';
  const autoTag = player.autoFire ? ' · AUTO' : '';
  wepRow.textContent = `${wLabel}${ocTag}${autoTag}`;

  const mins = Math.floor(runTime / 60);
  const secs = Math.floor(runTime % 60);
  xpInfoEl.innerHTML = `<span>LVL ${level}</span><span>NUKAUTA: ${kills}</span><span>${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}</span>`;
  xpFill.style.width = `${Math.min(100, (xp / Math.max(1, xpNext)) * 100).toFixed(1)}%`;

  reticleEl.style.display = state === 'PLAYING' ? 'block' : 'none';
  if (state === 'PLAYING') {
    reticleEl.style.left = `${mouseX}px`;
    reticleEl.style.top = `${mouseY}px`;
    reticleEl.style.borderColor = player.overchargeShots > 0 ? '#ffe082' : 'rgba(242,230,200,0.82)';
  }

  // Project [E] prompt for nearest Monolith or Staggered Enemy
  let promptTarget: { x: number; y: number; z: number; text: string } | null = null;
  if (state === 'PLAYING') {
    const mon = findNearestMonolith(3.6);
    if (mon) {
      promptTarget = { x: mon.x, y: 3.6, z: mon.z, text: '[E] PALIESTI MONOLITĄ' };
    } else {
      const stag = enemies.findStaggeredTarget(player.x, player.z, 4.2);
      if (stag) {
        promptTarget = { x: stag.x, y: 2.0, z: stag.z, text: '[E] EGZEKUCIJA' };
      }
    }
  }
  if (promptTarget) {
    projVec.set(promptTarget.x, promptTarget.y, promptTarget.z).project(camera);
    const sx = (projVec.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-projVec.y * 0.5 + 0.5) * window.innerHeight;
    worldPromptEl.textContent = promptTarget.text;
    worldPromptEl.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy - 12)}px, 0) translate(-50%,-100%)`;
    worldPromptEl.style.display = 'block';
  } else {
    worldPromptEl.style.display = 'none';
  }
}

// ============================================================================
// MAIN LOOP
// ============================================================================
let lastTime = performance.now();
showMenuModal();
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
      if ((leftMouseDown || player.autoFire) && player.fireCooldown <= 0) {
        fireWeapon();
      }

      world.update(dt, player.x, player.z);
      stepExplorationDirector(dt);
      enemies.update(dt, player, world, fx, combatCbs);
      updateXpShards(dt);
      fx.update(dt);
    }
  } else {
    fx.update(dt);
  }

  // Smooth isometric camera with subtle aim lead & directional kick
  const aimDx = aimWorld.x - player.x;
  const aimDz = aimWorld.z - player.z;
  const aimDist = Math.hypot(aimDx, aimDz);
  const lead = state === 'PLAYING' && aimDist > 0.3 ? Math.min(2.2, aimDist * 0.16) : 0;
  const desiredX = player.x + (aimDist > 0.3 ? (aimDx / aimDist) * lead : 0);
  const desiredZ = player.z + (aimDist > 0.3 ? (aimDz / aimDist) * lead : 0);

  const alpha = 1 - Math.exp(-dt * 7.5);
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

  // Texel-snap shadow frustum around player so shadows never shimmer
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
