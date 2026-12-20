import * as THREE from 'three';

export type MaterialKind = 'steel' | 'concrete' | 'glass' | 'fuel';
export type PoiKind = 'workshop' | 'terminal' | 'boss_beacon';
export type PropKind = 'bench' | 'lamp';

export interface WorldBox {
  id: number;
  chunkKey: string;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  height: number;
  material: MaterialKind;
  hp: number;
  maxHp: number;
  stage: number; // 0 intact, 1 cracked, 2 critical, 3 destroyed
  destroyed: boolean;
  temporary: boolean;
  // Pushable / Rolling Fuel Cistern & Bulldozed Boss Monolith physics
  pushable: boolean;
  vx: number;
  vz: number;
  fuseTimer: number; // > 0 when primed to explode
  rolling: boolean;
  rollingAge: number;
  isBossMonolith: boolean;
  monolithTrailTimer: number;
  isPorticoColumn: boolean;
  mesh: THREE.Mesh;
}

export interface WorldProp {
  id: number;
  chunkKey: string;
  kind: PropKind;
  x: number;
  z: number;
  rotY: number;
  hp: number;
  destroyed: boolean;
  // Fallen electric streetlamp state
  fallen: boolean;
  sparkTimer: number;
  sparkTick: number;
  group: THREE.Group;
  poolMesh: THREE.Mesh | null;
}

export interface WorldPoi {
  id: string;
  chunkKey: string;
  kind: PoiKind;
  x: number;
  z: number;
  used: boolean;
  label: string;
  colorHex: number;
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  light: THREE.PointLight;
  phase: number;
}

interface WorldChunk {
  cx: number;
  cz: number;
  key: string;
  group: THREE.Group;
  boxes: WorldBox[];
  props: WorldProp[];
  poi: WorldPoi | null;
}

export interface RayHitResult {
  box: WorldBox;
  dist: number;
  x: number;
  z: number;
  nx: number;
  nz: number;
}

export const CHUNK_SIZE = 32;
const ACTIVE_RADIUS = 2;
const MAX_DECALS = 2000;

function hash2D(cx: number, cz: number, seed: number): number {
  let h = (cx * 374761393 + cz * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function makeRng(cx: number, cz: number, seed: number): () => number {
  let s = ((cx * 73856093) ^ (cz * 19349663) ^ (seed * 83492791)) >>> 0;
  if (s === 0) s = 123456789;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createVilniusPlazaTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#383a3e';
  ctx.fillRect(0, 0, size, size);

  const tiles = 4;
  const step = size / tiles;
  for (let y = 0; y < tiles; y++) {
    for (let x = 0; x < tiles; x++) {
      const n = hash2D(x + 7, y + 19, 303);
      const r = Math.floor(62 + n * 7);
      const g = Math.floor(61 + n * 6);
      const b = Math.floor(62 + n * 6);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x * step + 1, y * step + 1, step - 2, step - 2);
    }
  }

  ctx.strokeStyle = 'rgba(215, 205, 190, 0.08)';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, size - 4, size - 4);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

function createFuelBarrelTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#c8342a';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#f2c14e';
  ctx.fillRect(0, 24, 64, 16);
  ctx.fillStyle = '#1b1d20';
  for (let i = -32; i < 96; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 24);
    ctx.lineTo(i + 8, 24);
    ctx.lineTo(i + 2, 40);
    ctx.lineTo(i - 6, 40);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLampGlowDiscTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 214, 148, 0.34)');
  grad.addColorStop(0.55, 'rgba(255, 195, 118, 0.12)');
  grad.addColorStop(1, 'rgba(255, 180, 100, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class PhysicsWorld {
  readonly group = new THREE.Group();
  private readonly chunks = new Map<string, WorldChunk>();
  private readonly usedPois = new Set<string>();
  readonly tempBoxes: WorldBox[] = [];
  readonly dynamicFuelBoxes: WorldBox[] = [];
  private nextBoxId = 1;
  private nextPropId = 1;
  private seed: number;
  private lastCx = 999999;
  private lastCz = 999999;
  private worldRichness = 0;
  private extraFuel = false;

  // Boss Arena Light Barrier
  arenaLocked = false;
  arenaCenterX = 0;
  arenaCenterZ = 0;
  arenaRadius = 26;
  private readonly arenaBarrierGroup = new THREE.Group();
  private readonly arenaBarrierMat: THREE.MeshBasicMaterial;

  // 2,000-slot Persistent Ground Decal Ring Buffer (shells, craters, scorch, wood splinters, blood)
  private readonly decalMesh: THREE.InstancedMesh;
  private decalCursor = 0;
  private decalCount = 0;
  private decalDirty = false;
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpColor = new THREE.Color();

  // Shared geometries & materials
  private readonly groundGeo: THREE.PlaneGeometry;
  private readonly groundMat: THREE.MeshLambertMaterial;
  private readonly unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly columnGeo = new THREE.CylinderGeometry(0.52, 0.62, 5.2, 10);
  private readonly columnBaseGeo = new THREE.BoxGeometry(1.5, 0.45, 1.5);
  private readonly lampPostGeo = new THREE.CylinderGeometry(0.08, 0.12, 4.4, 6);
  private readonly lampHeadGeo = new THREE.BoxGeometry(0.42, 0.52, 0.42);
  private readonly lampPoolGeo: THREE.PlaneGeometry;
  private readonly benchSeatGeo = new THREE.BoxGeometry(2.2, 0.14, 0.65);
  private readonly benchLegGeo = new THREE.BoxGeometry(0.14, 0.48, 0.55);

  private readonly creamStoneMat = new THREE.MeshLambertMaterial({ color: 0xc9c0b2, flatShading: true });
  private readonly roofMat = new THREE.MeshLambertMaterial({ color: 0x7c4a3a, flatShading: true });
  private readonly ironMat = new THREE.MeshLambertMaterial({ color: 0x22262c, flatShading: true });
  private readonly woodMat = new THREE.MeshLambertMaterial({ color: 0x6b4c34, flatShading: true });
  private readonly lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe0a3 });
  private readonly lampPoolMat: THREE.MeshBasicMaterial;

  private readonly steelMat = new THREE.MeshLambertMaterial({ color: 0x627384, flatShading: true });
  private readonly steelTempMat = new THREE.MeshLambertMaterial({
    color: 0x7c8e9e,
    emissive: 0x263c52,
    flatShading: true
  });
  private readonly concreteMats = [
    new THREE.MeshLambertMaterial({ color: 0x7a756c, flatShading: true }),
    new THREE.MeshLambertMaterial({ color: 0x625e57, flatShading: true }),
    new THREE.MeshLambertMaterial({ color: 0x4b4742, flatShading: true })
  ];
  private readonly glassMat = new THREE.MeshLambertMaterial({
    color: 0x9bd6f0,
    emissive: 0x1c3d4d,
    transparent: true,
    opacity: 0.52,
    flatShading: true
  });
  private readonly fuelMat: THREE.MeshLambertMaterial;

  private readonly poiBaseGeo = new THREE.CylinderGeometry(1.1, 1.35, 0.35, 6);
  private readonly poiPostGeo = new THREE.BoxGeometry(0.68, 2.2, 0.68);
  private readonly poiCoreGeo = new THREE.OctahedronGeometry(0.36, 0);
  private readonly poiBaseMat = new THREE.MeshLambertMaterial({ color: 0x262c36, flatShading: true });
  private readonly poiUsedMat = new THREE.MeshBasicMaterial({ color: 0x3f4752 });

  constructor(seed: number, worldRichness = 0, extraFuel = false) {
    this.seed = seed;
    this.worldRichness = worldRichness;
    this.extraFuel = extraFuel;

    const tex = createVilniusPlazaTexture();
    this.groundGeo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE);
    this.groundGeo.rotateX(-Math.PI * 0.5);
    this.groundMat = new THREE.MeshLambertMaterial({ map: tex, color: 0xd8d6d2 });

    this.fuelMat = new THREE.MeshLambertMaterial({
      map: createFuelBarrelTexture(),
      color: 0xffffff,
      emissive: 0x3a0c08,
      flatShading: true
    });

    this.lampPoolGeo = new THREE.PlaneGeometry(8.5, 8.5);
    this.lampPoolGeo.rotateX(-Math.PI * 0.5);
    this.lampPoolMat = new THREE.MeshBasicMaterial({
      map: createLampGlowDiscTexture(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    // 2,000-slot Persistent Ground Decals Ring Buffer (1 single draw call!)
    const decGeo = new THREE.BoxGeometry(1, 0.04, 1);
    const decMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.decalMesh = new THREE.InstancedMesh(decGeo, decMat, MAX_DECALS);
    this.decalMesh.frustumCulled = false;
    this.decalMesh.count = 0;
    this.decalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.decalMesh);

    const bRingGeo = new THREE.RingGeometry(0.97, 1.0, 48);
    bRingGeo.rotateX(-Math.PI * 0.5);
    const bWallGeo = new THREE.CylinderGeometry(1.0, 1.0, 2.2, 48, 1, true);
    this.arenaBarrierMat = new THREE.MeshBasicMaterial({
      color: 0xe86b3a,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const bRing = new THREE.Mesh(
      bRingGeo,
      new THREE.MeshBasicMaterial({ color: 0xff9842, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })
    );
    bRing.position.y = 0.08;
    const bWall = new THREE.Mesh(bWallGeo, this.arenaBarrierMat);
    bWall.position.y = 1.1;
    this.arenaBarrierGroup.add(bRing, bWall);
    this.arenaBarrierGroup.visible = false;
    this.group.add(this.arenaBarrierGroup);
  }

  /**
   * Stamps a persistent mark onto the plaza (brass shells, wood debris, craters, scorch marks, blood)
   */
  stampDecal(
    x: number,
    z: number,
    scaleX: number,
    scaleZ: number,
    rotY: number,
    colorHex: number,
    yOff = 0.025
  ): void {
    const idx = this.decalCursor;
    this.decalCursor = (this.decalCursor + 1) % MAX_DECALS;
    if (this.decalCount < MAX_DECALS) this.decalCount++;

    this.tmpPos.set(x, yOff, z);
    this.tmpEuler.set(0, rotY, 0);
    this.tmpQuat.setFromEuler(this.tmpEuler);
    this.tmpScale.set(scaleX, 1, scaleZ);
    this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
    this.decalMesh.setMatrixAt(idx, this.tmpMat);
    this.decalMesh.setColorAt(idx, this.tmpColor.setHex(colorHex));
    this.decalDirty = true;
  }

  stampCrater(x: number, z: number, radius: number, darkHex = 0x16171a, crackHex = 0x2c2b28): void {
    // Central scorch/crater core
    this.stampDecal(x, z, radius * 1.15, radius * 1.15, Math.random() * 3.14, darkHex, 0.02);
    // 5 radiating stone crack/debris streaks
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + Math.random() * 0.4;
      const dist = radius * (0.45 + Math.random() * 0.35);
      this.stampDecal(
        x + Math.sin(a) * dist,
        z + Math.cos(a) * dist,
        0.22 + Math.random() * 0.16,
        radius * 0.65,
        a,
        crackHex,
        0.026
      );
    }
  }

  reset(newSeed: number, worldRichness = 0, extraFuel = false): void {
    this.seed = newSeed;
    this.worldRichness = worldRichness;
    this.extraFuel = extraFuel;
    this.usedPois.clear();
    this.clearTemporaryWalls();
    this.unlockArena();
    this.dynamicFuelBoxes.length = 0;
    this.decalCursor = 0;
    this.decalCount = 0;
    this.decalMesh.count = 0;
    this.decalDirty = true;
    for (const ch of this.chunks.values()) {
      this.group.remove(ch.group);
    }
    this.chunks.clear();
    this.lastCx = 999999;
    this.lastCz = 999999;
  }

  lockArena(cx: number, cz: number, radius = 26): void {
    this.arenaLocked = true;
    this.arenaCenterX = cx;
    this.arenaCenterZ = cz;
    this.arenaRadius = radius;
    this.arenaBarrierGroup.position.set(cx, 0, cz);
    this.arenaBarrierGroup.scale.set(radius, 1, radius);
    this.arenaBarrierGroup.visible = true;
  }

  unlockArena(): void {
    this.arenaLocked = false;
    this.arenaBarrierGroup.visible = false;
  }

  spawnTemporarySteelWall(
    x: number,
    z: number,
    halfW: number,
    halfD: number,
    height = 2.6,
    isBossMonolith = false,
    vx = 0,
    vz = 0
  ): WorldBox {
    const mesh = new THREE.Mesh(this.unitBoxGeo, this.steelTempMat);
    mesh.scale.set(halfW * 2, height, halfD * 2);
    mesh.position.set(x, height * 0.5, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    const box: WorldBox = {
      id: this.nextBoxId++,
      chunkKey: 'temp',
      x,
      z,
      halfW,
      halfD,
      height,
      material: 'steel',
      hp: 9999,
      maxHp: 9999,
      stage: 0,
      destroyed: false,
      temporary: true,
      pushable: false,
      vx,
      vz,
      fuseTimer: 0,
      rolling: false,
      rollingAge: 0,
      isBossMonolith,
      monolithTrailTimer: 0,
      isPorticoColumn: false,
      mesh
    };
    this.tempBoxes.push(box);
    return box;
  }

  clearTemporaryWalls(): WorldBox[] {
    const removed = [...this.tempBoxes];
    for (const b of this.tempBoxes) {
      this.group.remove(b.mesh);
      b.destroyed = true;
    }
    this.tempBoxes.length = 0;
    return removed;
  }

  /**
   * Shoves a fuel cistern so it rolls into the horde and primes its 0.6s pressure-bomb fuse!
   */
  pushFuelBox(box: WorldBox, impVx: number, impVz: number): void {
    if (box.destroyed || box.material !== 'fuel') return;
    if (!box.rolling) box.rollingAge = 0;
    box.vx += impVx;
    box.vz += impVz;
    box.rolling = true;
    if (box.fuseTimer <= 0) box.fuseTimer = 0.62;
  }

  /**
   * Fast-moving bodies (charging rams, sliding corpses) can knock fuel cisterns rolling and prime their fuse.
   */
  pushDynamicFuelFromBody(x: number, z: number, radius: number, vx: number, vz: number, mass: number): boolean {
    const bSpd = Math.hypot(vx, vz);
    if (bSpd <= 3.5) return false;
    let hit = false;
    for (let i = 0; i < this.dynamicFuelBoxes.length; i++) {
      const b = this.dynamicFuelBoxes[i];
      if (b.destroyed) continue;
      const minD = radius + Math.max(b.halfW, b.halfD) + 0.18;
      const dx = b.x - x;
      const dz = b.z - z;
      if (dx * dx + dz * dz < minD * minD) {
        const scale = Math.min(1.4, 0.38 + mass * 0.22);
        this.pushFuelBox(b, vx * scale, vz * scale);
        hit = true;
      }
    }
    return hit;
  }

  /**
   * Stamps light cream plaster debris around a Town Hall portico column hit by gunfire or slammed bodies.
   */
  stampPorticoChip(box: WorldBox, hitX: number, hitZ: number): void {
    if (!box.isPorticoColumn) return;
    for (let k = 0; k < 3; k++) {
      this.stampDecal(
        hitX + (Math.random() - 0.5) * 1.1,
        hitZ + (Math.random() - 0.5) * 1.1,
        0.18 + Math.random() * 0.2,
        0.14 + Math.random() * 0.18,
        Math.random() * Math.PI,
        0xc9c0b2,
        0.029
      );
    }
  }

  update(
    dt: number,
    playerX: number,
    playerZ: number,
    cbs?: {
      onFuelDetonate?: (box: WorldBox) => void;
      onLampZap?: (x: number, z: number, radius: number) => void;
      onPropHit?: (prop: WorldProp) => void;
    }
  ): void {
    const cx = Math.floor((playerX + CHUNK_SIZE * 0.5) / CHUNK_SIZE);
    const cz = Math.floor((playerZ + CHUNK_SIZE * 0.5) / CHUNK_SIZE);

    if (cx !== this.lastCx || cz !== this.lastCz) {
      this.lastCx = cx;
      this.lastCz = cz;
      const keep = new Set<string>();
      for (let dz = -ACTIVE_RADIUS; dz <= ACTIVE_RADIUS; dz++) {
        for (let dx = -ACTIVE_RADIUS; dx <= ACTIVE_RADIUS; dx++) {
          const ncx = cx + dx;
          const ncz = cz + dz;
          const key = `${ncx},${ncz}`;
          keep.add(key);
          if (!this.chunks.has(key)) {
            const ch = this.buildChunk(ncx, ncz, key);
            this.chunks.set(key, ch);
            this.group.add(ch.group);
          }
        }
      }
      for (const [key, ch] of this.chunks.entries()) {
        if (!keep.has(key)) {
          this.group.remove(ch.group);
          this.chunks.delete(key);
        }
      }
      // Refresh dynamic fuel list from active chunks
      this.dynamicFuelBoxes.length = 0;
      for (const ch of this.chunks.values()) {
        for (const b of ch.boxes) {
          if (b.material === 'fuel' && !b.destroyed) this.dynamicFuelBoxes.push(b);
        }
      }
    }

    // Update rolling pushable Fuel Cisterns
    for (let i = this.dynamicFuelBoxes.length - 1; i >= 0; i--) {
      const b = this.dynamicFuelBoxes[i];
      if (b.destroyed) {
        this.dynamicFuelBoxes.splice(i, 1);
        continue;
      }
      if (!b.rolling && b.fuseTimer <= 0) continue;
      if (b.rolling) b.rollingAge += dt;

      const spd = Math.hypot(b.vx, b.vz);
      if (spd > 0.25) {
        const nx = b.x + b.vx * dt;
        const nz = b.z + b.vz * dt;
        // Check static wall collision
        const hitWall = this.isPointBlockedExcept(nx, nz, 0.85, b.id);
        if (hitWall) {
          b.vx = 0;
          b.vz = 0;
          b.fuseTimer = 0.01; // Detonate immediately on wall slam!
        } else {
          const dx = nx - b.x;
          const dz = nz - b.z;
          b.x = nx;
          b.z = nz;
          b.mesh.position.x += dx;
          b.mesh.position.z += dz;
          b.mesh.rotation.x += dz * 0.9;
          b.mesh.rotation.z -= dx * 0.9;
          // Heavy rolling cistern flattens benches & topples lamps before detonating
          this.damagePropsInArea(b.x, b.z, 1.4, b.vx, b.vz, cbs?.onPropHit);
        }
        const drag = Math.max(0, 1 - dt * 2.2);
        b.vx *= drag;
        b.vz *= drag;
      }

      if (b.fuseTimer > 0) {
        b.fuseTimer -= dt;
        // Rapid warning pulse before detonation
        const s = 1 + Math.sin(performance.now() * 0.045) * 0.1;
        b.mesh.scale.set(b.halfW * 2 * s, b.height * s, b.halfD * 2 * s);
        if (b.fuseTimer <= 0) {
          const res = this.damageBox(b, 999);
          if (res.destroyedNow) cbs?.onFuelDetonate?.(b);
        }
      }
    }

    // Update Boss Phase-2 Bulldozed Moving Monoliths!
    let mA: WorldBox | null = null;
    let mB: WorldBox | null = null;
    for (let i = 0; i < this.tempBoxes.length; i++) {
      const b = this.tempBoxes[i];
      if (b.destroyed || !b.isBossMonolith) continue;
      if (!mA) mA = b;
      else if (!mB) {
        mB = b;
        break;
      }
    }
    if (mA && mB) {
      const dx = mB.x - mA.x;
      const dz = mB.z - mA.z;
      const approaching = (mB.vx - mA.vx) * dx + (mB.vz - mA.vz) * dz < 0;
      if (approaching) {
        const dist = Math.hypot(dx, dz);
        const ext = Math.abs(dx) >= Math.abs(dz) ? mA.halfW + mB.halfW : mA.halfD + mB.halfD;
        if (dist - ext <= 2.6) {
          mA.vx = 0;
          mA.vz = 0;
          mB.vx = 0;
          mB.vz = 0;
        }
      }
    }
    for (let i = 0; i < this.tempBoxes.length; i++) {
      const b = this.tempBoxes[i];
      if (b.destroyed || !b.isBossMonolith) continue;
      const mSpd = Math.hypot(b.vx, b.vz);
      if (mSpd > 0.05) {
        b.x += b.vx * dt;
        b.z += b.vz * dt;
        b.mesh.position.set(b.x, b.height * 0.5, b.z);
        b.monolithTrailTimer += dt;
        if (b.monolithTrailTimer >= 0.18) {
          b.monolithTrailTimer = 0;
          this.stampDecal(b.x, b.z, b.halfW * 1.9, b.halfD * 1.9, 0, 0x222428, 0.019);
        }
      }
    }

    // Update Fallen Electrified Streetlamps
    for (const ch of this.chunks.values()) {
      for (let i = 0; i < ch.props.length; i++) {
        const pr = ch.props[i];
        if (!pr.fallen || pr.sparkTimer <= 0) continue;
        pr.sparkTimer -= dt;
        pr.sparkTick += dt;
        if (pr.sparkTick >= 0.32) {
          pr.sparkTick = 0;
          cbs?.onLampZap?.(pr.x, pr.z, 3.8);
        }
        if (pr.sparkTimer <= 0 && pr.poolMesh) {
          pr.poolMesh.visible = false;
        }
      }
      const p = ch.poi;
      if (p && !p.used) {
        p.phase += dt * 2.5;
        p.coreMesh.rotation.y += dt * 1.8;
        p.coreMesh.position.y = 2.75 + Math.sin(p.phase) * 0.14;
        p.light.intensity = 1.65 + Math.sin(p.phase * 1.5) * 0.35;
      }
    }

    if (this.arenaLocked) {
      this.arenaBarrierMat.opacity = 0.22 + 0.1 * Math.sin(performance.now() * 0.004);
    }

    if (this.decalDirty) {
      this.decalDirty = false;
      this.decalMesh.count = this.decalCount;
      this.decalMesh.instanceMatrix.needsUpdate = true;
      if (this.decalMesh.instanceColor) this.decalMesh.instanceColor.needsUpdate = true;
    }
  }

  /**
   * Smashes benches into splinters and topples streetlamps into electrified ground hazards!
   */
  damagePropsInArea(
    cx: number,
    cz: number,
    radius: number,
    dirX: number,
    dirZ: number,
    onPropHit?: (prop: WorldProp) => void
  ): void {
    const rSq = radius * radius;
    const minCx = Math.floor((cx - radius + CHUNK_SIZE * 0.5) / CHUNK_SIZE) - 1;
    const maxCx = Math.floor((cx + radius + CHUNK_SIZE * 0.5) / CHUNK_SIZE) + 1;
    const minCz = Math.floor((cz - radius + CHUNK_SIZE * 0.5) / CHUNK_SIZE) - 1;
    const maxCz = Math.floor((cz + radius + CHUNK_SIZE * 0.5) / CHUNK_SIZE) + 1;

    for (let czI = minCz; czI <= maxCz; czI++) {
      for (let cxI = minCx; cxI <= maxCx; cxI++) {
        const ch = this.chunks.get(`${cxI},${czI}`);
        if (!ch) continue;
        for (let i = 0; i < ch.props.length; i++) {
          const pr = ch.props[i];
          if (pr.destroyed || pr.fallen) continue;
          const dx = pr.x - cx;
          const dz = pr.z - cz;
          if (dx * dx + dz * dz > rSq) continue;

          if (pr.kind === 'bench') {
            pr.destroyed = true;
            pr.group.visible = false;
            // Stamp scattered wooden bench splinters on the cobblestones
            for (let k = 0; k < 5; k++) {
              this.stampDecal(
                pr.x + (Math.random() - 0.5) * 2.2,
                pr.z + (Math.random() - 0.5) * 2.2,
                0.16,
                0.75 + Math.random() * 0.4,
                Math.random() * 3.14,
                0x6b4c34,
                0.03
              );
            }
            onPropHit?.(pr);
          } else {
            // Streetlamp topples onto the ground and sparks for 5.5 seconds!
            pr.fallen = true;
            pr.sparkTimer = 5.5;
            pr.sparkTick = 0.3;
            pr.group.rotation.y = Math.atan2(dirX, dirZ);
            pr.group.rotation.x = Math.PI * 0.46;
            pr.group.position.y = 0.16;
            onPropHit?.(pr);
          }
        }
      }
    }
  }

  private addStreetLamp(group: THREE.Group, props: WorldProp[], key: string, ox: number, oz: number, lx: number, lz: number): void {
    const lg = new THREE.Group();
    lg.position.set(lx, 0, lz);
    const post = new THREE.Mesh(this.lampPostGeo, this.ironMat);
    post.position.y = 2.2;
    const head = new THREE.Mesh(this.lampHeadGeo, this.lampGlowMat);
    head.position.y = 4.45;
    const pool = new THREE.Mesh(this.lampPoolGeo, this.lampPoolMat);
    pool.position.set(lx, 0.03, lz);
    lg.add(post, head);
    group.add(lg, pool);

    props.push({
      id: this.nextPropId++,
      chunkKey: key,
      kind: 'lamp',
      x: ox + lx,
      z: oz + lz,
      rotY: 0,
      hp: 30,
      destroyed: false,
      fallen: false,
      sparkTimer: 0,
      sparkTick: 0,
      group: lg,
      poolMesh: pool
    });
  }

  private addBench(group: THREE.Group, props: WorldProp[], key: string, ox: number, oz: number, lx: number, lz: number, rotY = 0): void {
    const bg = new THREE.Group();
    bg.position.set(lx, 0, lz);
    bg.rotation.y = rotY;
    const seat = new THREE.Mesh(this.benchSeatGeo, this.woodMat);
    seat.position.y = 0.48;
    const l1 = new THREE.Mesh(this.benchLegGeo, this.ironMat);
    l1.position.set(-0.85, 0.24, 0);
    const l2 = new THREE.Mesh(this.benchLegGeo, this.ironMat);
    l2.position.set(0.85, 0.24, 0);
    bg.add(seat, l1, l2);
    group.add(bg);

    props.push({
      id: this.nextPropId++,
      chunkKey: key,
      kind: 'bench',
      x: ox + lx,
      z: oz + lz,
      rotY,
      hp: 20,
      destroyed: false,
      fallen: false,
      sparkTimer: 0,
      sparkTick: 0,
      group: bg,
      poolMesh: null
    });
  }

  private buildTownHallPortico(group: THREE.Group, boxes: WorldBox[], key: string, ox: number, oz: number): void {
    const steps = new THREE.Mesh(this.unitBoxGeo, this.creamStoneMat);
    steps.scale.set(22, 0.32, 5.2);
    steps.position.set(0, 0.16, -12.8);
    steps.receiveShadow = true;
    group.add(steps);

    const entablature = new THREE.Mesh(this.unitBoxGeo, this.creamStoneMat);
    entablature.scale.set(21.5, 0.9, 1.8);
    entablature.position.set(0, 5.7, -11.2);
    group.add(entablature);

    const roof = new THREE.Mesh(this.unitBoxGeo, this.roofMat);
    roof.scale.set(22.2, 0.45, 4.2);
    roof.position.set(0, 6.3, -12.6);
    group.add(roof);

    const colXs = [-9.0, -5.4, -1.8, 1.8, 5.4, 9.0];
    for (const cx of colXs) {
      const colMesh = new THREE.Mesh(this.columnGeo, this.creamStoneMat);
      colMesh.position.set(cx, 2.85, -11.2);
      colMesh.castShadow = true;
      colMesh.receiveShadow = true;
      const baseMesh = new THREE.Mesh(this.columnBaseGeo, this.creamStoneMat);
      baseMesh.position.set(cx, 0.45, -11.2);
      group.add(colMesh, baseMesh);

      boxes.push({
        id: this.nextBoxId++,
        chunkKey: key,
        x: ox + cx,
        z: oz - 11.2,
        halfW: 0.72,
        halfD: 0.72,
        height: 5.2,
        material: 'steel',
        hp: 9999,
        maxHp: 9999,
        stage: 0,
        destroyed: false,
        temporary: false,
        pushable: false,
        vx: 0,
        vz: 0,
        fuseTimer: 0,
        rolling: false,
        rollingAge: 0,
        isBossMonolith: false,
        monolithTrailTimer: 0,
        isPorticoColumn: true,
        mesh: colMesh
      });
    }
  }

  private buildChunk(cx: number, cz: number, key: string): WorldChunk {
    const rng = makeRng(cx, cz, this.seed);
    const group = new THREE.Group();
    const ox = cx * CHUNK_SIZE;
    const oz = cz * CHUNK_SIZE;
    group.position.set(ox, 0, oz);

    const ground = new THREE.Mesh(this.groundGeo, this.groundMat);
    ground.receiveShadow = true;
    group.add(ground);

    const boxes: WorldBox[] = [];
    const props: WorldProp[] = [];
    let poi: WorldPoi | null = null;
    const dist = Math.hypot(cx, cz);

    if (cx === 0 && cz === 0) {
      this.buildTownHallPortico(group, boxes, key, ox, oz);

      this.addStreetLamp(group, props, key, ox, oz, -11.5, -5.5);
      this.addStreetLamp(group, props, key, ox, oz, 11.5, -5.5);
      this.addStreetLamp(group, props, key, ox, oz, -11.5, 8.5);
      this.addStreetLamp(group, props, key, ox, oz, 11.5, 8.5);
      this.addBench(group, props, key, ox, oz, -11.5, 1.5, Math.PI * 0.5);
      this.addBench(group, props, key, ox, oz, 11.5, 1.5, -Math.PI * 0.5);

      this.addBox(group, boxes, key, ox, oz, -6.5, 2.5, 0.85, 0.85, 1.55, 'fuel');
      this.addBox(group, boxes, key, ox, oz, 6.5, 2.5, 0.85, 0.85, 1.55, 'fuel');
      this.addBox(group, boxes, key, ox, oz, 0, -5.8, 0.85, 0.85, 1.55, 'fuel');
      this.addBox(group, boxes, key, ox, oz, -5.8, 9.5, 1.6, 0.9, 1.8, 'concrete');
      this.addBox(group, boxes, key, ox, oz, 5.8, 9.5, 1.6, 0.9, 1.8, 'concrete');
    } else {
      const poiRoll = hash2D(cx, cz, this.seed + 131);
      const poiThreshold = 0.22 + this.worldRichness * 0.04;
      if (dist >= 1.3 && poiRoll < poiThreshold) {
        let kind: PoiKind = 'workshop';
        if (dist >= 2.5 && poiRoll < 0.065) kind = 'boss_beacon';
        const px = (rng() - 0.5) * 6;
        const pz = (rng() - 0.5) * 6;
        poi = this.addPoi(group, key, kind, ox, oz, px, pz, this.usedPois.has(key));
      }

      this.addStreetLamp(group, props, key, ox, oz, -9.5, -9.5);
      this.addStreetLamp(group, props, key, ox, oz, 9.5, 9.5);
      if (rng() < 0.65) this.addBench(group, props, key, ox, oz, -10.5, 0, Math.PI * 0.5);
      if (rng() < 0.45) this.addBench(group, props, key, ox, oz, 10.5, 0, -Math.PI * 0.5);

      const archRoll = rng();
      if (archRoll < 0.34) {
        const horiz = rng() < 0.5;
        if (horiz) {
          this.addBox(group, boxes, key, ox, oz, 0, -5.6, 5.2, 0.85, 2.8, 'steel');
          this.addBox(group, boxes, key, ox, oz, 0, 5.6, 5.2, 0.85, 2.8, 'steel');
          if (!poi) this.addBox(group, boxes, key, ox, oz, 0, 0, 0.22, 3.2, 2.3, 'glass');
        } else {
          this.addBox(group, boxes, key, ox, oz, -5.6, 0, 0.85, 5.2, 2.8, 'steel');
          this.addBox(group, boxes, key, ox, oz, 5.6, 0, 0.85, 5.2, 2.8, 'steel');
          if (!poi) this.addBox(group, boxes, key, ox, oz, 0, 0, 3.2, 0.22, 2.3, 'glass');
        }
      } else if (archRoll < 0.68) {
        const count = 3 + Math.floor(rng() * 2);
        for (let i = 0; i < count; i++) {
          const lx = (rng() - 0.5) * 20;
          const lz = (rng() - 0.5) * 20;
          if (poi && Math.hypot(ox + lx - poi.x, oz + lz - poi.z) < 4.5) continue;
          const horiz = rng() < 0.5;
          this.addBox(
            group,
            boxes,
            key,
            ox,
            oz,
            lx,
            lz,
            horiz ? 2.1 : 0.85,
            horiz ? 0.85 : 2.1,
            2.1 + rng() * 0.6,
            'concrete'
          );
        }
      } else {
        this.addBox(group, boxes, key, ox, oz, -4.5, -5.0, 0.72, 0.72, 3.0, 'steel');
        this.addBox(group, boxes, key, ox, oz, 4.5, -5.0, 0.72, 0.72, 3.0, 'steel');
        this.addBox(group, boxes, key, ox, oz, 0, -5.0, 3.5, 0.2, 2.5, 'glass');
      }

      const fuelCount = (this.extraFuel ? 2 : 1) + (rng() < 0.55 ? 1 : 0);
      for (let f = 0; f < fuelCount; f++) {
        const fx = (rng() - 0.5) * 20;
        const fz = (rng() - 0.5) * 20;
        if (poi && Math.hypot(ox + fx - poi.x, oz + fz - poi.z) < 4.5) continue;
        this.addBox(group, boxes, key, ox, oz, fx, fz, 0.85, 0.85, 1.55, 'fuel');
      }
    }

    return { cx, cz, key, group, boxes, props, poi };
  }

  private addBox(
    group: THREE.Group,
    boxes: WorldBox[],
    chunkKey: string,
    ox: number,
    oz: number,
    lx: number,
    lz: number,
    halfW: number,
    halfD: number,
    height: number,
    material: MaterialKind
  ): void {
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (
        Math.abs(ox + lx - b.x) < b.halfW + halfW + 1.2 &&
        Math.abs(oz + lz - b.z) < b.halfD + halfD + 1.2
      ) {
        return;
      }
    }

    const mat =
      material === 'steel'
        ? this.steelMat
        : material === 'glass'
          ? this.glassMat
          : material === 'fuel'
            ? this.fuelMat
            : this.concreteMats[0];
    const mesh = new THREE.Mesh(this.unitBoxGeo, mat);
    mesh.scale.set(halfW * 2, height, halfD * 2);
    mesh.position.set(lx, height * 0.5, lz);
    mesh.castShadow = material !== 'glass';
    mesh.receiveShadow = true;
    group.add(mesh);

    const maxHp = material === 'steel' ? 9999 : material === 'concrete' ? 95 : material === 'fuel' ? 32 : 14;
    boxes.push({
      id: this.nextBoxId++,
      chunkKey,
      x: ox + lx,
      z: oz + lz,
      halfW,
      halfD,
      height,
      material,
      hp: maxHp,
      maxHp,
      stage: 0,
      destroyed: false,
      temporary: false,
      pushable: material === 'fuel',
      vx: 0,
      vz: 0,
      fuseTimer: 0,
      rolling: false,
      rollingAge: 0,
      isBossMonolith: false,
      monolithTrailTimer: 0,
      isPorticoColumn: false,
      mesh
    });
  }

  private addPoi(
    group: THREE.Group,
    chunkKey: string,
    kind: PoiKind,
    ox: number,
    oz: number,
    lx: number,
    lz: number,
    used: boolean
  ): WorldPoi {
    const colorHex = kind === 'workshop' ? 0xf2b84b : 0xe8564a;
    const label = kind === 'workshop' ? '[E] DIRBTUVĖ' : '[E] BOSAS';

    const pGroup = new THREE.Group();
    pGroup.position.set(lx, 0, lz);

    const base = new THREE.Mesh(this.poiBaseGeo, this.poiBaseMat);
    base.position.y = 0.18;
    const post = new THREE.Mesh(this.poiPostGeo, this.poiBaseMat);
    post.position.y = 1.2;
    post.castShadow = true;
    const coreMat = used ? this.poiUsedMat : new THREE.MeshBasicMaterial({ color: colorHex });
    const core = new THREE.Mesh(this.poiCoreGeo, coreMat);
    core.position.y = 2.75;

    const light = new THREE.PointLight(colorHex, used ? 0 : 1.7, 13, 1.6);
    light.position.set(0, 2.7, 0);

    pGroup.add(base, post, core, light);
    group.add(pGroup);

    return {
      id: `poi_${chunkKey}`,
      chunkKey,
      kind,
      x: ox + lx,
      z: oz + lz,
      used,
      label,
      colorHex,
      group: pGroup,
      coreMesh: core,
      light,
      phase: Math.random() * 6.28
    };
  }

  markPoiUsed(poi: WorldPoi): void {
    poi.used = true;
    this.usedPois.add(poi.chunkKey);
    poi.coreMesh.material = this.poiUsedMat;
    poi.light.intensity = 0;
  }

  getActivePois(): WorldPoi[] {
    const out: WorldPoi[] = [];
    for (const ch of this.chunks.values()) {
      if (ch.poi && !ch.poi.used) out.push(ch.poi);
    }
    return out;
  }

  damageBox(box: WorldBox, dmg: number): { stageChanged: boolean; destroyedNow: boolean } {
    if (box.destroyed || box.material === 'steel') {
      return { stageChanged: false, destroyedNow: false };
    }
    box.hp -= dmg;
    if (box.hp <= 0) {
      box.destroyed = true;
      box.stage = 3;
      box.mesh.visible = false;
      return { stageChanged: true, destroyedNow: true };
    }
    if (box.material === 'concrete') {
      const frac = box.hp / box.maxHp;
      const newStage = frac <= 0.35 ? 2 : frac <= 0.7 ? 1 : 0;
      if (newStage !== box.stage) {
        box.stage = newStage;
        box.mesh.material = this.concreteMats[newStage];
        const hScale = newStage === 1 ? 0.84 : 0.64;
        box.mesh.scale.y = box.height * hScale;
        box.mesh.position.y = box.height * hScale * 0.5;
        return { stageChanged: true, destroyedNow: false };
      }
    }
    return { stageChanged: false, destroyedNow: false };
  }

  private forEachBoxNear(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    fn: (b: WorldBox) => void
  ): void {
    const minCx = Math.floor((minX + CHUNK_SIZE * 0.5) / CHUNK_SIZE) - 1;
    const maxCx = Math.floor((maxX + CHUNK_SIZE * 0.5) / CHUNK_SIZE) + 1;
    const minCz = Math.floor((minZ + CHUNK_SIZE * 0.5) / CHUNK_SIZE) - 1;
    const maxCz = Math.floor((maxZ + CHUNK_SIZE * 0.5) / CHUNK_SIZE) + 1;

    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const ch = this.chunks.get(`${cx},${cz}`);
        if (!ch) continue;
        for (let i = 0; i < ch.boxes.length; i++) {
          const b = ch.boxes[i];
          if (!b.destroyed) fn(b);
        }
      }
    }
    for (let i = 0; i < this.tempBoxes.length; i++) {
      const b = this.tempBoxes[i];
      if (!b.destroyed) fn(b);
    }
  }

  resolveCircleMove(
    x: number,
    z: number,
    targetX: number,
    targetZ: number,
    radius: number,
    out: { x: number; z: number }
  ): { hitWall: boolean; hitBox: WorldBox | null } {
    let nx = targetX;
    let nz = targetZ;
    let hitWall = false;
    let hitBox: WorldBox | null = null;

    this.forEachBoxNear(
      Math.min(x, nx) - radius,
      Math.max(x, nx) + radius,
      Math.min(z, nz) - radius,
      Math.max(z, nz) + radius,
      (c) => {
        const closestX = Math.max(c.x - c.halfW, Math.min(c.x + c.halfW, nx));
        const closestZ = Math.max(c.z - c.halfD, Math.min(c.z + c.halfD, nz));
        const dx = nx - closestX;
        const dz = nz - closestZ;
        const dSq = dx * dx + dz * dz;
        if (dSq < radius * radius) {
          hitWall = true;
          hitBox = c;
          if (dSq > 1e-6) {
            const d = Math.sqrt(dSq);
            const push = radius - d;
            nx += (dx / d) * push;
            nz += (dz / d) * push;
          } else {
            const oxPen = c.halfW + radius - Math.abs(nx - c.x);
            const ozPen = c.halfD + radius - Math.abs(nz - c.z);
            if (oxPen < ozPen) nx += nx >= c.x ? oxPen : -oxPen;
            else nz += nz >= c.z ? ozPen : -ozPen;
          }
        }
      }
    );

    if (this.arenaLocked) {
      const adx = nx - this.arenaCenterX;
      const adz = nz - this.arenaCenterZ;
      const maxR = this.arenaRadius - radius;
      const dSq = adx * adx + adz * adz;
      if (dSq > maxR * maxR) {
        const d = Math.sqrt(dSq);
        nx = this.arenaCenterX + (adx / d) * maxR;
        nz = this.arenaCenterZ + (adz / d) * maxR;
        hitWall = true;
      }
    }

    out.x = nx;
    out.z = nz;
    return { hitWall, hitBox };
  }

  isPointBlocked(wx: number, wz: number, radius: number): boolean {
    return this.isPointBlockedExcept(wx, wz, radius, -1);
  }

  private isPointBlockedExcept(wx: number, wz: number, radius: number, ignoreId: number): boolean {
    let blocked = false;
    this.forEachBoxNear(wx - radius, wx + radius, wz - radius, wz + radius, (c) => {
      if (c.id === ignoreId) return;
      if (Math.abs(wx - c.x) < c.halfW + radius && Math.abs(wz - c.z) < c.halfD + radius) {
        blocked = true;
      }
    });
    return blocked;
  }

  damageFuelInRadius(cx: number, cz: number, radius: number): WorldBox[] {
    const blown: WorldBox[] = [];
    const rSq = radius * radius;
    this.forEachBoxNear(cx - radius, cx + radius, cz - radius, cz + radius, (b) => {
      if (b.material !== 'fuel' || b.destroyed) return;
      const dx = b.x - cx;
      const dz = b.z - cz;
      if (dx * dx + dz * dz <= rSq) {
        const res = this.damageBox(b, 999);
        if (res.destroyedNow) blown.push(b);
      }
    });
    return blown;
  }

  /**
   * RMB Blast shoves fuel cisterns rolling into the horde!
   */
  pushFuelInCone(
    ox: number,
    oz: number,
    dirX: number,
    dirZ: number,
    range: number,
    cosHalf: number,
    speed: number
  ): WorldBox[] {
    const pushed: WorldBox[] = [];
    this.forEachBoxNear(ox - range, ox + range, oz - range, oz + range, (b) => {
      if (b.material !== 'fuel' || b.destroyed) return;
      const dx = b.x - ox;
      const dz = b.z - oz;
      const d = Math.hypot(dx, dz);
      if (d > range + 1.2) return;
      const nx = d > 0.01 ? dx / d : dirX;
      const nz = d > 0.01 ? dz / d : dirZ;
      if (d > 1.3 && nx * dirX + nz * dirZ < cosHalf) return;
      this.pushFuelBox(b, nx * speed, nz * speed);
      pushed.push(b);
    });
    return pushed;
  }

  raycastSegment(
    ox: number,
    oz: number,
    dx: number,
    dz: number,
    maxDist: number,
    ignoreBoxId = -1
  ): RayHitResult | null {
    let bestDist = maxDist;
    let bestBox: WorldBox | null = null;
    let bestNx = 0;
    let bestNz = 0;

    const invDx = Math.abs(dx) > 1e-6 ? 1 / dx : 1e9;
    const invDz = Math.abs(dz) > 1e-6 ? 1 / dz : 1e9;
    const ex = ox + dx * maxDist;
    const ez = oz + dz * maxDist;

    this.forEachBoxNear(Math.min(ox, ex), Math.max(ox, ex), Math.min(oz, ez), Math.max(oz, ez), (c) => {
      if (c.id === ignoreBoxId) return;
      const minX = c.x - c.halfW;
      const maxX = c.x + c.halfW;
      const minZ = c.z - c.halfD;
      const maxZ = c.z + c.halfD;

      const t1 = (minX - ox) * invDx;
      const t2 = (maxX - ox) * invDx;
      const t3 = (minZ - oz) * invDz;
      const t4 = (maxZ - oz) * invDz;

      const txMin = Math.min(t1, t2);
      const txMax = Math.max(t1, t2);
      const tzMin = Math.min(t3, t4);
      const tzMax = Math.max(t3, t4);

      const tmin = Math.max(txMin, tzMin);
      const tmax = Math.min(txMax, tzMax);
      if (tmax >= 0 && tmin <= tmax && tmin >= 0 && tmin < bestDist) {
        bestDist = tmin;
        bestBox = c;
        if (txMin > tzMin) {
          bestNx = dx > 0 ? -1 : 1;
          bestNz = 0;
        } else {
          bestNx = 0;
          bestNz = dz > 0 ? -1 : 1;
        }
      }
    });

    if (!bestBox) return null;
    return {
      box: bestBox,
      dist: bestDist,
      x: ox + dx * bestDist,
      z: oz + dz * bestDist,
      nx: bestNx,
      nz: bestNz
    };
  }
}
