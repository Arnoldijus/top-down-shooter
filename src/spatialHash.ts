import { ColliderBox, SurfaceType, WorldGrid } from './types';

export interface RaycastHit {
  dist: number;
  x: number;
  z: number;
  nx: number;
  nz: number;
  collider: ColliderBox;
}

export interface CoverInfo {
  collider: ColliderBox;
  dist: number;
  normalX: number;
  normalZ: number;
  coverX: number;
  coverZ: number;
}

interface CanopyEntry {
  id: number;
  x: number;
  z: number;
  radius: number;
}

interface OccluderEntry {
  id: number;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  cos: number;
  sin: number;
}

export class SpatialHash {
  private readonly cellSize = 4.0;
  private readonly invCell = 1 / 4.0;
  private readonly colliderBuckets = new Map<number, ColliderBox[]>();
  private readonly canopyBuckets = new Map<number, CanopyEntry[]>();
  private readonly occluderBuckets = new Map<number, OccluderEntry[]>();
  private readonly colliders: ColliderBox[] = [];
  private readonly canopies: CanopyEntry[] = [];
  private readonly occluders: OccluderEntry[] = [];
  private queryStamp = 1;
  private seenColliderStamp = new Int32Array(128);
  private seenCanopyStamp = new Int32Array(128);
  private seenOccluderStamp = new Int32Array(128);
  private readonly grid: WorldGrid;

  constructor(grid: WorldGrid) {
    this.grid = grid;
    for (const c of grid.colliders) {
      this.insertCollider(c);
    }
  }

  private key(cx: number, cz: number): number {
    return ((cx + 512) << 12) | (cz + 512);
  }

  insertCollider(c: ColliderBox): void {
    this.colliders.push(c);
    if (c.id >= this.seenColliderStamp.length) {
      const next = new Int32Array(Math.max(c.id + 64, this.seenColliderStamp.length * 2));
      next.set(this.seenColliderStamp);
      this.seenColliderStamp = next;
    }

    // Bounding AABB of rotated OBB
    const absCos = Math.abs(c.cos);
    const absSin = Math.abs(c.sin);
    const extX = c.halfW * absCos + c.halfD * absSin + 0.1;
    const extZ = c.halfW * absSin + c.halfD * absCos + 0.1;

    const minCx = Math.floor((c.x - extX) * this.invCell);
    const maxCx = Math.floor((c.x + extX) * this.invCell);
    const minCz = Math.floor((c.z - extZ) * this.invCell);
    const maxCz = Math.floor((c.z + extZ) * this.invCell);

    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const k = this.key(cx, cz);
        let list = this.colliderBuckets.get(k);
        if (!list) {
          list = [];
          this.colliderBuckets.set(k, list);
        }
        list.push(c);
      }
    }
  }

  disableCollider(id: number): boolean {
    for (let i = 0; i < this.colliders.length; i++) {
      if (this.colliders[i].id === id) {
        this.colliders[i].disabled = true;
        return true;
      }
    }
    return false;
  }

  disableCollidersByRef(kind: ColliderBox['kind'], refIndex: number): void {
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (c.kind === kind && c.refIndex === refIndex) {
        c.disabled = true;
      }
    }
  }

  insertCanopy(id: number, x: number, z: number, radius: number): void {
    const entry: CanopyEntry = { id, x, z, radius };
    this.canopies.push(entry);
    if (id >= this.seenCanopyStamp.length) {
      const next = new Int32Array(Math.max(id + 64, this.seenCanopyStamp.length * 2));
      next.set(this.seenCanopyStamp);
      this.seenCanopyStamp = next;
    }

    const minCx = Math.floor((x - radius) * this.invCell);
    const maxCx = Math.floor((x + radius) * this.invCell);
    const minCz = Math.floor((z - radius) * this.invCell);
    const maxCz = Math.floor((z + radius) * this.invCell);

    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const k = this.key(cx, cz);
        let list = this.canopyBuckets.get(k);
        if (!list) {
          list = [];
          this.canopyBuckets.set(k, list);
        }
        list.push(entry);
      }
    }
  }

  insertOccluder(
    id: number,
    x: number,
    z: number,
    halfW: number,
    halfD: number,
    yaw: number
  ): void {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const entry: OccluderEntry = { id, x, z, halfW, halfD, cos, sin };
    this.occluders.push(entry);
    if (id >= this.seenOccluderStamp.length) {
      const next = new Int32Array(Math.max(id + 64, this.seenOccluderStamp.length * 2));
      next.set(this.seenOccluderStamp);
      this.seenOccluderStamp = next;
    }

    const absCos = Math.abs(cos);
    const absSin = Math.abs(sin);
    const extX = halfW * absCos + halfD * absSin + 0.25;
    const extZ = halfW * absSin + halfD * absCos + 0.25;

    const minCx = Math.floor((x - extX) * this.invCell);
    const maxCx = Math.floor((x + extX) * this.invCell);
    const minCz = Math.floor((z - extZ) * this.invCell);
    const maxCz = Math.floor((z + extZ) * this.invCell);

    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const k = this.key(cx, cz);
        let list = this.occluderBuckets.get(k);
        if (!list) {
          list = [];
          this.occluderBuckets.set(k, list);
        }
        list.push(entry);
      }
    }
  }

  queryRadius(x: number, z: number, radius: number, out: ColliderBox[] = []): ColliderBox[] {
    out.length = 0;
    this.queryStamp++;
    const stamp = this.queryStamp;

    const minCx = Math.floor((x - radius) * this.invCell);
    const maxCx = Math.floor((x + radius) * this.invCell);
    const minCz = Math.floor((z - radius) * this.invCell);
    const maxCz = Math.floor((z + radius) * this.invCell);

    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const list = this.colliderBuckets.get(this.key(cx, cz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const c = list[i];
          if (c.disabled) continue;
          if (this.seenColliderStamp[c.id] !== stamp) {
            this.seenColliderStamp[c.id] = stamp;
            out.push(c);
          }
        }
      }
    }
    return out;
  }

  queryCanopies(x: number, z: number, radius: number, outIds: number[]): void {
    this.queryStamp++;
    const stamp = this.queryStamp;
    const minCx = Math.floor((x - radius) * this.invCell);
    const maxCx = Math.floor((x + radius) * this.invCell);
    const minCz = Math.floor((z - radius) * this.invCell);
    const maxCz = Math.floor((z + radius) * this.invCell);

    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const list = this.canopyBuckets.get(this.key(cx, cz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const entry = list[i];
          if (this.seenCanopyStamp[entry.id] === stamp) continue;
          this.seenCanopyStamp[entry.id] = stamp;
          const dx = x - entry.x;
          const dz = z - entry.z;
          const rSum = radius + entry.radius;
          if (dx * dx + dz * dz <= rSum * rSum) {
            outIds.push(entry.id);
          }
        }
      }
    }
  }

  queryOccluders(x: number, z: number, radius: number, outIds: number[]): void {
    this.queryStamp++;
    const stamp = this.queryStamp;
    const minCx = Math.floor((x - radius - 4.0) * this.invCell);
    const maxCx = Math.floor((x + radius + 4.0) * this.invCell);
    const minCz = Math.floor((z - radius - 4.0) * this.invCell);
    const maxCz = Math.floor((z + radius + 4.0) * this.invCell);
    const rSq = radius * radius;

    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const list = this.occluderBuckets.get(this.key(cx, cz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const entry = list[i];
          if (this.seenOccluderStamp[entry.id] === stamp) continue;
          this.seenOccluderStamp[entry.id] = stamp;
          const dx = x - entry.x;
          const dz = z - entry.z;
          const lx = dx * entry.cos + dz * entry.sin;
          const lz = -dx * entry.sin + dz * entry.cos;
          const clx = Math.max(-entry.halfW, Math.min(entry.halfW, lx));
          const clz = Math.max(-entry.halfD, Math.min(entry.halfD, lz));
          const diffX = lx - clx;
          const diffZ = lz - clz;
          if (diffX * diffX + diffZ * diffZ <= rSq) {
            outIds.push(entry.id);
          }
        }
      }
    }
  }

  private readonly scratchColliders: ColliderBox[] = [];

  isWalkableCell(x: number, z: number): boolean {
    const gx = Math.floor((x + this.grid.halfWorld) / this.grid.cellSize);
    const gz = Math.floor((z + this.grid.halfWorld) / this.grid.cellSize);
    if (gx < 1 || gx >= this.grid.gridSize - 1 || gz < 1 || gz >= this.grid.gridSize - 1) {
      return false;
    }
    return this.grid.surfaces[gz * this.grid.gridSize + gx] !== SurfaceType.VOID;
  }

  resolveCircleMove(
    prevX: number,
    prevZ: number,
    targetX: number,
    targetZ: number,
    radius: number,
    out: { x: number; z: number }
  ): void {
    let x = targetX;
    let z = targetZ;

    // Keep inside playable non-VOID region
    if (!this.isWalkableCell(x, z)) {
      if (this.isWalkableCell(x, prevZ)) {
        z = prevZ;
      } else if (this.isWalkableCell(prevX, z)) {
        x = prevX;
      } else {
        x = prevX;
        z = prevZ;
      }
    }

    const nearby = this.queryRadius(x, z, radius + 3.2, this.scratchColliders);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < nearby.length; i++) {
        const c = nearby[i];
        if (c.isCarCabin) continue;
        const dx = x - c.x;
        const dz = z - c.z;
        // Transform into collider local space
        const lx = dx * c.cos + dz * c.sin;
        const lz = -dx * c.sin + dz * c.cos;

        const clx = Math.max(-c.halfW, Math.min(c.halfW, lx));
        const clz = Math.max(-c.halfD, Math.min(c.halfD, lz));

        let diffX = lx - clx;
        let diffZ = lz - clz;
        const distSq = diffX * diffX + diffZ * diffZ;

        if (distSq >= radius * radius) continue;

        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          const nlx = diffX / dist;
          const nlz = diffZ / dist;
          // Transform push normal back to world space
          const wx = nlx * c.cos - nlz * c.sin;
          const wz = nlx * c.sin + nlz * c.cos;
          x += wx * push;
          z += wz * push;
        } else {
          // Center inside box: push along shallowest axis
          const penX = c.halfW - Math.abs(lx);
          const penZ = c.halfD - Math.abs(lz);
          let nlx = 0;
          let nlz = 0;
          let push = 0;
          if (penX < penZ) {
            nlx = lx >= 0 ? 1 : -1;
            push = penX + radius;
          } else {
            nlz = lz >= 0 ? 1 : -1;
            push = penZ + radius;
          }
          const wx = nlx * c.cos - nlz * c.sin;
          const wz = nlx * c.sin + nlz * c.cos;
          x += wx * push;
          z += wz * push;
        }
      }
    }

    out.x = x;
    out.z = z;
  }

  /**
   * 2D DDA grid raycast against rotated OBB colliders.
   */
  raycast2D(
    ox: number,
    oz: number,
    dx: number,
    dz: number,
    maxDist: number,
    ignoreLowColliderId = -1,
    ignoreLowAll = false,
    ignoreLowIds?: ReadonlySet<number> | null
  ): RaycastHit | null {
    this.queryStamp++;
    const stamp = this.queryStamp;

    let cx = Math.floor(ox * this.invCell);
    let cz = Math.floor(oz * this.invCell);

    const stepX = dx >= 0 ? 1 : -1;
    const stepZ = dz >= 0 ? 1 : -1;
    const invDx = Math.abs(dx) > 1e-7 ? 1 / dx : 1e9;
    const invDz = Math.abs(dz) > 1e-7 ? 1 / dz : 1e9;

    const tDeltaX = Math.abs(this.cellSize * invDx);
    const tDeltaZ = Math.abs(this.cellSize * invDz);

    const nextBoundX = (cx + (dx >= 0 ? 1 : 0)) * this.cellSize;
    const nextBoundZ = (cz + (dz >= 0 ? 1 : 0)) * this.cellSize;
    let tMaxX = Math.abs(dx) > 1e-7 ? (nextBoundX - ox) * invDx : 1e9;
    let tMaxZ = Math.abs(dz) > 1e-7 ? (nextBoundZ - oz) * invDz : 1e9;

    let bestDist = maxDist;
    let bestHit: RaycastHit | null = null;
    let traveled = 0;

    for (let step = 0; step < 64; step++) {
      const list = this.colliderBuckets.get(this.key(cx, cz));
      if (list) {
        for (let i = 0; i < list.length; i++) {
          const c = list[i];
          if (c.disabled) continue;
          if (this.seenColliderStamp[c.id] === stamp) continue;
          this.seenColliderStamp[c.id] = stamp;

          if (c.heightType === 'low') {
            if (
              ignoreLowAll ||
              c.id === ignoreLowColliderId ||
              (ignoreLowIds != null && ignoreLowIds.has(c.id))
            ) {
              continue;
            }
          }

          const hit = this.intersectRayOBB(ox, oz, dx, dz, c, bestDist);
          if (hit && hit.dist < bestDist) {
            bestDist = hit.dist;
            bestHit = hit;
          }
        }
      }

      if (traveled > bestDist) break;

      if (tMaxX < tMaxZ) {
        traveled = tMaxX;
        tMaxX += tDeltaX;
        cx += stepX;
      } else {
        traveled = tMaxZ;
        tMaxZ += tDeltaZ;
        cz += stepZ;
      }
      if (traveled > maxDist) break;
    }

    return bestHit;
  }

  collectAdjacentLowCoverIds(x: number, z: number, radius: number, outIds: Set<number>): void {
    outIds.clear();
    const nearby = this.queryRadius(x, z, radius + 2.5, this.scratchColliders);
    const rSq = radius * radius;
    for (let i = 0; i < nearby.length; i++) {
      const c = nearby[i];
      if (c.heightType !== 'low') continue;
      const dx = x - c.x;
      const dz = z - c.z;
      const lx = dx * c.cos + dz * c.sin;
      const lz = -dx * c.sin + dz * c.cos;
      const clx = Math.max(-c.halfW, Math.min(c.halfW, lx));
      const clz = Math.max(-c.halfD, Math.min(c.halfD, lz));
      const diffX = lx - clx;
      const diffZ = lz - clz;
      if (diffX * diffX + diffZ * diffZ <= rSq) {
        outIds.add(c.id);
      }
    }
  }

  isPointBlocked(x: number, z: number, radius: number): boolean {
    if (!this.isWalkableCell(x, z)) return true;
    const nearby = this.queryRadius(x, z, radius + 2.8, this.scratchColliders);
    const rSq = radius * radius;
    for (let i = 0; i < nearby.length; i++) {
      const c = nearby[i];
      if (c.isCarCabin) continue;
      const dx = x - c.x;
      const dz = z - c.z;
      const lx = dx * c.cos + dz * c.sin;
      const lz = -dx * c.sin + dz * c.cos;
      const clx = Math.max(-c.halfW, Math.min(c.halfW, lx));
      const clz = Math.max(-c.halfD, Math.min(c.halfD, lz));
      const diffX = lx - clx;
      const diffZ = lz - clz;
      if (diffX * diffX + diffZ * diffZ < rSq) {
        return true;
      }
    }
    return false;
  }

  private intersectRayOBB(
    ox: number,
    oz: number,
    dx: number,
    dz: number,
    c: ColliderBox,
    maxDist: number
  ): RaycastHit | null {
    const rx = ox - c.x;
    const rz = oz - c.z;
    const lox = rx * c.cos + rz * c.sin;
    const loz = -rx * c.sin + rz * c.cos;
    const ldx = dx * c.cos + dz * c.sin;
    const ldz = -dx * c.sin + dz * c.cos;

    let tMin = 0;
    let tMax = maxDist;
    let hitNx = 0;
    let hitNz = 0;

    if (Math.abs(ldx) < 1e-7) {
      if (lox < -c.halfW || lox > c.halfW) return null;
    } else {
      const inv = 1 / ldx;
      let t1 = (-c.halfW - lox) * inv;
      let t2 = (c.halfW - lox) * inv;
      let n = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        n = 1;
      }
      if (t1 > tMin) {
        tMin = t1;
        hitNx = n;
        hitNz = 0;
      }
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return null;
    }

    if (Math.abs(ldz) < 1e-7) {
      if (loz < -c.halfD || loz > c.halfD) return null;
    } else {
      const inv = 1 / ldz;
      let t1 = (-c.halfD - loz) * inv;
      let t2 = (c.halfD - loz) * inv;
      let n = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        n = 1;
      }
      if (t1 > tMin) {
        tMin = t1;
        hitNx = 0;
        hitNz = n;
      }
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return null;
    }

    if (tMin <= 0.001 || tMin > maxDist) return null;

    const wnx = hitNx * c.cos - hitNz * c.sin;
    const wnz = hitNx * c.sin + hitNz * c.cos;
    return {
      dist: tMin,
      x: ox + dx * tMin,
      z: oz + dz * tMin,
      nx: wnx,
      nz: wnz,
      collider: c
    };
  }

  queryCoverNear(x: number, z: number, radius: number): CoverInfo | null {
    const nearby = this.queryRadius(x, z, radius + 2.5, this.scratchColliders);
    let best: CoverInfo | null = null;
    let bestDistSq = radius * radius;

    for (let i = 0; i < nearby.length; i++) {
      const c = nearby[i];
      if (c.heightType !== 'low') continue;

      const dx = x - c.x;
      const dz = z - c.z;
      const lx = dx * c.cos + dz * c.sin;
      const lz = -dx * c.sin + dz * c.cos;

      const clx = Math.max(-c.halfW, Math.min(c.halfW, lx));
      const clz = Math.max(-c.halfD, Math.min(c.halfD, lz));

      const diffX = lx - clx;
      const diffZ = lz - clz;
      const dSq = diffX * diffX + diffZ * diffZ;
      if (dSq > 0.0001 && dSq < bestDistSq) {
        bestDistSq = dSq;
        const d = Math.sqrt(dSq);
        const nlx = diffX / d;
        const nlz = diffZ / d;
        const nx = nlx * c.cos - nlz * c.sin;
        const nz = nlx * c.sin + nlz * c.cos;
        const cxWorld = c.x + (clx * c.cos - clz * c.sin);
        const czWorld = c.z + (clx * c.sin + clz * c.cos);
        best = {
          collider: c,
          dist: d,
          normalX: nx,
          normalZ: nz,
          coverX: cxWorld + nx * 0.72,
          coverZ: czWorld + nz * 0.72
        };
      }
    }
    return best;
  }
}
