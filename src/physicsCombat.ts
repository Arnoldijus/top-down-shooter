# physicsCombat.ts — Pilnas Kodas su Shield, Armor ir Subalansuota Galia

import * as THREE from 'three';import { PhysicsWorld, WorldBox } from './physicsWorld';
export type WeaponForm = 'pistol' | 'uzi' | 'rifle';export type UpgradeId =
  | 'domino'
  | 'knockback'
  | 'rail_strike'
  | 'shock_ring'
  | 'mortar'
  | 'flechette'
  | 'pierce'
  | 'shield_break'
  | 'kinetic_shield'
  | 'steel_armor';export type WorkshopModId = 'tri_fan' | 'heavy_caliber' | 'shrapnel_core';
export interface UpgradeDef {
  id: UpgradeId;
  tag: 'ĮGŪDIS' | 'FIZIKA' | 'GYNYBA';
  name: string;
  stat: string;
  color: string;
  maxRank: number;
  svg: string;
}
export interface WorkshopModDef {
  id: WorkshopModId;
  name: string;
  stat: string;
  svg: string;
}
export interface MetaSaveData {
  dataPoints: number;
  runsPlayed: number;
  victories: number;
  bestTime: number;
  selectedWeapon: WeaponForm;
  unlockedUzi: boolean;
  unlockedRifle: boolean;
  extraFuelMod: boolean;
  unlocks: {
    baseVelocity: number;  // 0..5
    baseBlast: number;     // 0..5
    baseHp: number;        // 0..5
    magnetRange: number;   // 0..3
  };
}
export const UPGRADE_POOL: readonly UpgradeDef[] = [
  {
    id: 'kinetic_shield',
    tag: 'GYNYBA',
    name: 'KINETINIS SKYDAS',
    stat: '+25 SKYDAS · ATSISTATO PO 3.5s',
    color: '#6ec6ff',
    maxRank: 4,
    svg: '<svg viewBox="0 0 48 48" width="38" height="38"><path d="M24 6 L40 13 L40 26 C40 35 24 42 24 42 C24 42 8 35 8 26 L8 13 Z" fill="rgba(110,198,255,0.22)" stroke="#6ec6ff" stroke-width="2.6"/><path d="M24 13 L24 33 M16 23 L32 23" stroke="#d8f0ff" stroke-width="2.2"/></svg>'
  },
  {
    id: 'steel_armor',
    tag: 'GYNYBA',
    name: 'PLIENINIAI ŠARVAI',
    stat: '+35 ŠARVAI · -45% ŽALA · ATSISTATO LVL UP',
    color: '#e8b86a',
    maxRank: 4,
    svg: '<svg viewBox="0 0 48 48" width="38" height="38"><rect x="11" y="10" width="26" height="28" rx="4" fill="rgba(232,184,106,0.2)" stroke="#e8b86a" stroke-width="2.6"/><line x1="11" y1="19" x2="37" y2="19" stroke="#e8b86a" stroke-width="2"/><line x1="11" y1="29" x2="37" y2="29" stroke="#e8b86a" stroke-width="2"/></svg>'
  },
  {
    id: 'domino',
    tag: 'FIZIKA',
    name: 'DOMINO',
    stat: '+1 EILĖS GRIŪTIS · +15% IMPULSAS',
    color: '#e89b4a',
    maxRank: 4,
    svg: '<svg viewBox="0 0 48 48" width="38" height="38"><rect x="6" y="16" width="7" height="20" rx="2" fill="#e89b4a" transform="rotate(14 10 26)"/><rect x="17" y="16" width="7" height="20" rx="2" fill="#f2b86a" transform="rotate(24 20 26)"/><rect x="29" y="16" width="7" height="20" rx="2" fill="#ffd99e" transform="rotate(36 33 26)"/></svg>'
  },
  {
    id: 'knockback',
    tag: 'FIZIKA',
    name: 'IMPULSAS',
    stat: 'TĖKŠTI Į SIENĄ PRIEŠAI SPROGSTA',
    color: '#e6b86a',
    maxRank: 4,
    svg: '<svg viewBox="0 0 48 48" width="38" height="38"><path d="M6 24 L30 24 M22 15 L33 24 L22 33" fill="none" stroke="#e6b86a" stroke-width="3" stroke-linecap="round"/><line x1="39" y1="10" x2="39" y2="38" stroke="#8898a8" stroke-width="3.5"/><circle cx="35" cy="24" r="7" fill="none" stroke="#ff8c42" stroke-width="2" stroke-dasharray="3 2"/></svg>'
  },
  {
    id: 'rail_strike',
    tag: 'ĮGŪDIS',
    name: 'LINIJINIS SMŪGIS',
    stat: 'SUVERIA IR NUNEŠA 8M ATGAL',
    color: '#ffe28a',
    maxRank: 4,
    svg: '<svg viewBox="0 0 48 48" width="38" height="38"><line x1="4" y1="24" x2="44" y2="24" stroke="#ffe28a" stroke-width="4.5"/><circle cx="28" cy="24" r="5" fill="#e8564a"/><circle cx="35" cy="24" r="5" fill="#e8564a"/><circle cx="41" cy="24" r="4" fill="#ff9e42"/></svg>'
  },
  {
    id: 'shock_ring',
    tag: 'ĮGŪDIS',
    name: 'TVIRTOVĖS ŽIEDAS',
    stat: 'GRAVITACINIS PRESAS · KLAMPI SMALA',
    color: '#9f96e8',
    maxRank: 4,
    svg: '<svg viewBox="0 0 48 48" width="38" height="38"><circle cx="24" cy="24" r="18" fill="#9f96e8" opacity="0.22"/><circle cx="24" cy="24" r="18" fill="none" stroke="#9f96e8" stroke-width="2" stroke-dasharray="5 3"/><circle cx="24" cy="24" r="5" fill="#fff"/></svg>'
  },
  {
    id: 'mortar',
    tag: 'ĮGŪDIS',
    name: 'MINOSVAIDIS',
    stat: 'IŠMUŠA DUOBĘ · IŠSVAIDO KĖGLIUS',
    color: '#e87d4a',
    maxRank: 4,
    svg: '<svg viewBox="0 0 48 48" width="38" height="38"><circle cx="24" cy="28" r="14" fill="none" stroke="#e87d4a" stroke-width="2" stroke-dasharray="4 3"/><circle cx="24" cy="28" r="6" fill="#e87d4a" opacity="0.8"/><path d="M24 4 L24 22" stroke="#ffd8a8" stroke-width="2.5"/></svg>'
  },
  {
    id: 'flechette',
    tag: 'ĮGŪDIS',
    name: 'ADATŲ SALVĖ',
    stat: 'AUTO SALVĖ Į ARTIMIAUSIĄ ŠONĄ',
    color: '#8ac6e8',
    maxRank: 4,
    svg: '<svg viewBox="0 0 48 48" width="38" height="38"><circle cx="10" cy="24" r="4" fill="#d6e4f0"/><path d="M16 24 L42 12 M16 24 L44 20 M16 24 L44 28 M16 24 L42 36" stroke="#8ac6e8" stroke-width="2.2" stroke-linecap="round"/></svg>'
  },
  {
    id: 'pierce',
    tag: 'FIZIKA',
    name: 'SKVARBA',
    stat: '+1 PRAMUŠIMAS · +10% SPARTA',
    color: '#cfdbe6',
    maxRank: 4,
    svg: '<svg viewBox="0 0 48 48" width="38" height="38"><line x1="6" y1="36" x2="42" y2="12" stroke="#cfdbe6" stroke-width="3"/><polygon points="44,10 34,11 39,19" fill="#ffe28a"/><circle cx="24" cy="24" r="6" fill="none" stroke="#9eb2c4" stroke-width="1.8"/></svg>'
  },
  {
    id: 'shield_break',
    tag: 'FIZIKA',
    name: 'LAUŽYMAS',
    stat: '+45% SKYDŲ ŽALA · +15% KULKŲ ŽALA',
    color: '#8fe0a4',
    maxRank: 4,
    svg: '<svg viewBox="0 0 48 48" width="38" height="38"><path d="M14 10 L34 10 L34 26 L24 38 L14 26 Z" fill="none" stroke="#8fe0a4" stroke-width="2.5"/><path d="M24 10 L20 20 L27 24 L22 36" fill="none" stroke="#ffd88a" stroke-width="2.2"/></svg>'
  }
];
export const WORKSHOP_MODS: readonly WorkshopModDef[] = [
  {
    id: 'tri_fan',
    name: '3X VĖDUOKLĖ',
    stat: '3 KULKOS · -15% ŽALA',
    svg: '<svg viewBox="0 0 48 48" width="36" height="36"><path d="M10 24 L40 12 M10 24 L42 24 M10 24 L40 36" stroke="#f2b84b" stroke-width="2.6" stroke-linecap="round"/></svg>'
  },
  {
    id: 'heavy_caliber',
    name: 'SUNKUS KALIBRAS',
    stat: '+45% SMŪGIS · +2 PRAMUŠIMAI',
    svg: '<svg viewBox="0 0 48 48" width="36" height="36"><line x1="6" y1="24" x2="40" y2="24" stroke="#ffe28a" stroke-width="5" stroke-linecap="round"/></svg>'
  },
  {
    id: 'shrapnel_core',
    name: 'SKEVELDROS',
    stat: 'SMŪGIS SKALDO Į 3',
    svg: '<svg viewBox="0 0 48 48" width="36" height="36"><line x1="6" y1="24" x2="22" y2="24" stroke="#ffe28a" stroke-width="3"/><path d="M22 24 L40 12 M22 24 L42 24 M22 24 L40 36" stroke="#ff9e42" stroke-width="2.2"/></svg>'
  }
];
const META_STORAGE_KEY = 'vilnius_horde_arpg_meta_v5';
export function loadMetaSave(): MetaSaveData {
  try {
    const raw = localStorage.getItem(META_STORAGE_KEY);
    if (!raw) throw new Error('empty');
    const p = JSON.parse(raw) as Partial<MetaSaveData>;
    return {
      dataPoints: Math.max(0, Math.floor(p.dataPoints ?? 0)),
      runsPlayed: Math.max(0, Math.floor(p.runsPlayed ?? 0)),
      victories: Math.max(0, Math.floor(p.victories ?? 0)),
      bestTime: Math.max(0, Number(p.bestTime ?? 0)),
      selectedWeapon: p.selectedWeapon === 'uzi' && p.unlockedUzi ? 'uzi' : p.selectedWeapon === 'rifle' && p.unlockedRifle ? 'rifle' : 'pistol',
      unlockedUzi: Boolean(p.unlockedUzi),
      unlockedRifle: Boolean(p.unlockedRifle),
      extraFuelMod: Boolean(p.extraFuelMod),
      unlocks: {
        baseVelocity: Math.min(5, Math.max(0, Math.floor(p.unlocks?.baseVelocity ?? 0))),
        baseBlast: Math.min(5, Math.max(0, Math.floor(p.unlocks?.baseBlast ?? 0))),
        baseHp: Math.min(5, Math.max(0, Math.floor(p.unlocks?.baseHp ?? 0))),
        magnetRange: Math.min(3, Math.max(0, Math.floor(p.unlocks?.magnetRange ?? 0)))
      }
    };
  } catch {
    return {
      dataPoints: 0,
      runsPlayed: 0,
      victories: 0,
      bestTime: 0,
      selectedWeapon: 'pistol',
      unlockedUzi: false,
      unlockedRifle: false,
      extraFuelMod: false,
      unlocks: { baseVelocity: 0, baseBlast: 0, baseHp: 0, magnetRange: 0 }
    };
  }
}
export function saveMetaSave(data: MetaSaveData): void {
  try {
    localStorage.setItem(META_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
}
function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
// ============================================================================// 120 FPS FX POOL// ============================================================================interface TracerSeg {
  active: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  len: number;
  thick: number;
  life: number;
  maxLife: number;
  color: number;
}
interface ChipPart {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: number;
}
interface ShellCasing {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotY: number;
  life: number;
  maxLife: number;
  stamped: boolean;
}
interface ShockRingFx {
  active: boolean;
  x: number;
  z: number;
  maxR: number;
  life: number;
  maxLife: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}
export interface PendingMortar {
  active: boolean;
  x: number;
  z: number;
  radius: number;
  damage: number;
  timer: number;
  maxTimer: number;
  group: THREE.Group;
  fillMesh: THREE.Mesh;
  outerMat: THREE.MeshBasicMaterial;
}
export class PhysicsFx {
  readonly group = new THREE.Group();

  private readonly tracerMesh: THREE.InstancedMesh;
  private readonly tracers: TracerSeg[] = [];
  private prevTracers = 0;

  private readonly chipMesh: THREE.InstancedMesh;
  private readonly chips: ChipPart[] = [];
  private prevChips = 0;

  private readonly shellMesh: THREE.InstancedMesh;
  private readonly shells: ShellCasing[] = [];
  private prevShells = 0;

  private readonly rings: ShockRingFx[] = [];
  readonly mortars: PendingMortar[] = [];
  private readonly flashLight: THREE.PointLight;
  private flashTimer = 0;

  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpColor = new THREE.Color();

  constructor() {
    const tGeo = new THREE.BoxGeometry(0.068, 0.068, 1.0);
    const tMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 });
    this.tracerMesh = new THREE.InstancedMesh(tGeo, tMat, 120);
    this.tracerMesh.frustumCulled = false;
    this.tracerMesh.count = 0;
    this.tracerMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.tracerMesh);
    for (let i = 0; i < 120; i++) {
      this.tracers.push({ active: false, x: 0, y: 1.1, z: 0, yaw: 0, len: 1, thick: 1, life: 0, maxLife: 0.065, color: 0xffe4a0 });
    }

    const cGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    const cMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.chipMesh = new THREE.InstancedMesh(cGeo, cMat, 340);
    this.chipMesh.frustumCulled = false;
    this.chipMesh.count = 0;
    this.chipMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.chipMesh);
    for (let i = 0; i < 340; i++) {
      this.chips.push({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.35, size: 1, color: 0xffffff });
    }

    const sGeo = new THREE.BoxGeometry(0.06, 0.06, 0.16);
    const sMat = new THREE.MeshBasicMaterial({ color: 0xd9b66c });
    this.shellMesh = new THREE.InstancedMesh(sGeo, sMat, 56);
    this.shellMesh.frustumCulled = false;
    this.shellMesh.count = 0;
    this.shellMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.shellMesh);
    for (let i = 0; i < 56; i++) {
      this.shells.push({ active: false, x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, rotY: 0, life: 0, maxLife: 0.85, stamped: false });
    }

    const rGeo = new THREE.RingGeometry(0.84, 1.0, 32);
    rGeo.rotateX(-Math.PI * 0.5);
    for (let i = 0; i < 18; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xe6cfa8,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(rGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.rings.push({ active: false, x: 0, z: 0, maxR: 3, life: 0, maxLife: 0.26, mesh, mat });
    }

    const mOuterGeo = new THREE.RingGeometry(0.93, 1.0, 32);
    mOuterGeo.rotateX(-Math.PI * 0.5);
    const mFillGeo = new THREE.CircleGeometry(0.94, 32);
    mFillGeo.rotateX(-Math.PI * 0.5);
    for (let i = 0; i < 6; i++) {
      const grp = new THREE.Group();
      const outerMat = new THREE.MeshBasicMaterial({
        color: 0xff8c42,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const outerMesh = new THREE.Mesh(mOuterGeo, outerMat);
      outerMesh.position.y = 0.08;
      const fillMesh = new THREE.Mesh(
        mFillGeo,
        new THREE.MeshBasicMaterial({
          color: 0xff7838,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false
        })
      );
      fillMesh.position.y = 0.06;
      grp.add(outerMesh, fillMesh);
      grp.visible = false;
      this.group.add(grp);
      this.mortars.push({
        active: false,
        x: 0,
        z: 0,
        radius: 5,
        damage: 90,
        timer: 0,
        maxTimer: 0.62,
        group: grp,
        fillMesh,
        outerMat
      });
    }

    this.flashLight = new THREE.PointLight(0xffd79e, 0, 18, 1.6);
    this.group.add(this.flashLight);
  }

  clear(): void {
    for (const t of this.tracers) t.active = false;
    for (const c of this.chips) c.active = false;
    for (const s of this.shells) s.active = false;
    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
    }
    for (const m of this.mortars) {
      m.active = false;
      m.group.visible = false;
    }
    this.tracerMesh.count = 0;
    this.chipMesh.count = 0;
    this.shellMesh.count = 0;
    this.flashLight.intensity = 0;
  }

  queueMortar(x: number, z: number, radius: number, damage: number, delay = 0.62): void {
    const slot = this.mortars.find((m) => !m.active) ?? this.mortars[0];
    slot.active = true;
    slot.x = x;
    slot.z = z;
    slot.radius = radius;
    slot.damage = damage;
    slot.timer = delay;
    slot.maxTimer = delay;
    slot.group.position.set(x, 0, z);
    slot.group.scale.setScalar(radius);
    slot.fillMesh.scale.setScalar(0.05);
    slot.group.visible = true;
  }

  spawnTracer(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    color = 0xffe4a0,
    thick = 1.0,
    maxLife = 0.065
  ): void {
    const slot = this.tracers.find((t) => !t.active) ?? this.tracers[0];
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.max(0.18, Math.hypot(dx, dz));
    slot.active = true;
    slot.x = (x1 + x2) * 0.5;
    slot.y = (y1 + y2) * 0.5;
    slot.z = (z1 + z2) * 0.5;
    slot.yaw = Math.atan2(dx, dz);
    slot.len = len;
    slot.thick = thick;
    slot.life = 0;
    slot.maxLife = maxLife;
    slot.color = color;
  }

  spawnChips(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    count: number,
    color: number,
    speed = 6.2,
    size = 1.0
  ): void {
    const baseAng = Math.atan2(dirX, dirZ);
    for (let k = 0; k < count; k++) {
      let slot: ChipPart | null = null;
      for (let i = 0; i < this.chips.length; i++) {
        if (!this.chips[i].active) {
          slot = this.chips[i];
          break;
        }
      }
      if (!slot) slot = this.chips[Math.floor(Math.random() * this.chips.length)];
      const ang = baseAng + (Math.random() - 0.5) * 1.65;
      const spd = speed * (0.45 + Math.random() * 0.85);
      slot.active = true;
      slot.x = x + (Math.random() - 0.5) * 0.2;
      slot.y = y + (Math.random() - 0.5) * 0.18;
      slot.z = z + (Math.random() - 0.5) * 0.2;
      slot.vx = Math.sin(ang) * spd;
      slot.vy = 1.8 + Math.random() * 3.8;
      slot.vz = Math.cos(ang) * spd;
      slot.life = 0;
      slot.maxLife = 0.22 + Math.random() * 0.26;
      slot.size = size * (0.7 + Math.random() * 0.65);
      slot.color = color;
    }
  }

  spawnShell(x: number, y: number, z: number, ejectX: number, ejectZ: number, speedMul = 1.0): void {
    let slot = this.shells.find((s) => !s.active);
    if (!slot) slot = this.shells.reduce((a, b) => (b.life > a.life ? b : a), this.shells[0]);
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    const spd = (2.6 + Math.random() * 1.3) * speedMul;
    slot.vx = ejectX * spd + (Math.random() - 0.5) * 0.8 * speedMul;
    slot.vy = (2.4 + Math.random() * 1.0) * (0.85 + 0.15 * speedMul);
    slot.vz = ejectZ * spd + (Math.random() - 0.5) * 0.8 * speedMul;
    slot.rotY = Math.random() * Math.PI * 2;
    slot.life = 0;
    slot.maxLife = 0.85;
    slot.stamped = false;
  }

  spawnShockRing(x: number, z: number, maxR: number, color = 0xe8d4b0, duration = 0.26): void {
    const slot = this.rings.find((r) => !r.active) ?? this.rings[0];
    slot.active = true;
    slot.x = x;
    slot.z = z;
    slot.maxR = maxR;
    slot.life = 0;
    slot.maxLife = duration;
    slot.mat.color.setHex(color);
    slot.mat.opacity = 0.82;
    slot.mesh.position.set(x, 0.08, z);
    slot.mesh.scale.setScalar(0.35);
    slot.mesh.visible = true;
  }

  triggerFlash(x: number, y: number, z: number, color = 0xffd79e, intensity = 5.5, duration = 0.06): void {
    this.flashLight.position.set(x, y, z);
    this.flashLight.color.setHex(color);
    this.flashLight.intensity = intensity;
    this.flashTimer = duration;
  }

  update(
    dt: number,
    world?: PhysicsWorld,
    onMortarImpact?: (x: number, z: number, radius: number, damage: number) => void
  ): void {
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) this.flashLight.intensity = 0;
    }

    for (let i = 0; i < this.mortars.length; i++) {
      const m = this.mortars[i];
      if (!m.active) continue;
      m.timer -= dt;
      const progress = Math.min(1, 1 - m.timer / m.maxTimer);
      m.fillMesh.scale.setScalar(Math.max(0.05, progress));
      m.outerMat.opacity = 0.65 + progress * 0.35;
      if (m.timer <= 0) {
        m.active = false;
        m.group.visible = false;
        onMortarImpact?.(m.x, m.z, m.radius, m.damage);
      }
    }

    let tc = 0;
    for (let i = 0; i < this.tracers.length; i++) {
      const t = this.tracers[i];
      if (!t.active) continue;
      t.life += dt;
      if (t.life >= t.maxLife) {
        t.active = false;
        continue;
      }
      const w = (1 - t.life / t.maxLife) * t.thick;
      this.tmpPos.set(t.x, t.y, t.z);
      this.tmpEuler.set(0, t.yaw, 0);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.set(w, w, t.len);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.tracerMesh.setMatrixAt(tc, this.tmpMat);
      this.tracerMesh.setColorAt(tc, this.tmpColor.setHex(t.color));
      tc++;
    }
    this.tracerMesh.count = tc;
    if (tc > 0 || this.prevTracers > 0) {
      this.tracerMesh.instanceMatrix.needsUpdate = true;
      if (this.tracerMesh.instanceColor) this.tracerMesh.instanceColor.needsUpdate = true;
    }
    this.prevTracers = tc;

    let cc = 0;
    for (let i = 0; i < this.chips.length; i++) {
      const c = this.chips[i];
      if (!c.active) continue;
      c.life += dt;
      if (c.life >= c.maxLife) {
        c.active = false;
        continue;
      }
      c.vy -= 15.0 * dt;
      c.x += c.vx * dt;
      c.y = Math.max(0.04, c.y + c.vy * dt);
      c.z += c.vz * dt;
      if (c.y <= 0.05) {
        c.vx *= 0.65;
        c.vz *= 0.65;
      }
      const s = c.size * Math.max(0.05, 1 - c.life / c.maxLife);
      this.tmpPos.set(c.x, c.y, c.z);
      this.tmpEuler.set(c.life * 8, c.life * 10, 0);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.setScalar(s);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.chipMesh.setMatrixAt(cc, this.tmpMat);
      this.chipMesh.setColorAt(cc, this.tmpColor.setHex(c.color));
      cc++;
    }
    this.chipMesh.count = cc;
    if (cc > 0 || this.prevChips > 0) {
      this.chipMesh.instanceMatrix.needsUpdate = true;
      if (this.chipMesh.instanceColor) this.chipMesh.instanceColor.needsUpdate = true;
    }
    this.prevChips = cc;

    let sc = 0;
    for (let i = 0; i < this.shells.length; i++) {
      const s = this.shells[i];
      if (!s.active) continue;
      s.life += dt;
      if (s.life >= s.maxLife) {
        if (!s.stamped && world) {
          world.stampDecal(s.x, s.z, 0.08, 0.19, s.rotY, 0xc8a458, 0.028);
        }
        s.active = false;
        continue;
      }
      if (s.y > 0.04 || Math.abs(s.vy) > 0.1) {
        s.vy -= 14.5 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        s.rotY += dt * 11;
        if (s.y <= 0.04) {
          s.y = 0.04;
          s.vy = Math.abs(s.vy) > 0.9 ? -s.vy * 0.36 : 0;
          s.vx *= 0.55;
          s.vz *= 0.55;
        }
      }
      this.tmpPos.set(s.x, s.y, s.z);
      this.tmpEuler.set(0, s.rotY, 0);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.setScalar(1);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.shellMesh.setMatrixAt(sc, this.tmpMat);
      sc++;
    }
    this.shellMesh.count = sc;
    if (sc > 0 || this.prevShells > 0) {
      this.shellMesh.instanceMatrix.needsUpdate = true;
    }
    this.prevShells = sc;

    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (!r.active) continue;
      r.life += dt;
      if (r.life >= r.maxLife) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const t = r.life / r.maxLife;
      const ease = 1 - Math.pow(1 - t, 2.2);
      r.mesh.scale.setScalar(0.35 + (r.maxR - 0.35) * ease);
      r.mat.opacity = (1 - t) * 0.78;
    }
  }
}
// ============================================================================// SPATIAL-GRID 2D BALLISTICS (PUSHABLE FUEL CISTERNS + WEIGHTY IMPACT)// ============================================================================export interface Bullet {
  active: boolean;
  isFragment: boolean;
  isHeavy: boolean;
  isOvercharged: boolean;
  isBraced: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  speed: number;
  damage: number;
  knockback: number;
  pierceLeft: number;
  bouncesLeft: number;
  bounceCount: number;
  life: number;
  maxLife: number;
  color: number;
  scaleW: number;
  scaleL: number;
  ignoreBoxId: number;
  hitEnemyIds: Set<number>;
}
export interface EnemyHitCandidate {
  id: number;
  x: number;
  z: number;
  radius: number;
}
export interface BallisticCallbacks {
  queryEnemyCandidates: (minX: number, maxX: number, minZ: number, maxZ: number, out: EnemyHitCandidate[]) => number;
  onBulletHitEnemy: (
    enemyId: number,
    bullet: Bullet,
    hitX: number,
    hitZ: number,
    dirX: number,
    dirZ: number
  ) => { reflected: boolean; nx: number; nz: number; shieldShattered: boolean; killed: boolean };
  onBoxShattered: (box: WorldBox, dirX: number, dirZ: number) => void;
  onFuelDetonated: (box: WorldBox) => void;
}
const MAX_BULLETS = 240;
export class BallisticSystem {
  readonly group = new THREE.Group();
  readonly bullets: Bullet[] = [];

  private readonly bulletMesh: THREE.InstancedMesh;
  private prevBullets = 0;
  private readonly candScratch: EnemyHitCandidate[] = [];
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpColor = new THREE.Color();

  constructor() {
    const bGeo = new THREE.BoxGeometry(0.11, 0.085, 0.72);
    const bMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.bulletMesh = new THREE.InstancedMesh(bGeo, bMat, MAX_BULLETS);
    this.bulletMesh.frustumCulled = false;
    this.bulletMesh.count = 0;
    this.bulletMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.bulletMesh);

    for (let i = 0; i < MAX_BULLETS; i++) {
      this.bullets.push({
        active: false,
        isFragment: false,
        isHeavy: false,
        isOvercharged: false,
        isBraced: false,
        x: 0,
        z: 0,
        vx: 0,
        vz: 0,
        speed: 38,
        damage: 20,
        knockback: 4,
        pierceLeft: 1,
        bouncesLeft: 1,
        bounceCount: 0,
        life: 0,
        maxLife: 1.35,
        color: 0xffd97d,
        scaleW: 1,
        scaleL: 1,
        ignoreBoxId: -1,
        hitEnemyIds: new Set<number>()
      });
    }
  }

  clear(): void {
    for (const b of this.bullets) b.active = false;
    this.bulletMesh.count = 0;
    this.prevBullets = 0;
    this.bulletMesh.instanceMatrix.needsUpdate = true;
  }

  spawnBullet(opts: {
    isFragment?: boolean;
    isHeavy?: boolean;
    isOvercharged?: boolean;
    isBraced?: boolean;
    x: number;
    z: number;
    dirX: number;
    dirZ: number;
    speed: number;
    damage: number;
    knockback: number;
    pierceLeft: number;
    bouncesLeft: number;
    maxLife?: number;
    color?: number;
    scaleW?: number;
    scaleL?: number;
    ignoreBoxId?: number;
  }): void {
    let slot: Bullet | null = null;
    let oldest = this.bullets[0];
    for (let i = 0; i < this.bullets.length; i++) {
      const b = this.bullets[i];
      if (!b.active) {
        slot = b;
        break;
      }
      if (b.life > oldest.life) oldest = b;
    }
    if (!slot) slot = oldest;
    slot.active = true;
    slot.isFragment = Boolean(opts.isFragment);
    slot.isHeavy = Boolean(opts.isHeavy);
    slot.isOvercharged = Boolean(opts.isOvercharged);
    slot.isBraced = Boolean(opts.isBraced);
    slot.x = opts.x;
    slot.z = opts.z;
    slot.vx = opts.dirX * opts.speed;
    slot.vz = opts.dirZ * opts.speed;
    slot.speed = opts.speed;
    slot.damage = opts.damage;
    slot.knockback = opts.knockback;
    slot.pierceLeft = opts.pierceLeft;
    slot.bouncesLeft = opts.bouncesLeft;
    slot.bounceCount = 0;
    slot.life = 0;
    slot.maxLife = opts.maxLife ?? (opts.isFragment ? 0.36 : 1.25);
    slot.color = opts.color ?? 0xffd97d;
    slot.scaleW = opts.scaleW ?? (opts.isOvercharged ? 1.55 : opts.isHeavy ? 1.3 : opts.isFragment ? 0.72 : 1.0);
    slot.scaleL = opts.scaleL ?? (opts.isOvercharged ? 1.85 : opts.isHeavy ? 1.55 : opts.isFragment ? 0.65 : 1.0);
    slot.ignoreBoxId = opts.ignoreBoxId ?? -1;
    slot.hitEnemyIds.clear();
  }

  spawnFragmentCone(
    x: number,
    z: number,
    dirX: number,
    dirZ: number,
    count: number,
    damage: number,
    speed: number,
    color: number,
    ignoreBoxId = -1
  ): void {
    const baseAng = Math.atan2(dirX, dirZ);
    for (let k = 0; k < count; k++) {
      const frac = count > 1 ? k / (count - 1) - 0.5 : 0;
      const ang = baseAng + frac * 0.75 + (Math.random() - 0.5) * 0.14;
      this.spawnBullet({
        isFragment: true,
        x: x + Math.sin(ang) * 0.18,
        z: z + Math.cos(ang) * 0.18,
        dirX: Math.sin(ang),
        dirZ: Math.cos(ang),
        speed: speed * (0.85 + Math.random() * 0.3),
        damage,
        knockback: 3.8,
        pierceLeft: 2,
        bouncesLeft: 0,
        maxLife: 0.36,
        color,
        ignoreBoxId
      });
    }
  }

  update(
    dt: number,
    player: PhysicsPlayer,
    world: PhysicsWorld,
    fx: PhysicsFx,
    cbs: BallisticCallbacks
  ): void {
    const hasShrapnelMod = player.hasWorkshop('shrapnel_core');
    let activeCount = 0;

    for (let i = 0; i < this.bullets.length; i++) {
      const b = this.bullets[i];
      if (!b.active) continue;

      b.life += dt;
      if (b.life >= b.maxLife || b.speed < 4.5) {
        b.active = false;
        continue;
      }

      if (b.isFragment) {
        const drag = Math.max(0.2, 1 - dt * 2.5);
        b.vx *= drag;
        b.vz *= drag;
      }

      b.speed = Math.hypot(b.vx, b.vz);
      if (b.speed < 4.5) {
        b.active = false;
        continue;
      }

      const dirX = b.vx / b.speed;
      const dirZ = b.vz / b.speed;
      const stepDist = b.speed * dt;
      let nextX = b.x + dirX * stepDist;
      let nextZ = b.z + dirZ * stepDist;

      // 1. Check World Obstacle & Fuel Cistern Raycast
      const wallHit = world.raycastBoxes(b.x, b.z, dirX, dirZ, stepDist, b.ignoreBoxId);
      if (wallHit) {
        const box = wallHit.box;
        if (box.material === 'fuel') {
          if (b.isHeavy || b.isOvercharged || b.isBraced) {
            world.pushFuelBox(box, dirX * (b.knockback * 1.4), dirZ * (b.knockback * 1.4));
            fx.spawnChips(wallHit.x, 1.0, wallHit.z, -dirX, -dirZ, 6, 0xff9e42, 6.0, 0.9);
          } else {
            const res = world.damageBox(box, b.damage * 1.5);
            fx.spawnChips(wallHit.x, 1.0, wallHit.z, -dirX, -dirZ, 8, 0xff9e42, 6.5, 0.9);
            if (res.destroyedNow) cbs.onFuelDetonated(box);
          }
          b.active = false;
          continue;
        }

        if (box.isPorticoColumn) {
          world.stampPorticoChip(box, wallHit.x, wallHit.z);
        }

        const dmgRes = world.damageBox(box, b.damage);
        if (dmgRes.destroyedNow) {
          cbs.onBoxShattered(box, dirX, dirZ);
          if (b.pierceLeft > 0) {
            b.pierceLeft--;
            b.ignoreBoxId = box.id;
          } else {
            b.active = false;
            continue;
          }
        } else if (b.bouncesLeft > 0) {
          b.bouncesLeft--;
          b.bounceCount++;
          b.ignoreBoxId = box.id;
          const dot = dirX * wallHit.nx + dirZ * wallHit.nz;
          const rx = dirX - 2 * dot * wallHit.nx;
          const rz = dirZ - 2 * dot * wallHit.nz;
          b.speed *= 0.85;
          b.vx = rx * b.speed;
          b.vz = rz * b.speed;
          b.x = wallHit.x + wallHit.nx * 0.08;
          b.z = wallHit.z + wallHit.nz * 0.08;
          fx.spawnChips(wallHit.x, 1.0, wallHit.z, wallHit.nx, wallHit.nz, 5, 0xd8d2c6, 5.4, 0.85);
          nextX = b.x;
          nextZ = b.z;
        } else {
          fx.spawnChips(wallHit.x, 1.0, wallHit.z, wallHit.nx, wallHit.nz, 5, 0xd8d2c6, 5.2, 0.8);
          b.active = false;
          continue;
        }
      }

      // 2. Check Enemy Candidates along segment
      const pad = 0.9;
      const minX = Math.min(b.x, nextX) - pad;
      const maxX = Math.max(b.x, nextX) + pad;
      const minZ = Math.min(b.z, nextZ) - pad;
      const maxZ = Math.max(b.z, nextZ) + pad;
      const candCount = cbs.queryEnemyCandidates(minX, maxX, minZ, maxZ, this.candScratch);

      let consumed = false;
      for (let c = 0; c < candCount; c++) {
        const cand = this.candScratch[c];
        if (b.hitEnemyIds.has(cand.id)) continue;

        const ex = cand.x - b.x;
        const ez = cand.z - b.z;
        const proj = Math.max(0, Math.min(stepDist, ex * dirX + ez * dirZ));
        const cx = b.x + dirX * proj;
        const cz = b.z + dirZ * proj;
        const dx = cand.x - cx;
        const dz = cand.z - cz;
        const hr = cand.radius + 0.14 * b.scaleW;

        if (dx * dx + dz * dz <= hr * hr) {
          b.hitEnemyIds.add(cand.id);
          const hitRes = cbs.onBulletHitEnemy(cand.id, b, cx, cz, dirX, dirZ);

          if (hitRes.reflected) {
            b.bouncesLeft = Math.max(0, b.bouncesLeft - 1);
            b.bounceCount++;
            b.speed *= 0.82;
            b.vx = hitRes.nx * b.speed;
            b.vz = hitRes.nz * b.speed;
            b.x = cx + hitRes.nx * 0.15;
            b.z = cz + hitRes.nz * 0.15;
            fx.spawnChips(cx, 1.05, cz, hitRes.nx, hitRes.nz, 6, 0xffe29c, 6.2, 0.9);
            consumed = true;
            break;
          }

          if (hasShrapnelMod && !b.isFragment && (hitRes.killed || hitRes.shieldShattered)) {
            this.spawnFragmentCone(cx, cz, dirX, dirZ, 3, b.damage * 0.48, b.speed * 0.78, 0xff9e42);
          }

          if (b.pierceLeft > 0) {
            b.pierceLeft--;
            b.damage *= 0.86;
          } else {
            b.active = false;
            consumed = true;
            break;
          }
        }
      }

      if (consumed || !b.active) continue;

      b.x = nextX;
      b.z = nextZ;

      this.tmpPos.set(b.x, 1.08, b.z);
      this.tmpEuler.set(0, Math.atan2(dirX, dirZ), 0);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.set(b.scaleW, b.scaleW, b.scaleL);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.bulletMesh.setMatrixAt(activeCount, this.tmpMat);
      this.bulletMesh.setColorAt(activeCount, this.tmpColor.setHex(b.color));
      activeCount++;
    }

    this.bulletMesh.count = activeCount;
    if (activeCount > 0 || this.prevBullets > 0) {
      this.bulletMesh.instanceMatrix.needsUpdate = true;
      if (this.bulletMesh.instanceColor) this.bulletMesh.instanceColor.needsUpdate = true;
    }
    this.prevBullets = activeCount;
  }
}
// ============================================================================// PHYSICS PLAYER (GRADUAL POWER CURVE + KINETIC SHIELD + STEEL ARMOR)// ============================================================================export class PhysicsPlayer {
  readonly root = new THREE.Group();
  private readonly torsoMesh: THREE.Mesh;
  private readonly weaponMesh: THREE.Mesh;
  private readonly shieldBubbleMesh: THREE.Mesh;
  private readonly shieldBubbleMat: THREE.MeshBasicMaterial;
  private readonly armorPlatesMesh: THREE.Mesh;
  private readonly braceRingMesh: THREE.Mesh;
  private readonly braceRingMat: THREE.MeshBasicMaterial;

  x = 0;
  z = 0;
  vx = 0;
  vz = 0;
  yaw = 0;
  radius = 0.46;

  // 1. Base Health
  hp = 100;
  maxHp = 100;

  // 2. Kinetic Shield (Regenerates quickly after 3.5s without taking damage)
  shield = 30;
  maxShield = 30;
  shieldRegenDelay = 3.5;
  shieldRegenTimer = 0;
  shieldRegenRate = 12;

  // 3. Steel Armor (Percentage damage reduction + buffer, ONLY restores on Level Up!)
  armor = 25;
  maxArmor = 25;
  armorDamageReduction = 0.45; // 45% incoming damage reduction while armor > 0

  // Stance / Brace & Hydraulic Blast [RMB]
  brace = 0; // 0..1 (builds when standing still, empowers shots)
  blastCooldown = 0;
  blastMaxCooldown = 3.2;
  slideTimer = 0;
  slideCooldown = 0;
  slideDirX = 0;
  slideDirZ = 1;
  invulnTimer = 0;

  // Weapon & Gradual Power Progression
  weaponForm: WeaponForm = 'pistol';
  fireTimer = 0;
  magnetRange = 4.2;

  readonly upgrades = new Map<UpgradeId, number>();
  readonly workshopMods = new Set<WorkshopModId>();

  // Auto-skill timers
  railTimer = 4.5;
  shockRingTimer = 5.0;
  mortarTimer = 6.0;
  flechetteTimer = 2.8;

  private readonly moveOut = { x: 0, z: 0 };

  constructor() {
    const bodyMat = new THREE.MeshLambertMaterial({ color: 0x3b4856, flatShading: true });
    const trimMat = new THREE.MeshLambertMaterial({ color: 0xd9a44b, flatShading: true });
    const gunMat = new THREE.MeshLambertMaterial({ color: 0x1d2228, flatShading: true });

    this.torsoMesh = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.15, 0.46), bodyMat);
    this.torsoMesh.position.y = 0.85;
    this.torsoMesh.castShadow = true;

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.34), trimMat);
    head.position.y = 1.62;
    head.castShadow = true;

    this.weaponMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.65), gunMat);
    this.weaponMesh.position.set(0.28, 1.05, 0.38);

    // Visual Steel Armor shoulder plates (visible only when armor > 0)
    this.armorPlatesMesh = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.32, 0.56), trimMat);
    this.armorPlatesMesh.position.y = 1.28;

    // Translucent Kinetic Shield dome (visible when shield > 0)
    this.shieldBubbleMat = new THREE.MeshBasicMaterial({
      color: 0x6ec6ff,
      transparent: true,
      opacity: 0.16,
      wireframe: true,
      depthWrite: false
    });
    this.shieldBubbleMesh = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 10), this.shieldBubbleMat);
    this.shieldBubbleMesh.position.y = 0.95;

    // Stance / Brace ground indicator ring
    const bGeo = new THREE.RingGeometry(0.62, 0.74, 28);
    bGeo.rotateX(-Math.PI * 0.5);
    this.braceRingMat = new THREE.MeshBasicMaterial({
      color: 0x8ac6e8,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.braceRingMesh = new THREE.Mesh(bGeo, this.braceRingMat);
    this.braceRingMesh.position.y = 0.05;

    this.root.add(
      this.torsoMesh,
      head,
      this.weaponMesh,
      this.armorPlatesMesh,
      this.shieldBubbleMesh,
      this.braceRingMesh
    );
  }

  reset(meta: MetaSaveData): void {
    this.x = 0;
    this.z = 0;
    this.vx = 0;
    this.vz = 0;
    this.yaw = 0;

    this.upgrades.clear();
    this.workshopMods.clear();

    // Always start with Pistol for a true gradual Zero-to-Hero curve
    this.setWeaponForm('pistol');

    this.maxHp = 100 + meta.unlocks.baseHp * 20;
    this.hp = this.maxHp;

    this.maxShield = 30;
    this.shield = this.maxShield;
    this.shieldRegenDelay = 3.5;
    this.shieldRegenRate = 12;
    this.shieldRegenTimer = 0;

    this.maxArmor = 25;
    this.armor = this.maxArmor;
    this.armorDamageReduction = 0.45;

    this.blastMaxCooldown = Math.max(1.6, 3.2 - meta.unlocks.baseBlast * 0.26);
    this.blastCooldown = 0;
    this.magnetRange = 4.2 + meta.unlocks.magnetRange * 2.5;

    this.brace = 0;
    this.slideTimer = 0;
    this.slideCooldown = 0;
    this.invulnTimer = 0;
    this.fireTimer = 0;

    this.railTimer = 4.5;
    this.shockRingTimer = 5.0;
    this.mortarTimer = 6.0;
    this.flechetteTimer = 2.8;

    this.root.position.set(0, 0, 0);
  }

  setWeaponForm(form: WeaponForm): void {
    this.weaponForm = form;
    if (form === 'pistol') {
      this.weaponMesh.scale.set(1.0, 1.0, 0.75);
      this.weaponMesh.position.set(0.28, 1.05, 0.34);
    } else if (form === 'uzi') {
      this.weaponMesh.scale.set(1.2, 1.15, 0.95);
      this.weaponMesh.position.set(0.28, 1.05, 0.42);
    } else {
      this.weaponMesh.scale.set(1.25, 1.25, 1.55);
      this.weaponMesh.position.set(0.28, 1.05, 0.56);
    }
  }

  getRank(id: UpgradeId): number {
    return this.upgrades.get(id) ?? 0;
  }

  hasWorkshop(id: WorkshopModId): boolean {
    return this.workshopMods.has(id);
  }

  applyUpgrade(id: UpgradeId): void {
    const next = this.getRank(id) + 1;
    this.upgrades.set(id, next);

    if (id === 'kinetic_shield') {
      this.maxShield += 25;
      this.shield = this.maxShield;
      this.shieldRegenRate += 5;
      this.shieldRegenDelay = Math.max(1.8, this.shieldRegenDelay - 0.35);
    } else if (id === 'steel_armor') {
      this.maxArmor += 35;
      this.armor = this.maxArmor;
      this.armorDamageReduction = Math.min(0.72, this.armorDamageReduction + 0.06);
    }
  }

  /**
   * Called whenever the player levels up: restores Steel Armor!
   */
  onLevelUpRestore(): void {
    const restoreAmount = Math.ceil(this.maxArmor * 0.65);
    this.armor = Math.min(this.maxArmor, this.armor + restoreAmount);
    this.hp = Math.min(this.maxHp, this.hp + 10);
  }

  /**
   * Layered Defense Calculation:
   * 1) Kinetic Shield absorbs damage first (resets regen timer).
   * 2) Remaining damage hits Steel Armor with percentage damage reduction.
   * 3) Overflow damages base HP.
   */
  takeDamage(rawDamage: number): { actualHpLost: number; shieldHit: boolean; armorHit: boolean } {
    if (this.invulnTimer > 0 || rawDamage <= 0) {
      return { actualHpLost: 0, shieldHit: false, armorHit: false };
    }

    this.shieldRegenTimer = this.shieldRegenDelay;
    let rem = rawDamage;
    let shieldHit = false;
    let armorHit = false;

    if (this.shield > 0) {
      shieldHit = true;
      const absorbed = Math.min(this.shield, rem);
      this.shield -= absorbed;
      rem -= absorbed;
    }

    if (rem > 0 && this.armor > 0) {
      armorHit = true;
      const mitigated = rem * (1 - this.armorDamageReduction);
      const armorAbsorbed = Math.min(this.armor, mitigated);
      this.armor -= armorAbsorbed;
      rem = Math.max(0, mitigated - armorAbsorbed);
    }

    const actualHpLost = rem;
    if (actualHpLost > 0) {
      this.hp = Math.max(0, this.hp - actualHpLost);
    }

    return { actualHpLost, shieldHit, armorHit };
  }

  triggerSlide(dirX: number, dirZ: number): boolean {
    if (this.slideCooldown > 0 || this.slideTimer > 0) return false;
    const len = Math.hypot(dirX, dirZ);
    if (len > 0.01) {
      this.slideDirX = dirX / len;
      this.slideDirZ = dirZ / len;
    } else {
      this.slideDirX = Math.sin(this.yaw);
      this.slideDirZ = Math.cos(this.yaw);
    }
    this.slideTimer = 0.24;
    this.slideCooldown = 1.35;
    this.invulnTimer = 0.28;
    this.brace = 0;
    return true;
  }

  /**
   * Computes current weapon stats based on weapon form, upgrades, stance (brace), and meta unlocks.
   * Starts intentionally weighty and modest on Pistol so progression feels earned!
   */
  getWeaponStats(meta: MetaSaveData): {
    cooldown: number;
    damage: number;
    speed: number;
    knockback: number;
    pierce: number;
    bounces: number;
    pellets: number;
    spread: number;
    recoilPush: number;
    color: number;
    isHeavy: boolean;
    isOvercharged: boolean;
  } {
    const pierceRank = this.getRank('pierce');
    const sbRank = this.getRank('shield_break');
    const kbRank = this.getRank('knockback');
    const dominoRank = this.getRank('domino');

    const isBraced = this.brace >= 0.85;
    const velMul = 1 + meta.unlocks.baseVelocity * 0.1;
    const dmgMul = (1 + sbRank * 0.15) * (this.hasWorkshop('tri_fan') ? 0.85 : 1.0) * (isBraced ? 1.25 : 1.0);
    const kbMul = (1 + kbRank * 0.22 + dominoRank * 0.15) * (this.hasWorkshop('heavy_caliber') ? 1.45 : 1.0);

    let cooldown = 0.34;
    let damage = 15; // Requires 3 shots to kill an early 40-HP swarm enemy
    let speed = 34;
    let knockback = 3.2; // Below the 5.2 ragdoll-bowling threshold at level 1!
    let pierce = 0;
    let bounces = 0;
    let recoilPush = 0.4;
    let color = 0xffd97d;
    let isHeavy = false;

    if (this.weaponForm === 'uzi') {
      cooldown = 0.11;
      damage = 11;
      speed = 38;
      knockback = 2.6;
      pierce = 0;
      bounces = 1;
      recoilPush = 1.4;
      color = 0x8ac6e8;
    } else if (this.weaponForm === 'rifle') {
      cooldown = 0.24;
      damage = 28;
      speed = 48;
      knockback = 6.8; // Launches enemies into ragdoll bowling!
      pierce = 1;
      bounces = 1;
      recoilPush = 1.1;
      color = 0xffe49e;
      isHeavy = true;
    }

    pierce += pierceRank + (this.hasWorkshop('heavy_caliber') ? 2 : 0) + (isBraced ? 1 : 0);
    const pellets = this.hasWorkshop('tri_fan') ? 3 : 1;
    const spread = this.weaponForm === 'uzi' ? 0.11 : isBraced ? 0.015 : 0.04;

    return {
      cooldown: cooldown / (1 + pierceRank * 0.1),
      damage: damage * dmgMul,
      speed: speed * velMul,
      knockback: knockback * kbMul,
      pierce,
      bounces,
      pellets,
      spread,
      recoilPush,
      color: isBraced ? 0x9ee6ff : color,
      isHeavy: isHeavy || this.hasWorkshop('heavy_caliber'),
      isOvercharged: isBraced
    };
  }

  update(dt: number, moveX: number, moveZ: number, aimYaw: number, world: PhysicsWorld): void {
    this.yaw = wrapAngle(aimYaw);
    if (this.fireTimer > 0) this.fireTimer -= dt;
    if (this.blastCooldown > 0) this.blastCooldown -= dt;
    if (this.slideCooldown > 0) this.slideCooldown -= dt;
    if (this.invulnTimer > 0) this.invulnTimer -= dt;

    // Kinetic Shield time-based regeneration
    if (this.shieldRegenTimer > 0) {
      this.shieldRegenTimer -= dt;
    } else if (this.shield < this.maxShield) {
      this.shield = Math.min(this.maxShield, this.shield + this.shieldRegenRate * dt);
    }

    // Movement & Stance (Brace)
    const moving = Math.hypot(moveX, moveZ) > 0.05;
    if (this.slideTimer > 0) {
      this.slideTimer -= dt;
      this.vx = this.slideDirX * 16.5;
      this.vz = this.slideDirZ * 16.5;
      this.brace = 0;
    } else {
      const baseSpeed = this.weaponForm === 'uzi' ? 7.6 : this.weaponForm === 'rifle' ? 6.4 : 7.0;
      const mLen = Math.hypot(moveX, moveZ);
      const tx = mLen > 0.01 ? (moveX / mLen) * baseSpeed : 0;
      const tz = mLen > 0.01 ? (moveZ / mLen) * baseSpeed : 0;
      const accel = Math.min(1, dt * 14);
      this.vx += (tx - this.vx) * accel;
      this.vz += (tz - this.vz) * accel;

      if (!moving) {
        this.brace = Math.min(1, this.brace + dt * 1.35);
      } else {
        this.brace = Math.max(0, this.brace - dt * 2.5);
      }
    }

    const nextX = this.x + this.vx * dt;
    const nextZ = this.z + this.vz * dt;
    world.resolveCircleMove(this.x, this.z, nextX, nextZ, this.radius, this.moveOut);
    this.x = this.moveOut.x;
    this.z = this.moveOut.z;

    // Update Three.js visuals
    this.root.position.set(this.x, 0, this.z);
    this.root.rotation.y = this.yaw;

    this.armorPlatesMesh.visible = this.armor > 0;
    this.shieldBubbleMesh.visible = this.shield > 0;
    if (this.shield > 0) {
      const ratio = this.shield / Math.max(1, this.maxShield);
      this.shieldBubbleMat.opacity = 0.08 + ratio * 0.16;
      this.shieldBubbleMesh.rotation.y += dt * 0.9;
    }

    this.braceRingMat.opacity = this.brace * 0.65;
    this.braceRingMesh.scale.setScalar(0.85 + this.brace * 0.25);
  }
}


