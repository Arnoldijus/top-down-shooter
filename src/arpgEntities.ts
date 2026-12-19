import * as THREE from 'three';
import { InfiniteWorld } from './arpgWorld';

export type WeaponKind = 'shotgun' | 'rifle';
export type EnemyKind = 'stalker' | 'brute' | 'volatile' | 'horror';

export type UpgradeId =
  | 'heavy_slug'
  | 'close_overcharge'
  | 'domino_shove'
  | 'volatile_catalyst'
  | 'wide_concussion'
  | 'kinetic_piercer'
  | 'execution_surge'
  | 'iron_resolve';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  tag: 'GINKLAS' | 'FIZIKA' | 'KŪNAS';
  maxRank: number;
  desc: (nextRank: number) => string;
}

export const UPGRADE_POOL: readonly UpgradeDef[] = [
  {
    id: 'heavy_slug',
    name: 'SUNKUSIS ŠŪVIS',
    tag: 'GINKLAS',
    maxRank: 2,
    desc: (r) =>
      r === 1
        ? 'Šratinis šauna vieną masyvią kulką: pramuša 4 priešus ir atatranka stumia tave atgal'
        : 'Masyvi kulka pramuša 6 priešus, +45% žalos ir iškart palaužia Sunkiasvorių pusiausvyrą'
  },
  {
    id: 'close_overcharge',
    name: 'ARTIMA EGZEKUCIJA',
    tag: 'FIZIKA',
    maxRank: 2,
    desc: (r) =>
      r === 1
        ? 'Nukovus priešą iš arti (<4.5m), kitas šūvis pramuša visą eilę su žiauria jėga'
        : 'Nukovus iš arti (<5.5m), kiti 2 šūviai pramuša visus priešus ir akimirksniu juos apsvaigina'
  },
  {
    id: 'domino_shove',
    name: 'DOMINO STŪMIMAS',
    tag: 'FIZIKA',
    maxRank: 3,
    desc: (r) => `Nustumti [F] ar nušauti priešai atsitrenkę į kitus apsvaigina abu ir padaro ${28 + r * 18} žalos`
  },
  {
    id: 'volatile_catalyst',
    name: 'SPROGSTANTIS STŪMIMAS',
    tag: 'FIZIKA',
    maxRank: 2,
    desc: (r) =>
      r === 1
        ? 'Stūmimas [F] sužeistą priešą paverčia Nestabiliu (po 1.1s jis sprogsta minioje)'
        : 'Stūmimas [F] bet kurį smulkų priešą iškart paverčia Nestabiliu ir nustumia 40% toliau'
  },
  {
    id: 'wide_concussion',
    name: 'SMŪGIO BANGA',
    tag: 'GINKLAS',
    maxRank: 3,
    desc: (r) => `Šratinis gauna +${r * 35}% atstūmimo ir akimirksniu nutraukia Sėlintojų šuolius bei Sunkiasvorių smūgius`
  },
  {
    id: 'kinetic_piercer',
    name: 'SKVARBI UGNIS',
    tag: 'GINKLAS',
    maxRank: 3,
    desc: (r) => `Automatas pramuša +${r * 2} papildomus priešus ir +${r * 45}% greičiau palaužia Sunkiasvorius`
  },
  {
    id: 'execution_surge',
    name: 'EGZEKUCIJOS RITMAS',
    tag: 'KŪNAS',
    maxRank: 3,
    desc: (r) => `Finisheris [E] atstato +${18 + r * 10} HP, nustumia artimus priešus ir pagreitina judėjimą 3.5s`
  },
  {
    id: 'iron_resolve',
    name: 'GELEŽINĖ VALIA',
    tag: 'KŪNAS',
    maxRank: 3,
    desc: (r) => `+${r * 35} Max HP, -${r * 16}% Dash atsigavimo laiko ir tvirtesnė apsauga nuo smūgių`
  }
];

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// ============================================================================
// DRY, CLEAN VISUAL FX POOL (NO SCORCH DECALS, NO NEON ZEPPELINS, NO CLUTTER)
// ============================================================================
interface TracerItem {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  len: number;
  color: number;
}

interface SparkItem {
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

interface BloodStain {
  active: boolean;
  x: number;
  z: number;
  rotY: number;
  scale: number;
  life: number;
  maxLife: number;
}

interface ShockRing {
  active: boolean;
  x: number;
  z: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

export class ArpgFx {
  readonly group = new THREE.Group();

  private readonly tracerMesh: THREE.InstancedMesh;
  private readonly tracers: TracerItem[] = [];
  private prevTracers = 0;

  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly sparks: SparkItem[] = [];
  private prevSparks = 0;

  private readonly bloodMesh: THREE.InstancedMesh;
  private readonly bloods: BloodStain[] = [];
  private prevBloods = 0;

  private readonly rings: ShockRing[] = [];
  private readonly flashLight: THREE.PointLight;
  private flashTimer = 0;

  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpColor = new THREE.Color();

  constructor() {
    // 1. Razor-thin dry ballistic tracers
    const tGeo = new THREE.BoxGeometry(0.045, 0.045, 1.0);
    const tMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.82 });
    this.tracerMesh = new THREE.InstancedMesh(tGeo, tMat, 48);
    this.tracerMesh.frustumCulled = false;
    this.tracerMesh.count = 0;
    this.tracerMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.tracerMesh);
    for (let i = 0; i < 48; i++) {
      this.tracers.push({ active: false, life: 0, maxLife: 0.06, x: 0, y: 1.1, z: 0, yaw: 0, len: 1, color: 0xf2e6c8 });
    }

    // 2. Crisp pixel sparks & blood droplets
    const sGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    const sMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.sparkMesh = new THREE.InstancedMesh(sGeo, sMat, 180);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.count = 0;
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.sparkMesh);
    for (let i = 0; i < 180; i++) {
      this.sparks.push({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.35, size: 1, color: 0xffffff });
    }

    // 3. Minimal fading ground blood stains (capped at 40, fade cleanly in 7s -> zero clutter)
    const bGeo = new THREE.CircleGeometry(0.55, 7);
    bGeo.rotateX(-Math.PI * 0.5);
    const bMat = new THREE.MeshBasicMaterial({ color: 0x4c1215, transparent: true, opacity: 0.65, depthWrite: false });
    this.bloodMesh = new THREE.InstancedMesh(bGeo, bMat, 40);
    this.bloodMesh.frustumCulled = false;
    this.bloodMesh.count = 0;
    this.bloodMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.bloodMesh);
    for (let i = 0; i < 40; i++) {
      this.bloods.push({ active: false, x: 0, z: 0, rotY: 0, scale: 1, life: 0, maxLife: 7.0 });
    }

    // 4. Brief expanding shockwave rings (vanish completely in 0.28s, zero lingering decals)
    const rGeo = new THREE.RingGeometry(0.82, 1.0, 24);
    rGeo.rotateX(-Math.PI * 0.5);
    for (let i = 0; i < 10; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xe6cfa8,
        transparent: true,
        opacity: 0.7,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(rGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.rings.push({ active: false, x: 0, z: 0, maxRadius: 3, life: 0, maxLife: 0.28, mesh, mat });
    }

    // 5. Crisp muzzle/impact flash light
    this.flashLight = new THREE.PointLight(0xffd79e, 0, 12, 1.8);
    this.group.add(this.flashLight);
  }

  clear(): void {
    for (const t of this.tracers) t.active = false;
    for (const s of this.sparks) s.active = false;
    for (const b of this.bloods) b.active = false;
    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
    }
    this.tracerMesh.count = 0;
    this.sparkMesh.count = 0;
    this.bloodMesh.count = 0;
    this.flashLight.intensity = 0;
    this.flashTimer = 0;
  }

  spawnTracer(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, color = 0xf2e4c2): void {
    let slot = this.tracers.find((t) => !t.active) ?? this.tracers[0];
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.max(0.2, Math.hypot(dx, dz));
    slot.active = true;
    slot.life = 0;
    slot.maxLife = 0.055;
    slot.x = (x1 + x2) * 0.5;
    slot.y = (y1 + y2) * 0.5;
    slot.z = (z1 + z2) * 0.5;
    slot.yaw = Math.atan2(dx, dz);
    slot.len = len;
    slot.color = color;
  }

  spawnSparks(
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
    for (let k = 0; k < count; k++) {
      let slot: SparkItem | null = null;
      for (let i = 0; i < this.sparks.length; i++) {
        if (!this.sparks[i].active) {
          slot = this.sparks[i];
          break;
        }
      }
      if (!slot) slot = this.sparks[Math.floor(Math.random() * this.sparks.length)];
      const spread = (Math.random() - 0.5) * 1.6;
      const spd = speed * (0.45 + Math.random() * 0.85);
      const ang = Math.atan2(dirX, dirZ) + spread;
      slot.active = true;
      slot.x = x + (Math.random() - 0.5) * 0.22;
      slot.y = y + (Math.random() - 0.5) * 0.22;
      slot.z = z + (Math.random() - 0.5) * 0.22;
      slot.vx = Math.sin(ang) * spd;
      slot.vy = 1.6 + Math.random() * 3.4;
      slot.vz = Math.cos(ang) * spd;
      slot.life = 0;
      slot.maxLife = 0.24 + Math.random() * 0.24;
      slot.size = size * (0.7 + Math.random() * 0.65);
      slot.color = color;
    }
  }

  spawnBloodStain(x: number, z: number, scale = 1.0): void {
    let slot = this.bloods.find((b) => !b.active);
    if (!slot) {
      slot = this.bloods.reduce((a, b) => (b.life > a.life ? b : a), this.bloods[0]);
    }
    slot.active = true;
    slot.x = x + (Math.random() - 0.5) * 0.3;
    slot.z = z + (Math.random() - 0.5) * 0.3;
    slot.rotY = Math.random() * Math.PI * 2;
    slot.scale = scale * (0.75 + Math.random() * 0.5);
    slot.life = 0;
    slot.maxLife = 6.5;
  }

  spawnShockRing(x: number, z: number, maxRadius: number, color = 0xe8d4b0, duration = 0.28): void {
    const slot = this.rings.find((r) => !r.active) ?? this.rings[0];
    slot.active = true;
    slot.x = x;
    slot.z = z;
    slot.maxRadius = maxRadius;
    slot.life = 0;
    slot.maxLife = duration;
    slot.mat.color.setHex(color);
    slot.mat.opacity = 0.78;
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

  update(dt: number): void {
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) this.flashLight.intensity = 0;
    }

    // Tracers
    let tc = 0;
    for (let i = 0; i < this.tracers.length; i++) {
      const t = this.tracers[i];
      if (!t.active) continue;
      t.life += dt;
      if (t.life >= t.maxLife) {
        t.active = false;
        continue;
      }
      const w = 1 - t.life / t.maxLife;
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

    // Sparks / Pixels
    let sc = 0;
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        continue;
      }
      s.vy -= 14.5 * dt;
      s.x += s.vx * dt;
      s.y = Math.max(0.04, s.y + s.vy * dt);
      s.z += s.vz * dt;
      if (s.y <= 0.05) {
        s.vx *= 0.7;
        s.vz *= 0.7;
      }
      const fade = Math.max(0.05, 1 - s.life / s.maxLife);
      this.tmpPos.set(s.x, s.y, s.z);
      this.tmpEuler.set(s.life * 7, s.life * 9, 0);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.setScalar(s.size * fade);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.sparkMesh.setMatrixAt(sc, this.tmpMat);
      this.sparkMesh.setColorAt(sc, this.tmpColor.setHex(s.color));
      sc++;
    }
    this.sparkMesh.count = sc;
    if (sc > 0 || this.prevSparks > 0) {
      this.sparkMesh.instanceMatrix.needsUpdate = true;
      if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
    }
    this.prevSparks = sc;

    // Fading Blood Stains
    let bc = 0;
    for (let i = 0; i < this.bloods.length; i++) {
      const b = this.bloods[i];
      if (!b.active) continue;
      b.life += dt;
      if (b.life >= b.maxLife) {
        b.active = false;
        continue;
      }
      const shrink = b.life > b.maxLife - 1.5 ? Math.max(0.05, (b.maxLife - b.life) / 1.5) : 1.0;
      this.tmpPos.set(b.x, 0.025, b.z);
      this.tmpEuler.set(0, b.rotY, 0);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.setScalar(b.scale * shrink);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.bloodMesh.setMatrixAt(bc, this.tmpMat);
      bc++;
    }
    this.bloodMesh.count = bc;
    if (bc > 0 || this.prevBloods > 0) {
      this.bloodMesh.instanceMatrix.needsUpdate = true;
    }
    this.prevBloods = bc;

    // Shockwave Rings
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
      const rad = 0.35 + (r.maxRadius - 0.35) * ease;
      r.mesh.scale.setScalar(rad);
      r.mat.opacity = (1 - t) * 0.72;
    }
  }
}

// ============================================================================
// ARTICULATED GROUNDED PLAYER
// ============================================================================
export class ArpgPlayer {
  readonly root = new THREE.Group();
  private readonly pelvis = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();
  private readonly gunPivot = new THREE.Group();
  private readonly shotgunMesh: THREE.Group;
  private readonly rifleMesh: THREE.Group;
  private readonly muzzleFlash: THREE.Mesh;

  x = 0;
  z = 0;
  vx = 0;
  vz = 0;
  yaw = 0;
  legYaw = 0;
  hp = 100;
  maxHp = 100;
  weapon: WeaponKind = 'shotgun';
  autoFire = false;

  fireCooldown = 0;
  dashTimer = 0;
  dashCooldown = 0;
  dashIframe = 0;
  dashDirX = 0;
  dashDirZ = 1;

  shoveCooldown = 0;
  shoveAnim = 0;
  muzzleTimer = 0;
  recoilKick = 0;
  walkPhase = 0;
  overchargeShots = 0;
  surgeTimer = 0;
  hitFlashTimer = 0;

  upgrades: Partial<Record<UpgradeId, number>> = {};

  private readonly moveOut = { x: 0, z: 0 };

  constructor() {
    const coatMat = new THREE.MeshLambertMaterial({ color: 0x6f7c66, flatShading: true });
    const yokeMat = new THREE.MeshLambertMaterial({ color: 0xaab496, flatShading: true });
    const pantsMat = new THREE.MeshLambertMaterial({ color: 0x353a38, flatShading: true });
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x1f2328, flatShading: true });
    const packMat = new THREE.MeshLambertMaterial({ color: 0x6f5138, flatShading: true });
    const skinMat = new THREE.MeshLambertMaterial({ color: 0xd4a486, flatShading: true });
    const metalMat = new THREE.MeshLambertMaterial({ color: 0x454c54, flatShading: true });
    const woodMat = new THREE.MeshLambertMaterial({ color: 0x6b4228, flatShading: true });

    // Grounded soft shadow disc
    const shGeo = new THREE.CircleGeometry(0.46, 12);
    shGeo.rotateX(-Math.PI * 0.5);
    const shMesh = new THREE.Mesh(
      shGeo,
      new THREE.MeshBasicMaterial({ color: 0x05070a, transparent: true, opacity: 0.55, depthWrite: false })
    );
    shMesh.position.y = 0.03;
    this.root.add(shMesh);

    this.pelvis.position.y = 0.72;
    this.root.add(this.pelvis);

    const legGeo = new THREE.BoxGeometry(0.16, 0.68, 0.18);
    this.leftLeg.position.set(0.13, 0, 0);
    const llMesh = new THREE.Mesh(legGeo, pantsMat);
    llMesh.position.y = -0.34;
    llMesh.castShadow = true;
    this.leftLeg.add(llMesh);

    this.rightLeg.position.set(-0.13, 0, 0);
    const rlMesh = new THREE.Mesh(legGeo, pantsMat);
    rlMesh.position.y = -0.34;
    rlMesh.castShadow = true;
    this.rightLeg.add(rlMesh);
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

    // Weapon arm mount
    this.gunPivot.position.set(-0.24, 0.38, 0.2);
    this.torso.add(this.gunPivot);

    this.shotgunMesh = new THREE.Group();
    const sgStock = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.28), woodMat);
    sgStock.position.z = -0.1;
    const sgBody = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.11, 0.56), metalMat);
    sgBody.position.z = 0.24;
    const sgPump = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.2), woodMat);
    sgPump.position.set(0, -0.03, 0.34);
    this.shotgunMesh.add(sgStock, sgBody, sgPump);

    this.rifleMesh = new THREE.Group();
    const rfBody = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.72), darkMat);
    rfBody.position.z = 0.28;
    const rfBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 0.35, 6), metalMat);
    rfBarrel.rotateX(Math.PI * 0.5);
    rfBarrel.position.set(0, 0.02, 0.72);
    this.rifleMesh.add(rfBody, rfBarrel);
    this.rifleMesh.visible = false;

    this.muzzleFlash = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.18, 0),
      new THREE.MeshBasicMaterial({ color: 0xffe4a0 })
    );
    this.muzzleFlash.position.set(0, 0.02, 0.78);
    this.muzzleFlash.visible = false;

    this.gunPivot.add(this.shotgunMesh, this.rifleMesh, this.muzzleFlash);
  }

  getRank(id: UpgradeId): number {
    return this.upgrades[id] ?? 0;
  }

  applyUpgrade(id: UpgradeId): number {
    const def = UPGRADE_POOL.find((u) => u.id === id);
    if (!def) return 0;
    const prev = this.upgrades[id] ?? 0;
    const next = Math.min(def.maxRank, prev + 1);
    this.upgrades[id] = next;
    if (id === 'iron_resolve' && next > prev) {
      this.maxHp += 35;
      this.hp = Math.min(this.maxHp, this.hp + 35);
    }
    return next;
  }

  rollUpgrades(count = 3): UpgradeDef[] {
    const avail = UPGRADE_POOL.filter((u) => (this.upgrades[u.id] ?? 0) < u.maxRank);
    const pool = [...avail];
    const out: UpgradeDef[] = [];
    while (out.length < count && pool.length > 0) {
      const idx = Math.floor(Math.random() * pool.length);
      out.push(pool.splice(idx, 1)[0]);
    }
    return out;
  }

  reset(): void {
    this.x = 0;
    this.z = 0;
    this.vx = 0;
    this.vz = 0;
    this.yaw = 0;
    this.legYaw = 0;
    this.maxHp = 100;
    this.hp = 100;
    this.weapon = 'shotgun';
    this.shotgunMesh.visible = true;
    this.rifleMesh.visible = false;
    this.upgrades = {};
    this.fireCooldown = 0;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.dashIframe = 0;
    this.shoveCooldown = 0;
    this.shoveAnim = 0;
    this.muzzleTimer = 0;
    this.recoilKick = 0;
    this.overchargeShots = 0;
    this.surgeTimer = 0;
    this.hitFlashTimer = 0;
    this.root.position.set(0, 0, 0);
  }

  switchWeapon(w: WeaponKind): void {
    this.weapon = w;
    this.shotgunMesh.visible = w === 'shotgun';
    this.rifleMesh.visible = w === 'rifle';
    this.fireCooldown = Math.min(this.fireCooldown, 0.1);
  }

  triggerDash(moveX: number, moveZ: number, fx: ArpgFx): boolean {
    if (this.dashCooldown > 0 || this.dashTimer > 0) return false;
    const len = Math.hypot(moveX, moveZ);
    if (len > 0.05) {
      this.dashDirX = moveX / len;
      this.dashDirZ = moveZ / len;
    } else {
      this.dashDirX = Math.sin(this.yaw);
      this.dashDirZ = Math.cos(this.yaw);
    }
    const resolveRank = this.getRank('iron_resolve');
    this.dashTimer = 0.19;
    this.dashIframe = 0.25 + resolveRank * 0.05;
    this.dashCooldown = Math.max(0.65, 1.25 * (1 - resolveRank * 0.16));
    fx.spawnSparks(this.x, 0.15, this.z, -this.dashDirX, -this.dashDirZ, 6, 0x9aa4b0, 4.2, 0.9);
    return true;
  }

  update(
    dt: number,
    moveX: number,
    moveZ: number,
    aimX: number,
    aimZ: number,
    world: InfiniteWorld
  ): void {
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.dashIframe = Math.max(0, this.dashIframe - dt);
    this.shoveCooldown = Math.max(0, this.shoveCooldown - dt);
    this.shoveAnim = Math.max(0, this.shoveAnim - dt);
    this.muzzleTimer = Math.max(0, this.muzzleTimer - dt);
    this.surgeTimer = Math.max(0, this.surgeTimer - dt);
    this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
    this.recoilKick *= Math.max(0, 1 - dt * 15);

    const toAimX = aimX - this.x;
    const toAimZ = aimZ - this.z;
    if (toAimX * toAimX + toAimZ * toAimZ > 0.04) {
      const targetYaw = Math.atan2(toAimX, toAimZ);
      this.yaw = wrapAngle(this.yaw + wrapAngle(targetYaw - this.yaw) * Math.min(1, dt * 22));
    }

    const prevX = this.x;
    const prevZ = this.z;
    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      const spd = 17.5;
      this.vx = this.dashDirX * spd;
      this.vz = this.dashDirZ * spd;
      world.resolveCircleMove(this.x, this.z, this.x + this.vx * dt, this.z + this.vz * dt, 0.42, this.moveOut);
      this.x = this.moveOut.x;
      this.z = this.moveOut.z;
      this.legYaw = Math.atan2(this.dashDirX, this.dashDirZ);
    } else {
      const inLen = Math.hypot(moveX, moveZ);
      const nx = inLen > 0.01 ? moveX / inLen : 0;
      const nz = inLen > 0.01 ? moveZ / inLen : 0;
      const baseSpeed = 6.2 * (this.surgeTimer > 0 ? 1.22 : 1.0);
      this.vx += (nx * baseSpeed - this.vx) * Math.min(1, dt * 20);
      this.vz += (nz * baseSpeed - this.vz) * Math.min(1, dt * 20);
      world.resolveCircleMove(this.x, this.z, this.x + this.vx * dt, this.z + this.vz * dt, 0.42, this.moveOut);
      this.x = this.moveOut.x;
      this.z = this.moveOut.z;

      const moved = Math.hypot(this.x - prevX, this.z - prevZ);
      if (moved > 0.002) {
        this.walkPhase += moved * 2.6;
        const mYaw = Math.atan2(this.vx, this.vz);
        this.legYaw = wrapAngle(this.legYaw + wrapAngle(mYaw - this.legYaw) * Math.min(1, dt * 14));
      } else {
        this.legYaw = wrapAngle(this.legYaw + wrapAngle(this.yaw - this.legYaw) * Math.min(1, dt * 10));
      }
    }

    const speed = Math.hypot(this.vx, this.vz);
    const swing = speed > 0.2 ? Math.sin(this.walkPhase) * 0.58 : 0;
    this.leftLeg.rotation.x = swing;
    this.rightLeg.rotation.x = -swing;

    this.root.position.set(this.x, 0, this.z);
    this.pelvis.rotation.y = this.legYaw;
    this.torso.rotation.y = this.yaw - this.recoilKick * 0.16;
    this.torso.rotation.x = this.dashTimer > 0 ? 0.25 : -this.recoilKick * 0.08;
    const shovePush = this.shoveAnim > 0 ? Math.sin((this.shoveAnim / 0.22) * Math.PI) * 0.34 : 0;
    this.gunPivot.position.z = 0.2 - this.recoilKick * 0.16 + shovePush;
    this.muzzleFlash.visible = this.muzzleTimer > 0;
    if (this.muzzleTimer > 0) {
      const s = 0.8 + Math.random() * 0.65;
      this.muzzleFlash.scale.setScalar(s);
    }
  }

  getMuzzleWorld(): { x: number; y: number; z: number } {
    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    const rightX = -Math.cos(this.yaw);
    const rightZ = Math.sin(this.yaw);
    return {
      x: this.x + fwdX * 0.88 + rightX * 0.22,
      y: 1.14,
      z: this.z + fwdZ * 0.88 + rightZ * 0.22
    };
  }
}

// ============================================================================
// 4 DISTINCT, READABLE ENEMY ARCHETYPES
// ============================================================================
export interface ArpgEnemy {
  id: number;
  kind: EnemyKind;
  alive: boolean;
  dissolving: boolean;
  dissolveProgress: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  knockVx: number;
  knockVz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  poise: number;
  maxPoise: number;
  radius: number;
  staggerTimer: number;
  hitFlash: number;
  walkPhase: number;
  flankSign: number;

  // Archetype-specific state machine
  state: 'hunt' | 'windup' | 'lunge' | 'primed' | 'recover';
  stateTimer: number;
  actionCooldown: number;
  dirX: number;
  dirZ: number;
  lungeHitDone: boolean;
  shovedByPlayer: boolean;
  monolithId: string | null;

  root: THREE.Group;
  body: THREE.Group;
  weaponPivot: THREE.Group;
  coreMat: THREE.MeshLambertMaterial | null;
  mats: THREE.MeshLambertMaterial[];
  baseHex: number[];
}

interface HorrorBolt {
  active: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  life: number;
  mesh: THREE.Mesh;
}

export interface CombatEventCallbacks {
  onPlayerDamaged: (dmg: number, dirX: number, dirZ: number) => void;
  onEnemyKilled: (enemy: ArpgEnemy, wasFinisher: boolean) => void;
  onHitstop: (sec: number) => void;
  onCameraKick: (dirX: number, dirZ: number, strength: number) => void;
}

export class ArpgEnemyManager {
  readonly group = new THREE.Group();
  readonly enemies: ArpgEnemy[] = [];
  private nextId = 1;
  private readonly moveOut = { x: 0, z: 0 };

  // Shared enemy geometries
  private readonly stalkerBodyGeo = new THREE.BoxGeometry(0.42, 0.88, 0.28);
  private readonly stalkerHeadGeo = new THREE.SphereGeometry(0.16, 7, 5);
  private readonly bruteBodyGeo = new THREE.BoxGeometry(0.95, 1.35, 0.65);
  private readonly bruteHeadGeo = new THREE.BoxGeometry(0.36, 0.34, 0.34);
  private readonly bruteMaulGeo = new THREE.BoxGeometry(0.32, 1.45, 0.32);
  private readonly volatileBodyGeo = new THREE.DodecahedronGeometry(0.44, 0);
  private readonly volatileCoreGeo = new THREE.OctahedronGeometry(0.26, 0);
  private readonly horrorBodyGeo = new THREE.CylinderGeometry(0.22, 0.34, 1.95, 6);
  private readonly horrorHeadGeo = new THREE.OctahedronGeometry(0.26, 0);
  private readonly shadowGeo: THREE.CircleGeometry;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly horrorBolts: HorrorBolt[] = [];

  constructor() {
    this.shadowGeo = new THREE.CircleGeometry(0.48, 10);
    this.shadowGeo.rotateX(-Math.PI * 0.5);
    this.shadowMat = new THREE.MeshBasicMaterial({
      color: 0x05070a,
      transparent: true,
      opacity: 0.52,
      depthWrite: false
    });

    const hbGeo = new THREE.OctahedronGeometry(0.28, 0);
    const hbMat = new THREE.MeshBasicMaterial({ color: 0xe8b566 });
    for (let i = 0; i < 12; i++) {
      const mesh = new THREE.Mesh(hbGeo, hbMat);
      mesh.visible = false;
      this.group.add(mesh);
      this.horrorBolts.push({ active: false, x: 0, z: 0, vx: 0, vz: 0, life: 0, mesh });
    }
  }

  clear(): void {
    for (const e of this.enemies) {
      this.group.remove(e.root);
      for (const m of e.mats) m.dispose();
    }
    this.enemies.length = 0;
    for (const hb of this.horrorBolts) {
      hb.active = false;
      hb.mesh.visible = false;
    }
  }

  spawn(
    kind: EnemyKind,
    x: number,
    z: number,
    difficultyMul = 1.0,
    monolithId: string | null = null
  ): ArpgEnemy {
    const id = this.nextId++;
    const root = new THREE.Group();
    root.position.set(x, 0, z);

    const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    shadow.position.y = 0.025;
    if (kind === 'brute') shadow.scale.setScalar(1.7);
    else if (kind === 'horror') shadow.scale.setScalar(1.3);
    root.add(shadow);

    const body = new THREE.Group();
    root.add(body);

    const weaponPivot = new THREE.Group();
    body.add(weaponPivot);

    const mats: THREE.MeshLambertMaterial[] = [];
    const baseHex: number[] = [];
    const makeMat = (hex: number) => {
      const m = new THREE.MeshLambertMaterial({ color: hex, flatShading: true });
      mats.push(m);
      baseHex.push(hex);
      return m;
    };

    let coreMat: THREE.MeshLambertMaterial | null = null;
    let maxHp = 45;
    let maxPoise = 35;
    let radius = 0.45;

    if (kind === 'stalker') {
      maxHp = Math.round(42 * difficultyMul);
      maxPoise = 28;
      radius = 0.42;
      const mBody = makeMat(0x2c2429);
      const mMask = makeMat(0xc8b8a6);
      const torso = new THREE.Mesh(this.stalkerBodyGeo, mBody);
      torso.position.y = 0.72;
      torso.castShadow = true;
      const head = new THREE.Mesh(this.stalkerHeadGeo, mMask);
      head.position.set(0, 1.28, 0.08);
      body.add(torso, head);
    } else if (kind === 'brute') {
      maxHp = Math.round(165 * difficultyMul);
      maxPoise = 90;
      radius = 0.78;
      const mArmor = makeMat(0x464b52);
      const mSkin = makeMat(0x5c4742);
      const mMaul = makeMat(0x282b30);
      const torso = new THREE.Mesh(this.bruteBodyGeo, mArmor);
      torso.position.y = 1.02;
      torso.castShadow = true;
      const head = new THREE.Mesh(this.bruteHeadGeo, mSkin);
      head.position.set(0, 1.82, 0.06);
      weaponPivot.position.set(-0.56, 1.35, 0.18);
      const maul = new THREE.Mesh(this.bruteMaulGeo, mMaul);
      maul.position.set(0, 0.35, 0.25);
      maul.castShadow = true;
      weaponPivot.add(maul);
      body.add(torso, head);
    } else if (kind === 'volatile') {
      maxHp = Math.round(52 * difficultyMul);
      maxPoise = 32;
      radius = 0.48;
      const mHusk = makeMat(0x3a2e28);
      coreMat = makeMat(0xd45b28);
      coreMat.emissive.setHex(0x6e2008);
      const husk = new THREE.Mesh(this.volatileBodyGeo, mHusk);
      husk.position.y = 0.78;
      husk.castShadow = true;
      const core = new THREE.Mesh(this.volatileCoreGeo, coreMat);
      core.position.set(0, 1.05, -0.15);
      body.add(husk, core);
    } else {
      // Wandering Horror (rare guardian of distant Monoliths)
      maxHp = Math.round(240 * difficultyMul);
      maxPoise = 110;
      radius = 0.62;
      const mCloak = makeMat(0x1b1d24);
      coreMat = makeMat(0xe2b262);
      coreMat.emissive.setHex(0x78541c);
      const cloak = new THREE.Mesh(this.horrorBodyGeo, mCloak);
      cloak.position.y = 1.15;
      cloak.castShadow = true;
      const crown = new THREE.Mesh(this.horrorHeadGeo, coreMat);
      crown.position.set(0, 2.38, 0.04);
      body.add(cloak, crown);
    }

    this.group.add(root);

    const unit: ArpgEnemy = {
      id,
      kind,
      alive: true,
      dissolving: false,
      dissolveProgress: 0,
      x,
      z,
      vx: 0,
      vz: 0,
      knockVx: 0,
      knockVz: 0,
      yaw: Math.random() * Math.PI * 2,
      hp: maxHp,
      maxHp,
      poise: maxPoise,
      maxPoise,
      radius,
      staggerTimer: 0,
      hitFlash: 0,
      walkPhase: Math.random() * 6.28,
      flankSign: id % 2 === 0 ? 1 : -1,
      state: 'hunt',
      stateTimer: 0,
      actionCooldown: 0.8 + Math.random() * 1.1,
      dirX: 0,
      dirZ: 1,
      lungeHitDone: false,
      shovedByPlayer: false,
      monolithId,
      root,
      body,
      weaponPivot,
      coreMat,
      mats,
      baseHex
    };
    this.enemies.push(unit);
    return unit;
  }

  getLivingCount(): number {
    let n = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].alive) n++;
    }
    return n;
  }

  findStaggeredTarget(px: number, pz: number, maxRange = 3.8): ArpgEnemy | null {
    let best: ArpgEnemy | null = null;
    let bestD = maxRange * maxRange;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive || e.staggerTimer <= 0 || e.state === 'primed') continue;
      const dx = e.x - px;
      const dz = e.z - pz;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestD) {
        bestD = dSq;
        best = e;
      }
    }
    return best;
  }

  applyDamage(
    e: ArpgEnemy,
    damage: number,
    poiseDamage: number,
    dirX: number,
    dirZ: number,
    knockSpeed: number,
    fx: ArpgFx,
    cbs: CombatEventCallbacks,
    forceInterrupt = false
  ): { killed: boolean; staggered: boolean } {
    if (!e.alive) return { killed: false, staggered: false };
    e.hp -= damage;
    e.hitFlash = 0.09;
    e.knockVx += dirX * knockSpeed * (e.kind === 'brute' ? 0.35 : 1.0);
    e.knockVz += dirZ * knockSpeed * (e.kind === 'brute' ? 0.35 : 1.0);

    fx.spawnSparks(e.x, 1.05, e.z, dirX, dirZ, 5, e.kind === 'volatile' ? 0xff9b42 : 0x9c2026, 5.2, 0.9);

    // Shooting a Stalker during windup or mid-lunge interrupts & immediately staggers it!
    let staggeredNow = false;
    if (e.kind === 'stalker' && (e.state === 'windup' || e.state === 'lunge')) {
      e.state = 'hunt';
      e.staggerTimer = 2.6;
      e.poise = 0;
      staggeredNow = true;
      fx.spawnSparks(e.x, 1.15, e.z, dirX, dirZ, 8, 0xf2d99b, 6.2, 1.1);
    } else if (forceInterrupt && e.kind === 'brute' && e.state === 'windup') {
      e.state = 'hunt';
      e.staggerTimer = 2.4;
      e.poise = 0;
      staggeredNow = true;
    } else {
      e.poise -= poiseDamage;
      if (e.poise <= 0 && e.staggerTimer <= 0 && e.state !== 'primed') {
        e.staggerTimer = e.kind === 'brute' || e.kind === 'horror' ? 3.2 : 2.2;
        e.poise = e.maxPoise;
        e.state = 'hunt';
        staggeredNow = true;
      }
    }

    // Horror eerie sidestep when shot
    if (e.kind === 'horror' && e.alive && e.hp > 0 && e.staggerTimer <= 0 && Math.random() < 0.35) {
      const side = Math.random() < 0.5 ? 1 : -1;
      e.knockVx += -dirZ * side * 8.5;
      e.knockVz += dirX * side * 8.5;
    }

    // Volatile ignites when low HP or killed instead of dying silently
    if (e.kind === 'volatile' && e.state !== 'primed' && (e.hp <= e.maxHp * 0.42 || e.hp <= 0)) {
      e.hp = Math.max(12, e.hp);
      e.state = 'primed';
      e.stateTimer = 1.15;
      e.staggerTimer = 0;
      fx.spawnSparks(e.x, 1.0, e.z, 0, 1, 7, 0xff8c38, 4.5, 1.1);
      return { killed: false, staggered: false };
    }

    if (e.hp <= 0) {
      this.killEnemy(e, dirX, dirZ, false, fx, cbs);
      return { killed: true, staggered: staggeredNow };
    }

    return { killed: false, staggered: staggeredNow };
  }

  killEnemy(
    e: ArpgEnemy,
    dirX: number,
    dirZ: number,
    wasFinisher: boolean,
    fx: ArpgFx,
    cbs: CombatEventCallbacks
  ): void {
    if (!e.alive) return;
    e.alive = false;
    e.dissolving = true;
    e.dissolveProgress = 0;
    e.staggerTimer = 0;
    e.knockVx = dirX * (wasFinisher ? 5.5 : 3.2);
    e.knockVz = dirZ * (wasFinisher ? 5.5 : 3.2);

    fx.spawnBloodStain(e.x, e.z, e.kind === 'brute' ? 1.45 : 1.0);
    fx.spawnSparks(e.x, 1.0, e.z, dirX, dirZ, wasFinisher ? 14 : 8, 0x8f1c22, 6.2, 1.1);
    cbs.onEnemyKilled(e, wasFinisher);
  }

  detonateVolatile(
    src: ArpgEnemy,
    player: ArpgPlayer,
    fx: ArpgFx,
    cbs: CombatEventCallbacks
  ): void {
    const bx = src.x;
    const bz = src.z;
    const blastR = 4.2;

    src.alive = false;
    src.dissolving = true;
    src.dissolveProgress = 0.6;
    fx.spawnShockRing(bx, bz, blastR, 0xff9242, 0.3);
    fx.spawnSparks(bx, 0.9, bz, 0, 1, 18, 0xffa84c, 8.5, 1.25);
    fx.triggerFlash(bx, 1.2, bz, 0xff9842, 7.5, 0.09);
    cbs.onHitstop(0.035);
    cbs.onCameraKick(player.x - bx, player.z - bz, 0.45);
    cbs.onEnemyKilled(src, false);

    // Damage player if inside blast
    const pdx = player.x - bx;
    const pdz = player.z - bz;
    const pDist = Math.hypot(pdx, pdz);
    if (pDist <= blastR && player.dashIframe <= 0) {
      const inv = pDist > 0.01 ? 1 / pDist : 1;
      cbs.onPlayerDamaged(22, pdx * inv, pdz * inv);
    }

    // Devastate nearby enemies (rewarding players who Shove Volatiles into crowds!)
    for (let i = 0; i < this.enemies.length; i++) {
      const o = this.enemies[i];
      if (!o.alive || o.id === src.id) continue;
      const dx = o.x - bx;
      const dz = o.z - bz;
      const d = Math.hypot(dx, dz);
      if (d <= blastR + o.radius) {
        const inv = d > 0.01 ? 1 / d : 1;
        this.applyDamage(o, 115, 100, dx * inv, dz * inv, 9.5, fx, cbs, true);
      }
    }
  }

  applyShove(
    player: ArpgPlayer,
    fx: ArpgFx,
    cbs: CombatEventCallbacks
  ): number {
    const dirX = Math.sin(player.yaw);
    const dirZ = Math.cos(player.yaw);
    const range = 3.2;
    const catalystRank = player.getRank('volatile_catalyst');
    const launchMul = catalystRank >= 2 ? 1.4 : 1.0;
    let hitCount = 0;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      const dx = e.x - player.x;
      const dz = e.z - player.z;
      const d = Math.hypot(dx, dz);
      if (d > range + e.radius) continue;
      const nx = d > 0.01 ? dx / d : dirX;
      const nz = d > 0.01 ? dz / d : dirZ;
      if (d > 0.7 && nx * dirX + nz * dirZ < 0.45) continue;

      hitCount++;
      e.shovedByPlayer = true;
      e.knockVx = nx * 13.5 * launchMul * (e.kind === 'brute' ? 0.45 : 1.0);
      e.knockVz = nz * 13.5 * launchMul * (e.kind === 'brute' ? 0.45 : 1.0);
      e.hitFlash = 0.09;

      // Interrupt windups & lunges cleanly
      if (e.state === 'windup' || e.state === 'lunge') {
        e.state = 'hunt';
        e.staggerTimer = 2.0;
      }

      // Volatile Catalyst upgrade: shoving weakened (or any small) enemy primes them to detonate!
      if (
        catalystRank > 0 &&
        e.kind !== 'brute' &&
        e.kind !== 'horror' &&
        e.state !== 'primed' &&
        (catalystRank >= 2 || e.hp <= e.maxHp * 0.65)
      ) {
        e.kind = 'volatile';
        e.state = 'primed';
        e.stateTimer = 1.05;
        fx.spawnSparks(e.x, 1.0, e.z, nx, nz, 8, 0xff9438, 5.5, 1.0);
      } else {
        this.applyDamage(e, 14, 42, nx, nz, 0, fx, cbs, true);
      }
    }
    return hitCount;
  }

  update(
    dt: number,
    player: ArpgPlayer,
    world: InfiniteWorld,
    fx: ArpgFx,
    cbs: CombatEventCallbacks
  ): void {
    const dominoRank = player.getRank('domino_shove');
    const nowSec = performance.now() * 0.001;

    // Update Wandering Horror bolts
    for (let i = 0; i < this.horrorBolts.length; i++) {
      const hb = this.horrorBolts[i];
      if (!hb.active) continue;
      hb.life += dt;
      if (hb.life > 2.6) {
        hb.active = false;
        hb.mesh.visible = false;
        continue;
      }
      hb.x += hb.vx * dt;
      hb.z += hb.vz * dt;
      hb.mesh.position.set(hb.x, 1.05, hb.z);
      hb.mesh.rotation.y += dt * 6;
      hb.mesh.rotation.x += dt * 4;

      if (world.isPointBlocked(hb.x, hb.z, 0.25)) {
        hb.active = false;
        hb.mesh.visible = false;
        fx.spawnSparks(hb.x, 1.0, hb.z, -hb.vx, -hb.vz, 5, 0xe8b566, 4.0, 0.85);
        continue;
      }
      const pdx = player.x - hb.x;
      const pdz = player.z - hb.z;
      if (pdx * pdx + pdz * pdz <= 0.72 * 0.72) {
        hb.active = false;
        hb.mesh.visible = false;
        if (player.dashIframe <= 0) {
          const len = Math.hypot(hb.vx, hb.vz) || 1;
          cbs.onPlayerDamaged(18, hb.vx / len, hb.vz / len);
        }
      }
    }

    // Update enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];

      // Rapid pixel dissolution on death (zero lingering corpses!)
      if (!e.alive) {
        e.dissolveProgress += dt / 0.34;
        e.x += e.knockVx * dt;
        e.z += e.knockVz * dt;
        e.knockVx *= Math.max(0, 1 - dt * 9);
        e.knockVz *= Math.max(0, 1 - dt * 9);
        const s = Math.max(0.01, 1 - e.dissolveProgress * e.dissolveProgress);
        e.root.position.set(e.x, 0, e.z);
        e.body.scale.set(s, s * 0.75, s);
        e.body.rotation.x = e.dissolveProgress * 1.1;
        if (e.dissolveProgress >= 1) {
          fx.spawnSparks(e.x, 0.4, e.z, 0, 1, 5, e.baseHex[0] ?? 0x444444, 3.5, 0.8);
          this.group.remove(e.root);
          for (const m of e.mats) m.dispose();
          this.enemies.splice(i, 1);
        }
        continue;
      }

      // Cull non-guardian enemies far behind player in infinite world
      const toPX = player.x - e.x;
      const toPZ = player.z - e.z;
      const distP = Math.hypot(toPX, toPZ) || 0.001;
      if (!e.monolithId && distP > 44) {
        this.group.remove(e.root);
        for (const m of e.mats) m.dispose();
        this.enemies.splice(i, 1);
        continue;
      }

      const dirPX = toPX / distP;
      const dirPZ = toPZ / distP;

      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.actionCooldown = Math.max(0, e.actionCooldown - dt);

      // Apply knockback & Domino Collisions
      const kbSpd = Math.hypot(e.knockVx, e.knockVz);
      if (kbSpd > 0.15) {
        world.resolveCircleMove(e.x, e.z, e.x + e.knockVx * dt, e.z + e.knockVz * dt, e.radius, this.moveOut);
        e.x = this.moveOut.x;
        e.z = this.moveOut.z;

        // If launched hard, slam into other enemies!
        if (kbSpd > 4.2 && (e.shovedByPlayer || dominoRank > 0)) {
          for (let j = 0; j < this.enemies.length; j++) {
            const o = this.enemies[j];
            if (!o.alive || o.id === e.id) continue;
            const d = Math.hypot(o.x - e.x, o.z - e.z);
            if (d < e.radius + o.radius + 0.15) {
              const nx = e.knockVx / kbSpd;
              const nz = e.knockVz / kbSpd;
              const impactDmg = dominoRank > 0 ? 28 + dominoRank * 18 : 12;
              this.applyDamage(o, impactDmg, 48, nx, nz, 6.0, fx, cbs, true);
              e.shovedByPlayer = false;
              e.knockVx *= 0.35;
              e.knockVz *= 0.35;
              fx.spawnSparks(o.x, 1.0, o.z, nx, nz, 7, 0xf2d99b, 5.5, 1.0);
              break;
            }
          }
        }

        const drag = Math.max(0, 1 - dt * 8.0);
        e.knockVx *= drag;
        e.knockVz *= drag;
      } else {
        e.shovedByPlayer = false;
      }

      // Staggered (open for [E] Finisher!)
      if (e.staggerTimer > 0) {
        e.staggerTimer = Math.max(0, e.staggerTimer - dt);
        e.body.rotation.x = 0.38;
        e.body.position.y = -0.14;
        this.syncEnemyMaterials(e, nowSec);
        e.root.position.set(e.x, 0, e.z);
        continue;
      }

      e.body.position.y = 0;
      e.body.rotation.x = 0;
      e.weaponPivot.rotation.x = 0;

      // Archetype AI behaviors
      if (e.kind === 'volatile' && e.state === 'primed') {
        e.stateTimer -= dt;
        const chargeSpd = 5.4;
        world.resolveCircleMove(e.x, e.z, e.x + dirPX * chargeSpd * dt, e.z + dirPZ * chargeSpd * dt, e.radius, this.moveOut);
        e.x = this.moveOut.x;
        e.z = this.moveOut.z;
        e.yaw = Math.atan2(dirPX, dirPZ);
        e.body.rotation.x = 0.35;
        const pulse = 1 + Math.sin(nowSec * 36) * 0.14;
        e.body.scale.set(pulse, pulse, pulse);
        if (Math.random() < dt * 18) {
          fx.spawnSparks(e.x, 1.0, e.z, 0, 1, 1, 0xff983c, 3.2, 0.85);
        }
        if (e.stateTimer <= 0 || distP <= 1.25) {
          this.detonateVolatile(e, player, fx, cbs);
          continue;
        }
      } else if (e.kind === 'stalker') {
        if (e.state === 'windup') {
          e.stateTimer -= dt;
          e.dirX = dirPX;
          e.dirZ = dirPZ;
          e.yaw = Math.atan2(dirPX, dirPZ);
          e.body.position.y = -0.22;
          e.body.rotation.x = 0.45;
          if (e.stateTimer <= 0) {
            e.state = 'lunge';
            e.stateTimer = 0.28;
            e.lungeHitDone = false;
            fx.spawnSparks(e.x, 0.2, e.z, -e.dirX, -e.dirZ, 4, 0x9aa4b0, 3.8, 0.75);
          }
        } else if (e.state === 'lunge') {
          e.stateTimer -= dt;
          const lungeSpd = 12.6;
          world.resolveCircleMove(e.x, e.z, e.x + e.dirX * lungeSpd * dt, e.z + e.dirZ * lungeSpd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
          e.body.rotation.x = 0.52;
          if (!e.lungeHitDone && Math.hypot(player.x - e.x, player.z - e.z) <= 1.25) {
            e.lungeHitDone = true;
            if (player.dashIframe <= 0) {
              cbs.onPlayerDamaged(14, e.dirX, e.dirZ);
            }
          }
          if (e.stateTimer <= 0) {
            e.state = 'recover';
            e.stateTimer = 0.45;
            e.actionCooldown = 1.65;
          }
        } else if (e.state === 'recover') {
          e.stateTimer -= dt;
          if (e.stateTimer <= 0) e.state = 'hunt';
        } else {
          // Stalker circles/flanks rather than running brainlessly in a line
          const flankAmt = distP > 5.2 ? 0.55 : 0.2;
          const mx = dirPX - dirPZ * e.flankSign * flankAmt;
          const mz = dirPZ + dirPX * e.flankSign * flankAmt;
          const mLen = Math.hypot(mx, mz) || 1;
          const spd = 4.6;
          world.resolveCircleMove(e.x, e.z, e.x + (mx / mLen) * spd * dt, e.z + (mz / mLen) * spd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
          e.yaw = Math.atan2(mx, mz);
          e.walkPhase += dt * 11;
          e.body.position.y = Math.abs(Math.sin(e.walkPhase)) * 0.08;

          if (distP <= 5.2 && e.actionCooldown <= 0) {
            e.state = 'windup';
            e.stateTimer = 0.42;
          }
        }
      } else if (e.kind === 'brute') {
        if (e.state === 'windup') {
          e.stateTimer -= dt;
          e.yaw = wrapAngle(e.yaw + wrapAngle(Math.atan2(dirPX, dirPZ) - e.yaw) * Math.min(1, dt * 4));
          const frac = 1 - Math.max(0, e.stateTimer / 0.72);
          e.weaponPivot.rotation.x = -2.2 * frac;
          e.body.rotation.x = -0.18 * frac;
          if (e.stateTimer <= 0) {
            // HEAVY GROUND SLAM: crushes player AND smaller enemies caught in the shockwave!
            const slamX = e.x + Math.sin(e.yaw) * 1.4;
            const slamZ = e.z + Math.cos(e.yaw) * 1.4;
            const slamR = 3.5;
            fx.spawnShockRing(slamX, slamZ, slamR, 0xd8c8aa, 0.3);
            fx.spawnSparks(slamX, 0.25, slamZ, 0, 1, 14, 0xb8aa94, 7.2, 1.15);
            cbs.onCameraKick(player.x - slamX, player.z - slamZ, 0.35);

            const pD = Math.hypot(player.x - slamX, player.z - slamZ);
            if (pD <= slamR && player.dashIframe <= 0) {
              const inv = pD > 0.01 ? 1 / pD : 1;
              cbs.onPlayerDamaged(26, (player.x - slamX) * inv, (player.z - slamZ) * inv);
            }

            // Friendly-fire crush on nearby smaller enemies!
            for (let j = 0; j < this.enemies.length; j++) {
              const o = this.enemies[j];
              if (!o.alive || o.id === e.id || o.kind === 'brute') continue;
              const odx = o.x - slamX;
              const odz = o.z - slamZ;
              const od = Math.hypot(odx, odz);
              if (od <= slamR) {
                const inv = od > 0.01 ? 1 / od : 1;
                this.applyDamage(o, 75, 80, odx * inv, odz * inv, 9.5, fx, cbs, true);
              }
            }

            e.state = 'recover';
            e.stateTimer = 0.65;
            e.actionCooldown = 2.1;
          }
        } else if (e.state === 'recover') {
          e.stateTimer -= dt;
          e.weaponPivot.rotation.x = 0.95;
          e.body.rotation.x = 0.24;
          if (e.stateTimer <= 0) e.state = 'hunt';
        } else {
          const spd = 2.45;
          world.resolveCircleMove(e.x, e.z, e.x + dirPX * spd * dt, e.z + dirPZ * spd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
          e.yaw = wrapAngle(e.yaw + wrapAngle(Math.atan2(dirPX, dirPZ) - e.yaw) * Math.min(1, dt * 5));
          e.walkPhase += dt * 5.2;
          e.body.position.y = Math.abs(Math.sin(e.walkPhase)) * 0.06;
          if (distP <= 3.3 && e.actionCooldown <= 0) {
            e.state = 'windup';
            e.stateTimer = 0.72;
          }
        }
      } else if (e.kind === 'volatile') {
        const spd = 3.5;
        world.resolveCircleMove(e.x, e.z, e.x + dirPX * spd * dt, e.z + dirPZ * spd * dt, e.radius, this.moveOut);
        e.x = this.moveOut.x;
        e.z = this.moveOut.z;
        e.yaw = Math.atan2(dirPX, dirPZ);
        e.walkPhase += dt * 8.5;
        e.body.position.y = Math.abs(Math.sin(e.walkPhase)) * 0.07;
        if (distP <= 2.2) {
          e.state = 'primed';
          e.stateTimer = 0.9;
        }
      } else {
        // Wandering Horror: glides eerily & fires slow ash bolts
        e.yaw = Math.atan2(dirPX, dirPZ);
        if (distP > 8.0) {
          const spd = 3.2;
          world.resolveCircleMove(e.x, e.z, e.x + dirPX * spd * dt, e.z + dirPZ * spd * dt, e.radius, this.moveOut);
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
        } else {
          // Strafe slowly
          const spd = 2.1;
          world.resolveCircleMove(
            e.x,
            e.z,
            e.x - dirPZ * e.flankSign * spd * dt,
            e.z + dirPX * e.flankSign * spd * dt,
            e.radius,
            this.moveOut
          );
          e.x = this.moveOut.x;
          e.z = this.moveOut.z;
        }
        e.body.position.y = Math.sin(nowSec * 3.5 + e.id) * 0.14;
        if (distP <= 16.5 && e.actionCooldown <= 0) {
          e.actionCooldown = 2.4;
          const slot = this.horrorBolts.find((b) => !b.active);
          if (slot) {
            slot.active = true;
            slot.x = e.x + dirPX * 0.7;
            slot.z = e.z + dirPZ * 0.7;
            slot.vx = dirPX * 9.5;
            slot.vz = dirPZ * 9.5;
            slot.life = 0;
            slot.mesh.position.set(slot.x, 1.05, slot.z);
            slot.mesh.visible = true;
            fx.spawnSparks(slot.x, 1.1, slot.z, dirPX, dirPZ, 6, 0xe8b566, 4.2, 0.9);
          }
        }
      }

      // Soft enemy-enemy separation
      for (let j = i - 1; j >= 0; j--) {
        const o = this.enemies[j];
        if (!o.alive) continue;
        const sdx = e.x - o.x;
        const sdz = e.z - o.z;
        const minD = e.radius + o.radius;
        const dSq = sdx * sdx + sdz * sdz;
        if (dSq > 0.0001 && dSq < minD * minD) {
          const d = Math.sqrt(dSq);
          const push = (minD - d) * 0.4;
          const nx = sdx / d;
          const nz = sdz / d;
          e.x += nx * push;
          e.z += nz * push;
          o.x -= nx * push;
          o.z -= nz * push;
        }
      }

      e.root.position.set(e.x, 0, e.z);
      e.root.rotation.y = e.yaw;
      this.syncEnemyMaterials(e, nowSec);
    }
  }

  private syncEnemyMaterials(e: ArpgEnemy, nowSec: number): void {
    for (let m = 0; m < e.mats.length; m++) {
      const mat = e.mats[m];
      if (e.hitFlash > 0) {
        mat.emissive.setHex(0x9aa4b0);
      } else if (e.staggerTimer > 0) {
        const p = 0.4 + 0.5 * (0.5 + 0.5 * Math.sin(nowSec * 14));
        mat.emissive.setRGB(0.75 * p, 0.45 * p, 0.1 * p);
      } else if (e.state === 'primed') {
        const p = 0.5 + 0.5 * Math.sin(nowSec * 28);
        mat.emissive.setRGB(0.9 * p, 0.32 * p, 0.06 * p);
      } else if (e.state === 'windup') {
        mat.emissive.setHex(0x4a2216);
      } else if (mat === e.coreMat) {
        mat.emissive.setHex(e.kind === 'volatile' ? 0x6e2008 : 0x78541c);
      } else {
        mat.emissive.setHex(0x0c0e12);
      }
    }
  }
}
