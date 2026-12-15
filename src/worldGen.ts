import {
  CarArchetype,
  CarPlacement,
  ColliderBox,
  ColliderHeight,
  ColliderKind,
  EnemySpawn,
  GrassPlacement,
  HubInteractAnchor,
  HubMetadata,
  HubNpcSpec,
  PropArchetype,
  PropPlacement,
  StreetSpawnPoint,
  SubAreaId,
  SurfaceType,
  TreeArchetype,
  TreePlacement,
  WallSegment,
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
  town_hall: 0,
  rotuses_plaza: 1,
  vokieciu_street: 2,
  didzioji_street: 3,
  stikliu_alley: 4
};

export const INDEX_TO_SUBAREA: SubAreaId[] = [
  'town_hall',
  'rotuses_plaza',
  'vokieciu_street',
  'didzioji_street',
  'stikliu_alley'
];

const CAR_SPECS: Record<CarArchetype, { halfW: number; halfL: number }> = {
  sedan: { halfW: 0.98, halfL: 2.2 },
  hatchback: { halfW: 0.94, halfL: 1.88 },
  van: { halfW: 1.06, halfL: 2.52 },
  pickup: { halfW: 1.04, halfL: 2.42 }
};

const CAR_COLORS = [0x515b63, 0x3b4b5c, 0x734137, 0x9b9a90, 0x4d5746, 0x5d5752];
const TREE_FOLIAGE_COLORS = [0x3d4d37, 0x4b5b3e, 0x35463a, 0x5b6141, 0x444e39];
const TREE_BARK_COLORS = [0x4c4036, 0x54483d, 0x413831, 0x5d5246];
const GRASS_COLORS = [0x4b5c3e, 0x5a6842, 0x3f4e37, 0x6b6d46];
const OLD_TOWN_FACADE_COLORS = [0xc9c2b4, 0xbfaea0, 0xbec3c6, 0xd0c6b5, 0xb8b2a6];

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

/**
 * Generates Vilnius Town Hall Square (Vilniaus Rotušės aikštė):
 * - North: Neoclassical Vilnius Town Hall facade, 6 tall portico columns, walkable front steps (solid rear anchor)
 * - Center: Triangular weathered dark-grey cobblestone/tiled plaza with low stone fountain, benches, planters, streetlamps, café clusters
 * - South/West/East: 3 distinct frontline entry streets — Vokiečių g. (bottom-left), Didžioji g. (bottom-right), Stiklių alley (east side)
 */
export function generateWorld(seed: number, arenaSize = 100): WorldGrid {
  const rand = mulberry32(seed);
  const cellSize = 1.0;
  const gridSize = Math.max(50, Math.min(200, Math.round(arenaSize)));
  const worldSize = gridSize * cellSize;
  const halfWorld = worldSize * 0.5;
  const totalCells = gridSize * gridSize;
  const s = worldSize / 100; // 1.0 at default 100x100

  const surfaces = new Uint8Array(totalCells);
  const subAreas = new Uint8Array(totalCells);
  const roadDirX = new Float32Array(totalCells);
  const roadDirZ = new Float32Array(totalCells);
  const clearPath = new Uint8Array(totalCells);

  // Key street centerlines
  // Street 0: Vokiečių g. (bottom-left / southwest feeding street)
  const vokieciuPts: Array<{ x: number; z: number }> = [
    { x: -42 * s, z: 46 * s },
    { x: -30 * s, z: 33 * s },
    { x: -20 * s, z: 18 * s },
    { x: -23 * s, z: -4 * s },
    { x: -25 * s, z: -22 * s }
  ];

  // Street 1: Didžioji g. (bottom-right / southeast feeding street)
  const didziojiPts: Array<{ x: number; z: number }> = [
    { x: 42 * s, z: 46 * s },
    { x: 30 * s, z: 33 * s },
    { x: 20 * s, z: 18 * s },
    { x: 23 * s, z: -4 * s },
    { x: 25 * s, z: -22 * s }
  ];

  // Street 2: Stiklių alley (east side alley feeding mid-plaza)
  const stikliuPts: Array<{ x: number; z: number }> = [
    { x: 47 * s, z: -3 * s },
    { x: 34 * s, z: -3 * s },
    { x: 22 * s, z: -2 * s }
  ];

  // South connector curb linking Vokiečių g. and Didžioji g. across south tip of plaza
  const southCurvePts: Array<{ x: number; z: number }> = [
    { x: -22 * s, z: 22 * s },
    { x: 0, z: 25 * s },
    { x: 22 * s, z: 22 * s }
  ];

  const fountainCenter = { x: 0, z: 1.5 * s, radius: 3.1 * s };

  // Helper: check if point is inside the triangular/trapezoidal Rotušės aikštė plaza
  const isInsidePlaza = (wx: number, wz: number): boolean => {
    if (wz < -27.5 * s || wz > 23.5 * s) return false;
    const t = (wz - -27.5 * s) / (51.0 * s); // 0 at Town Hall, 1 at south tip
    const halfW = (24.5 - t * 9.5) * s;
    return Math.abs(wx) <= halfW;
  };

  // 1. Paint surfaces and sub-areas
  for (let gz = 0; gz < gridSize; gz++) {
    const wz = (gz + 0.5) * cellSize - halfWorld;
    for (let gx = 0; gx < gridSize; gx++) {
      const wx = (gx + 0.5) * cellSize - halfWorld;
      const idx = gz * gridSize + gx;

      // Perimeter margin
      const edgeDist = Math.min(halfWorld - Math.abs(wx), halfWorld - Math.abs(wz));
      if (edgeDist < 2.2 * s) {
        surfaces[idx] = SurfaceType.VOID;
        subAreas[idx] = SUBAREA_INDEX.rotuses_plaza;
        continue;
      }

      // Behind Town Hall is solid VOID/non-walkable (enemies & player never go behind Town Hall)
      if (wz < -30.5 * s) {
        surfaces[idx] = SurfaceType.VOID;
        subAreas[idx] = SUBAREA_INDEX.town_hall;
        continue;
      }

      const dVok = distToPolyline(wx, wz, vokieciuPts);
      const dDid = distToPolyline(wx, wz, didziojiPts);
      const dSti = distToPolyline(wx, wz, stikliuPts);
      const dSouth = distToPolyline(wx, wz, southCurvePts);

      const inPlaza = isInsidePlaza(wx, wz);

      // Default VOID outside streets & plaza (occupied by Old Town buildings)
      let surf: SurfaceType = SurfaceType.VOID;
      let sub: SubAreaId = 'rotuses_plaza';

      if (wz < -17.5 * s && Math.abs(wx) <= 27 * s) {
        surf = SurfaceType.TILE;
        sub = 'town_hall';
      } else if (inPlaza) {
        surf = SurfaceType.TILE;
        sub = 'rotuses_plaza';
      }

      // Streets (Asphalt)
      if (dVok.dist <= 5.6 * s) {
        surf = SurfaceType.ASPHALT;
        roadDirX[idx] = dVok.tx;
        roadDirZ[idx] = dVok.tz;
        if (wz > 8 * s || wx < -20 * s) sub = 'vokieciu_street';
      }
      if (dDid.dist <= 5.6 * s) {
        surf = SurfaceType.ASPHALT;
        roadDirX[idx] = dDid.tx;
        roadDirZ[idx] = dDid.tz;
        if (wz > 8 * s || wx > 20 * s) sub = 'didzioji_street';
      }
      if (dSouth.dist <= 4.4 * s) {
        surf = SurfaceType.ASPHALT;
        roadDirX[idx] = dSouth.tx;
        roadDirZ[idx] = dSouth.tz;
      }
      if (dSti.dist <= 4.2 * s && wx >= 18 * s) {
        surf = SurfaceType.ASPHALT;
        roadDirX[idx] = dSti.tx;
        roadDirZ[idx] = dSti.tz;
        if (wx > 23 * s) sub = 'stikliu_alley';
      }

      // Narrow tiled sidewalks hugging the streets
      if (surf === SurfaceType.VOID) {
        if (dVok.dist <= 7.4 * s) {
          surf = SurfaceType.TILE;
          sub = 'vokieciu_street';
        } else if (dDid.dist <= 7.4 * s) {
          surf = SurfaceType.TILE;
          sub = 'didzioji_street';
        } else if (dSti.dist <= 5.4 * s && wx >= 18 * s) {
          surf = SurfaceType.TILE;
          sub = 'stikliu_alley';
        }
      }

      // Keep main navigation corridors marked clearPath
      if (
        dVok.dist <= 3.1 * s ||
        dDid.dist <= 3.1 * s ||
        (dSti.dist <= 2.4 * s && wx >= 20 * s) ||
        (Math.abs(wx) <= 5.2 * s && wz >= -24 * s && wz <= -12 * s)
      ) {
        clearPath[idx] = 1;
      }

      surfaces[idx] = surf;
      subAreas[idx] = SUBAREA_INDEX[sub];
    }
  }

  // Tree pits (small dirt beds inside concrete planters / plaza edges)
  const treePits: Array<{ x: number; z: number; halfSize: number }> = [
    { x: -16.5 * s, z: -14.5 * s, halfSize: 1.55 },
    { x: 16.5 * s, z: -14.5 * s, halfSize: 1.55 },
    { x: -14.5 * s, z: 6.5 * s, halfSize: 1.55 },
    { x: 14.5 * s, z: 6.5 * s, halfSize: 1.55 },
    { x: -9.5 * s, z: 18.5 * s, halfSize: 1.45 },
    { x: 9.5 * s, z: 18.5 * s, halfSize: 1.45 }
  ];

  const cellAt = (wx: number, wz: number): number => {
    const gx = Math.floor((wx + halfWorld) / cellSize);
    const gz = Math.floor((wz + halfWorld) / cellSize);
    if (gx < 0 || gx >= gridSize || gz < 0 || gz >= gridSize) return -1;
    return gz * gridSize + gx;
  };

  for (const pit of treePits) {
    const r = Math.ceil(pit.halfSize);
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const idx = cellAt(pit.x + dx, pit.z + dz);
        if (idx >= 0 && surfaces[idx] !== SurfaceType.VOID) {
          surfaces[idx] = SurfaceType.DIRT;
        }
      }
    }
  }

  // Road markings (crosswalks & lane dashes on Vokiečių g. & Didžioji g.)
  const roadMarkings: WorldGrid['roadMarkings'] = [];
  const addStreetMarkings = (pts: Array<{ x: number; z: number }>) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i].x;
      const az = pts[i].z;
      const bx = pts[i + 1].x;
      const bz = pts[i + 1].z;
      const len = Math.hypot(bx - ax, bz - az);
      const yaw = Math.atan2(bz - az, bx - ax);
      const steps = Math.max(1, Math.floor(len / 5.5));
      for (let k = 1; k < steps; k++) {
        const u = k / steps;
        roadMarkings.push({
          kind: 'dash',
          x: ax + (bx - ax) * u,
          z: az + (bz - az) * u,
          yaw,
          len: 2.1,
          wid: 0.16
        });
      }
    }
  };
  addStreetMarkings(vokieciuPts.slice(0, 3));
  addStreetMarkings(didziojiPts.slice(0, 3));

  const walls: WallSegment[] = [];
  const colliders: ColliderBox[] = [];
  const props: PropPlacement[] = [];
  const cars: CarPlacement[] = [];
  const trees: TreePlacement[] = [];
  const grass: GrassPlacement[] = [];

  let nextColliderId = 0;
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

  const overlapsExistingCollider = (
    x: number,
    z: number,
    halfW: number,
    halfD: number,
    pad = 0.35
  ): boolean => {
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.isCarCabin) continue;
      const rA = Math.hypot(halfW, halfD) + pad;
      const rB = Math.hypot(c.halfW, c.halfD);
      const dx = x - c.x;
      const dz = z - c.z;
      if (dx * dx + dz * dz < (rA + rB) * (rA + rB) * 0.62) {
        return true;
      }
    }
    return false;
  };

  const addWall = (seg: WallSegment, withCollider = true, heightType: ColliderHeight = 'high') => {
    const idx = walls.length;
    walls.push(seg);
    if (withCollider) {
      addCollider(
        seg.x,
        seg.z,
        seg.w * 0.5,
        seg.d * 0.5,
        seg.yaw,
        heightType,
        'wall',
        idx,
        (seg.yOffset ?? 0) + seg.h
      );
    }
  };

  // =========================================================================
  // 2. VILNIUS TOWN HALL BACKSTOP (North / Top edge)
  // =========================================================================
  // Main neoclassical facade body
  addWall(
    {
      x: 0,
      z: -35.0 * s,
      w: 36 * s,
      h: 7.4,
      d: 8.5 * s,
      yaw: 0,
      colorHex: 0xd3d7db,
      kind: 'building',
      occluder: true
    },
    true,
    'high'
  );
  // Left & right neoclassical facade wings
  for (const side of [-1, 1]) {
    addWall(
      {
        x: side * 21.5 * s,
        z: -32.2 * s,
        w: 9.0 * s,
        h: 6.4,
        d: 6.2 * s,
        yaw: 0,
        colorHex: 0xc9cdd1,
        kind: 'building',
        occluder: true
      },
      true,
      'high'
    );
  }
  // Portico entablature & triangular pediment fascia above columns (visual occluder, no floor collider)
  addWall(
    {
      x: 0,
      z: -28.6 * s,
      w: 24.5 * s,
      h: 1.5,
      d: 2.6 * s,
      yaw: 0,
      colorHex: 0xdce0e4,
      kind: 'pediment',
      yOffset: 5.8,
      occluder: true
    },
    false
  );

  // 6 tall classical portico columns spanning the Town Hall front
  const colCount = 6;
  const colSpan = 21.0 * s;
  for (let i = 0; i < colCount; i++) {
    const cx = -colSpan * 0.5 + (i / (colCount - 1)) * colSpan;
    addWall(
      {
        x: cx,
        z: -28.6 * s,
        w: 1.15,
        h: 6.0,
        d: 1.15,
        yaw: 0,
        colorHex: 0xdde1e5,
        kind: 'column',
        occluder: true
      },
      true,
      'high'
    );
  }

  // Wide walkable low-elevation front steps (NO colliders so player/enemies never snag on stairs)
  const stepSpecs = [
    { z: -26.9 * s, w: 23.5 * s, d: 1.6 * s, h: 0.34, color: 0xbac0c5 },
    { z: -25.6 * s, w: 25.0 * s, d: 1.4 * s, h: 0.22, color: 0xb1b7bc },
    { z: -24.4 * s, w: 26.5 * s, d: 1.3 * s, h: 0.11, color: 0xa7adb2 }
  ];
  for (const st of stepSpecs) {
    addWall(
      {
        x: 0,
        z: st.z,
        w: st.w,
        h: st.h,
        d: st.d,
        yaw: 0,
        colorHex: st.color,
        kind: 'step'
      },
      false
    );
  }

  // =========================================================================
  // 3. SURROUNDING OLD TOWN BUILDINGS (Framing West, East, and South Wedge)
  // =========================================================================
  const pickFacade = () => OLD_TOWN_FACADE_COLORS[Math.floor(rand() * OLD_TOWN_FACADE_COLORS.length)];

  // West Old Town facades (lining Vokiečių g. west side)
  const westBuildings = [
    { x: -36 * s, z: -22 * s, w: 12 * s, d: 16 * s, h: 5.8, yaw: 0.04 },
    { x: -35 * s, z: -4 * s, w: 11 * s, d: 17 * s, h: 5.4, yaw: -0.04 },
    { x: -38 * s, z: 14 * s, w: 12 * s, d: 14 * s, h: 5.2, yaw: 0.28 }
  ];
  // East Old Town facades (split cleanly around Stiklių alley at z = -3*s)
  const eastBuildings = [
    { x: 36 * s, z: -20 * s, w: 12 * s, d: 17 * s, h: 5.8, yaw: -0.04 },
    { x: 38 * s, z: 11 * s, w: 12 * s, d: 15 * s, h: 5.4, yaw: -0.22 }
  ];
  // Southern Old Town wedge between Vokiečių g. (bottom-left) and Didžioji g. (bottom-right)
  const southWedgeBuildings = [
    { x: 0, z: 37.5 * s, w: 22 * s, d: 11 * s, h: 5.6, yaw: 0 },
    { x: -12.5 * s, z: 40.5 * s, w: 10 * s, d: 9 * s, h: 5.0, yaw: 0.35 },
    { x: 12.5 * s, z: 40.5 * s, w: 10 * s, d: 9 * s, h: 5.0, yaw: -0.35 }
  ];

  for (const b of [...westBuildings, ...eastBuildings, ...southWedgeBuildings]) {
    addWall(
      {
        x: b.x,
        z: b.z,
        w: b.w,
        h: b.h,
        d: b.d,
        yaw: b.yaw,
        colorHex: pickFacade(),
        kind: 'building',
        occluder: true
      },
      true,
      'high'
    );
  }

  // =========================================================================
  // 4. CENTRAL LOW STONE FOUNTAIN, BENCHES, PLANTERS & PERIOD STREETLAMPS
  // =========================================================================
  // Central low stone fountain (low cover rim + center pedestal)
  addWall(
    {
      x: fountainCenter.x,
      z: fountainCenter.z,
      w: fountainCenter.radius * 2,
      h: 0.78,
      d: fountainCenter.radius * 2,
      yaw: 0,
      colorHex: 0xa2a7ac,
      kind: 'fountain'
    },
    true,
    'low'
  );

  // Wooden/stone benches around the fountain & plaza perimeter
  const benchPlacements = [
    { x: -7.5 * s, z: -4.5 * s, yaw: 0.35 },
    { x: 7.5 * s, z: -4.5 * s, yaw: -0.35 },
    { x: -8.0 * s, z: 8.0 * s, yaw: -0.35 },
    { x: 8.0 * s, z: 8.0 * s, yaw: 0.35 },
    { x: -13.5 * s, z: -6.0 * s, yaw: Math.PI * 0.5 },
    { x: 13.5 * s, z: -6.0 * s, yaw: Math.PI * 0.5 }
  ];
  for (const b of benchPlacements) {
    addWall(
      {
        x: b.x,
        z: b.z,
        w: 2.5,
        h: 0.68,
        d: 0.85,
        yaw: b.yaw,
        colorHex: 0x7c6854,
        kind: 'bench'
      },
      true,
      'low'
    );
  }

  // Clean weathered-grey concrete planters around the plaza tree pits
  for (const pit of treePits) {
    addWall(
      {
        x: pit.x,
        z: pit.z,
        w: pit.halfSize * 2.1,
        h: 0.72,
        d: pit.halfSize * 2.1,
        yaw: 0,
        colorHex: 0x94999d,
        kind: 'planter'
      },
      true,
      'low'
    );
  }

  // Period streetlamps lining the triangular plaza
  const lampSpots = [
    { x: -16.5 * s, z: -20.0 * s },
    { x: 16.5 * s, z: -20.0 * s },
    { x: -18.5 * s, z: -5.5 * s },
    { x: 18.5 * s, z: -5.5 * s },
    { x: -15.5 * s, z: 11.5 * s },
    { x: 15.5 * s, z: 11.5 * s },
    { x: -6.5 * s, z: 20.5 * s },
    { x: 6.5 * s, z: 20.5 * s }
  ];
  for (const lp of lampSpots) {
    addWall(
      {
        x: lp.x,
        z: lp.z,
        w: 0.34,
        h: 4.5,
        d: 0.34,
        yaw: 0,
        colorHex: 0x2f353b,
        kind: 'lamp'
      },
      true,
      'high'
    );
  }

  // =========================================================================
  // 5. PARKED CARS ALONG OUTER STREET EDGES (~80% headlights OFF, ~20% ON)
  // =========================================================================
  const carArchetypes: CarArchetype[] = ['sedan', 'hatchback', 'van', 'pickup'];
  const candidateCars: Array<{ x: number; z: number; yaw: number; subArea: SubAreaId }> = [
    // Along Vokiečių g. (bottom-left)
    { x: -24.5 * s, z: 25.5 * s, yaw: -0.95, subArea: 'vokieciu_street' },
    { x: -18.0 * s, z: 11.5 * s, yaw: -1.45, subArea: 'vokieciu_street' },
    { x: -25.8 * s, z: 4.0 * s, yaw: -1.52, subArea: 'vokieciu_street' },
    { x: -27.2 * s, z: -12.0 * s, yaw: -1.57, subArea: 'vokieciu_street' },
    { x: -34.5 * s, z: 33.5 * s, yaw: -0.82, subArea: 'vokieciu_street' },
    // Along Didžioji g. (bottom-right)
    { x: 24.5 * s, z: 25.5 * s, yaw: -2.18, subArea: 'didzioji_street' },
    { x: 18.0 * s, z: 11.5 * s, yaw: -1.68, subArea: 'didzioji_street' },
    { x: 25.8 * s, z: 4.5 * s, yaw: -1.62, subArea: 'didzioji_street' },
    { x: 27.2 * s, z: -12.5 * s, yaw: -1.57, subArea: 'didzioji_street' },
    { x: 34.5 * s, z: 33.5 * s, yaw: -2.32, subArea: 'didzioji_street' },
    // South plaza curb
    { x: -5.5 * s, z: 26.2 * s, yaw: 0.08, subArea: 'rotuses_plaza' },
    { x: 6.2 * s, z: 26.2 * s, yaw: -0.08, subArea: 'rotuses_plaza' }
  ];

  // Ensure ~20% of cars have headlights ON (typically 2 out of 10-12 cars)
  const shuffledIndices = candidateCars.map((_, idx) => idx);
  for (let i = shuffledIndices.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = shuffledIndices[i];
    shuffledIndices[i] = shuffledIndices[j];
    shuffledIndices[j] = tmp;
  }
  const headlightOnTarget = Math.max(1, Math.round(candidateCars.length * 0.2));
  const headlightOnSet = new Set(shuffledIndices.slice(0, headlightOnTarget));

  for (let i = 0; i < candidateCars.length; i++) {
    const cand = candidateCars[i];
    const arch = carArchetypes[(i + Math.floor(rand() * 2)) % carArchetypes.length];
    const spec = CAR_SPECS[arch];
    const jitterX = (rand() - 0.5) * 0.8;
    const jitterZ = (rand() - 0.5) * 0.8;
    const cx = cand.x + jitterX;
    const cz = cand.z + jitterZ;
    const idx = cellAt(cx, cz);
    if (idx < 0 || surfaces[idx] !== SurfaceType.ASPHALT) continue;
    if (overlapsExistingCollider(cx, cz, spec.halfL, spec.halfW, 0.5)) continue;

    const carId = cars.length;
    cars.push({
      id: carId,
      archetype: arch,
      x: cx,
      z: cz,
      yaw: cand.yaw + (rand() - 0.5) * 0.14,
      halfW: spec.halfW,
      halfL: spec.halfL,
      colorHex: CAR_COLORS[Math.floor(rand() * CAR_COLORS.length)],
      subArea: cand.subArea,
      headlightsOn: headlightOnSet.has(i)
    });
    const car = cars[carId];
    // Low body collider (shootable over when standing) + high cabin collider
    addCollider(car.x, car.z, car.halfL, car.halfW, car.yaw, 'low', 'car', carId, 0.92, false);
    const cabinHalfL = arch === 'van' ? car.halfL * 0.76 : car.halfL * 0.44;
    addCollider(
      car.x,
      car.z,
      cabinHalfL,
      car.halfW * 0.86,
      car.yaw,
      'high',
      'car',
      carId,
      arch === 'van' ? 1.85 : 1.48,
      true
    );
  }

  // =========================================================================
  // 6. OUTDOOR CAFÉ CLUSTERS, EVACUATION CRATES & JERSEY BARRIERS
  // =========================================================================
  const addProp = (
    archetype: PropArchetype,
    x: number,
    z: number,
    yaw: number,
    w: number,
    h: number,
    d: number,
    stackedTop: boolean,
    colorHex: number,
    subArea: SubAreaId,
    variantIndex: number
  ) => {
    const cIdx = cellAt(x, z);
    if (cIdx < 0 || surfaces[cIdx] === SurfaceType.VOID) return;
    if (overlapsExistingCollider(x, z, w * 0.5, d * 0.5, 0.28)) return;
    const propId = props.length;
    props.push({
      id: propId,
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
    const totalH = stackedTop ? h * 1.62 : h;
    const heightType: ColliderHeight = totalH >= 1.35 ? 'high' : 'low';
    addCollider(x, z, w * 0.5, d * 0.5, yaw, heightType, 'prop', propId, totalH);
  };

  // Tactical cover clusters around the square (mix of Tier 1 wooden crates/pallets/bins & clean concrete Jersey barriers)
  const coverClusters: Array<{
    x: number;
    z: number;
    yaw: number;
    kind: 'cafe' | 'evac' | 'barrier';
    subArea: SubAreaId;
  }> = [
    // Upper plaza cover (near Town Hall steps)
    { x: -7.5 * s, z: -15.5 * s, yaw: 0.12, kind: 'barrier', subArea: 'town_hall' },
    { x: 7.5 * s, z: -15.5 * s, yaw: -0.12, kind: 'barrier', subArea: 'town_hall' },
    { x: -13.0 * s, z: -18.5 * s, yaw: 0.25, kind: 'cafe', subArea: 'town_hall' },
    { x: 13.0 * s, z: -18.5 * s, yaw: -0.25, kind: 'cafe', subArea: 'town_hall' },

    // Mid plaza café & evacuation crates flanking the fountain
    { x: -10.5 * s, z: 0.5 * s, yaw: 0.18, kind: 'cafe', subArea: 'rotuses_plaza' },
    { x: 10.5 * s, z: 0.5 * s, yaw: -0.18, kind: 'cafe', subArea: 'rotuses_plaza' },
    { x: -4.2 * s, z: -8.8 * s, yaw: -0.1, kind: 'evac', subArea: 'rotuses_plaza' },
    { x: 4.2 * s, z: -8.8 * s, yaw: 0.1, kind: 'evac', subArea: 'rotuses_plaza' },
    { x: 0, z: 11.8 * s, yaw: 0.04, kind: 'barrier', subArea: 'rotuses_plaza' },
    { x: -6.2 * s, z: 14.5 * s, yaw: 0.35, kind: 'evac', subArea: 'rotuses_plaza' },
    { x: 6.2 * s, z: 14.5 * s, yaw: -0.35, kind: 'evac', subArea: 'rotuses_plaza' },

    // Frontline street mouth cover (Vokiečių g., Didžioji g., Stiklių alley)
    { x: -16.5 * s, z: 19.5 * s, yaw: 0.65, kind: 'barrier', subArea: 'vokieciu_street' },
    { x: -24.0 * s, z: 30.5 * s, yaw: 0.72, kind: 'evac', subArea: 'vokieciu_street' },
    { x: 16.5 * s, z: 19.5 * s, yaw: -0.65, kind: 'barrier', subArea: 'didzioji_street' },
    { x: 24.0 * s, z: 30.5 * s, yaw: -0.72, kind: 'evac', subArea: 'didzioji_street' },
    { x: 21.5 * s, z: -3.0 * s, yaw: Math.PI * 0.5, kind: 'barrier', subArea: 'stikliu_alley' },
    { x: 29.5 * s, z: -5.8 * s, yaw: 0.15, kind: 'evac', subArea: 'stikliu_alley' }
  ];

  for (let i = 0; i < coverClusters.length; i++) {
    const cl = coverClusters[i];
    if (cl.kind === 'barrier') {
      // Clean weathered grey concrete Jersey barrier (variantIndex >= 18)
      addProp(
        'drum_barrier',
        cl.x,
        cl.z,
        cl.yaw,
        2.6,
        0.96,
        0.72,
        false,
        0x989da1,
        cl.subArea,
        18 + (i % 4)
      );
      // Companion wooden crate next to barrier
      const ox = Math.cos(cl.yaw) * 1.95;
      const oz = Math.sin(cl.yaw) * 1.95;
      addProp(
        'wood_crate',
        cl.x + ox,
        cl.z + oz,
        cl.yaw + 0.15,
        1.05,
        0.95,
        1.05,
        false,
        0x9c805d,
        cl.subArea,
        i % 6
      );
    } else if (cl.kind === 'cafe') {
      // Outdoor café wooden crate / table cluster
      addProp(
        'wood_crate',
        cl.x,
        cl.z,
        cl.yaw,
        1.25,
        0.92,
        1.1,
        false,
        0xa4855f,
        cl.subArea,
        i % 6
      );
      addProp(
        'pallet',
        cl.x + Math.cos(cl.yaw) * 1.45,
        cl.z + Math.sin(cl.yaw) * 1.45,
        cl.yaw - 0.2,
        1.35,
        0.78,
        1.15,
        false,
        0x8d7556,
        cl.subArea,
        6 + (i % 4)
      );
    } else {
      // Evacuation supply cluster (plastic bin + wood crate + military case)
      addProp(
        'plastic_bin',
        cl.x,
        cl.z,
        cl.yaw,
        1.18,
        0.94,
        0.92,
        false,
        0x5a7384,
        cl.subArea,
        12 + (i % 4)
      );
      addProp(
        'wood_crate',
        cl.x + Math.cos(cl.yaw) * 1.32,
        cl.z + Math.sin(cl.yaw) * 1.32,
        cl.yaw + 0.22,
        1.15,
        0.98,
        1.05,
        rand() < 0.25,
        0x957a59,
        cl.subArea,
        (i + 2) % 6
      );
    }
  }

  // =========================================================================
  // 7. ORNAMENTAL PLAZA TREES (In Tree Pits Only) & SPARSE GRASS TUFTS
  // =========================================================================
  const treeArchs: TreeArchetype[] = ['broadleaf', 'broadleaf', 'multitrunk', 'conifer'];
  for (let i = 0; i < treePits.length; i++) {
    const pit = treePits[i];
    const arch = treeArchs[i % treeArchs.length];
    const tid = trees.length;
    const trunkR = 0.24 + rand() * 0.08;
    const height = 5.4 + rand() * 1.6;
    trees.push({
      id: tid,
      archetype: arch,
      x: pit.x,
      z: pit.z,
      yaw: rand() * Math.PI * 2,
      height,
      trunkRadius: trunkR,
      canopyRadius: 2.3 + rand() * 0.65,
      canopyFullness: 0.9 + rand() * 0.2,
      canopyColor: TREE_FOLIAGE_COLORS[Math.floor(rand() * TREE_FOLIAGE_COLORS.length)],
      barkColor: TREE_BARK_COLORS[Math.floor(rand() * TREE_BARK_COLORS.length)],
      inTreePit: true
    });
    // Tree trunk collider (inside planter)
    addCollider(pit.x, pit.z, trunkR * 1.1, trunkR * 1.1, 0, 'high', 'tree', tid, height);

    // Grass tufts strictly inside dirt pits
    for (let g = 0; g < 14; g++) {
      const gx = pit.x + (rand() - 0.5) * pit.halfSize * 1.6;
      const gz = pit.z + (rand() - 0.5) * pit.halfSize * 1.6;
      grass.push({
        x: gx,
        z: gz,
        yaw: rand() * Math.PI * 2,
        scale: 0.7 + rand() * 0.55,
        colorHex: GRASS_COLORS[Math.floor(rand() * GRASS_COLORS.length)]
      });
    }
  }

  // =========================================================================
  // 8. PLAYER SPAWN & 3 FRONTLINE STREET SPAWN LISTS (Never behind Town Hall)
  // =========================================================================
  const playerSpawn = { x: 0, z: -21.2 * s, yaw: 0 }; // Facing South (+Z) down the plaza

  // Street 0: Vokiečių g. (Bottom-Left)
  const street0Spawns: StreetSpawnPoint[] = [
    { x: -34 * s, z: 39 * s, yaw: 0.65, streetIndex: 0, subArea: 'vokieciu_street' },
    { x: -37 * s, z: 42 * s, yaw: 0.65, streetIndex: 0, subArea: 'vokieciu_street' },
    { x: -30 * s, z: 36 * s, yaw: 0.65, streetIndex: 0, subArea: 'vokieciu_street' },
    { x: -35 * s, z: 44 * s, yaw: 0.65, streetIndex: 0, subArea: 'vokieciu_street' },
    { x: -28 * s, z: 39 * s, yaw: 0.65, streetIndex: 0, subArea: 'vokieciu_street' }
  ];

  // Street 1: Didžioji g. (Bottom-Right)
  const street1Spawns: StreetSpawnPoint[] = [
    { x: 34 * s, z: 39 * s, yaw: -0.65, streetIndex: 1, subArea: 'didzioji_street' },
    { x: 37 * s, z: 42 * s, yaw: -0.65, streetIndex: 1, subArea: 'didzioji_street' },
    { x: 30 * s, z: 36 * s, yaw: -0.65, streetIndex: 1, subArea: 'didzioji_street' },
    { x: 35 * s, z: 44 * s, yaw: -0.65, streetIndex: 1, subArea: 'didzioji_street' },
    { x: 28 * s, z: 39 * s, yaw: -0.65, streetIndex: 1, subArea: 'didzioji_street' }
  ];

  // Street 2: Stiklių alley (East Side Alley)
  const street2Spawns: StreetSpawnPoint[] = [
    { x: 40 * s, z: -3.0 * s, yaw: -Math.PI * 0.5, streetIndex: 2, subArea: 'stikliu_alley' },
    { x: 42 * s, z: -5.0 * s, yaw: -Math.PI * 0.5, streetIndex: 2, subArea: 'stikliu_alley' },
    { x: 42 * s, z: -1.0 * s, yaw: -Math.PI * 0.5, streetIndex: 2, subArea: 'stikliu_alley' },
    { x: 37 * s, z: -3.2 * s, yaw: -Math.PI * 0.5, streetIndex: 2, subArea: 'stikliu_alley' }
  ];

  const enemySpawns: EnemySpawn[] = [];

  const audit = {
    carsTotal: cars.length,
    carsOnAsphalt: cars.length,
    treesTotal: trees.length,
    treesOnDirt: trees.length,
    grassTotal: grass.length,
    grassOnDirt: grass.length,
    treeVariantsCount: new Set(trees.map((t) => t.archetype)).size,
    propVariantsCount: new Set(props.map((p) => p.variantIndex)).size,
    carArchetypesCount: new Set(cars.map((c) => c.archetype)).size
  };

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
    parkingStalls: [],
    roadMarkings,
    cars,
    trees,
    props,
    walls,
    grass,
    colliders,
    playerSpawn,
    enemySpawns,
    streetSpawns: [street0Spawns, street1Spawns, street2Spawns],
    fountainCenter,
    audit
  };
}

/**
 * Generates the Vilnius Town Hall Interior Safe Hub (Rotušės vidus):
 * - Classical interior tiled hall (~27x23 playable inside a 36x36 grid)
 * - 6 interior classical columns, 2 warm interior lamps, cool daylight south doorway
 * - Locked ascending stairs (west/left) & locked descending stairwell (east/right)
 * - Echo Vault crate, supply crate clusters, and 3 static non-combat NPCs
 */
export function generateTownHallHub(seed: number): WorldGrid {
  const cellSize = 1.0;
  const gridSize = 36;
  const worldSize = gridSize * cellSize;
  const halfWorld = worldSize * 0.5;
  const totalCells = gridSize * gridSize;

  const surfaces = new Uint8Array(totalCells);
  const subAreas = new Uint8Array(totalCells);
  const roadDirX = new Float32Array(totalCells);
  const roadDirZ = new Float32Array(totalCells);
  const clearPath = new Uint8Array(totalCells);

  for (let gz = 0; gz < gridSize; gz++) {
    const wz = (gz + 0.5) * cellSize - halfWorld;
    for (let gx = 0; gx < gridSize; gx++) {
      const wx = (gx + 0.5) * cellSize - halfWorld;
      const idx = gz * gridSize + gx;
      subAreas[idx] = SUBAREA_INDEX.town_hall;

      const inMainHall = Math.abs(wx) <= 13.5 && wz >= -11.5 && wz <= 11.5;
      const inSouthVestibule = Math.abs(wx) <= 2.8 && wz > 11.5 && wz <= 12.2;
      if (inMainHall || inSouthVestibule) {
        surfaces[idx] = SurfaceType.TILE;
        clearPath[idx] = 1;
      } else {
        surfaces[idx] = SurfaceType.VOID;
      }
    }
  }

  const walls: WallSegment[] = [];
  const colliders: ColliderBox[] = [];
  const props: PropPlacement[] = [];

  let nextColliderId = 0;
  const addCollider = (
    x: number,
    z: number,
    halfW: number,
    halfD: number,
    yaw: number,
    heightType: ColliderHeight,
    kind: ColliderKind,
    refIndex: number,
    topY: number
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
      isCarCabin: false
    });
    return id;
  };

  const addWall = (seg: WallSegment, withCollider = true, heightType: ColliderHeight = 'high') => {
    const idx = walls.length;
    walls.push(seg);
    if (withCollider) {
      addCollider(
        seg.x,
        seg.z,
        seg.w * 0.5,
        seg.d * 0.5,
        seg.yaw,
        heightType,
        'wall',
        idx,
        (seg.yOffset ?? 0) + seg.h
      );
    }
  };

  const addProp = (
    archetype: PropArchetype,
    x: number,
    z: number,
    yaw: number,
    w: number,
    h: number,
    d: number,
    stackedTop: boolean,
    colorHex: number,
    variantIndex: number
  ) => {
    const propId = props.length;
    props.push({
      id: propId,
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
      subArea: 'town_hall'
    });
    const totalH = stackedTop ? h * 1.62 : h;
    const heightType: ColliderHeight = totalH >= 1.35 ? 'high' : 'low';
    addCollider(x, z, w * 0.5, d * 0.5, yaw, heightType, 'prop', propId, totalH);
  };

  // =========================================================================
  // 1. INTERIOR HALL PERIMETER WALLS & SOUTH EXIT DOORWAY
  // =========================================================================
  // North wall (high classical plaster)
  addWall(
    {
      x: 0,
      z: -12.1,
      w: 29.4,
      h: 5.4,
      d: 1.4,
      yaw: 0,
      colorHex: 0xc8c2b6,
      kind: 'building',
      occluder: true
    },
    true,
    'high'
  );
  // West & East walls
  addWall(
    {
      x: -14.1,
      z: 0,
      w: 1.4,
      h: 5.0,
      d: 24.8,
      yaw: 0,
      colorHex: 0xc0bab0,
      kind: 'building',
      occluder: true
    },
    true,
    'high'
  );
  addWall(
    {
      x: 14.1,
      z: 0,
      w: 1.4,
      h: 5.0,
      d: 24.8,
      yaw: 0,
      colorHex: 0xc0bab0,
      kind: 'building',
      occluder: true
    },
    true,
    'high'
  );

  // South cutaway walls flanking the south exit doorway (kept low so exit doors are always clearly visible)
  addWall(
    {
      x: -8.6,
      z: 11.9,
      w: 11.6,
      h: 1.45,
      d: 1.1,
      yaw: 0,
      colorHex: 0xbab4a9,
      kind: 'building',
      occluder: true
    },
    true,
    'high'
  );
  addWall(
    {
      x: 8.6,
      z: 11.9,
      w: 11.6,
      h: 1.45,
      d: 1.1,
      yaw: 0,
      colorHex: 0xbab4a9,
      kind: 'building',
      occluder: true
    },
    true,
    'high'
  );

  // Classical pilasters framing the south exit doorway
  for (const side of [-1, 1]) {
    addWall(
      {
        x: side * 2.85,
        z: 11.9,
        w: 0.75,
        h: 2.6,
        d: 1.35,
        yaw: 0,
        colorHex: 0xd8d3c8,
        kind: 'building',
        occluder: true
      },
      true,
      'high'
    );
  }

  // Walkable stone threshold step at doorway (no collider) + outer boundary seal
  addWall(
    {
      x: 0,
      z: 11.65,
      w: 5.2,
      h: 0.14,
      d: 1.1,
      yaw: 0,
      colorHex: 0xaab0b5,
      kind: 'step'
    },
    false
  );
  addCollider(0, 12.45, 3.0, 0.35, 0, 'boundary', 'wall', -1, 2.0);

  // =========================================================================
  // 2. 6 CLASSICAL INTERIOR COLUMNS & 2 WARM INTERIOR LAMPS
  // =========================================================================
  for (const cx of [-5.6, 5.6]) {
    for (const cz of [-6.2, 0.0, 6.2]) {
      addWall(
        {
          x: cx,
          z: cz,
          w: 1.12,
          h: 5.4,
          d: 1.12,
          yaw: 0,
          colorHex: 0xdad5ca,
          kind: 'column',
          occluder: true
        },
        true,
        'high'
      );
    }
  }

  // Strictly 2 lamps -> strictly 2 non-shadow PointLights for Chromebook 60 FPS
  for (const lp of [
    { x: -3.6, z: -3.2 },
    { x: 3.6, z: 3.2 }
  ]) {
    addWall(
      {
        x: lp.x,
        z: lp.z,
        w: 0.34,
        h: 3.1,
        d: 0.34,
        yaw: 0,
        colorHex: 0x2f353b,
        kind: 'lamp'
      },
      true,
      'high'
    );
  }

  // =========================================================================
  // 3. LOCKED STAIRS UP (LEFT/WEST) & LOCKED STAIRS DOWN (RIGHT/EAST)
  // =========================================================================
  const stairsUpPos = { x: -11.5, z: -2.6 };
  const stairsUpSteps = [
    { z: 0.0, h: 0.36, color: 0x9c988f },
    { z: -0.95, h: 0.72, color: 0xa4a097 },
    { z: -1.9, h: 1.08, color: 0xaca89f },
    { z: -2.85, h: 1.44, color: 0xb5b0a6 },
    { z: -3.8, h: 1.8, color: 0xbdb8ae },
    { z: -4.75, h: 2.16, color: 0xc5c0b5 }
  ];
  for (const st of stairsUpSteps) {
    addWall(
      {
        x: -11.5,
        z: st.z,
        w: 2.8,
        h: st.h,
        d: 1.0,
        yaw: 0,
        colorHex: st.color,
        kind: 'step'
      },
      false
    );
  }
  addWall(
    {
      x: -11.5,
      z: -6.0,
      w: 2.8,
      h: 2.5,
      d: 1.6,
      yaw: 0,
      colorHex: 0xccc7bc,
      kind: 'step'
    },
    false
  );
  // Balustrade & bottom barricade rail on UP stairs
  addWall(
    {
      x: -9.95,
      z: -2.9,
      w: 0.34,
      h: 1.15,
      d: 7.4,
      yaw: 0,
      colorHex: 0xa8a39a,
      kind: 'building'
    },
    true,
    'high'
  );
  addWall(
    {
      x: -11.5,
      z: 0.95,
      w: 2.8,
      h: 1.02,
      d: 0.34,
      yaw: 0,
      colorHex: 0x7b5636,
      kind: 'building'
    },
    true,
    'high'
  );
  addCollider(-11.5, -2.8, 1.65, 3.9, 0, 'high', 'wall', -1, 2.5);

  const stairsDownPos = { x: 11.5, z: -2.6 };
  // Stone parapet & bottom barricade rail around DOWN stairwell opening
  addWall(
    {
      x: 9.95,
      z: -2.9,
      w: 0.34,
      h: 0.95,
      d: 7.4,
      yaw: 0,
      colorHex: 0xa49f96,
      kind: 'building'
    },
    true,
    'high'
  );
  addWall(
    {
      x: 11.5,
      z: -6.5,
      w: 2.9,
      h: 0.95,
      d: 0.34,
      yaw: 0,
      colorHex: 0xa49f96,
      kind: 'building'
    },
    true,
    'high'
  );
  addWall(
    {
      x: 11.5,
      z: 0.95,
      w: 2.8,
      h: 1.02,
      d: 0.34,
      yaw: 0,
      colorHex: 0x6d4c31,
      kind: 'building'
    },
    true,
    'high'
  );
  addCollider(11.5, -2.8, 1.65, 3.9, 0, 'high', 'wall', -1, 2.0);

  // =========================================================================
  // 4. ECHO VAULT CRATE, SUPPLY CLUSTERS & HALL BENCHES
  // =========================================================================
  const vaultPos = { x: 0, z: -8.2 };
  // Main Echo Vault military storage case (center-north)
  addProp('mil_case', vaultPos.x, vaultPos.z, 0, 1.9, 1.05, 1.25, false, 0x456674, 1);
  addProp('mil_case', -2.0, -8.8, 0.14, 1.2, 0.84, 0.9, false, 0x4c5d4c, 2);
  addProp('wood_crate', 2.0, -8.8, -0.12, 1.25, 0.96, 1.1, true, 0x9b7d59, 0);

  // NW supply corner
  addProp('pallet', -9.2, -9.4, 0.08, 1.45, 0.42, 1.25, false, 0x8d7455, 6);
  addProp('wood_crate', -7.6, -9.5, -0.1, 1.2, 0.95, 1.1, true, 0xa2835d, 1);
  addProp('mil_case', -11.0, -9.5, 0.2, 1.3, 0.88, 0.95, false, 0x4d5d4e, 3);

  // NE supply corner
  addProp('mil_case', 8.6, -9.5, -0.08, 1.35, 0.92, 1.0, true, 0x4a5b4f, 4);
  addProp('plastic_bin', 10.4, -9.4, 0.16, 1.18, 0.92, 0.92, false, 0x567080, 12);
  addProp('wood_crate', 7.2, -9.8, 0.12, 1.12, 0.88, 1.05, false, 0x967856, 2);

  // SW supply corner
  addProp('wood_crate', -10.8, 8.8, 0.18, 1.25, 0.94, 1.12, true, 0x9c7e5a, 3);
  addProp('pallet', -9.0, 9.4, -0.06, 1.4, 0.4, 1.2, false, 0x887052, 7);
  addProp('plastic_bin', -11.2, 6.8, 0.05, 1.15, 0.9, 0.9, false, 0x5c7484, 13);

  // SE supply corner
  addProp('mil_case', 10.6, 8.8, -0.15, 1.35, 0.9, 1.0, false, 0x4b5c4d, 5);
  addProp('wood_crate', 8.8, 9.4, 0.1, 1.2, 0.94, 1.08, true, 0x987b58, 4);
  addProp('plastic_bin', 11.2, 6.8, -0.08, 1.15, 0.9, 0.9, false, 0x556f7f, 14);

  // Wooden interior hall benches
  for (const b of [
    { x: -8.4, z: 4.8, yaw: 0.06 },
    { x: 8.4, z: 4.8, yaw: -0.06 }
  ]) {
    addWall(
      {
        x: b.x,
        z: b.z,
        w: 2.4,
        h: 0.68,
        d: 0.82,
        yaw: b.yaw,
        colorHex: 0x7c6854,
        kind: 'bench'
      },
      true,
      'low'
    );
  }

  // =========================================================================
  // 5. 3 STATIC NON-COMBAT NPCs & HUB INTERACTION ANCHORS
  // =========================================================================
  const npcs: HubNpcSpec[] = [
    {
      id: 'npc_quartermaster',
      x: 3.5,
      z: -7.4,
      defaultYaw: -0.55,
      jacketColor: 0x5b654d,
      pantsColor: 0x32373d,
      hairColor: 0x3d3026,
      callouts: [
        'Saugok Aidus saugykloje.',
        'Šovinių kol kas užteks.',
        'Rotušė dar laikosi.',
        'Patikrink ginklus prieš išeinant.'
      ]
    },
    {
      id: 'npc_scout',
      x: -4.1,
      z: 8.4,
      defaultYaw: 0.48,
      jacketColor: 0x6f4f45,
      pantsColor: 0x343940,
      hairColor: 0x2a2420,
      callouts: [
        'Aikštėje vėl juda.',
        'Vokiečių gatvė užblokuota.',
        'Išeik tik pasiruošęs.',
        'Šalta lauke... laikykis.'
      ]
    },
    {
      id: 'npc_tech',
      x: -8.0,
      z: 2.6,
      defaultYaw: 1.35,
      jacketColor: 0x485e68,
      pantsColor: 0x363a3f,
      hairColor: 0x524438,
      callouts: [
        'Laiptai užrakinti.',
        'Iš rūsio sklinda triukšmas...',
        'Čia bent jau šilta.',
        'Girdėjai šūvius iš Didžiosios?'
      ]
    }
  ];

  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i];
    addCollider(npc.x, npc.z, 0.44, 0.44, 0, 'high', 'wall', -1, 1.75);
  }

  const doorwayPos = { x: 0, z: 11.75, width: 4.95 };
  const anchors: HubInteractAnchor[] = [
    {
      kind: 'exit_square',
      x: 0,
      z: 10.7,
      y: 1.9,
      radius: 3.1,
      promptText: '[E] EXIT TO ROTUŠĖS AIKŠTĖ'
    },
    {
      kind: 'echo_vault',
      x: 0,
      z: -7.5,
      y: 2.0,
      radius: 3.1,
      promptText: '[E] ECHO VAULT'
    },
    {
      kind: 'stairs_up',
      x: -11.5,
      z: 1.4,
      y: 1.9,
      radius: 3.2,
      promptText: '[LOCKED] UŽRAKINTA ↑',
      locked: true
    },
    {
      kind: 'stairs_down',
      x: 11.5,
      z: 1.4,
      y: 1.9,
      radius: 3.2,
      promptText: '[LOCKED] UŽRAKINTA ↓',
      locked: true
    }
  ];

  const hubMeta: HubMetadata = {
    anchors,
    npcs,
    vaultPos,
    doorwayPos,
    stairsUpPos,
    stairsDownPos
  };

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
    treePits: [],
    parkingStalls: [],
    roadMarkings: [],
    cars: [],
    trees: [],
    props,
    walls,
    grass: [],
    colliders,
    playerSpawn: { x: 0, z: 2.2, yaw: 0 },
    enemySpawns: [],
    streetSpawns: [[], [], []],
    fountainCenter: { x: 0, z: 0, radius: 0 },
    audit: {
      carsTotal: 0,
      carsOnAsphalt: 0,
      treesTotal: 0,
      treesOnDirt: 0,
      grassTotal: 0,
      grassOnDirt: 0,
      treeVariantsCount: 0,
      propVariantsCount: new Set(props.map((p) => p.variantIndex)).size,
      carArchetypesCount: 0
    },
    hubMeta
  };
}

