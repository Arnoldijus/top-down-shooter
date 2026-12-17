import * as THREE from 'three';
import { EnemyManager, EnemyUnit } from './enemies';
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
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
  baseScale: THREE.Vector3;
  baseColor: number;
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

function hash2D(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

export function launchEngineStudio(): void {
  document.title = 'Vilnius Tactical Engine Studio';
  document.body.innerHTML = '';
  document.body.style.margin = '0';
  document.body.style.padding = '0';
  document.body.style.overflow = 'hidden';
  document.body.style.background = '#0d1015';
  document.body.style.color = '#dde4ec';
  document.body.style.fontFamily = 'Inter, system-ui, -apple-system, sans-serif';
  document.body.style.fontSize = '12px';

  const styleEl = document.createElement('style');
  styleEl.textContent = `
    * { box-sizing: border-box; }
    .st-app { display: grid; grid-template-columns: 240px 1fr 340px; grid-template-rows: 42px 1fr; width: 100vw; height: 100vh; }
    .st-top { grid-column: 1 / -1; background: #141922; border-bottom: 1px solid #263040; display: flex; align-items: center; gap: 10px; padding: 0 14px; }
    .st-brand { font-weight: 700; letter-spacing: 0.06em; color: #f0b85a; font-size: 13px; margin-right: 8px; }
    .st-left { background: #11161f; border-right: 1px solid #232d3c; overflow-y: auto; padding: 10px; display: flex; flex-direction: column; gap: 10px; }
    .st-view { position: relative; background: #0a0e14; overflow: hidden; }
    .st-right { background: #11161f; border-left: 1px solid #232d3c; display: flex; flex-direction: column; overflow: hidden; }
    .st-tabs { display: flex; border-bottom: 1px solid #232d3c; background: #151b26; }
    .st-tab { flex: 1; padding: 9px 4px; text-align: center; cursor: pointer; font-weight: 600; font-size: 11px; color: #8c9bb0; border-bottom: 2px solid transparent; user-select: none; }
    .st-tab.active { color: #f4c167; border-bottom-color: #f4c167; background: #1b2331; }
    .st-panel { flex: 1; overflow-y: auto; padding: 12px; display: none; flex-direction: column; gap: 10px; }
    .st-panel.active { display: flex; }
    .st-sec { background: #171e2a; border: 1px solid #263142; border-radius: 6px; padding: 9px; display: flex; flex-direction: column; gap: 7px; }
    .st-sec-title { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #9db0c9; display: flex; justify-content: space-between; align-items: center; }
    .st-btn { background: #222d3f; color: #e6edf5; border: 1px solid #35455e; border-radius: 4px; padding: 5px 9px; cursor: pointer; font-size: 11px; font-weight: 600; }
    .st-btn:hover { background: #2c3b52; }
    .st-btn.primary { background: #d69330; color: #111; border-color: #e6a947; }
    .st-btn.primary:hover { background: #e8a740; }
    .st-btn.danger { background: #592428; border-color: #84363c; }
    .st-btn.sm { padding: 3px 6px; font-size: 10px; }
    .st-row { display: flex; align-items: center; gap: 6px; }
    .st-row > label { flex: 0 0 78px; color: #9eb0c7; font-size: 11px; }
    .st-row > input[type="range"] { flex: 1; accent-color: #e5a33e; }
    .st-row > span.val { flex: 0 0 38px; text-align: right; font-family: monospace; font-size: 11px; color: #d6e2f0; }
    .st-select, .st-input { background: #0e131b; color: #e2eaf4; border: 1px solid #2d3b50; border-radius: 4px; padding: 4px 6px; font-size: 11px; width: 100%; }
    .st-tree { max-height: 220px; overflow-y: auto; display: flex; flex-direction: column; gap: 2px; }
    .st-item { padding: 4px 7px; border-radius: 4px; cursor: pointer; font-size: 11px; color: #b9c8db; display: flex; justify-content: space-between; }
    .st-item:hover { background: #1e2838; }
    .st-item.active { background: #2b3c54; color: #ffcf75; font-weight: 600; }
    .st-hud-bottom { position: absolute; left: 10px; bottom: 10px; background: rgba(12,16,23,0.82); border: 1px solid #283548; border-radius: 5px; padding: 6px 10px; font-size: 11px; color: #9db0c7; pointer-events: none; }
    .st-canvas-wrap { display: flex; justify-content: center; background: #0a0d12; padding: 8px; border-radius: 5px; border: 1px solid #293548; }
    #st-paint-canvas { width: 224px; height: 224px; image-rendering: pixelated; cursor: crosshair; border: 1px solid #44556f; }
    .st-swatches { display: grid; grid-template-columns: repeat(8, 1fr); gap: 4px; }
    .st-swatch { width: 100%; height: 20px; border-radius: 3px; border: 1px solid rgba(255,255,255,0.2); cursor: pointer; }
    .st-kf-list { display: flex; flex-wrap: wrap; gap: 4px; }
    .st-kf-chip { background: #222e42; border: 1px solid #3c4f6e; padding: 3px 6px; border-radius: 4px; font-size: 10px; cursor: pointer; display: flex; align-items: center; gap: 4px; }
    .st-kf-chip.active { background: #d69330; color: #111; border-color: #f4c167; font-weight: 700; }
    .st-card { background: #121822; border: 1px solid #2b384d; border-radius: 5px; padding: 7px; display: flex; flex-direction: column; gap: 4px; }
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
      <span class="st-brand">VILNIUS 3D ENGINE STUDIO</span>
      <select id="st-asset-select" class="st-select" style="width:200px"></select>
      <select id="st-atmo-select" class="st-select" style="width:130px">
        <option value="overcast">Overcast</option>
        <option value="night_rain" selected>Night Rain</option>
        <option value="autumn">Autumn</option>
        <option value="snow">Snow</option>
        <option value="heatwave">Heatwave</option>
        <option value="heavy_fog">Heavy Fog</option>
      </select>
      <button id="st-btn-wire" class="st-btn">Wireframe</button>
      <button id="st-btn-reset-cam" class="st-btn">Reset Cam</button>
      <div style="flex:1"></div>
      <button id="st-btn-export" class="st-btn primary">Copy TypeScript Code</button>
      <button id="st-btn-back" class="st-btn">Back to Game</button>
    </div>

    <div class="st-left">
      <div class="st-sec">
        <div class="st-sec-title"><span>Asset Hierarchy</span><span id="st-mesh-count">0</span></div>
        <div id="st-mesh-tree" class="st-tree"></div>
      </div>
      <div class="st-sec">
        <div class="st-sec-title"><span>Rig Joints / Pivots</span><span id="st-joint-count">0</span></div>
        <div id="st-joint-tree" class="st-tree"></div>
      </div>
      <div class="st-sec">
        <div class="st-sec-title"><span>Quick Procedural Gen</span></div>
        <button id="st-btn-proc-model" class="st-btn">Randomize Model & Palette</button>
        <button id="st-btn-reset-model" class="st-btn danger">Reset Current Asset</button>
      </div>
    </div>

    <div class="st-view" id="st-viewport">
      <div class="st-hud-bottom">LMB: Orbit · RMB: Pan · Wheel: Zoom · Click mesh to select & paint</div>
    </div>

    <div class="st-right">
      <div class="st-tabs">
        <div class="st-tab active" data-tab="model">Model</div>
        <div class="st-tab" data-tab="anim">Anim</div>
        <div class="st-tab" data-tab="tex">Texture</div>
        <div class="st-tab" data-tab="perks">Perks</div>
        <div class="st-tab" data-tab="ai">Behavior</div>
      </div>

      <!-- TAB 1: MODEL & TRANSFORM -->
      <div class="st-panel active" data-panel="model">
        <div class="st-sec">
          <div class="st-sec-title"><span>Selected Part</span><span id="st-sel-name">None</span></div>
          <div class="st-row"><label>Color</label><input id="st-m-color" type="color" value="#787e5c"><label style="flex:0 0 55px">Emissive</label><input id="st-m-emissive" type="color" value="#000000"></div>
          <div class="st-row"><label>Visible</label><input id="st-m-vis" type="checkbox" checked><label style="flex:0 0 65px">FlatShade</label><input id="st-m-flat" type="checkbox" checked></div>
        </div>
        <div class="st-sec">
          <div class="st-sec-title"><span>Scale (Size)</span></div>
          <div class="st-row"><label>Scale X</label><input id="st-m-sx" type="range" min="0.1" max="3" step="0.05" value="1"><span class="val" id="st-v-sx">1.00</span></div>
          <div class="st-row"><label>Scale Y</label><input id="st-m-sy" type="range" min="0.1" max="3" step="0.05" value="1"><span class="val" id="st-v-sy">1.00</span></div>
          <div class="st-row"><label>Scale Z</label><input id="st-m-sz" type="range" min="0.1" max="3" step="0.05" value="1"><span class="val" id="st-v-sz">1.00</span></div>
        </div>
        <div class="st-sec">
          <div class="st-sec-title"><span>Offset Position</span></div>
          <div class="st-row"><label>Pos X</label><input id="st-m-px" type="range" min="-1" max="1" step="0.02" value="0"><span class="val" id="st-v-px">0.00</span></div>
          <div class="st-row"><label>Pos Y</label><input id="st-m-py" type="range" min="-1" max="1" step="0.02" value="0"><span class="val" id="st-v-py">0.00</span></div>
          <div class="st-row"><label>Pos Z</label><input id="st-m-pz" type="range" min="-1" max="1" step="0.02" value="0"><span class="val" id="st-v-pz">0.00</span></div>
        </div>
        <div class="st-sec">
          <div class="st-sec-title"><span>Rotation (rad)</span></div>
          <div class="st-row"><label>Rot X</label><input id="st-m-rx" type="range" min="-3.14" max="3.14" step="0.05" value="0"><span class="val" id="st-v-rx">0.00</span></div>
          <div class="st-row"><label>Rot Y</label><input id="st-m-ry" type="range" min="-3.14" max="3.14" step="0.05" value="0"><span class="val" id="st-v-ry">0.00</span></div>
          <div class="st-row"><label>Rot Z</label><input id="st-m-rz" type="range" min="-3.14" max="3.14" step="0.05" value="0"><span class="val" id="st-v-rz">0.00</span></div>
        </div>
      </div>

      <!-- TAB 2: ANIMATION -->
      <div class="st-panel" data-panel="anim">
        <div class="st-sec">
          <div class="st-sec-title"><span>Mode</span></div>
          <div class="st-row">
            <button id="st-mode-kf" class="st-btn primary" style="flex:1">Keyframe Timeline</button>
            <button id="st-mode-proc" class="st-btn" style="flex:1">Procedural Sliders</button>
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
              <label>Duration</label><input id="st-kf-dur" type="range" min="0.4" max="3.0" step="0.1" value="1.2"><span class="val" id="st-v-dur">1.2s</span>
            </div>
            <div class="st-row">
              <button id="st-kf-add" class="st-btn" style="flex:1">+ Keyframe Here</button>
              <button id="st-kf-del" class="st-btn danger">Delete</button>
            </div>
            <div id="st-kf-list" class="st-kf-list"></div>
          </div>

          <div class="st-sec">
            <div class="st-sec-title"><span>Manual Joint Pose</span><span id="st-joint-sel-name">None</span></div>
            <div class="st-row"><label>Rot X</label><input id="st-j-rx" type="range" min="-2.5" max="2.5" step="0.04" value="0"><span class="val" id="st-v-jrx">0.00</span></div>
            <div class="st-row"><label>Rot Y</label><input id="st-j-ry" type="range" min="-2.5" max="2.5" step="0.04" value="0"><span class="val" id="st-v-jry">0.00</span></div>
            <div class="st-row"><label>Rot Z</label><input id="st-j-rz" type="range" min="-2.5" max="2.5" step="0.04" value="0"><span class="val" id="st-v-jrz">0.00</span></div>
            <div class="st-row"><label>Pos Y</label><input id="st-j-py" type="range" min="-0.6" max="0.6" step="0.02" value="0"><span class="val" id="st-v-jpy">0.00</span></div>
            <div class="st-row"><label>Pos Z</label><input id="st-j-pz" type="range" min="-0.5" max="0.5" step="0.02" value="0"><span class="val" id="st-v-jpz">0.00</span></div>
          </div>

          <div class="st-sec">
            <div class="st-sec-title"><span>Procedural Clip Generator</span></div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;">
              <button class="st-btn sm" data-gen-anim="idle">Combat Idle</button>
              <button class="st-btn sm" data-gen-anim="run">Tactical Run</button>
              <button class="st-btn sm" data-gen-anim="recoil">Heavy Recoil</button>
              <button class="st-btn sm" data-gen-anim="reload">Reload</button>
              <button class="st-btn sm" data-gen-anim="stagger">Hit Stagger</button>
              <button class="st-btn sm" data-gen-anim="random">Random Motion</button>
            </div>
          </div>
        </div>

        <div id="st-anim-proc-box" style="display:none;flex-direction:column;gap:8px;">
          <div class="st-sec">
            <div class="st-sec-title"><span>Live Procedural Engine Sliders</span></div>
            <div class="st-row"><label>Speed</label><input id="st-p-spd" type="range" min="0" max="12" step="0.2" value="4.5"><span class="val" id="st-v-pspd">4.5</span></div>
            <div class="st-row"><label>Stride Amp</label><input id="st-p-amp" type="range" min="0" max="1.2" step="0.05" value="0.56"><span class="val" id="st-v-pamp">0.56</span></div>
            <div class="st-row"><label>Crouch</label><input id="st-p-crouch" type="range" min="0" max="1" step="0.05" value="0"><span class="val" id="st-v-pcrouch">0.00</span></div>
            <div class="st-row"><label>Lean Fwd</label><input id="st-p-lean" type="range" min="-0.5" max="0.7" step="0.03" value="0.12"><span class="val" id="st-v-plean">0.12</span></div>
            <div class="st-row"><label>Recoil Kick</label><input id="st-p-rec" type="range" min="0" max="1.2" step="0.05" value="0"><span class="val" id="st-v-prec">0.00</span></div>
            <div class="st-row"><label>Body Bob</label><input id="st-p-bob" type="range" min="0" max="0.15" step="0.005" value="0.044"><span class="val" id="st-v-pbob">0.044</span></div>
          </div>
        </div>
      </div>

      <!-- TAB 3: TEXTURE PAINTER -->
      <div class="st-panel" data-panel="tex">
        <div class="st-sec">
          <div class="st-sec-title"><span>Live 32x32 Pixel Painter</span></div>
          <div class="st-canvas-wrap">
            <canvas id="st-paint-canvas" width="32" height="32"></canvas>
          </div>
          <div class="st-row">
            <input id="st-p-color" type="color" value="#787e5c" style="width:36px;height:24px;">
            <label style="flex:0 0 36px">Brush</label>
            <input id="st-p-bsize" type="range" min="1" max="4" step="1" value="1">
            <label style="flex:0 0 46px">MirrorX</label>
            <input id="st-p-mirror" type="checkbox">
          </div>
          <div id="st-swatches" class="st-swatches"></div>
          <div class="st-row">
            <button id="st-tex-apply" class="st-btn primary" style="flex:1">Apply to Selected Part</button>
            <button id="st-tex-apply-all" class="st-btn">All Parts</button>
          </div>
        </div>
        <div class="st-sec">
          <div class="st-sec-title"><span>Procedural Texture Generator</span></div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;">
            <button class="st-btn sm" data-gen-tex="camo">Tactical Camo</button>
            <button class="st-btn sm" data-gen-tex="armor">Scratched Armor</button>
            <button class="st-btn sm" data-gen-tex="wood">Wood Crate</button>
            <button class="st-btn sm" data-gen-tex="concrete">Wet Concrete</button>
            <button class="st-btn sm" data-gen-tex="rust">Rusted Metal</button>
            <button class="st-btn sm" data-gen-tex="blood">Dark Blood</button>
          </div>
        </div>
      </div>

      <!-- TAB 4: PERKS & PHYSICS MODIFIERS -->
      <div class="st-panel" data-panel="perks">
        <div class="st-sec">
          <div class="st-sec-title"><span>Create Perk / Ability / Physics</span><button id="st-perk-gen" class="st-btn sm primary">Procedural Gen</button></div>
          <div class="st-row"><label>Name</label><input id="st-pk-name" class="st-input" value="Heavy Breacher"></div>
          <div class="st-row">
            <label>Target</label>
            <select id="st-pk-target" class="st-select"><option value="player">Player</option><option value="enemy">Enemy</option></select>
          </div>
          <div class="st-row">
            <label>Trigger</label>
            <select id="st-pk-trig" class="st-select">
              <option value="always">Always Passive</option>
              <option value="on_hit">On Bullet Hit</option>
              <option value="on_kill">On Kill</option>
              <option value="on_dash">On Dash / Vault</option>
              <option value="on_reload">On Tactical Reload</option>
              <option value="low_hp">When HP &lt; 35%</option>
            </select>
          </div>
          <div class="st-row"><label>Damage x</label><input id="st-pk-dmg" type="range" min="0.4" max="3" step="0.05" value="1.25"><span class="val" id="st-v-pkdmg">1.25</span></div>
          <div class="st-row"><label>Knockback x</label><input id="st-pk-kb" type="range" min="0.2" max="4" step="0.1" value="1.6"><span class="val" id="st-v-pkkb">1.60</span></div>
          <div class="st-row"><label>Spread x</label><input id="st-pk-spr" type="range" min="0.2" max="2" step="0.05" value="0.85"><span class="val" id="st-v-pkspr">0.85</span></div>
          <div class="st-row"><label>Reload x</label><input id="st-pk-rel" type="range" min="0.3" max="2" step="0.05" value="0.8"><span class="val" id="st-v-pkrel">0.80</span></div>
          <div class="st-row"><label>Move Spd x</label><input id="st-pk-spd" type="range" min="0.5" max="2" step="0.05" value="1.15"><span class="val" id="st-v-pkspd">1.15</span></div>
          <div class="st-row"><label>Ragdoll x</label><input id="st-pk-rag" type="range" min="0.5" max="3.5" step="0.1" value="1.8"><span class="val" id="st-v-pkrag">1.80</span></div>
          <div class="st-row"><label>Penetration</label><input id="st-pk-pen" type="range" min="0" max="4" step="1" value="1"><span class="val" id="st-v-pkpen">1</span></div>
          <div class="st-row"><label>Ricochet %</label><input id="st-pk-ric" type="range" min="0" max="100" step="5" value="25"><span class="val" id="st-v-pkric">25%</span></div>
          <button id="st-perk-add" class="st-btn primary">+ Add Modifier</button>
        </div>
        <div id="st-perk-list" style="display:flex;flex-direction:column;gap:6px;"></div>
      </div>

      <!-- TAB 5: BEHAVIOR / AI MAPPER -->
      <div class="st-panel" data-panel="ai">
        <div class="st-sec">
          <div class="st-sec-title"><span>Behavior / AI Rule Mapper</span><button id="st-ai-gen" class="st-btn sm primary">Procedural AI</button></div>
          <div class="st-row">
            <label>Actor</label>
            <select id="st-ai-target" class="st-select"><option value="enemy">Enemy AI</option><option value="player">Player Reactive</option></select>
          </div>
          <div class="st-row">
            <label>IF</label>
            <select id="st-ai-cond" class="st-select">
              <option value="player_reloading">Player is reloading</option>
              <option value="hp_below_35">Self HP &lt; 35%</option>
              <option value="distance_lt_5m">Distance &lt; 5m</option>
              <option value="distance_gt_14m">Distance &gt; 14m</option>
              <option value="grenade_nearby">Grenade landed nearby</option>
              <option value="under_suppression">Under heavy gunfire</option>
              <option value="ally_killed">Nearby ally killed</option>
              <option value="on_high_ground">Target on high ground</option>
              <option value="shield_overheated">Shield overheated</option>
            </select>
          </div>
          <div class="st-row">
            <label>AND</label>
            <select id="st-ai-sub" class="st-select">
              <option value="always">(No extra condition)</option>
              <option value="has_cover_near">Cover within 6m</option>
              <option value="has_los">Has Line of Sight</option>
              <option value="outnumbered">Allies &lt;= 2</option>
              <option value="ammo_low">Ammo &lt; 30%</option>
            </select>
          </div>
          <div class="st-row">
            <label>DO</label>
            <select id="st-ai-act" class="st-select">
              <option value="rush_flank">Sprint &amp; Flank Side</option>
              <option value="retreat_cover">Retreat Behind Cover</option>
              <option value="suppress_fire">Suppressive Burst Fire</option>
              <option value="throw_grenade">Throw Frag / Flush Cover</option>
              <option value="dive_evade">Dive / Dash Away</option>
              <option value="brace_kneel">Kneel &amp; Tighten Aim</option>
              <option value="vault_push">Vault Low Cover &amp; Push</option>
            </select>
          </div>
          <div class="st-row">
            <label>DO NOT</label>
            <select id="st-ai-not" class="st-select">
              <option value="none">(No restriction)</option>
              <option value="do_not_advance">Do not advance in open</option>
              <option value="do_not_shoot_offscreen">Do not shoot off-screen</option>
              <option value="do_not_leave_cover">Do not leave cover</option>
              <option value="do_not_reload_exposed">Do not reload while exposed</option>
              <option value="do_not_melee">Do not melee lunge</option>
            </select>
          </div>
          <div class="st-row">
            <label>Physics/FX</label>
            <select id="st-ai-fx" class="st-select">
              <option value="none">Default Physics</option>
              <option value="sprint_lean">Heavy Forward Sprint Lean</option>
              <option value="stumble_back">Knockback / Stumble Check</option>
              <option value="smoke_screen">Deploy Smoke Puff</option>
              <option value="speed_boost">Move Speed +30%</option>
              <option value="callout_shout">Shout Lithuanian Callout</option>
            </select>
          </div>
          <button id="st-ai-add" class="st-btn primary">+ Add Behavior Rule</button>
        </div>
        <div id="st-ai-list" style="display:flex;flex-direction:column;gap:6px;"></div>
      </div>
    </div>

    <div id="st-modal-bg" class="st-modal-bg">
      <div class="st-modal">
        <div class="st-modal-head">
          <div class="st-row">
            <strong style="color:#f0b85a">Export TypeScript Code</strong>
            <select id="st-exp-kind" class="st-select" style="width:180px">
              <option value="all">All (Complete Bundle)</option>
              <option value="model">Model Overrides TS</option>
              <option value="anim">Animation Clip TS</option>
              <option value="tex">Procedural Texture TS</option>
              <option value="perks">Perks &amp; Physics TS</option>
              <option value="ai">Behavior / AI Rules TS</option>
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
  document.body.appendChild(app);

  // =========================================================================
  // THREE.JS VIEWPORT SETUP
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
  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
  });

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1018);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  const hemiLight = new THREE.HemisphereLight(0x8bb0d8, 0x1a222c, 0.9);
  const dirLight = new THREE.DirectionalLight(0xfff0dc, 1.2);
  dirLight.position.set(5, 9, 6);
  const rimLight = new THREE.PointLight(0xffb454, 1.6, 18);
  rimLight.position.set(-4, 3.5, -4);
  scene.add(hemiLight, dirLight, rimLight);

  const gridHelper = new THREE.GridHelper(12, 24, 0x3a4a62, 0x1c2533);
  scene.add(gridHelper);
  const floorDisk = new THREE.Mesh(
    new THREE.CircleGeometry(3.2, 32),
    new THREE.MeshPhongMaterial({ color: 0x181f28, specular: 0x3b4d63, shininess: 35 })
  );
  floorDisk.rotation.x = -Math.PI * 0.5;
  floorDisk.position.y = -0.005;
  scene.add(floorDisk);

  // Orbit Camera Controls (custom lightweight, zero extra imports)
  let camTheta = 0.55;
  let camPhi = 1.15;
  let camDist = 4.2;
  const camTarget = new THREE.Vector3(0, 1.0, 0);
  let dragMode: 'none' | 'orbit' | 'pan' = 'none';
  let lastMx = 0;
  let lastMy = 0;
  let pointerDownX = 0;
  let pointerDownY = 0;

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
  // STATE
  // =========================================================================
  const assetRoot = new THREE.Group();
  scene.add(assetRoot);

  let currentAssetId: AssetId = 'player_shotgun';
  let activeDisposable: (() => void) | null = null;
  let meshes: MeshEntry[] = [];
  let joints: JointEntry[] = [];
  let selectedMesh: MeshEntry | null = null;
  let selectedJoint: JointEntry | null = null;
  let wireframeOn = false;

  // Animation state
  let animMode: 'keyframe' | 'procedural' = 'keyframe';
  let animPlaying = false;
  let animTime = 0;
  let animDuration = 1.2;
  let keyframes: KeyframeEntry[] = [];
  let procTime = 0;
  const procParams = { speed: 4.5, amp: 0.56, crouch: 0, lean: 0.12, recoil: 0, bob: 0.044 };

  // Perks & AI Rules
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
        } else if (kind === 'armor') {
          const lum = 70 + Math.floor(r * 26);
          col = `rgb(${lum},${lum + 6},${lum + 8})`;
          if ((y === 1 || y === 30 || x === 1 || x === 30) && r > 0.25) col = '#2a3036';
          if (r > 0.94) col = '#b8c4cc';
        } else if (kind === 'wood') {
          const plank = Math.floor(y / 8);
          const lum = 108 + (plank % 2) * 14 + Math.floor(r * 18);
          col = y % 8 === 0 ? '#4d3622' : `rgb(${lum},${Math.floor(lum * 0.76)},${Math.floor(lum * 0.52)})`;
        } else if (kind === 'concrete') {
          const lum = 88 + Math.floor(r * 34);
          col = `rgb(${lum},${lum + 2},${lum + 5})`;
          if (r2 < 0.14) col = '#3c434a';
        } else if (kind === 'rust') {
          col = r2 < 0.35 ? '#6e3a24' : r2 < 0.7 ? '#4a4e52' : '#8c4c2a';
          if (r > 0.88) col = '#2c2f33';
        } else if (kind === 'blood') {
          const dist = Math.hypot(x - 16, y - 16) + r * 6;
          col = dist < 11 ? '#2b0608' : dist < 16 ? '#4a0c10' : '#63686d';
        }
        paintCtx.fillStyle = col;
        paintCtx.fillRect(x, y, 1, 1);
      }
    }
    liveTexture.needsUpdate = true;
  };
  paintProceduralTexture('camo');

  // =========================================================================
  // ASSET BUILDER (REAL ENGINE MODELS)
  // =========================================================================
  const buildPropGroup = (kind: AssetId): THREE.Group => {
    const g = new THREE.Group();
    const texSet = getMaterialTextureSet();
    const addBox = (
      name: string,
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      color: number,
      map?: THREE.Texture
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
      [
        [1.15, 0.32, 0.84], [1.15, 0.32, -0.84], [-1.15, 0.32, 0.84], [-1.15, 0.32, -0.84]
      ].forEach(([wx, wy, wz], idx) => {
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
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.13, 4.2, 6),
        new THREE.MeshLambertMaterial({ color: 0x2a3036 })
      );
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

  const loadAsset = (id: AssetId) => {
    currentAssetId = id;
    if (activeDisposable) {
      activeDisposable();
      activeDisposable = null;
    }
    while (assetRoot.children.length > 0) {
      assetRoot.remove(assetRoot.children[0]);
    }
    meshes = [];
    joints = [];
    selectedMesh = null;
    selectedJoint = null;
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
          joints.push({
            name: k,
            obj,
            baseRot: obj.rotation.clone(),
            basePos: obj.position.clone()
          });
        }
      }
      camTarget.set(0, 1.0, 0);
      camDist = 3.8;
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
        x: 0,
        z: 0,
        yaw: 0,
        armored,
        archetype,
        weapon,
        subArea: 'plaza',
        coverX: 0,
        coverZ: 0,
        hasCover: false,
        bossKind,
        isSquadLeader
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
            joints.push({
              name: k,
              obj,
              baseRot: obj.rotation.clone(),
              basePos: obj.position.clone()
            });
          }
        }
      }
      camTarget.set(0, id.startsWith('boss_') ? 1.3 : 1.0, 0);
      camDist = id.startsWith('boss_') ? 5.0 : 3.8;
    } else {
      const prop = buildPropGroup(id);
      assetRoot.add(prop);
      joints.push({
        name: 'propRoot',
        obj: prop,
        baseRot: prop.rotation.clone(),
        basePos: prop.position.clone()
      });
      camTarget.set(0, 1.1, 0);
      camDist = id === 'prop_lamp' || id === 'prop_fountain' ? 6.8 : 5.2;
    }

    // Collect all visible meshes for selection & painting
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
          basePos: mesh.position.clone(),
          baseRot: mesh.rotation.clone(),
          baseScale: mesh.scale.clone(),
          baseColor: colorHex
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
  // UI BINDINGS & SELECTION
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

  const renderTrees = () => {
    document.getElementById('st-mesh-count')!.textContent = String(meshes.length);
    document.getElementById('st-joint-count')!.textContent = String(joints.length);

    meshTreeEl.innerHTML = '';
    for (const m of meshes) {
      const div = document.createElement('div');
      div.className = 'st-item' + (selectedMesh === m ? ' active' : '');
      div.textContent = m.name;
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

  const syncModelInputs = () => {
    if (!selectedMesh) return;
    const m = selectedMesh.mesh;
    document.getElementById('st-sel-name')!.textContent = selectedMesh.name;
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshLambertMaterial;
    if (mat && mat.color) {
      (document.getElementById('st-m-color') as HTMLInputElement).value = '#' + mat.color.getHexString();
    }
    if (mat && mat.emissive) {
      (document.getElementById('st-m-emissive') as HTMLInputElement).value = '#' + mat.emissive.getHexString();
    }
    (document.getElementById('st-m-vis') as HTMLInputElement).checked = m.visible;
    (document.getElementById('st-m-flat') as HTMLInputElement).checked = Boolean(mat && mat.flatShading);

    const setS = (id: string, vid: string, val: number) => {
      (document.getElementById(id) as HTMLInputElement).value = val.toFixed(2);
      document.getElementById(vid)!.textContent = val.toFixed(2);
    };
    setS('st-m-sx', 'st-v-sx', m.scale.x);
    setS('st-m-sy', 'st-v-sy', m.scale.y);
    setS('st-m-sz', 'st-v-sz', m.scale.z);
    setS('st-m-px', 'st-v-px', m.position.x - selectedMesh.basePos.x);
    setS('st-m-py', 'st-v-py', m.position.y - selectedMesh.basePos.y);
    setS('st-m-pz', 'st-v-pz', m.position.z - selectedMesh.basePos.z);
    setS('st-m-rx', 'st-v-rx', m.rotation.x - selectedMesh.baseRot.x);
    setS('st-m-ry', 'st-v-ry', m.rotation.y - selectedMesh.baseRot.y);
    setS('st-m-rz', 'st-v-rz', m.rotation.z - selectedMesh.baseRot.z);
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

  // Model transform & color listeners
  const bindModelSlider = (id: string, vid: string, fn: (v: number) => void) => {
    const el = document.getElementById(id) as HTMLInputElement;
    el.addEventListener('input', () => {
      const v = parseFloat(el.value);
      document.getElementById(vid)!.textContent = v.toFixed(2);
      if (selectedMesh) fn(v);
    });
  };
  bindModelSlider('st-m-sx', 'st-v-sx', (v) => { selectedMesh!.mesh.scale.x = v; });
  bindModelSlider('st-m-sy', 'st-v-sy', (v) => { selectedMesh!.mesh.scale.y = v; });
  bindModelSlider('st-m-sz', 'st-v-sz', (v) => { selectedMesh!.mesh.scale.z = v; });
  bindModelSlider('st-m-px', 'st-v-px', (v) => { selectedMesh!.mesh.position.x = selectedMesh!.basePos.x + v; });
  bindModelSlider('st-m-py', 'st-v-py', (v) => { selectedMesh!.mesh.position.y = selectedMesh!.basePos.y + v; });
  bindModelSlider('st-m-pz', 'st-v-pz', (v) => { selectedMesh!.mesh.position.z = selectedMesh!.basePos.z + v; });
  bindModelSlider('st-m-rx', 'st-v-rx', (v) => { selectedMesh!.mesh.rotation.x = selectedMesh!.baseRot.x + v; });
  bindModelSlider('st-m-ry', 'st-v-ry', (v) => { selectedMesh!.mesh.rotation.y = selectedMesh!.baseRot.y + v; });
  bindModelSlider('st-m-rz', 'st-v-rz', (v) => { selectedMesh!.mesh.rotation.z = selectedMesh!.baseRot.z + v; });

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

  (document.getElementById('st-m-color') as HTMLInputElement).addEventListener('input', (ev) => {
    if (!selectedMesh) return;
    const mat = ensureUniqueMat(selectedMesh.mesh);
    mat.color.set((ev.target as HTMLInputElement).value);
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

  // Procedural Model Randomizer
  document.getElementById('st-btn-proc-model')!.addEventListener('click', () => {
    const palettes = [
      [0x4f5646, 0x787e5c, 0x2d3236, 0xa19476],
      [0x3b3533, 0x7e3430, 0x232629, 0x90969c],
      [0x2b3642, 0x45586b, 0x1e242b, 0x8aa2b5],
      [0x4c4438, 0x827258, 0x2b2824, 0xb8a482]
    ];
    const pal = palettes[Math.floor(Math.random() * palettes.length)];
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      if (m.name.toLowerCase().includes('shadow')) continue;
      const mat = ensureUniqueMat(m.mesh);
      mat.color.setHex(pal[i % pal.length]);
      const sc = 0.88 + Math.random() * 0.28;
      m.mesh.scale.set(m.baseScale.x * sc, m.baseScale.y * (0.92 + Math.random() * 0.18), m.baseScale.z * sc);
    }
    syncModelInputs();
  });

  document.getElementById('st-btn-reset-model')!.addEventListener('click', () => loadAsset(currentAssetId));

  // =========================================================================
  // ANIMATION SYSTEM (KEYFRAME + PROCEDURAL SLIDERS + AUTO-GENERATOR)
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
  };

  const sampleKeyframesAt = (t: number) => {
    if (keyframes.length === 0) return;
    const sorted = keyframes.slice().sort((a, b) => a.time - b.time);
    if (sorted.length === 1 || t <= sorted[0].time) {
      applyJointPoses(sorted[0].poses);
      return;
    }
    if (t >= sorted[sorted.length - 1].time) {
      applyJointPoses(sorted[sorted.length - 1].poses);
      return;
    }
    let a = sorted[0];
    let b = sorted[sorted.length - 1];
    for (let i = 0; i < sorted.length - 1; i++) {
      if (t >= sorted[i].time && t <= sorted[i + 1].time) {
        a = sorted[i];
        b = sorted[i + 1];
        break;
      }
    }
    const span = Math.max(0.0001, b.time - a.time);
    const u = (t - a.time) / span;
    const smooth = u * u * (3 - 2 * u);
    const blended: Record<string, JointPose> = {};
    for (const j of joints) {
      const pa = a.poses[j.name] ?? { rx: 0, ry: 0, rz: 0, py: 0, pz: 0 };
      const pb = b.poses[j.name] ?? { rx: 0, ry: 0, rz: 0, py: 0, pz: 0 };
      blended[j.name] = {
        rx: lerp(pa.rx, pb.rx, smooth),
        ry: lerp(pa.ry, pb.ry, smooth),
        rz: lerp(pa.rz, pb.rz, smooth),
        py: lerp(pa.py, pb.py, smooth),
        pz: lerp(pa.pz, pb.pz, smooth)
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
    const dur = preset === 'recoil' ? 0.5 : preset === 'run' ? 0.8 : 1.2;
    animDuration = dur;
    (document.getElementById('st-kf-dur') as HTMLInputElement).value = dur.toFixed(1);
    (document.getElementById('st-kf-scrub') as HTMLInputElement).max = dur.toFixed(2);
    document.getElementById('st-v-dur')!.textContent = `${dur.toFixed(1)}s`;

    const makeFrame = (t: number, fn: (name: string) => Partial<JointPose>): KeyframeEntry => {
      const poses: Record<string, JointPose> = {};
      for (const j of joints) {
        const p = fn(j.name);
        poses[j.name] = {
          rx: p.rx ?? 0,
          ry: p.ry ?? 0,
          rz: p.rz ?? 0,
          py: p.py ?? 0,
          pz: p.pz ?? 0
        };
      }
      return { time: Number(t.toFixed(2)), poses };
    };

    if (preset === 'idle') {
      keyframes.push(
        makeFrame(0, (n) => (n === 'torsoGroup' ? { py: 0, rx: 0.04 } : n === 'leftHipPivot' ? { rx: -0.14 } : n === 'rightHipPivot' ? { rx: 0.14 } : n.includes('Knee') ? { rx: 0.18 } : {})),
        makeFrame(dur * 0.5, (n) => (n === 'torsoGroup' ? { py: 0.03, rx: 0.02 } : n === 'leftHipPivot' ? { rx: -0.14 } : n === 'rightHipPivot' ? { rx: 0.14 } : n.includes('Knee') ? { rx: 0.18 } : {})),
        makeFrame(dur, (n) => (n === 'torsoGroup' ? { py: 0, rx: 0.04 } : n === 'leftHipPivot' ? { rx: -0.14 } : n === 'rightHipPivot' ? { rx: 0.14 } : n.includes('Knee') ? { rx: 0.18 } : {}))
      );
    } else if (preset === 'run') {
      keyframes.push(
        makeFrame(0, (n) => (n === 'leftHipPivot' ? { rx: -0.62 } : n === 'leftKneePivot' ? { rx: 0.35 } : n === 'rightHipPivot' ? { rx: 0.58 } : n === 'rightKneePivot' ? { rx: 0.72 } : n === 'torsoGroup' ? { rx: 0.18, py: 0.04 } : {})),
        makeFrame(dur * 0.5, (n) => (n === 'leftHipPivot' ? { rx: 0.58 } : n === 'leftKneePivot' ? { rx: 0.72 } : n === 'rightHipPivot' ? { rx: -0.62 } : n === 'rightKneePivot' ? { rx: 0.35 } : n === 'torsoGroup' ? { rx: 0.18, py: 0.04 } : {})),
        makeFrame(dur, (n) => (n === 'leftHipPivot' ? { rx: -0.62 } : n === 'leftKneePivot' ? { rx: 0.35 } : n === 'rightHipPivot' ? { rx: 0.58 } : n === 'rightKneePivot' ? { rx: 0.72 } : n === 'torsoGroup' ? { rx: 0.18, py: 0.04 } : {}))
      );
    } else if (preset === 'recoil') {
      keyframes.push(
        makeFrame(0, () => ({})),
        makeFrame(dur * 0.25, (n) => (n === 'torsoGroup' ? { rx: -0.16, ry: -0.18, py: -0.03 } : n.includes('rightShoulder') || n.includes('rightArm') ? { pz: -0.16, rx: -0.12 } : {})),
        makeFrame(dur, () => ({}))
      );
    } else if (preset === 'reload') {
      keyframes.push(
        makeFrame(0, () => ({})),
        makeFrame(dur * 0.35, (n) => (n === 'torsoGroup' ? { rx: 0.22, ry: 0.15 } : n.includes('leftShoulder') || n.includes('leftArm') ? { rx: -0.4, ry: -0.45 } : n.includes('rightShoulder') || n.includes('rightArm') ? { rx: 0.45 } : {})),
        makeFrame(dur * 0.7, (n) => (n === 'torsoGroup' ? { rx: 0.16, ry: 0.08 } : n.includes('leftShoulder') || n.includes('leftArm') ? { rx: -0.75, ry: -0.25 } : {})),
        makeFrame(dur, () => ({}))
      );
    } else if (preset === 'stagger') {
      keyframes.push(
        makeFrame(0, () => ({})),
        makeFrame(dur * 0.3, (n) => (n === 'torsoGroup' ? { rx: 0.45, ry: 0.52, py: -0.1 } : n === 'headGroup' ? { rx: 0.3, ry: -0.35 } : {})),
        makeFrame(dur, () => ({}))
      );
    } else {
      const seed = Math.random() * 10;
      keyframes.push(
        makeFrame(0, () => ({})),
        makeFrame(dur * 0.5, (n) => ({
          rx: Math.sin(seed + n.length) * 0.55,
          ry: Math.cos(seed + n.length * 2) * 0.45,
          rz: Math.sin(seed * 2 + n.length) * 0.25
        })),
        makeFrame(dur, () => ({}))
      );
    }

    animTime = 0;
    sampleKeyframesAt(0);
    renderKeyframeList();
  };

  // Joint manual pose sliders
  const bindJointSlider = (id: string, vid: string, fn: (v: number) => void) => {
    const el = document.getElementById(id) as HTMLInputElement;
    el.addEventListener('input', () => {
      const v = parseFloat(el.value);
      document.getElementById(vid)!.textContent = v.toFixed(2);
      if (selectedJoint) fn(v);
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
  document.getElementById('st-kf-add')!.addEventListener('click', () => {
    const poses = captureCurrentJointPoses();
    const existing = keyframes.find((k) => Math.abs(k.time - animTime) < 0.03);
    if (existing) existing.poses = poses;
    else keyframes.push({ time: Number(animTime.toFixed(2)), poses });
    renderKeyframeList();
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

  // Procedural Animation Sliders toggle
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

  const applyTextureToMesh = (m: THREE.Mesh) => {
    const mat = ensureUniqueMat(m);
    mat.map = liveTexture;
    mat.color.setHex(0xffffff);
    mat.needsUpdate = true;
  };
  document.getElementById('st-tex-apply')!.addEventListener('click', () => {
    if (selectedMesh) applyTextureToMesh(selectedMesh.mesh);
  });
  document.getElementById('st-tex-apply-all')!.addEventListener('click', () => {
    for (const m of meshes) {
      if (!m.name.toLowerCase().includes('shadow')) applyTextureToMesh(m.mesh);
    }
  });
  document.querySelectorAll<HTMLButtonElement>('[data-gen-tex]').forEach((btn) => {
    btn.addEventListener('click', () => paintProceduralTexture(btn.dataset.genTex!));
  });

  // =========================================================================
  // PERKS & PHYSICS MODIFIERS
  // =========================================================================
  const bindVal = (id: string, vid: string, suffix = '') => {
    const el = document.getElementById(id) as HTMLInputElement;
    el.addEventListener('input', () => {
      document.getElementById(vid)!.textContent = el.value + suffix;
    });
  };
  bindVal('st-pk-dmg', 'st-v-pkdmg');
  bindVal('st-pk-kb', 'st-v-pkkb');
  bindVal('st-pk-spr', 'st-v-pkspr');
  bindVal('st-pk-rel', 'st-v-pkrel');
  bindVal('st-pk-spd', 'st-v-pkspd');
  bindVal('st-pk-rag', 'st-v-pkrag');
  bindVal('st-pk-pen', 'st-v-pkpen');
  bindVal('st-pk-ric', 'st-v-pkric', '%');

  const renderPerks = () => {
    const el = document.getElementById('st-perk-list')!;
    el.innerHTML = '';
    for (const pk of perks) {
      const card = document.createElement('div');
      card.className = 'st-card';
      card.innerHTML = `
        <div class="st-row" style="justify-content:space-between">
          <strong style="color:#f4c167">${pk.name}</strong>
          <span style="font-size:10px;color:#8fa3bd">${pk.target.toUpperCase()} · ${pk.trigger}</span>
        </div>
        <div style="font-size:10px;color:#b8c7d9">
          DMG x${pk.damageMul} · KB x${pk.knockbackMul} · SPR x${pk.spreadMul} · REL x${pk.reloadMul} · SPD x${pk.moveSpeedMul} · RAG x${pk.ragdollForceMul} · PEN ${pk.penetration} · RIC ${pk.ricochetChance}%
        </div>
      `;
      const del = document.createElement('button');
      del.className = 'st-btn sm danger';
      del.textContent = 'Remove';
      del.style.alignSelf = 'flex-end';
      del.onclick = () => {
        const idx = perks.indexOf(pk);
        if (idx >= 0) perks.splice(idx, 1);
        renderPerks();
      };
      card.appendChild(del);
      el.appendChild(card);
    }
  };

  document.getElementById('st-perk-add')!.addEventListener('click', () => {
    const name = (document.getElementById('st-pk-name') as HTMLInputElement).value.trim() || 'Custom Perk';
    perks.push({
      id: name.toLowerCase().replace(/[^a-z0-9]+/g, '_') + '_' + (perks.length + 1),
      name,
      target: (document.getElementById('st-pk-target') as HTMLSelectElement).value as 'player' | 'enemy',
      trigger: (document.getElementById('st-pk-trig') as HTMLSelectElement).value,
      damageMul: parseFloat((document.getElementById('st-pk-dmg') as HTMLInputElement).value),
      knockbackMul: parseFloat((document.getElementById('st-pk-kb') as HTMLInputElement).value),
      spreadMul: parseFloat((document.getElementById('st-pk-spr') as HTMLInputElement).value),
      reloadMul: parseFloat((document.getElementById('st-pk-rel') as HTMLInputElement).value),
      fireIntervalMul: 1.0,
      moveSpeedMul: parseFloat((document.getElementById('st-pk-spd') as HTMLInputElement).value),
      ragdollForceMul: parseFloat((document.getElementById('st-pk-rag') as HTMLInputElement).value),
      penetration: parseInt((document.getElementById('st-pk-pen') as HTMLInputElement).value, 10),
      ricochetChance: parseInt((document.getElementById('st-pk-ric') as HTMLInputElement).value, 10),
      staggerSec: 0.35
    });
    renderPerks();
  });

  document.getElementById('st-perk-gen')!.addEventListener('click', () => {
    const prefixes = ['Švino', 'Geležinis', 'Taktinis', 'Šešėlio', 'Rotušės', 'Kinetinis'];
    const nouns = ['Smūgis', 'Rikošetas', 'Šturmas', 'Šarvas', 'Impulsas', 'Kalibras'];
    const trigs = ['always', 'on_hit', 'on_kill', 'on_dash', 'on_reload', 'low_hp'];
    const name = `${prefixes[Math.floor(Math.random() * prefixes.length)]} ${nouns[Math.floor(Math.random() * nouns.length)]}`;
    perks.push({
      id: `proc_${Date.now().toString(36)}`,
      name,
      target: Math.random() < 0.7 ? 'player' : 'enemy',
      trigger: trigs[Math.floor(Math.random() * trigs.length)],
      damageMul: Number((0.9 + Math.random() * 0.9).toFixed(2)),
      knockbackMul: Number((0.8 + Math.random() * 1.8).toFixed(2)),
      spreadMul: Number((0.55 + Math.random() * 0.75).toFixed(2)),
      reloadMul: Number((0.65 + Math.random() * 0.55).toFixed(2)),
      fireIntervalMul: Number((0.75 + Math.random() * 0.45).toFixed(2)),
      moveSpeedMul: Number((0.9 + Math.random() * 0.45).toFixed(2)),
      ragdollForceMul: Number((1.0 + Math.random() * 1.8).toFixed(2)),
      penetration: Math.floor(Math.random() * 3),
      ricochetChance: Math.floor(Math.random() * 10) * 10,
      staggerSec: Number((0.2 + Math.random() * 0.45).toFixed(2))
    });
    renderPerks();
  });

  // =========================================================================
  // BEHAVIOR / AI RULE MAPPER
  // =========================================================================
  const renderBehaviorRules = () => {
    const el = document.getElementById('st-ai-list')!;
    el.innerHTML = '';
    for (const r of behaviorRules) {
      const card = document.createElement('div');
      card.className = 'st-card';
      card.innerHTML = `
        <div class="st-row" style="justify-content:space-between">
          <strong style="color:#7bd4ff">[${r.target.toUpperCase()}] IF ${r.condition}</strong>
          <span style="font-size:10px;color:#8fa3bd">P${r.priority}</span>
        </div>
        <div style="font-size:10px;color:#cbd7e6">
          ${r.subCondition !== 'always' ? `AND <b>${r.subCondition}</b> -> ` : '-> '}
          DO <b style="color:#f4c167">${r.action}</b>
          ${r.restriction !== 'none' ? ` · <span style="color:#f08282">${r.restriction}</span>` : ''}
          ${r.physicsEffect !== 'none' ? ` · FX: ${r.physicsEffect}` : ''}
        </div>
      `;
      const del = document.createElement('button');
      del.className = 'st-btn sm danger';
      del.textContent = 'Remove';
      del.style.alignSelf = 'flex-end';
      del.onclick = () => {
        const idx = behaviorRules.indexOf(r);
        if (idx >= 0) behaviorRules.splice(idx, 1);
        renderBehaviorRules();
      };
      card.appendChild(del);
      el.appendChild(card);
    }
  };

  document.getElementById('st-ai-add')!.addEventListener('click', () => {
    behaviorRules.push({
      id: `rule_${behaviorRules.length + 1}`,
      target: (document.getElementById('st-ai-target') as HTMLSelectElement).value as 'enemy' | 'player',
      condition: (document.getElementById('st-ai-cond') as HTMLSelectElement).value,
      subCondition: (document.getElementById('st-ai-sub') as HTMLSelectElement).value,
      action: (document.getElementById('st-ai-act') as HTMLSelectElement).value,
      restriction: (document.getElementById('st-ai-not') as HTMLSelectElement).value,
      physicsEffect: (document.getElementById('st-ai-fx') as HTMLSelectElement).value,
      priority: behaviorRules.length + 1
    });
    renderBehaviorRules();
  });

  document.getElementById('st-ai-gen')!.addEventListener('click', () => {
    behaviorRules.push(
      {
        id: `rule_${Date.now()}_1`,
        target: 'enemy',
        condition: 'player_reloading',
        subCondition: 'has_los',
        action: 'rush_flank',
        restriction: 'do_not_shoot_offscreen',
        physicsEffect: 'sprint_lean',
        priority: 1
      },
      {
        id: `rule_${Date.now()}_2`,
        target: 'enemy',
        condition: 'grenade_nearby',
        subCondition: 'always',
        action: 'dive_evade',
        restriction: 'do_not_reload_exposed',
        physicsEffect: 'callout_shout',
        priority: 2
      },
      {
        id: `rule_${Date.now()}_3`,
        target: 'enemy',
        condition: 'hp_below_35',
        subCondition: 'has_cover_near',
        action: 'retreat_cover',
        restriction: 'do_not_advance',
        physicsEffect: 'smoke_screen',
        priority: 3
      }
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
        const hex = mat && mat.color ? '0x' + mat.color.getHexString() : '0xffffff';
        return `  '${m.name}': { color: ${hex}, scale: [${m.mesh.scale.x.toFixed(2)}, ${m.mesh.scale.y.toFixed(2)}, ${m.mesh.scale.z.toFixed(2)}], offset: [${(m.mesh.position.x - m.basePos.x).toFixed(2)}, ${(m.mesh.position.y - m.basePos.y).toFixed(2)}, ${(m.mesh.position.z - m.basePos.z).toFixed(2)}] },`;
      });
      blocks.push(`// === MODEL OVERRIDES (${currentAssetId}) ===\nexport const STUDIO_MODEL_OVERRIDES = {\n${partLines.join('\n')}\n};`);
    }

    if (kind === 'all' || kind === 'anim') {
      const kfJson = JSON.stringify({ duration: animDuration, keyframes }, null, 2);
      blocks.push(`// === ANIMATION CLIP (${currentAssetId}) ===\nexport const STUDIO_ANIM_CLIP = ${kfJson} as const;`);
    }

    if (kind === 'all' || kind === 'tex') {
      const dataUrl = paintCanvas.toDataURL('image/png');
      blocks.push(`// === PAINTED 32x32 PIXEL TEXTURE ===\nexport function createStudioTexture(): THREE.Texture {\n  const img = new Image();\n  img.src = '${dataUrl}';\n  const tex = new THREE.Texture(img);\n  tex.magFilter = THREE.NearestFilter;\n  tex.minFilter = THREE.NearestFilter;\n  tex.generateMipmaps = false;\n  tex.colorSpace = THREE.SRGBColorSpace;\n  img.onload = () => { tex.needsUpdate = true; };\n  return tex;\n}`);
    }

    if (kind === 'all' || kind === 'perks') {
      blocks.push(`// === PERKS & PHYSICS MODIFIERS ===\nexport const STUDIO_PERKS = ${JSON.stringify(perks, null, 2)} as const;`);
    }

    if (kind === 'all' || kind === 'ai') {
      const ruleCode = behaviorRules.map((r) => {
        return `  if (ctx.actor === '${r.target}' && ctx.${r.condition}${r.subCondition !== 'always' ? ` && ctx.${r.subCondition}` : ''}) {\n    return { action: '${r.action}', forbid: '${r.restriction}', fx: '${r.physicsEffect}' };\n  }`;
      }).join('\n');
      blocks.push(`// === BEHAVIOR / AI RULE MAPPER ===\nexport function evaluateStudioBehavior(ctx: Record<string, any>) {\n${ruleCode || '  // Add rules in Behavior tab'}\n  return null;\n}`);
    }

    return blocks.join('\n\n');
  };

  const modalBg = document.getElementById('st-modal-bg')!;
  const expKindEl = document.getElementById('st-exp-kind') as HTMLSelectElement;
  const expCodeEl = document.getElementById('st-exp-code')!;

  const refreshExport = () => {
    expCodeEl.textContent = buildExportTS(expKindEl.value);
  };
  document.getElementById('st-btn-export')!.addEventListener('click', () => {
    refreshExport();
    modalBg.classList.add('open');
  });
  expKindEl.addEventListener('change', refreshExport);
  document.getElementById('st-exp-close')!.addEventListener('click', () => modalBg.classList.remove('open'));
  document.getElementById('st-exp-copy')!.addEventListener('click', async () => {
    await navigator.clipboard.writeText(expCodeEl.textContent || '');
    const btn = document.getElementById('st-exp-copy')!;
    btn.textContent = 'Copied!';
    setTimeout(() => { btn.textContent = 'Copy to Clipboard'; }, 1200);
  });

  // =========================================================================
  // TABS, ATMOSPHERE, VIEWPORT INTERACTION
  // =========================================================================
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
      hemiLight.color.setHex(0x4c6c94);
      hemiLight.intensity = 0.65;
      dirLight.color.setHex(0x88b0dc);
      dirLight.intensity = 0.85;
      rimLight.intensity = 2.0;
    } else if (atmo === 'autumn') {
      scene.background = new THREE.Color(0x281f1a);
      hemiLight.color.setHex(0xdcb88e);
      hemiLight.intensity = 1.1;
      dirLight.color.setHex(0xffcf94);
      dirLight.intensity = 1.25;
      rimLight.intensity = 1.1;
    } else if (atmo === 'snow') {
      scene.background = new THREE.Color(0x6d7d8c);
      hemiLight.color.setHex(0xdbe8f5);
      hemiLight.intensity = 1.35;
      dirLight.color.setHex(0xf0f7ff);
      dirLight.intensity = 1.15;
      rimLight.intensity = 0.6;
    } else {
      scene.background = new THREE.Color(0x232a32);
      hemiLight.color.setHex(0xc8d4dc);
      hemiLight.intensity = 1.2;
      dirLight.color.setHex(0xfff1dc);
      dirLight.intensity = 1.2;
      rimLight.intensity = 0.9;
    }
  };
  (document.getElementById('st-atmo-select') as HTMLSelectElement).addEventListener('change', (ev) => {
    applyStudioAtmo((ev.target as HTMLSelectElement).value as AtmosphereId);
  });
  applyStudioAtmo('night_rain');

  document.getElementById('st-btn-wire')!.addEventListener('click', () => {
    wireframeOn = !wireframeOn;
    for (const m of meshes) {
      const mat = ensureUniqueMat(m.mesh);
      mat.wireframe = wireframeOn;
    }
  });

  document.getElementById('st-btn-reset-cam')!.addEventListener('click', () => {
    camTheta = 0.55;
    camPhi = 1.15;
    camDist = 4.0;
    camTarget.set(0, 1.0, 0);
    updateCamera();
  });

  document.getElementById('st-btn-back')!.addEventListener('click', () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('studio');
    window.location.href = url.toString();
  });

  // Orbit / Pan / Zoom / Click-to-Select Raycast
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const domEl = renderer.domElement;

  domEl.addEventListener('contextmenu', (e) => e.preventDefault());
  domEl.addEventListener('pointerdown', (e) => {
    dragMode = e.button === 2 || e.shiftKey ? 'pan' : 'orbit';
    lastMx = e.clientX;
    lastMy = e.clientY;
    pointerDownX = e.clientX;
    pointerDownY = e.clientY;
  });
  window.addEventListener('pointerup', (e) => {
    if (dragMode !== 'none' && Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY) < 5) {
      const rect = domEl.getBoundingClientRect();
      ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(meshes.map((m) => m.mesh), false);
      if (hits.length > 0) {
        const hitMesh = hits[0].object as THREE.Mesh;
        const found = meshes.find((m) => m.mesh === hitMesh);
        if (found) selectMesh(found);
      }
    }
    dragMode = 'none';
  });
  window.addEventListener('pointermove', (e) => {
    if (dragMode === 'none') return;
    const dx = e.clientX - lastMx;
    const dy = e.clientY - lastMy;
    lastMx = e.clientX;
    lastMy = e.clientY;
    if (dragMode === 'orbit') {
      camTheta -= dx * 0.008;
      camPhi = clamp(camPhi - dy * 0.008, 0.18, Math.PI * 0.49);
    } else {
      const panSpd = camDist * 0.0022;
      camTarget.x -= (dx * Math.cos(camTheta)) * panSpd;
      camTarget.z += (dx * Math.sin(camTheta)) * panSpd;
      camTarget.y = clamp(camTarget.y + dy * panSpd, 0.1, 4.5);
    }
    updateCamera();
  });
  domEl.addEventListener('wheel', (e) => {
    e.preventDefault();
    camDist = clamp(camDist * (1 + Math.sign(e.deltaY) * 0.1), 1.4, 14.0);
    updateCamera();
  }, { passive: false });

  // =========================================================================
  // MAIN STUDIO LOOP
  // =========================================================================
  loadAsset('player_shotgun');

  let prevTs = performance.now();
  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - prevTs) / 1000);
    prevTs = now;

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
    }

    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
