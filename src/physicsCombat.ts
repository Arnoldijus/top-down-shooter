import * as THREE from 'three';
import { PhysicsWorld, WorldBox } from './physicsWorld';

export type WeaponForm = 'pistol' | 'uzi' | 'rifle';
export type UpgradeId =
  | 'domino'
  | 'knockback'
  | 'rail_strike'
  | 'shock_ring'
  | 'mortar'
  | 'flechette'
  | 'pierce'
  | 'shield_break';
export type WorkshopModId = 'tri_fan' | 'heavy_caliber' | 'shrapnel_core';

export interface UpgradeDef {
  id: UpgradeId;
  tag: 'ĮGŪDIS' | 'FIZIKA';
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
    id: 'domino',
    tag: 'FIZIKA',
    name: 'DOMINO',
    stat: '100% IMPULSAS · 5 EILIŲ GRIŪTIS',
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
    stat: '+40% SKYDŲ ŽALA · +20 HP',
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

// ============================================================================
// 120 FPS FX POOL
// ============================================================================
interface TracerSeg {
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

    // Bouncing brass shells transfer into the persistent 2,000-slot plaza decal buffer when they settle!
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

// ============================================================================
// SPATIAL-GRID 2D BALLISTICS (PUSHABLE FUEL CISTERNS + WEIGHTY IMPACT)
// ============================================================================
export interface Bullet {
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
      const prevX = b.x;
      const prevZ = b.z;

      const wallHit = world.raycastSegment(b.x, b.z, dirX, dirZ, stepDist, b.ignoreBoxId);
      const maxStep = wallHit ? wallHit.dist : stepDist;
      const endX = b.x + dirX * maxStep;
      const endZ = b.z + dirZ * maxStep;
      let bulletDead = false;

      const candCount = cbs.queryEnemyCandidates(
        Math.min(b.x, endX) - 1.1,
        Math.max(b.x, endX) + 1.1,
        Math.min(b.z, endZ) - 1.1,
        Math.max(b.z, endZ) + 1.1,
        this.candScratch
      );

      for (let ei = 0; ei < candCount; ei++) {
        const e = this.candScratch[ei];
        if (b.hitEnemyIds.has(e.id)) continue;
        const fxE = e.x - b.x;
        const fzE = e.z - b.z;
        const proj = fxE * dirX + fzE * dirZ;
        const hr = e.radius + (b.isOvercharged ? 0.34 : b.isHeavy ? 0.24 : 0.18);
        if (proj < -hr || proj > maxStep + hr) continue;
        const ct = Math.max(0, Math.min(maxStep, proj));
        const cx = b.x + dirX * ct - e.x;
        const cz = b.z + dirZ * ct - e.z;
        if (cx * cx + cz * cz > hr * hr) continue;

        const hitX = b.x + dirX * ct;
        const hitZ = b.z + dirZ * ct;
        const res = cbs.onBulletHitEnemy(e.id, b, hitX, hitZ, dirX, dirZ);

        if (res.shieldShattered) {
          this.spawnFragmentCone(hitX + dirX * 0.4, hitZ + dirZ * 0.4, dirX, dirZ, 6, 26, 25, 0xc5d6e6);
        }

        if (res.reflected) {
          const dot = dirX * res.nx + dirZ * res.nz;
          const rx = dirX - 2 * dot * res.nx;
          const rz = dirZ - 2 * dot * res.nz;
          b.x = hitX + res.nx * 0.14;
          b.z = hitZ + res.nz * 0.14;
          b.vx = rx * b.speed * 0.85;
          b.vz = rz * b.speed * 0.85;
          b.bounceCount++;
          b.hitEnemyIds.clear();
          fx.spawnTracer(prevX, 1.08, prevZ, hitX, 1.08, hitZ, b.color, b.scaleW);
          fx.spawnChips(hitX, 1.08, hitZ, res.nx, res.nz, 7, 0xffe08a, 6.8, 1.0);
          if (b.bouncesLeft <= 0) bulletDead = true;
          b.bouncesLeft = Math.max(0, b.bouncesLeft - 1);
          break;
        }

        b.hitEnemyIds.add(e.id);
        b.pierceLeft--;
        if (!b.isFragment && hasShrapnelMod && b.pierceLeft <= 0) {
          this.spawnFragmentCone(hitX, hitZ, dirX, dirZ, 3, b.damage * 0.45, 22, 0xffcf78);
        }

        if (b.pierceLeft <= 0) {
          fx.spawnTracer(prevX, 1.08, prevZ, hitX, 1.08, hitZ, b.color, b.scaleW);
          bulletDead = true;
          break;
        } else {
          b.vx *= 0.86;
          b.vz *= 0.86;
          b.damage *= 0.88;
        }
      }

      if (bulletDead) {
        b.active = false;
        continue;
      }

      if (wallHit) {
        const box = wallHit.box;
        fx.spawnTracer(prevX, 1.08, prevZ, wallHit.x, 1.08, wallHit.z, b.color, b.scaleW);

        if (box.material === 'fuel') {
          if (!box.rolling || box.rollingAge < 0.18) {
            if (b.isHeavy || b.isOvercharged) {
              const pushSpd = (13.5 + b.knockback * 0.85) * (box.rolling ? 1.25 : 1.0);
              world.pushFuelBox(box, dirX * pushSpd, dirZ * pushSpd);
              world.damageBox(box, Math.min(12, Math.max(0, box.hp - 8)));
            } else {
              world.pushFuelBox(box, dirX * (9.5 + b.knockback * 0.6), dirZ * (9.5 + b.knockback * 0.6));
              world.damageBox(box, Math.min(16, Math.max(0, box.hp - 8)));
            }
          } else {
            // Second shot after 0.18s of rolling detonates immediately!
            world.pushFuelBox(box, dirX * 8, dirZ * 8);
            const dmgRes = world.damageBox(box, 999);
            if (dmgRes.destroyedNow) {
              cbs.onFuelDetonated(box);
            }
          }
          fx.spawnChips(wallHit.x, 1.0, wallHit.z, wallHit.nx, wallHit.nz, 9, 0xff8c3c, 6.8, 1.05);
          b.active = false;
          continue;
        } else if (box.material === 'steel') {
          const dot = dirX * wallHit.nx + dirZ * wallHit.nz;
          const rx = dirX - 2 * dot * wallHit.nx;
          const rz = dirZ - 2 * dot * wallHit.nz;
          if (box.isPorticoColumn) {
            world.stampPorticoChip(box, wallHit.x, wallHit.z);
            fx.spawnChips(wallHit.x, 1.08, wallHit.z, wallHit.nx, wallHit.nz, 8, 0xc9c0b2, 6.8, 1.05);
          } else {
            fx.spawnChips(wallHit.x, 1.08, wallHit.z, wallHit.nx, wallHit.nz, 6, 0xded6c8, 6.4, 0.95);
          }
          if (b.bouncesLeft > 0) {
            b.x = wallHit.x + wallHit.nx * 0.08;
            b.z = wallHit.z + wallHit.nz * 0.08;
            b.vx = rx * b.speed * 0.9;
            b.vz = rz * b.speed * 0.9;
            b.bouncesLeft--;
            b.bounceCount++;
            b.damage *= 1.22;
            b.color = 0xffe296;
            b.hitEnemyIds.clear();
          } else {
            b.active = false;
            continue;
          }
        } else if (box.material === 'glass') {
          const dmgRes = world.damageBox(box, b.damage + 20);
          fx.spawnChips(wallHit.x, 1.1, wallHit.z, dirX, dirZ, 12, 0x9ce2f7, 7.2, 1.05);
          if (dmgRes.destroyedNow) {
            cbs.onBoxShattered(box, dirX, dirZ);
            this.spawnFragmentCone(wallHit.x + dirX * 0.35, wallHit.z + dirZ * 0.35, dirX, dirZ, 6, 24, 25, 0x9ce2f7, box.id);
          }
          b.ignoreBoxId = box.id;
          b.x = wallHit.x + dirX * 0.15;
          b.z = wallHit.z + dirZ * 0.15;
        } else {
          const dmgRes = world.damageBox(box, b.isHeavy ? 48 : b.damage * 1.1);
          fx.spawnChips(wallHit.x, 1.05, wallHit.z, wallHit.nx, wallHit.nz, 6, 0x9c968d, 5.2, 0.95);
          if (dmgRes.destroyedNow) {
            cbs.onBoxShattered(box, dirX, dirZ);
            this.spawnFragmentCone(box.x + dirX * 0.5, box.z + dirZ * 0.5, dirX, dirZ, 5, 26, 20, 0xb0a89c, box.id);
          }
          b.active = false;
          continue;
        }
      } else {
        b.x += b.vx * dt;
        b.z += b.vz * dt;
        if (b.isBraced) {
          fx.spawnTracer(prevX, 1.08, prevZ, b.x, 1.08, b.z, 0xfff8d6, b.scaleW * 1.25, 0.075);
        } else if (b.isOvercharged || b.isHeavy) {
          fx.spawnTracer(prevX, 1.08, prevZ, b.x, 1.08, b.z, b.color, b.scaleW * 0.9, 0.055);
        }
      }

      this.tmpPos.set(b.x, 1.08, b.z);
      this.tmpEuler.set(0, Math.atan2(b.vx, b.vz), 0);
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

// ============================================================================
// IRON-WEIGHT PLAYER (PHYSICAL RECOIL + 0.38s BRACE 2.0X + TAR PRESS FIELD)
// ============================================================================
export class PhysicsPlayer {
  readonly root = new THREE.Group();
  private readonly pelvis = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();
  private readonly gunPivot = new THREE.Group();
  private readonly pistolGroup = new THREE.Group();
  private readonly uziGroup = new THREE.Group();
  private readonly rifleGroup = new THREE.Group();
  private readonly muzzleFlash: THREE.Mesh;
  private readonly braceRing: THREE.Mesh;
  private readonly braceRingMat: THREE.MeshBasicMaterial;
  private readonly tarFieldMesh: THREE.Mesh;
  private readonly tarFieldMat: THREE.MeshBasicMaterial;

  x = 0;
  z = 0;
  vx = 0;
  vz = 0;
  recoilVx = 0;
  recoilVz = 0;
  yaw = 0;
  legYaw = 0;
  hp = 100;
  maxHp = 100;
  autoFire = false;
  weaponForm: WeaponForm = 'pistol';

  // Brace Stance (0.38s standing still -> up to 2.0x caliber & knockback!)
  stillTime = 0;
  brace = 0; // 0..100
  braceMultiplier = 1.0; // 1.0 .. 2.0
  braceShotCounter = 0;

  // Hydraulic Inertia / Tverkmė for RMB Crater Blast
  tverkme = 0; // 0..100, builds from firing & nearby horde pressure

  overchargeTimer = 0;
  dashChargedThisSlide = false;

  blastCooldown = 0;
  blastMaxCooldown = 2.6;

  mortarTimer = 1.5;
  flechetteTimer = 1.0;
  railTimer = 2.5;
  shockRingTimer = 2.0;

  slideTimer = 0;
  slideCooldown = 0;
  slideIframe = 0;
  slideDirX = 0;
  slideDirZ = 1;

  fireCooldown = 0;
  muzzleTimer = 0;
  recoilKick = 0;
  walkPhase = 0;
  lastMoveSpeed = 0;
  private stopLean = 0;

  upgrades: Partial<Record<UpgradeId, number>> = {};
  workshopMods = new Set<WorkshopModId>();
  metaVelocityRank = 0;
  metaBlastRank = 0;
  metaMagnetRank = 0;

  private readonly moveOut = { x: 0, z: 0 };

  constructor() {
    const coatMat = new THREE.MeshLambertMaterial({ color: 0x677564, flatShading: true });
    const yokeMat = new THREE.MeshLambertMaterial({ color: 0xa4b094, flatShading: true });
    const pantsMat = new THREE.MeshLambertMaterial({ color: 0x333938, flatShading: true });
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x1e2228, flatShading: true });
    const packMat = new THREE.MeshLambertMaterial({ color: 0x6b4e36, flatShading: true });
    const skinMat = new THREE.MeshLambertMaterial({ color: 0xd4a486, flatShading: true });
    const metalMat = new THREE.MeshLambertMaterial({ color: 0x525b66, flatShading: true });

    const shGeo = new THREE.CircleGeometry(0.46, 12);
    shGeo.rotateX(-Math.PI * 0.5);
    const sh = new THREE.Mesh(
      shGeo,
      new THREE.MeshBasicMaterial({ color: 0x05070a, transparent: true, opacity: 0.52, depthWrite: false })
    );
    sh.position.y = 0.03;
    this.root.add(sh);

    // Gravitational Tar Press Ring (visible when TVIRTOVĖS ŽIEDAS upgrade is active!)
    const tarGeo = new THREE.RingGeometry(0.94, 1.0, 36);
    tarGeo.rotateX(-Math.PI * 0.5);
    this.tarFieldMat = new THREE.MeshBasicMaterial({
      color: 0x9f96e8,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.tarFieldMesh = new THREE.Mesh(tarGeo, this.tarFieldMat);
    this.tarFieldMesh.position.y = 0.04;
    this.tarFieldMesh.visible = false;
    this.root.add(this.tarFieldMesh);

    const brGeo = new THREE.RingGeometry(0.76, 0.9, 28);
    brGeo.rotateX(-Math.PI * 0.5);
    this.braceRingMat = new THREE.MeshBasicMaterial({
      color: 0xe6c882,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.braceRing = new THREE.Mesh(brGeo, this.braceRingMat);
    this.braceRing.position.y = 0.05;
    this.root.add(this.braceRing);

    this.pelvis.position.y = 0.72;
    this.root.add(this.pelvis);

    const legGeo = new THREE.BoxGeometry(0.16, 0.68, 0.18);
    this.leftLeg.position.set(0.13, 0, 0);
    const ll = new THREE.Mesh(legGeo, pantsMat);
    ll.position.y = -0.34;
    ll.castShadow = true;
    this.leftLeg.add(ll);

    this.rightLeg.position.set(-0.13, 0, 0);
    const rl = new THREE.Mesh(legGeo, pantsMat);
    rl.position.y = -0.34;
    rl.castShadow = true;
    this.rightLeg.add(rl);
    this.pelvis.add(this.leftLeg, this.rightLeg);

    this.torso.position.y = 0.76;
    this.root.add(this.torso);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.54, 0.3), coatMat);
    chest.position.y = 0.27;
    chest.castShadow = true;
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.16, 0.34), yokeMat);
    yoke.position.y = 0.48;
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.4, 0.18), packMat);
    pack.position.set(0, 0.3, -0.22);
    pack.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 7, 6), skinMat);
    head.position.set(0, 0.72, 0.02);
    const helmet = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.21, 0.16, 8), coatMat);
    helmet.position.set(0, 0.79, 0);
    helmet.castShadow = true;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.08), darkMat);
    visor.position.set(0, 0.73, 0.14);
    this.torso.add(chest, yoke, pack, head, helmet, visor);

    this.gunPivot.position.set(-0.24, 0.38, 0.2);
    this.torso.add(this.gunPivot);

    const pSlide = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.08, 0.28), metalMat);
    pSlide.position.set(0, 0.02, 0.12);
    const pGrip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.08), darkMat);
    pGrip.position.set(0, -0.05, 0.02);
    pGrip.rotation.x = -0.22;
    this.pistolGroup.add(pSlide, pGrip);

    const uBody = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.11, 0.42), darkMat);
    uBody.position.set(0, 0.02, 0.18);
    const uBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.18, 6), metalMat);
    uBarrel.rotateX(Math.PI * 0.5);
    uBarrel.position.set(0, 0.025, 0.44);
    const uMag = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.22, 0.06), metalMat);
    uMag.position.set(0, -0.11, 0.16);
    this.uziGroup.add(uBody, uBarrel, uMag);
    this.uziGroup.visible = false;

    const rStock = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.12, 0.26), darkMat);
    rStock.position.set(0, 0.0, -0.14);
    const rBody = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.12, 0.62), darkMat);
    rBody.position.set(0, 0.02, 0.26);
    const rBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.46, 6), metalMat);
    rBarrel.rotateX(Math.PI * 0.5);
    rBarrel.position.set(0, 0.025, 0.76);
    const rOptic = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.18), metalMat);
    rOptic.position.set(0, 0.105, 0.22);
    this.rifleGroup.add(rStock, rBody, rBarrel, rOptic);
    this.rifleGroup.visible = false;

    this.muzzleFlash = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.18, 0),
      new THREE.MeshBasicMaterial({ color: 0xffe4a0 })
    );
    this.muzzleFlash.position.set(0, 0.02, 0.34);
    this.muzzleFlash.visible = false;

    this.gunPivot.add(this.pistolGroup, this.uziGroup, this.rifleGroup, this.muzzleFlash);
  }

  setWeaponForm(form: WeaponForm): void {
    this.weaponForm = form;
    this.pistolGroup.visible = form === 'pistol';
    this.uziGroup.visible = form === 'uzi';
    this.rifleGroup.visible = form === 'rifle';
    this.muzzleFlash.position.z = form === 'pistol' ? 0.32 : form === 'uzi' ? 0.56 : 1.02;
  }

  reset(meta: MetaSaveData): void {
    this.x = 0;
    this.z = 0;
    this.vx = 0;
    this.vz = 0;
    this.recoilVx = 0;
    this.recoilVz = 0;
    this.yaw = 0;
    this.legYaw = 0;
    this.maxHp = 100 + meta.unlocks.baseHp * 20;
    this.hp = this.maxHp;
    this.setWeaponForm(meta.selectedWeapon);
    this.stillTime = 0;
    this.brace = 0;
    this.braceMultiplier = 1.0;
    this.braceShotCounter = 0;
    this.tverkme = 0;
    this.overchargeTimer = 0;
    this.dashChargedThisSlide = false;
    this.metaVelocityRank = meta.unlocks.baseVelocity;
    this.metaBlastRank = meta.unlocks.baseBlast;
    this.metaMagnetRank = meta.unlocks.magnetRange;
    this.blastMaxCooldown = Math.max(1.2, 2.6 - this.metaBlastRank * 0.26);
    this.blastCooldown = 0;
    this.mortarTimer = 1.5;
    this.flechetteTimer = 1.0;
    this.railTimer = 2.0;
    this.shockRingTimer = 1.8;
    this.slideTimer = 0;
    this.slideCooldown = 0;
    this.slideIframe = 0;
    this.fireCooldown = 0;
    this.muzzleTimer = 0;
    this.recoilKick = 0;
    this.lastMoveSpeed = 0;
    this.stopLean = 0;
    this.upgrades = {};
    this.workshopMods.clear();
    this.tarFieldMesh.visible = false;
    this.root.position.set(0, 0, 0);
  }

  /**
   * Physical weapon recoil push: shooting forward slows you; shooting backward boosts retreat/slide!
   */
  applyWeaponRecoil(dirX: number, dirZ: number, force: number): void {
    // Braced stance absorbs most recoil; moving/sliding transfers recoil directly into velocity!
    const absorb = this.stillTime >= 0.35 ? 0.2 : 1.0;
    this.recoilVx -= dirX * force * absorb;
    this.recoilVz -= dirZ * force * absorb;
    const maxR = 4.6;
    const len = Math.hypot(this.recoilVx, this.recoilVz);
    if (len > maxR) {
      this.recoilVx = (this.recoilVx / len) * maxR;
      this.recoilVz = (this.recoilVz / len) * maxR;
    }
  }

  getRank(id: UpgradeId): number {
    return this.upgrades[id] ?? 0;
  }

  getTarRadius(): number {
    const r = this.getRank('shock_ring');
    return r > 0 ? 4.8 + r * 0.95 : 0;
  }

  hasWorkshop(id: WorkshopModId): boolean {
    return this.workshopMods.has(id);
  }

  applyUpgrade(id: UpgradeId): number {
    const def = UPGRADE_POOL.find((u) => u.id === id);
    if (!def) return 0;
    const prev = this.upgrades[id] ?? 0;
    const next = Math.min(def.maxRank, prev + 1);
    this.upgrades[id] = next;
    if (id === 'shield_break' && next > prev) {
      this.maxHp += 20;
      this.hp = Math.min(this.maxHp, this.hp + 20);
    }
    return next;
  }

  triggerOvercharge(fx: PhysicsFx): void {
    this.overchargeTimer = 2.4;
    this.dashChargedThisSlide = true;
    this.tverkme = Math.min(100, this.tverkme + 35);
    fx.spawnShockRing(this.x, this.z, 2.5, 0xffae3d, 0.22);
    fx.spawnChips(this.x, 1.0, this.z, Math.sin(this.yaw), Math.cos(this.yaw), 10, 0xffc857, 7.2, 1.0);
  }

  triggerSlide(moveX: number, moveZ: number, fx: PhysicsFx): boolean {
    if (this.slideCooldown > 0 || this.slideTimer > 0) return false;
    const len = Math.hypot(moveX, moveZ);
    if (len > 0.05) {
      this.slideDirX = moveX / len;
      this.slideDirZ = moveZ / len;
    } else {
      this.slideDirX = Math.sin(this.yaw);
      this.slideDirZ = Math.cos(this.yaw);
    }
    this.slideTimer = 0.27;
    this.slideIframe = 0.30;
    this.slideCooldown = 0.82;
    this.dashChargedThisSlide = false;
    this.stillTime = 0;
    this.brace = 0;
    this.braceMultiplier = 1.0;
    fx.spawnChips(this.x, 0.14, this.z, -this.slideDirX, -this.slideDirZ, 6, 0xb8c4d0, 4.8, 0.9);
    return true;
  }

  update(
    dt: number,
    moveX: number,
    moveZ: number,
    aimX: number,
    aimZ: number,
    world: PhysicsWorld
  ): void {
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.slideCooldown = Math.max(0, this.slideCooldown - dt);
    this.slideIframe = Math.max(0, this.slideIframe - dt);
    this.blastCooldown = Math.max(0, this.blastCooldown - dt);
    this.overchargeTimer = Math.max(0, this.overchargeTimer - dt);
    this.muzzleTimer = Math.max(0, this.muzzleTimer - dt);
    this.recoilKick *= Math.max(0, 1 - dt * 15);

    const rDrag = Math.max(0, 1 - dt * 8.5);
    this.recoilVx *= rDrag;
    this.recoilVz *= rDrag;

    const toAimX = aimX - this.x;
    const toAimZ = aimZ - this.z;
    if (toAimX * toAimX + toAimZ * toAimZ > 0.04) {
      const targetYaw = Math.atan2(toAimX, toAimZ);
      this.yaw = wrapAngle(this.yaw + wrapAngle(targetYaw - this.yaw) * Math.min(1, dt * 24));
    }

    const prevX = this.x;
    const prevZ = this.z;
    const prevSpeed = this.lastMoveSpeed;
    const inLen = Math.hypot(moveX, moveZ);

    if (this.slideTimer > 0) {
      this.slideTimer = Math.max(0, this.slideTimer - dt);
      const frac = this.slideTimer / 0.27;
      const spd = 9.4 + frac * 11.2;
      this.vx = this.slideDirX * spd + this.recoilVx * 0.65;
      this.vz = this.slideDirZ * spd + this.recoilVz * 0.65;
      world.resolveCircleMove(this.x, this.z, this.x + this.vx * dt, this.z + this.vz * dt, 0.42, this.moveOut);
      this.x = this.moveOut.x;
      this.z = this.moveOut.z;
      this.legYaw = Math.atan2(this.slideDirX, this.slideDirZ);
    } else {
      const nx = inLen > 0.01 ? moveX / inLen : 0;
      const nz = inLen > 0.01 ? moveZ / inLen : 0;
      const formSpdMul = this.weaponForm === 'uzi' ? 1.07 : this.weaponForm === 'rifle' ? 0.96 : 1.02;
      const spd = 6.5 * formSpdMul * (this.overchargeTimer > 0 ? 1.12 : 1.0);
      this.vx += (nx * spd + this.recoilVx - this.vx) * Math.min(1, dt * 20);
      this.vz += (nz * spd + this.recoilVz - this.vz) * Math.min(1, dt * 20);
      world.resolveCircleMove(this.x, this.z, this.x + this.vx * dt, this.z + this.vz * dt, 0.42, this.moveOut);
      this.x = this.moveOut.x;
      this.z = this.moveOut.z;

      const moved = Math.hypot(this.x - prevX, this.z - prevZ);
      if (moved > 0.002) {
        this.walkPhase += moved * 2.55;
        const mYaw = Math.atan2(this.vx, this.vz);
        this.legYaw = wrapAngle(this.legYaw + wrapAngle(mYaw - this.legYaw) * Math.min(1, dt * 15));
      } else {
        this.legYaw = wrapAngle(this.legYaw + wrapAngle(this.yaw - this.legYaw) * Math.min(1, dt * 11));
      }
    }

    const curSpeed = Math.hypot(this.vx, this.vz);
    this.lastMoveSpeed = curSpeed;

    // Brace Stance: holding still for 0.38s locks boots into cobblestones (up to 2.0x caliber & knockback!)
    if (this.slideTimer <= 0 && inLen < 0.05) {
      this.stillTime = Math.min(0.85, this.stillTime + dt);
      if (this.stillTime >= 0.35) {
        this.brace = Math.min(100, ((this.stillTime - 0.35) / 0.45) * 100);
      } else {
        this.brace = Math.min(25, (this.stillTime / 0.35) * 25);
      }
    } else {
      this.stillTime = 0;
      this.brace = Math.max(0, this.brace - 140 * dt);
    }
    this.braceMultiplier = 1.0 + (this.brace / 100) * 1.0; // 1.0x .. 2.0x!

    // Heavy stop lean when planting boots after running
    if (this.slideTimer <= 0 && inLen < 0.05 && prevSpeed > 2.2) {
      this.stopLean = Math.min(0.26, this.stopLean + dt * 3.4);
    } else {
      this.stopLean *= Math.max(0, 1 - dt * 7.5);
    }

    // Visual Tar Press field ring if unlocked
    const tarR = this.getTarRadius();
    if (tarR > 0) {
      this.tarFieldMesh.visible = true;
      this.tarFieldMesh.scale.setScalar(tarR);
      this.tarFieldMat.opacity = 0.28 + Math.sin(performance.now() * 0.005) * 0.08;
    } else {
      this.tarFieldMesh.visible = false;
    }

    if (this.overchargeTimer > 0) {
      this.braceRingMat.opacity = 0.85;
      this.braceRingMat.color.setHex(0xff9e3d);
      this.braceRing.scale.setScalar(1.08 + Math.sin(performance.now() * 0.02) * 0.08);
    } else {
      const braceFrac = this.brace / 100;
      this.braceRingMat.opacity = braceFrac > 0.15 ? braceFrac * 0.72 : 0;
      this.braceRingMat.color.setHex(braceFrac >= 0.8 ? 0xffe28a : 0x8ac6e8);
      this.braceRing.scale.setScalar(1.22 - braceFrac * 0.34);
    }

    const isSliding = this.slideTimer > 0;
    const swing = !isSliding && curSpeed > 0.2 ? Math.sin(this.walkPhase) * 0.56 : 0;
    this.leftLeg.rotation.x = isSliding ? -0.9 : swing;
    this.rightLeg.rotation.x = isSliding ? 0.65 : -swing;

    this.root.position.set(this.x, 0, this.z);
    this.pelvis.position.y = isSliding ? 0.44 : 0.72;
    this.torso.position.y = isSliding ? 0.48 : 0.76;
    this.pelvis.rotation.y = this.legYaw;
    this.torso.rotation.y = this.yaw - this.recoilKick * 0.14;
    const bracePitch = !isSliding && this.braceMultiplier >= 1.75 ? 0.12 : 0;
    this.torso.rotation.x = isSliding ? -0.22 : Math.max(this.stopLean, bracePitch) - this.recoilKick * 0.07;
    this.gunPivot.position.z = 0.2 - this.recoilKick * 0.16;

    this.muzzleFlash.visible = this.muzzleTimer > 0;
    if (this.muzzleTimer > 0) {
      this.muzzleFlash.scale.setScalar(0.85 + Math.random() * 0.65);
    }
  }

  getMuzzleWorld(): { x: number; y: number; z: number } {
    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    const rightX = -Math.cos(this.yaw);
    const rightZ = Math.sin(this.yaw);
    const barrelReach = this.weaponForm === 'pistol' ? 0.58 : this.weaponForm === 'uzi' ? 0.74 : 1.05;
    return {
      x: this.x + fwdX * barrelReach + rightX * 0.22,
      y: this.slideTimer > 0 ? 0.86 : 1.12,
      z: this.z + fwdZ * barrelReach + rightZ * 0.22
    };
  }

  getEjectWorld(): { x: number; y: number; z: number; ejectX: number; ejectZ: number } {
    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    const rightX = -Math.cos(this.yaw);
    const rightZ = Math.sin(this.yaw);
    return {
      x: this.x + fwdX * 0.32 + rightX * 0.3,
      y: this.slideTimer > 0 ? 0.88 : 1.14,
      z: this.z + fwdZ * 0.32 + rightZ * 0.3,
      ejectX: rightX,
      ejectZ: rightZ
    };
  }
}
