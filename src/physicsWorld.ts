import * as THREE from 'three';

export type MaterialKind = 'steel' | 'concrete' | 'glass' | 'fuel';
export type PoiKind = 'workshop' | 'terminal' | 'boss_beacon';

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
  mesh: THREE.Mesh;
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
const ACTIVE_RADIUS = 2; // 5x5 chunks = 160x160m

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

/**
 * Smooth, warm matte limestone/granite Vilnius plaza paving (zero noisy checkerboard shimmer!)
 */
function createVilniusPlazaTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  // Warm muted slate-limestone base
  ctx.fillStyle = '#383a3e';
  ctx.fillRect(0, 0, size, size);

  // Large smooth granite slabs (4x4 per tile -> zero moire / camera shimmer)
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

  // Subtle decorative stone inlay band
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
  // High-visibility hazard band in the middle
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
  private readonly tempBoxes: WorldBox[] = [];
  private nextBoxId = 1;
  private seed: number;
  private lastCx = 999999;
  private lastCz = 999999;
  private worldRichness = 0;
  private extraFuel = false;

  // Boss Arena Light Barrier (locks perimeter at 00:00 climax!)
  arenaLocked = false;
  arenaCenterX = 0;
  arenaCenterZ = 0;
  arenaRadius = 26;
  private readonly arenaBarrierGroup = new THREE.Group();
  private readonly arenaBarrierMat: THREE.MeshBasicMaterial;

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
    color: 0x8299b0,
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

    // Boss Arena perimeter light barrier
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

  reset(newSeed: number, worldRichness = 0, extraFuel = false): void {
    this.seed = newSeed;
    this.worldRichness = worldRichness;
    this.extraFuel = extraFuel;
    this.usedPois.clear();
    this.clearTemporaryWalls();
    this.unlockArena();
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

  spawnTemporarySteelWall(x: number, z: number, halfW: number, halfD: number, height = 2.6): WorldBox {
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

  update(dt: number, playerX: number, playerZ: number): void {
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
    }

    if (this.arenaLocked) {
      const pulse = 0.22 + 0.1 * Math.sin(performance.now() * 0.004);
      this.arenaBarrierMat.opacity = pulse;
    }

    for (const ch of this.chunks.values()) {
      const p = ch.poi;
      if (!p || p.used) continue;
      p.phase += dt * 2.5;
      p.coreMesh.rotation.y += dt * 1.8;
      p.coreMesh.position.y = 2.75 + Math.sin(p.phase) * 0.14;
      p.light.intensity = 1.65 + Math.sin(p.phase * 1.5) * 0.35;
    }
  }

  private addStreetLamp(group: THREE.Group, lx: number, lz: number): void {
    const post = new THREE.Mesh(this.lampPostGeo, this.ironMat);
    post.position.set(lx, 2.2, lz);
    const head = new THREE.Mesh(this.lampHeadGeo, this.lampGlowMat);
    head.position.set(lx, 4.45, lz);
    const pool = new THREE.Mesh(this.lampPoolGeo, this.lampPoolMat);
    pool.position.set(lx, 0.03, lz);
    group.add(post, head, pool);
  }

  private addBench(group: THREE.Group, lx: number, lz: number, rotY = 0): void {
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
  }

  /**
   * Iconic Vilnius Town Hall (Rotušė) Northern Colonnade: 6 Doric columns forming tactical kite corridors!
   */
  private buildTownHallPortico(group: THREE.Group, boxes: WorldBox[], key: string, ox: number, oz: number): void {
    // Raised stone plinth steps along north edge (visual)
    const steps = new THREE.Mesh(this.unitBoxGeo, this.creamStoneMat);
    steps.scale.set(22, 0.32, 5.2);
    steps.position.set(0, 0.16, -12.8);
    steps.receiveShadow = true;
    group.add(steps);

    // Pediment architrave high overhead (never blocks camera, frames the Rotušė silhouette!)
    const entablature = new THREE.Mesh(this.unitBoxGeo, this.creamStoneMat);
    entablature.scale.set(21.5, 0.9, 1.8);
    entablature.position.set(0, 5.7, -11.2);
    group.add(entablature);

    const roof = new THREE.Mesh(this.unitBoxGeo, this.roofMat);
    roof.scale.set(22.2, 0.45, 4.2);
    roof.position.set(0, 6.3, -12.6);
    group.add(roof);

    // 6 Doric Columns spaced 3.6m apart -> ideal narrow corridors to pull hordes through!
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
        material: 'steel', // Columns are solid indestructible ricochet pillars!
        hp: 9999,
        maxHp: 9999,
        stage: 0,
        destroyed: false,
        temporary: false,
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
    let poi: WorldPoi | null = null;
    const dist = Math.hypot(cx, cz);

    if (cx === 0 && cz === 0) {
      // VILNIUS TOWN HALL SQUARE (ROTUŠĖS AIKŠTĖ)
      this.buildTownHallPortico(group, boxes, key, ox, oz);

      // Warm plaza streetlamps & benches framing the open square
      this.addStreetLamp(group, -11.5, -5.5);
      this.addStreetLamp(group, 11.5, -5.5);
      this.addStreetLamp(group, -11.5, 8.5);
      this.addStreetLamp(group, 11.5, 8.5);
      this.addBench(group, -11.5, 1.5, Math.PI * 0.5);
      this.addBench(group, 11.5, 1.5, -Math.PI * 0.5);

      // Tactical explosive fuel cisterns & destructible stone planters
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

      // Warm streetlamps in every chunk for atmosphere & silhouette readability
      this.addStreetLamp(group, -9.5, -9.5);
      this.addStreetLamp(group, 9.5, 9.5);
      if (rng() < 0.6) this.addBench(group, -10.5, 0, Math.PI * 0.5);

      const archRoll = rng();
      if (archRoll < 0.34) {
        // Old Town Colonnade Corridor (great for pulling hordes & ricochets!)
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
        // Stone Courtyard (destructible concrete cover)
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
        // Open Old Town Intersection with Glass Bus Shelter
        this.addBox(group, boxes, key, ox, oz, -4.5, -5.0, 0.72, 0.72, 3.0, 'steel');
        this.addBox(group, boxes, key, ox, oz, 4.5, -5.0, 0.72, 0.72, 3.0, 'steel');
        this.addBox(group, boxes, key, ox, oz, 0, -5.0, 3.5, 0.2, 2.5, 'glass');
      }

      // Explosive red Fuel Cisterns (more if unlocked in meta shop!)
      const fuelCount = (this.extraFuel ? 2 : 1) + (rng() < 0.55 ? 1 : 0);
      for (let f = 0; f < fuelCount; f++) {
        const fx = (rng() - 0.5) * 20;
        const fz = (rng() - 0.5) * 20;
        if (poi && Math.hypot(ox + fx - poi.x, oz + fz - poi.z) < 4.5) continue;
        this.addBox(group, boxes, key, ox, oz, fx, fz, 0.85, 0.85, 1.55, 'fuel');
      }
    }

    return { cx, cz, key, group, boxes, poi };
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

    const maxHp = material === 'steel' ? 9999 : material === 'concrete' ? 95 : material === 'fuel' ? 16 : 14;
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

    // Clamp inside Boss Arena light barrier when locked!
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
    let blocked = false;
    this.forEachBoxNear(wx - radius, wx + radius, wz - radius, wz + radius, (c) => {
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

  damageFuelInCone(
    ox: number,
    oz: number,
    dirX: number,
    dirZ: number,
    range: number,
    cosHalf: number
  ): WorldBox[] {
    const blown: WorldBox[] = [];
    this.forEachBoxNear(ox - range, ox + range, oz - range, oz + range, (b) => {
      if (b.material !== 'fuel' || b.destroyed) return;
      const dx = b.x - ox;
      const dz = b.z - oz;
      const d = Math.hypot(dx, dz);
      if (d > range + 1.0) return;
      if (d > 1.2 && (dx / d) * dirX + (dz / d) * dirZ < cosHalf) return;
      const res = this.damageBox(b, 999);
      if (res.destroyedNow) blown.push(b);
    });
    return blown;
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
