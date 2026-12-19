import * as THREE from 'three';
import { PhysicsWorld, WorldBox } from './physicsWorld';

export type WeaponForm = 'pistol' | 'uzi' | 'rifle';
export type DoctrineId = 'kinetika' | 'geometrija' | 'skvarba' | 'slegis' | 'termika';
export type WorkshopModId = 'tri_converger' | 'rail_burst' | 'ricochet_storm';
export type DuoSynergyId =
  | 'geo_kin_shock_bounce'
  | 'sleg_term_inferno_cast'
  | 'skv_geo_pierce_split'
  | 'kin_term_vent_blast';

export interface DoctrineModuleDef {
  id: string;
  doctrine: DoctrineId;
  name: string;
  shortName: string;
  maxRank: number;
  desc: (nextRank: number) => string;
}

export interface DuoSynergyDef {
  id: DuoSynergyId;
  requires: [DoctrineId, DoctrineId];
  name: string;
  shortName: string;
  desc: string;
}

export interface WorkshopModDef {
  id: WorkshopModId;
  name: string;
  shortName: string;
  desc: string;
}

export interface MetaSaveData {
  dataPoints: number;
  runsPlayed: number;
  victories: number;
  bestTime: number;
  unlocks: {
    startingRifleVelocity: number; // 0..3
    extraCastCharge: number;       // 0..1
    duoChanceBoost: number;        // 0..2
    worldRichness: number;         // 0..2
  };
}

export const DOCTRINE_META: Record<DoctrineId, { label: string; color: string; hex: number }> = {
  kinetika: { label: 'KINETIKA', color: '#e6b86a', hex: 0xe6b86a },
  geometrija: { label: 'GEOMETRIJA', color: '#8ac6e8', hex: 0x8ac6e8 },
  skvarba: { label: 'SKVARBA', color: '#d0dae6', hex: 0xd0dae6 },
  slegis: { label: 'SLĖGIS', color: '#9f96e8', hex: 0x9f96e8 },
  termika: { label: 'TERMIKA', color: '#e87d4a', hex: 0xe87d4a }
};

export const DOCTRINE_MODULES: readonly DoctrineModuleDef[] = [
  {
    id: 'kin_impact',
    doctrine: 'kinetika',
    name: 'SMŪGIO IMPULSAS',
    shortName: 'IMPULSAS',
    maxRank: 3,
    desc: (r) => `+${r * 35}% kulkų atstūmimo jėgos ir +${r * 28} žalos, kai priešas trenkiasi į sieną`
  },
  {
    id: 'kin_slide_boost',
    doctrine: 'kinetika',
    name: 'INERTINIS SLYDIMAS',
    shortName: 'SLYDIMAS',
    maxRank: 3,
    desc: (r) => `Šūviai slydimo [SPACE] metu skrenda +${r * 22}% greičiau ir sukelia smūgio bangą`
  },
  {
    id: 'geo_ricochet',
    doctrine: 'geometrija',
    name: 'RIKOŠETO KAMPAS',
    shortName: 'RIKOŠETAS',
    maxRank: 3,
    desc: (r) => `+${r} papildomi atšokimai nuo plieno/skydų ir +${r * 30}% žalos po kiekvieno rikošeto`
  },
  {
    id: 'geo_shrapnel',
    doctrine: 'geometrija',
    name: 'SKEVELDRŲ KŪGIS',
    shortName: 'SKEVELDROS',
    maxRank: 3,
    desc: (r) => `Smūgis į plieną, skydą ar šarvus suskaldo kulką į ${2 + r} papildomas skeveldras`
  },
  {
    id: 'skv_tungsten',
    doctrine: 'skvarba',
    name: 'VOLFRAMO ŠERDIS',
    shortName: 'VOLFRAMAS',
    maxRank: 3,
    desc: (r) => `+${r * 22}% kulkos greičio, lengviau pramuša kiaurai tankią minią`
  },
  {
    id: 'skv_armor_shred',
    doctrine: 'skvarba',
    name: 'SKYDŲ LAUŽYTOJAS',
    shortName: 'LAUŽYTOJAS',
    maxRank: 3,
    desc: (r) => `+${r * 50}% greičiau sulamdo priešų skydus bei šarvus ir +${r * 28}% Omega [RMB] greičio`
  },
  {
    id: 'sleg_vacuum',
    doctrine: 'slegis',
    name: 'VAKUUMO LAUKAS',
    shortName: 'VAKUUMAS',
    maxRank: 3,
    desc: (r) => `Cast laukas [Q] traukia minią į centrą ir padidina spindulį +${(r * 0.7).toFixed(1)}m`
  },
  {
    id: 'sleg_shock_deflect',
    doctrine: 'slegis',
    name: 'SLĖGIO BANGA',
    shortName: 'BANGA',
    maxRank: 3,
    desc: (r) => `Omega [RMB] ir aušinimas [R] sukuria +${r * 35}% stipresnę bangą, atmušančią kulkas`
  },
  {
    id: 'term_hot_casings',
    doctrine: 'termika',
    name: 'ĮKAITUSIOS GILZĖS',
    shortName: 'GILZĖS',
    maxRank: 3,
    desc: (r) => `Išmetamos gilzės švyti karščiu ir degina tave besivejančius priešus (${16 + r * 9} dmg/s)`
  },
  {
    id: 'term_vent_wave',
    doctrine: 'termika',
    name: 'KARŠČIO IŠLEIDIMAS',
    shortName: 'AUŠINIMAS',
    maxRank: 3,
    desc: (r) => `Aktyvus aušinimas [R] padega aplinkinius priešus ir duoda +${r * 18}% šaudymo spartos 3.5s`
  }
];

export const DUO_SYNERGIES: readonly DuoSynergyDef[] = [
  {
    id: 'geo_kin_shock_bounce',
    requires: ['geometrija', 'kinetika'],
    name: 'SINERGIJA: REZONANSINIS RIKOŠETAS',
    shortName: '★ REZONANSAS',
    desc: 'Kiekvienas kulkos rikošetas nuo plieno ar skydo sukuria kinetinę smūgio bangą atšokimo taške'
  },
  {
    id: 'sleg_term_inferno_cast',
    requires: ['slegis', 'termika'],
    name: 'SINERGIJA: SLĖGIO KROSNIS',
    shortName: '★ KROSNIS',
    desc: 'Kulkos, atšokusios Cast lauke [Q], jį įkaitina ir pasibaigus laikui laukas sprogsta galinga banga'
  },
  {
    id: 'skv_geo_pierce_split',
    requires: ['skvarba', 'geometrija'],
    name: 'SINERGIJA: SKVARBIOS SKEVELDROS',
    shortName: '★ SKVARBA',
    desc: 'Pramušus priešą kiaurai, kulka už jo nugaros išskyla į 2 rikošetuojančias skeveldras'
  },
  {
    id: 'kin_term_vent_blast',
    requires: ['kinetika', 'termika'],
    name: 'SINERGIJA: GARO SMŪGIS',
    shortName: '★ GARAS',
    desc: 'Aktyvus aušinimas [R] išsviedžia priešus į sienas ir paleidžia 8 įkaitusias skeveldras aplinkui'
  }
];

export const WORKSHOP_MODS: readonly WorkshopModDef[] = [
  {
    id: 'tri_converger',
    name: 'TRIJŲ KULKŲ KONVERGENCIJA',
    shortName: '3X VĖDUOKLĖ',
    desc: 'Ginklas šauna 3 kulkų vėduokle, kuri susieina ties taikikliu. Žiauriai efektyvu prieš minias ir rikošetams.'
  },
  {
    id: 'rail_burst',
    name: 'HIPERGARSINIS VAMZDIS',
    shortName: 'HIPERGARSIS',
    desc: 'Lėtesnis tempas, bet kiekviena kulka turi +65% greičio, pramuša minią kiaurai ir greitai lamdo skydus.'
  },
  {
    id: 'ricochet_storm',
    name: 'RIKOŠETŲ AUDRA',
    shortName: 'AUDRA',
    desc: '+32% šaudymo spartos, +2 garantuoti rikošetai nuo plieno ir mažesnis kaitimas.'
  }
];

const META_STORAGE_KEY = 'vilnius_physics_arpg_meta_v2';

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
      unlocks: {
        startingRifleVelocity: Math.min(3, Math.max(0, Math.floor(p.unlocks?.startingRifleVelocity ?? 0))),
        extraCastCharge: Math.min(1, Math.max(0, Math.floor(p.unlocks?.extraCastCharge ?? 0))),
        duoChanceBoost: Math.min(2, Math.max(0, Math.floor(p.unlocks?.duoChanceBoost ?? 0))),
        worldRichness: Math.min(2, Math.max(0, Math.floor(p.unlocks?.worldRichness ?? 0)))
      }
    };
  } catch {
    return {
      dataPoints: 0,
      runsPlayed: 0,
      victories: 0,
      bestTime: 0,
      unlocks: {
        startingRifleVelocity: 0,
        extraCastCharge: 0,
        duoChanceBoost: 0,
        worldRichness: 0
      }
    };
  }
}

export function saveMetaSave(data: MetaSaveData): void {
  try {
    localStorage.setItem(META_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// ============================================================================
// 120 FPS VISUAL FX + PHYSICAL BOUNCING BRASS SHELL CASINGS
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

export interface ShellCasing {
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
  hot: boolean;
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

export class PhysicsFx {
  readonly group = new THREE.Group();

  private readonly tracerMesh: THREE.InstancedMesh;
  private readonly tracers: TracerSeg[] = [];
  private prevTracers = 0;

  private readonly chipMesh: THREE.InstancedMesh;
  private readonly chips: ChipPart[] = [];
  private prevChips = 0;

  private readonly shellMesh: THREE.InstancedMesh;
  readonly shells: ShellCasing[] = [];
  private prevShells = 0;

  private readonly rings: ShockRingFx[] = [];
  private readonly flashLight: THREE.PointLight;
  private flashTimer = 0;

  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpColor = new THREE.Color();

  constructor() {
    const tGeo = new THREE.BoxGeometry(0.042, 0.042, 1.0);
    const tMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.86 });
    this.tracerMesh = new THREE.InstancedMesh(tGeo, tMat, 96);
    this.tracerMesh.frustumCulled = false;
    this.tracerMesh.count = 0;
    this.tracerMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.tracerMesh);
    for (let i = 0; i < 96; i++) {
      this.tracers.push({ active: false, x: 0, y: 1.1, z: 0, yaw: 0, len: 1, thick: 1, life: 0, maxLife: 0.06, color: 0xf2e4c2 });
    }

    const cGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    const cMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.chipMesh = new THREE.InstancedMesh(cGeo, cMat, 240);
    this.chipMesh.frustumCulled = false;
    this.chipMesh.count = 0;
    this.chipMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.chipMesh);
    for (let i = 0; i < 240; i++) {
      this.chips.push({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.35, size: 1, color: 0xffffff });
    }

    const sGeo = new THREE.BoxGeometry(0.06, 0.06, 0.16);
    const sMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.shellMesh = new THREE.InstancedMesh(sGeo, sMat, 72);
    this.shellMesh.frustumCulled = false;
    this.shellMesh.count = 0;
    this.shellMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.shellMesh);
    for (let i = 0; i < 72; i++) {
      this.shells.push({
        active: false,
        x: 0,
        y: 1,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rotY: 0,
        life: 0,
        maxLife: 3.2,
        hot: false
      });
    }

    const rGeo = new THREE.RingGeometry(0.84, 1.0, 28);
    rGeo.rotateX(-Math.PI * 0.5);
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xe6cfa8,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(rGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.rings.push({ active: false, x: 0, z: 0, maxR: 3, life: 0, maxLife: 0.26, mesh, mat });
    }

    this.flashLight = new THREE.PointLight(0xffd79e, 0, 13, 1.8);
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
    this.tracerMesh.count = 0;
    this.chipMesh.count = 0;
    this.shellMesh.count = 0;
    this.flashLight.intensity = 0;
  }

  spawnTracer(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    color = 0xf2e4c2,
    thick = 1.0,
    maxLife = 0.055
  ): void {
    const slot = this.tracers.find((t) => !t.active) ?? this.tracers[0];
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.max(0.15, Math.hypot(dx, dz));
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
    speed = 5.5,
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
      slot.vy = 1.6 + Math.random() * 3.5;
      slot.vz = Math.cos(ang) * spd;
      slot.life = 0;
      slot.maxLife = 0.22 + Math.random() * 0.26;
      slot.size = size * (0.65 + Math.random() * 0.65);
      slot.color = color;
    }
  }

  spawnShell(x: number, y: number, z: number, ejectX: number, ejectZ: number, hot: boolean): void {
    let slot = this.shells.find((s) => !s.active);
    if (!slot) slot = this.shells.reduce((a, b) => (b.life > a.life ? b : a), this.shells[0]);
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    const spd = 2.6 + Math.random() * 1.4;
    slot.vx = ejectX * spd + (Math.random() - 0.5) * 0.8;
    slot.vy = 2.4 + Math.random() * 1.0;
    slot.vz = ejectZ * spd + (Math.random() - 0.5) * 0.8;
    slot.rotY = Math.random() * Math.PI * 2;
    slot.life = 0;
    slot.maxLife = hot ? 4.0 : 3.0;
    slot.hot = hot;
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
    slot.mat.opacity = 0.78;
    slot.mesh.position.set(x, 0.08, z);
    slot.mesh.scale.setScalar(0.35);
    slot.mesh.visible = true;
  }

  triggerFlash(x: number, y: number, z: number, color = 0xffd79e, intensity = 5.0, duration = 0.055): void {
    this.flashLight.position.set(x, y, z);
    this.flashLight.color.setHex(color);
    this.flashLight.intensity = intensity;
    this.flashTimer = duration;
  }

  update(dt: number): void {
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) this.flashLight.intensity = 0;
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
      const shrink = s.life > s.maxLife - 0.8 ? Math.max(0.05, (s.maxLife - s.life) / 0.8) : 1;
      this.tmpPos.set(s.x, s.y, s.z);
      this.tmpEuler.set(0, s.rotY, 0);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.setScalar(s.hot ? 1.25 * shrink : shrink);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.shellMesh.setMatrixAt(sc, this.tmpMat);
      this.shellMesh.setColorAt(sc, this.tmpColor.setHex(s.hot ? 0xff6e2b : 0xd4b26a));
      sc++;
    }
    this.shellMesh.count = sc;
    if (sc > 0 || this.prevShells > 0) {
      this.shellMesh.instanceMatrix.needsUpdate = true;
      if (this.shellMesh.instanceColor) this.shellMesh.instanceColor.needsUpdate = true;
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
      r.mat.opacity = (1 - t) * 0.72;
    }
  }
}

// ============================================================================
// SLEEK KINETIC CONTAINMENT FIELD (CRISP RING + ROTATING INNER ARC, NO PANCAKE)
// ============================================================================
export interface CastField {
  active: boolean;
  x: number;
  z: number;
  radius: number;
  life: number;
  maxLife: number;
  heatStored: number;
  group: THREE.Group;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  innerRingMesh: THREE.Mesh;
  innerRingMat: THREE.MeshBasicMaterial;
}

export interface Bullet {
  active: boolean;
  fromPlayer: boolean;
  isFragment: boolean;
  isOmega: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  speed: number;
  damage: number;
  knockback: number;
  bouncesLeft: number;
  bounceCount: number;
  life: number;
  maxLife: number;
  color: number;
  ignoreBoxId: number;
  hitEnemyIds: Set<number>;
}

export interface EnemyHitQuery {
  id: number;
  x: number;
  z: number;
  radius: number;
  hasFrontShield: boolean;
  yaw: number;
  isArmored: boolean;
  gravityPullRadius: number;
}

export interface BallisticCallbacks {
  getLivingEnemies: () => EnemyHitQuery[];
  onBulletHitEnemy: (
    enemyId: number,
    bullet: Bullet,
    hitX: number,
    hitZ: number,
    dirX: number,
    dirZ: number
  ) => { reflected: boolean; nx: number; nz: number; armorHit: boolean; killed: boolean };
  onBulletHitPlayer: (bullet: Bullet, dirX: number, dirZ: number) => void;
  onShockwave: (x: number, z: number, radius: number, force: number, damage: number, color: number, ignites: boolean) => void;
  onBoxShattered: (box: WorldBox, dirX: number, dirZ: number) => void;
}

const MAX_BULLETS = 240;

export class BallisticSystem {
  readonly group = new THREE.Group();
  readonly bullets: Bullet[] = [];
  readonly fields: CastField[] = [];

  private readonly bulletMesh: THREE.InstancedMesh;
  private prevBullets = 0;
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpColor = new THREE.Color();

  constructor() {
    const bGeo = new THREE.BoxGeometry(0.065, 0.065, 0.56);
    const bMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.bulletMesh = new THREE.InstancedMesh(bGeo, bMat, MAX_BULLETS);
    this.bulletMesh.frustumCulled = false;
    this.bulletMesh.count = 0;
    this.bulletMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.bulletMesh);

    for (let i = 0; i < MAX_BULLETS; i++) {
      this.bullets.push({
        active: false,
        fromPlayer: true,
        isFragment: false,
        isOmega: false,
        x: 0,
        z: 0,
        vx: 0,
        vz: 0,
        speed: 32,
        damage: 18,
        knockback: 3,
        bouncesLeft: 1,
        bounceCount: 0,
        life: 0,
        maxLife: 1.5,
        color: 0xf2e4c2,
        ignoreBoxId: -1,
        hitEnemyIds: new Set<number>()
      });
    }

    // Crisp hollow kinetic containment rings (no opaque flat pancake!)
    const ringGeo = new THREE.RingGeometry(0.955, 1.0, 36);
    ringGeo.rotateX(-Math.PI * 0.5);
    const innerGeo = new THREE.RingGeometry(0.68, 0.705, 6);
    innerGeo.rotateX(-Math.PI * 0.5);
    for (let i = 0; i < 2; i++) {
      const fGroup = new THREE.Group();
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x8ac6e8,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.position.y = 0.07;

      const innerRingMat = new THREE.MeshBasicMaterial({
        color: 0x8ac6e8,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const innerRingMesh = new THREE.Mesh(innerGeo, innerRingMat);
      innerRingMesh.position.y = 0.05;

      fGroup.add(ringMesh, innerRingMesh);
      fGroup.visible = false;
      this.group.add(fGroup);

      this.fields.push({
        active: false,
        x: 0,
        z: 0,
        radius: 3.4,
        life: 0,
        maxLife: 4.5,
        heatStored: 0,
        group: fGroup,
        ringMesh,
        ringMat,
        innerRingMesh,
        innerRingMat
      });
    }
  }

  clear(): void {
    for (const b of this.bullets) b.active = false;
    this.bulletMesh.count = 0;
    this.prevBullets = 0;
    this.bulletMesh.instanceMatrix.needsUpdate = true;
    for (const f of this.fields) {
      f.active = false;
      f.group.visible = false;
    }
  }

  spawnCastField(x: number, z: number, radius: number, duration = 4.6): void {
    const slot = this.fields.find((f) => !f.active) ?? this.fields[0];
    slot.active = true;
    slot.x = x;
    slot.z = z;
    slot.radius = radius;
    slot.life = 0;
    slot.maxLife = duration;
    slot.heatStored = 0;
    slot.group.position.set(x, 0, z);
    slot.group.scale.setScalar(radius);
    slot.group.visible = true;
  }

  spawnBullet(opts: {
    fromPlayer: boolean;
    isFragment?: boolean;
    isOmega?: boolean;
    x: number;
    z: number;
    dirX: number;
    dirZ: number;
    speed: number;
    damage: number;
    knockback: number;
    bouncesLeft: number;
    maxLife?: number;
    color?: number;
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
    slot.fromPlayer = opts.fromPlayer;
    slot.isFragment = Boolean(opts.isFragment);
    slot.isOmega = Boolean(opts.isOmega);
    slot.x = opts.x;
    slot.z = opts.z;
    slot.vx = opts.dirX * opts.speed;
    slot.vz = opts.dirZ * opts.speed;
    slot.speed = opts.speed;
    slot.damage = opts.damage;
    slot.knockback = opts.knockback;
    slot.bouncesLeft = opts.bouncesLeft;
    slot.bounceCount = 0;
    slot.life = 0;
    slot.maxLife = opts.maxLife ?? (opts.isFragment ? 0.45 : 1.55);
    slot.color = opts.color ?? (opts.fromPlayer ? 0xf2e4c2 : 0xe87058);
    slot.ignoreBoxId = opts.ignoreBoxId ?? -1;
    slot.hitEnemyIds.clear();
  }

  displaceBulletsFromShockwave(cx: number, cz: number, radius: number, force: number): void {
    const rSq = radius * radius;
    for (let i = 0; i < this.bullets.length; i++) {
      const b = this.bullets[i];
      if (!b.active) continue;
      const dx = b.x - cx;
      const dz = b.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq > rSq || dSq < 0.001) continue;
      const d = Math.sqrt(dSq);
      const falloff = 1 - d / radius;
      b.vx += (dx / d) * force * falloff * 1.4;
      b.vz += (dz / d) * force * falloff * 1.4;
      b.speed = Math.hypot(b.vx, b.vz);
      if (!b.fromPlayer) {
        b.fromPlayer = true;
        b.color = 0xf7d88b;
        b.damage *= 1.8;
        b.hitEnemyIds.clear();
      }
    }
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
    bounces = 0,
    ignoreBoxId = -1
  ): void {
    const baseAng = Math.atan2(dirX, dirZ);
    for (let k = 0; k < count; k++) {
      const frac = count > 1 ? k / (count - 1) - 0.5 : 0;
      const ang = baseAng + frac * 0.72 + (Math.random() - 0.5) * 0.14;
      this.spawnBullet({
        fromPlayer: true,
        isFragment: true,
        x: x + Math.sin(ang) * 0.18,
        z: z + Math.cos(ang) * 0.18,
        dirX: Math.sin(ang),
        dirZ: Math.cos(ang),
        speed: speed * (0.85 + Math.random() * 0.3),
        damage,
        knockback: 2.2,
        bouncesLeft: bounces,
        maxLife: 0.42,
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
    const enemies = cbs.getLivingEnemies();
    const hasShockBounce = player.hasDuo('geo_kin_shock_bounce');
    const hasInfernoCast = player.hasDuo('sleg_term_inferno_cast');
    const hasPierceSplit = player.hasDuo('skv_geo_pierce_split');
    const geoRicRank = player.getModRank('geo_ricochet');
    const geoShrapRank = player.getModRank('geo_shrapnel');
    const skvRank = player.getModRank('skv_tungsten');

    for (let i = 0; i < this.fields.length; i++) {
      const f = this.fields[i];
      if (!f.active) continue;
      f.life += dt;
      const frac = 1 - f.life / f.maxLife;
      const heatFrac = Math.min(1, f.heatStored / 100);
      f.innerRingMesh.rotation.y += dt * (1.2 + heatFrac * 2.4);
      const col = heatFrac > 0.3 ? 0xe87d4a : 0x8ac6e8;
      f.ringMat.color.setHex(col);
      f.innerRingMat.color.setHex(col);
      f.ringMat.opacity = Math.min(0.88, frac * 1.8);
      f.innerRingMat.opacity = Math.min(0.45, frac * 0.9);

      if (f.life >= f.maxLife) {
        f.active = false;
        f.group.visible = false;
        if (hasInfernoCast && f.heatStored > 10) {
          cbs.onShockwave(f.x, f.z, f.radius * 1.45, 14, 55 + f.heatStored * 0.7, 0xe87d4a, true);
        }
      }
    }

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
        const drag = Math.max(0.2, 1 - dt * 2.4);
        b.vx *= drag;
        b.vz *= drag;
      }

      if (b.fromPlayer) {
        for (let ei = 0; ei < enemies.length; ei++) {
          const e = enemies[ei];
          if (e.gravityPullRadius <= 0) continue;
          const gx = e.x - b.x;
          const gz = e.z - b.z;
          const gSq = gx * gx + gz * gz;
          if (gSq < e.gravityPullRadius * e.gravityPullRadius && gSq > 0.25) {
            const gd = Math.sqrt(gSq);
            const pull = (1 - gd / e.gravityPullRadius) * 44.0 * dt;
            b.vx += (gx / gd) * pull;
            b.vz += (gz / gd) * pull;
          }
        }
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

      let bouncedOnCast = false;
      if (b.fromPlayer) {
        for (let fi = 0; fi < this.fields.length; fi++) {
          const f = this.fields[fi];
          if (!f.active) continue;
          const curD = Math.hypot(b.x - f.x, b.z - f.z);
          const nextD = Math.hypot(b.x + dirX * stepDist - f.x, b.z + dirZ * stepDist - f.z);
          if (curD <= f.radius && nextD > f.radius && b.bouncesLeft > 0) {
            const nx = (f.x - b.x) / Math.max(0.01, curD);
            const nz = (f.z - b.z) / Math.max(0.01, curD);
            const dot = dirX * nx + dirZ * nz;
            const rx = dirX - 2 * dot * nx;
            const rz = dirZ - 2 * dot * nz;
            b.vx = rx * b.speed;
            b.vz = rz * b.speed;
            b.bouncesLeft--;
            b.bounceCount++;
            b.damage *= 1 + 0.22 + geoRicRank * 0.25;
            b.hitEnemyIds.clear();
            if (hasInfernoCast) f.heatStored = Math.min(100, f.heatStored + 18);
            fx.spawnChips(b.x, 1.05, b.z, nx, nz, 4, 0x8ac6e8, 4.5, 0.8);
            bouncedOnCast = true;
            break;
          }
        }
      }

      const wallHit = bouncedOnCast
        ? null
        : world.raycastSegment(b.x, b.z, dirX, dirZ, stepDist, b.ignoreBoxId);
      const maxStep = wallHit ? wallHit.dist : stepDist;

      let bulletDead = false;

      if (b.fromPlayer) {
        for (let ei = 0; ei < enemies.length; ei++) {
          const e = enemies[ei];
          if (b.hitEnemyIds.has(e.id)) continue;
          const fxE = e.x - b.x;
          const fzE = e.z - b.z;
          const proj = fxE * dirX + fzE * dirZ;
          const hr = e.radius + (b.isOmega ? 0.3 : 0.16);
          if (proj < -hr || proj > maxStep + hr) continue;
          const ct = Math.max(0, Math.min(maxStep, proj));
          const cx = b.x + dirX * ct - e.x;
          const cz = b.z + dirZ * ct - e.z;
          if (cx * cx + cz * cz > hr * hr) continue;

          const hitX = b.x + dirX * ct;
          const hitZ = b.z + dirZ * ct;
          const res = cbs.onBulletHitEnemy(e.id, b, hitX, hitZ, dirX, dirZ);

          if (res.reflected) {
            const dot = dirX * res.nx + dirZ * res.nz;
            const rx = dirX - 2 * dot * res.nx;
            const rz = dirZ - 2 * dot * res.nz;
            b.x = hitX + res.nx * 0.14;
            b.z = hitZ + res.nz * 0.14;
            b.vx = rx * b.speed * 0.92;
            b.vz = rz * b.speed * 0.92;
            b.bounceCount++;
            b.damage *= 1 + 0.25 + geoRicRank * 0.25;
            b.hitEnemyIds.clear();
            fx.spawnTracer(prevX, 1.08, prevZ, hitX, 1.08, hitZ, b.color);
            fx.spawnChips(hitX, 1.08, hitZ, res.nx, res.nz, 7, 0xffd78a, 6.2, 0.9);
            if (hasShockBounce) {
              cbs.onShockwave(hitX, hitZ, 2.8, 9.5, 18, 0xe6b86a, false);
            }
            if (!b.isFragment && (geoShrapRank > 0 || b.isOmega)) {
              this.spawnFragmentCone(hitX, hitZ, rx, rz, 2 + geoShrapRank, b.damage * 0.45, 22, 0xffd27a, 1);
            }
            bulletDead = b.bouncesLeft <= 0 && !b.isOmega;
            b.bouncesLeft = Math.max(0, b.bouncesLeft - 1);
            break;
          }

          b.hitEnemyIds.add(e.id);
          const velKeep = b.isOmega ? 0.88 : 0.62 + skvRank * 0.08;
          const nextSpeed = b.speed * velKeep;
          if (!b.isFragment && hasPierceSplit && nextSpeed >= 12) {
            this.spawnFragmentCone(hitX, hitZ, dirX, dirZ, 2, b.damage * 0.45, 22, 0x8ac6e8, 1);
          }
          if (!b.isFragment && res.armorHit && geoShrapRank > 0) {
            this.spawnFragmentCone(hitX, hitZ, -dirX, -dirZ, 2 + geoShrapRank, b.damage * 0.4, 20, 0xf2c87a, 0);
          }

          if (nextSpeed < 13.5 || b.isFragment) {
            fx.spawnTracer(prevX, 1.08, prevZ, hitX, 1.08, hitZ, b.color);
            bulletDead = true;
            break;
          } else {
            const defl = (Math.random() - 0.5) * 0.09;
            const nAng = Math.atan2(dirX, dirZ) + defl;
            b.vx = Math.sin(nAng) * nextSpeed;
            b.vz = Math.cos(nAng) * nextSpeed;
            b.speed = nextSpeed;
            b.damage *= 0.82;
          }
        }
      } else {
        const fxP = player.x - b.x;
        const fzP = player.z - b.z;
        const proj = fxP * dirX + fzP * dirZ;
        const pr = 0.52;
        if (proj >= -pr && proj <= maxStep + pr) {
          const ct = Math.max(0, Math.min(maxStep, proj));
          const cx = b.x + dirX * ct - player.x;
          const cz = b.z + dirZ * ct - player.z;
          if (cx * cx + cz * cz <= pr * pr) {
            cbs.onBulletHitPlayer(b, dirX, dirZ);
            bulletDead = true;
          }
        }
      }

      if (bulletDead) {
        b.active = false;
        continue;
      }

      if (wallHit) {
        const box = wallHit.box;
        fx.spawnTracer(prevX, 1.08, prevZ, wallHit.x, 1.08, wallHit.z, b.color);

        if (box.material === 'steel') {
          const dot = dirX * wallHit.nx + dirZ * wallHit.nz;
          const rx = dirX - 2 * dot * wallHit.nx;
          const rz = dirZ - 2 * dot * wallHit.nz;
          fx.spawnChips(wallHit.x, 1.08, wallHit.z, wallHit.nx, wallHit.nz, 6, 0xffd78a, 6.2, 0.9);
          if (hasShockBounce && b.fromPlayer) {
            cbs.onShockwave(wallHit.x, wallHit.z, 2.8, 9.5, 18, 0xe6b86a, false);
          }

          if (b.bouncesLeft > 0) {
            b.x = wallHit.x + wallHit.nx * 0.08;
            b.z = wallHit.z + wallHit.nz * 0.08;
            b.vx = rx * b.speed * 0.94;
            b.vz = rz * b.speed * 0.94;
            b.bouncesLeft--;
            b.bounceCount++;
            b.damage *= 1 + 0.28 + geoRicRank * 0.3;
            b.color = 0xffe296;
            b.hitEnemyIds.clear();
            if (!b.isFragment && b.fromPlayer && (geoShrapRank > 0 || b.isOmega)) {
              this.spawnFragmentCone(
                b.x,
                b.z,
                rx,
                rz,
                2 + geoShrapRank,
                b.damage * 0.42,
                22,
                0xffcf78,
                geoShrapRank >= 2 ? 1 : 0,
                box.id
              );
            }
          } else {
            b.active = false;
            continue;
          }
        } else if (box.material === 'glass') {
          const dmgRes = world.damageBox(box, b.damage + 20);
          fx.spawnChips(wallHit.x, 1.1, wallHit.z, dirX, dirZ, 12, 0x9ce2f7, 7.2, 1.05);
          if (dmgRes.destroyedNow && b.fromPlayer) {
            cbs.onBoxShattered(box, dirX, dirZ);
            this.spawnFragmentCone(
              wallHit.x + dirX * 0.35,
              wallHit.z + dirZ * 0.35,
              dirX,
              dirZ,
              5,
              22,
              24,
              0x9ce2f7,
              0,
              box.id
            );
          }
          b.ignoreBoxId = box.id;
          b.x = wallHit.x + dirX * 0.15;
          b.z = wallHit.z + dirZ * 0.15;
          b.vx *= 0.92;
          b.vz *= 0.92;
        } else {
          const dmgRes = world.damageBox(box, b.isOmega ? 65 : b.damage * 1.15);
          fx.spawnChips(wallHit.x, 1.05, wallHit.z, wallHit.nx, wallHit.nz, 7, 0x8e8a82, 5.2, 1.0);
          if (dmgRes.destroyedNow && b.fromPlayer) {
            cbs.onBoxShattered(box, dirX, dirZ);
            this.spawnFragmentCone(
              box.x + dirX * 0.5,
              box.z + dirZ * 0.5,
              dirX,
              dirZ,
              5,
              28,
              20,
              0xa8a298,
              0,
              box.id
            );
          }
          if (b.isOmega) {
            b.ignoreBoxId = box.id;
            b.x = wallHit.x + dirX * 0.3;
            b.z = wallHit.z + dirZ * 0.3;
            b.vx *= 0.78;
            b.vz *= 0.78;
          } else {
            b.active = false;
            continue;
          }
        }
      } else {
        b.x += b.vx * dt;
        b.z += b.vz * dt;
        if (b.isOmega) {
          fx.spawnTracer(prevX, 1.08, prevZ, b.x, 1.08, b.z, 0xffe8a6, 1.65, 0.08);
        }
      }

      this.tmpPos.set(b.x, 1.08, b.z);
      this.tmpEuler.set(0, Math.atan2(b.vx, b.vz), 0);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      const sx = b.isOmega ? 1.55 : b.isFragment ? 0.75 : 1.0;
      const sz = b.isOmega ? 1.9 : b.isFragment ? 0.62 : 1.0;
      this.tmpScale.set(sx, sx, sz);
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
// ARTICULATED PLAYER WITH EVOLVING WEAPON (PISTOL -> UZI OR LARGE RIFLE)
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

  x = 0;
  z = 0;
  vx = 0;
  vz = 0;
  yaw = 0;
  legYaw = 0;
  hp = 100;
  maxHp = 100;
  autoFire = false;
  weaponForm: WeaponForm = 'pistol';

  heat = 0;
  ventBoostTimer = 0;
  ventCooldown = 0;

  omegaEnergy = 100;
  omegaCharging = false;
  omegaChargeTime = 0;

  castCharges = 1;
  maxCastCharges = 1;
  castRechargeTimer = 0;

  slideTimer = 0;
  slideCooldown = 0;
  slideIframe = 0;
  slideDirX = 0;
  slideDirZ = 1;

  fireCooldown = 0;
  muzzleTimer = 0;
  recoilKick = 0;
  walkPhase = 0;

  modules: Record<string, number> = {};
  duos = new Set<DuoSynergyId>();
  workshopMods = new Set<WorkshopModId>();
  metaVelocityRank = 0;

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

    // 1. PISTOL (Small, compact starting weapon — slow, every shot counts)
    const pSlide = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.08, 0.28), metalMat);
    pSlide.position.set(0, 0.02, 0.12);
    const pGrip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.08), darkMat);
    pGrip.position.set(0, -0.05, 0.02);
    pGrip.rotation.x = -0.22;
    this.pistolGroup.add(pSlide, pGrip);

    // 2. UZI (Fast SMG evolution — compact boxy receiver + extended vertical mag)
    const uBody = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.11, 0.42), darkMat);
    uBody.position.set(0, 0.02, 0.18);
    const uBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.18, 6), metalMat);
    uBarrel.rotateX(Math.PI * 0.5);
    uBarrel.position.set(0, 0.025, 0.44);
    const uMag = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.22, 0.06), metalMat);
    uMag.position.set(0, -0.11, 0.16);
    this.uziGroup.add(uBody, uBarrel, uMag);
    this.uziGroup.visible = false;

    // 3. LARGE RIFLE (Medium tempo, heavy long-barreled rifle with stock & optic)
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
      new THREE.OctahedronGeometry(0.16, 0),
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
    this.yaw = 0;
    this.legYaw = 0;
    this.maxHp = 100;
    this.hp = 100;
    this.setWeaponForm('pistol');
    this.heat = 0;
    this.ventBoostTimer = 0;
    this.ventCooldown = 0;
    this.omegaEnergy = 100;
    this.omegaCharging = false;
    this.omegaChargeTime = 0;
    this.maxCastCharges = 1 + meta.unlocks.extraCastCharge;
    this.castCharges = this.maxCastCharges;
    this.castRechargeTimer = 0;
    this.slideTimer = 0;
    this.slideCooldown = 0;
    this.slideIframe = 0;
    this.fireCooldown = 0;
    this.muzzleTimer = 0;
    this.recoilKick = 0;
    this.modules = {};
    this.duos.clear();
    this.workshopMods.clear();
    this.metaVelocityRank = meta.unlocks.startingRifleVelocity;
    this.root.position.set(0, 0, 0);
  }

  getModRank(id: string): number {
    return this.modules[id] ?? 0;
  }

  hasDoctrine(doc: DoctrineId): boolean {
    for (const m of DOCTRINE_MODULES) {
      if (m.doctrine === doc && (this.modules[m.id] ?? 0) > 0) return true;
    }
    return false;
  }

  hasDuo(id: DuoSynergyId): boolean {
    return this.duos.has(id);
  }

  hasWorkshop(id: WorkshopModId): boolean {
    return this.workshopMods.has(id);
  }

  addModule(id: string): number {
    const def = DOCTRINE_MODULES.find((m) => m.id === id);
    if (!def) return 0;
    const next = Math.min(def.maxRank, (this.modules[id] ?? 0) + 1);
    this.modules[id] = next;
    return next;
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
    this.slideTimer = 0.28;
    this.slideIframe = 0.26;
    this.slideCooldown = 0.88;
    fx.spawnChips(this.x, 0.14, this.z, -this.slideDirX, -this.slideDirZ, 6, 0x9aa4b0, 4.4, 0.85);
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
    this.ventCooldown = Math.max(0, this.ventCooldown - dt);
    this.ventBoostTimer = Math.max(0, this.ventBoostTimer - dt);
    this.muzzleTimer = Math.max(0, this.muzzleTimer - dt);
    this.recoilKick *= Math.max(0, 1 - dt * 15);

    this.omegaEnergy = Math.min(100, this.omegaEnergy + 22 * dt);
    if (this.fireCooldown <= 0) {
      this.heat = Math.max(0, this.heat - 24 * dt);
    }
    if (this.castCharges < this.maxCastCharges) {
      this.castRechargeTimer += dt;
      if (this.castRechargeTimer >= 6.0) {
        this.castRechargeTimer = 0;
        this.castCharges++;
      }
    }

    if (this.omegaCharging) {
      this.omegaChargeTime = Math.min(0.45, this.omegaChargeTime + dt);
    }

    const toAimX = aimX - this.x;
    const toAimZ = aimZ - this.z;
    if (toAimX * toAimX + toAimZ * toAimZ > 0.04) {
      const targetYaw = Math.atan2(toAimX, toAimZ);
      this.yaw = wrapAngle(this.yaw + wrapAngle(targetYaw - this.yaw) * Math.min(1, dt * 24));
    }

    const prevX = this.x;
    const prevZ = this.z;

    if (this.slideTimer > 0) {
      this.slideTimer = Math.max(0, this.slideTimer - dt);
      const frac = this.slideTimer / 0.28;
      const spd = 8.8 + frac * 10.6;
      this.vx = this.slideDirX * spd;
      this.vz = this.slideDirZ * spd;
      world.resolveCircleMove(this.x, this.z, this.x + this.vx * dt, this.z + this.vz * dt, 0.42, this.moveOut);
      this.x = this.moveOut.x;
      this.z = this.moveOut.z;
      this.legYaw = Math.atan2(this.slideDirX, this.slideDirZ);
    } else {
      const inLen = Math.hypot(moveX, moveZ);
      const nx = inLen > 0.01 ? moveX / inLen : 0;
      const nz = inLen > 0.01 ? moveZ / inLen : 0;
      const formSpdMul = this.weaponForm === 'uzi' ? 1.08 : this.weaponForm === 'rifle' ? 0.96 : 1.02;
      const spd = (this.omegaCharging ? 4.4 : 6.4) * formSpdMul * (this.ventBoostTimer > 0 ? 1.16 : 1.0);
      this.vx += (nx * spd - this.vx) * Math.min(1, dt * 22);
      this.vz += (nz * spd - this.vz) * Math.min(1, dt * 22);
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

    const isSliding = this.slideTimer > 0;
    const speed = Math.hypot(this.vx, this.vz);
    const swing = !isSliding && speed > 0.2 ? Math.sin(this.walkPhase) * 0.56 : 0;
    this.leftLeg.rotation.x = isSliding ? -0.9 : swing;
    this.rightLeg.rotation.x = isSliding ? 0.65 : -swing;

    this.root.position.set(this.x, 0, this.z);
    this.pelvis.position.y = isSliding ? 0.44 : 0.72;
    this.torso.position.y = isSliding ? 0.48 : 0.76;
    this.pelvis.rotation.y = this.legYaw;
    this.torso.rotation.y = this.yaw - this.recoilKick * 0.14;
    this.torso.rotation.x = isSliding ? -0.22 : -this.recoilKick * 0.07;
    this.gunPivot.position.z = 0.2 - this.recoilKick * 0.16;

    this.muzzleFlash.visible = this.muzzleTimer > 0;
    if (this.muzzleTimer > 0) {
      this.muzzleFlash.scale.setScalar(0.8 + Math.random() * 0.6);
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
