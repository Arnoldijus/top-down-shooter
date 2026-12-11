import {
  CarArchetype,
  CarPlacement,
  ColliderBox,
  ColliderHeight,
  ColliderKind,
  EnemySpawn,
  GrassPlacement,
  PropArchetype,
  PropPlacement,
  SubAreaId,
  SurfaceType,
  TreeArchetype,
  TreePlacement,
  WallSegment,
  WeaponId,
  WorldGrid
} from './types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SUBAREA_INDEX: Record<SubAreaId, number> = {
  road_checkpoint: 0,
  sunken_plaza: 1,
  parking_yard: 2,
  wooded_edge: 3,
  alley_cutthrough: 4
};

export const INDEX_TO_SUBAREA: SubAreaId[] = [
  'road_checkpoint',
  'sunken_plaza',
  'parking_yard',
  'wooded_edge',
  'alley_cutthrough'
];

const CAR_SPECS: Record<CarArchetype, { halfW: number; halfL: number }> = {
  sedan: { halfW: 0.98, halfL: 2.2 },
  hatchback: { halfW: 0.94, halfL: 1.88 },
  van: { halfW: 1.06, halfL: 2.52 },
  pickup: { halfW: 1.04, halfL: 2.42 }
};

const CAR_COLORS = [0x515b63, 0x3b4b5c, 0x734137, 0x9b9a90, 0x4d5746];

const TREE_FOLIAGE_COLORS = [0x3d4d37, 0x4b5b3e, 0x35463a, 0x5b6141, 0x444e39];
const TREE_BARK_COLORS = [0x4c4036, 0x54483d, 0x413831, 0x5d5246];

const GRASS_COLORS = [0x4b5c3e, 0x5a6842, 0x3f4e37, 0x6b6d46];

function distToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): { dist: number; t: number; tx: number; tz: number } {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq)) : 0;
  const cx = ax + vx * t;
  const cz = az + vz * t;
  const len = Math.sqrt(lenSq) || 1;
  return {
    dist: Math.hypot(px - cx, pz - cz),
    t,
    tx: vx / len,
    tz: vz / len
  };
}

function distToPolyline(
  px: number,
  pz: number,
  pts: Array<{ x: number; z: number }>
): { dist: number; tx: number; tz: number } {
  let bestDist = 1e9;
  let bestTx = 1;
  let bestTz = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const seg = distToSegment(px, pz, pts[i].x, pts[i].z, pts[i + 1].x, pts[i + 1].z);
    if (seg.dist < bestDist) {
      bestDist = seg.dist;
      bestTx = seg.tx;
      bestTz = seg.tz;
    }
  }
  return { dist: bestDist, tx: bestTx, tz: bestTz };
}

function insideRotatedBox(
  px: number,
  pz: number,
  cx: number,
  cz: number,
  halfW: number,
  halfD: number,
  yaw: number
): boolean {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const dx = px - cx;
  const dz = pz - cz;
  const lx = dx * cos + dz * sin;
  const lz = -dx * sin + dz * cos;
  return Math.abs(lx) <= halfW && Math.abs(lz) <= halfD;
}

export function generateWorld(seed: number, mapSizeScale: number): WorldGrid {
  const rand = mulberry32(seed);
  const cellSize = 1.0;
  // Map size in ~84..130 world units (default scale 1.0 => 104x104)
  const gridSize = Math.max(84, Math.min(132, Math.round(104 * mapSizeScale)));
  const worldSize = gridSize * cellSize;
  const halfWorld = worldSize * 0.5;
  const totalCells = gridSize * gridSize;

  const surfaces = new Uint8Array(totalCells);
  const subAreas = new Uint8Array(totalCells);
  const roadDirX = new Float32Array(totalCells);
  const roadDirZ = new Float32Array(totalCells);
  const clearPath = new Uint8Array(totalCells);

  // Randomize orientation/offsets slightly per seed while preserving readable sub-areas
  const flipZ = rand() > 0.5 ? 1 : -1;
  const phase = rand() * Math.PI * 2;
  const s = worldSize / 104; // relative scale factor

  // Curving main asphalt road (West approach -> Checkpoint -> East exit)
  const mainRoadPts: Array<{ x: number; z: number }> = [];
  const mainSteps = 14;
  for (let i = 0; i <= mainSteps; i++) {
    const u = i / mainSteps;
    const x = (-0.94 + u * 1.88) * halfWorld;
    const curve =
      Math.sin(u * Math.PI * 1.55 + phase * 0.25) * 6.5 * s +
      (u - 0.5) * -8.0 * s * flipZ;
    mainRoadPts.push({ x, z: curve });
  }

  // North branch street from near central intersection up to collapsed north roadblock
  const midIdx = Math.floor(mainSteps * 0.46);
  const interX = mainRoadPts[midIdx].x;
  const interZ = mainRoadPts[midIdx].z;
  const northRoadPts: Array<{ x: number; z: number }> = [
    { x: interX, z: interZ },
    { x: interX - 1.5 * s, z: interZ - 14 * s * flipZ },
    { x: interX - 4.5 * s, z: interZ - 29 * s * flipZ },
    { x: interX - 6.0 * s, z: -0.92 * halfWorld * flipZ }
  ];

  // Key district centers (non-symmetrical organic composition)
  const yardCenter = {
    x: interX + 24 * s,
    z: interZ - 23 * s * flipZ,
    halfW: 13.5 * s,
    halfD: 9.8 * s,
    yaw: (rand() - 0.5) * 0.14
  };
  const plazaCenter = {
    x: interX + 14 * s,
    z: interZ + 23 * s * flipZ,
    halfW: 13.8 * s,
    halfD: 10.6 * s,
    yaw: (rand() - 0.5) * 0.12
  };
  const westSpawnPoint = {
    x: mainRoadPts[2].x,
    z: mainRoadPts[2].z
  };
  const eastExitPoint = mainRoadPts[mainRoadPts.length - 1];
  const northExitPoint = northRoadPts[northRoadPts.length - 1];

  // Winding dirt footpaths connecting road, plaza, wooded flank, and parking yard
  const footpathA: Array<{ x: number; z: number }> = [
    { x: mainRoadPts[3].x, z: mainRoadPts[3].z + 3 * s * flipZ },
    { x: interX - 18 * s, z: interZ + 17 * s * flipZ },
    { x: interX - 4 * s, z: plazaCenter.z + 4 * s * flipZ },
    { x: plazaCenter.x - plazaCenter.halfW + 1.5 * s, z: plazaCenter.z }
  ];
  const footpathB: Array<{ x: number; z: number }> = [
    { x: plazaCenter.x + plazaCenter.halfW - 1.5 * s, z: plazaCenter.z - 2 * s * flipZ },
    { x: interX + 34 * s, z: interZ + 10 * s * flipZ },
    { x: yardCenter.x + yardCenter.halfW - 2 * s, z: yardCenter.z + yardCenter.halfD }
  ];
  const alleyCutPts: Array<{ x: number; z: number }> = [
    { x: northRoadPts[2].x + 2 * s, z: northRoadPts[2].z },
    { x: interX + 8 * s, z: interZ - 25 * s * flipZ },
    { x: yardCenter.x - yardCenter.halfW + 1.5 * s, z: yardCenter.z - 1.5 * s * flipZ }
  ];

  // Driveway apron linking main road to parking yard
  const drivewayPts: Array<{ x: number; z: number }> = [
    { x: interX + 16 * s, z: interZ - 1 * s * flipZ },
    { x: yardCenter.x - 4 * s, z: yardCenter.z + yardCenter.halfD * 0.85 }
  ];

  // 1. Paint non-square organic playable mask (VOID outside, DIRT inside)
  for (let gz = 0; gz < gridSize; gz++) {
    const wz = -halfWorld + (gz + 0.5) * cellSize;
    for (let gx = 0; gx < gridSize; gx++) {
      const wx = -halfWorld + (gx + 0.5) * cellSize;
      const idx = gz * gridSize + gx;

      // Keep outer 1-cell border strictly VOID
      if (gx <= 1 || gx >= gridSize - 2 || gz <= 1 || gz >= gridSize - 2) {
        surfaces[idx] = SurfaceType.VOID;
        continue;
      }

      const ang = Math.atan2(wz, wx);
      const rad = Math.hypot(wx, wz);
      const harmonic =
        1 +
        0.13 * Math.sin(2 * ang + phase) +
        0.09 * Math.cos(3 * ang - phase * 0.6) +
        0.06 * Math.sin(5 * ang + 0.8);
      const baseR = halfWorld * 0.72 * harmonic;

      // Union of organic polar boundary + road corridors + sub-area district lobes
      const mainRoad = distToPolyline(wx, wz, mainRoadPts);
      const northRoad = distToPolyline(wx, wz, northRoadPts);
      const pathA = distToPolyline(wx, wz, footpathA);
      const pathB = distToPolyline(wx, wz, footpathB);
      const alley = distToPolyline(wx, wz, alleyCutPts);

      const inYardLobe = insideRotatedBox(
        wx,
        wz,
        yardCenter.x,
        yardCenter.z,
        yardCenter.halfW + 4.5 * s,
        yardCenter.halfD + 4.5 * s,
        yardCenter.yaw
      );
      const inPlazaLobe = insideRotatedBox(
        wx,
        wz,
        plazaCenter.x,
        plazaCenter.z,
        plazaCenter.halfW + 4.5 * s,
        plazaCenter.halfD + 4.5 * s,
        plazaCenter.yaw
      );

      const inPlayable =
        rad <= baseR ||
        mainRoad.dist <= 9.2 * s ||
        northRoad.dist <= 7.8 * s ||
        pathA.dist <= 5.5 * s ||
        pathB.dist <= 5.5 * s ||
        alley.dist <= 4.8 * s ||
        inYardLobe ||
        inPlazaLobe;

      surfaces[idx] = inPlayable ? SurfaceType.DIRT : SurfaceType.VOID;
      subAreas[idx] = SUBAREA_INDEX.wooded_edge;
    }
  }

  // 2. Paint Asphalt roads, sidewalks, parking yard, sunken plaza, and footpaths
  const treePits: Array<{ x: number; z: number; halfSize: number }> = [];
  const roadMarkings: WorldGrid['roadMarkings'] = [];

  for (let gz = 0; gz < gridSize; gz++) {
    const wz = -halfWorld + (gz + 0.5) * cellSize;
    for (let gx = 0; gx < gridSize; gx++) {
      const idx = gz * gridSize + gx;
      if (surfaces[idx] === SurfaceType.VOID) continue;
      const wx = -halfWorld + (gx + 0.5) * cellSize;

      const mainRoad = distToPolyline(wx, wz, mainRoadPts);
      const northRoad = distToPolyline(wx, wz, northRoadPts);
      const drive = distToPolyline(wx, wz, drivewayPts);
      const pathA = distToPolyline(wx, wz, footpathA);
      const pathB = distToPolyline(wx, wz, footpathB);
      const alley = distToPolyline(wx, wz, alleyCutPts);

      // Asphalt main road, north branch, and driveway
      if (mainRoad.dist <= 4.35 || northRoad.dist <= 3.55 || drive.dist <= 3.1) {
        surfaces[idx] = SurfaceType.ASPHALT;
        subAreas[idx] = SUBAREA_INDEX.road_checkpoint;
        if (mainRoad.dist <= northRoad.dist && mainRoad.dist <= drive.dist) {
          roadDirX[idx] = mainRoad.tx;
          roadDirZ[idx] = mainRoad.tz;
          if (mainRoad.dist <= 1.8) clearPath[idx] = 1;
        } else if (northRoad.dist <= drive.dist) {
          roadDirX[idx] = northRoad.tx;
          roadDirZ[idx] = northRoad.tz;
          if (northRoad.dist <= 1.6) clearPath[idx] = 1;
        } else {
          roadDirX[idx] = drive.tx;
          roadDirZ[idx] = drive.tz;
          clearPath[idx] = 1;
        }
        continue;
      }

      // Parking / Loading Yard (asymmetrical chamfered asphalt lot)
      const inYardMain = insideRotatedBox(
        wx,
        wz,
        yardCenter.x,
        yardCenter.z,
        yardCenter.halfW,
        yardCenter.halfD,
        yardCenter.yaw
      );
      const inYardWing = insideRotatedBox(
        wx,
        wz,
        yardCenter.x - 4.5 * s,
        yardCenter.z - 5.2 * s * flipZ,
        8.5 * s,
        6.2 * s,
        yardCenter.yaw
      );
      if (inYardMain || inYardWing) {
        surfaces[idx] = SurfaceType.ASPHALT;
        subAreas[idx] = SUBAREA_INDEX.parking_yard;
        roadDirX[idx] = Math.cos(yardCenter.yaw);
        roadDirZ[idx] = Math.sin(yardCenter.yaw);
        continue;
      }

      // Sidewalk tiles flanking urban roads
      if (mainRoad.dist <= 6.8 || northRoad.dist <= 5.6) {
        surfaces[idx] = SurfaceType.TILE;
        subAreas[idx] = SUBAREA_INDEX.road_checkpoint;
        continue;
      }

      // Overgrown Sunken Tiled Plaza (L-shaped / chamfered tiled courtyard)
      const inPlazaMain = insideRotatedBox(
        wx,
        wz,
        plazaCenter.x,
        plazaCenter.z,
        plazaCenter.halfW,
        plazaCenter.halfD,
        plazaCenter.yaw
      );
      const inPlazaStep = insideRotatedBox(
        wx,
        wz,
        plazaCenter.x + 6.0 * s,
        plazaCenter.z - 5.8 * s * flipZ,
        8.0 * s,
        7.5 * s,
        plazaCenter.yaw
      );
      if (inPlazaMain || inPlazaStep) {
        surfaces[idx] = SurfaceType.TILE;
        subAreas[idx] = SUBAREA_INDEX.sunken_plaza;
        continue;
      }

      // Alleyway cut-through (cracked tile + dirt edges)
      if (alley.dist <= 2.2) {
        surfaces[idx] = alley.dist <= 1.25 ? SurfaceType.TILE : SurfaceType.DIRT;
        subAreas[idx] = SUBAREA_INDEX.alley_cutthrough;
        if (alley.dist <= 1.35) clearPath[idx] = 1;
        continue;
      }

      // Winding dirt footpaths (strictly DIRT and kept navigable)
      if (pathA.dist <= 1.9 || pathB.dist <= 1.9) {
        surfaces[idx] = SurfaceType.DIRT;
        subAreas[idx] = SUBAREA_INDEX.wooded_edge;
        if (pathA.dist <= 1.4 || pathB.dist <= 1.4) clearPath[idx] = 1;
      }
    }
  }

  // 3. Cut framed square DIRT tree-pits into Sunken Plaza & Road Sidewalk Tiles
  const pitCandidates: Array<{ x: number; z: number; halfSize: number }> = [
    { x: plazaCenter.x - 5.5 * s, z: plazaCenter.z - 4.0 * s * flipZ, halfSize: 1.5 },
    { x: plazaCenter.x + 5.2 * s, z: plazaCenter.z - 3.8 * s * flipZ, halfSize: 1.5 },
    { x: plazaCenter.x - 5.2 * s, z: plazaCenter.z + 4.4 * s * flipZ, halfSize: 1.5 },
    { x: plazaCenter.x + 5.4 * s, z: plazaCenter.z + 4.2 * s * flipZ, halfSize: 1.5 },
    { x: plazaCenter.x, z: plazaCenter.z, halfSize: 1.65 },
    // Boulevard sidewalk tree pits
    { x: mainRoadPts[4].x, z: mainRoadPts[4].z + 5.4 * s * flipZ, halfSize: 1.15 },
    { x: mainRoadPts[9].x, z: mainRoadPts[9].z - 5.4 * s * flipZ, halfSize: 1.15 },
    { x: mainRoadPts[11].x, z: mainRoadPts[11].z + 5.4 * s * flipZ, halfSize: 1.15 }
  ];

  const getCellIdx = (wx: number, wz: number): number => {
    const gx = Math.floor((wx + halfWorld) / cellSize);
    const gz = Math.floor((wz + halfWorld) / cellSize);
    if (gx < 0 || gx >= gridSize || gz < 0 || gz >= gridSize) return -1;
    return gz * gridSize + gx;
  };

  for (const pit of pitCandidates) {
    const cIdx = getCellIdx(pit.x, pit.z);
    if (cIdx < 0 || surfaces[cIdx] !== SurfaceType.TILE) continue;

    // Ensure pit is surrounded by TILE and convert square center cells to DIRT
    const minGx = Math.floor((pit.x - pit.halfSize + halfWorld) / cellSize);
    const maxGx = Math.floor((pit.x + pit.halfSize + halfWorld) / cellSize);
    const minGz = Math.floor((pit.z - pit.halfSize + halfWorld) / cellSize);
    const maxGz = Math.floor((pit.z + pit.halfSize + halfWorld) / cellSize);
    let touchesAsphaltOrVoid = false;
    for (let gz = minGz - 1; gz <= maxGz + 1; gz++) {
      for (let gx = minGx - 1; gx <= maxGx + 1; gx++) {
        if (gx < 0 || gx >= gridSize || gz < 0 || gz >= gridSize) {
          touchesAsphaltOrVoid = true;
          break;
        }
        const sf = surfaces[gz * gridSize + gx];
        if (sf === SurfaceType.ASPHALT || sf === SurfaceType.VOID) {
          touchesAsphaltOrVoid = true;
          break;
        }
      }
      if (touchesAsphaltOrVoid) break;
    }
    if (touchesAsphaltOrVoid) continue;

    for (let gz = minGz; gz <= maxGz; gz++) {
      for (let gx = minGx; gx <= maxGx; gx++) {
        surfaces[gz * gridSize + gx] = SurfaceType.DIRT;
      }
    }
    treePits.push(pit);
  }

  // 4. Generate Road Markings (dashed centerline, stop bars, parking stalls)
  for (let i = 0; i < mainRoadPts.length - 1; i++) {
    const a = mainRoadPts[i];
    const b = mainRoadPts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    const yaw = Math.atan2(b.z - a.z, b.x - a.x);
    const steps = Math.max(1, Math.floor(segLen / 4.2));
    for (let k = 0; k < steps; k++) {
      const t = (k + 0.5) / steps;
      const mx = a.x + (b.x - a.x) * t;
      const mz = a.z + (b.z - a.z) * t;
      const ci = getCellIdx(mx, mz);
      if (ci >= 0 && surfaces[ci] === SurfaceType.ASPHALT) {
        roadMarkings.push({ kind: 'dash', x: mx, z: mz, yaw, len: 2.0, wid: 0.22 });
      }
    }
  }
  for (let i = 1; i < northRoadPts.length - 1; i++) {
    const a = northRoadPts[i];
    const b = northRoadPts[i + 1];
    const yaw = Math.atan2(b.z - a.z, b.x - a.x);
    const mx = (a.x + b.x) * 0.5;
    const mz = (a.z + b.z) * 0.5;
    roadMarkings.push({ kind: 'dash', x: mx, z: mz, yaw, len: 2.0, wid: 0.2 });
  }
  // Checkpoint stop/crosswalk bars near intersection
  const cpMid = mainRoadPts[midIdx + 1];
  const cpPrev = mainRoadPts[midIdx];
  const cpYaw = Math.atan2(cpMid.z - cpPrev.z, cpMid.x - cpPrev.x);
  for (let stripe = -3; stripe <= 3; stripe++) {
    const perpX = -Math.sin(cpYaw);
    const perpZ = Math.cos(cpYaw);
    roadMarkings.push({
      kind: 'crosswalk',
      x: cpMid.x + perpX * stripe * 1.05,
      z: cpMid.z + perpZ * stripe * 1.05,
      yaw: cpYaw,
      len: 1.6,
      wid: 0.42
    });
  }

  // Parking stall lines & stall slot list in Loading / Parking Yard
  const parkingStalls: Array<{ x: number; z: number; yaw: number }> = [];
  const yCos = Math.cos(yardCenter.yaw);
  const ySin = Math.sin(yardCenter.yaw);
  for (let lane = -1; lane <= 1; lane += 2) {
    const rowLocalZ = lane * (yardCenter.halfD - 3.0);
    for (let slot = -3; slot <= 3; slot++) {
      const slotLocalX = slot * 3.4;
      const sx = yardCenter.x + slotLocalX * yCos - rowLocalZ * ySin;
      const sz = yardCenter.z + slotLocalX * ySin + rowLocalZ * yCos;
      const ci = getCellIdx(sx, sz);
      if (ci >= 0 && surfaces[ci] === SurfaceType.ASPHALT) {
        parkingStalls.push({
          x: sx,
          z: sz,
          yaw: yardCenter.yaw + (lane > 0 ? Math.PI * 0.5 : -Math.PI * 0.5)
        });
        const lineX = yardCenter.x + (slotLocalX - 1.7) * yCos - rowLocalZ * ySin;
        const lineZ = yardCenter.z + (slotLocalX - 1.7) * ySin + rowLocalZ * yCos;
        roadMarkings.push({
          kind: 'stall',
          x: lineX,
          z: lineZ,
          yaw: yardCenter.yaw + Math.PI * 0.5,
          len: 4.4,
          wid: 0.16
        });
      }
    }
  }

  // Helper structures & collision tracking during generation
  const colliders: ColliderBox[] = [];
  let nextColliderId = 0;

  const overlapsExisting = (
    x: number,
    z: number,
    halfW: number,
    halfD: number,
    yaw: number,
    pad = 0.25
  ): boolean => {
    const r = Math.hypot(halfW, halfD) + pad;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      const cr = Math.hypot(c.halfW, c.halfD);
      const dx = x - c.x;
      const dz = z - c.z;
      if (dx * dx + dz * dz > (r + cr) * (r + cr)) continue;
      // Check sample corners of candidate against existing OBB
      const corners = [
        [0, 0],
        [halfW + pad, halfD + pad],
        [-halfW - pad, halfD + pad],
        [halfW + pad, -halfD - pad],
        [-halfW - pad, -halfD - pad]
      ];
      for (const [lx, lz] of corners) {
        const wx = x + (lx * cos - lz * sin);
        const wz = z + (lx * sin + lz * cos);
        const rx = wx - c.x;
        const rz = wz - c.z;
        const clx = rx * c.cos + rz * c.sin;
        const clz = -rx * c.sin + rz * c.cos;
        if (Math.abs(clx) <= c.halfW + 0.15 && Math.abs(clz) <= c.halfD + 0.15) {
          return true;
        }
      }
      // Also check existing center against candidate OBB
      const ex = c.x - x;
      const ez = c.z - z;
      const elx = ex * cos + ez * sin;
      const elz = -ex * sin + ez * cos;
      if (Math.abs(elx) <= halfW + pad && Math.abs(elz) <= halfD + pad) {
        return true;
      }
    }
    return false;
  };

  const addCollider = (
    x: number,
    z: number,
    halfW: number,
    halfD: number,
    yaw: number,
    heightType: ColliderHeight,
    kind: ColliderKind,
    refIndex: number,
    topY: number,
    isCarCabin = false
  ): number => {
    const id = nextColliderId++;
    colliders.push({
      id,
      x,
      z,
      halfW,
      halfD,
      cos: Math.cos(yaw),
      sin: Math.sin(yaw),
      heightType,
      topY,
      kind,
      refIndex,
      isCarCabin
    });
    return id;
  };

  // 5. Irregular Natural & Urban Boundaries (Ruined walls, rubble, barricaded road ends)
  const walls: WallSegment[] = [];

  // Place perimeter ruined urban building walls along northern/western urban boundary segments
  const wallArcCandidates: Array<{ x: number; z: number; yaw: number; len: number; h: number }> = [
    { x: interX - 18 * s, z: interZ - 14 * s * flipZ, yaw: 0.08, len: 9.5, h: 4.8 },
    { x: interX - 24 * s, z: interZ - 11 * s * flipZ, yaw: Math.PI * 0.52, len: 6.8, h: 4.2 },
    { x: yardCenter.x + 2 * s, z: yardCenter.z - yardCenter.halfD - 1.6, yaw: yardCenter.yaw, len: 16.0, h: 5.4 },
    { x: yardCenter.x + yardCenter.halfW + 1.6, z: yardCenter.z - 2 * s * flipZ, yaw: yardCenter.yaw + Math.PI * 0.5, len: 11.5, h: 4.6 },
    { x: interX - 11 * s, z: northRoadPts[2].z - 3 * s * flipZ, yaw: 0.25, len: 7.2, h: 4.4 },
    { x: plazaCenter.x + plazaCenter.halfW + 1.4, z: plazaCenter.z + 3 * s * flipZ, yaw: plazaCenter.yaw + Math.PI * 0.5, len: 9.0, h: 3.6 }
  ];

  for (const w of wallArcCandidates) {
    const ci = getCellIdx(w.x, w.z);
    if (ci < 0 || surfaces[ci] === SurfaceType.VOID) continue;
    // Don't block asphalt roadways
    if (surfaces[ci] === SurfaceType.ASPHALT) continue;
    const hw = w.len * 0.5;
    const hd = 0.65;
    if (overlapsExisting(w.x, w.z, hw, hd, w.yaw, 0.35)) continue;
    const wIdx = walls.length;
    walls.push({
      x: w.x,
      z: w.z,
      w: w.len,
      h: w.h,
      d: hd * 2,
      yaw: w.yaw,
      colorHex: 0x626769,
      kind: 'ruin'
    });
    addCollider(w.x, w.z, hw, hd, w.yaw, 'high', 'wall', wIdx, w.h);

    // Rubble mound near ruined wall end
    const endX = w.x + Math.cos(w.yaw) * (hw + 1.1);
    const endZ = w.z + Math.sin(w.yaw) * (hw + 1.1);
    const eci = getCellIdx(endX, endZ);
    if (eci >= 0 && surfaces[eci] !== SurfaceType.ASPHALT && surfaces[eci] !== SurfaceType.VOID) {
      walls.push({
        x: endX,
        z: endZ,
        w: 2.0,
        h: 0.85,
        d: 1.6,
        yaw: w.yaw + 0.35,
        colorHex: 0x565a5b,
        kind: 'rubble'
      });
      addCollider(endX, endZ, 0.95, 0.75, w.yaw + 0.35, 'low', 'wall', walls.length - 1, 0.85);
    }
  }

  // Low stone planter ledges framing Sunken Plaza (leaving wide entry gaps on 3 sides)
  const plazaCos = Math.cos(plazaCenter.yaw);
  const plazaSin = Math.sin(plazaCenter.yaw);
  const planterSpecs = [
    { lx: -plazaCenter.halfW * 0.55, lz: -plazaCenter.halfD + 0.6, len: 7.2, rot: 0 },
    { lx: plazaCenter.halfW * 0.55, lz: -plazaCenter.halfD + 0.6, len: 6.4, rot: 0 },
    { lx: -plazaCenter.halfW * 0.45, lz: plazaCenter.halfD - 0.6, len: 7.8, rot: 0 },
    { lx: plazaCenter.halfW * 0.5, lz: plazaCenter.halfD - 0.6, len: 6.0, rot: 0 }
  ];
  for (const pl of planterSpecs) {
    const px = plazaCenter.x + pl.lx * plazaCos - pl.lz * plazaSin;
    const pz = plazaCenter.z + pl.lx * plazaSin + pl.lz * plazaCos;
    const ci = getCellIdx(px, pz);
    if (ci < 0 || surfaces[ci] === SurfaceType.VOID) continue;
    const pyaw = plazaCenter.yaw + pl.rot;
    if (overlapsExisting(px, pz, pl.len * 0.5, 0.45, pyaw, 0.3)) continue;
    const wIdx = walls.length;
    walls.push({
      x: px,
      z: pz,
      w: pl.len,
      h: 0.92,
      d: 0.9,
      yaw: pyaw,
      colorHex: 0x6f7574,
      kind: 'planter'
    });
    addCollider(px, pz, pl.len * 0.5, 0.45, pyaw, 'low', 'curb', wIdx, 0.92);
  }

  // Irregular perimeter rubble/boundary rock piles along VOID contours to frame map organically
  for (let gz = 3; gz < gridSize - 3; gz += 5) {
    for (let gx = 3; gx < gridSize - 3; gx += 5) {
      const idx = gz * gridSize + gx;
      if (surfaces[idx] !== SurfaceType.DIRT) continue;
      const nearVoid =
        surfaces[(gz - 2) * gridSize + gx] === SurfaceType.VOID ||
        surfaces[(gz + 2) * gridSize + gx] === SurfaceType.VOID ||
        surfaces[gz * gridSize + (gx - 2)] === SurfaceType.VOID ||
        surfaces[gz * gridSize + (gx + 2)] === SurfaceType.VOID;
      if (!nearVoid || rand() > 0.34) continue;
      const wx = -halfWorld + (gx + 0.5) * cellSize;
      const wz = -halfWorld + (gz + 0.5) * cellSize;
      const rw = 1.8 + rand() * 1.4;
      const rd = 1.4 + rand() * 1.1;
      const ryaw = rand() * Math.PI;
      if (overlapsExisting(wx, wz, rw * 0.5, rd * 0.5, ryaw, 0.4)) continue;
      const rh = 0.75 + rand() * 0.7;
      walls.push({
        x: wx,
        z: wz,
        w: rw,
        h: rh,
        d: rd,
        yaw: ryaw,
        colorHex: 0x525655,
        kind: 'rubble'
      });
      addCollider(
        wx,
        wz,
        rw * 0.5,
        rd * 0.5,
        ryaw,
        rh > 1.15 ? 'high' : 'low',
        'wall',
        walls.length - 1,
        rh
      );
    }
  }

  // 6. STRICT ECOLOGICAL PLACEMENT: Vehicles ONLY on ASPHALT
  const cars: CarPlacement[] = [];
  const carArchetypes: CarArchetype[] = ['sedan', 'hatchback', 'van', 'pickup'];

  const isCellAsphalt = (wx: number, wz: number): boolean => {
    const ci = getCellIdx(wx, wz);
    return ci >= 0 && surfaces[ci] === SurfaceType.ASPHALT;
  };

  const canPlaceCar = (x: number, z: number, halfW: number, halfL: number, yaw: number): boolean => {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    // Check center + 4 corners + 4 mid-edges are ALL strictly ASPHALT
    const pts = [
      [0, 0],
      [halfL, halfW],
      [halfL, -halfW],
      [-halfL, halfW],
      [-halfL, -halfW],
      [halfL, 0],
      [-halfL, 0],
      [0, halfW],
      [0, -halfW]
    ];
    for (const [lx, lz] of pts) {
      const wx = x + (lx * cos - lz * sin);
      const wz = z + (lx * sin + lz * cos);
      if (!isCellAsphalt(wx, wz)) return false;
    }
    return !overlapsExisting(x, z, halfL, halfW, yaw, 0.45);
  };

  const tryPlaceCar = (
    x: number,
    z: number,
    yaw: number,
    archetype: CarArchetype,
    subArea: SubAreaId
  ): boolean => {
    const spec = CAR_SPECS[archetype];
    if (!canPlaceCar(x, z, spec.halfW, spec.halfL, yaw)) return false;
    const id = cars.length;
    cars.push({
      id,
      archetype,
      x,
      z,
      yaw,
      halfW: spec.halfW,
      halfL: spec.halfL,
      colorHex: CAR_COLORS[Math.floor(rand() * CAR_COLORS.length)],
      subArea
    });
    const hullTopY = archetype === 'van' ? 0.98 : archetype === 'pickup' ? 0.92 : 0.88;
    addCollider(x, z, spec.halfL, spec.halfW, yaw, 'low', 'car', id, hullTopY, false);

    // Inset high-cover car cabin box matching rendered cabin roof/glass
    let cabinLocalX = -0.18;
    let cabinHalfL = spec.halfL * 0.52;
    let cabinHalfW = spec.halfW * 0.80;
    let cabinTopY = 1.40;
    if (archetype === 'hatchback') {
      cabinLocalX = -0.34;
      cabinHalfL = spec.halfL * 0.62;
      cabinHalfW = spec.halfW * 0.82;
      cabinTopY = 1.41;
    } else if (archetype === 'van') {
      cabinLocalX = -0.16;
      cabinHalfL = spec.halfL * 0.82;
      cabinHalfW = spec.halfW * 0.86;
      cabinTopY = 1.81;
    } else if (archetype === 'pickup') {
      cabinLocalX = 0.35;
      cabinHalfL = spec.halfL * 0.38;
      cabinHalfW = spec.halfW * 0.82;
      cabinTopY = 1.47;
    }
    const cCos = Math.cos(yaw);
    const cSin = Math.sin(yaw);
    addCollider(
      x + cabinLocalX * cCos,
      z + cabinLocalX * cSin,
      cabinHalfL,
      cabinHalfW,
      yaw,
      'high',
      'car',
      id,
      cabinTopY,
      true
    );
    return true;
  };

  // Blockade vehicles at West, East, and North road ends (strictly on asphalt!)
  const roadEnds: Array<{ pt: { x: number; z: number }; prev: { x: number; z: number }; arch: CarArchetype }> = [
    { pt: mainRoadPts[0], prev: mainRoadPts[1], arch: 'van' },
    { pt: eastExitPoint, prev: mainRoadPts[mainRoadPts.length - 2], arch: 'pickup' },
    { pt: northExitPoint, prev: northRoadPts[northRoadPts.length - 2], arch: 'van' }
  ];
  for (const re of roadEnds) {
    const dx = re.pt.x - re.prev.x;
    const dz = re.pt.z - re.prev.z;
    const segLen = Math.hypot(dx, dz) || 1;
    const nx = dx / segLen;
    const nz = dz / segLen;
    const bx = re.prev.x + nx * (segLen * 0.48);
    const bz = re.prev.z + nz * (segLen * 0.48);
    const roadYaw = Math.atan2(nz, nx);
    tryPlaceCar(bx, bz, roadYaw + Math.PI * 0.42, re.arch, 'road_checkpoint');
  }

  // Quarantine Checkpoint abandoned angled cars near central intersection
  const cpCarSpots = [
    { idx: midIdx + 2, offsetLat: -1.8, angleDelta: 0.42, arch: 'sedan' as CarArchetype },
    { idx: midIdx + 1, offsetLat: 2.1, angleDelta: -0.55, arch: 'pickup' as CarArchetype },
    { idx: midIdx - 2, offsetLat: -1.9, angleDelta: 0.28, arch: 'hatchback' as CarArchetype },
    { idx: midIdx + 4, offsetLat: 1.8, angleDelta: 0.16, arch: 'van' as CarArchetype }
  ];
  for (const spot of cpCarSpots) {
    const a = mainRoadPts[Math.max(1, Math.min(mainRoadPts.length - 2, spot.idx))];
    const b = mainRoadPts[Math.max(1, Math.min(mainRoadPts.length - 1, spot.idx + 1))];
    const ryaw = Math.atan2(b.z - a.z, b.x - a.x);
    const px = -Math.sin(ryaw);
    const pz = Math.cos(ryaw);
    tryPlaceCar(
      a.x + px * spot.offsetLat,
      a.z + pz * spot.offsetLat,
      ryaw + spot.angleDelta,
      spot.arch,
      'road_checkpoint'
    );
  }

  // Roadside abandoned cars along North branch & East road
  const northCarPt = northRoadPts[1];
  const northYaw = Math.atan2(
    northRoadPts[2].z - northRoadPts[1].z,
    northRoadPts[2].x - northRoadPts[1].x
  );
  tryPlaceCar(
    northCarPt.x - Math.sin(northYaw) * 1.5,
    northCarPt.z + Math.cos(northYaw) * 1.5,
    northYaw + 0.18,
    'sedan',
    'road_checkpoint'
  );

  // Parked vehicles in Loading / Parking Yard (aligned along stall axes with natural skew)
  let stallCount = 0;
  for (const stall of parkingStalls) {
    if (stallCount >= 7) break;
    if (rand() > 0.62) continue;
    const arch = carArchetypes[Math.floor(rand() * carArchetypes.length)];
    const skew = (rand() - 0.5) * 0.24;
    if (tryPlaceCar(stall.x, stall.z, stall.yaw + skew, arch, 'parking_yard')) {
      stallCount++;
    }
  }

  // 7. Crates & Urban Props (5 modular archetypes, 20+ visual variants)
  const props: PropPlacement[] = [];
  const PROP_PALETTE: Record<PropArchetype, number[]> = {
    wood_crate: [0x9e825f, 0x8b7152, 0xa88f6c, 0x7c6549],
    pallet: [0x8c7352, 0x7a6448, 0x997e59],
    mil_case: [0x4c5844, 0x454d52, 0x5d6146, 0x3b443c],
    plastic_bin: [0x3d5c66, 0x8f7240, 0x4d5359, 0x5a6b5e],
    drum_barrier: [0x6e3e36, 0x4b5748, 0x3f5466, 0x767a7b]
  };

  const tryPlaceProp = (
    x: number,
    z: number,
    yaw: number,
    archetype: PropArchetype,
    subArea: SubAreaId,
    forceJersey = false
  ): boolean => {
    const ci = getCellIdx(x, z);
    if (ci < 0 || surfaces[ci] === SurfaceType.VOID) return false;
    if (clearPath[ci] === 1 && subArea !== 'road_checkpoint') return false;

    let w = 1.1;
    let h = 0.95;
    let d = 1.0;
    let stackedTop = false;
    let variantIndex = 0;

    if (archetype === 'wood_crate') {
      const sub = Math.floor(rand() * 4);
      variantIndex = sub;
      if (sub === 0) {
        w = 1.05;
        h = 0.98;
        d = 1.05;
      } else if (sub === 1) {
        w = 1.55;
        h = 0.92;
        d = 0.95;
      } else if (sub === 2) {
        w = 1.15;
        h = 1.38;
        d = 1.15;
      } else {
        w = 1.2;
        h = 0.92;
        d = 1.1;
        stackedTop = true;
      }
    } else if (archetype === 'pallet') {
      const sub = Math.floor(rand() * 3);
      variantIndex = 4 + sub;
      w = 1.45;
      d = 1.2;
      h = sub === 0 ? 0.36 : sub === 1 ? 0.62 : 0.36;
      stackedTop = sub === 2;
    } else if (archetype === 'mil_case') {
      const sub = Math.floor(rand() * 3);
      variantIndex = 7 + sub;
      if (sub === 0) {
        w = 1.1;
        h = 0.72;
        d = 0.75;
      } else if (sub === 1) {
        w = 1.55;
        h = 0.68;
        d = 0.68;
      } else {
        w = 1.25;
        h = 0.75;
        d = 0.8;
        stackedTop = true;
      }
    } else if (archetype === 'plastic_bin') {
      const sub = Math.floor(rand() * 4);
      variantIndex = 10 + sub;
      w = 0.88 + (sub % 2) * 0.25;
      h = 0.72 + (sub > 1 ? 0.16 : 0);
      d = 0.68 + (sub % 2) * 0.14;
      stackedTop = sub === 3;
    } else {
      // drum_barrier: 0..3 steel drums (single or cluster), 4..5 concrete Jersey barriers
      const sub = forceJersey ? 4 : Math.floor(rand() * 6);
      variantIndex = 14 + sub;
      if (sub >= 4) {
        w = 2.4;
        h = 0.96;
        d = 0.68;
      } else {
        w = 0.78;
        h = 1.05;
        d = 0.78;
        stackedTop = sub === 3;
      }
    }

    if (overlapsExisting(x, z, w * 0.5, d * 0.5, yaw, 0.24)) return false;

    const pal = PROP_PALETTE[archetype];
    const colorHex =
      archetype === 'drum_barrier' && variantIndex >= 18
        ? 0x767b7d
        : pal[Math.floor(rand() * pal.length)];

    const pIdx = props.length;
    props.push({
      id: pIdx,
      archetype,
      variantIndex,
      x,
      z,
      yaw,
      w,
      h,
      d,
      stackedTop,
      colorHex,
      subArea
    });

    const isBoxProp = archetype !== 'drum_barrier';
    const effectiveHeight = isBoxProp && stackedTop ? h + h * 0.72 : h;
    const heightType: ColliderHeight = effectiveHeight > 1.3 ? 'high' : 'low';
    addCollider(x, z, w * 0.5, d * 0.5, yaw, heightType, 'prop', pIdx, effectiveHeight);
    return true;
  };

  // Quarantine Checkpoint Jersey barriers & military cases
  for (let k = -1; k <= 1; k += 2) {
    const pt = mainRoadPts[midIdx + k];
    const nextPt = mainRoadPts[midIdx + k + 1];
    const ryaw = Math.atan2(nextPt.z - pt.z, nextPt.x - pt.x);
    const px = -Math.sin(ryaw);
    const pz = Math.cos(ryaw);
    tryPlaceProp(pt.x + px * 2.1, pt.z + pz * 2.1, ryaw + (rand() - 0.5) * 0.25, 'drum_barrier', 'road_checkpoint', true);
    tryPlaceProp(pt.x - px * 2.2, pt.z - pz * 2.2, ryaw + (rand() - 0.5) * 0.25, 'drum_barrier', 'road_checkpoint', true);
    tryPlaceProp(pt.x + px * 5.2, pt.z + pz * 5.2, ryaw + rand() * 0.4, 'mil_case', 'road_checkpoint');
  }
  // Road-end Jersey barricades
  for (const re of roadEnds) {
    const dx = re.pt.x - re.prev.x;
    const dz = re.pt.z - re.prev.z;
    const ryaw = Math.atan2(dz, dx) + Math.PI * 0.5;
    tryPlaceProp(re.pt.x * 0.92, re.pt.z * 0.92, ryaw + 0.15, 'drum_barrier', 'road_checkpoint', true);
    tryPlaceProp(re.pt.x * 0.88 - 2.4, re.pt.z * 0.88 + 1.8, ryaw - 0.2, 'drum_barrier', 'road_checkpoint', true);
  }

  // Clustered Loading / Parking Yard crates, pallets, bins, and drums
  const yardProps: PropArchetype[] = ['wood_crate', 'pallet', 'mil_case', 'plastic_bin', 'drum_barrier'];
  for (let i = 0; i < 42; i++) {
    const lx = (rand() - 0.5) * (yardCenter.halfW * 1.75);
    const lz = (rand() - 0.5) * (yardCenter.halfD * 1.75);
    const px = yardCenter.x + lx * yCos - lz * ySin;
    const pz = yardCenter.z + lx * ySin + lz * yCos;
    const arch = yardProps[Math.floor(rand() * yardProps.length)];
    tryPlaceProp(px, pz, yardCenter.yaw + (rand() - 0.5) * 0.5, arch, 'parking_yard');
  }

  // Sunken Plaza cover props (cases, bins, crates, low drums)
  const plazaProps: PropArchetype[] = ['mil_case', 'plastic_bin', 'wood_crate', 'pallet', 'drum_barrier'];
  for (let i = 0; i < 34; i++) {
    const lx = (rand() - 0.5) * (plazaCenter.halfW * 1.75);
    const lz = (rand() - 0.5) * (plazaCenter.halfD * 1.75);
    const px = plazaCenter.x + lx * plazaCos - lz * plazaSin;
    const pz = plazaCenter.z + lx * plazaSin + lz * plazaCos;
    const arch = plazaProps[Math.floor(rand() * plazaProps.length)];
    tryPlaceProp(px, pz, plazaCenter.yaw + (rand() - 0.5) * 0.8, arch, 'sunken_plaza');
  }

  // Road shoulders, alleyway, and footpath cover props
  for (let i = 0; i < 48; i++) {
    const wx = (rand() - 0.5) * worldSize * 0.82;
    const wz = (rand() - 0.5) * worldSize * 0.82;
    const ci = getCellIdx(wx, wz);
    if (ci < 0) continue;
    const sf = surfaces[ci];
    if (sf === SurfaceType.VOID || sf === SurfaceType.ASPHALT) continue;
    if (clearPath[ci] === 1) continue;
    const subIdx = subAreas[ci];
    const sub = INDEX_TO_SUBAREA[subIdx] || 'wooded_edge';
    const arch = yardProps[Math.floor(rand() * yardProps.length)];
    tryPlaceProp(wx, wz, rand() * Math.PI, arch, sub);
  }

  // 8. STRICT ECOLOGICAL PLACEMENT: Tall Trees ONLY on DIRT (never ASPHALT or unbroken TILE)
  const trees: TreePlacement[] = [];
  const treeArchetypes: TreeArchetype[] = ['broadleaf', 'conifer', 'multitrunk', 'dead'];

  const isCellDirt = (wx: number, wz: number): boolean => {
    const ci = getCellIdx(wx, wz);
    return ci >= 0 && surfaces[ci] === SurfaceType.DIRT;
  };

  const canPlaceTree = (x: number, z: number, trunkR: number, allowPit: boolean): boolean => {
    const checkR = trunkR + 0.28;
    const samples = [
      [0, 0],
      [checkR, 0],
      [-checkR, 0],
      [0, checkR],
      [0, -checkR]
    ];
    for (const [ox, oz] of samples) {
      const wx = x + ox;
      const wz = z + oz;
      if (!isCellDirt(wx, wz)) return false;
      const ci = getCellIdx(wx, wz);
      if (!allowPit && ci >= 0 && clearPath[ci] === 1) return false;
    }
    if (overlapsExisting(x, z, trunkR + 0.1, trunkR + 0.1, 0, 0.35)) return false;
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      const minDist = 2.6 + t.trunkRadius + trunkR;
      const dx = x - t.x;
      const dz = z - t.z;
      if (dx * dx + dz * dz < minDist * minDist) return false;
    }
    return true;
  };

  const addTree = (x: number, z: number, inTreePit: boolean, archBias?: TreeArchetype): boolean => {
    const archetype = archBias ?? treeArchetypes[Math.floor(rand() * treeArchetypes.length)];
    const trunkRadius =
      archetype === 'conifer'
        ? 0.3 + rand() * 0.14
        : archetype === 'multitrunk'
          ? 0.24 + rand() * 0.1
          : 0.34 + rand() * 0.18;
    if (!canPlaceTree(x, z, trunkRadius, inTreePit)) return false;

    // 3.5x to 6x player height (player ~ 1.8u => 6.3u .. 10.8u)
    const height = (3.5 + rand() * 2.5) * 1.8;
    const canopyRadius =
      archetype === 'conifer'
        ? 2.1 + rand() * 1.0
        : archetype === 'dead'
          ? 1.5 + rand() * 0.7
          : 2.5 + rand() * 1.3;
    const canopyFullness = 0.75 + rand() * 0.55;
    const canopyColor = TREE_FOLIAGE_COLORS[Math.floor(rand() * TREE_FOLIAGE_COLORS.length)];
    const barkColor = TREE_BARK_COLORS[Math.floor(rand() * TREE_BARK_COLORS.length)];

    const id = trees.length;
    trees.push({
      id,
      archetype,
      x,
      z,
      yaw: rand() * Math.PI * 2,
      height,
      trunkRadius,
      canopyRadius,
      canopyFullness,
      canopyColor,
      barkColor,
      inTreePit
    });
    addCollider(x, z, trunkRadius + 0.1, trunkRadius + 0.1, 0, 'high', 'tree', id, height);
    return true;
  };

  // First, plant tall urban trees strictly inside every framed square DIRT tree-pit
  for (const pit of treePits) {
    const arch: TreeArchetype = rand() > 0.35 ? 'broadleaf' : 'multitrunk';
    addTree(pit.x, pit.z, true, arch);
  }

  // Dense wooded border trees & natural clearing trees strictly on DIRT
  const targetTrees = Math.round(135 * mapSizeScale);
  for (let attempt = 0; attempt < targetTrees * 10 && trees.length < targetTrees; attempt++) {
    const wx = -halfWorld + 2 + rand() * (worldSize - 4);
    const wz = -halfWorld + 2 + rand() * (worldSize - 4);
    const ci = getCellIdx(wx, wz);
    if (ci < 0 || surfaces[ci] !== SurfaceType.DIRT) continue;
    addTree(wx, wz, false);
  }

  // 9. STRICT ECOLOGICAL PLACEMENT: Grass tufts ONLY on DIRT (never ASPHALT or TILE)
  const grass: GrassPlacement[] = [];
  const maxGrass = Math.round(2100 * mapSizeScale);
  for (let attempt = 0; attempt < maxGrass * 5 && grass.length < maxGrass; attempt++) {
    const wx = -halfWorld + 1.5 + rand() * (worldSize - 3);
    const wz = -halfWorld + 1.5 + rand() * (worldSize - 3);
    if (
      !isCellDirt(wx, wz) ||
      !isCellDirt(wx + 0.24, wz) ||
      !isCellDirt(wx - 0.24, wz) ||
      !isCellDirt(wx, wz + 0.24) ||
      !isCellDirt(wx, wz - 0.24)
    ) {
      continue;
    }
    const ci = getCellIdx(wx, wz);
    if (ci >= 0 && clearPath[ci] === 1 && rand() > 0.25) continue;
    // Avoid overlapping solid props/walls/cars
    let blocked = false;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (Math.abs(wx - c.x) > c.halfW + c.halfD + 0.3 || Math.abs(wz - c.z) > c.halfW + c.halfD + 0.3) {
        continue;
      }
      const rx = wx - c.x;
      const rz = wz - c.z;
      const lx = rx * c.cos + rz * c.sin;
      const lz = -rx * c.sin + rz * c.cos;
      if (Math.abs(lx) <= c.halfW + 0.12 && Math.abs(lz) <= c.halfD + 0.12) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;

    grass.push({
      x: wx,
      z: wz,
      yaw: rand() * Math.PI * 2,
      scale: 0.72 + rand() * 0.65,
      colorHex: GRASS_COLORS[Math.floor(rand() * GRASS_COLORS.length)]
    });
  }

  // 10. Player Spawn (safe open position near west road approach facing Quarantine Checkpoint)
  let playerSpawn = { x: westSpawnPoint.x, z: westSpawnPoint.z, yaw: 0 };
  for (let r = 0; r < 10; r++) {
    const px = westSpawnPoint.x + (r % 3) * 1.4;
    const pz = westSpawnPoint.z + (r > 3 ? (r % 2 === 0 ? 1.8 : -1.8) : 0);
    const ci = getCellIdx(px, pz);
    if (ci >= 0 && surfaces[ci] !== SurfaceType.VOID && !overlapsExisting(px, pz, 0.75, 0.75, 0, 0.2)) {
      const lookYaw = Math.atan2(interX - px, interZ - pz);
      playerSpawn = { x: px, z: pz, yaw: lookYaw };
      break;
    }
  }

  // 11. Distributed Tactical Enemy Spawns across all sub-areas
  const cellsByArea: Record<SubAreaId, number[]> = {
    road_checkpoint: [],
    sunken_plaza: [],
    parking_yard: [],
    wooded_edge: [],
    alley_cutthrough: []
  };
  for (let gz = 3; gz < gridSize - 3; gz++) {
    for (let gx = 3; gx < gridSize - 3; gx++) {
      const ci = gz * gridSize + gx;
      if (surfaces[ci] === SurfaceType.VOID) continue;
      const area = INDEX_TO_SUBAREA[subAreas[ci]] || 'wooded_edge';
      cellsByArea[area].push(ci);
    }
  }

  const enemySpawns: EnemySpawn[] = [];
  const areaQuotas: Array<{ area: SubAreaId; target: number }> = [
    { area: 'road_checkpoint', target: 6 },
    { area: 'sunken_plaza', target: 6 },
    { area: 'parking_yard', target: 6 },
    { area: 'alley_cutthrough', target: 3 },
    { area: 'wooded_edge', target: 4 }
  ];

  for (const quota of areaQuotas) {
    const pool = cellsByArea[quota.area];
    if (pool.length === 0) continue;
    let spawned = 0;
    for (let attempt = 0; attempt < 320 && spawned < quota.target; attempt++) {
      const ci = pool[Math.floor(rand() * pool.length)];
      const gx = ci % gridSize;
      const gz = Math.floor(ci / gridSize);
      const wx = -halfWorld + (gx + 0.5) * cellSize;
      const wz = -halfWorld + (gz + 0.5) * cellSize;
      if (Math.hypot(wx - playerSpawn.x, wz - playerSpawn.z) < 16.0) continue;
      if (overlapsExisting(wx, wz, 0.65, 0.65, 0, 0.25)) continue;

      let tooClose = false;
      for (const e of enemySpawns) {
        if (Math.hypot(wx - e.x, wz - e.z) < 3.4) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      // Prefer positions near low cover
      let nearCover = false;
      let coverX = wx;
      let coverZ = wz;
      let bestCoverD = 4.8;
      for (const c of colliders) {
        if (c.heightType !== 'low') continue;
        const d = Math.hypot(wx - c.x, wz - c.z);
        if (d < bestCoverD) {
          bestCoverD = d;
          nearCover = true;
          coverX = wx;
          coverZ = wz;
        }
      }
      if (!nearCover && attempt < 180) continue;

      const armored = rand() < 0.45;
      const weapon: WeaponId = armored || rand() < 0.5 ? 'rifle' : 'pistol';
      enemySpawns.push({
        x: wx,
        z: wz,
        yaw: rand() * Math.PI * 2,
        armored,
        weapon,
        subArea: quota.area,
        coverX,
        coverZ,
        hasCover: nearCover
      });
      spawned++;
    }
  }

  // Ecological audit verification counts
  let carsOnAsphalt = 0;
  for (const car of cars) {
    const ci = getCellIdx(car.x, car.z);
    if (ci >= 0 && surfaces[ci] === SurfaceType.ASPHALT) carsOnAsphalt++;
  }
  let treesOnDirt = 0;
  for (const tree of trees) {
    const ci = getCellIdx(tree.x, tree.z);
    if (ci >= 0 && surfaces[ci] === SurfaceType.DIRT) treesOnDirt++;
  }
  let grassOnDirt = 0;
  for (const g of grass) {
    const ci = getCellIdx(g.x, g.z);
    if (ci >= 0 && surfaces[ci] === SurfaceType.DIRT) grassOnDirt++;
  }

  const treeVariantKeys = new Set(
    trees.map(
      (t) => `${t.archetype}-${Math.round(t.height)}-${t.canopyColor.toString(16)}`
    )
  );
  const propVariantKeys = new Set(
    props.map((p) => `${p.archetype}-${p.variantIndex}-${p.colorHex.toString(16)}`)
  );

  return {
    seed,
    gridSize,
    cellSize,
    worldSize,
    halfWorld,
    surfaces,
    subAreas,
    roadDirX,
    roadDirZ,
    clearPath,
    treePits,
    parkingStalls,
    roadMarkings,
    cars,
    trees,
    props,
    walls,
    grass,
    colliders,
    playerSpawn,
    enemySpawns,
    audit: {
      carsTotal: cars.length,
      carsOnAsphalt,
      treesTotal: trees.length,
      treesOnDirt,
      grassTotal: grass.length,
      grassOnDirt,
      treeVariantsCount: treeVariantKeys.size,
      propVariantsCount: propVariantKeys.size,
      carArchetypesCount: carArchetypes.length
    }
  };
}
