import * as THREE from 'three';
import { AtmosphereId, WeaponId } from './types';

interface PhysItem {
  active: boolean;
  settled: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  sx: number;
  sy: number;
  sz: number;
  life: number;
  maxLife: number;
  floorY: number;
  bounce: number;
  fadeOut: boolean;
  hotColorHex?: number;
  coolColorHex?: number;
}

interface WeatherItem {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  sx: number;
  sy: number;
  sz: number;
  rx: number;
  ry: number;
  rz: number;
  phase: number;
}

interface SmokeItem {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  grow: number;
  life: number;
  maxLife: number;
}

interface TracerItem {
  active: boolean;
  sx: number;
  sy: number;
  sz: number;
  dx: number;
  dy: number;
  dz: number;
  totalDist: number;
  traveled: number;
  speed: number;
  boltLen: number;
  pitch: number;
  yaw: number;
}

interface CryoGrenadeItem {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  targetX: number;
  targetZ: number;
  life: number;
}

interface FrostRingItem {
  active: boolean;
  x: number;
  z: number;
  life: number;
  maxLife: number;
  maxRadius: number;
}

interface GroundDecalItem {
  active: boolean;
  settled: boolean;
  delay: number;
  x: number;
  y: number;
  z: number;
  ry: number;
  sx: number;
  sz: number;
  life: number;
  maxLife: number;
}

interface DustMoundItem {
  active: boolean;
  x: number;
  z: number;
  ry: number;
  baseScale: number;
  integrity: number;
  cooldown: number;
}

interface FlameItem {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  life: number;
  maxLife: number;
}

export type StructureMaterialKind =
  | 'lamp'
  | 'bench'
  | 'sandbag'
  | 'plaster'
  | 'concrete'
  | 'planter'
  | 'trash_bin'
  | 'sign'
  | 'wood_crate'
  | 'elec_box'
  | 'window'
  | 'metal'
  | 'plastic'
  | 'cone'
  | 'caution_post'
  | 'barricade'
  | 'cafe_table'
  | 'cafe_chair'
  | 'umbrella'
  | 'bottle_cluster'
  | 'trash_bag'
  | 'roadwork_pit'
  | 'fountain'
  | 'newsstand'
  | 'market_tent'
  | 'concrete_pipe'
  | 'brick_pile';

export interface StructureHitFxPayload {
  kind: StructureMaterialKind;
  destroyed: boolean;
  stageChanged: boolean;
  plateKnockedOff: boolean;
  lampCut: boolean;
  spillCount: number;
  colorHex: number;
  extraX: number;
  extraY: number;
  extraZ: number;
}

const IMPACT_COLORS = [0x1b1e21, 0x24282c, 0x2b2f33, 0x16181a] as const;
const SCORCH_COLORS = [0x141618, 0x1b1d20, 0x222528, 0x101214] as const;
const BLOOD_COLORS = [0x3d090c, 0x4d0d10, 0x2b0608, 0x5c1115] as const;
const FLAME_COLORS = [0xff6a18, 0xff9a2a, 0xffdd68] as const;
const SMOKE_EXPLOSION_COLORS = [0x1e2124, 0x2e3136, 0x463a30] as const;
const CHARRED_DEBRIS_COLORS = [0x1b1e21, 0x25282c, 0x131517] as const;
const GROUND_CHIP_COLORS = [0x6a6d70, 0x87847d, 0x4f5256] as const;
const TRASH_SCRAP_COLORS = [0xdcd8cc, 0xb8aa8e, 0x8b98a0, 0xa87e64, 0xc9c2b2] as const;
const LEAF_SCRAP_COLORS = [0x456338, 0x567844, 0x3a522e] as const;

export class FxPoolManager {
  readonly group = new THREE.Group();
  readonly muzzleLight: THREE.PointLight;
  private muzzleLightTimer = 0;
  private muzzleLightMax = 0.08;
  private muzzleLightBaseIntensity = 4.5;

  private readonly fireLights: THREE.PointLight[] = [];
  private fireLightUsedThisFrame = 0;

  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();

  // Persistent Ring Buffers (casings + dropped empty magazines)
  private readonly casingCap = 760;
  private readonly casings: PhysItem[] = [];
  private casingCursor = 0;
  private readonly casingMesh: THREE.InstancedMesh;

  private readonly magCap = 80;
  private readonly mags: PhysItem[] = [];
  private magCursor = 0;
  private readonly magMesh: THREE.InstancedMesh;

  // Ephemeral Shards (brittle armor plates, glass & cryo ice shards)
  private readonly shardCap = 320;
  private readonly shards: PhysItem[] = [];
  private shardCursor = 0;
  private readonly shardMesh: THREE.InstancedMesh;

  // Ephemeral Impact Chips (sparks, wood chips, foliage leaves, flesh hits)
  private readonly chipCap = 560;
  private readonly chips: PhysItem[] = [];
  private chipCursor = 0;
  private readonly chipMesh: THREE.InstancedMesh;

  // Persistent Tumbling Car Debris & Planks (bumpers, mirrors, panels, planks, charred chunks)
  private readonly carDebrisCap = 420;
  private readonly carDebris: PhysItem[] = [];
  private carDebrisCursor = 0;
  private readonly carDebrisMesh: THREE.InstancedMesh;

  // Persistent Trash/Paper/Leaf Scraps
  private readonly scrapCap = 80;
  private readonly scraps: PhysItem[] = [];
  private scrapCursor = 0;
  private readonly scrapMesh: THREE.InstancedMesh;

  // Smoke, Concrete Dust, Cold Breath & Frost Mist
  private readonly smokeCap = 300;
  private readonly smokes: SmokeItem[] = [];
  private smokeCursor = 0;
  private readonly smokeMesh: THREE.InstancedMesh;

  // Flickering Fire Flames
  private readonly flameCap = 96;
  private readonly flames: FlameItem[] = [];
  private flameCursor = 0;
  private readonly flameMesh: THREE.InstancedMesh;

  // Pooled Ground Decals: Bullet Impact / Scorch Marks & Blood Pixels
  private readonly impactDecalCap = 680;
  private readonly impactDecals: GroundDecalItem[] = [];
  private impactDecalCursor = 0;
  private readonly impactDecalMesh: THREE.InstancedMesh;

  private readonly bloodDecalCap = 750;
  private readonly bloodDecals: GroundDecalItem[] = [];
  private bloodDecalCursor = 0;
  private pendingBloodCount = 0;
  private readonly bloodDecalMesh: THREE.InstancedMesh;

  // Interactive Corpse-Decomposition Dust/Ash Mounds (scatter on footsteps, bullets & blasts)
  private readonly dustMoundCap = 48;
  private readonly dustMounds: DustMoundItem[] = [];
  private dustMoundCursor = 0;
  private readonly dustMoundMesh: THREE.InstancedMesh;

  // Bullet Tracers
  private readonly tracerCap = 32;
  private readonly tracers: TracerItem[] = [];
  private tracerCursor = 0;
  private readonly tracerMesh: THREE.InstancedMesh;

  // Lightweight Pooled Weather Particles (1 InstancedMesh draw call, <= 90 instances)
  private readonly weatherCap = 88;
  private readonly weatherItems: WeatherItem[] = [];
  private readonly weatherMesh: THREE.InstancedMesh;
  private readonly weatherMat: THREE.MeshBasicMaterial;
  private weatherActive = false;
  private weatherActiveCount = 0;
  private weatherAtmosphere: AtmosphereId = 'overcast';
  private weatherTime = 0;
  private weatherCenterX = 0;
  private weatherCenterZ = 0;

  // Cryo Grenades & Blast Rings
  private readonly grenadeCap = 8;
  private readonly grenades: CryoGrenadeItem[] = [];
  private readonly grenadeMesh: THREE.InstancedMesh;
  private readonly targetRingMesh: THREE.InstancedMesh;

  private readonly frostRings: FrostRingItem[] = [];
  private readonly frostRingMeshes: THREE.Mesh[] = [];

  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];

  constructor() {
    this.muzzleLight = new THREE.PointLight(0xffcb82, 0, 12, 1.8);
    this.muzzleLight.position.set(0, -30, 0);
    this.group.add(this.muzzleLight);

    for (let i = 0; i < 2; i++) {
      const fl = new THREE.PointLight(0xff7a22, 0, 12, 1.8);
      fl.position.set(0, -30, 0);
      this.group.add(fl);
      this.fireLights.push(fl);
    }

    const weatherGeo = new THREE.BoxGeometry(1, 1, 1);
    this.weatherMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.52,
      depthWrite: false
    });
    this.geos.push(weatherGeo);
    this.mats.push(this.weatherMat);
    this.weatherMesh = new THREE.InstancedMesh(weatherGeo, this.weatherMat, this.weatherCap);
    this.weatherMesh.frustumCulled = false;
    this.weatherMesh.visible = false;
    this.weatherMesh.count = 0;
    this.weatherMesh.renderOrder = 3;
    this.dummy.position.set(0, -50, 0);
    this.dummy.scale.set(0, 0, 0);
    this.dummy.updateMatrix();
    this.color.setHex(0xffffff);
    for (let i = 0; i < this.weatherCap; i++) {
      this.weatherItems.push({
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        sx: 0.1,
        sy: 0.1,
        sz: 0.1,
        rx: 0,
        ry: 0,
        rz: 0,
        phase: Math.random() * Math.PI * 2
      });
      this.weatherMesh.setMatrixAt(i, this.dummy.matrix);
      this.weatherMesh.setColorAt(i, this.color);
    }
    this.weatherMesh.instanceMatrix.needsUpdate = true;
    if (this.weatherMesh.instanceColor) this.weatherMesh.instanceColor.needsUpdate = true;
    this.group.add(this.weatherMesh);

    const makeHiddenMesh = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      cap: number,
      defaultHex: number
    ) => {
      this.geos.push(geo);
      this.mats.push(mat);
      const mesh = new THREE.InstancedMesh(geo, mat, cap);
      mesh.frustumCulled = false;
      this.dummy.position.set(0, -50, 0);
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.color.setHex(defaultHex);
      for (let i = 0; i < cap; i++) {
        mesh.setMatrixAt(i, this.dummy.matrix);
        mesh.setColorAt(i, this.color);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.group.add(mesh);
      return mesh;
    };

    const makeEmptyPhys = (floorY: number, bounce: number, fadeOut: boolean): PhysItem => ({
      active: false,
      settled: false,
      x: 0,
      y: -50,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      vrx: 0,
      vry: 0,
      vrz: 0,
      sx: 1,
      sy: 1,
      sz: 1,
      life: 0,
      maxLife: 1,
      floorY,
      bounce,
      fadeOut
    });

    // Casings
    for (let i = 0; i < this.casingCap; i++) this.casings.push(makeEmptyPhys(0.02, 0.36, false));
    this.casingMesh = makeHiddenMesh(
      new THREE.CylinderGeometry(0.023, 0.023, 0.105, 6),
      new THREE.MeshLambertMaterial({ color: 0xffffff }),
      this.casingCap,
      0xb59548
    );

    // Dropped Magazines
    for (let i = 0; i < this.magCap; i++) this.mags.push(makeEmptyPhys(0.035, 0.25, false));
    this.magMesh = makeHiddenMesh(
      new THREE.BoxGeometry(0.08, 0.24, 0.14),
      new THREE.MeshLambertMaterial({ color: 0xffffff }),
      this.magCap,
      0x2d3236
    );

    // Shards (Armor plates + Cryo Ice)
    for (let i = 0; i < this.shardCap; i++) this.shards.push(makeEmptyPhys(0.03, 0.32, true));
    this.shardMesh = makeHiddenMesh(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshLambertMaterial({ color: 0xffffff }),
      this.shardCap,
      0x99e0f5
    );

    // Impact Chips
    for (let i = 0; i < this.chipCap; i++) this.chips.push(makeEmptyPhys(0.02, 0.28, true));
    this.chipMesh = makeHiddenMesh(
      new THREE.BoxGeometry(0.08, 0.08, 0.08),
      new THREE.MeshLambertMaterial({ color: 0xffffff }),
      this.chipCap,
      0xffcc66
    );

    // Smoke / Cold Breath / Frost Mist
    for (let i = 0; i < this.smokeCap; i++) {
      this.smokes.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        size: 0.2,
        grow: 0.5,
        life: 0,
        maxLife: 1
      });
    }
    this.smokeMesh = makeHiddenMesh(
      new THREE.IcosahedronGeometry(0.45, 0),
      new THREE.MeshLambertMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.52,
        depthWrite: false
      }),
      this.smokeCap,
      0x9aa4ab
    );

    // Persistent Car Debris & Planks (bumpers, mirrors, metal panels, planks, charred chunks)
    for (let i = 0; i < this.carDebrisCap; i++) this.carDebris.push(makeEmptyPhys(0.05, 0.34, false));
    this.carDebrisMesh = makeHiddenMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshLambertMaterial({ color: 0xffffff }),
      this.carDebrisCap,
      0x2a2e33
    );

    // Persistent Trash/Paper/Leaf Scraps
    for (let i = 0; i < this.scrapCap; i++) this.scraps.push(makeEmptyPhys(0.014, 0.18, false));
    this.scrapMesh = makeHiddenMesh(
      new THREE.BoxGeometry(0.18, 0.018, 0.14),
      new THREE.MeshLambertMaterial({ color: 0xffffff }),
      this.scrapCap,
      0xdcd8cc
    );

    // Flickering Fire Flames
    for (let i = 0; i < this.flameCap; i++) {
      this.flames.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        size: 0.35,
        life: 0,
        maxLife: 0.4
      });
    }
    this.flameMesh = makeHiddenMesh(
      new THREE.OctahedronGeometry(0.24, 0),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.88,
        depthWrite: false
      }),
      this.flameCap,
      0xff8a24
    );
    this.flameMesh.renderOrder = 2;

    // Pooled Bullet Impact / Scorch Decals (y = 0.015-0.019)
    for (let i = 0; i < this.impactDecalCap; i++) {
      this.impactDecals.push({
        active: false,
        settled: true,
        delay: 0,
        x: 0,
        y: 0.015,
        z: 0,
        ry: 0,
        sx: 0.2,
        sz: 0.2,
        life: 9999,
        maxLife: 9999
      });
    }
    const impactDecalGeo = new THREE.PlaneGeometry(1, 1);
    impactDecalGeo.rotateX(-Math.PI * 0.5);
    this.impactDecalMesh = makeHiddenMesh(
      impactDecalGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.80,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1
      }),
      this.impactDecalCap,
      0x1e2124
    );
    this.impactDecalMesh.renderOrder = 1;

    // Pooled Pixel Blood Decals (y = 0.020-0.0244, persist ~60s)
    for (let i = 0; i < this.bloodDecalCap; i++) {
      this.bloodDecals.push({
        active: false,
        settled: true,
        delay: 0,
        x: 0,
        y: 0.02,
        z: 0,
        ry: 0,
        sx: 0.14,
        sz: 0.14,
        life: 60,
        maxLife: 60
      });
    }
    const bloodDecalGeo = new THREE.PlaneGeometry(1, 1);
    bloodDecalGeo.rotateX(-Math.PI * 0.5);
    this.bloodDecalMesh = makeHiddenMesh(
      bloodDecalGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2
      }),
      this.bloodDecalCap,
      0x741418
    );
    this.bloodDecalMesh.renderOrder = 1;

    // Pooled Interactive Dust/Ash Mounds
    for (let i = 0; i < this.dustMoundCap; i++) {
      this.dustMounds.push({
        active: false,
        x: 0,
        z: 0,
        ry: 0,
        baseScale: 1,
        integrity: 0,
        cooldown: 0
      });
    }
    const moundGeo = new THREE.DodecahedronGeometry(0.46, 0);
    moundGeo.scale(1.18, 0.34, 1.04);
    this.dustMoundMesh = makeHiddenMesh(
      moundGeo,
      new THREE.MeshLambertMaterial({ color: 0xffffff }),
      this.dustMoundCap,
      0x4e4a44
    );

    // Flying Ballistic Tracers (short fast streak, never a full-screen static laser)
    for (let i = 0; i < this.tracerCap; i++) {
      this.tracers.push({
        active: false,
        sx: 0,
        sy: -50,
        sz: 0,
        dx: 0,
        dy: 0,
        dz: 1,
        totalDist: 1,
        traveled: 0,
        speed: 100,
        boltLen: 1.6,
        pitch: 0,
        yaw: 0
      });
    }
    this.tracerMesh = makeHiddenMesh(
      new THREE.BoxGeometry(0.042, 0.042, 1.0),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      this.tracerCap,
      0xffeaab
    );

    // Cryo Grenades + Telegraph Rings
    for (let i = 0; i < this.grenadeCap; i++) {
      this.grenades.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        targetX: 0,
        targetZ: 0,
        life: 0
      });
    }
    this.grenadeMesh = makeHiddenMesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.28, 7),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      this.grenadeCap,
      0x3e463a
    );
    const ringGeo = new THREE.RingGeometry(0.86, 1.0, 20);
    ringGeo.rotateX(-Math.PI * 0.5);
    this.targetRingMesh = makeHiddenMesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.52,
        depthWrite: false
      }),
      this.grenadeCap,
      0xd95832
    );

    // Blast Rings (Frag & car explosions)
    for (let i = 0; i < 6; i++) {
      const frGeo = new THREE.RingGeometry(0.75, 1.0, 24);
      frGeo.rotateX(-Math.PI * 0.5);
      const frMat = new THREE.MeshBasicMaterial({
        color: 0xff8a33,
        transparent: true,
        opacity: 0,
        depthWrite: false
      });
      this.geos.push(frGeo);
      this.mats.push(frMat);
      const m = new THREE.Mesh(frGeo, frMat);
      m.visible = false;
      this.group.add(m);
      this.frostRingMeshes.push(m);
      this.frostRings.push({ active: false, x: 0, z: 0, life: 0, maxLife: 0.55, maxRadius: 5.5 });
    }
  }

  clearPersistentClutter(): void {
    this.dummy.position.set(0, -50, 0);
    this.dummy.scale.set(0, 0, 0);
    this.dummy.updateMatrix();
    for (let i = 0; i < this.casingCap; i++) {
      this.casings[i].active = false;
      this.casingMesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = 0; i < this.magCap; i++) {
      this.mags[i].active = false;
      this.magMesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = 0; i < this.shardCap; i++) {
      this.shards[i].active = false;
      this.shardMesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = 0; i < this.chipCap; i++) {
      this.chips[i].active = false;
      this.chipMesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = 0; i < this.carDebrisCap; i++) {
      this.carDebris[i].active = false;
      this.carDebris[i].settled = false;
      this.carDebrisMesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = 0; i < this.scrapCap; i++) {
      this.scraps[i].active = false;
      this.scraps[i].settled = false;
      this.scrapMesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = 0; i < this.smokeCap; i++) {
      this.smokes[i].active = false;
      this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = 0; i < this.flameCap; i++) {
      this.flames[i].active = false;
      this.flameMesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = 0; i < this.impactDecalCap; i++) {
      this.impactDecals[i].active = false;
      this.impactDecalMesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = 0; i < this.bloodDecalCap; i++) {
      this.bloodDecals[i].active = false;
      this.bloodDecals[i].settled = true;
      this.bloodDecals[i].life = 0;
      this.bloodDecalMesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = 0; i < this.dustMoundCap; i++) {
      this.dustMounds[i].active = false;
      this.dustMounds[i].integrity = 0;
      this.dustMoundMesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = 0; i < this.grenadeCap; i++) {
      this.grenades[i].active = false;
      this.grenadeMesh.setMatrixAt(i, this.dummy.matrix);
      this.targetRingMesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = 0; i < this.frostRings.length; i++) {
      this.frostRings[i].active = false;
      this.frostRingMeshes[i].visible = false;
    }
    for (let i = 0; i < this.fireLights.length; i++) {
      this.fireLights[i].intensity = 0;
      this.fireLights[i].position.set(0, -30, 0);
    }
    this.casingCursor = 0;
    this.magCursor = 0;
    this.shardCursor = 0;
    this.chipCursor = 0;
    this.carDebrisCursor = 0;
    this.scrapCursor = 0;
    this.smokeCursor = 0;
    this.flameCursor = 0;
    this.impactDecalCursor = 0;
    this.bloodDecalCursor = 0;
    this.dustMoundCursor = 0;
    this.pendingBloodCount = 0;
    this.fireLightUsedThisFrame = 0;
    this.muzzleLightTimer = 0;
    this.muzzleLight.intensity = 0;

    this.casingMesh.instanceMatrix.needsUpdate = true;
    this.magMesh.instanceMatrix.needsUpdate = true;
    this.shardMesh.instanceMatrix.needsUpdate = true;
    this.chipMesh.instanceMatrix.needsUpdate = true;
    this.carDebrisMesh.instanceMatrix.needsUpdate = true;
    this.scrapMesh.instanceMatrix.needsUpdate = true;
    this.smokeMesh.instanceMatrix.needsUpdate = true;
    this.flameMesh.instanceMatrix.needsUpdate = true;
    this.impactDecalMesh.instanceMatrix.needsUpdate = true;
    this.bloodDecalMesh.instanceMatrix.needsUpdate = true;
    this.dustMoundMesh.instanceMatrix.needsUpdate = true;
    this.grenadeMesh.instanceMatrix.needsUpdate = true;
    this.targetRingMesh.instanceMatrix.needsUpdate = true;
  }

  triggerPointLight(x: number, y: number, z: number, colorHex: number, intensity: number, duration: number): void {
    this.muzzleLight.position.set(x, y, z);
    this.muzzleLight.color.setHex(colorHex);
    this.muzzleLightBaseIntensity = intensity;
    this.muzzleLight.intensity = intensity;
    this.muzzleLightMax = duration;
    this.muzzleLightTimer = duration;
  }

  requestFireLight(x: number, y: number, z: number, colorHex: number, intensity: number, distance = 12): void {
    if (this.fireLightUsedThisFrame >= this.fireLights.length) return;
    const fl = this.fireLights[this.fireLightUsedThisFrame++];
    fl.position.set(x, y, z);
    fl.color.setHex(colorHex);
    fl.intensity = intensity;
    fl.distance = distance;
  }

  spawnImpactMark(x: number, z: number, size = 0.22, colorHex?: number): void {
    const idx = this.impactDecalCursor;
    this.impactDecalCursor = (this.impactDecalCursor + 1) % this.impactDecalCap;
    const d = this.impactDecals[idx];
    d.active = true;
    d.settled = true;
    d.delay = 0;
    d.x = x;
    d.y = 0.015 + (idx % 5) * 0.001;
    d.z = z;
    d.ry = Math.random() * Math.PI * 2;
    d.sx = size * (0.85 + Math.random() * 0.35);
    d.sz = size * (0.85 + Math.random() * 0.35);

    this.dummy.position.set(d.x, d.y, d.z);
    this.dummy.rotation.set(0, d.ry, 0);
    this.dummy.scale.set(d.sx, 1, d.sz);
    this.dummy.updateMatrix();
    this.impactDecalMesh.setMatrixAt(idx, this.dummy.matrix);
    this.impactDecalMesh.setColorAt(
      idx,
      this.color.setHex(colorHex !== undefined ? colorHex : IMPACT_COLORS[idx % IMPACT_COLORS.length])
    );
    this.impactDecalMesh.instanceMatrix.needsUpdate = true;
    if (this.impactDecalMesh.instanceColor) this.impactDecalMesh.instanceColor.needsUpdate = true;
  }

  spawnScorchPatch(x: number, z: number, halfL: number, halfW: number, count = 8): void {
    const spread = Math.max(halfL, halfW) * 0.72;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = Math.random() * spread;
      const sx = x + Math.cos(ang) * dist;
      const sz = z + Math.sin(ang) * dist;
      const size = 0.65 + Math.random() * 0.6;
      this.spawnImpactMark(sx, sz, size, SCORCH_COLORS[i % SCORCH_COLORS.length]);
    }
  }

  spawnExplosionScorchRing(x: number, z: number, radius: number): void {
    const biasAng = Math.random() * Math.PI * 2;
    const stretchX = 1.0 + Math.random() * 0.38;
    const stretchZ = 0.72 + Math.random() * 0.32;
    const cosB = Math.cos(biasAng);
    const sinB = Math.sin(biasAng);
    for (let i = 0; i < 7; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = Math.random() * radius * 0.4;
      const lx = Math.cos(ang) * dist * stretchX;
      const lz = Math.sin(ang) * dist * stretchZ;
      this.spawnImpactMark(
        x + lx * cosB - lz * sinB,
        z + lx * sinB + lz * cosB,
        0.75 + Math.random() * 0.75,
        SCORCH_COLORS[i % SCORCH_COLORS.length]
      );
    }
    const streakCount = 12 + Math.floor(Math.random() * 5);
    for (let i = 0; i < streakCount; i++) {
      const ang = (i / streakCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.52;
      const dist = radius * (0.38 + Math.random() * 0.62);
      const lx = Math.cos(ang) * dist * stretchX;
      const lz = Math.sin(ang) * dist * stretchZ;
      this.spawnImpactMark(
        x + lx * cosB - lz * sinB,
        z + lx * sinB + lz * cosB,
        0.26 + Math.random() * 0.52,
        IMPACT_COLORS[i % IMPACT_COLORS.length]
      );
    }
  }

  spawnBloodSplatter(
    hitX: number,
    hitY: number,
    hitZ: number,
    dirX: number,
    dirZ: number,
    intensity = 1.0
  ): void {
    const dLen = Math.hypot(dirX, dirZ);
    const nx = dLen > 0.001 ? dirX / dLen : 0;
    const nz = dLen > 0.001 ? dirZ / dLen : 1;
    const px = -nz;
    const pz = nx;

    // Brief airborne dark-crimson blood-pixel burst
    const airCount = Math.round(5 + 3 * intensity);
    for (let i = 0; i < airCount; i++) {
      const idx = this.chipCursor;
      this.chipCursor = (this.chipCursor + 1) % this.chipCap;
      const item = this.chips[idx];
      item.active = true;
      item.settled = false;
      item.x = hitX + (Math.random() - 0.5) * 0.16;
      item.y = hitY + (Math.random() - 0.5) * 0.16;
      item.z = hitZ + (Math.random() - 0.5) * 0.16;
      const spd = 2.2 + Math.random() * 2.8;
      const lat = (Math.random() - 0.5) * 1.8;
      item.vx = nx * spd + px * lat;
      item.vy = 0.6 + Math.random() * 1.4;
      item.vz = nz * spd + pz * lat;
      item.rx = Math.random() * 6;
      item.ry = Math.random() * 6;
      item.rz = Math.random() * 6;
      item.vrx = (Math.random() - 0.5) * 18;
      item.vry = (Math.random() - 0.5) * 18;
      item.vrz = (Math.random() - 0.5) * 18;
      const s = 0.45 + Math.random() * 0.3;
      item.sx = s;
      item.sy = s;
      item.sz = s;
      item.maxLife = 0.28 + Math.random() * 0.18;
      item.life = item.maxLife;
      this.chipMesh.setColorAt(idx, this.color.setHex(BLOOD_COLORS[i % BLOOD_COLORS.length]));
    }
    if (this.chipMesh.instanceColor) this.chipMesh.instanceColor.needsUpdate = true;

    // Clustered ground blood pixels landing behind target along shot vector
    const decalCount = Math.round(5 + 3 * intensity);
    let hidOld = false;
    for (let i = 0; i < decalCount; i++) {
      const idx = this.bloodDecalCursor;
      this.bloodDecalCursor = (this.bloodDecalCursor + 1) % this.bloodDecalCap;
      const item = this.bloodDecals[idx];
      const wasPending = item.active && !item.settled;
      if (item.active && item.settled) {
        this.dummy.position.set(0, -50, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.bloodDecalMesh.setMatrixAt(idx, this.dummy.matrix);
        hidOld = true;
      }
      if (!wasPending) this.pendingBloodCount++;
      const distAlong = 0.28 + Math.random() * 1.47;
      const lat = (Math.random() - 0.5) * 0.56;
      const size = 0.08 + Math.random() * 0.13;
      item.active = true;
      item.settled = false;
      item.delay = 0.025 + distAlong * 0.065;
      item.x = hitX + nx * distAlong + px * lat;
      item.y = 0.02 + (idx % 5) * 0.0011;
      item.z = hitZ + nz * distAlong + pz * lat;
      item.ry = Math.random() * Math.PI * 2;
      item.sx = size * (0.85 + Math.random() * 0.35);
      item.sz = size * (0.85 + Math.random() * 0.35);
      item.maxLife = 180 + Math.random() * 40;
      item.life = item.maxLife;
      this.bloodDecalMesh.setColorAt(idx, this.color.setHex(BLOOD_COLORS[(i + idx) % BLOOD_COLORS.length]));
    }
    if (hidOld) this.bloodDecalMesh.instanceMatrix.needsUpdate = true;
    if (this.bloodDecalMesh.instanceColor) this.bloodDecalMesh.instanceColor.needsUpdate = true;
  }

  spawnConcreteImpact(x: number, y: number, z: number, outDirX: number, outDirZ: number): void {
    this.spawnSmoke(
      x,
      y,
      z,
      outDirX * 0.35 + (Math.random() - 0.5) * 0.22,
      0.26 + Math.random() * 0.18,
      outDirZ * 0.35 + (Math.random() - 0.5) * 0.22,
      0.34 + Math.random() * 0.12,
      0xb9b4aa,
      0.9,
      1.25
    );
    this.spawnSmoke(
      x,
      Math.max(0.25, y - 0.12),
      z,
      outDirX * 0.16 + (Math.random() - 0.5) * 0.18,
      0.15 + Math.random() * 0.14,
      outDirZ * 0.16 + (Math.random() - 0.5) * 0.18,
      0.24 + Math.random() * 0.08,
      0xa9a399,
      0.85,
      1.05
    );
    this.spawnFlame(x, y, z, outDirX * 0.8, 0.55, outDirZ * 0.8, 0.24, 0xffca66, 0.14);
    this.spawnChipBurst(x, y, z, outDirX, outDirZ, 6, 0xffd278, 1.15);
    this.spawnChipBurst(x, y, z, outDirX, outDirZ, 7, 0xd8d4cc, 0.9);
    // Persistent physical stone/concrete rubble chunk that tumbles and stays on the ground
    if (Math.random() < 0.58) {
      const spd = 1.6 + Math.random() * 2.4;
      this.spawnCarPart(
        x + outDirX * 0.14,
        Math.max(0.25, y),
        z + outDirZ * 0.14,
        outDirX * spd + (Math.random() - 0.5) * 1.8,
        1.6 + Math.random() * 1.9,
        outDirZ * spd + (Math.random() - 0.5) * 1.8,
        0.10 + Math.random() * 0.10,
        0.07 + Math.random() * 0.06,
        0.10 + Math.random() * 0.09,
        Math.random() < 0.5 ? 0xaba498 : 0x8f897e
      );
    }
    this.spawnImpactMark(
      x + outDirX * (0.24 + Math.random() * 0.25) + (Math.random() - 0.5) * 0.22,
      z + outDirZ * (0.24 + Math.random() * 0.25) + (Math.random() - 0.5) * 0.22,
      0.18 + Math.random() * 0.1
    );
  }

  spawnCarPart(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    sx: number,
    sy: number,
    sz: number,
    colorHex: number
  ): void {
    const idx = this.carDebrisCursor;
    this.carDebrisCursor = (this.carDebrisCursor + 1) % this.carDebrisCap;
    const item = this.carDebris[idx];
    item.active = true;
    item.settled = false;
    item.x = x;
    item.y = y;
    item.z = z;
    item.vx = vx;
    item.vy = vy;
    item.vz = vz;
    item.rx = Math.random() * 6;
    item.ry = Math.random() * 6;
    item.rz = Math.random() * 6;
    item.vrx = (Math.random() - 0.5) * 14;
    item.vry = (Math.random() - 0.5) * 14;
    item.vrz = (Math.random() - 0.5) * 14;
    item.sx = sx;
    item.sy = sy;
    item.sz = sz;
    item.floorY = sy * 0.5 + 0.012;
    item.bounce = 0.34;
    item.fadeOut = false;
    item.life = 9999;
    item.maxLife = 9999;
    this.carDebrisMesh.setColorAt(idx, this.color.setHex(colorHex));
    if (this.carDebrisMesh.instanceColor) this.carDebrisMesh.instanceColor.needsUpdate = true;
  }

  spawnFlame(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    colorHex: number,
    maxLife = 0.38
  ): void {
    const idx = this.flameCursor;
    this.flameCursor = (this.flameCursor + 1) % this.flameCap;
    const item = this.flames[idx];
    item.active = true;
    item.x = x;
    item.y = y;
    item.z = z;
    item.vx = vx;
    item.vy = vy;
    item.vz = vz;
    item.size = size;
    item.life = maxLife;
    item.maxLife = maxLife;
    this.flameMesh.setColorAt(idx, this.color.setHex(colorHex));
    if (this.flameMesh.instanceColor) this.flameMesh.instanceColor.needsUpdate = true;
  }

  spawnTrashScrap(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    colorHex: number,
    scaleMul = 1.0
  ): void {
    const idx = this.scrapCursor;
    this.scrapCursor = (this.scrapCursor + 1) % this.scrapCap;
    const item = this.scraps[idx];
    item.active = true;
    item.settled = false;
    item.x = x;
    item.y = y;
    item.z = z;
    item.vx = vx;
    item.vy = vy;
    item.vz = vz;
    item.rx = Math.random() * 6;
    item.ry = Math.random() * 6;
    item.rz = Math.random() * 6;
    item.vrx = (Math.random() - 0.5) * 18;
    item.vry = (Math.random() - 0.5) * 16;
    item.vrz = (Math.random() - 0.5) * 18;
    const s = (0.8 + Math.random() * 0.55) * scaleMul;
    item.sx = s;
    item.sy = s;
    item.sz = s * (0.8 + Math.random() * 0.45);
    item.floorY = 0.014 + (idx % 4) * 0.002;
    item.bounce = 0.18;
    item.fadeOut = false;
    item.life = 9999;
    item.maxLife = 9999;
    this.scrapMesh.setColorAt(idx, this.color.setHex(colorHex));
    if (this.scrapMesh.instanceColor) this.scrapMesh.instanceColor.needsUpdate = true;
  }

  spawnGroundImpact(gx: number, gz: number, dirX: number, dirZ: number): void {
    const dLen = Math.hypot(dirX, dirZ);
    const nx = dLen > 0.001 ? dirX / dLen : 0;
    const nz = dLen > 0.001 ? dirZ / dLen : 1;

    const chipLight = Math.random() < 0.35 ? 0x6b6862 : undefined;
    this.spawnImpactMark(gx, gz, 0.14 + Math.random() * 0.15, chipLight);
    if (Math.random() < 0.34) {
      this.spawnChipBurst(gx, 0.08, gz, nx * 0.75, nz * 0.75, 4, 0xffd682, 1.35);
    }
    this.disturbDustMounds(gx, gz, 1.85, nx, nz, 0.58);

    // Small cobblestone / asphalt chips kicking up
    const chipCount = 4 + (Math.random() < 0.45 ? 1 : 0);
    for (let i = 0; i < chipCount; i++) {
      const idx = this.chipCursor;
      this.chipCursor = (this.chipCursor + 1) % this.chipCap;
      const item = this.chips[idx];
      item.active = true;
      item.settled = false;
      item.x = gx + (Math.random() - 0.5) * 0.14;
      item.y = 0.03;
      item.z = gz + (Math.random() - 0.5) * 0.14;
      const fwdSpd = 0.8 + Math.random() * 2.2;
      item.vx = nx * fwdSpd + (Math.random() - 0.5) * 2.6;
      item.vy = 1.2 + Math.random() * 1.5;
      item.vz = nz * fwdSpd + (Math.random() - 0.5) * 2.6;
      item.rx = Math.random() * 6;
      item.ry = Math.random() * 6;
      item.rz = Math.random() * 6;
      item.vrx = (Math.random() - 0.5) * 18;
      item.vry = (Math.random() - 0.5) * 18;
      item.vrz = (Math.random() - 0.5) * 18;
      const s = 0.45 + Math.random() * 0.3;
      item.sx = s;
      item.sy = s;
      item.sz = s;
      item.maxLife = 0.34 + Math.random() * 0.24;
      item.life = item.maxLife;
      this.chipMesh.setColorAt(idx, this.color.setHex(GROUND_CHIP_COLORS[i % GROUND_CHIP_COLORS.length]));
    }

    // Brief low dust puff
    this.spawnSmoke(
      gx,
      0.08,
      gz,
      nx * 0.32 + (Math.random() - 0.5) * 0.24,
      0.28 + Math.random() * 0.18,
      nz * 0.32 + (Math.random() - 0.5) * 0.24,
      0.24 + Math.random() * 0.1,
      0xaba79f,
      0.52,
      1.05
    );

    // Crisp kinetic spark flash on cobblestone impact
    this.spawnFlame(gx, 0.08, gz, nx * 0.5, 0.45, nz * 0.5, 0.2, 0xffc65e, 0.12);
    if (Math.random() < 0.72) {
      const sparkCount = 2 + (Math.random() < 0.45 ? 1 : 0);
      for (let i = 0; i < sparkCount; i++) {
        const idx = this.chipCursor;
        this.chipCursor = (this.chipCursor + 1) % this.chipCap;
        const item = this.chips[idx];
        item.active = true;
        item.settled = false;
        item.x = gx;
        item.y = 0.04;
        item.z = gz;
        const spd = 3.8 + Math.random() * 2.4;
        item.vx = nx * spd + (Math.random() - 0.5) * 1.6;
        item.vy = 1.3 + Math.random() * 1.2;
        item.vz = nz * spd + (Math.random() - 0.5) * 1.6;
        item.rx = Math.random() * 6;
        item.ry = Math.random() * 6;
        item.rz = Math.random() * 6;
        item.vrx = (Math.random() - 0.5) * 20;
        item.vry = (Math.random() - 0.5) * 20;
        item.vrz = (Math.random() - 0.5) * 20;
        const s = 0.45 + Math.random() * 0.2;
        item.sx = s;
        item.sy = s;
        item.sz = s;
        item.maxLife = 0.22 + Math.random() * 0.12;
        item.life = item.maxLife;
        this.chipMesh.setColorAt(idx, this.color.setHex(0xdfb868));
      }
    }
    if (this.chipMesh.instanceColor) this.chipMesh.instanceColor.needsUpdate = true;
  }

  spawnCarHitEffects(
    hitX: number,
    hitY: number,
    hitZ: number,
    dirX: number,
    dirZ: number,
    carX: number,
    carZ: number,
    colorHex: number,
    brokeHeadlights: boolean,
    brokeGlass: boolean,
    detachedParts: number,
    ignited: boolean,
    isPlayerShot: boolean,
    detachStage?: 'none' | 'trim' | 'panel',
    tireBurst?: boolean,
    tireX?: number,
    tireZ?: number
  ): void {
    this.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, isPlayerShot ? 7 : 5, 0xffd27a, 1.15);
    this.spawnImpactMark(
      hitX - dirX * 0.28 + (Math.random() - 0.5) * 0.24,
      hitZ - dirZ * 0.28 + (Math.random() - 0.5) * 0.24,
      0.18 + Math.random() * 0.1
    );

    if (brokeHeadlights) {
      this.spawnShardBurst(hitX, hitY, hitZ, -dirX, -dirZ, 9, 0xebf7fc, 0.78);
    }
    if (brokeGlass) {
      this.spawnShardBurst(
        carX + (hitX - carX) * 0.4,
        1.16,
        carZ + (hitZ - carZ) * 0.4,
        -dirX * 0.55,
        -dirZ * 0.55,
        12,
        0xcce8f5,
        0.85
      );
    }

    if (tireBurst) {
      const tx = tireX ?? hitX;
      const tz = tireZ ?? hitZ;
      this.spawnSmoke(tx, 0.28, tz, -dirX * 0.7, 0.55, -dirZ * 0.7, 0.34, 0x1c1e20, 0.75, 1.2);
      this.spawnSmoke(tx + (Math.random() - 0.5) * 0.25, 0.24, tz + (Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.6, 0.38, (Math.random() - 0.5) * 0.6, 0.26, 0x26292d, 0.65, 1.0);
      this.spawnChipBurst(tx, 0.25, tz, -dirX, -dirZ, 8, 0x181a1c, 1.1);
    }

    if (detachedParts > 0) {
      let outX = hitX - carX - dirX * 0.65;
      let outZ = hitZ - carZ - dirZ * 0.65;
      const outLen = Math.hypot(outX, outZ);
      if (outLen > 0.01) {
        outX /= outLen;
        outZ /= outLen;
      } else {
        outX = -dirX;
        outZ = -dirZ;
      }
      for (let p = 0; p < detachedParts; p++) {
        let sx = 0.56;
        let sy = 0.13;
        let sz = 0.16;
        let partColor = 0x272b2f;
        if (detachStage === 'trim') {
          if (p % 2 === 0) {
            sx = 0.60;
            sy = 0.14;
            sz = 0.18;
            partColor = 0x24282c;
          } else {
            sx = 0.17;
            sy = 0.12;
            sz = 0.22;
            partColor = colorHex;
          }
        } else if (detachStage === 'panel') {
          if (p % 2 === 0) {
            sx = 0.58;
            sy = 0.07;
            sz = 0.38;
            partColor = colorHex;
          } else {
            sx = 0.16;
            sy = 0.10;
            sz = 0.90;
            partColor = Math.random() < 0.5 ? colorHex : 0x23272b;
          }
        } else {
          const kind = Math.floor(Math.random() * 3);
          if (kind === 1) {
            sx = 0.16;
            sy = 0.11;
            sz = 0.20;
            partColor = colorHex;
          } else if (kind === 2) {
            sx = 0.42;
            sy = 0.07;
            sz = 0.30;
            partColor = colorHex;
          }
        }
        const spd = 2.6 + Math.random() * 2.2;
        this.spawnCarPart(
          hitX + (Math.random() - 0.5) * 0.35,
          Math.max(0.45, hitY + Math.random() * 0.25),
          hitZ + (Math.random() - 0.5) * 0.35,
          outX * spd + (Math.random() - 0.5) * 1.4,
          2.5 + Math.random() * 1.7,
          outZ * spd + (Math.random() - 0.5) * 1.4,
          sx,
          sy,
          sz,
          partColor
        );
      }
    }

    if (ignited) {
      for (let k = 0; k < 5; k++) {
        this.spawnFlame(
          carX + (Math.random() - 0.5) * 0.85,
          0.9 + Math.random() * 0.35,
          carZ + (Math.random() - 0.5) * 0.85,
          (Math.random() - 0.5) * 1.1,
          1.5 + Math.random() * 1.2,
          (Math.random() - 0.5) * 1.1,
          0.45 + Math.random() * 0.28,
          k % 2 === 0 ? 0xff8c24 : 0xffb840,
          0.35 + Math.random() * 0.2
        );
      }
      for (let k = 0; k < 3; k++) {
        this.spawnSmoke(
          carX + (Math.random() - 0.5) * 0.7,
          1.05,
          carZ + (Math.random() - 0.5) * 0.7,
          (Math.random() - 0.5) * 0.7,
          1.2 + Math.random() * 0.6,
          (Math.random() - 0.5) * 0.7,
          0.48 + Math.random() * 0.24,
          0x272a2e,
          1.3,
          1.2
        );
      }
      this.triggerPointLight(carX, 1.35, carZ, 0xff7b22, 6.2, 0.24);
    }
  }

  spawnStructureHitEffects(
    hitX: number,
    hitY: number,
    hitZ: number,
    dirX: number,
    dirZ: number,
    info: StructureHitFxPayload,
    isPlayerShot: boolean
  ): void {
    if (info.kind === 'lamp') {
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, isPlayerShot ? 6 : 4, 0xffd27a, 1.05);
      this.spawnImpactMark(
        hitX - dirX * 0.22 + (Math.random() - 0.5) * 0.18,
        hitZ - dirZ * 0.22 + (Math.random() - 0.5) * 0.18,
        0.16
      );
      if (info.destroyed) {
        this.spawnShardBurst(info.extraX, info.extraY, info.extraZ, -dirX * 0.35, -dirZ * 0.35, 12, 0xf2eac4, 0.9);
        this.spawnChipBurst(info.extraX, info.extraY, info.extraZ, 0, 0, 9, 0xffe494, 1.25);
      }
    } else if (info.kind === 'bench') {
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, isPlayerShot ? 7 : 5, 0x9a754c, 0.95);
      this.spawnSmoke(hitX, hitY, hitZ, -dirX * 0.45, 0.32, -dirZ * 0.45, 0.24, 0xc4b399, 0.42, 0.95);
      this.spawnImpactMark(
        hitX - dirX * 0.22 + (Math.random() - 0.5) * 0.18,
        hitZ - dirZ * 0.22 + (Math.random() - 0.5) * 0.18,
        0.16
      );
      if (info.destroyed) {
        const plankCount = info.spillCount > 0 ? info.spillCount : 4;
        for (let p = 0; p < plankCount; p++) {
          const ang = (p / plankCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
          const spd = 1.6 + Math.random() * 1.8;
          this.spawnCarPart(
            hitX + (Math.random() - 0.5) * 0.4,
            0.35 + Math.random() * 0.2,
            hitZ + (Math.random() - 0.5) * 0.4,
            Math.cos(ang) * spd + dirX * 0.8,
            1.8 + Math.random() * 1.4,
            Math.sin(ang) * spd + dirZ * 0.8,
            0.68,
            0.06,
            0.14,
            p % 2 === 0 ? 0x8c6844 : 0x735334
          );
        }
        this.spawnShardBurst(hitX, hitY, hitZ, dirX, dirZ, 14, 0x96724a, 1.1);
        this.spawnSmoke(hitX, hitY + 0.15, hitZ, 0, 0.65, 0, 0.58, 0xc4b59d, 0.65, 1.1);
      }
    } else if (info.kind === 'sandbag') {
      this.spawnSmoke(
        hitX,
        hitY,
        hitZ,
        -dirX * 0.36 + (Math.random() - 0.5) * 0.2,
        0.28 + Math.random() * 0.18,
        -dirZ * 0.36 + (Math.random() - 0.5) * 0.2,
        0.36 + Math.random() * 0.1,
        0xcab793,
        0.85,
        1.25
      );
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, isPlayerShot ? 7 : 5, 0xd4c3a0, 0.85);
      this.spawnImpactMark(
        hitX - dirX * 0.24 + (Math.random() - 0.5) * 0.2,
        hitZ - dirZ * 0.24 + (Math.random() - 0.5) * 0.2,
        0.17
      );
      if (info.stageChanged || info.destroyed) {
        for (let k = 0; k < 3; k++) {
          this.spawnSmoke(
            hitX + (Math.random() - 0.5) * 0.45,
            hitY + 0.1,
            hitZ + (Math.random() - 0.5) * 0.45,
            (Math.random() - 0.5) * 0.65,
            0.35 + Math.random() * 0.25,
            (Math.random() - 0.5) * 0.65,
            0.46 + Math.random() * 0.16,
            k % 2 === 0 ? 0xcab793 : 0xbaa682,
            0.95,
            1.35
          );
        }
        this.spawnShardBurst(hitX, hitY, hitZ, dirX, dirZ, 9, 0x9e8c6b, 1.0);
        for (let s = 0; s < 4; s++) {
          const ang = Math.random() * Math.PI * 2;
          const r = 0.25 + Math.random() * 0.55;
          this.spawnImpactMark(
            hitX + Math.cos(ang) * r,
            hitZ + Math.sin(ang) * r,
            0.34 + Math.random() * 0.28,
            s % 2 === 0 ? 0xb5a17d : 0x9e8c6b
          );
        }
      }
    } else if (info.kind === 'newsstand') {
      this.spawnShardBurst(hitX, hitY, hitZ, -dirX, -dirZ, isPlayerShot ? 9 : 6, 0xdcf3fc, 0.95);
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, 6, 0x8f6b45, 0.9);
      const paperCount = info.destroyed ? 18 : 6;
      const paperColors = [0xebe6dc, 0xdfd8c8, 0xd4c8b4, 0xc74b3e, 0x4b7496];
      for (let k = 0; k < paperCount; k++) {
        this.spawnTrashScrap(
          hitX + (Math.random() - 0.5) * 0.45,
          hitY + 0.15 + Math.random() * 0.4,
          hitZ + (Math.random() - 0.5) * 0.45,
          dirX * 0.4 + (Math.random() - 0.5) * 1.1,
          dirZ * 0.4 + (Math.random() - 0.5) * 1.1,
          paperColors[k % paperColors.length]
        );
      }
      if (info.destroyed) {
        this.spawnImpactMark(hitX, hitZ, 0.58, 0x4b3b2c);
        this.spawnShardBurst(hitX, 0.85, hitZ, dirX, dirZ, 12, 0x8f6b45, 1.05);
      }
    } else if (info.kind === 'market_tent') {
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, 6, info.colorHex || 0xa64638, 0.85);
      const clothCount = info.destroyed ? 12 : 3;
      for (let k = 0; k < clothCount; k++) {
        this.spawnTrashScrap(
          hitX + (Math.random() - 0.5) * 0.65,
          hitY + 0.25 + Math.random() * 0.45,
          hitZ + (Math.random() - 0.5) * 0.65,
          dirX * 0.3 + (Math.random() - 0.5) * 0.9,
          dirZ * 0.3 + (Math.random() - 0.5) * 0.9,
          k % 3 === 0 ? 0xe6dfd2 : info.colorHex || 0xa64638
        );
      }
      if (info.destroyed) {
        this.spawnShardBurst(hitX, 0.9, hitZ, dirX, dirZ, 14, 0x8f6b45, 1.1);
        this.spawnImpactMark(hitX, hitZ, 0.52, 0x5c4632);
      }
    } else if (info.kind === 'concrete_pipe') {
      this.spawnConcreteImpact(hitX, hitY, hitZ, -dirX, -dirZ);
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, 6, 0x9aa0a5, 1.15);
      if (info.destroyed) {
        this.spawnShardBurst(hitX, 0.45, hitZ, dirX, dirZ, 12, 0x8a9095, 1.15);
        this.spawnImpactMark(hitX, hitZ, 0.65, 0x62676b);
      }
    } else if (info.kind === 'brick_pile') {
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, isPlayerShot ? 9 : 6, 0x9e4b3a, 1.05);
      this.spawnSmoke(hitX, hitY, hitZ, -dirX * 0.3, 0.35, -dirZ * 0.3, 0.36, 0xb87a68, 0.72, 1.2);
      if (info.destroyed) {
        this.spawnShardBurst(hitX, 0.45, hitZ, dirX, dirZ, 14, 0x8c4030, 1.1);
        for (let b = 0; b < 4; b++) {
          const ang = Math.random() * Math.PI * 2;
          this.spawnImpactMark(
            hitX + Math.cos(ang) * 0.4,
            hitZ + Math.sin(ang) * 0.4,
            0.28 + Math.random() * 0.2,
            0x75382a
          );
        }
      }
    } else if (info.kind === 'plaster') {
      this.spawnSmoke(
        hitX,
        hitY,
        hitZ,
        -dirX * 0.32 + (Math.random() - 0.5) * 0.22,
        0.24 + Math.random() * 0.16,
        -dirZ * 0.32 + (Math.random() - 0.5) * 0.22,
        0.35 + Math.random() * 0.12,
        0xcfc9be,
        0.95,
        1.25
      );
      this.spawnSmoke(
        hitX,
        Math.max(0.22, hitY - 0.12),
        hitZ,
        -dirX * 0.16 + (Math.random() - 0.5) * 0.18,
        0.15 + Math.random() * 0.12,
        -dirZ * 0.16 + (Math.random() - 0.5) * 0.18,
        0.24,
        0xb9b4aa,
        0.85,
        1.05
      );
      this.spawnShardBurst(hitX, hitY, hitZ, -dirX, -dirZ, 4, info.colorHex || 0xe2ddd2, 0.72);
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, 6, 0xe2ddd2, 0.78);
      this.spawnImpactMark(
        hitX - dirX * 0.24 + (Math.random() - 0.5) * 0.22,
        hitZ - dirZ * 0.24 + (Math.random() - 0.5) * 0.22,
        0.18 + Math.random() * 0.1
      );
    } else if (info.kind === 'fountain') {
      this.spawnConcreteImpact(hitX, hitY, hitZ, -dirX, -dirZ);
      // Water splash droplets + mist
      this.spawnChipBurst(hitX, hitY + 0.12, hitZ, -dirX * 0.6, -dirZ * 0.6, 8, 0xa8d8e8, 1.15);
      this.spawnSmoke(hitX, hitY + 0.15, hitZ, -dirX * 0.35, 0.55, -dirZ * 0.35, 0.36, 0xcbe4ee, 0.55, 1.15);
      if (info.stageChanged || info.destroyed) {
        const chunks = info.destroyed ? 10 : 6;
        for (let k = 0; k < chunks; k++) {
          const ang = (k / chunks) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
          const spd = 2.2 + Math.random() * 3.0;
          this.spawnCarPart(
            (info.extraX || hitX) + Math.cos(ang) * 0.4,
            (info.extraY || 1.4) + Math.random() * 0.3,
            (info.extraZ || hitZ) + Math.sin(ang) * 0.4,
            Math.cos(ang) * spd,
            2.6 + Math.random() * 2.4,
            Math.sin(ang) * spd,
            0.22 + Math.random() * 0.18,
            0.12 + Math.random() * 0.10,
            0.20 + Math.random() * 0.16,
            k % 2 === 0 ? 0xc2bab0 : 0xa69f94
          );
        }
        this.spawnChipBurst(info.extraX || hitX, info.extraY || 1.3, info.extraZ || hitZ, 0, 1, 18, 0xbbe4f2, 1.45);
      }
    } else if (info.kind === 'concrete') {
      this.spawnConcreteImpact(hitX, hitY, hitZ, -dirX, -dirZ);
    } else if (info.kind === 'planter') {
      this.spawnChipBurst(hitX, Math.min(hitY, 0.55), hitZ, -dirX, -dirZ, 4, 0xd0ccc2, 0.75);
      this.spawnSmoke(hitX, hitY, hitZ, -dirX * 0.3, 0.28, -dirZ * 0.3, 0.3, 0xb8b3aa, 0.85, 1.15);
      this.spawnImpactMark(
        hitX - dirX * 0.22 + (Math.random() - 0.5) * 0.2,
        hitZ - dirZ * 0.22 + (Math.random() - 0.5) * 0.2,
        0.17
      );
      this.spawnChipBurst(hitX, hitY + 0.12, hitZ, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5, 6, 0x38281c, 0.75);
      this.spawnChipBurst(hitX, hitY + 0.22, hitZ, dirX * 0.3, dirZ * 0.3, 7, 0x4b663c, 0.9);
      for (let k = 0; k < 3; k++) {
        this.spawnTrashScrap(
          hitX + (Math.random() - 0.5) * 0.3,
          hitY + 0.25,
          hitZ + (Math.random() - 0.5) * 0.3,
          (Math.random() - 0.5) * 2.2 - dirX * 0.9,
          1.8 + Math.random() * 1.4,
          (Math.random() - 0.5) * 2.2 - dirZ * 0.9,
          LEAF_SCRAP_COLORS[k % LEAF_SCRAP_COLORS.length],
          0.85
        );
      }
      if (info.stageChanged || info.destroyed) {
        this.spawnChipBurst(hitX, hitY + 0.18, hitZ, 0, 0, 8, 0x38281c, 0.95);
        this.spawnChipBurst(hitX, hitY + 0.28, hitZ, 0, 0, 10, 0x4b663c, 1.05);
      }
    } else if (info.kind === 'trash_bin') {
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, isPlayerShot ? 7 : 5, 0xffd27a, 1.1);
      this.spawnImpactMark(
        hitX - dirX * 0.22 + (Math.random() - 0.5) * 0.2,
        hitZ - dirZ * 0.22 + (Math.random() - 0.5) * 0.2,
        0.17
      );
      if (info.spillCount > 0) {
        const sxBase = info.extraX || hitX;
        const szBase = info.extraZ || hitZ;
        for (let k = 0; k < info.spillCount; k++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 1.4 + Math.random() * 2.1;
          this.spawnTrashScrap(
            sxBase + (Math.random() - 0.5) * 0.3,
            0.55 + Math.random() * 0.25,
            szBase + (Math.random() - 0.5) * 0.3,
            Math.cos(ang) * spd + dirX * 0.7,
            1.4 + Math.random() * 1.5,
            Math.sin(ang) * spd + dirZ * 0.7,
            TRASH_SCRAP_COLORS[k % TRASH_SCRAP_COLORS.length],
            1.0
          );
        }
      }
      if (info.destroyed) {
        this.spawnCarPart(
          hitX,
          0.9,
          hitZ,
          dirX * 2.2 + (Math.random() - 0.5) * 2.0,
          3.4,
          dirZ * 2.2 + (Math.random() - 0.5) * 2.0,
          0.52,
          0.06,
          0.42,
          0x32393e
        );
      }
    } else if (info.kind === 'sign') {
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, 6, 0xffd27a, 1.05);
      this.spawnImpactMark(
        hitX - dirX * 0.22 + (Math.random() - 0.5) * 0.18,
        hitZ - dirZ * 0.22 + (Math.random() - 0.5) * 0.18,
        0.15
      );
      if (info.plateKnockedOff) {
        this.spawnCarPart(
          info.extraX,
          info.extraY,
          info.extraZ,
          dirX * 2.4 + (Math.random() - 0.5) * 1.8,
          2.8,
          dirZ * 2.4 + (Math.random() - 0.5) * 1.8,
          0.48,
          0.04,
          0.48,
          info.colorHex || 0x3e6f9e
        );
      }
    } else if (info.kind === 'wood_crate') {
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, 6, 0x9e7c54, 0.9);
      this.spawnSmoke(hitX, hitY, hitZ, -dirX * 0.6, 0.4, -dirZ * 0.6, 0.22, 0xc9b89e, 0.36, 0.95);
      this.spawnImpactMark(
        hitX - dirX * 0.24 + (Math.random() - 0.5) * 0.2,
        hitZ - dirZ * 0.24 + (Math.random() - 0.5) * 0.2,
        0.16 + Math.random() * 0.08
      );
      if (info.destroyed) {
        const boards = info.spillCount > 0 ? info.spillCount : 5;
        for (let b = 0; b < boards; b++) {
          const ang = (b / boards) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
          const spd = 1.8 + Math.random() * 2.0;
          this.spawnCarPart(
            hitX + (Math.random() - 0.5) * 0.35,
            hitY * 0.65 + Math.random() * 0.25,
            hitZ + (Math.random() - 0.5) * 0.35,
            Math.cos(ang) * spd + dirX * 0.85,
            2.0 + Math.random() * 1.5,
            Math.sin(ang) * spd + dirZ * 0.85,
            0.64,
            0.06,
            0.14,
            b % 2 === 0 ? 0x8f6b45 : 0x775736
          );
        }
        this.spawnShardBurst(hitX, hitY, hitZ, dirX, dirZ, 16, 0x9a7850, 1.2);
        this.spawnSmoke(hitX, hitY, hitZ, 0, 0.7, 0, 0.65, 0xc4b59d, 0.65, 1.15);
      }
    } else if (info.kind === 'elec_box') {
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, 6, 0x66e0ff, 1.25);
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX * 0.6, -dirZ * 0.6, 4, 0xd8f8ff, 1.1);
      this.triggerPointLight(hitX, Math.max(1.1, hitY), hitZ, 0x58d4ff, 6.5, 0.16);
      this.spawnImpactMark(hitX - dirX * 0.22, hitZ - dirZ * 0.22, 0.22, 0x16181c);
      if (info.lampCut) {
        this.spawnChipBurst(info.extraX, info.extraY, info.extraZ, 0, 0, 7, 0xffe596, 1.2);
        this.spawnShardBurst(info.extraX, info.extraY, info.extraZ, 0, 0, 5, 0xf2eac4, 0.7);
      }
    } else if (info.kind === 'window') {
      this.spawnShardBurst(hitX, hitY, hitZ, -dirX * 0.7, -dirZ * 0.7, 14, 0xdcf3fc, 0.92);
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX * 0.55, -dirZ * 0.55, 8, 0xb8dff0, 0.88);
      this.spawnImpactMark(
        hitX - dirX * 0.24 + (Math.random() - 0.5) * 0.2,
        hitZ - dirZ * 0.24 + (Math.random() - 0.5) * 0.2,
        0.16
      );
    } else if (info.kind === 'plastic') {
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, 6, 0x7c97a8, 0.9);
      if (info.destroyed) {
        this.spawnShardBurst(hitX, hitY, hitZ, dirX, dirZ, 16, 0x6f8b9c, 1.15);
        this.spawnSmoke(hitX, hitY, hitZ, 0, 0.6, 0, 0.55, 0xc2ccd2, 0.55, 1.05);
      }
    } else if (info.kind === 'bottle_cluster') {
      this.spawnShardBurst(hitX, hitY, hitZ, -dirX * 0.45, -dirZ * 0.45, 12, 0x7fd196, 1.05);
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX * 0.5, -dirZ * 0.5, 8, 0xd8f5e0, 0.95);
      this.spawnImpactMark(hitX, hitZ, 0.14);
    } else if (info.kind === 'cone') {
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, 5, 0xee6c24, 1.05);
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX * 0.6, -dirZ * 0.6, 3, 0xf2ede4, 0.9);
      if (info.destroyed) {
        this.spawnShardBurst(hitX, hitY, hitZ, dirX, dirZ, 8, 0xee6c24, 1.1);
      }
    } else if (info.kind === 'caution_post' || info.kind === 'barricade') {
      const col = info.kind === 'caution_post' ? 0xdcb032 : 0xd85a3a;
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, 6, col, 1.0);
      this.spawnImpactMark(hitX - dirX * 0.2, hitZ - dirZ * 0.2, 0.15);
      if (info.destroyed) {
        this.spawnShardBurst(hitX, hitY, hitZ, dirX, dirZ, 10, col, 1.1);
        for (let k = 0; k < 4; k++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 1.5 + Math.random() * 1.8;
          this.spawnTrashScrap(
            hitX,
            hitY + 0.15,
            hitZ,
            Math.cos(ang) * spd + dirX * 0.6,
            1.6 + Math.random() * 1.2,
            Math.sin(ang) * spd + dirZ * 0.6,
            0xe0b428,
            0.95
          );
        }
      }
    } else if (info.kind === 'cafe_table' || info.kind === 'cafe_chair') {
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, 6, 0x9c764e, 0.95);
      this.spawnSmoke(hitX, hitY, hitZ, -dirX * 0.4, 0.28, -dirZ * 0.4, 0.22, 0xc4b399, 0.4, 0.9);
      this.spawnImpactMark(hitX - dirX * 0.18, hitZ - dirZ * 0.18, 0.14);
      if (info.destroyed) {
        const planks = info.kind === 'cafe_table' ? 4 : 3;
        for (let p = 0; p < planks; p++) {
          const ang = (p / planks) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
          const spd = 1.5 + Math.random() * 1.6;
          this.spawnCarPart(
            hitX,
            0.4 + Math.random() * 0.2,
            hitZ,
            Math.cos(ang) * spd + dirX * 0.7,
            1.6 + Math.random() * 1.2,
            Math.sin(ang) * spd + dirZ * 0.7,
            0.52,
            0.05,
            0.12,
            p % 2 === 0 ? 0x8f6b47 : 0x765536
          );
        }
        this.spawnShardBurst(hitX, hitY, hitZ, dirX, dirZ, 11, 0x947049, 1.05);
      }
    } else if (info.kind === 'umbrella') {
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, 6, info.colorHex || 0x9c483b, 0.95);
      if (info.destroyed) {
        this.spawnShardBurst(hitX, 1.4, hitZ, dirX, dirZ, 12, info.colorHex || 0x9c483b, 1.05);
        this.spawnSmoke(hitX, 1.2, hitZ, 0, 0.5, 0, 0.52, 0xc2bcb2, 0.55, 1.05);
      }
    } else if (info.kind === 'trash_bag') {
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, 6, 0x26292d, 0.85);
      if (info.destroyed) {
        this.spawnSmoke(hitX, hitY + 0.1, hitZ, 0, 0.5, 0, 0.45, 0x45494e, 0.55, 1.0);
        for (let k = 0; k < 5; k++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 1.3 + Math.random() * 1.8;
          this.spawnTrashScrap(
            hitX,
            0.35,
            hitZ,
            Math.cos(ang) * spd + dirX * 0.5,
            1.4 + Math.random() * 1.2,
            Math.sin(ang) * spd + dirZ * 0.5,
            TRASH_SCRAP_COLORS[k % TRASH_SCRAP_COLORS.length],
            0.9
          );
        }
      }
    } else if (info.kind === 'roadwork_pit') {
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, 6, 0x5c5244, 0.85);
      this.spawnSmoke(hitX, hitY, hitZ, -dirX * 0.35, 0.3, -dirZ * 0.35, 0.34, 0x7e7568, 0.65, 1.05);
    } else {
      this.spawnChipBurst(hitX, hitY, hitZ, -dirX, -dirZ, 7, 0xffd27a, 1.1);
      this.spawnImpactMark(
        hitX - dirX * 0.24 + (Math.random() - 0.5) * 0.2,
        hitZ - dirZ * 0.24 + (Math.random() - 0.5) * 0.2,
        0.17 + Math.random() * 0.08
      );
    }
  }

  spawnShellCasing(
    x: number,
    y: number,
    z: number,
    rightX: number,
    rightZ: number,
    fwdX: number,
    fwdZ: number,
    weapon: WeaponId = 'rifle'
  ): void {
    const idx = this.casingCursor;
    this.casingCursor = (this.casingCursor + 1) % this.casingCap;
    const item = this.casings[idx];
    const isShotgun = weapon === 'pistol';
    item.active = true;
    item.settled = false;
    item.x = x;
    item.y = y;
    item.z = z;
    const spd = isShotgun ? 1.8 + Math.random() * 1.2 : 2.5 + Math.random() * 1.9;
    item.vx = rightX * spd - fwdX * (0.4 + Math.random() * 0.85) + (Math.random() - 0.5) * 0.65;
    item.vy = (isShotgun ? 1.9 : 2.4) + Math.random() * 1.35;
    item.vz = rightZ * spd - fwdZ * (0.55 + Math.random() * 0.6) + (Math.random() - 0.5) * 0.45;
    item.rx = Math.random() * 6;
    item.ry = Math.random() * 6;
    item.rz = Math.random() * 6;
    item.vrx = (Math.random() - 0.5) * 28;
    item.vry = (Math.random() - 0.5) * 24;
    item.vrz = (Math.random() - 0.5) * 28;
    // Shotgun shells are slightly thicker & red; rifle casings are slim burnished brass
    item.sx = isShotgun ? 1.25 : 0.95;
    item.sy = isShotgun ? 1.12 : 1.0;
    item.sz = isShotgun ? 1.25 : 0.95;
    item.life = 9999;
    item.maxLife = 9999;
    item.hotColorHex = isShotgun ? 0xf2523e : 0xffe89c;
    item.coolColorHex = isShotgun ? 0x8f221e : 0x8a6d2e;
    this.casingMesh.setColorAt(idx, this.color.setHex(item.hotColorHex));
    if (this.casingMesh.instanceColor) this.casingMesh.instanceColor.needsUpdate = true;
  }

  spawnDroppedMagazine(x: number, y: number, z: number, weapon: WeaponId, yaw: number): void {
    const idx = this.magCursor;
    this.magCursor = (this.magCursor + 1) % this.magCap;
    const item = this.mags[idx];
    item.active = true;
    item.settled = false;
    item.x = x;
    item.y = y;
    item.z = z;
    const ejectAng = yaw + Math.PI * 0.45 + (Math.random() - 0.5) * 0.6;
    item.vx = Math.sin(ejectAng) * (0.9 + Math.random() * 0.7);
    item.vy = 0.6 + Math.random() * 0.5;
    item.vz = Math.cos(ejectAng) * (0.9 + Math.random() * 0.7);
    item.rx = Math.random() * 2;
    item.ry = yaw;
    item.rz = Math.random() * 2;
    item.vrx = (Math.random() - 0.5) * 14;
    item.vry = (Math.random() - 0.5) * 9;
    item.vrz = (Math.random() - 0.5) * 14;
    if (weapon === 'pistol') {
      item.sx = 0.75;
      item.sy = 0.78;
      item.sz = 0.72;
      this.magMesh.setColorAt(idx, this.color.setHex(0x2e3338));
    } else {
      item.sx = 1.05;
      item.sy = 1.25;
      item.sz = 1.1;
      this.magMesh.setColorAt(idx, this.color.setHex(0x3a4038));
    }
    item.life = 9999;
    item.maxLife = 9999;
    if (this.magMesh.instanceColor) this.magMesh.instanceColor.needsUpdate = true;
  }

  spawnShardBurst(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    count: number,
    colorHex: number,
    scaleMul = 1.0
  ): void {
    for (let i = 0; i < count; i++) {
      const idx = this.shardCursor;
      this.shardCursor = (this.shardCursor + 1) % this.shardCap;
      const item = this.shards[idx];
      item.active = true;
      item.settled = false;
      item.x = x + (Math.random() - 0.5) * 0.25;
      item.y = y + (Math.random() - 0.5) * 0.25;
      item.z = z + (Math.random() - 0.5) * 0.25;
      const spd = 2.4 + Math.random() * 5.2;
      item.vx = dirX * spd * 0.7 + (Math.random() - 0.5) * 4.5;
      item.vy = 1.6 + Math.random() * 3.8;
      item.vz = dirZ * spd * 0.7 + (Math.random() - 0.5) * 4.5;
      item.rx = Math.random() * 6;
      item.ry = Math.random() * 6;
      item.rz = Math.random() * 6;
      item.vrx = (Math.random() - 0.5) * 20;
      item.vry = (Math.random() - 0.5) * 20;
      item.vrz = (Math.random() - 0.5) * 20;
      const s = (0.7 + Math.random() * 0.9) * scaleMul;
      item.sx = s;
      item.sy = s * 0.65;
      item.sz = s * 1.15;
      item.maxLife = 2.6 + Math.random() * 1.6;
      item.life = item.maxLife;
      this.shardMesh.setColorAt(idx, this.color.setHex(colorHex));
    }
    if (this.shardMesh.instanceColor) this.shardMesh.instanceColor.needsUpdate = true;
  }

  spawnChipBurst(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    count: number,
    colorHex: number,
    speedMul = 1.0
  ): void {
    for (let i = 0; i < count; i++) {
      const idx = this.chipCursor;
      this.chipCursor = (this.chipCursor + 1) % this.chipCap;
      const item = this.chips[idx];
      item.active = true;
      item.settled = false;
      item.x = x;
      item.y = y;
      item.z = z;
      const spd = (2.0 + Math.random() * 4.5) * speedMul;
      item.vx = dirX * spd + (Math.random() - 0.5) * 3.8;
      item.vy = 1.0 + Math.random() * 3.0;
      item.vz = dirZ * spd + (Math.random() - 0.5) * 3.8;
      item.rx = Math.random() * 6;
      item.ry = Math.random() * 6;
      item.rz = Math.random() * 6;
      item.vrx = (Math.random() - 0.5) * 18;
      item.vry = (Math.random() - 0.5) * 18;
      item.vrz = (Math.random() - 0.5) * 18;
      const s = 0.65 + Math.random() * 0.85;
      item.sx = s;
      item.sy = s;
      item.sz = s;
      item.maxLife = 0.45 + Math.random() * 0.55;
      item.life = item.maxLife;
      this.chipMesh.setColorAt(idx, this.color.setHex(colorHex));
    }
    if (this.chipMesh.instanceColor) this.chipMesh.instanceColor.needsUpdate = true;
  }

  spawnSmoke(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    colorHex: number,
    maxLife = 1.1,
    grow = 0.65
  ): void {
    const idx = this.smokeCursor;
    this.smokeCursor = (this.smokeCursor + 1) % this.smokeCap;
    const item = this.smokes[idx];
    item.active = true;
    item.x = x;
    item.y = y;
    item.z = z;
    item.vx = vx;
    item.vy = vy;
    item.vz = vz;
    item.size = size;
    item.grow = grow;
    item.life = maxLife;
    item.maxLife = maxLife;
    this.smokeMesh.setColorAt(idx, this.color.setHex(colorHex));
    if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
  }

  spawnTracer(sx: number, sy: number, sz: number, ex: number, ey: number, ez: number, colorHex = 0xffe8a6): void {
    const idx = this.tracerCursor;
    this.tracerCursor = (this.tracerCursor + 1) % this.tracerCap;
    const dx = ex - sx;
    const dy = ey - sy;
    const dz = ez - sz;
    const horiz = Math.hypot(dx, dz);
    const len = Math.max(0.4, Math.hypot(horiz, dy));
    const invLen = 1 / len;
    const item = this.tracers[idx];
    item.active = true;
    item.sx = sx;
    item.sy = sy;
    item.sz = sz;
    item.dx = dx * invLen;
    item.dy = dy * invLen;
    item.dz = dz * invLen;
    item.totalDist = len;
    item.boltLen = Math.min(len, 1.95);
    item.traveled = Math.min(len, 0.85);
    item.speed = 115.0;
    item.yaw = Math.atan2(dx, dz);
    item.pitch = -Math.atan2(dy, Math.max(0.01, horiz));
    this.tracerMesh.setColorAt(idx, this.color.setHex(colorHex));
    if (this.tracerMesh.instanceColor) this.tracerMesh.instanceColor.needsUpdate = true;
  }

  launchCryoGrenade(sx: number, sy: number, sz: number, tx: number, tz: number): void {
    for (let i = 0; i < this.grenadeCap; i++) {
      const g = this.grenades[i];
      if (g.active) continue;
      const dist = Math.hypot(tx - sx, tz - sz);
      const flightTime = Math.max(0.32, Math.min(0.75, dist * 0.036));
      g.active = true;
      g.x = sx;
      g.y = sy;
      g.z = sz;
      g.vx = (tx - sx) / flightTime;
      g.vz = (tz - sz) / flightTime;
      g.vy = (0.15 - sy + 0.5 * 19.0 * flightTime * flightTime) / flightTime;
      g.targetX = tx;
      g.targetZ = tz;
      g.life = flightTime;
      break;
    }
  }

  spawnBlastRing(x: number, z: number, radius: number, colorHex = 0xff8a33, maxLife = 0.52): void {
    // Volumetric expanding dust & ember shockwave instead of a flat arcade ring
    const isWarmBlast = colorHex === 0xff8a33 || colorHex === 0xff5a28 || colorHex === 0xff4e24;
    if (isWarmBlast) {
      const count = Math.max(10, Math.min(18, Math.round(radius * 2.8)));
      for (let k = 0; k < count; k++) {
        const ang = (k / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
        const speed = radius * (2.2 + Math.random() * 0.9);
        this.spawnSmoke(
          x + Math.cos(ang) * 0.45,
          0.22 + Math.random() * 0.25,
          z + Math.sin(ang) * 0.45,
          Math.cos(ang) * speed,
          0.35 + Math.random() * 0.45,
          Math.sin(ang) * speed,
          0.42 + Math.random() * 0.28,
          k % 3 === 0 ? 0x9e8c78 : 0x45403a,
          Math.max(0.32, maxLife * 0.85),
          1.4
        );
      }
      return;
    }
    for (let i = 0; i < this.frostRings.length; i++) {
      const fr = this.frostRings[i];
      if (fr.active) continue;
      fr.active = true;
      fr.x = x;
      fr.z = z;
      fr.life = maxLife;
      fr.maxLife = maxLife;
      fr.maxRadius = radius;
      const mesh = this.frostRingMeshes[i];
      (mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
      mesh.visible = true;
      mesh.position.set(x, 0.05, z);
      break;
    }
  }

  spawnDustMound(x: number, z: number, scale = 1.0): void {
    const idx = this.dustMoundCursor;
    this.dustMoundCursor = (this.dustMoundCursor + 1) % this.dustMoundCap;
    const m = this.dustMounds[idx];
    m.active = true;
    m.x = x;
    m.z = z;
    m.ry = Math.random() * Math.PI * 2;
    m.baseScale = scale * (0.88 + Math.random() * 0.28);
    m.integrity = 1.0;
    m.cooldown = 0;

    this.dummy.position.set(m.x, 0.04, m.z);
    this.dummy.rotation.set(0, m.ry, 0);
    this.dummy.scale.set(m.baseScale, m.baseScale, m.baseScale);
    this.dummy.updateMatrix();
    this.dustMoundMesh.setMatrixAt(idx, this.dummy.matrix);
    this.dustMoundMesh.setColorAt(
      idx,
      this.color.setHex(idx % 2 === 0 ? 0x524e48 : 0x45423d)
    );
    this.dustMoundMesh.instanceMatrix.needsUpdate = true;
    if (this.dustMoundMesh.instanceColor) this.dustMoundMesh.instanceColor.needsUpdate = true;

    this.spawnSmoke(x, 0.16, z, (Math.random() - 0.5) * 0.3, 0.35, (Math.random() - 0.5) * 0.3, 0.38, 0x66625b, 0.8, 1.1);
  }

  disturbDustMounds(
    cx: number,
    cz: number,
    radius: number,
    dirX: number,
    dirZ: number,
    strength: number
  ): void {
    const rSq = radius * radius;
    const dLen = Math.hypot(dirX, dirZ);
    const hasDir = dLen > 0.01;
    const bdx = hasDir ? dirX / dLen : 0;
    const bdz = hasDir ? dirZ / dLen : 0;
    let dirty = false;

    for (let i = 0; i < this.dustMoundCap; i++) {
      const m = this.dustMounds[i];
      if (!m.active || m.cooldown > 0) continue;
      const dx = m.x - cx;
      const dz = m.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq > rSq) continue;

      const dist = Math.sqrt(dSq);
      const falloff = Math.max(0.28, 1 - dist / radius);
      const erosion = strength * falloff;
      m.integrity = Math.max(0, m.integrity - erosion);
      m.cooldown = strength >= 0.8 ? 0.04 : 0.14;

      const rx = dist > 0.05 ? dx / dist : (Math.random() - 0.5);
      const rz = dist > 0.05 ? dz / dist : (Math.random() - 0.5);
      const sx = hasDir ? bdx * 0.68 + rx * 0.32 : rx;
      const sz = hasDir ? bdz * 0.68 + rz * 0.32 : rz;

      const puffCount = Math.max(1, Math.min(4, Math.round(1 + erosion * 3.2)));
      for (let k = 0; k < puffCount; k++) {
        const spd = (1.1 + erosion * 2.4) * (0.7 + Math.random() * 0.6);
        this.spawnSmoke(
          m.x + (Math.random() - 0.5) * 0.35,
          0.12 + Math.random() * 0.14,
          m.z + (Math.random() - 0.5) * 0.35,
          sx * spd + (Math.random() - 0.5) * 0.9,
          0.35 + Math.random() * 0.55 + erosion * 0.4,
          sz * spd + (Math.random() - 0.5) * 0.9,
          0.26 + Math.random() * 0.22,
          k % 2 === 0 ? 0x6b665d : 0x545049,
          0.65 + Math.random() * 0.45,
          1.25
        );
      }
      this.spawnChipBurst(
        m.x,
        0.1,
        m.z,
        sx,
        sz,
        Math.max(3, Math.min(10, Math.round(3 + erosion * 7))),
        0x5a564f,
        0.65 + erosion * 0.75
      );

      if (m.integrity <= 0.08) {
        m.active = false;
        m.integrity = 0;
        this.dummy.position.set(0, -50, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.dustMoundMesh.setMatrixAt(i, this.dummy.matrix);
      } else {
        const scXZ = m.baseScale * (0.35 + 0.65 * m.integrity);
        const scY = m.baseScale * (0.18 + 0.82 * m.integrity);
        this.dummy.position.set(m.x, 0.03 * m.integrity, m.z);
        this.dummy.rotation.set(0, m.ry, 0);
        this.dummy.scale.set(scXZ, scY, scXZ);
        this.dummy.updateMatrix();
        this.dustMoundMesh.setMatrixAt(i, this.dummy.matrix);
      }
      dirty = true;
    }

    if (dirty) this.dustMoundMesh.instanceMatrix.needsUpdate = true;
  }

  applyBlastImpulse(cx: number, cz: number, radius: number, force: number): void {
    this.disturbDustMounds(cx, cz, radius * 0.9, 0, 0, Math.max(0.45, force * 0.14));
    const rSq = radius * radius;
    const kickPool = (list: PhysItem[], liftMul: number): void => {
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        if (!p.active) continue;
        const dx = p.x - cx;
        const dz = p.z - cz;
        const dSq = dx * dx + dz * dz;
        if (dSq > rSq) continue;
        const dist = Math.sqrt(dSq);
        const falloff = Math.max(0.2, 1 - dist / radius);
        const nx = dist > 0.05 ? dx / dist : Math.cos(i * 1.7);
        const nz = dist > 0.05 ? dz / dist : Math.sin(i * 1.7);
        const spd = force * falloff * (0.75 + Math.random() * 0.55);
        p.settled = false;
        p.vx += nx * spd + (Math.random() - 0.5) * 1.4;
        p.vz += nz * spd + (Math.random() - 0.5) * 1.4;
        p.vy = Math.max(p.vy, (1.8 + force * 0.42 * falloff) * liftMul);
        p.vrx = (Math.random() - 0.5) * 20;
        p.vry = (Math.random() - 0.5) * 18;
        p.vrz = (Math.random() - 0.5) * 20;
      }
    };
    kickPool(this.casings, 0.9);
    kickPool(this.mags, 0.8);
    kickPool(this.carDebris, 0.72);
    kickPool(this.scraps, 1.15);
  }

  spawnGrenadeExplosion(x: number, z: number, radius: number): void {
    this.triggerPointLight(x, 1.8, z, 0xffaa42, 16.0, 0.40);
    this.spawnExplosionScorchRing(x, z, radius * 0.85);
    this.spawnBlastRing(x, z, radius * 1.15, 0xff8a33, 0.56);
    this.applyBlastImpulse(x, z, radius * 1.65, 9.2);

    // Layered fireball (white-hot core -> bright orange -> deep red)
    for (let k = 0; k < 18; k++) {
      const ang = (k / 18) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
      const spd = 2.0 + Math.random() * 4.4;
      const isCore = k < 5;
      this.spawnFlame(
        x + Math.cos(ang) * (isCore ? 0.2 : 0.5),
        0.38 + Math.random() * 0.55,
        z + Math.sin(ang) * (isCore ? 0.2 : 0.5),
        Math.cos(ang) * spd,
        (isCore ? 2.4 : 1.5) + Math.random() * 2.8,
        Math.sin(ang) * spd,
        (isCore ? 0.68 : 0.46) + Math.random() * 0.42,
        isCore ? 0xfff0a0 : FLAME_COLORS[k % FLAME_COLORS.length],
        0.30 + Math.random() * 0.24
      );
    }

    // Billowing dark smoke column & dust plume
    for (let k = 0; k < 15; k++) {
      const ang = (k / 15) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const spd = 1.6 + Math.random() * 3.0;
      this.spawnSmoke(
        x + Math.cos(ang) * 0.55,
        0.45 + Math.random() * 0.45,
        z + Math.sin(ang) * 0.55,
        Math.cos(ang) * spd,
        1.2 + Math.random() * 1.8,
        Math.sin(ang) * spd,
        0.62 + Math.random() * 0.48,
        SMOKE_EXPLOSION_COLORS[k % SMOKE_EXPLOSION_COLORS.length],
        1.35 + Math.random() * 0.65,
        1.5
      );
    }

    // Tumbling physical shrapnel & charred stone debris chunks
    for (let k = 0; k < 7; k++) {
      const ang = (k / 7) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const spd = 3.8 + Math.random() * 4.5;
      this.spawnCarPart(
        x + Math.cos(ang) * 0.35,
        0.45 + Math.random() * 0.3,
        z + Math.sin(ang) * 0.35,
        Math.cos(ang) * spd,
        3.2 + Math.random() * 3.0,
        Math.sin(ang) * spd,
        0.14 + Math.random() * 0.16,
        0.07 + Math.random() * 0.06,
        0.12 + Math.random() * 0.14,
        CHARRED_DEBRIS_COLORS[k % CHARRED_DEBRIS_COLORS.length]
      );
    }

    this.spawnChipBurst(x, 0.5, z, 0, 1, 20, 0xffca62, 1.75);
    this.spawnShardBurst(x, 0.5, z, 0, 0, 14, 0x3b3f44, 1.3);
  }

  spawnCarExplosion(x: number, z: number, radius: number): void {
    this.triggerPointLight(x, 2.2, z, 0xffaa44, 18.0, 0.48);
    this.spawnExplosionScorchRing(x, z, radius * 0.78);
    this.spawnBlastRing(x, z, radius, 0xff8a33, 0.62);
    this.applyBlastImpulse(x, z, radius * 1.5, 9.8);

    for (let k = 0; k < 20; k++) {
      const ang = (k / 20) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
      const spd = 2.4 + Math.random() * 4.2;
      this.spawnFlame(
        x + Math.cos(ang) * 0.45,
        0.75 + Math.random() * 0.5,
        z + Math.sin(ang) * 0.45,
        Math.cos(ang) * spd,
        1.6 + Math.random() * 3.4,
        Math.sin(ang) * spd,
        0.45 + Math.random() * 0.43,
        FLAME_COLORS[k % FLAME_COLORS.length],
        0.32 + Math.random() * 0.26
      );
    }

    for (let k = 0; k < 16; k++) {
      const ang = (k / 16) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const spd = 1.8 + Math.random() * 2.7;
      this.spawnSmoke(
        x + Math.cos(ang) * 0.55,
        0.65 + Math.random() * 0.45,
        z + Math.sin(ang) * 0.55,
        Math.cos(ang) * spd,
        1.1 + Math.random() * 1.6,
        Math.sin(ang) * spd,
        0.65 + Math.random() * 0.5,
        SMOKE_EXPLOSION_COLORS[k % SMOKE_EXPLOSION_COLORS.length],
        1.35 + Math.random() * 0.6,
        1.45
      );
    }

    for (let k = 0; k < 9; k++) {
      const ang = (k / 9) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const spd = 4.2 + Math.random() * 4.6;
      this.spawnCarPart(
        x + Math.cos(ang) * 0.5,
        0.95 + Math.random() * 0.4,
        z + Math.sin(ang) * 0.5,
        Math.cos(ang) * spd,
        3.4 + Math.random() * 3.4,
        Math.sin(ang) * spd,
        0.22 + Math.random() * 0.32,
        0.07 + Math.random() * 0.06,
        0.18 + Math.random() * 0.22,
        CHARRED_DEBRIS_COLORS[k % CHARRED_DEBRIS_COLORS.length]
      );
    }

    this.spawnChipBurst(x, 0.95, z, 0, 0, 16, 0xffc048, 1.85);
    this.spawnShardBurst(x, 0.95, z, 0, 0, 12, 0x26292d, 1.15);
  }

  private readonly glintFlashColor = new THREE.Color(0xfff8dc);
  private readonly glintBaseColor = new THREE.Color();

  private stepPhysPool(
    list: PhysItem[],
    mesh: THREE.InstancedMesh,
    dt: number,
    settleRx = Math.PI * 0.5
  ): void {
    let dirty = false;
    let colorDirty = false;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (!p.active) continue;
      if (p.fadeOut) {
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          this.dummy.position.set(0, -50, 0);
          this.dummy.scale.set(0, 0, 0);
          this.dummy.updateMatrix();
          mesh.setMatrixAt(i, this.dummy.matrix);
          dirty = true;
          continue;
        }
      }
      if (!p.settled) {
        // Air drag + gravity
        const airDrag = Math.max(0, 1 - dt * 0.55);
        p.vx *= airDrag;
        p.vz *= airDrag;
        p.vy -= 19.2 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.rx += p.vrx * dt;
        p.ry += p.vry * dt;
        p.rz += p.vrz * dt;
        if (p.y <= p.floorY) {
          p.y = p.floorY;
          const horizSpd = Math.hypot(p.vx, p.vz);
          if (Math.abs(p.vy) > 0.72) {
            p.vy = -p.vy * p.bounce;
            p.vx *= 0.72;
            p.vz *= 0.72;
            p.vrx *= 0.58;
            p.vry *= 0.65;
            p.vrz *= 0.58;
          } else if (horizSpd > 0.28) {
            // Slide & skid across cobblestones before coming to rest
            p.vy = 0;
            const skid = Math.max(0, 1 - dt * 6.5);
            p.vx *= skid;
            p.vz *= skid;
            p.vrx *= skid;
            p.vry *= skid;
            p.vrz *= skid;
          } else {
            p.settled = true;
            p.vx = 0;
            p.vy = 0;
            p.vz = 0;
            p.rx = settleRx;
            p.rz = 0;
            if (p.coolColorHex !== undefined) {
              mesh.setColorAt(i, this.color.setHex(p.coolColorHex));
              colorDirty = true;
            }
          }
        }
        // Subtle metallic specular glint while spinning in mid-air
        if (!p.settled && p.hotColorHex !== undefined) {
          const glint = Math.pow(Math.abs(Math.sin(p.rx * 1.8 + p.ry)), 3);
          this.glintBaseColor.setHex(p.hotColorHex).lerp(this.glintFlashColor, glint * 0.62);
          mesh.setColorAt(i, this.glintBaseColor);
          colorDirty = true;
        }
        dirty = true;
      } else if (!p.fadeOut) {
        continue;
      } else {
        dirty = true;
      }

      const fadeScale = p.fadeOut ? Math.min(1, p.life / 0.4) : 1;
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(p.rx, p.ry, p.rz);
      this.dummy.scale.set(p.sx * fadeScale, p.sy * fadeScale, p.sz * fadeScale);
      this.dummy.updateMatrix();
      mesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (dirty) mesh.instanceMatrix.needsUpdate = true;
    if (colorDirty && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  update(
    dt: number,
    onCryoDetonate: (x: number, z: number, radius: number) => void
  ): void {
    // Muzzle / blast pooled point light
    if (this.muzzleLightTimer > 0) {
      this.muzzleLightTimer = Math.max(0, this.muzzleLightTimer - dt);
      const t = this.muzzleLightTimer / Math.max(0.001, this.muzzleLightMax);
      this.muzzleLight.intensity = this.muzzleLightBaseIntensity * t;
      if (this.muzzleLightTimer <= 0) {
        this.muzzleLight.intensity = 0;
      }
    }

    this.stepPhysPool(this.casings, this.casingMesh, dt);
    this.stepPhysPool(this.mags, this.magMesh, dt);
    this.stepPhysPool(this.shards, this.shardMesh, dt);
    this.stepPhysPool(this.chips, this.chipMesh, dt);
    this.stepPhysPool(this.carDebris, this.carDebrisMesh, dt, 0);
    this.stepPhysPool(this.scraps, this.scrapMesh, dt, 0);

    // Ground blood pixels: settle after splatter delay, persist ~60s, then shrink away
    let bloodDirty = false;
    for (let i = 0; i < this.bloodDecalCap; i++) {
      const bd = this.bloodDecals[i];
      if (!bd.active) continue;
      if (!bd.settled) {
        bd.delay -= dt;
        if (bd.delay <= 0) {
          bd.settled = true;
          this.pendingBloodCount = Math.max(0, this.pendingBloodCount - 1);
          this.dummy.position.set(bd.x, bd.y, bd.z);
          this.dummy.rotation.set(0, bd.ry, 0);
          this.dummy.scale.set(bd.sx, 1, bd.sz);
          this.dummy.updateMatrix();
          this.bloodDecalMesh.setMatrixAt(i, this.dummy.matrix);
          bloodDirty = true;
        }
        continue;
      }
      bd.life -= dt;
      if (bd.life <= 0) {
        bd.active = false;
        this.dummy.position.set(0, -50, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.bloodDecalMesh.setMatrixAt(i, this.dummy.matrix);
        bloodDirty = true;
      } else if (bd.life < 6.0) {
        const fade = bd.life / 6.0;
        this.dummy.position.set(bd.x, bd.y, bd.z);
        this.dummy.rotation.set(0, bd.ry, 0);
        this.dummy.scale.set(bd.sx * fade, 1, bd.sz * fade);
        this.dummy.updateMatrix();
        this.bloodDecalMesh.setMatrixAt(i, this.dummy.matrix);
        bloodDirty = true;
      }
    }
    if (bloodDirty) this.bloodDecalMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.dustMoundCap; i++) {
      const m = this.dustMounds[i];
      if (m.active && m.cooldown > 0) {
        m.cooldown = Math.max(0, m.cooldown - dt);
      }
    }

    // Flickering Fire Flames
    let flameDirty = false;
    for (let i = 0; i < this.flameCap; i++) {
      const f = this.flames[i];
      if (!f.active) continue;
      f.life -= dt;
      if (f.life <= 0) {
        f.active = false;
        this.dummy.position.set(0, -50, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.flameMesh.setMatrixAt(i, this.dummy.matrix);
        flameDirty = true;
        continue;
      }
      f.vy += 1.6 * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.z += f.vz * dt;
      const prog = 1 - f.life / f.maxLife;
      const scale = f.size * (1 - prog * 0.75) * Math.min(1, (1 - prog) * 3.5);
      this.dummy.position.set(f.x, f.y, f.z);
      this.dummy.rotation.set(prog * 3.0, prog * 4.2, prog * 1.5);
      this.dummy.scale.set(scale, scale * 1.35, scale);
      this.dummy.updateMatrix();
      this.flameMesh.setMatrixAt(i, this.dummy.matrix);
      flameDirty = true;
    }
    if (flameDirty) this.flameMesh.instanceMatrix.needsUpdate = true;

    // Smoke, Concrete Dust & Cold Breath
    let smokeDirty = false;
    for (let i = 0; i < this.smokeCap; i++) {
      const s = this.smokes[i];
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        this.dummy.position.set(0, -50, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
        smokeDirty = true;
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.vx *= Math.max(0, 1 - dt * 1.4);
      s.vz *= Math.max(0, 1 - dt * 1.4);
      const prog = 1 - s.life / s.maxLife;
      const scale = s.size * (1 + prog * s.grow) * Math.min(1, s.life * 3.5);
      this.dummy.position.set(s.x, s.y, s.z);
      this.dummy.rotation.set(prog * 1.5, prog * 2.0, 0);
      this.dummy.scale.set(scale, scale * 0.85, scale);
      this.dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
      smokeDirty = true;
    }
    if (smokeDirty) this.smokeMesh.instanceMatrix.needsUpdate = true;

    // Flying Ballistic Tracers (short fast projectile bolt from muzzle to impact)
    let tracerDirty = false;
    this.dummy.rotation.order = 'YXZ';
    for (let i = 0; i < this.tracerCap; i++) {
      const tr = this.tracers[i];
      if (!tr.active) continue;
      tr.traveled += tr.speed * dt;
      const head = Math.min(tr.totalDist, tr.traveled);
      const tail = Math.max(0, tr.traveled - tr.boltLen);
      const segLen = head - tail;
      if (tail >= tr.totalDist || segLen <= 0.04) {
        tr.active = false;
        this.dummy.position.set(0, -50, 0);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.tracerMesh.setMatrixAt(i, this.dummy.matrix);
        tracerDirty = true;
        continue;
      }
      const mid = (head + tail) * 0.5;
      this.dummy.position.set(
        tr.sx + tr.dx * mid,
        tr.sy + tr.dy * mid,
        tr.sz + tr.dz * mid
      );
      this.dummy.rotation.set(tr.pitch, tr.yaw, 0);
      this.dummy.scale.set(1, 1, segLen);
      this.dummy.updateMatrix();
      this.tracerMesh.setMatrixAt(i, this.dummy.matrix);
      tracerDirty = true;
    }
    this.dummy.rotation.order = 'XYZ';
    if (tracerDirty) this.tracerMesh.instanceMatrix.needsUpdate = true;

    // Cryo Grenades
    let grenDirty = false;
    for (let i = 0; i < this.grenadeCap; i++) {
      const g = this.grenades[i];
      if (!g.active) continue;
      g.life -= dt;
      g.vy -= 19.0 * dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.z += g.vz * dt;
      grenDirty = true;

      if (g.life <= 0 || g.y <= 0.1) {
        g.active = false;
        this.dummy.position.set(0, -50, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.grenadeMesh.setMatrixAt(i, this.dummy.matrix);
        this.targetRingMesh.setMatrixAt(i, this.dummy.matrix);

        const blastR = 5.2;
        this.spawnGrenadeExplosion(g.targetX, g.targetZ, blastR);
        onCryoDetonate(g.targetX, g.targetZ, blastR);
      } else {
        this.dummy.position.set(g.x, g.y, g.z);
        this.dummy.rotation.set(g.life * 10, g.life * 8, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.grenadeMesh.setMatrixAt(i, this.dummy.matrix);

        // Hide flat arcade target ring; emit physical smoke trail instead
        this.dummy.position.set(0, -50, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.targetRingMesh.setMatrixAt(i, this.dummy.matrix);

        if (Math.random() < dt * 24) {
          this.spawnSmoke(g.x, g.y, g.z, (Math.random() - 0.5) * 0.25, 0.35, (Math.random() - 0.5) * 0.25, 0.14, 0xbec6cc, 0.42, 0.85);
        }
      }
    }
    if (grenDirty) {
      this.grenadeMesh.instanceMatrix.needsUpdate = true;
      this.targetRingMesh.instanceMatrix.needsUpdate = true;
    }

    // Blast Rings (cryo + car explosions)
    for (let i = 0; i < this.frostRings.length; i++) {
      const fr = this.frostRings[i];
      if (!fr.active) continue;
      fr.life -= dt;
      const mesh = this.frostRingMeshes[i];
      const mat = mesh.material as THREE.MeshBasicMaterial;
      if (fr.life <= 0) {
        fr.active = false;
        mesh.visible = false;
        continue;
      }
      const prog = 1 - fr.life / fr.maxLife;
      const sc = 0.6 + prog * fr.maxRadius;
      mesh.scale.set(sc, 1, sc);
      mat.opacity = (1 - prog) * 0.72;
    }

    // Turn off unused pooled fire lights for this frame
    for (let i = this.fireLightUsedThisFrame; i < this.fireLights.length; i++) {
      this.fireLights[i].intensity = 0;
      this.fireLights[i].position.set(0, -30, 0);
    }
    this.fireLightUsedThisFrame = 0;
  }

  setWeatherAtmosphere(atmosphere: AtmosphereId, isHub: boolean): void {
    this.weatherAtmosphere = atmosphere;
    if (isHub || atmosphere === 'overcast' || atmosphere === 'monochrome' || atmosphere === 'heavy_fog') {
      this.weatherActive = false;
      this.weatherActiveCount = 0;
      this.weatherMesh.visible = false;
      this.weatherMesh.count = 0;
      return;
    }

    let count = 0;
    let opacity = 0.5;
    if (atmosphere === 'night_rain') {
      count = this.weatherCap;
      opacity = 0.26;
    } else if (atmosphere === 'snow') {
      count = 72;
      opacity = 0.78;
    } else if (atmosphere === 'autumn') {
      count = 64;
      opacity = 0.86;
    } else if (atmosphere === 'heatwave') {
      count = 56;
      opacity = 0.34;
    } else if (atmosphere === 'heavy_fog') {
      count = 44;
      opacity = 0.15;
    }

    this.weatherMat.opacity = opacity;
    const autumnPalette = [0xc86428, 0xd89432, 0xa84828, 0xb8742a];
    const maxY = atmosphere === 'heatwave' ? 7.5 : atmosphere === 'heavy_fog' ? 3.8 : 14.0;
    const minY = atmosphere === 'heavy_fog' ? 0.45 : 0.2;

    for (let i = 0; i < count; i++) {
      const it = this.weatherItems[i];
      it.x = this.weatherCenterX + (Math.random() - 0.5) * 44;
      it.z = this.weatherCenterZ + (Math.random() - 0.5) * 36;
      it.y = minY + Math.random() * (maxY - minY);
      it.phase = Math.random() * Math.PI * 2;

      if (atmosphere === 'night_rain') {
        it.vx = -2.8;
        it.vy = -21.0 - Math.random() * 5.0;
        it.vz = 1.9;
        it.sx = 0.014;
        it.sy = 0.95;
        it.sz = 0.014;
        it.rx = 0.11;
        it.ry = 0;
        it.rz = -0.16;
        this.color.setHex(i % 2 === 0 ? 0xa8c8e8 : 0x7ca2c8);
      } else if (atmosphere === 'snow') {
        it.vx = (Math.random() - 0.35) * 1.1;
        it.vy = -2.2 - Math.random() * 0.9;
        it.vz = (Math.random() - 0.5) * 0.9;
        it.sx = 0.095;
        it.sy = 0.095;
        it.sz = 0.095;
        it.rx = Math.random() * Math.PI;
        it.ry = Math.random() * Math.PI;
        it.rz = Math.random() * Math.PI;
        this.color.setHex(i % 2 === 0 ? 0xeaf2fa : 0xdbe8f5);
      } else if (atmosphere === 'autumn') {
        it.vx = 1.4 + (Math.random() - 0.3) * 1.1;
        it.vy = -1.6 - Math.random() * 0.7;
        it.vz = 0.5 + (Math.random() - 0.5) * 0.8;
        it.sx = 0.2;
        it.sy = 0.03;
        it.sz = 0.16;
        it.rx = Math.random() * Math.PI;
        it.ry = Math.random() * Math.PI;
        it.rz = Math.random() * Math.PI;
        this.color.setHex(autumnPalette[i % autumnPalette.length]);
      } else if (atmosphere === 'heatwave') {
        it.vx = 0.5 + (Math.random() - 0.5) * 0.7;
        it.vy = (Math.random() - 0.45) * 0.45;
        it.vz = (Math.random() - 0.5) * 0.6;
        it.sx = 0.08;
        it.sy = 0.08;
        it.sz = 0.08;
        it.rx = 0;
        it.ry = 0;
        it.rz = 0;
        this.color.setHex(i % 2 === 0 ? 0xf2d9a8 : 0xe0be88);
      } else {
        it.vx = 0.8 + Math.random() * 0.5;
        it.vy = (Math.random() - 0.5) * 0.12;
        it.vz = (Math.random() - 0.5) * 0.35;
        it.sx = 2.6 + Math.random() * 1.4;
        it.sy = 0.75 + Math.random() * 0.45;
        it.sz = 2.0 + Math.random() * 1.2;
        it.rx = 0;
        it.ry = Math.random() * Math.PI;
        it.rz = 0;
        this.color.setHex(i % 2 === 0 ? 0x9aa4aa : 0xaeb8be);
      }

      this.dummy.position.set(it.x, it.y, it.z);
      this.dummy.rotation.set(it.rx, it.ry, it.rz);
      this.dummy.scale.set(it.sx, it.sy, it.sz);
      this.dummy.updateMatrix();
      this.weatherMesh.setMatrixAt(i, this.dummy.matrix);
      this.weatherMesh.setColorAt(i, this.color);
    }

    this.weatherActive = count > 0;
    this.weatherActiveCount = count;
    this.weatherMesh.count = count;
    this.weatherMesh.visible = count > 0;
    this.weatherMesh.instanceMatrix.needsUpdate = true;
    if (this.weatherMesh.instanceColor) this.weatherMesh.instanceColor.needsUpdate = true;
  }

  updateWeather(dt: number, centerX: number, centerZ: number): void {
    this.weatherCenterX = centerX;
    this.weatherCenterZ = centerZ;
    if (!this.weatherActive || this.weatherActiveCount <= 0) return;

    this.weatherTime += dt;
    const atmo = this.weatherAtmosphere;
    const maxY = atmo === 'heatwave' ? 7.5 : atmo === 'heavy_fog' ? 3.8 : 14.0;
    const minY = atmo === 'heavy_fog' ? 0.45 : 0.1;
    const spanY = maxY - minY;

    for (let i = 0; i < this.weatherActiveCount; i++) {
      const it = this.weatherItems[i];
      let swayX = 0;
      let swayZ = 0;
      if (atmo === 'autumn') {
        swayX = Math.sin(this.weatherTime * 2.4 + it.phase) * 0.9;
        swayZ = Math.cos(this.weatherTime * 2.0 + it.phase) * 0.75;
        it.rx += dt * 1.8;
        it.ry += dt * 2.4;
      } else if (atmo === 'snow') {
        swayX = Math.sin(this.weatherTime * 1.5 + it.phase) * 0.45;
        swayZ = Math.cos(this.weatherTime * 1.2 + it.phase) * 0.35;
      } else if (atmo === 'heatwave') {
        swayX = Math.sin(this.weatherTime * 0.9 + it.phase) * 0.25;
        swayZ = Math.cos(this.weatherTime * 0.8 + it.phase) * 0.25;
      }

      it.x += (it.vx + swayX) * dt;
      it.y += it.vy * dt;
      it.z += (it.vz + swayZ) * dt;

      const relX = it.x - centerX;
      if (relX > 22) it.x -= 44;
      else if (relX < -22) it.x += 44;

      const relZ = it.z - centerZ;
      if (relZ > 18) it.z -= 36;
      else if (relZ < -18) it.z += 36;

      if (it.y < minY) it.y += spanY;
      else if (it.y > maxY) it.y -= spanY;

      this.dummy.position.set(it.x, it.y, it.z);
      this.dummy.rotation.set(it.rx, it.ry, it.rz);
      this.dummy.scale.set(it.sx, it.sy, it.sz);
      this.dummy.updateMatrix();
      this.weatherMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.weatherMesh.instanceMatrix.needsUpdate = true;
  }

  getActiveCount(): number {
    let count = 0;
    for (let i = 0; i < this.casings.length; i++) if (this.casings[i].active) count++;
    for (let i = 0; i < this.mags.length; i++) if (this.mags[i].active) count++;
    for (let i = 0; i < this.shards.length; i++) if (this.shards[i].active) count++;
    for (let i = 0; i < this.chips.length; i++) if (this.chips[i].active) count++;
    for (let i = 0; i < this.carDebris.length; i++) if (this.carDebris[i].active) count++;
    for (let i = 0; i < this.scraps.length; i++) if (this.scraps[i].active) count++;
    for (let i = 0; i < this.smokes.length; i++) if (this.smokes[i].active) count++;
    for (let i = 0; i < this.flames.length; i++) if (this.flames[i].active) count++;
    return count;
  }

  dispose(): void {
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
  }
}
