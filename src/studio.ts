import * as THREE from 'three';
import { EnemyManager, EnemyUnit } from './enemies';
import { FxPoolManager } from './particles';
import { PlayerController } from './player';
import { getMaterialTextureSet } from './textures';
import {
  AtmosphereId,
  BossKind,
  DEFAULT_SETTINGS,
  EnemyArchetype,
  EnemySpawn,
  WeaponId
} from './types';

export const STUDIO_STORAGE_KEY = 'vilnius_studio_overrides_v1';

type AssetId =
  | 'player_shotgun'
  | 'player_rifle'
  | 'enemy_trooper'
  | 'enemy_rusher'
  | 'enemy_shield'
  | 'enemy_heavy'
  | 'enemy_grenadier'
  | 'enemy_leader'
  | 'boss_taranas'
  | 'boss_twin_heavy'
  | 'boss_twin_grenadier'
  | 'boss_pirotechnikas'
  | 'boss_budelis'
  | 'prop_sedan'
  | 'prop_van'
  | 'prop_wood_crate'
  | 'prop_barrier'
  | 'prop_sandbag'
  | 'prop_lamp'
  | 'prop_fountain';

type GizmoMode = 'translate' | 'rotate' | 'scale';
type EaseMode = 'smooth' | 'linear' | 'punch' | 'bounce';
type PrimKind = 'box' | 'cylinder' | 'sphere' | 'cone' | 'octahedron' | 'torus';

interface JointPose {
  rx: number;
  ry: number;
  rz: number;
  py: number;
  pz: number;
}

interface KeyframeEntry {
  time: number;
  poses: Record<string, JointPose>;
}

interface PerkDef {
  id: string;
  name: string;
  target: 'player' | 'enemy';
  trigger: string;
  damageMul: number;
  spreadMul: number;
  knockbackMul: number;
  reloadMul: number;
  fireIntervalMul: number;
  moveSpeedMul: number;
  ragdollForceMul: number;
  penetration: number;
  ricochetChance: number;
  staggerSec: number;
}

interface BehaviorRule {
  id: string;
  target: 'enemy' | 'player';
  condition: string;
  subCondition: string;
  action: string;
  restriction: string;
  physicsEffect: string;
  priority: number;
}

interface JointEntry {
  name: string;
  obj: THREE.Object3D;
  baseRot: THREE.Euler;
  basePos: THREE.Vector3;
}

interface MeshEntry {
  id: number;
  name: string;
  mesh: THREE.Mesh;
  parentJointName: string;
  isCustom: boolean;
  primKind?: PrimKind;
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
  baseScale: THREE.Vector3;
  baseColor: number;
  usesLiveTex: boolean;
}

interface SavedPartOverride {
  color: number;
  emissive: number;
  visible: boolean;
  scale: [number, number, number];
  pos: [number, number, number];
  rot: [number, number, number];
  usesLiveTex?: boolean;
}

interface SavedCustomPart {
  name: string;
  parentJoint: string;
  prim: PrimKind;
  color: number;
  emissive: number;
  pos: [number, number, number];
  rot: [number, number, number];
  scale: [number, number, number];
  usesLiveTex?: boolean;
}

interface SavedStudioAsset {
  assetId: string;
  textureDataUrl?: string;
  parts: Record<string, SavedPartOverride>;
  customParts: SavedCustomPart[];
}

interface UndoSnapshot {
  partName: string;
  pos: [number, number, number];
  rot: [number, number, number];
  scale: [number, number, number];
  color: number;
  emissive: number;
  visible: boolean;
}

const ASSET_LIST: Array<{ id: AssetId; label: string; group: string }> = [
  { id: 'player_shotgun', label: 'Player (Shotgun)', group: 'Player' },
  { id: 'player_rifle', label: 'Player (Heavy Rifle)', group: 'Player' },
  { id: 'enemy_trooper', label: 'Trooper', group: 'Enemies' },
  { id: 'enemy_rusher', label: 'Rusher (Dual Blades)', group: 'Enemies' },
  { id: 'enemy_shield', label: 'Riot Shield', group: 'Enemies' },
  { id: 'enemy_heavy', label: 'Heavy Gunner', group: 'Enemies' },
  { id: 'enemy_grenadier', label: 'Grenadier', group: 'Enemies' },
  { id: 'enemy_leader', label: 'Squad Leader', group: 'Enemies' },
  { id: 'boss_taranas', label: 'Boss: Taranas', group: 'Bosses' },
  { id: 'boss_twin_heavy', label: 'Boss: Twin Heavy', group: 'Bosses' },
  { id: 'boss_twin_grenadier', label: 'Boss: Twin Grenadier', group: 'Bosses' },
  { id: 'boss_pirotechnikas', label: 'Boss: Pirotechnikas', group: 'Bosses' },
  { id: 'boss_budelis', label: 'Boss: Rotušės Budelis', group: 'Bosses' },
  { id: 'prop_sedan', label: 'Car: Sedan', group: 'World Props' },
  { id: 'prop_van', label: 'Car: Van', group: 'World Props' },
  { id: 'prop_wood_crate', label: 'Wood Crate Stack', group: 'World Props' },
  { id: 'prop_barrier', label: 'Concrete Barrier', group: 'World Props' },
  { id: 'prop_sandbag', label: 'Sandbag Barricade', group: 'World Props' },
  { id: 'prop_lamp', label: 'Vilnius Streetlamp', group: 'World Props' },
  { id: 'prop_fountain', label: 'Town Hall Fountain', group: 'World Props' }
];

const KITBASH_PREFABS: Array<{
  id: string;
  label: string;
  cat: 'gear' | 'weapon' | 'world';
  prim: PrimKind;
  scale: [number, number, number];
  pos: [number, number, number];
  color: number;
  jointHint: string;
}> = [
  { id: 'kb_pauldron', label: 'Armor Pauldron', cat: 'gear', prim: 'box', scale: [0.22, 0.14, 0.28], pos: [0.34, 0.48, 0], color: 0x5c6652, jointHint: 'torsoGroup' },
  { id: 'kb_chest', label: 'Heavy Chestplate', cat: 'gear', prim: 'box', scale: [0.42, 0.34, 0.14], pos: [0, 0.34, 0.19], color: 0x4b5346, jointHint: 'torsoGroup' },
  { id: 'kb_pouch', label: 'Ammo Pouch', cat: 'gear', prim: 'box', scale: [0.11, 0.14, 0.08], pos: [0.16, 0.12, 0.18], color: 0x856244, jointHint: 'pelvisGroup' },
  { id: 'kb_nvg', label: 'NVG Dual Tubes', cat: 'gear', prim: 'cylinder', scale: [0.05, 0.12, 0.05], pos: [0.06, 0.28, 0.22], color: 0x22262b, jointHint: 'headGroup' },
  { id: 'kb_gasmask', label: 'Gas Mask Filter', cat: 'gear', prim: 'cylinder', scale: [0.08, 0.1, 0.08], pos: [0, 0.12, 0.19], color: 0x2a2f34, jointHint: 'headGroup' },
  { id: 'kb_antenna', label: 'Radio Antenna', cat: 'gear', prim: 'cylinder', scale: [0.02, 0.72, 0.02], pos: [0.22, 0.72, -0.18], color: 0x1e2226, jointHint: 'torsoGroup' },
  { id: 'kb_pack', label: 'Tactical Pack', cat: 'gear', prim: 'box', scale: [0.38, 0.44, 0.22], pos: [0, 0.32, -0.28], color: 0x6b533b, jointHint: 'torsoGroup' },
  { id: 'kb_kneepad', label: 'Knee Pad', cat: 'gear', prim: 'box', scale: [0.13, 0.13, 0.07], pos: [0, 0, 0.09], color: 0x24282c, jointHint: 'leftKneePivot' },
  { id: 'kb_silencer', label: 'Suppressor', cat: 'weapon', prim: 'cylinder', scale: [0.04, 0.26, 0.04], pos: [0, 0.03, 0.78], color: 0x1f2327, jointHint: 'rifleGroup' },
  { id: 'kb_scope', label: 'Red-Dot Optic', cat: 'weapon', prim: 'box', scale: [0.06, 0.07, 0.14], pos: [0, 0.1, 0.06], color: 0x2a3036, jointHint: 'rifleGroup' },
  { id: 'kb_extmag', label: 'Drum Magazine', cat: 'weapon', prim: 'cylinder', scale: [0.11, 0.09, 0.11], pos: [0, -0.12, 0.14], color: 0x25292e, jointHint: 'rifleGroup' },
  { id: 'kb_laser', label: 'PEQ Laser Box', cat: 'weapon', prim: 'box', scale: [0.06, 0.04, 0.12], pos: [0.05, 0.04, 0.34], color: 0x3a3f34, jointHint: 'rifleGroup' },
  { id: 'kb_sandbag', label: 'Sandbag', cat: 'world', prim: 'box', scale: [0.85, 0.24, 0.38], pos: [0, 0.12, 0], color: 0xb39f79, jointHint: 'propRoot' },
  { id: 'kb_plank', label: 'Wood Plank', cat: 'world', prim: 'box', scale: [1.3, 0.08, 0.24], pos: [0, 0.5, 0], color: 0x8f6b45, jointHint: 'propRoot' },
  { id: 'kb_beam', label: 'Steel I-Beam', cat: 'world', prim: 'box', scale: [0.18, 2.2, 0.18], pos: [0, 1.1, 0], color: 0x454d54, jointHint: 'propRoot' },
  { id: 'kb_cone', label: 'Traffic Cone', cat: 'world', prim: 'cone', scale: [0.22, 0.55, 0.22], pos: [0.6, 0.28, 0], color: 0xee6c24, jointHint: 'propRoot' }
];

const MATERIAL_PRESETS: Array<{
  id: string;
  label: string;
  color: number;
  emissive?: number;
  texKind?: string;
  flat?: boolean;
}> = [
  { id: 'mp_olive', label: 'Olive Armor', color: 0x787e5c, texKind: 'armor', flat: true },
  { id: 'mp_camo', label: 'Woodland Camo', color: 0xffffff, texKind: 'camo', flat: true },
  { id: 'mp_ucamo', label: 'Urban Camo', color: 0xffffff, texKind: 'urban_camo', flat: true },
  { id: 'mp_gunmetal', label: 'Scratched Metal', color: 0x434a52, texKind: 'armor', flat: true },
  { id: 'mp_rust', label: 'Rusted Steel', color: 0xffffff, texKind: 'rust', flat: true },
  { id: 'mp_wood', label: 'Wood Crate', color: 0xffffff, texKind: 'wood', flat: true },
  { id: 'mp_concrete', label: 'Wet Concrete', color: 0xffffff, texKind: 'concrete', flat: true },
  { id: 'mp_brick', label: 'Old Town Brick', color: 0xffffff, texKind: 'brick', flat: true },
  { id: 'mp_leather', label: 'Dark Leather', color: 0x2c2420, flat: true },
  { id: 'mp_canvas', label: 'Weathered Pack', color: 0xffffff, texKind: 'canvas', flat: true },
  { id: 'mp_caution', label: 'Caution Stripes', color: 0xffffff, texKind: 'caution', flat: true },
  { id: 'mp_carbon', label: 'Carbon Fiber', color: 0xffffff, texKind: 'carbon', flat: true },
  { id: 'mp_blood', label: 'Dark Wet Blood', color: 0xffffff, texKind: 'blood', flat: true },
  { id: 'mp_visor', label: 'Glowing Visor', color: 0x34a8d4, emissive: 0x1e6c8a, flat: true },
  { id: 'mp_redopt', label: 'Red Optics', color: 0xd92622, emissive: 0x8a1412, flat: true },
  { id: 'mp_warmglow', label: 'Lantern Glow', color: 0xffe09c, emissive: 0xd49b38, flat: false }
];

const TACTICAL_SWATCHES = [
  '#787e5c', '#474c3f', '#a0a682', '#323638', '#856244', '#212427',
  '#8e2c2a', '#d9aa8a', '#646e57', '#a19476', '#464e55', '#d42622',
  '#c8c0b2', '#4b7d8e', '#ff8a24', '#3d090c'
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function applyEase(u: number, mode: EaseMode): number {
  if (mode === 'linear') return u;
  if (mode === 'punch') return 1 - Math.pow(1 - u, 4);
  if (mode === 'bounce') {
    if (u < 0.7) return (u / 0.7) * 1.08;
    return 1.08 - ((u - 0.7) / 0.3) * 0.08;
  }
  return u * u * (3 - 2 * u);
}

function hash2D(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function createPrimitiveGeometry(prim: PrimKind): THREE.BufferGeometry {
  if (prim === 'cylinder') return new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  if (prim === 'sphere') return new THREE.SphereGeometry(0.5, 8, 6);
  if (prim === 'cone') return new THREE.ConeGeometry(0.5, 1, 8);
  if (prim === 'octahedron') return new THREE.OctahedronGeometry(0.5, 0);
  if (prim === 'torus') return new THREE.TorusGeometry(0.4, 0.14, 6, 12);
  return new THREE.BoxGeometry(1, 1, 1);
}

export function launchEngineStudio(onClose?: (saved: boolean) => void): void {
  const studioHost = document.createElement('div');
  studioHost.id = 'vilnius-studio-host';
  studioHost.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#0d1015;color:#dde4ec;font-family:Inter,system-ui,-apple-system,sans-serif;font-size:12px;overflow:hidden;';
  document.body.appendChild(studioHost);
  let studioRunning = true;

  const styleEl = document.createElement('style');
  styleEl.textContent = `
    * { box-sizing: border-box; }
    .st-app { display: grid; grid-template-columns: 245px 1fr 355px; grid-template-rows: 44px 1fr; width: 100vw; height: 100vh; }
    .st-top { grid-column: 1 / -1; background: #141922; border-bottom: 1px solid #263040; display: flex; align-items: center; gap: 7px; padding: 0 10px; overflow-x: auto; }
    .st-brand { font-weight: 800; letter-spacing: 0.05em; color: #f0b85a; font-size: 12px; white-space: nowrap; margin-right: 4px; }
    .st-left { background: #11161f; border-right: 1px solid #232d3c; overflow-y: auto; padding: 8px; display: flex; flex-direction: column; gap: 8px; }
    .st-view { position: relative; background: #0a0e14; overflow: hidden; }
    .st-right { background: #11161f; border-left: 1px solid #232d3c; display: flex; flex-direction: column; overflow: hidden; }
    .st-tabs { display: flex; border-bottom: 1px solid #232d3c; background: #151b26; }
    .st-tab { flex: 1; padding: 8px 2px; text-align: center; cursor: pointer; font-weight: 600; font-size: 10px; color: #8c9bb0; border-bottom: 2px solid transparent; user-select: none; }
    .st-tab.active { color: #f4c167; border-bottom-color: #f4c167; background: #1b2331; }
    .st-panel { flex: 1; overflow-y: auto; padding: 10px; display: none; flex-direction: column; gap: 8px; }
    .st-panel.active { display: flex; }
    .st-sec { background: #171e2a; border: 1px solid #263142; border-radius: 6px; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
    .st-sec-title { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #9db0c9; display: flex; justify-content: space-between; align-items: center; }
    .st-btn { background: #222d3f; color: #e6edf5; border: 1px solid #35455e; border-radius: 4px; padding: 4px 8px; cursor: pointer; font-size: 11px; font-weight: 600; white-space: nowrap; }
    .st-btn:hover { background: #2c3b52; }
    .st-btn.primary { background: #d69330; color: #111; border-color: #e6a947; }
    .st-btn.primary:hover { background: #e8a740; }
    .st-btn.green { background: #256343; color: #e9fff2; border-color: #388e60; }
    .st-btn.green:hover { background: #2f7d55; }
    .st-btn.danger { background: #592428; border-color: #84363c; }
    .st-btn.sm { padding: 3px 6px; font-size: 10px; }
    .st-btn.active { background: #3b5578; border-color: #7ab3ff; color: #fff; }
    .st-row { display: flex; align-items: center; gap: 5px; }
    .st-row > label { flex: 0 0 72px; color: #9eb0c7; font-size: 11px; }
    .st-row > input[type="range"] { flex: 1; accent-color: #e5a33e; min-width: 60px; }
    .st-row > span.val { flex: 0 0 38px; text-align: right; font-family: monospace; font-size: 10px; color: #d6e2f0; }
    .st-select, .st-input { background: #0e131b; color: #e2eaf4; border: 1px solid #2d3b50; border-radius: 4px; padding: 4px 6px; font-size: 11px; width: 100%; }
    .st-tree { max-height: 175px; overflow-y: auto; display: flex; flex-direction: column; gap: 2px; }
    .st-item { padding: 3px 6px; border-radius: 4px; cursor: pointer; font-size: 11px; color: #b9c8db; display: flex; justify-content: space-between; }
    .st-item:hover { background: #1e2838; }
    .st-item.active { background: #2b3c54; color: #ffcf75; font-weight: 600; }
    .st-hud-top { position: absolute; left: 10px; top: 10px; display: flex; gap: 5px; flex-wrap: wrap; z-index: 5; }
    .st-hud-bottom { position: absolute; left: 10px; bottom: 10px; background: rgba(12,16,23,0.85); border: 1px solid #283548; border-radius: 5px; padding: 5px 9px; font-size: 10px; color: #9db0c7; pointer-events: none; }
    .st-toast { position: absolute; right: 12px; bottom: 12px; background: rgba(24,38,54,0.94); border: 1px solid #f0b85a; color: #ffe3ad; border-radius: 5px; padding: 6px 11px; font-size: 11px; font-weight: 600; opacity: 0; transition: opacity 0.2s; pointer-events: none; }
    .st-toast.show { opacity: 1; }
    .st-canvas-wrap { display: flex; justify-content: center; background: #0a0d12; padding: 6px; border-radius: 5px; border: 1px solid #293548; }
    #st-paint-canvas { width: 208px; height: 208px; image-rendering: pixelated; cursor: crosshair; border: 1px solid #44556f; }
    .st-swatches { display: grid; grid-template-columns: repeat(8, 1fr); gap: 3px; }
    .st-swatch { width: 100%; height: 18px; border-radius: 3px; border: 1px solid rgba(255,255,255,0.2); cursor: pointer; }
    .st-grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
    .st-grid3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 4px; }
    .st-kf-list { display: flex; flex-wrap: wrap; gap: 4px; }
    .st-kf-chip { background: #222e42; border: 1px solid #3c4f6e; padding: 3px 6px; border-radius: 4px; font-size: 10px; cursor: pointer; }
    .st-kf-chip.active { background: #d69330; color: #111; border-color: #f4c167; font-weight: 700; }
    .st-card { background: #121822; border: 1px solid #2b384d; border-radius: 5px; padding: 6px; display: flex; flex-direction: column; gap: 4px; }
    .st-modal-bg { position: fixed; inset: 0; background: rgba(6,9,14,0.82); display: none; align-items: center; justify-content: center; z-index: 9999; }
    .st-modal-bg.open { display: flex; }
    .st-modal { width: min(820px, 92vw); max-height: 86vh; background: #131924; border: 1px solid #354763; border-radius: 8px; display: flex; flex-direction: column; overflow: hidden; }
    .st-modal-head { padding: 10px 14px; background: #18202e; border-bottom: 1px solid #2c3a50; display: flex; justify-content: space-between; align-items: center; }
    .st-code { flex: 1; margin: 0; padding: 12px; background: #0a0e15; color: #cfe2f7; font-family: ui-monospace, monospace; font-size: 11px; overflow: auto; white-space: pre; min-height: 360px; }
  `;
  document.head.appendChild(styleEl);

  const app = document.createElement('div');
  app.className = 'st-app';
  app.innerHTML = `
    <div class="st-top">
      <span class="st-brand">VILNIUS STUDIO v2</span>
      <select id="st-asset-select" class="st-select" style="width:180px"></select>
      <select id="st-atmo-select" class="st-select" style="width:112px">
        <option value="night_rain" selected>Night Rain</option>
        <option value="overcast">Overcast</option>
        <option value="autumn">Autumn</option>
        <option value="snow">Snow</option>
        <option value="heatwave">Heatwave</option>
        <option value="heavy_fog">Heavy Fog</option>
      </select>
      <button id="st-btn-undo" class="st-btn sm" title="Ctrl+Z">Undo</button>
      <button id="st-btn-redo" class="st-btn sm" title="Ctrl+Y">Redo</button>
      <button id="st-btn-snap" class="st-btn sm active" title="Toggle Grid Snap (G)">Snap: 0.05</button>
      <button id="st-btn-sym" class="st-btn sm" title="Mirror X (X)">Symmetry X</button>
      <button id="st-btn-spin" class="st-btn sm">Turntable</button>
      <button id="st-btn-wire" class="st-btn sm">Wire</button>
      <div style="flex:1"></div>
      <button id="st-btn-save-test" class="st-btn green">Save &amp; Test in Game</button>
      <button id="st-btn-export" class="st-btn primary">Copy TS Code</button>
      <button id="st-btn-back" class="st-btn">Game</button>
    </div>

    <div class="st-left">
      <div class="st-sec">
        <div class="st-sec-title"><span>Parts / Meshes</span><span id="st-mesh-count">0</span></div>
        <input id="st-mesh-search" class="st-input" placeholder="Filter parts...">
        <div id="st-mesh-tree" class="st-tree"></div>
        <div class="st-grid3">
          <button id="st-btn-dup" class="st-btn sm" title="Ctrl+D">Duplicate</button>
          <button id="st-btn-mir" class="st-btn sm" title="Mirror Clone X">Mirror X</button>
          <button id="st-btn-del" class="st-btn sm danger" title="Del">Delete</button>
        </div>
      </div>

      <div class="st-sec">
        <div class="st-sec-title"><span>Rig Joints (Attach Target)</span><span id="st-joint-count">0</span></div>
        <div id="st-joint-tree" class="st-tree" style="max-height:140px"></div>
      </div>

      <div class="st-sec">
        <div class="st-sec-title"><span>Add Primitives</span></div>
        <div class="st-grid3">
          <button class="st-btn sm" data-add-prim="box">+ Box</button>
          <button class="st-btn sm" data-add-prim="cylinder">+ Cyl</button>
          <button class="st-btn sm" data-add-prim="sphere">+ Sph</button>
          <button class="st-btn sm" data-add-prim="cone">+ Cone</button>
          <button class="st-btn sm" data-add-prim="octahedron">+ Octa</button>
          <button class="st-btn sm" data-add-prim="torus">+ Ring</button>
        </div>
      </div>

      <div class="st-sec">
        <div class="st-sec-title"><span>Quick Actions</span></div>
        <div class="st-grid2">
          <button id="st-btn-proc-model" class="st-btn sm">Random Palette</button>
          <button id="st-btn-clear-save" class="st-btn sm danger">Clear Saved</button>
        </div>
        <button id="st-btn-reset-model" class="st-btn sm danger">Reset Asset</button>
      </div>
    </div>

    <div class="st-view" id="st-viewport">
      <div class="st-hud-top">
        <button id="st-gz-w" class="st-btn sm active" title="Shortcut: W">W: Move</button>
        <button id="st-gz-e" class="st-btn sm" title="Shortcut: E">E: Rotate</button>
        <button id="st-gz-r" class="st-btn sm" title="Shortcut: R">R: Scale</button>
        <span style="width:6px"></span>
        <button class="st-btn sm" data-cam="game" title="Exact In-Game Top-Down Angle">Game Cam</button>
        <button class="st-btn sm" data-cam="front">Front</button>
        <button class="st-btn sm" data-cam="side">Side</button>
        <button class="st-btn sm" data-cam="back">Back</button>
        <button class="st-btn sm" data-cam="head">Head/Gun</button>
      </div>
      <div class="st-hud-bottom">Drag Gizmo Arrows to Edit · W/E/R Mode · Ctrl+D Dup · Ctrl+Z Undo · LMB Orbit · RMB Pan · Wheel Zoom</div>
      <div id="st-toast" class="st-toast">Saved!</div>
    </div>

    <div class="st-right">
      <div class="st-tabs">
        <div class="st-tab active" data-tab="model">Model</div>
        <div class="st-tab" data-tab="kit">Kitbash</div>
        <div class="st-tab" data-tab="tex">Mat/Tex</div>
        <div class="st-tab" data-tab="anim">Anim</div>
        <div class="st-tab" data-tab="fx">FX</div>
        <div class="st-tab" data-tab="logic">AI/Perk</div>
      </div>

      <!-- TAB 1: MODEL & TRANSFORM -->
      <div class="st-panel active" data-panel="model">
        <div class="st-sec">
          <div class="st-sec-title"><span>Selected Part</span><span id="st-sel-name">None</span></div>
          <div class="st-row"><label>Color</label><input id="st-m-color" type="color" value="#787e5c"><label style="flex:0 0 52px">Emissive</label><input id="st-m-emissive" type="color" value="#000000"></div>
          <div class="st-row">
            <label>Visible</label><input id="st-m-vis" type="checkbox" checked>
            <label style="flex:0 0 55px">FlatShade</label><input id="st-m-flat" type="checkbox" checked>
          </div>
          <div class="st-grid2">
            <button id="st-mat-copy" class="st-btn sm">Copy Material</button>
            <button id="st-mat-paste" class="st-btn sm">Paste Material</button>
          </div>
        </div>
        <div class="st-sec">
          <div class="st-sec-title"><span>Scale (R)</span></div>
          <div class="st-row"><label>Scale X</label><input id="st-m-sx" type="range" min="0.05" max="3" step="0.05" value="1"><span class="val" id="st-v-sx">1.00</span></div>
          <div class="st-row"><label>Scale Y</label><input id="st-m-sy" type="range" min="0.05" max="3" step="0.05" value="1"><span class="val" id="st-v-sy">1.00</span></div>
          <div class="st-row"><label>Scale Z</label><input id="st-m-sz" type="range" min="0.05" max="3" step="0.05" value="1"><span class="val" id="st-v-sz">1.00</span></div>
        </div>
        <div class="st-sec">
          <div class="st-sec-title"><span>Position (W)</span></div>
          <div class="st-row"><label>Pos X</label><input id="st-m-px" type="range" min="-2" max="2" step="0.02" value="0"><span class="val" id="st-v-px">0.00</span></div>
          <div class="st-row"><label>Pos Y</label><input id="st-m-py" type="range" min="-2" max="2" step="0.02" value="0"><span class="val" id="st-v-py">0.00</span></div>
          <div class="st-row"><label>Pos Z</label><input id="st-m-pz" type="range" min="-2" max="2" step="0.02" value="0"><span class="val" id="st-v-pz">0.00</span></div>
        </div>
        <div class="st-sec">
          <div class="st-sec-title"><span>Rotation (E)</span></div>
          <div class="st-row"><label>Rot X</label><input id="st-m-rx" type="range" min="-3.14" max="3.14" step="0.05" value="0"><span class="val" id="st-v-rx">0.00</span></div>
          <div class="st-row"><label>Rot Y</label><input id="st-m-ry" type="range" min="-3.14" max="3.14" step="0.05" value="0"><span class="val" id="st-v-ry">0.00</span></div>
          <div class="st-row"><label>Rot Z</label><input id="st-m-rz" type="range" min="-3.14" max="3.14" step="0.05" value="0"><span class="val" id="st-v-rz">0.00</span></div>
        </div>
      </div>

      <!-- TAB 2: KITBASH LIBRARY -->
      <div class="st-panel" data-panel="kit">
        <div class="st-sec">
          <div class="st-sec-title"><span>Tactical Gear (Auto-Attaches to Rig)</span></div>
          <div id="st-kb-gear" class="st-grid2"></div>
        </div>
        <div class="st-sec">
          <div class="st-sec-title"><span>Weapon Attachments</span></div>
          <div id="st-kb-weapon" class="st-grid2"></div>
        </div>
        <div class="st-sec">
          <div class="st-sec-title"><span>World / Cover Structures</span></div>
          <div id="st-kb-world" class="st-grid2"></div>
        </div>
      </div>

      <!-- TAB 3: MATERIALS & LIVE TEXTURE PAINTER -->
      <div class="st-panel" data-panel="tex">
        <div class="st-sec">
          <div class="st-sec-title"><span>1-Click Realistic Material Presets</span></div>
          <div id="st-mat-presets" class="st-grid2"></div>
        </div>
        <div class="st-sec">
          <div class="st-sec-title"><span>Live 32x32 Pixel Painter</span><button id="st-tex-weather" class="st-btn sm">+ Dirt &amp; Scratches</button></div>
          <div class="st-canvas-wrap">
            <canvas id="st-paint-canvas" width="32" height="32"></canvas>
          </div>
          <div class="st-row">
            <input id="st-p-color" type="color" value="#787e5c" style="width:32px;height:22px;">
            <label style="flex:0 0 32px">Size</label>
            <input id="st-p-bsize" type="range" min="1" max="5" step="1" value="1">
            <label style="flex:0 0 42px">MirX</label>
            <input id="st-p-mirror" type="checkbox" checked>
            <button id="st-tex-fill" class="st-btn sm">Fill</button>
          </div>
          <div id="st-swatches" class="st-swatches"></div>
          <div class="st-grid2">
            <button id="st-tex-apply" class="st-btn primary">Apply to Selected</button>
            <button id="st-tex-apply-all" class="st-btn">Apply to All</button>
          </div>
        </div>
      </div>

      <!-- TAB 4: ANIMATION -->
      <div class="st-panel" data-panel="anim">
        <div class="st-sec">
          <div class="st-grid2">
            <button id="st-mode-kf" class="st-btn primary">Keyframe Timeline</button>
            <button id="st-mode-proc" class="st-btn">Live Proc Sliders</button>
          </div>
        </div>

        <div id="st-anim-kf-box" style="display:flex;flex-direction:column;gap:8px;">
          <div class="st-sec">
            <div class="st-sec-title"><span>Timeline</span><span id="st-time-val">0.00s / 1.20s</span></div>
            <div class="st-row">
              <button id="st-kf-play" class="st-btn primary">Play</button>
              <input id="st-kf-scrub" type="range" min="0" max="1.2" step="0.02" value="0">
            </div>
            <div class="st-row">
              <label>Duration</label><input id="st-kf-dur" type="range" min="0.3" max="3.0" step="0.1" value="1.2"><span class="val" id="st-v-dur">1.2s</span>
            </div>
            <div class="st-row">
              <label>Easing</label>
              <select id="st-kf-ease" class="st-select">
                <option value="smooth">Smooth (Ease In-Out)</option>
                <option value="punch">Snap / Punch (Fast Start)</option>
                <option value="bounce">Heavy Bounce</option>
                <option value="linear">Linear</option>
              </select>
            </div>
            <div class="st-grid3">
              <button id="st-kf-add" class="st-btn sm">+ Keyframe</button>
              <button id="st-kf-mirror" class="st-btn sm">Mirror L/R</button>
              <button id="st-kf-del" class="st-btn sm danger">Delete</button>
            </div>
            <div id="st-kf-list" class="st-kf-list"></div>
          </div>

          <div class="st-sec">
            <div class="st-sec-title"><span>Selected Joint</span><span id="st-joint-sel-name">None</span></div>
            <div class="st-row"><label>Rot X</label><input id="st-j-rx" type="range" min="-2.5" max="2.5" step="0.04" value="0"><span class="val" id="st-v-jrx">0.00</span></div>
            <div class="st-row"><label>Rot Y</label><input id="st-j-ry" type="range" min="-2.5" max="2.5" step="0.04" value="0"><span class="val" id="st-v-jry">0.00</span></div>
            <div class="st-row"><label>Rot Z</label><input id="st-j-rz" type="range" min="-2.5" max="2.5" step="0.04" value="0"><span class="val" id="st-v-jrz">0.00</span></div>
            <div class="st-row"><label>Pos Y</label><input id="st-j-py" type="range" min="-0.6" max="0.6" step="0.02" value="0"><span class="val" id="st-v-jpy">0.00</span></div>
            <div class="st-row"><label>Pos Z</label><input id="st-j-pz" type="range" min="-0.5" max="0.5" step="0.02" value="0"><span class="val" id="st-v-jpz">0.00</span></div>
          </div>

          <div class="st-sec">
            <div class="st-sec-title"><span>12 One-Click Procedural Clips</span></div>
            <div class="st-grid3">
              <button class="st-btn sm" data-gen-anim="idle">Combat Idle</button>
              <button class="st-btn sm" data-gen-anim="run">Tactical Run</button>
              <button class="st-btn sm" data-gen-anim="sprint">Sprint Lean</button>
              <button class="st-btn sm" data-gen-anim="crouch">Crouch Walk</button>
              <button class="st-btn sm" data-gen-anim="recoil">Heavy Recoil</button>
              <button class="st-btn sm" data-gen-anim="pump">Shotgun Pump</button>
              <button class="st-btn sm" data-gen-anim="reload">Reload</button>
              <button class="st-btn sm" data-gen-anim="vault">Cover Vault</button>
              <button class="st-btn sm" data-gen-anim="slash">Melee Slash</button>
              <button class="st-btn sm" data-gen-anim="stagger">Hit Stagger</button>
              <button class="st-btn sm" data-gen-anim="limp">Leg Limp</button>
              <button class="st-btn sm" data-gen-anim="crumple">Death Fall</button>
            </div>
          </div>
        </div>

        <div id="st-anim-proc-box" style="display:none;flex-direction:column;gap:8px;">
          <div class="st-sec">
            <div class="st-sec-title"><span>Live Engine Procedural Sliders</span></div>
            <div class="st-row"><label>Speed</label><input id="st-p-spd" type="range" min="0" max="12" step="0.2" value="4.5"><span class="val" id="st-v-pspd">4.50</span></div>
            <div class="st-row"><label>Stride Amp</label><input id="st-p-amp" type="range" min="0" max="1.2" step="0.05" value="0.56"><span class="val" id="st-v-pamp">0.56</span></div>
            <div class="st-row"><label>Crouch</label><input id="st-p-crouch" type="range" min="0" max="1" step="0.05" value="0"><span class="val" id="st-v-pcrouch">0.00</span></div>
            <div class="st-row"><label>Lean Fwd</label><input id="st-p-lean" type="range" min="-0.5" max="0.7" step="0.03" value="0.12"><span class="val" id="st-v-plean">0.12</span></div>
            <div class="st-row"><label>Recoil Kick</label><input id="st-p-rec" type="range" min="0" max="1.2" step="0.05" value="0"><span class="val" id="st-v-prec">0.00</span></div>
            <div class="st-row"><label>Body Bob</label><input id="st-p-bob" type="range" min="0" max="0.15" step="0.005" value="0.044"><span class="val" id="st-v-pbob">0.044</span></div>
          </div>
        </div>
      </div>

      <!-- TAB 5: LIVE FX & PARTICLES SANDBOX -->
      <div class="st-panel" data-panel="fx">
        <div class="st-sec">
          <div class="st-sec-title"><span>Live Particle &amp; Combat FX Sandbox</span><label style="font-size:10px;display:flex;align-items:center;gap:4px;"><input id="st-fx-loop" type="checkbox"> Auto-Loop</label></div>
          <div class="st-grid2">
            <button class="st-btn sm" data-fx="muzzle">Muzzle + Casings</button>
            <button class="st-btn sm" data-fx="steam">Barrel Rain Steam</button>
            <button class="st-btn sm" data-fx="ricochet">Ricochet Sparks</button>
            <button class="st-btn sm" data-fx="concrete">Concrete Impact</button>
            <button class="st-btn sm" data-fx="wood">Wood Splinters</button>
            <button class="st-btn sm" data-fx="glass">Glass Shatter</button>
            <button class="st-btn sm" data-fx="blood">Dark Blood Hit</button>
            <button class="st-btn sm" data-fx="fire">Fire &amp; Smoke</button>
            <button class="st-btn sm" data-fx="explosion">Frag Explosion</button>
            <button class="st-btn sm" data-fx="shockwave">Shockwave Ring</button>
          </div>
          <button id="st-fx-clear" class="st-btn sm danger">Clear Floor Debris / Decals</button>
        </div>
        <div class="st-sec">
          <div class="st-sec-title"><span>Studio Lighting &amp; Weather</span></div>
          <div class="st-row"><label>Key Light</label><input id="st-l-dir" type="range" min="0" max="3" step="0.1" value="1.1"><span class="val" id="st-v-ldir">1.1</span></div>
          <div class="st-row"><label>Ambient</label><input id="st-l-hemi" type="range" min="0" max="2.5" step="0.1" value="0.7"><span class="val" id="st-v-lhemi">0.7</span></div>
          <div class="st-row"><label>Rim Glow</label><input id="st-l-rim" type="range" min="0" max="5" step="0.2" value="2.0"><span class="val" id="st-v-lrim">2.0</span></div>
          <div class="st-row"><label>Rim Color</label><input id="st-l-rimcol" type="color" value="#ffb454"></div>
        </div>
      </div>

      <!-- TAB 6: PERKS & BEHAVIOR AI -->
      <div class="st-panel" data-panel="logic">
        <div class="st-sec">
          <div class="st-sec-title"><span>Perks &amp; Physics Modifiers</span><button id="st-perk-gen" class="st-btn sm primary">Random Gen</button></div>
          <div class="st-row"><label>Name</label><input id="st-pk-name" class="st-input" value="Heavy Breacher"></div>
          <div class="st-grid2">
            <select id="st-pk-target" class="st-select"><option value="player">Player</option><option value="enemy">Enemy</option></select>
            <select id="st-pk-trig" class="st-select">
              <option value="always">Passive</option><option value="on_hit">On Hit</option>
              <option value="on_kill">On Kill</option><option value="on_dash">On Dash</option>
              <option value="on_reload">On Reload</option><option value="low_hp">HP &lt; 35%</option>
            </select>
          </div>
          <div class="st-row"><label>DMG x</label><input id="st-pk-dmg" type="range" min="0.4" max="3" step="0.05" value="1.25"><span class="val" id="st-v-pkdmg">1.25</span></div>
          <div class="st-row"><label>Knockback x</label><input id="st-pk-kb" type="range" min="0.2" max="4" step="0.1" value="1.6"><span class="val" id="st-v-pkkb">1.6</span></div>
          <div class="st-row"><label>Ragdoll x</label><input id="st-pk-rag" type="range" min="0.5" max="3.5" step="0.1" value="1.8"><span class="val" id="st-v-pkrag">1.8</span></div>
          <div class="st-row"><label>Penetration</label><input id="st-pk-pen" type="range" min="0" max="4" step="1" value="1"><span class="val" id="st-v-pkpen">1</span></div>
          <div class="st-row"><label>Ricochet %</label><input id="st-pk-ric" type="range" min="0" max="100" step="5" value="25"><span class="val" id="st-v-pkric">25%</span></div>
          <button id="st-perk-add" class="st-btn sm primary">+ Add Perk</button>
          <div id="st-perk-list" style="display:flex;flex-direction:column;gap:4px;"></div>
        </div>

        <div class="st-sec">
          <div class="st-sec-title"><span>Behavior / AI Rule Mapper</span><button id="st-ai-gen" class="st-btn sm primary">Gen Squad AI</button></div>
          <div class="st-grid2">
            <select id="st-ai-target" class="st-select"><option value="enemy">Enemy AI</option><option value="player">Player</option></select>
            <select id="st-ai-cond" class="st-select">
              <option value="player_reloading">IF Player Reloading</option>
              <option value="hp_below_35">IF HP &lt; 35%</option>
              <option value="grenade_nearby">IF Grenade Near</option>
              <option value="under_suppression">IF Suppressed</option>
              <option value="distance_lt_5m">IF Dist &lt; 5m</option>
              <option value="on_high_ground">IF High Ground</option>
            </select>
          </div>
          <div class="st-grid2">
            <select id="st-ai-act" class="st-select">
              <option value="rush_flank">DO Flank Side</option>
              <option value="retreat_cover">DO Retreat Cover</option>
              <option value="dive_evade">DO Dive Away</option>
              <option value="suppress_fire">DO Suppress Fire</option>
              <option value="vault_push">DO Vault &amp; Push</option>
            </select>
            <select id="st-ai-not" class="st-select">
              <option value="none">NO Restriction</option>
              <option value="do_not_advance">NOT Advance Open</option>
              <option value="do_not_leave_cover">NOT Leave Cover</option>
              <option value="do_not_reload_exposed">NOT Reload Open</option>
            </select>
          </div>
          <button id="st-ai-add" class="st-btn sm primary">+ Add AI Rule</button>
          <div id="st-ai-list" style="display:flex;flex-direction:column;gap:4px;"></div>
        </div>
      </div>
    </div>

    <div id="st-modal-bg" class="st-modal-bg">
      <div class="st-modal">
        <div class="st-modal-head">
          <div class="st-row">
            <strong style="color:#f0b85a">Export TypeScript Code</strong>
            <select id="st-exp-kind" class="st-select" style="width:170px">
              <option value="all">All (Complete Bundle)</option>
              <option value="model">Model + Kitbash TS</option>
              <option value="anim">Animation Clip TS</option>
              <option value="tex">Painted Texture TS</option>
              <option value="perks">Perks &amp; AI Rules TS</option>
            </select>
          </div>
          <div class="st-row">
            <button id="st-exp-copy" class="st-btn primary">Copy to Clipboard</button>
            <button id="st-exp-close" class="st-btn">Close</button>
          </div>
        </div>
        <pre id="st-exp-code" class="st-code"></pre>
      </div>
    </div>
  `;
  studioHost.appendChild(app);

  const toastEl = document.getElementById('st-toast')!;
  let toastTimer = 0;
  const showToast = (msg: string) => {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 1800);
  };

  const closeStudio = (saved: boolean) => {
    studioRunning = false;
    if (activeDisposable) {
      activeDisposable();
      activeDisposable = null;
    }
    studioFx.dispose();
    renderer.dispose();
    studioHost.remove();
    styleEl.remove();
    if (onClose) onClose(saved);
  };

  // =========================================================================
  // CHROMEBOOK-SAFE THREE.JS VIEWPORT + LIVE FX POOL
  // =========================================================================
  const viewport = document.getElementById('st-viewport')!;
  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    alpha: false,
    stencil: false,
    powerPreference: 'default'
  });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  viewport.appendChild(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault());

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x080e16);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  const hemiLight = new THREE.HemisphereLight(0x4c6c94, 0x161e28, 0.7);
  const dirLight = new THREE.DirectionalLight(0xa6c8ed, 1.1);
  dirLight.position.set(5, 9, 6);
  const rimLight = new THREE.PointLight(0xffb454, 2.0, 18);
  rimLight.position.set(-4, 3.5, -4);
  scene.add(hemiLight, dirLight, rimLight);

  const gridHelper = new THREE.GridHelper(12, 24, 0x3a4a62, 0x1c2533);
  scene.add(gridHelper);
  const floorDisk = new THREE.Mesh(
    new THREE.CircleGeometry(3.4, 32),
    new THREE.MeshPhongMaterial({ color: 0x151c24, specular: 0x455c75, shininess: 40 })
  );
  floorDisk.rotation.x = -Math.PI * 0.5;
  floorDisk.position.y = -0.005;
  scene.add(floorDisk);

  const studioFx = new FxPoolManager();
  scene.add(studioFx.group);

  // =========================================================================
  // CUSTOM 3D GIZMO (ZERO EXTERNAL DEPENDENCIES, WORKS ON ALL THREE.JS VERSIONS)
  // =========================================================================
  const gizmoGroup = new THREE.Group();
  gizmoGroup.visible = false;
  gizmoGroup.renderOrder = 999;
  scene.add(gizmoGroup);

  const gizmoHandles: THREE.Mesh[] = [];
  const makeAxisHandle = (axis: 'x' | 'y' | 'z', color: number) => {
    const mat = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.92 });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.65, 6), mat);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.16, 8), mat);
    tip.position.y = 0.38;
    const holder = new THREE.Group();
    shaft.position.y = 0.325;
    shaft.userData.gizmoAxis = axis;
    tip.userData.gizmoAxis = axis;
    shaft.renderOrder = 999;
    tip.renderOrder = 999;
    holder.add(shaft, tip);
    if (axis === 'x') holder.rotation.z = -Math.PI * 0.5;
    else if (axis === 'z') holder.rotation.x = Math.PI * 0.5;
    gizmoHandles.push(shaft, tip);
    gizmoGroup.add(holder);
  };
  makeAxisHandle('x', 0xff4b4b);
  makeAxisHandle('y', 0x4be86b);
  makeAxisHandle('z', 0x4b9eff);

  const selectionBox = new THREE.BoxHelper(new THREE.Object3D(), 0xf4c167);
  selectionBox.visible = false;
  scene.add(selectionBox);

  // Orbit Camera
  let camTheta = 0.55;
  let camPhi = 1.15;
  let camDist = 3.9;
  const camTarget = new THREE.Vector3(0, 1.0, 0);
  let turntableOn = false;

  const updateCamera = () => {
    const sinPhi = Math.sin(camPhi);
    camera.position.set(
      camTarget.x + camDist * sinPhi * Math.sin(camTheta),
      camTarget.y + camDist * Math.cos(camPhi),
      camTarget.z + camDist * sinPhi * Math.cos(camTheta)
    );
    camera.lookAt(camTarget);
  };

  const resize = () => {
    const w = Math.max(1, viewport.clientWidth);
    const h = Math.max(1, viewport.clientHeight);
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = `${w}px`;
    renderer.domElement.style.height = `${h}px`;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();
  updateCamera();

  // =========================================================================
  // CORE STUDIO STATE
  // =========================================================================
  const assetRoot = new THREE.Group();
  scene.add(assetRoot);

  let currentAssetId: AssetId = 'player_shotgun';
  let activeDisposable: (() => void) | null = null;
  let meshes: MeshEntry[] = [];
  let joints: JointEntry[] = [];
  let selectedMesh: MeshEntry | null = null;
  let selectedJoint: JointEntry | null = null;
  let gizmoMode: GizmoMode = 'translate';
  let snapStep = 0.05;
  let symmetryX = false;
  let wireframeOn = false;
  let copiedMat: { color: number; emissive: number; usesLiveTex: boolean } | null = null;
  let undoStack: UndoSnapshot[] = [];
  let redoStack: UndoSnapshot[] = [];

  // Animation
  let animMode: 'keyframe' | 'procedural' = 'keyframe';
  let animPlaying = false;
  let animTime = 0;
  let animDuration = 1.2;
  let easeMode: EaseMode = 'smooth';
  let keyframes: KeyframeEntry[] = [];
  let procTime = 0;
  const procParams = { speed: 4.5, amp: 0.56, crouch: 0, lean: 0.12, recoil: 0, bob: 0.044 };

  // FX loop
  let lastFxKind = 'muzzle';
  let fxLoopAccum = 0;

  // Perks & AI
  const perks: PerkDef[] = [];
  const behaviorRules: BehaviorRule[] = [];

  // Live 32x32 Texture Painter
  const paintCanvas = document.getElementById('st-paint-canvas') as HTMLCanvasElement;
  const paintCtx = paintCanvas.getContext('2d')!;
  paintCtx.imageSmoothingEnabled = false;
  const liveTexture = new THREE.CanvasTexture(paintCanvas);
  liveTexture.magFilter = THREE.NearestFilter;
  liveTexture.minFilter = THREE.NearestFilter;
  liveTexture.generateMipmaps = false;
  liveTexture.colorSpace = THREE.SRGBColorSpace;
  liveTexture.wrapS = THREE.RepeatWrapping;
  liveTexture.wrapT = THREE.RepeatWrapping;

  const paintProceduralTexture = (kind: string) => {
    const seed = Math.floor(Math.random() * 9999);
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const r = hash2D(x, y, seed);
        const r2 = hash2D(Math.floor(x / 3), Math.floor(y / 3), seed + 17);
        let col = '#666b5e';
        if (kind === 'camo') {
          col = r2 < 0.28 ? '#3a4234' : r2 < 0.58 ? '#5c6649' : r2 < 0.82 ? '#787e5c' : '#2b2f28';
          if (r > 0.88) col = '#8c9272';
        } else if (kind === 'urban_camo') {
          col = r2 < 0.3 ? '#2c3238' : r2 < 0.62 ? '#4d565e' : r2 < 0.84 ? '#757e86' : '#1b1f24';
        } else if (kind === 'armor') {
          const lum = 72 + Math.floor(r * 24);
          col = `rgb(${lum},${lum + 5},${lum + 7})`;
          if ((y <= 1 || y >= 30 || x <= 1 || x >= 30) && r > 0.2) col = '#2a3036';
          if (r > 0.94) col = '#c2cdd4';
        } else if (kind === 'wood') {
          const plank = Math.floor(y / 8);
          const lum = 108 + (plank % 2) * 14 + Math.floor(r * 18);
          col = y % 8 === 0 ? '#4d3622' : `rgb(${lum},${Math.floor(lum * 0.76)},${Math.floor(lum * 0.52)})`;
        } else if (kind === 'concrete') {
          const lum = 88 + Math.floor(r * 34);
          col = `rgb(${lum},${lum + 2},${lum + 5})`;
          if (r2 < 0.14) col = '#3c434a';
        } else if (kind === 'brick') {
          const row = Math.floor(y / 6);
          const shift = (row % 2) * 5;
          const mortar = y % 6 === 0 || (x + shift) % 10 === 0;
          col = mortar ? '#5c5852' : r > 0.5 ? '#7c4338' : '#6c382e';
        } else if (kind === 'canvas') {
          const lum = 112 + Math.floor(r * 24);
          col = `rgb(${lum},${Math.floor(lum * 0.78)},${Math.floor(lum * 0.56)})`;
        } else if (kind === 'caution') {
          col = ((x + y) % 8 < 4) ? '#d6a424' : '#1c1f24';
        } else if (kind === 'carbon') {
          col = ((x + y) % 2 === 0) ? '#22262b' : '#32373e';
        } else if (kind === 'rust') {
          col = r2 < 0.35 ? '#6e3a24' : r2 < 0.7 ? '#4a4e52' : '#8c4c2a';
          if (r > 0.88) col = '#2c2f33';
        } else if (kind === 'blood') {
          const dist = Math.hypot(x - 16, y - 16) + r * 6;
          col = dist < 11 ? '#2b0608' : dist < 16 ? '#4a0c10' : '#52575c';
        }
        paintCtx.fillStyle = col;
        paintCtx.fillRect(x, y, 1, 1);
      }
    }
    liveTexture.needsUpdate = true;
  };
  paintProceduralTexture('camo');

  const ensureUniqueMat = (m: THREE.Mesh): THREE.MeshLambertMaterial => {
    const cur = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshLambertMaterial;
    if (!m.userData.studioClonedMat) {
      const cloned = cur.clone();
      m.material = cloned;
      m.userData.studioClonedMat = true;
      return cloned;
    }
    return cur;
  };

  const makeSnapshot = (entry: MeshEntry): UndoSnapshot => {
    const mat = (Array.isArray(entry.mesh.material) ? entry.mesh.material[0] : entry.mesh.material) as THREE.MeshLambertMaterial;
    return {
      partName: entry.name,
      pos: [entry.mesh.position.x, entry.mesh.position.y, entry.mesh.position.z],
      rot: [entry.mesh.rotation.x, entry.mesh.rotation.y, entry.mesh.rotation.z],
      scale: [entry.mesh.scale.x, entry.mesh.scale.y, entry.mesh.scale.z],
      color: mat?.color ? mat.color.getHex() : 0xffffff,
      emissive: mat?.emissive ? mat.emissive.getHex() : 0x000000,
      visible: entry.mesh.visible
    };
  };

  const pushUndo = (entry: MeshEntry | null) => {
    if (!entry) return;
    undoStack.push(makeSnapshot(entry));
    if (undoStack.length > 40) undoStack.shift();
    redoStack = [];
  };

  const applySnapshot = (snap: UndoSnapshot) => {
    const found = meshes.find((m) => m.name === snap.partName);
    if (!found) return;
    found.mesh.position.set(...snap.pos);
    found.mesh.rotation.set(...snap.rot);
    found.mesh.scale.set(...snap.scale);
    found.mesh.visible = snap.visible;
    const mat = ensureUniqueMat(found.mesh);
    if (mat.color) mat.color.setHex(snap.color);
    if (mat.emissive) mat.emissive.setHex(snap.emissive);
    selectMesh(found);
  };

  const doUndo = () => {
    const snap = undoStack.pop();
    if (!snap) return;
    const cur = meshes.find((m) => m.name === snap.partName);
    if (cur) redoStack.push(makeSnapshot(cur));
    applySnapshot(snap);
    showToast('Undo');
  };

  const doRedo = () => {
    const snap = redoStack.pop();
    if (!snap) return;
    const cur = meshes.find((m) => m.name === snap.partName);
    if (cur) undoStack.push(makeSnapshot(cur));
    applySnapshot(snap);
    showToast('Redo');
  };

  // =========================================================================
  // ASSET BUILDER + LOAD SAVED OVERRIDES
  // =========================================================================
  const buildPropGroup = (kind: AssetId): THREE.Group => {
    const g = new THREE.Group();
    const texSet = getMaterialTextureSet();
    const addBox = (
      name: string, w: number, h: number, d: number,
      x: number, y: number, z: number, color: number, map?: THREE.Texture
    ) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshLambertMaterial({ color, map: map ?? null, flatShading: true })
      );
      m.name = name;
      m.position.set(x, y, z);
      g.add(m);
      return m;
    };

    if (kind === 'prop_sedan' || kind === 'prop_van') {
      const isVan = kind === 'prop_van';
      addBox('ChassisLower', 3.8, isVan ? 0.72 : 0.64, 1.75, 0, isVan ? 0.62 : 0.56, 0, isVan ? 0x62707a : 0x566474, texSet.carPaint);
      addBox('ChassisCabin', isVan ? 3.1 : 1.95, isVan ? 0.86 : 0.54, isVan ? 1.64 : 1.5, -0.18, isVan ? 1.38 : 1.12, 0, isVan ? 0x6c7a84 : 0x5d6c7d, texSet.carPaint);
      addBox('Glass', isVan ? 1.1 : 2.02, isVan ? 0.48 : 0.38, isVan ? 1.68 : 1.54, isVan ? 0.88 : -0.18, isVan ? 1.28 : 1.1, 0, 0x283540);
      const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 10);
      wheelGeo.rotateX(Math.PI * 0.5);
      const wMat = new THREE.MeshLambertMaterial({ color: 0x1d2023 });
      [[1.15, 0.32, 0.84], [1.15, 0.32, -0.84], [-1.15, 0.32, 0.84], [-1.15, 0.32, -0.84]].forEach(([wx, wy, wz], idx) => {
        const w = new THREE.Mesh(wheelGeo, wMat);
        w.name = `Wheel_${idx}`;
        w.position.set(wx, wy, wz);
        g.add(w);
      });
      addBox('HeadlightL', 0.08, 0.16, 0.24, 1.92, 0.56, 0.54, 0xfff0be);
      addBox('HeadlightR', 0.08, 0.16, 0.24, 1.92, 0.56, -0.54, 0xfff0be);
    } else if (kind === 'prop_wood_crate') {
      addBox('CrateBottom', 1.2, 0.95, 1.2, 0, 0.475, 0, 0x9b7a52, texSet.woodCrate);
      const top = addBox('CrateTop', 0.86, 0.68, 0.86, 0.05, 1.29, -0.04, 0x8f6f49, texSet.woodCrate);
      top.rotation.y = 0.25;
    } else if (kind === 'prop_barrier') {
      addBox('BarrierBase', 2.4, 0.36, 0.72, 0, 0.18, 0, 0x94999e, texSet.concrete);
      addBox('BarrierMid', 2.4, 0.38, 0.44, 0, 0.55, 0, 0x9ea3a8, texSet.concrete);
      addBox('BarrierTop', 2.4, 0.28, 0.26, 0, 0.88, 0, 0xa8adb2, texSet.concrete);
    } else if (kind === 'prop_sandbag') {
      addBox('RowBottom', 2.1, 0.34, 0.68, 0, 0.17, 0, 0xb39f79, texSet.concrete);
      addBox('RowMid', 1.88, 0.32, 0.6, 0, 0.49, 0, 0xa8946f, texSet.concrete);
      addBox('RowTop', 1.56, 0.28, 0.52, 0, 0.78, 0, 0xbca882, texSet.concrete);
    } else if (kind === 'prop_lamp') {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 4.2, 6), new THREE.MeshLambertMaterial({ color: 0x2a3036 }));
      pole.name = 'LampPole';
      pole.position.set(0, 2.1, 0);
      g.add(pole);
      addBox('LanternBulb', 0.34, 0.44, 0.34, 0, 4.38, 0, 0xffe09c);
    } else if (kind === 'prop_fountain') {
      const stoneMat = new THREE.MeshLambertMaterial({ map: texSet.concrete, color: 0xc2bab0, flatShading: true });
      const waterMat = new THREE.MeshLambertMaterial({ color: 0x4b7d8e, emissive: 0x142830 });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.25, 0.42, 8), stoneMat);
      base.name = 'BasinBase';
      base.position.y = 0.21;
      const water = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 0.14, 8), waterMat);
      water.name = 'BasinWater';
      water.position.y = 0.45;
      const bowl1 = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.55, 0.36, 10), stoneMat);
      bowl1.name = 'LowerBowl';
      bowl1.position.y = 1.15;
      const bowl2 = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.32, 0.24, 10), stoneMat);
      bowl2.name = 'UpperBowl';
      bowl2.position.y = 1.85;
      g.add(base, water, bowl1, bowl2);
    }
    return g;
  };

  const registerCustomMesh = (
    name: string,
    prim: PrimKind,
    parentJoint: JointEntry,
    pos: [number, number, number],
    rot: [number, number, number],
    scale: [number, number, number],
    colorHex: number,
    emissiveHex = 0x000000,
    usesLiveTex = false
  ): MeshEntry => {
    const geo = createPrimitiveGeometry(prim);
    const mat = new THREE.MeshLambertMaterial({
      color: usesLiveTex ? 0xffffff : colorHex,
      emissive: emissiveHex,
      map: usesLiveTex ? liveTexture : null,
      flatShading: true
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    mesh.scale.set(...scale);
    mesh.userData.studioClonedMat = true;
    parentJoint.obj.add(mesh);

    const entry: MeshEntry = {
      id: meshes.length,
      name,
      mesh,
      parentJointName: parentJoint.name,
      isCustom: true,
      primKind: prim,
      basePos: new THREE.Vector3(0, 0, 0),
      baseRot: new THREE.Euler(0, 0, 0),
      baseScale: new THREE.Vector3(1, 1, 1),
      baseColor: colorHex,
      usesLiveTex
    };
    meshes.push(entry);
    return entry;
  };

  const loadAsset = (id: AssetId) => {
    currentAssetId = id;
    if (activeDisposable) {
      activeDisposable();
      activeDisposable = null;
    }
    while (assetRoot.children.length > 0) assetRoot.remove(assetRoot.children[0]);
    meshes = [];
    joints = [];
    selectedMesh = null;
    selectedJoint = null;
    undoStack = [];
    redoStack = [];
    keyframes = [];
    animTime = 0;

    if (id === 'player_shotgun' || id === 'player_rifle') {
      const player = new PlayerController(0, 0, 0, { ...DEFAULT_SETTINGS });
      if (id === 'player_rifle') player.switchWeapon('rifle');
      assetRoot.add(player.root);
      activeDisposable = () => player.dispose();
      const pAny = player as unknown as Record<string, THREE.Object3D>;
      const jointKeys = [
        'pelvisGroup', 'torsoGroup', 'headGroup',
        'leftHipPivot', 'leftKneePivot', 'rightHipPivot', 'rightKneePivot',
        'leftShoulderPivot', 'leftElbowPivot', 'rightShoulderPivot', 'rightElbowPivot',
        'pistolGroup', 'rifleGroup'
      ];
      for (const k of jointKeys) {
        const obj = pAny[k];
        if (obj && obj.isObject3D) {
          joints.push({ name: k, obj, baseRot: obj.rotation.clone(), basePos: obj.position.clone() });
        }
      }
      camTarget.set(0, 1.0, 0);
      camDist = 3.6;
    } else if (id.startsWith('enemy_') || id.startsWith('boss_')) {
      let archetype: EnemyArchetype = 'trooper';
      let weapon: WeaponId = 'rifle';
      let armored = false;
      let bossKind: BossKind | undefined;
      let isSquadLeader = false;
      if (id === 'enemy_rusher') { archetype = 'rusher'; weapon = 'pistol'; }
      else if (id === 'enemy_shield') { archetype = 'shield'; weapon = 'pistol'; }
      else if (id === 'enemy_heavy') { archetype = 'heavy'; weapon = 'rifle'; armored = true; }
      else if (id === 'enemy_grenadier') { archetype = 'grenadier'; weapon = 'rifle'; }
      else if (id === 'enemy_leader') { archetype = 'trooper'; weapon = 'rifle'; isSquadLeader = true; }
      else if (id === 'boss_taranas') { archetype = 'shield'; weapon = 'pistol'; bossKind = 'taranas'; }
      else if (id === 'boss_twin_heavy') { archetype = 'heavy'; weapon = 'rifle'; armored = true; bossKind = 'twin_heavy'; }
      else if (id === 'boss_twin_grenadier') { archetype = 'grenadier'; weapon = 'rifle'; bossKind = 'twin_grenadier'; }
      else if (id === 'boss_pirotechnikas') { archetype = 'grenadier'; weapon = 'rifle'; armored = true; bossKind = 'pirotechnikas'; }
      else if (id === 'boss_budelis') { archetype = 'heavy'; weapon = 'rifle'; armored = true; bossKind = 'budelis'; }

      const spawn: EnemySpawn = {
        x: 0, z: 0, yaw: 0, armored, archetype, weapon, subArea: 'plaza',
        coverX: 0, coverZ: 0, hasCover: false, bossKind, isSquadLeader
      };
      const em = new EnemyManager([spawn]);
      const unit: EnemyUnit | undefined = em.enemies[0];
      assetRoot.add(em.group);
      activeDisposable = () => em.dispose();
      if (unit) {
        const uAny = unit as unknown as Record<string, THREE.Object3D | null>;
        const jointKeys = [
          'bodyPivot', 'pelvisGroup', 'torsoGroup', 'headGroup',
          'leftHipPivot', 'leftKneePivot', 'rightHipPivot', 'rightKneePivot',
          'leftArmGroup', 'leftElbowPivot', 'rightArmGroup', 'rightElbowPivot',
          'gunGroup', 'shieldGroup'
        ];
        for (const k of jointKeys) {
          const obj = uAny[k];
          if (obj && obj.isObject3D) {
            joints.push({ name: k, obj, baseRot: obj.rotation.clone(), basePos: obj.position.clone() });
          }
        }
      }
      camTarget.set(0, id.startsWith('boss_') ? 1.3 : 1.0, 0);
      camDist = id.startsWith('boss_') ? 5.0 : 3.8;
    } else {
      const prop = buildPropGroup(id);
      assetRoot.add(prop);
      joints.push({ name: 'propRoot', obj: prop, baseRot: prop.rotation.clone(), basePos: prop.position.clone() });
      camTarget.set(0, 1.1, 0);
      camDist = id === 'prop_lamp' || id === 'prop_fountain' ? 6.8 : 5.0;
    }

    let mIdx = 0;
    assetRoot.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        if (!mesh.visible) return;
        const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        const colorHex =
          mat && 'color' in mat && (mat as THREE.MeshLambertMaterial).color
            ? (mat as THREE.MeshLambertMaterial).color.getHex()
            : 0xffffff;
        meshes.push({
          id: mIdx,
          name: mesh.name || `Part_${mIdx}`,
          mesh,
          parentJointName: joints[0]?.name || 'root',
          isCustom: false,
          basePos: mesh.position.clone(),
          baseRot: mesh.rotation.clone(),
          baseScale: mesh.scale.clone(),
          baseColor: colorHex,
          usesLiveTex: false
        });
        mIdx++;
      }
    });

    if (meshes.length > 0) selectMesh(meshes[0]);
    if (joints.length > 0) selectJoint(joints[0]);
    generateProceduralClip('idle');
    renderTrees();
    updateCamera();
  };

  // =========================================================================
  // SAVE & TEST IN GAME (LOCALSTORAGE)
  // =========================================================================
  const saveCurrentToLocalStorage = () => {
    const parts: Record<string, SavedPartOverride> = {};
    const customParts: SavedCustomPart[] = [];
    for (const m of meshes) {
      const mat = (Array.isArray(m.mesh.material) ? m.mesh.material[0] : m.mesh.material) as THREE.MeshLambertMaterial;
      const col = mat?.color ? mat.color.getHex() : 0xffffff;
      const emi = mat?.emissive ? mat.emissive.getHex() : 0x000000;
      if (m.isCustom) {
        customParts.push({
          name: m.name,
          parentJoint: m.parentJointName,
          prim: m.primKind ?? 'box',
          color: col,
          emissive: emi,
          pos: [m.mesh.position.x, m.mesh.position.y, m.mesh.position.z],
          rot: [m.mesh.rotation.x, m.mesh.rotation.y, m.mesh.rotation.z],
          scale: [m.mesh.scale.x, m.mesh.scale.y, m.mesh.scale.z],
          usesLiveTex: m.usesLiveTex
        });
      } else {
        parts[m.name] = {
          color: col,
          emissive: emi,
          visible: m.mesh.visible,
          scale: [m.mesh.scale.x, m.mesh.scale.y, m.mesh.scale.z],
          pos: [m.mesh.position.x, m.mesh.position.y, m.mesh.position.z],
          rot: [m.mesh.rotation.x, m.mesh.rotation.y, m.mesh.rotation.z],
          usesLiveTex: m.usesLiveTex
        };
      }
    }
    const payload: SavedStudioAsset = {
      assetId: currentAssetId,
      textureDataUrl: paintCanvas.toDataURL('image/png'),
      parts,
      customParts
    };
    let store: Record<string, SavedStudioAsset> = {};
    try {
      const raw = localStorage.getItem(STUDIO_STORAGE_KEY);
      if (raw) store = JSON.parse(raw);
    } catch { /* ignore */ }
    const key = currentAssetId.startsWith('player_') ? 'player' : currentAssetId;
    store[key] = payload;
    localStorage.setItem(STUDIO_STORAGE_KEY, JSON.stringify(store));
  };

  document.getElementById('st-btn-save-test')!.addEventListener('click', () => {
    saveCurrentToLocalStorage();
    closeStudio(true);
  });

  document.getElementById('st-btn-clear-save')!.addEventListener('click', () => {
    localStorage.removeItem(STUDIO_STORAGE_KEY);
    showToast('Cleared Saved Overrides');
    loadAsset(currentAssetId);
  });

  // =========================================================================
  // UI TREES, SELECTION, GIZMO SYNC
  // =========================================================================
  const assetSelect = document.getElementById('st-asset-select') as HTMLSelectElement;
  for (const a of ASSET_LIST) {
    const opt = document.createElement('option');
    opt.value = a.id;
    opt.textContent = `[${a.group}] ${a.label}`;
    assetSelect.appendChild(opt);
  }
  assetSelect.addEventListener('change', () => loadAsset(assetSelect.value as AssetId));

  const meshTreeEl = document.getElementById('st-mesh-tree')!;
  const jointTreeEl = document.getElementById('st-joint-tree')!;
  const meshSearchEl = document.getElementById('st-mesh-search') as HTMLInputElement;
  meshSearchEl.addEventListener('input', () => renderTrees());

  const renderTrees = () => {
    const q = meshSearchEl.value.trim().toLowerCase();
    document.getElementById('st-mesh-count')!.textContent = String(meshes.length);
    document.getElementById('st-joint-count')!.textContent = String(joints.length);

    meshTreeEl.innerHTML = '';
    for (const m of meshes) {
      if (q && !m.name.toLowerCase().includes(q)) continue;
      const div = document.createElement('div');
      div.className = 'st-item' + (selectedMesh === m ? ' active' : '');
      div.innerHTML = `<span>${m.name}</span><span style="opacity:0.55;font-size:9px">${m.isCustom ? 'NEW' : ''}</span>`;
      div.onclick = () => selectMesh(m);
      meshTreeEl.appendChild(div);
    }

    jointTreeEl.innerHTML = '';
    for (const j of joints) {
      const div = document.createElement('div');
      div.className = 'st-item' + (selectedJoint === j ? ' active' : '');
      div.textContent = j.name;
      div.onclick = () => selectJoint(j);
      jointTreeEl.appendChild(div);
    }
  };

  const syncGizmoToSelection = () => {
    if (!selectedMesh) {
      gizmoGroup.visible = false;
      selectionBox.visible = false;
      return;
    }
    const wp = new THREE.Vector3();
    selectedMesh.mesh.getWorldPosition(wp);
    gizmoGroup.position.copy(wp);
    gizmoGroup.visible = true;
    selectionBox.setFromObject(selectedMesh.mesh);
    selectionBox.visible = true;
  };

  const syncModelInputs = () => {
    if (!selectedMesh) return;
    const m = selectedMesh.mesh;
    document.getElementById('st-sel-name')!.textContent = selectedMesh.name;
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshLambertMaterial;
    if (mat?.color) (document.getElementById('st-m-color') as HTMLInputElement).value = '#' + mat.color.getHexString();
    if (mat?.emissive) (document.getElementById('st-m-emissive') as HTMLInputElement).value = '#' + mat.emissive.getHexString();
    (document.getElementById('st-m-vis') as HTMLInputElement).checked = m.visible;
    (document.getElementById('st-m-flat') as HTMLInputElement).checked = Boolean(mat?.flatShading);

    const setS = (id: string, vid: string, val: number) => {
      (document.getElementById(id) as HTMLInputElement).value = val.toFixed(2);
      document.getElementById(vid)!.textContent = val.toFixed(2);
    };
    setS('st-m-sx', 'st-v-sx', m.scale.x);
    setS('st-m-sy', 'st-v-sy', m.scale.y);
    setS('st-m-sz', 'st-v-sz', m.scale.z);
    setS('st-m-px', 'st-v-px', m.position.x);
    setS('st-m-py', 'st-v-py', m.position.y);
    setS('st-m-pz', 'st-v-pz', m.position.z);
    setS('st-m-rx', 'st-v-rx', m.rotation.x);
    setS('st-m-ry', 'st-v-ry', m.rotation.y);
    setS('st-m-rz', 'st-v-rz', m.rotation.z);
    syncGizmoToSelection();
  };

  const selectMesh = (entry: MeshEntry) => {
    selectedMesh = entry;
    syncModelInputs();
    renderTrees();
  };

  const syncJointInputs = () => {
    if (!selectedJoint) return;
    document.getElementById('st-joint-sel-name')!.textContent = selectedJoint.name;
    const j = selectedJoint;
    const setJ = (id: string, vid: string, val: number) => {
      (document.getElementById(id) as HTMLInputElement).value = val.toFixed(2);
      document.getElementById(vid)!.textContent = val.toFixed(2);
    };
    setJ('st-j-rx', 'st-v-jrx', j.obj.rotation.x - j.baseRot.x);
    setJ('st-j-ry', 'st-v-jry', j.obj.rotation.y - j.baseRot.y);
    setJ('st-j-rz', 'st-v-jrz', j.obj.rotation.z - j.baseRot.z);
    setJ('st-j-py', 'st-v-jpy', j.obj.position.y - j.basePos.y);
    setJ('st-j-pz', 'st-v-jpz', j.obj.position.z - j.basePos.z);
  };

  const selectJoint = (entry: JointEntry) => {
    selectedJoint = entry;
    syncJointInputs();
    renderTrees();
  };

  // Duplicate / Mirror / Delete
  const duplicateSelected = (mirrorX = false) => {
    if (!selectedMesh) return;
    const parentJoint = joints.find((j) => j.name === selectedMesh!.parentJointName) || selectedJoint || joints[0];
    if (!parentJoint) return;
    const m = selectedMesh.mesh;
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshLambertMaterial;
    const col = mat?.color ? mat.color.getHex() : 0x787e5c;
    const emi = mat?.emissive ? mat.emissive.getHex() : 0x000000;
    const pos: [number, number, number] = mirrorX
      ? [-m.position.x, m.position.y, m.position.z]
      : [m.position.x + 0.15, m.position.y, m.position.z];
    const rot: [number, number, number] = mirrorX
      ? [m.rotation.x, -m.rotation.y, -m.rotation.z]
      : [m.rotation.x, m.rotation.y, m.rotation.z];
    const created = registerCustomMesh(
      `${selectedMesh.name}_${mirrorX ? 'Mir' : 'Copy'}_${meshes.length}`,
      selectedMesh.primKind ?? 'box',
      parentJoint,
      pos,
      rot,
      [m.scale.x, m.scale.y, m.scale.z],
      col,
      emi,
      selectedMesh.usesLiveTex
    );
    selectMesh(created);
    showToast(mirrorX ? 'Mirrored X!' : 'Duplicated!');
  };

  const deleteSelected = () => {
    if (!selectedMesh) return;
    pushUndo(selectedMesh);
    if (selectedMesh.isCustom) {
      selectedMesh.mesh.parent?.remove(selectedMesh.mesh);
      meshes = meshes.filter((x) => x !== selectedMesh);
      selectedMesh = meshes[0] ?? null;
      renderTrees();
      syncModelInputs();
      showToast('Deleted Custom Part');
    } else {
      selectedMesh.mesh.visible = false;
      syncModelInputs();
      showToast('Hidden Base Part (Ctrl+Z to restore)');
    }
  };

  document.getElementById('st-btn-dup')!.addEventListener('click', () => duplicateSelected(false));
  document.getElementById('st-btn-mir')!.addEventListener('click', () => duplicateSelected(true));
  document.getElementById('st-btn-del')!.addEventListener('click', deleteSelected);
  document.getElementById('st-btn-undo')!.addEventListener('click', doUndo);
  document.getElementById('st-btn-redo')!.addEventListener('click', doRedo);

  // Add Primitives & Kitbash Prefabs
  document.querySelectorAll<HTMLButtonElement>('[data-add-prim]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const prim = btn.dataset.addPrim as PrimKind;
      const pj = selectedJoint || joints[0];
      if (!pj) return;
      const entry = registerCustomMesh(
        `${prim}_${meshes.length}`,
        prim,
        pj,
        [0, 0.35, 0.25],
        [0, 0, 0],
        [0.25, 0.25, 0.25],
        0x787e5c
      );
      selectMesh(entry);
      showToast(`Added ${prim} to ${pj.name}`);
    });
  });

  const kbGearEl = document.getElementById('st-kb-gear')!;
  const kbWeaponEl = document.getElementById('st-kb-weapon')!;
  const kbWorldEl = document.getElementById('st-kb-world')!;
  for (const kb of KITBASH_PREFABS) {
    const btn = document.createElement('button');
    btn.className = 'st-btn sm';
    btn.textContent = `+ ${kb.label}`;
    btn.onclick = () => {
      const pj = joints.find((j) => j.name === kb.jointHint) || selectedJoint || joints[0];
      if (!pj) return;
      const entry = registerCustomMesh(
        `${kb.id}_${meshes.length}`,
        kb.prim,
        pj,
        kb.pos,
        [0, 0, 0],
        kb.scale,
        kb.color
      );
      if (symmetryX && Math.abs(kb.pos[0]) > 0.02) {
        registerCustomMesh(
          `${kb.id}_Mir_${meshes.length}`,
          kb.prim,
          pj,
          [-kb.pos[0], kb.pos[1], kb.pos[2]],
          [0, 0, 0],
          kb.scale,
          kb.color
        );
      }
      selectMesh(entry);
      showToast(`Attached ${kb.label} -> ${pj.name}`);
    };
    if (kb.cat === 'gear') kbGearEl.appendChild(btn);
    else if (kb.cat === 'weapon') kbWeaponEl.appendChild(btn);
    else kbWorldEl.appendChild(btn);
  }

  // 1-Click Material Presets
  const matPresetsEl = document.getElementById('st-mat-presets')!;
  for (const mp of MATERIAL_PRESETS) {
    const btn = document.createElement('button');
    btn.className = 'st-btn sm';
    btn.textContent = mp.label;
    btn.onclick = () => {
      if (!selectedMesh) return;
      pushUndo(selectedMesh);
      const mat = ensureUniqueMat(selectedMesh.mesh);
      if (mp.texKind) {
        paintProceduralTexture(mp.texKind);
        mat.map = liveTexture;
        selectedMesh.usesLiveTex = true;
      } else {
        mat.map = null;
        selectedMesh.usesLiveTex = false;
      }
      mat.color.setHex(mp.color);
      if (mat.emissive) mat.emissive.setHex(mp.emissive ?? 0x000000);
      mat.flatShading = mp.flat ?? true;
      mat.needsUpdate = true;
      syncModelInputs();
      showToast(`Applied ${mp.label}`);
    };
    matPresetsEl.appendChild(btn);
  }

  // Model sliders & Copy/Paste Material
  const bindModelSlider = (id: string, vid: string, fn: (v: number) => void) => {
    const el = document.getElementById(id) as HTMLInputElement;
    el.addEventListener('pointerdown', () => pushUndo(selectedMesh));
    el.addEventListener('input', () => {
      const v = parseFloat(el.value);
      document.getElementById(vid)!.textContent = v.toFixed(2);
      if (selectedMesh) {
        fn(v);
        syncGizmoToSelection();
      }
    });
  };
  bindModelSlider('st-m-sx', 'st-v-sx', (v) => { selectedMesh!.mesh.scale.x = v; });
  bindModelSlider('st-m-sy', 'st-v-sy', (v) => { selectedMesh!.mesh.scale.y = v; });
  bindModelSlider('st-m-sz', 'st-v-sz', (v) => { selectedMesh!.mesh.scale.z = v; });
  bindModelSlider('st-m-px', 'st-v-px', (v) => { selectedMesh!.mesh.position.x = v; });
  bindModelSlider('st-m-py', 'st-v-py', (v) => { selectedMesh!.mesh.position.y = v; });
  bindModelSlider('st-m-pz', 'st-v-pz', (v) => { selectedMesh!.mesh.position.z = v; });
  bindModelSlider('st-m-rx', 'st-v-rx', (v) => { selectedMesh!.mesh.rotation.x = v; });
  bindModelSlider('st-m-ry', 'st-v-ry', (v) => { selectedMesh!.mesh.rotation.y = v; });
  bindModelSlider('st-m-rz', 'st-v-rz', (v) => { selectedMesh!.mesh.rotation.z = v; });

  (document.getElementById('st-m-color') as HTMLInputElement).addEventListener('input', (ev) => {
    if (!selectedMesh) return;
    ensureUniqueMat(selectedMesh.mesh).color.set((ev.target as HTMLInputElement).value);
  });
  (document.getElementById('st-m-emissive') as HTMLInputElement).addEventListener('input', (ev) => {
    if (!selectedMesh) return;
    const mat = ensureUniqueMat(selectedMesh.mesh);
    if (mat.emissive) mat.emissive.set((ev.target as HTMLInputElement).value);
  });
  (document.getElementById('st-m-vis') as HTMLInputElement).addEventListener('change', (ev) => {
    if (!selectedMesh) return;
    selectedMesh.mesh.visible = (ev.target as HTMLInputElement).checked;
  });
  (document.getElementById('st-m-flat') as HTMLInputElement).addEventListener('change', (ev) => {
    if (!selectedMesh) return;
    const mat = ensureUniqueMat(selectedMesh.mesh);
    mat.flatShading = (ev.target as HTMLInputElement).checked;
    mat.needsUpdate = true;
  });

  document.getElementById('st-mat-copy')!.addEventListener('click', () => {
    if (!selectedMesh) return;
    const mat = (Array.isArray(selectedMesh.mesh.material) ? selectedMesh.mesh.material[0] : selectedMesh.mesh.material) as THREE.MeshLambertMaterial;
    copiedMat = {
      color: mat?.color ? mat.color.getHex() : 0xffffff,
      emissive: mat?.emissive ? mat.emissive.getHex() : 0x000000,
      usesLiveTex: selectedMesh.usesLiveTex
    };
    showToast('Material Copied');
  });
  document.getElementById('st-mat-paste')!.addEventListener('click', () => {
    if (!selectedMesh || !copiedMat) return;
    pushUndo(selectedMesh);
    const mat = ensureUniqueMat(selectedMesh.mesh);
    mat.color.setHex(copiedMat.color);
    if (mat.emissive) mat.emissive.setHex(copiedMat.emissive);
    mat.map = copiedMat.usesLiveTex ? liveTexture : null;
    selectedMesh.usesLiveTex = copiedMat.usesLiveTex;
    mat.needsUpdate = true;
    syncModelInputs();
    showToast('Material Pasted');
  });

  // Top bar toggles
  const setGizmoMode = (mode: GizmoMode) => {
    gizmoMode = mode;
    document.getElementById('st-gz-w')!.classList.toggle('active', mode === 'translate');
    document.getElementById('st-gz-e')!.classList.toggle('active', mode === 'rotate');
    document.getElementById('st-gz-r')!.classList.toggle('active', mode === 'scale');
  };
  document.getElementById('st-gz-w')!.addEventListener('click', () => setGizmoMode('translate'));
  document.getElementById('st-gz-e')!.addEventListener('click', () => setGizmoMode('rotate'));
  document.getElementById('st-gz-r')!.addEventListener('click', () => setGizmoMode('scale'));

  const snapBtn = document.getElementById('st-btn-snap')!;
  snapBtn.addEventListener('click', () => {
    snapStep = snapStep === 0.05 ? 0.1 : snapStep === 0.1 ? 0 : 0.05;
    snapBtn.textContent = snapStep > 0 ? `Snap: ${snapStep}` : 'Snap: OFF';
    snapBtn.classList.toggle('active', snapStep > 0);
  });

  const symBtn = document.getElementById('st-btn-sym')!;
  symBtn.addEventListener('click', () => {
    symmetryX = !symmetryX;
    symBtn.classList.toggle('active', symmetryX);
  });

  const spinBtn = document.getElementById('st-btn-spin')!;
  spinBtn.addEventListener('click', () => {
    turntableOn = !turntableOn;
    spinBtn.classList.toggle('active', turntableOn);
  });

  document.getElementById('st-btn-wire')!.addEventListener('click', (ev) => {
    wireframeOn = !wireframeOn;
    (ev.target as HTMLElement).classList.toggle('active', wireframeOn);
    for (const m of meshes) ensureUniqueMat(m.mesh).wireframe = wireframeOn;
  });

  // Camera Presets (including Exact In-Game Top-Down Camera!)
  document.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const c = btn.dataset.cam!;
      if (c === 'game') { camTheta = 0; camPhi = 0.7; camDist = 9.5; camTarget.set(0, 0.8, 0); }
      else if (c === 'front') { camTheta = 0; camPhi = 1.35; camDist = 3.5; camTarget.set(0, 1.0, 0); }
      else if (c === 'side') { camTheta = Math.PI * 0.5; camPhi = 1.35; camDist = 3.5; camTarget.set(0, 1.0, 0); }
      else if (c === 'back') { camTheta = Math.PI; camPhi = 1.35; camDist = 3.5; camTarget.set(0, 1.0, 0); }
      else if (c === 'head') { camTheta = 0.45; camPhi = 1.25; camDist = 1.85; camTarget.set(0, 1.45, 0.1); }
      updateCamera();
    });
  });

  document.getElementById('st-btn-proc-model')!.addEventListener('click', () => {
    const palettes = [
      [0x4f5646, 0x787e5c, 0x2d3236, 0xa19476],
      [0x3b3533, 0x7e3430, 0x232629, 0x90969c],
      [0x2b3642, 0x45586b, 0x1e242b, 0x8aa2b5],
      [0x4c4438, 0x827258, 0x2b2824, 0xb8a482]
    ];
    const pal = palettes[Math.floor(Math.random() * palettes.length)];
    for (let i = 0; i < meshes.length; i++) {
      if (meshes[i].name.toLowerCase().includes('shadow')) continue;
      ensureUniqueMat(meshes[i].mesh).color.setHex(pal[i % pal.length]);
    }
    syncModelInputs();
    showToast('Randomized Palette');
  });
  document.getElementById('st-btn-reset-model')!.addEventListener('click', () => loadAsset(currentAssetId));

  // =========================================================================
  // LIVE PIXEL PAINTER
  // =========================================================================
  const swatchesEl = document.getElementById('st-swatches')!;
  const pColorEl = document.getElementById('st-p-color') as HTMLInputElement;
  for (const hex of TACTICAL_SWATCHES) {
    const sw = document.createElement('div');
    sw.className = 'st-swatch';
    sw.style.background = hex;
    sw.onclick = () => { pColorEl.value = hex; };
    swatchesEl.appendChild(sw);
  }

  let isPainting = false;
  const paintAtEvent = (ev: PointerEvent) => {
    const rect = paintCanvas.getBoundingClientRect();
    const x = Math.floor(((ev.clientX - rect.left) / rect.width) * 32);
    const y = Math.floor(((ev.clientY - rect.top) / rect.height) * 32);
    const sz = parseInt((document.getElementById('st-p-bsize') as HTMLInputElement).value, 10) || 1;
    const mirror = (document.getElementById('st-p-mirror') as HTMLInputElement).checked;
    paintCtx.fillStyle = pColorEl.value;
    paintCtx.fillRect(x, y, sz, sz);
    if (mirror) paintCtx.fillRect(32 - x - sz, y, sz, sz);
    liveTexture.needsUpdate = true;
  };
  paintCanvas.addEventListener('pointerdown', (ev) => { isPainting = true; paintAtEvent(ev); });
  window.addEventListener('pointerup', () => { isPainting = false; });
  paintCanvas.addEventListener('pointermove', (ev) => { if (isPainting) paintAtEvent(ev); });

  document.getElementById('st-tex-fill')!.addEventListener('click', () => {
    paintCtx.fillStyle = pColorEl.value;
    paintCtx.fillRect(0, 0, 32, 32);
    liveTexture.needsUpdate = true;
  });

  document.getElementById('st-tex-weather')!.addEventListener('click', () => {
    for (let i = 0; i < 65; i++) {
      const x = Math.floor(Math.random() * 32);
      const y = Math.floor(Math.random() * 32);
      paintCtx.fillStyle = Math.random() < 0.6 ? 'rgba(20,16,12,0.35)' : 'rgba(200,210,218,0.28)';
      paintCtx.fillRect(x, y, Math.random() < 0.3 ? 2 : 1, 1);
    }
    liveTexture.needsUpdate = true;
    showToast('Added Dirt & Scratches');
  });

  const applyTextureToEntry = (entry: MeshEntry) => {
    const mat = ensureUniqueMat(entry.mesh);
    mat.map = liveTexture;
    mat.color.setHex(0xffffff);
    mat.needsUpdate = true;
    entry.usesLiveTex = true;
  };
  document.getElementById('st-tex-apply')!.addEventListener('click', () => {
    if (selectedMesh) {
      applyTextureToEntry(selectedMesh);
      showToast('Applied Texture to Part');
    }
  });
  document.getElementById('st-tex-apply-all')!.addEventListener('click', () => {
    for (const m of meshes) if (!m.name.toLowerCase().includes('shadow')) applyTextureToEntry(m);
    showToast('Applied Texture to All Parts');
  });

  // =========================================================================
  // ANIMATION SYSTEM (12 CLIPS + EASING + MIRROR + PROCEDURAL SLIDERS)
  // =========================================================================
  const captureCurrentJointPoses = (): Record<string, JointPose> => {
    const poses: Record<string, JointPose> = {};
    for (const j of joints) {
      poses[j.name] = {
        rx: j.obj.rotation.x - j.baseRot.x,
        ry: j.obj.rotation.y - j.baseRot.y,
        rz: j.obj.rotation.z - j.baseRot.z,
        py: j.obj.position.y - j.basePos.y,
        pz: j.obj.position.z - j.basePos.z
      };
    }
    return poses;
  };

  const applyJointPoses = (poses: Record<string, JointPose>) => {
    for (const j of joints) {
      const p = poses[j.name];
      if (!p) continue;
      j.obj.rotation.set(j.baseRot.x + p.rx, j.baseRot.y + p.ry, j.baseRot.z + p.rz);
      j.obj.position.set(j.basePos.x, j.basePos.y + p.py, j.basePos.z + p.pz);
    }
    syncJointInputs();
    syncGizmoToSelection();
  };

  const sampleKeyframesAt = (t: number) => {
    if (keyframes.length === 0) return;
    const sorted = keyframes.slice().sort((a, b) => a.time - b.time);
    if (sorted.length === 1 || t <= sorted[0].time) { applyJointPoses(sorted[0].poses); return; }
    if (t >= sorted[sorted.length - 1].time) { applyJointPoses(sorted[sorted.length - 1].poses); return; }
    let a = sorted[0];
    let b = sorted[sorted.length - 1];
    for (let i = 0; i < sorted.length - 1; i++) {
      if (t >= sorted[i].time && t <= sorted[i + 1].time) { a = sorted[i]; b = sorted[i + 1]; break; }
    }
    const u = applyEase((t - a.time) / Math.max(0.0001, b.time - a.time), easeMode);
    const blended: Record<string, JointPose> = {};
    for (const j of joints) {
      const pa = a.poses[j.name] ?? { rx: 0, ry: 0, rz: 0, py: 0, pz: 0 };
      const pb = b.poses[j.name] ?? { rx: 0, ry: 0, rz: 0, py: 0, pz: 0 };
      blended[j.name] = {
        rx: lerp(pa.rx, pb.rx, u),
        ry: lerp(pa.ry, pb.ry, u),
        rz: lerp(pa.rz, pb.rz, u),
        py: lerp(pa.py, pb.py, u),
        pz: lerp(pa.pz, pb.pz, u)
      };
    }
    applyJointPoses(blended);
  };

  const renderKeyframeList = () => {
    const listEl = document.getElementById('st-kf-list')!;
    listEl.innerHTML = '';
    keyframes.sort((a, b) => a.time - b.time);
    for (const kf of keyframes) {
      const chip = document.createElement('div');
      chip.className = 'st-kf-chip' + (Math.abs(kf.time - animTime) < 0.03 ? ' active' : '');
      chip.textContent = `${kf.time.toFixed(2)}s`;
      chip.onclick = () => {
        animPlaying = false;
        document.getElementById('st-kf-play')!.textContent = 'Play';
        animTime = kf.time;
        (document.getElementById('st-kf-scrub') as HTMLInputElement).value = animTime.toFixed(2);
        document.getElementById('st-time-val')!.textContent = `${animTime.toFixed(2)}s / ${animDuration.toFixed(2)}s`;
        sampleKeyframesAt(animTime);
        renderKeyframeList();
      };
      listEl.appendChild(chip);
    }
  };

  const generateProceduralClip = (preset: string) => {
    keyframes = [];
    const dur = preset === 'recoil' || preset === 'pump' ? 0.5 : preset === 'run' || preset === 'sprint' ? 0.7 : 1.2;
    animDuration = dur;
    (document.getElementById('st-kf-dur') as HTMLInputElement).value = dur.toFixed(1);
    (document.getElementById('st-kf-scrub') as HTMLInputElement).max = dur.toFixed(2);
    document.getElementById('st-v-dur')!.textContent = `${dur.toFixed(1)}s`;

    const mk = (t: number, fn: (n: string) => Partial<JointPose>): KeyframeEntry => {
      const poses: Record<string, JointPose> = {};
      for (const j of joints) {
        const p = fn(j.name);
        poses[j.name] = { rx: p.rx ?? 0, ry: p.ry ?? 0, rz: p.rz ?? 0, py: p.py ?? 0, pz: p.pz ?? 0 };
      }
      return { time: Number(t.toFixed(2)), poses };
    };

    if (preset === 'idle') {
      keyframes.push(
        mk(0, (n) => (n === 'torsoGroup' ? { py: 0, rx: 0.05 } : n === 'leftHipPivot' ? { rx: -0.18 } : n === 'rightHipPivot' ? { rx: 0.16 } : n.includes('Knee') ? { rx: 0.22 } : {})),
        mk(dur * 0.5, (n) => (n === 'torsoGroup' ? { py: 0.03, rx: 0.02 } : n === 'leftHipPivot' ? { rx: -0.18 } : n === 'rightHipPivot' ? { rx: 0.16 } : n.includes('Knee') ? { rx: 0.22 } : {})),
        mk(dur, (n) => (n === 'torsoGroup' ? { py: 0, rx: 0.05 } : n === 'leftHipPivot' ? { rx: -0.18 } : n === 'rightHipPivot' ? { rx: 0.16 } : n.includes('Knee') ? { rx: 0.22 } : {}))
      );
    } else if (preset === 'run' || preset === 'sprint') {
      const lean = preset === 'sprint' ? 0.34 : 0.16;
      const amp = preset === 'sprint' ? 0.78 : 0.58;
      keyframes.push(
        mk(0, (n) => (n === 'leftHipPivot' ? { rx: -amp } : n === 'leftKneePivot' ? { rx: 0.35 } : n === 'rightHipPivot' ? { rx: amp } : n === 'rightKneePivot' ? { rx: 0.85 } : n === 'torsoGroup' ? { rx: lean, py: 0.05 } : {})),
        mk(dur * 0.5, (n) => (n === 'leftHipPivot' ? { rx: amp } : n === 'leftKneePivot' ? { rx: 0.85 } : n === 'rightHipPivot' ? { rx: -amp } : n === 'rightKneePivot' ? { rx: 0.35 } : n === 'torsoGroup' ? { rx: lean, py: 0.05 } : {})),
        mk(dur, (n) => (n === 'leftHipPivot' ? { rx: -amp } : n === 'leftKneePivot' ? { rx: 0.35 } : n === 'rightHipPivot' ? { rx: amp } : n === 'rightKneePivot' ? { rx: 0.85 } : n === 'torsoGroup' ? { rx: lean, py: 0.05 } : {}))
      );
    } else if (preset === 'crouch') {
      keyframes.push(
        mk(0, (n) => (n === 'pelvisGroup' || n === 'torsoGroup' ? { py: -0.24, rx: 0.28 } : n === 'leftHipPivot' ? { rx: -0.85 } : n === 'rightHipPivot' ? { rx: -0.35 } : n.includes('Knee') ? { rx: 1.15 } : {})),
        mk(dur * 0.5, (n) => (n === 'pelvisGroup' || n === 'torsoGroup' ? { py: -0.22, rx: 0.28 } : n === 'leftHipPivot' ? { rx: -0.35 } : n === 'rightHipPivot' ? { rx: -0.85 } : n.includes('Knee') ? { rx: 1.15 } : {})),
        mk(dur, (n) => (n === 'pelvisGroup' || n === 'torsoGroup' ? { py: -0.24, rx: 0.28 } : n === 'leftHipPivot' ? { rx: -0.85 } : n === 'rightHipPivot' ? { rx: -0.35 } : n.includes('Knee') ? { rx: 1.15 } : {}))
      );
    } else if (preset === 'recoil') {
      keyframes.push(
        mk(0, () => ({})),
        mk(dur * 0.2, (n) => (n === 'torsoGroup' ? { rx: -0.18, ry: -0.22, py: -0.04 } : n.includes('rightShoulder') || n.includes('rightArm') ? { pz: -0.18, rx: -0.14 } : {})),
        mk(dur, () => ({}))
      );
    } else if (preset === 'pump') {
      keyframes.push(
        mk(0, () => ({})),
        mk(dur * 0.45, (n) => (n.includes('leftShoulder') || n.includes('leftArm') ? { pz: -0.18, rx: 0.15 } : n === 'torsoGroup' ? { ry: 0.08 } : {})),
        mk(dur, () => ({}))
      );
    } else if (preset === 'reload') {
      keyframes.push(
        mk(0, () => ({})),
        mk(dur * 0.35, (n) => (n === 'torsoGroup' ? { rx: 0.22, ry: 0.15 } : n.includes('leftShoulder') || n.includes('leftArm') ? { rx: -0.4, ry: -0.45 } : n.includes('rightShoulder') || n.includes('rightArm') ? { rx: 0.45 } : {})),
        mk(dur * 0.7, (n) => (n === 'torsoGroup' ? { rx: 0.16, ry: 0.08 } : n.includes('leftShoulder') || n.includes('leftArm') ? { rx: -0.75, ry: -0.25 } : {})),
        mk(dur, () => ({}))
      );
    } else if (preset === 'vault') {
      keyframes.push(
        mk(0, () => ({})),
        mk(dur * 0.45, (n) => (n === 'pelvisGroup' || n === 'torsoGroup' ? { py: 0.45, rx: 0.42 } : n.includes('Hip') ? { rx: -1.1 } : n.includes('Knee') ? { rx: 1.35 } : {})),
        mk(dur, () => ({}))
      );
    } else if (preset === 'slash') {
      keyframes.push(
        mk(0, () => ({})),
        mk(dur * 0.3, (n) => (n === 'torsoGroup' ? { ry: -0.65, rx: 0.2 } : n.includes('rightShoulder') || n.includes('rightArm') ? { rx: -1.5 } : {})),
        mk(dur * 0.65, (n) => (n === 'torsoGroup' ? { ry: 0.72, rx: 0.38 } : n.includes('rightShoulder') || n.includes('rightArm') ? { rx: 0.55, pz: 0.16 } : {})),
        mk(dur, () => ({}))
      );
    } else if (preset === 'stagger') {
      keyframes.push(
        mk(0, () => ({})),
        mk(dur * 0.28, (n) => (n === 'torsoGroup' ? { rx: 0.45, ry: 0.58, py: -0.1 } : n === 'headGroup' ? { rx: 0.35, ry: -0.4 } : {})),
        mk(dur, () => ({}))
      );
    } else if (preset === 'limp') {
      keyframes.push(
        mk(0, (n) => (n === 'leftHipPivot' ? { rx: -0.2 } : n === 'rightHipPivot' ? { rx: 0.45 } : n === 'torsoGroup' ? { rz: 0.16, py: -0.06 } : {})),
        mk(dur * 0.5, (n) => (n === 'leftHipPivot' ? { rx: 0.15 } : n === 'rightHipPivot' ? { rx: -0.45 } : n === 'torsoGroup' ? { rz: -0.04, py: 0.02 } : {})),
        mk(dur, (n) => (n === 'leftHipPivot' ? { rx: -0.2 } : n === 'rightHipPivot' ? { rx: 0.45 } : n === 'torsoGroup' ? { rz: 0.16, py: -0.06 } : {}))
      );
    } else {
      keyframes.push(
        mk(0, () => ({})),
        mk(dur * 0.5, (n) => (n === 'pelvisGroup' || n === 'torsoGroup' ? { py: -0.45, rx: 0.9 } : n.includes('Knee') ? { rx: 1.4 } : {})),
        mk(dur, (n) => (n === 'pelvisGroup' || n === 'torsoGroup' ? { py: -0.58, rx: 1.45, rz: 0.35 } : n.includes('Hip') ? { rx: -0.4 } : {}))
      );
    }

    animTime = 0;
    sampleKeyframesAt(0);
    renderKeyframeList();
  };

  const bindJointSlider = (id: string, vid: string, fn: (v: number) => void) => {
    const el = document.getElementById(id) as HTMLInputElement;
    el.addEventListener('input', () => {
      const v = parseFloat(el.value);
      document.getElementById(vid)!.textContent = v.toFixed(2);
      if (selectedJoint) { fn(v); syncGizmoToSelection(); }
    });
  };
  bindJointSlider('st-j-rx', 'st-v-jrx', (v) => { selectedJoint!.obj.rotation.x = selectedJoint!.baseRot.x + v; });
  bindJointSlider('st-j-ry', 'st-v-jry', (v) => { selectedJoint!.obj.rotation.y = selectedJoint!.baseRot.y + v; });
  bindJointSlider('st-j-rz', 'st-v-jrz', (v) => { selectedJoint!.obj.rotation.z = selectedJoint!.baseRot.z + v; });
  bindJointSlider('st-j-py', 'st-v-jpy', (v) => { selectedJoint!.obj.position.y = selectedJoint!.basePos.y + v; });
  bindJointSlider('st-j-pz', 'st-v-jpz', (v) => { selectedJoint!.obj.position.z = selectedJoint!.basePos.z + v; });

  document.getElementById('st-kf-play')!.addEventListener('click', (ev) => {
    animPlaying = !animPlaying;
    (ev.target as HTMLButtonElement).textContent = animPlaying ? 'Pause' : 'Play';
  });
  (document.getElementById('st-kf-scrub') as HTMLInputElement).addEventListener('input', (ev) => {
    animTime = parseFloat((ev.target as HTMLInputElement).value);
    document.getElementById('st-time-val')!.textContent = `${animTime.toFixed(2)}s / ${animDuration.toFixed(2)}s`;
    sampleKeyframesAt(animTime);
  });
  (document.getElementById('st-kf-dur') as HTMLInputElement).addEventListener('input', (ev) => {
    animDuration = parseFloat((ev.target as HTMLInputElement).value);
    document.getElementById('st-v-dur')!.textContent = `${animDuration.toFixed(1)}s`;
    (document.getElementById('st-kf-scrub') as HTMLInputElement).max = animDuration.toFixed(2);
  });
  (document.getElementById('st-kf-ease') as HTMLSelectElement).addEventListener('change', (ev) => {
    easeMode = (ev.target as HTMLSelectElement).value as EaseMode;
  });
  document.getElementById('st-kf-add')!.addEventListener('click', () => {
    const poses = captureCurrentJointPoses();
    const existing = keyframes.find((k) => Math.abs(k.time - animTime) < 0.03);
    if (existing) existing.poses = poses;
    else keyframes.push({ time: Number(animTime.toFixed(2)), poses });
    renderKeyframeList();
    showToast(`Keyframe Saved @ ${animTime.toFixed(2)}s`);
  });
  document.getElementById('st-kf-mirror')!.addEventListener('click', () => {
    const p = captureCurrentJointPoses();
    const swapped: Record<string, JointPose> = { ...p };
    const pairs = [
      ['leftHipPivot', 'rightHipPivot'], ['leftKneePivot', 'rightKneePivot'],
      ['leftShoulderPivot', 'rightShoulderPivot'], ['leftArmGroup', 'rightArmGroup'],
      ['leftElbowPivot', 'rightElbowPivot']
    ];
    for (const [l, r] of pairs) {
      if (p[l] && p[r]) { swapped[l] = { ...p[r] }; swapped[r] = { ...p[l] }; }
    }
    applyJointPoses(swapped);
    showToast('Mirrored Pose L <-> R');
  });
  document.getElementById('st-kf-del')!.addEventListener('click', () => {
    keyframes = keyframes.filter((k) => Math.abs(k.time - animTime) >= 0.03);
    renderKeyframeList();
  });
  document.querySelectorAll<HTMLButtonElement>('[data-gen-anim]').forEach((btn) => {
    btn.addEventListener('click', () => {
      generateProceduralClip(btn.dataset.genAnim!);
      animPlaying = true;
      document.getElementById('st-kf-play')!.textContent = 'Pause';
    });
  });

  const setAnimMode = (mode: 'keyframe' | 'procedural') => {
    animMode = mode;
    document.getElementById('st-anim-kf-box')!.style.display = mode === 'keyframe' ? 'flex' : 'none';
    document.getElementById('st-anim-proc-box')!.style.display = mode === 'procedural' ? 'flex' : 'none';
    document.getElementById('st-mode-kf')!.classList.toggle('primary', mode === 'keyframe');
    document.getElementById('st-mode-proc')!.classList.toggle('primary', mode === 'procedural');
  };
  document.getElementById('st-mode-kf')!.addEventListener('click', () => setAnimMode('keyframe'));
  document.getElementById('st-mode-proc')!.addEventListener('click', () => setAnimMode('procedural'));

  const bindProc = (id: string, vid: string, key: keyof typeof procParams) => {
    const el = document.getElementById(id) as HTMLInputElement;
    el.addEventListener('input', () => {
      const v = parseFloat(el.value);
      procParams[key] = v;
      document.getElementById(vid)!.textContent = v.toFixed(key === 'bob' ? 3 : 2);
    });
  };
  bindProc('st-p-spd', 'st-v-pspd', 'speed');
  bindProc('st-p-amp', 'st-v-pamp', 'amp');
  bindProc('st-p-crouch', 'st-v-pcrouch', 'crouch');
  bindProc('st-p-lean', 'st-v-plean', 'lean');
  bindProc('st-p-rec', 'st-v-prec', 'recoil');
  bindProc('st-p-bob', 'st-v-pbob', 'bob');

  // =========================================================================
  // LIVE FX SANDBOX
  // =========================================================================
  const triggerStudioFx = (kind: string) => {
    lastFxKind = kind;
    const p = new THREE.Vector3(0, 1.1, 0.4);
    if (selectedMesh) selectedMesh.mesh.getWorldPosition(p);
    if (kind === 'muzzle') {
      studioFx.triggerPointLight(p.x, p.y, p.z + 0.35, 0xffc468, 9.0, 0.08);
      studioFx.spawnShellCasing(p.x - 0.15, p.y, p.z, -1, 0, 0, 1, 'rifle');
      studioFx.spawnSmoke(p.x, p.y, p.z + 0.35, 0, 0.4, 2.0, 0.25, 0xc4cbd0, 0.55, 1.1);
      studioFx.spawnTracer(p.x, p.y, p.z + 0.35, p.x, p.y, p.z + 6.5, 0xffe8a6);
    } else if (kind === 'steam') {
      for (let i = 0; i < 4; i++) {
        studioFx.spawnSmoke(p.x + (Math.random() - 0.5) * 0.2, p.y, p.z + 0.3, -0.5, 0.9, 0.3, 0.18, 0xd2dce2, 1.1, 1.1);
      }
    } else if (kind === 'ricochet') {
      studioFx.spawnChipBurst(p.x, p.y, p.z, 0.7, 0.7, 12, 0xffe494, 1.6);
      studioFx.spawnTracer(p.x, p.y, p.z, p.x + 3.5, p.y + 0.4, p.z + 2.5, 0xffd27a);
    } else if (kind === 'concrete') {
      studioFx.spawnConcreteImpact(p.x, p.y, p.z, 0, 1);
    } else if (kind === 'wood') {
      studioFx.spawnChipBurst(p.x, p.y, p.z, 0, 1, 10, 0x9e7c54, 1.1);
      studioFx.spawnShardBurst(p.x, p.y, p.z, 0, 1, 12, 0x8f6b45, 1.1);
    } else if (kind === 'glass') {
      studioFx.spawnShardBurst(p.x, p.y, p.z, 0, 1, 16, 0xdcf3fc, 0.95);
    } else if (kind === 'blood') {
      studioFx.spawnBloodSplatter(p.x, p.y, p.z, 0, -1, 1.4);
    } else if (kind === 'fire') {
      for (let i = 0; i < 6; i++) {
        studioFx.spawnFlame(p.x + (Math.random() - 0.5) * 0.5, p.y, p.z + (Math.random() - 0.5) * 0.5, 0, 1.8, 0, 0.5, 0xff8a24, 0.45);
      }
      studioFx.spawnSmoke(p.x, p.y + 0.3, p.z, 0, 1.4, 0, 0.5, 0x222528, 1.4, 1.3);
    } else if (kind === 'explosion') {
      studioFx.spawnGrenadeExplosion(p.x, p.z, 3.6);
    } else if (kind === 'shockwave') {
      studioFx.spawnBlastRing(p.x, p.z, 3.2, 0x7be0e8, 0.55);
    }
  };
  document.querySelectorAll<HTMLButtonElement>('[data-fx]').forEach((btn) => {
    btn.addEventListener('click', () => triggerStudioFx(btn.dataset.fx!));
  });
  document.getElementById('st-fx-clear')!.addEventListener('click', () => studioFx.clearPersistentClutter());

  const bindLight = (id: string, vid: string, fn: (v: number) => void) => {
    const el = document.getElementById(id) as HTMLInputElement;
    el.addEventListener('input', () => {
      const v = parseFloat(el.value);
      document.getElementById(vid)!.textContent = v.toFixed(1);
      fn(v);
    });
  };
  bindLight('st-l-dir', 'st-v-ldir', (v) => { dirLight.intensity = v; });
  bindLight('st-l-hemi', 'st-v-lhemi', (v) => { hemiLight.intensity = v; });
  bindLight('st-l-rim', 'st-v-lrim', (v) => { rimLight.intensity = v; });
  (document.getElementById('st-l-rimcol') as HTMLInputElement).addEventListener('input', (ev) => {
    rimLight.color.set((ev.target as HTMLInputElement).value);
  });

  // =========================================================================
  // PERKS & AI RULES
  // =========================================================================
  const bindVal = (id: string, vid: string, suffix = '') => {
    const el = document.getElementById(id) as HTMLInputElement;
    el.addEventListener('input', () => { document.getElementById(vid)!.textContent = el.value + suffix; });
  };
  bindVal('st-pk-dmg', 'st-v-pkdmg');
  bindVal('st-pk-kb', 'st-v-pkkb');
  bindVal('st-pk-rag', 'st-v-pkrag');
  bindVal('st-pk-pen', 'st-v-pkpen');
  bindVal('st-pk-ric', 'st-v-pkric', '%');

  const renderPerks = () => {
    const el = document.getElementById('st-perk-list')!;
    el.innerHTML = '';
    for (const pk of perks) {
      const card = document.createElement('div');
      card.className = 'st-card';
      card.innerHTML = `<div class="st-row" style="justify-content:space-between"><strong style="color:#f4c167">${pk.name}</strong><span style="font-size:10px;color:#8fa3bd">${pk.target} · ${pk.trigger}</span></div><div style="font-size:10px;color:#b8c7d9">DMG x${pk.damageMul} · KB x${pk.knockbackMul} · RAG x${pk.ragdollForceMul} · PEN ${pk.penetration} · RIC ${pk.ricochetChance}%</div>`;
      el.appendChild(card);
    }
  };
  document.getElementById('st-perk-add')!.addEventListener('click', () => {
    const name = (document.getElementById('st-pk-name') as HTMLInputElement).value.trim() || 'Custom Perk';
    perks.push({
      id: `pk_${perks.length + 1}`,
      name,
      target: (document.getElementById('st-pk-target') as HTMLSelectElement).value as 'player' | 'enemy',
      trigger: (document.getElementById('st-pk-trig') as HTMLSelectElement).value,
      damageMul: parseFloat((document.getElementById('st-pk-dmg') as HTMLInputElement).value),
      spreadMul: 0.9,
      knockbackMul: parseFloat((document.getElementById('st-pk-kb') as HTMLInputElement).value),
      reloadMul: 0.85,
      fireIntervalMul: 1.0,
      moveSpeedMul: 1.05,
      ragdollForceMul: parseFloat((document.getElementById('st-pk-rag') as HTMLInputElement).value),
      penetration: parseInt((document.getElementById('st-pk-pen') as HTMLInputElement).value, 10),
      ricochetChance: parseInt((document.getElementById('st-pk-ric') as HTMLInputElement).value, 10),
      staggerSec: 0.35
    });
    renderPerks();
  });
  document.getElementById('st-perk-gen')!.addEventListener('click', () => {
    const pre = ['Švino', 'Geležinis', 'Taktinis', 'Šešėlio', 'Rotušės', 'Kinetinis'];
    const noun = ['Smūgis', 'Rikošetas', 'Šturmas', 'Šarvas', 'Impulsas'];
    perks.push({
      id: `proc_${Date.now().toString(36)}`,
      name: `${pre[Math.floor(Math.random() * pre.length)]} ${noun[Math.floor(Math.random() * noun.length)]}`,
      target: Math.random() < 0.7 ? 'player' : 'enemy',
      trigger: ['always', 'on_hit', 'on_kill', 'on_dash', 'low_hp'][Math.floor(Math.random() * 5)],
      damageMul: Number((0.95 + Math.random() * 0.85).toFixed(2)),
      spreadMul: 0.85,
      knockbackMul: Number((1.0 + Math.random() * 1.6).toFixed(2)),
      reloadMul: 0.85,
      fireIntervalMul: 0.9,
      moveSpeedMul: 1.1,
      ragdollForceMul: Number((1.2 + Math.random() * 1.6).toFixed(2)),
      penetration: Math.floor(Math.random() * 3),
      ricochetChance: Math.floor(Math.random() * 8) * 10,
      staggerSec: 0.35
    });
    renderPerks();
  });

  const renderBehaviorRules = () => {
    const el = document.getElementById('st-ai-list')!;
    el.innerHTML = '';
    for (const r of behaviorRules) {
      const card = document.createElement('div');
      card.className = 'st-card';
      card.innerHTML = `<strong style="color:#7bd4ff;font-size:10px">[${r.target.toUpperCase()}] IF ${r.condition} -> ${r.action}</strong><div style="font-size:10px;color:#b8c7d9">${r.restriction !== 'none' ? `FORBID: ${r.restriction}` : 'No restriction'}</div>`;
      el.appendChild(card);
    }
  };
  document.getElementById('st-ai-add')!.addEventListener('click', () => {
    behaviorRules.push({
      id: `rule_${behaviorRules.length + 1}`,
      target: (document.getElementById('st-ai-target') as HTMLSelectElement).value as 'enemy' | 'player',
      condition: (document.getElementById('st-ai-cond') as HTMLSelectElement).value,
      subCondition: 'always',
      action: (document.getElementById('st-ai-act') as HTMLSelectElement).value,
      restriction: (document.getElementById('st-ai-not') as HTMLSelectElement).value,
      physicsEffect: 'none',
      priority: behaviorRules.length + 1
    });
    renderBehaviorRules();
  });
  document.getElementById('st-ai-gen')!.addEventListener('click', () => {
    behaviorRules.push(
      { id: 'r1', target: 'enemy', condition: 'player_reloading', subCondition: 'always', action: 'rush_flank', restriction: 'none', physicsEffect: 'sprint_lean', priority: 1 },
      { id: 'r2', target: 'enemy', condition: 'grenade_nearby', subCondition: 'always', action: 'dive_evade', restriction: 'do_not_reload_exposed', physicsEffect: 'callout_shout', priority: 2 },
      { id: 'r3', target: 'enemy', condition: 'hp_below_35', subCondition: 'always', action: 'retreat_cover', restriction: 'do_not_advance', physicsEffect: 'smoke_screen', priority: 3 }
    );
    renderBehaviorRules();
  });

  // =========================================================================
  // TYPESCRIPT CODE EXPORTER
  // =========================================================================
  const buildExportTS = (kind: string): string => {
    const blocks: string[] = [];
    if (kind === 'all' || kind === 'model') {
      const partLines = meshes.map((m) => {
        const mat = (Array.isArray(m.mesh.material) ? m.mesh.material[0] : m.mesh.material) as THREE.MeshLambertMaterial;
        const hex = mat?.color ? '0x' + mat.color.getHexString() : '0xffffff';
        return `  '${m.name}': { custom: ${m.isCustom}, parent: '${m.parentJointName}', color: ${hex}, pos: [${m.mesh.position.x.toFixed(2)}, ${m.mesh.position.y.toFixed(2)}, ${m.mesh.position.z.toFixed(2)}], rot: [${m.mesh.rotation.x.toFixed(2)}, ${m.mesh.rotation.y.toFixed(2)}, ${m.mesh.rotation.z.toFixed(2)}], scale: [${m.mesh.scale.x.toFixed(2)}, ${m.mesh.scale.y.toFixed(2)}, ${m.mesh.scale.z.toFixed(2)}] },`;
      });
      blocks.push(`// === MODEL & KITBASH OVERRIDES (${currentAssetId}) ===\nexport const STUDIO_MODEL_OVERRIDES = {\n${partLines.join('\n')}\n};`);
    }
    if (kind === 'all' || kind === 'anim') {
      blocks.push(`// === ANIMATION CLIP (${currentAssetId}, ease: ${easeMode}) ===\nexport const STUDIO_ANIM_CLIP = ${JSON.stringify({ duration: animDuration, easeMode, keyframes }, null, 2)} as const;`);
    }
    if (kind === 'all' || kind === 'tex') {
      blocks.push(`// === PAINTED 32x32 TEXTURE ===\nexport const STUDIO_TEXTURE_URL = '${paintCanvas.toDataURL('image/png')}';`);
    }
    if (kind === 'all' || kind === 'perks') {
      blocks.push(`// === PERKS & BEHAVIOR RULES ===\nexport const STUDIO_PERKS = ${JSON.stringify(perks, null, 2)} as const;\nexport const STUDIO_AI_RULES = ${JSON.stringify(behaviorRules, null, 2)} as const;`);
    }
    return blocks.join('\n\n');
  };

  const modalBg = document.getElementById('st-modal-bg')!;
  const expKindEl = document.getElementById('st-exp-kind') as HTMLSelectElement;
  const expCodeEl = document.getElementById('st-exp-code')!;
  const refreshExport = () => { expCodeEl.textContent = buildExportTS(expKindEl.value); };
  document.getElementById('st-btn-export')!.addEventListener('click', () => { refreshExport(); modalBg.classList.add('open'); });
  expKindEl.addEventListener('change', refreshExport);
  document.getElementById('st-exp-close')!.addEventListener('click', () => modalBg.classList.remove('open'));
  document.getElementById('st-exp-copy')!.addEventListener('click', async () => {
    await navigator.clipboard.writeText(expCodeEl.textContent || '');
    showToast('Copied TypeScript to Clipboard!');
  });

  // Tabs & Atmosphere
  document.querySelectorAll<HTMLElement>('.st-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.st-tab').forEach((t) => t.classList.remove('active'));
      document.querySelectorAll('.st-panel').forEach((p) => p.classList.remove('active'));
      tab.classList.add('active');
      document.querySelector(`.st-panel[data-panel="${tab.dataset.tab}"]`)!.classList.add('active');
    });
  });

  const applyStudioAtmo = (atmo: AtmosphereId) => {
    if (atmo === 'night_rain') {
      scene.background = new THREE.Color(0x080e16);
      hemiLight.color.setHex(0x4c6c94); hemiLight.intensity = 0.7;
      dirLight.color.setHex(0x88b0dc); dirLight.intensity = 1.05;
      rimLight.intensity = 2.0;
    } else if (atmo === 'autumn') {
      scene.background = new THREE.Color(0x281f1a);
      hemiLight.color.setHex(0xdcb88e); hemiLight.intensity = 1.1;
      dirLight.color.setHex(0xffcf94); dirLight.intensity = 1.25;
      rimLight.intensity = 1.1;
    } else if (atmo === 'snow') {
      scene.background = new THREE.Color(0x6d7d8c);
      hemiLight.color.setHex(0xdbe8f5); hemiLight.intensity = 1.35;
      dirLight.color.setHex(0xf0f7ff); dirLight.intensity = 1.15;
      rimLight.intensity = 0.6;
    } else {
      scene.background = new THREE.Color(0x232a32);
      hemiLight.color.setHex(0xc8d4dc); hemiLight.intensity = 1.2;
      dirLight.color.setHex(0xfff1dc); dirLight.intensity = 1.2;
      rimLight.intensity = 0.9;
    }
  };
  (document.getElementById('st-atmo-select') as HTMLSelectElement).addEventListener('change', (ev) => {
    applyStudioAtmo((ev.target as HTMLSelectElement).value as AtmosphereId);
  });
  document.getElementById('st-btn-back')!.addEventListener('click', () => closeStudio(false));

  // =========================================================================
  // VIEWPORT POINTER + 3D GIZMO DRAG + KEYBOARD SHORTCUTS
  // =========================================================================
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const domEl = renderer.domElement;

  let dragMode: 'none' | 'orbit' | 'pan' | 'gizmo' = 'none';
  let activeGizmoAxis: 'x' | 'y' | 'z' | null = null;
  let lastMx = 0;
  let lastMy = 0;
  let pointerDownX = 0;
  let pointerDownY = 0;

  const setNdcFromEvent = (e: PointerEvent) => {
    const rect = domEl.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  };

  domEl.addEventListener('contextmenu', (e) => e.preventDefault());
  domEl.addEventListener('pointerdown', (e) => {
    lastMx = e.clientX;
    lastMy = e.clientY;
    pointerDownX = e.clientX;
    pointerDownY = e.clientY;
    setNdcFromEvent(e);
    raycaster.setFromCamera(ndc, camera);

    if (e.button === 0 && gizmoGroup.visible && selectedMesh) {
      const gHits = raycaster.intersectObjects(gizmoHandles, false);
      if (gHits.length > 0) {
        activeGizmoAxis = gHits[0].object.userData.gizmoAxis as 'x' | 'y' | 'z';
        dragMode = 'gizmo';
        pushUndo(selectedMesh);
        return;
      }
    }
    dragMode = e.button === 2 || e.shiftKey ? 'pan' : 'orbit';
  });

  window.addEventListener('pointermove', (e) => {
    if (dragMode === 'none') return;
    const dx = e.clientX - lastMx;
    const dy = e.clientY - lastMy;
    lastMx = e.clientX;
    lastMy = e.clientY;

    if (dragMode === 'gizmo' && selectedMesh && activeGizmoAxis) {
      const delta = (activeGizmoAxis === 'y' ? -dy : dx) * 0.008 * (camDist * 0.28);
      const m = selectedMesh.mesh;
      const snap = (v: number, step: number) => (step > 0 ? Math.round(v / step) * step : v);

      if (gizmoMode === 'translate') {
        if (activeGizmoAxis === 'x') m.position.x = snap(m.position.x + delta, snapStep);
        else if (activeGizmoAxis === 'y') m.position.y = snap(m.position.y + delta, snapStep);
        else m.position.z = snap(m.position.z + delta, snapStep);
      } else if (gizmoMode === 'rotate') {
        const rStep = snapStep > 0 ? Math.PI / 12 : 0;
        if (activeGizmoAxis === 'x') m.rotation.x = snap(m.rotation.x + delta * 2.5, rStep);
        else if (activeGizmoAxis === 'y') m.rotation.y = snap(m.rotation.y + delta * 2.5, rStep);
        else m.rotation.z = snap(m.rotation.z + delta * 2.5, rStep);
      } else {
        if (activeGizmoAxis === 'x') m.scale.x = clamp(snap(m.scale.x + delta, snapStep), 0.05, 4);
        else if (activeGizmoAxis === 'y') m.scale.y = clamp(snap(m.scale.y + delta, snapStep), 0.05, 4);
        else m.scale.z = clamp(snap(m.scale.z + delta, snapStep), 0.05, 4);
      }
      syncModelInputs();
      return;
    }

    if (dragMode === 'orbit') {
      camTheta -= dx * 0.008;
      camPhi = clamp(camPhi - dy * 0.008, 0.16, Math.PI * 0.49);
    } else if (dragMode === 'pan') {
      const panSpd = camDist * 0.0022;
      camTarget.x -= dx * Math.cos(camTheta) * panSpd;
      camTarget.z += dx * Math.sin(camTheta) * panSpd;
      camTarget.y = clamp(camTarget.y + dy * panSpd, 0.1, 4.5);
    }
    updateCamera();
  });

  window.addEventListener('pointerup', (e) => {
    if (dragMode === 'orbit' && Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY) < 5) {
      setNdcFromEvent(e);
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(meshes.map((m) => m.mesh), false);
      if (hits.length > 0) {
        const hitMesh = hits[0].object as THREE.Mesh;
        const found = meshes.find((m) => m.mesh === hitMesh);
        if (found) selectMesh(found);
      }
    }
    dragMode = 'none';
    activeGizmoAxis = null;
  });

  domEl.addEventListener('wheel', (e) => {
    e.preventDefault();
    camDist = clamp(camDist * (1 + Math.sign(e.deltaY) * 0.1), 1.2, 16.0);
    updateCamera();
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.code === 'KeyW') setGizmoMode('translate');
    else if (e.code === 'KeyE') setGizmoMode('rotate');
    else if (e.code === 'KeyR') setGizmoMode('scale');
    else if (e.code === 'KeyG') snapBtn.click();
    else if (e.code === 'KeyX') symBtn.click();
    else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); doUndo(); }
    else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') { e.preventDefault(); doRedo(); }
    else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyD') { e.preventDefault(); duplicateSelected(false); }
    else if (e.code === 'Delete' || e.code === 'Backspace') { e.preventDefault(); deleteSelected(); }
    else if (e.code === 'Space') { e.preventDefault(); document.getElementById('st-kf-play')!.click(); }
  });

  // =========================================================================
  // MAIN LOOP
  // =========================================================================
  loadAsset('player_shotgun');

  let prevTs = performance.now();
  const loop = (now: number) => {
    if (!studioRunning) return;
    const dt = Math.min(0.05, (now - prevTs) / 1000);
    prevTs = now;

    if (turntableOn) {
      assetRoot.rotation.y += dt * 0.8;
    }

    if (animMode === 'keyframe') {
      if (animPlaying && keyframes.length >= 2) {
        animTime = (animTime + dt) % Math.max(0.1, animDuration);
        (document.getElementById('st-kf-scrub') as HTMLInputElement).value = animTime.toFixed(2);
        document.getElementById('st-time-val')!.textContent = `${animTime.toFixed(2)}s / ${animDuration.toFixed(2)}s`;
        sampleKeyframesAt(animTime);
      }
    } else {
      procTime += dt * procParams.speed * 2.2;
      const fwdL = Math.sin(procTime);
      const fwdR = Math.sin(procTime + Math.PI);
      const bob = Math.abs(Math.sin(procTime)) * procParams.bob;
      for (const j of joints) {
        if (j.name === 'leftHipPivot') j.obj.rotation.x = j.baseRot.x - fwdL * procParams.amp - procParams.crouch * 0.56;
        else if (j.name === 'leftKneePivot') j.obj.rotation.x = j.baseRot.x + Math.max(0, Math.cos(procTime)) * procParams.amp * 1.1 + procParams.crouch * 1.05;
        else if (j.name === 'rightHipPivot') j.obj.rotation.x = j.baseRot.x - fwdR * procParams.amp - procParams.crouch * 0.56;
        else if (j.name === 'rightKneePivot') j.obj.rotation.x = j.baseRot.x + Math.max(0, Math.cos(procTime + Math.PI)) * procParams.amp * 1.1 + procParams.crouch * 1.05;
        else if (j.name === 'pelvisGroup') j.obj.position.y = j.basePos.y + bob - procParams.crouch * 0.26;
        else if (j.name === 'torsoGroup') {
          j.obj.position.y = j.basePos.y + bob - procParams.crouch * 0.28;
          j.obj.rotation.x = j.baseRot.x + procParams.lean + procParams.crouch * 0.24 - procParams.recoil * 0.1;
          j.obj.rotation.y = j.baseRot.y - procParams.recoil * 0.15;
        } else if (j.name === 'rightShoulderPivot' || j.name === 'rightArmGroup') {
          j.obj.position.z = j.basePos.z - procParams.recoil * 0.16;
        }
      }
      syncGizmoToSelection();
    }

    if ((document.getElementById('st-fx-loop') as HTMLInputElement).checked) {
      fxLoopAccum += dt;
      if (fxLoopAccum >= 0.85) {
        fxLoopAccum = 0;
        triggerStudioFx(lastFxKind);
      }
    }
    studioFx.update(dt, () => {});

    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
