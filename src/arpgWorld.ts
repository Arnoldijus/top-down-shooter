import * as THREE from 'three';

export interface WorldCollider {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  tall: boolean;
}

export interface WorldMonolith {
  id: string;
  chunkKey: string;
  x: number;
  z: number;
  claimed: boolean;
  guardianSpawned: boolean;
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
  colliders: WorldCollider[];
  monolith: WorldMonolith | null;
}

export const CHUNK_SIZE = 28;
const ACTIVE_RADIUS = 2; // 5x5 chunks = 140x140m seamlessly streaming around player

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

function createCobbleTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  // Weathered Vilnius dark basalt/slate cobblestones (high contrast for silhouettes, zero visual noise)
  ctx.fillStyle = '#22272f';
  ctx.fillRect(0, 0, size, size);

  const rows = 16;
  const cols = 8;
  const cellH = size / rows;
  const cellW = size / cols;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cellW * 0.5);
    for (let col = -1; col <= cols; col++) {
      const h = hash2D(col + 17, r + 31, 901);
      const shade = Math.floor(42 + h * 18);
      const blueShift = Math.floor(shade + 6);
      ctx.fillStyle = `rgb(${shade}, ${shade + 3}, ${blueShift})`;
      const x = col * cellW + offset + 1.5;
      const y = r * cellH + 1.5;
      ctx.fillRect(x, y, cellW - 3, cellH - 3);

      // Subtle top bevel highlight
      ctx.fillStyle = 'rgba(180, 196, 215, 0.055)';
      ctx.fillRect(x, y, cellW - 3, 2);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

export class InfiniteWorld {
  readonly group = new THREE.Group();
  private readonly chunks = new Map<string, WorldChunk>();
  private readonly claimedMonoliths = new Set<string>();
  private seed: number;
  private lastPlayerCx = 999999;
  private lastPlayerCz = 999999;

  // Shared geometries & materials (low draw calls, Chromebook-safe)
  private readonly groundGeo: THREE.PlaneGeometry;
  private readonly groundMat: THREE.MeshLambertMaterial;
  private readonly cobbleTex: THREE.CanvasTexture;
  private readonly pillarGeo: THREE.BoxGeometry;
  private readonly pillarCapGeo: THREE.BoxGeometry;
  private readonly wallGeo: THREE.BoxGeometry;
  private readonly archBeamGeo: THREE.BoxGeometry;
  private readonly lampPostGeo: THREE.CylinderGeometry;
  private readonly lampHeadGeo: THREE.BoxGeometry;
  private readonly monolithBaseGeo: THREE.CylinderGeometry;
  private readonly monolithShaftGeo: THREE.CylinderGeometry;
  private readonly monolithCoreGeo: THREE.OctahedronGeometry;

  private readonly stoneMat: THREE.MeshLambertMaterial;
  private readonly darkStoneMat: THREE.MeshLambertMaterial;
  private readonly ironMat: THREE.MeshLambertMaterial;
  private readonly lampGlowMat: THREE.MeshBasicMaterial;
  private readonly monolithMat: THREE.MeshLambertMaterial;
  private readonly monolithCoreMat: THREE.MeshBasicMaterial;
  private readonly monolithUsedMat: THREE.MeshBasicMaterial;

  constructor(seed: number) {
    this.seed = seed;
    this.cobbleTex = createCobbleTexture();

    this.groundGeo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE);
    this.groundGeo.rotateX(-Math.PI * 0.5);
    this.groundMat = new THREE.MeshLambertMaterial({
      map: this.cobbleTex,
      color: 0xd0d8e2
    });

    this.pillarGeo = new THREE.BoxGeometry(1.5, 4.4, 1.5);
    this.pillarCapGeo = new THREE.BoxGeometry(1.85, 0.35, 1.85);
    this.wallGeo = new THREE.BoxGeometry(5.6, 3.2, 1.15);
    this.archBeamGeo = new THREE.BoxGeometry(5.8, 0.65, 1.35);
    this.lampPostGeo = new THREE.CylinderGeometry(0.08, 0.12, 4.0, 6);
    this.lampHeadGeo = new THREE.BoxGeometry(0.32, 0.42, 0.32);

    this.monolithBaseGeo = new THREE.CylinderGeometry(1.15, 1.45, 0.45, 6);
    this.monolithShaftGeo = new THREE.CylinderGeometry(0.38, 0.62, 3.4, 6);
    this.monolithCoreGeo = new THREE.OctahedronGeometry(0.34, 0);

    this.stoneMat = new THREE.MeshLambertMaterial({ color: 0x525a66, flatShading: true });
    this.darkStoneMat = new THREE.MeshLambertMaterial({ color: 0x3b424c, flatShading: true });
    this.ironMat = new THREE.MeshLambertMaterial({ color: 0x22272e, flatShading: true });
    this.lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd594 });
    this.monolithMat = new THREE.MeshLambertMaterial({ color: 0x2a2f38, flatShading: true });
    this.monolithCoreMat = new THREE.MeshBasicMaterial({ color: 0xf0b254 });
    this.monolithUsedMat = new THREE.MeshBasicMaterial({ color: 0x454d58 });
  }

  reset(newSeed: number): void {
    this.seed = newSeed;
    this.claimedMonoliths.clear();
    for (const ch of this.chunks.values()) {
      this.group.remove(ch.group);
    }
    this.chunks.clear();
    this.lastPlayerCx = 999999;
    this.lastPlayerCz = 999999;
  }

  update(dt: number, playerX: number, playerZ: number): void {
    const cx = Math.floor((playerX + CHUNK_SIZE * 0.5) / CHUNK_SIZE);
    const cz = Math.floor((playerZ + CHUNK_SIZE * 0.5) / CHUNK_SIZE);

    if (cx !== this.lastPlayerCx || cz !== this.lastPlayerCz) {
      this.lastPlayerCx = cx;
      this.lastPlayerCz = cz;

      const keep = new Set<string>();
      for (let dz = -ACTIVE_RADIUS; dz <= ACTIVE_RADIUS; dz++) {
        for (let dx = -ACTIVE_RADIUS; dx <= ACTIVE_RADIUS; dx++) {
          const ncx = cx + dx;
          const ncz = cz + dz;
          const key = `${ncx},${ncz}`;
          keep.add(key);
          if (!this.chunks.has(key)) {
            const built = this.buildChunk(ncx, ncz, key);
            this.chunks.set(key, built);
            this.group.add(built.group);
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

    // Subtle monolith pulse animation
    for (const ch of this.chunks.values()) {
      const m = ch.monolith;
      if (!m || m.claimed) continue;
      m.phase += dt * 2.2;
      m.coreMesh.rotation.y += dt * 1.4;
      m.coreMesh.position.y = 3.85 + Math.sin(m.phase) * 0.14;
      m.light.intensity = 1.65 + Math.sin(m.phase * 1.6) * 0.35;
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

    const colliders: WorldCollider[] = [];
    let monolith: WorldMonolith | null = null;

    // Starting chunk (0,0) is an open courtyard with 4 corner pillars so player immediately has clean space
    const isOrigin = cx === 0 && cz === 0;
    const distFromOrigin = Math.hypot(cx, cz);

    if (isOrigin) {
      const corners = [
        [-8.5, -8.5],
        [8.5, -8.5],
        [-8.5, 8.5],
        [8.5, 8.5]
      ];
      for (const [lx, lz] of corners) {
        this.addPillar(group, colliders, ox, oz, lx, lz);
      }
      this.addLamp(group, colliders, ox, oz, -5.5, -5.5);
      this.addLamp(group, colliders, ox, oz, 5.5, 5.5);
    } else {
      // Decide chunk archetype: Open Courtyard, Ruined Archway, Pillar Colonnade, or Monolith Sanctum
      const roll = rng();
      const hasMonolith = distFromOrigin >= 1.35 && hash2D(cx, cz, this.seed + 77) < 0.24;

      if (hasMonolith) {
        const mx = (rng() - 0.5) * 6;
        const mz = (rng() - 0.5) * 6;
        const claimed = this.claimedMonoliths.has(key);
        monolith = this.addMonolith(group, colliders, key, ox, oz, mx, mz, claimed);
        // Frame with 2 weathered pillars
        this.addPillar(group, colliders, ox, oz, mx - 5.2, mz - 4.5);
        this.addPillar(group, colliders, ox, oz, mx + 5.2, mz + 4.5);
      } else if (roll < 0.36) {
        // Ruined Archway + lamp
        const rot90 = rng() < 0.5;
        const lx = (rng() - 0.5) * 8;
        const lz = (rng() - 0.5) * 8;
        this.addRuinedArch(group, colliders, ox, oz, lx, lz, rot90);
        if (rng() < 0.65) {
          this.addLamp(group, colliders, ox, oz, lx + (rot90 ? 5.5 : -5.5), lz + 4.5);
        }
      } else if (roll < 0.72) {
        // Sparse Colonnade (2-3 tall weathered pillars with huge sightlines)
        const count = 2 + Math.floor(rng() * 2);
        for (let i = 0; i < count; i++) {
          const lx = (rng() - 0.5) * 18;
          const lz = (rng() - 0.5) * 18;
          if (!this.overlapsAny(colliders, ox + lx, oz + lz, 4.0)) {
            this.addPillar(group, colliders, ox, oz, lx, lz);
          }
        }
        if (rng() < 0.55) {
          this.addLamp(group, colliders, ox, oz, (rng() - 0.5) * 12, (rng() - 0.5) * 12);
        }
      } else {
        // Ruined Wall Segment + open avenue
        const rot90 = rng() < 0.5;
        const lx = (rng() - 0.5) * 10;
        const lz = (rng() - 0.5) * 10;
        this.addWall(group, colliders, ox, oz, lx, lz, rot90);
        this.addLamp(group, colliders, ox, oz, -lx * 0.6, -lz * 0.6);
      }
    }

    return { cx, cz, key, group, colliders, monolith };
  }

  private overlapsAny(colliders: WorldCollider[], wx: number, wz: number, pad: number): boolean {
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (Math.abs(wx - c.x) < c.halfW + pad && Math.abs(wz - c.z) < c.halfD + pad) {
        return true;
      }
    }
    return false;
  }

  private addPillar(
    group: THREE.Group,
    colliders: WorldCollider[],
    ox: number,
    oz: number,
    lx: number,
    lz: number
  ): void {
    const shaft = new THREE.Mesh(this.pillarGeo, this.stoneMat);
    shaft.position.set(lx, 2.2, lz);
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    const cap = new THREE.Mesh(this.pillarCapGeo, this.darkStoneMat);
    cap.position.set(lx, 4.45, lz);
    group.add(shaft, cap);
    colliders.push({ x: ox + lx, z: oz + lz, halfW: 0.8, halfD: 0.8, tall: true });
  }

  private addWall(
    group: THREE.Group,
    colliders: WorldCollider[],
    ox: number,
    oz: number,
    lx: number,
    lz: number,
    rot90: boolean
  ): void {
    const wall = new THREE.Mesh(this.wallGeo, this.darkStoneMat);
    wall.position.set(lx, 1.6, lz);
    if (rot90) wall.rotation.y = Math.PI * 0.5;
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);
    colliders.push({
      x: ox + lx,
      z: oz + lz,
      halfW: rot90 ? 0.62 : 2.85,
      halfD: rot90 ? 2.85 : 0.62,
      tall: true
    });
  }

  private addRuinedArch(
    group: THREE.Group,
    colliders: WorldCollider[],
    ox: number,
    oz: number,
    lx: number,
    lz: number,
    rot90: boolean
  ): void {
    const span = 2.4;
    const p1x = lx + (rot90 ? 0 : -span);
    const p1z = lz + (rot90 ? -span : 0);
    const p2x = lx + (rot90 ? 0 : span);
    const p2z = lz + (rot90 ? span : 0);
    this.addPillar(group, colliders, ox, oz, p1x, p1z);
    this.addPillar(group, colliders, ox, oz, p2x, p2z);

    const beam = new THREE.Mesh(this.archBeamGeo, this.stoneMat);
    beam.position.set(lx, 4.65, lz);
    if (rot90) beam.rotation.y = Math.PI * 0.5;
    beam.castShadow = true;
    group.add(beam);
  }

  private addLamp(
    group: THREE.Group,
    colliders: WorldCollider[],
    ox: number,
    oz: number,
    lx: number,
    lz: number
  ): void {
    if (this.overlapsAny(colliders, ox + lx, oz + lz, 1.6)) return;
    const post = new THREE.Mesh(this.lampPostGeo, this.ironMat);
    post.position.set(lx, 2.0, lz);
    post.castShadow = true;
    const head = new THREE.Mesh(this.lampHeadGeo, this.lampGlowMat);
    head.position.set(lx, 4.1, lz);
    group.add(post, head);
    colliders.push({ x: ox + lx, z: oz + lz, halfW: 0.25, halfD: 0.25, tall: false });
  }

  private addMonolith(
    group: THREE.Group,
    colliders: WorldCollider[],
    chunkKey: string,
    ox: number,
    oz: number,
    lx: number,
    lz: number,
    claimed: boolean
  ): WorldMonolith {
    const mGroup = new THREE.Group();
    mGroup.position.set(lx, 0, lz);

    const base = new THREE.Mesh(this.monolithBaseGeo, this.darkStoneMat);
    base.position.y = 0.22;
    const shaft = new THREE.Mesh(this.monolithShaftGeo, this.monolithMat);
    shaft.position.y = 1.9;
    shaft.castShadow = true;
    const core = new THREE.Mesh(
      this.monolithCoreGeo,
      claimed ? this.monolithUsedMat : this.monolithCoreMat
    );
    core.position.y = 3.85;

    const light = new THREE.PointLight(0xf0b254, claimed ? 0 : 1.7, 13, 1.6);
    light.position.set(0, 3.6, 0);

    mGroup.add(base, shaft, core, light);
    group.add(mGroup);

    colliders.push({ x: ox + lx, z: oz + lz, halfW: 1.05, halfD: 1.05, tall: true });

    return {
      id: `monolith_${chunkKey}`,
      chunkKey,
      x: ox + lx,
      z: oz + lz,
      claimed,
      guardianSpawned: claimed,
      group: mGroup,
      coreMesh: core,
      light,
      phase: Math.random() * 6.28
    };
  }

  claimMonolith(m: WorldMonolith): void {
    m.claimed = true;
    this.claimedMonoliths.add(m.chunkKey);
    m.coreMesh.material = this.monolithUsedMat;
    m.light.intensity = 0;
  }

  getActiveMonoliths(): WorldMonolith[] {
    const res: WorldMonolith[] = [];
    for (const ch of this.chunks.values()) {
      if (ch.monolith) res.push(ch.monolith);
    }
    return res;
  }

  resolveCircleMove(
    x: number,
    z: number,
    targetX: number,
    targetZ: number,
    radius: number,
    out: { x: number; z: number }
  ): boolean {
    let nx = targetX;
    let nz = targetZ;
    let hitWall = false;

    const minCx = Math.floor((Math.min(x, nx) - radius + CHUNK_SIZE * 0.5) / CHUNK_SIZE) - 1;
    const maxCx = Math.floor((Math.max(x, nx) + radius + CHUNK_SIZE * 0.5) / CHUNK_SIZE) + 1;
    const minCz = Math.floor((Math.min(z, nz) - radius + CHUNK_SIZE * 0.5) / CHUNK_SIZE) - 1;
    const maxCz = Math.floor((Math.max(z, nz) + radius + CHUNK_SIZE * 0.5) / CHUNK_SIZE) + 1;

    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const ch = this.chunks.get(`${cx},${cz}`);
        if (!ch) continue;
        const cols = ch.colliders;
        for (let i = 0; i < cols.length; i++) {
          const c = cols[i];
          const closestX = Math.max(c.x - c.halfW, Math.min(c.x + c.halfW, nx));
          const closestZ = Math.max(c.z - c.halfD, Math.min(c.z + c.halfD, nz));
          const dx = nx - closestX;
          const dz = nz - closestZ;
          const dSq = dx * dx + dz * dz;
          if (dSq < radius * radius) {
            hitWall = true;
            if (dSq > 1e-6) {
              const d = Math.sqrt(dSq);
              const push = radius - d;
              nx += (dx / d) * push;
              nz += (dz / d) * push;
            } else {
              // Inside box fallback
              const oxPen = c.halfW + radius - Math.abs(nx - c.x);
              const ozPen = c.halfD + radius - Math.abs(nz - c.z);
              if (oxPen < ozPen) {
                nx += nx >= c.x ? oxPen : -oxPen;
              } else {
                nz += nz >= c.z ? ozPen : -ozPen;
              }
            }
          }
        }
      }
    }

    out.x = nx;
    out.z = nz;
    return hitWall;
  }

  isPointBlocked(wx: number, wz: number, radius: number): boolean {
    const cx = Math.floor((wx + CHUNK_SIZE * 0.5) / CHUNK_SIZE);
    const cz = Math.floor((wz + CHUNK_SIZE * 0.5) / CHUNK_SIZE);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ch = this.chunks.get(`${cx + dx},${cz + dz}`);
        if (!ch) continue;
        for (let i = 0; i < ch.colliders.length; i++) {
          const c = ch.colliders[i];
          if (
            Math.abs(wx - c.x) < c.halfW + radius &&
            Math.abs(wz - c.z) < c.halfD + radius
          ) {
            return true;
          }
        }
      }
    }
    return false;
  }

  raycastWalls(
    ox: number,
    oz: number,
    dx: number,
    dz: number,
    maxDist: number
  ): { dist: number; x: number; z: number } | null {
    let bestDist = maxDist;
    let hit = false;

    const invDx = Math.abs(dx) > 1e-6 ? 1 / dx : 1e9;
    const invDz = Math.abs(dz) > 1e-6 ? 1 / dz : 1e9;

    const endX = ox + dx * maxDist;
    const endZ = oz + dz * maxDist;
    const minCx = Math.floor((Math.min(ox, endX) + CHUNK_SIZE * 0.5) / CHUNK_SIZE) - 1;
    const maxCx = Math.floor((Math.max(ox, endX) + CHUNK_SIZE * 0.5) / CHUNK_SIZE) + 1;
    const minCz = Math.floor((Math.min(oz, endZ) + CHUNK_SIZE * 0.5) / CHUNK_SIZE) - 1;
    const maxCz = Math.floor((Math.max(oz, endZ) + CHUNK_SIZE * 0.5) / CHUNK_SIZE) + 1;

    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const ch = this.chunks.get(`${cx},${cz}`);
        if (!ch) continue;
        const cols = ch.colliders;
        for (let i = 0; i < cols.length; i++) {
          const c = cols[i];
          if (!c.tall) continue;
          const t1 = (c.x - c.halfW - ox) * invDx;
          const t2 = (c.x + c.halfW - ox) * invDx;
          const t3 = (c.z - c.halfD - oz) * invDz;
          const t4 = (c.z + c.halfD - oz) * invDz;
          const tmin = Math.max(Math.min(t1, t2), Math.min(t3, t4));
          const tmax = Math.min(Math.max(t1, t2), Math.max(t3, t4));
          if (tmax >= 0 && tmin <= tmax && tmin >= 0 && tmin < bestDist) {
            bestDist = tmin;
            hit = true;
          }
        }
      }
    }

    if (!hit) return null;
    return { dist: bestDist, x: ox + dx * bestDist, z: oz + dz * bestDist };
  }
}
