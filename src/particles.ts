import * as THREE from 'three';
import { WeaponId } from './types';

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
  x: number;
  y: number;
  z: number;
  yaw: number;
  len: number;
  life: number;
  maxLife: number;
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

export class FxPoolManager {
  readonly group = new THREE.Group();
  readonly muzzleLight: THREE.PointLight;
  private muzzleLightTimer = 0;
  private muzzleLightMax = 0.08;
  private muzzleLightBaseIntensity = 4.5;

  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();

  // Persistent Ring Buffers (casings + dropped empty magazines)
  private readonly casingCap = 260;
  private readonly casings: PhysItem[] = [];
  private casingCursor = 0;
  private readonly casingMesh: THREE.InstancedMesh;

  private readonly magCap = 80;
  private readonly mags: PhysItem[] = [];
  private magCursor = 0;
  private readonly magMesh: THREE.InstancedMesh;

  // Ephemeral Shards (brittle armor plates & cryo ice shards)
  private readonly shardCap = 320;
  private readonly shards: PhysItem[] = [];
  private shardCursor = 0;
  private readonly shardMesh: THREE.InstancedMesh;

  // Ephemeral Impact Chips (sparks, wood chips, foliage leaves, flesh hits)
  private readonly chipCap = 420;
  private readonly chips: PhysItem[] = [];
  private chipCursor = 0;
  private readonly chipMesh: THREE.InstancedMesh;

  // Smoke, Cold Breath & Frost Mist
  private readonly smokeCap = 260;
  private readonly smokes: SmokeItem[] = [];
  private smokeCursor = 0;
  private readonly smokeMesh: THREE.InstancedMesh;

  // Bullet Tracers
  private readonly tracerCap = 32;
  private readonly tracers: TracerItem[] = [];
  private tracerCursor = 0;
  private readonly tracerMesh: THREE.InstancedMesh;

  // Cryo Grenades & Frost Blast Rings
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
      new THREE.CylinderGeometry(0.025, 0.025, 0.1, 5),
      new THREE.MeshLambertMaterial({ color: 0xffffff }),
      this.casingCap,
      0xcfb15c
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

    // Tracers
    for (let i = 0; i < this.tracerCap; i++) {
      this.tracers.push({ active: false, x: 0, y: -50, z: 0, yaw: 0, len: 1, life: 0, maxLife: 0.08 });
    }
    this.tracerMesh = makeHiddenMesh(
      new THREE.BoxGeometry(0.045, 0.045, 1.0),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      this.tracerCap,
      0xffe7a3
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
      0x7ad6f2
    );
    const ringGeo = new THREE.RingGeometry(0.86, 1.0, 20);
    ringGeo.rotateX(-Math.PI * 0.5);
    this.targetRingMesh = makeHiddenMesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.45,
        depthWrite: false
      }),
      this.grenadeCap,
      0x86d2e8
    );

    // Frost Blast Rings
    for (let i = 0; i < 6; i++) {
      const frGeo = new THREE.RingGeometry(0.75, 1.0, 24);
      frGeo.rotateX(-Math.PI * 0.5);
      const frMat = new THREE.MeshBasicMaterial({
        color: 0xa2e5f7,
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
    for (let i = 0; i < this.smokeCap; i++) {
      this.smokes[i].active = false;
      this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = 0; i < this.grenadeCap; i++) {
      this.grenades[i].active = false;
      this.grenadeMesh.setMatrixAt(i, this.dummy.matrix);
      this.targetRingMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.casingMesh.instanceMatrix.needsUpdate = true;
    this.magMesh.instanceMatrix.needsUpdate = true;
    this.shardMesh.instanceMatrix.needsUpdate = true;
    this.chipMesh.instanceMatrix.needsUpdate = true;
    this.smokeMesh.instanceMatrix.needsUpdate = true;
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

  spawnShellCasing(x: number, y: number, z: number, rightX: number, rightZ: number, fwdX: number, fwdZ: number): void {
    const idx = this.casingCursor;
    this.casingCursor = (this.casingCursor + 1) % this.casingCap;
    const item = this.casings[idx];
    item.active = true;
    item.settled = false;
    item.x = x;
    item.y = y;
    item.z = z;
    const spd = 2.4 + Math.random() * 1.4;
    item.vx = rightX * spd - fwdX * (0.8 + Math.random() * 0.7) + (Math.random() - 0.5) * 0.5;
    item.vy = 2.2 + Math.random() * 1.2;
    item.vz = rightZ * spd - fwdZ * (0.8 + Math.random() * 0.7) + (Math.random() - 0.5) * 0.5;
    item.rx = Math.random() * 6;
    item.ry = Math.random() * 6;
    item.rz = Math.random() * 6;
    item.vrx = (Math.random() - 0.5) * 26;
    item.vry = (Math.random() - 0.5) * 22;
    item.vrz = (Math.random() - 0.5) * 26;
    item.sx = 1;
    item.sy = 1;
    item.sz = 1;
    item.life = 9999;
    item.maxLife = 9999;
    this.casingMesh.setColorAt(idx, this.color.setHex(0xd4b55b));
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
    const dz = ez - sz;
    const len = Math.max(0.5, Math.hypot(dx, dz));
    const item = this.tracers[idx];
    item.active = true;
    item.x = (sx + ex) * 0.5;
    item.y = (sy + ey) * 0.5;
    item.z = (sz + ez) * 0.5;
    item.yaw = Math.atan2(dx, dz);
    item.len = len;
    item.maxLife = 0.055;
    item.life = item.maxLife;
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

  private spawnFrostRing(x: number, z: number, radius: number): void {
    for (let i = 0; i < this.frostRings.length; i++) {
      const fr = this.frostRings[i];
      if (fr.active) continue;
      fr.active = true;
      fr.x = x;
      fr.z = z;
      fr.life = 0.52;
      fr.maxLife = 0.52;
      fr.maxRadius = radius;
      this.frostRingMeshes[i].visible = true;
      this.frostRingMeshes[i].position.set(x, 0.05, z);
      break;
    }
  }

  private stepPhysPool(list: PhysItem[], mesh: THREE.InstancedMesh, dt: number): void {
    let dirty = false;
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
        p.vy -= 18.0 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.rx += p.vrx * dt;
        p.ry += p.vry * dt;
        p.rz += p.vrz * dt;
        if (p.y <= p.floorY) {
          p.y = p.floorY;
          if (Math.abs(p.vy) > 0.85) {
            p.vy = -p.vy * p.bounce;
            p.vx *= 0.55;
            p.vz *= 0.55;
            p.vrx *= 0.45;
            p.vrz *= 0.45;
          } else {
            p.settled = true;
            p.vx = 0;
            p.vy = 0;
            p.vz = 0;
            p.rx = Math.PI * 0.5;
            p.rz = 0;
          }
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

    // Smoke & Cold Breath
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

    // Tracers
    let tracerDirty = false;
    for (let i = 0; i < this.tracerCap; i++) {
      const tr = this.tracers[i];
      if (!tr.active) continue;
      tr.life -= dt;
      if (tr.life <= 0) {
        tr.active = false;
        this.dummy.position.set(0, -50, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.tracerMesh.setMatrixAt(i, this.dummy.matrix);
        tracerDirty = true;
        continue;
      }
      const w = tr.life / tr.maxLife;
      this.dummy.position.set(tr.x, tr.y, tr.z);
      this.dummy.rotation.set(0, tr.yaw, 0);
      this.dummy.scale.set(w, w, tr.len);
      this.dummy.updateMatrix();
      this.tracerMesh.setMatrixAt(i, this.dummy.matrix);
      tracerDirty = true;
    }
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

        // Detonate cryo cloud + frost ring
        const blastR = 5.5;
        this.spawnFrostRing(g.targetX, g.targetZ, blastR);
        this.triggerPointLight(g.targetX, 1.3, g.targetZ, 0x8ae4ff, 7.0, 0.24);
        this.spawnShardBurst(g.targetX, 0.5, g.targetZ, 0, 0, 18, 0xa8ecff, 1.25);
        for (let k = 0; k < 14; k++) {
          const ang = (k / 14) * Math.PI * 2;
          const spd = 2.5 + Math.random() * 3.8;
          this.spawnSmoke(
            g.targetX + Math.cos(ang) * 0.6,
            0.35,
            g.targetZ + Math.sin(ang) * 0.6,
            Math.cos(ang) * spd,
            0.8 + Math.random() * 1.1,
            Math.sin(ang) * spd,
            0.75 + Math.random() * 0.4,
            0xbceeff,
            1.35,
            1.5
          );
        }
        onCryoDetonate(g.targetX, g.targetZ, blastR);
      } else {
        this.dummy.position.set(g.x, g.y, g.z);
        this.dummy.rotation.set(g.life * 10, g.life * 8, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.grenadeMesh.setMatrixAt(i, this.dummy.matrix);

        const pulse = 0.8 + Math.sin(g.life * 22) * 0.14;
        this.dummy.position.set(g.targetX, 0.04, g.targetZ);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(5.5 * pulse, 1, 5.5 * pulse);
        this.dummy.updateMatrix();
        this.targetRingMesh.setMatrixAt(i, this.dummy.matrix);
      }
    }
    if (grenDirty) {
      this.grenadeMesh.instanceMatrix.needsUpdate = true;
      this.targetRingMesh.instanceMatrix.needsUpdate = true;
    }

    // Frost Rings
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
  }

  getActiveCount(): number {
    let count = 0;
    for (let i = 0; i < this.casings.length; i++) if (this.casings[i].active) count++;
    for (let i = 0; i < this.mags.length; i++) if (this.mags[i].active) count++;
    for (let i = 0; i < this.shards.length; i++) if (this.shards[i].active) count++;
    for (let i = 0; i < this.chips.length; i++) if (this.chips[i].active) count++;
    for (let i = 0; i < this.smokes.length; i++) if (this.smokes[i].active) count++;
    return count;
  }

  dispose(): void {
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
  }
}
