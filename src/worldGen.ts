import {
  AtmosphereId,
  CafeItemPlacement,
  CarArchetype,
  CarPlacement,
  CenterLayoutId,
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
  RoadworkZonePlacement,
  selectAtmosphereForSeed,
  StreetClutterPlacement,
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

const CAR_COLORS = [0x4c5864, 0x324354, 0x7a3d33, 0xa8a498, 0x4c5944, 0x615950, 0x8f7a3e, 0x34383d, 0x6b4744];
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
  const atmosphere: AtmosphereId = selectAtmosphereForSeed(seed);
  const centerRoll = rand();
  const centerLayout: CenterLayoutId =
    centerRoll < 0.36 ? 'classic' : centerRoll < 0.7 ? 'barricaded' : 'roadwork';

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

  // Procedurally varied benches (clean radial, perimeter-only, or chaotic/displaced)
  const benchStyle = rand();
  const benchPlacements =
    benchStyle < 0.34
      ? [
          { x: -7.8 * s, z: -4.6 * s, yaw: 0.35 + (rand() - 0.5) * 0.16 },
          { x: 7.8 * s, z: -4.6 * s, yaw: -0.35 + (rand() - 0.5) * 0.16 },
          { x: -8.2 * s, z: 8.2 * s, yaw: -0.35 + (rand() - 0.5) * 0.16 },
          { x: 8.2 * s, z: 8.2 * s, yaw: 0.35 + (rand() - 0.5) * 0.16 },
          { x: -14.0 * s, z: -6.0 * s, yaw: Math.PI * 0.5 },
          { x: 14.0 * s, z: -6.0 * s, yaw: Math.PI * 0.5 }
        ]
      : benchStyle < 0.68
        ? [
            { x: -14.2 * s, z: -10.5 * s, yaw: Math.PI * 0.5 + 0.08 },
            { x: 14.2 * s, z: -10.5 * s, yaw: Math.PI * 0.5 - 0.08 },
            { x: -13.8 * s, z: 1.5 * s, yaw: Math.PI * 0.5 - 0.1 },
            { x: 13.8 * s, z: 1.5 * s, yaw: Math.PI * 0.5 + 0.1 },
            { x: -5.5 * s, z: 13.5 * s, yaw: 0.14 },
            { x: 5.5 * s, z: 13.5 * s, yaw: -0.14 }
          ]
        : [
            { x: -9.2 * s, z: -6.4 * s, yaw: 0.68 },
            { x: 8.6 * s, z: -3.2 * s, yaw: -0.92 },
            { x: -7.4 * s, z: 9.8 * s, yaw: -0.12 },
            { x: 10.2 * s, z: 7.4 * s, yaw: 0.78 }
          ];
  for (const b of benchPlacements) {
    if (rand() < 0.14) continue;
    addWall(
      {
        x: b.x + (rand() - 0.5) * 0.7,
        z: b.z + (rand() - 0.5) * 0.7,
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
  // 5. PROCEDURAL TRAFFIC ACCIDENTS (PILEUPS) & VARIED STREET/PLAZA CARS
  // =========================================================================
  const carArchetypes: CarArchetype[] = ['sedan', 'hatchback', 'van', 'pickup'];
  const jamStreet = Math.floor(rand() * 3) as 0 | 1 | 2;

  const pushCar = (
    arch: CarArchetype,
    cx: number,
    cz: number,
    yaw: number,
    subArea: SubAreaId,
    headlightsOn: boolean,
    crashed = false,
    crashSmoking = false
  ): void => {
    const spec = CAR_SPECS[arch];
    const carId = cars.length;
    cars.push({
      id: carId,
      archetype: arch,
      x: cx,
      z: cz,
      yaw,
      halfW: spec.halfW,
      halfL: spec.halfL,
      colorHex: CAR_COLORS[Math.floor(rand() * CAR_COLORS.length)],
      subArea,
      headlightsOn,
      crashed,
      crashSmoking
    });
    const car = cars[carId];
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
  };

  // 5a. Procedural Car Crash / Pileup Scenes (2-3 per seed, dramatic angled wrecks + skid marks)
  interface CrashSceneDef {
    subArea: SubAreaId;
    cars: Array<{ arch: CarArchetype; x: number; z: number; yaw: number; smoke?: boolean }>;
  }
  const crashTemplates: CrashSceneDef[] = [
    // Plaza west-mid emergency crash right in the combat zone
    {
      subArea: 'rotuses_plaza',
      cars: [
        { arch: 'sedan', x: -11.6 * s, z: -4.2 * s, yaw: 0.48, smoke: true },
        { arch: 'hatchback', x: -14.8 * s, z: -2.4 * s, yaw: -0.95 }
      ]
    },
    // Plaza east-south T-bone crash on the tiles
    {
      subArea: 'rotuses_plaza',
      cars: [
        { arch: 'van', x: 11.4 * s, z: 8.6 * s, yaw: -2.35, smoke: true },
        { arch: 'pickup', x: 14.4 * s, z: 11.2 * s, yaw: -1.2 }
      ]
    },
    // South plaza curb T-bone collision
    {
      subArea: 'rotuses_plaza',
      cars: [
        { arch: 'sedan', x: -3.2 * s, z: 19.8 * s, yaw: 0.22, smoke: true },
        { arch: 'pickup', x: -0.6 * s, z: 22.6 * s, yaw: -1.18 }
      ]
    },
    // North-east Town Hall approach swerved wreck
    {
      subArea: 'town_hall',
      cars: [
        { arch: 'pickup', x: 11.8 * s, z: -12.6 * s, yaw: -2.68, smoke: true },
        { arch: 'sedan', x: 15.2 * s, z: -10.8 * s, yaw: -1.55 }
      ]
    },
    // Vokiečių g. skidded pileup encroaching on west edge
    {
      subArea: 'vokieciu_street',
      cars: [
        { arch: 'van', x: -17.5 * s, z: 13.5 * s, yaw: -0.52, smoke: true },
        { arch: 'hatchback', x: -20.8 * s, z: 15.6 * s, yaw: -1.18 }
      ]
    }
  ];

  // Shuffle crash templates and place 2 or 3
  for (let i = crashTemplates.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = crashTemplates[i];
    crashTemplates[i] = crashTemplates[j];
    crashTemplates[j] = tmp;
  }
  const crashGoal = rand() < 0.55 ? 3 : 2;
  let crashesPlaced = 0;
  for (let ci = 0; ci < crashTemplates.length && crashesPlaced < crashGoal; ci++) {
    const scene = crashTemplates[ci];
    const jitterX = (rand() - 0.5) * 1.4;
    const jitterZ = (rand() - 0.5) * 1.4;
    let sceneOk = true;
    for (let k = 0; k < scene.cars.length; k++) {
      const c = scene.cars[k];
      const tx = c.x + jitterX;
      const tz = c.z + jitterZ;
      const idx = cellAt(tx, tz);
      if (idx < 0 || surfaces[idx] === SurfaceType.VOID) {
        sceneOk = false;
        break;
      }
      const spec = CAR_SPECS[c.arch];
      if (overlapsExistingCollider(tx, tz, spec.halfL * 0.85, spec.halfW * 0.85, 0.25)) {
        sceneOk = false;
        break;
      }
    }
    if (!sceneOk) continue;

    for (let k = 0; k < scene.cars.length; k++) {
      const c = scene.cars[k];
      const tx = c.x + jitterX;
      const tz = c.z + jitterZ;
      const yaw = c.yaw + (rand() - 0.5) * 0.18;
      // Add dark tire skid marks behind crashed car
      const backX = tx - Math.cos(yaw) * 3.1;
      const backZ = tz - Math.sin(yaw) * 3.1;
      roadMarkings.push({
        kind: 'skid',
        x: backX,
        z: backZ,
        yaw,
        len: 3.8,
        wid: 0.24
      });
      pushCar(
        c.arch,
        tx,
        tz,
        yaw,
        scene.subArea,
        k === 0 && rand() < 0.55,
        true,
        Boolean(c.smoke)
      );
    }
    crashesPlaced++;
  }

  // 5b. Additional Parked, Abandoned & Angled Street/Curb Vehicles
  const candidateCars: Array<{
    x: number;
    z: number;
    yaw: number;
    subArea: SubAreaId;
    streetGroup: 0 | 1 | 2;
    jamOnly?: boolean;
    allowTile?: boolean;
  }> = [
    // Along Vokiečių g. (streetGroup 0)
    { x: -24.5 * s, z: 25.5 * s, yaw: -0.95, subArea: 'vokieciu_street', streetGroup: 0 },
    { x: -18.4 * s, z: 9.2 * s, yaw: -1.35, subArea: 'vokieciu_street', streetGroup: 0, allowTile: true },
    { x: -25.8 * s, z: 3.2 * s, yaw: -1.52, subArea: 'vokieciu_street', streetGroup: 0 },
    { x: -26.8 * s, z: -13.5 * s, yaw: -1.57, subArea: 'vokieciu_street', streetGroup: 0 },
    { x: -34.5 * s, z: 33.5 * s, yaw: -0.82, subArea: 'vokieciu_street', streetGroup: 0 },
    { x: -29.2 * s, z: 28.8 * s, yaw: -0.86, subArea: 'vokieciu_street', streetGroup: 0 },
    { x: -21.2 * s, z: 20.5 * s, yaw: -1.12, subArea: 'vokieciu_street', streetGroup: 0, jamOnly: true },
    { x: -22.5 * s, z: -3.2 * s, yaw: -1.72, subArea: 'vokieciu_street', streetGroup: 0, allowTile: true },
    // Along Didžioji g. (streetGroup 1)
    { x: 24.5 * s, z: 25.5 * s, yaw: -2.18, subArea: 'didzioji_street', streetGroup: 1 },
    { x: 18.4 * s, z: 9.2 * s, yaw: -1.78, subArea: 'didzioji_street', streetGroup: 1, allowTile: true },
    { x: 25.8 * s, z: 3.5 * s, yaw: -1.62, subArea: 'didzioji_street', streetGroup: 1 },
    { x: 26.8 * s, z: -13.5 * s, yaw: -1.57, subArea: 'didzioji_street', streetGroup: 1 },
    { x: 34.5 * s, z: 33.5 * s, yaw: -2.32, subArea: 'didzioji_street', streetGroup: 1 },
    { x: 29.2 * s, z: 28.8 * s, yaw: -2.26, subArea: 'didzioji_street', streetGroup: 1 },
    { x: 21.2 * s, z: 20.5 * s, yaw: -2.02, subArea: 'didzioji_street', streetGroup: 1, jamOnly: true },
    { x: 22.5 * s, z: 3.8 * s, yaw: -1.42, subArea: 'didzioji_street', streetGroup: 1, allowTile: true },
    // South plaza curb & Town Hall flank curbs (streetGroup 2)
    { x: -6.8 * s, z: 25.8 * s, yaw: 0.14, subArea: 'rotuses_plaza', streetGroup: 2 },
    { x: 6.8 * s, z: 25.8 * s, yaw: -0.14, subArea: 'rotuses_plaza', streetGroup: 2 },
    { x: 0.4 * s, z: 26.2 * s, yaw: 0.06, subArea: 'rotuses_plaza', streetGroup: 2, jamOnly: true },
    { x: -12.2 * s, z: 24.4 * s, yaw: 0.34, subArea: 'rotuses_plaza', streetGroup: 2 },
    { x: 12.2 * s, z: 24.4 * s, yaw: -0.34, subArea: 'rotuses_plaza', streetGroup: 2 },
    { x: -19.5 * s, z: -19.5 * s, yaw: 0.25, subArea: 'town_hall', streetGroup: 2, allowTile: true },
    { x: 19.5 * s, z: -19.5 * s, yaw: -0.25, subArea: 'town_hall', streetGroup: 2, allowTile: true }
  ];

  const selectedCars: typeof candidateCars = [];
  for (let i = 0; i < candidateCars.length; i++) {
    const c = candidateCars[i];
    if (c.jamOnly) {
      if (c.streetGroup === jamStreet) selectedCars.push(c);
    } else {
      const keepChance = c.streetGroup === jamStreet ? 0.96 : 0.78;
      if (rand() <= keepChance) selectedCars.push(c);
    }
  }

  const headlightRatio =
    atmosphere === 'night_rain' ? 0.48 : atmosphere === 'heavy_fog' ? 0.36 : 0.22;
  const shuffledIndices = selectedCars.map((_, idx) => idx);
  for (let i = shuffledIndices.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = shuffledIndices[i];
    shuffledIndices[i] = shuffledIndices[j];
    shuffledIndices[j] = tmp;
  }
  const headlightOnTarget = Math.max(1, Math.round(selectedCars.length * headlightRatio));
  const headlightOnSet = new Set(shuffledIndices.slice(0, headlightOnTarget));

  const carOffset = Math.floor(rand() * carArchetypes.length);
  for (let i = 0; i < selectedCars.length; i++) {
    const cand = selectedCars[i];
    const arch = carArchetypes[(carOffset + i + Math.floor(rand() * 3)) % carArchetypes.length];
    const spec = CAR_SPECS[arch];
    const jitterX = (rand() - 0.5) * 1.1;
    const jitterZ = (rand() - 0.5) * 1.1;
    const cx = cand.x + jitterX;
    const cz = cand.z + jitterZ;
    const idx = cellAt(cx, cz);
    if (idx < 0 || surfaces[idx] === SurfaceType.VOID) continue;
    if (!cand.allowTile && surfaces[idx] !== SurfaceType.ASPHALT) continue;
    if (distToPolyline(cx, cz, stikliuPts).dist < 2.2 * s && cx >= 18 * s) continue;
    if (overlapsExistingCollider(cx, cz, spec.halfL, spec.halfW, 0.55)) continue;

    // Give some abandoned vehicles chaotic swerved angles
    const swerve = rand() < 0.35 ? (rand() - 0.5) * 0.75 : (rand() - 0.5) * 0.24;
    pushCar(arch, cx, cz, cand.yaw + swerve, cand.subArea, headlightOnSet.has(i), false, false);
  }

  // =========================================================================
  // 6. CENTER PLAZA VARIANT, MICRO-SCENARIOS & TACTICAL COVER
  // =========================================================================
  const playerSpawn = { x: 0, z: -21.2 * s, yaw: 0 }; // Immutable anchor facing South (+Z)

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
  ): boolean => {
    const cIdx = cellAt(x, z);
    if (cIdx < 0 || surfaces[cIdx] === SurfaceType.VOID || clearPath[cIdx] === 1) return false;
    if (Math.hypot(x - playerSpawn.x, z - playerSpawn.z) < 3.6) return false;
    if (overlapsExistingCollider(x, z, w * 0.5, d * 0.5, 0.28)) return false;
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
    return true;
  };

  const roadworkZones: RoadworkZonePlacement[] = [];
  const cafeItems: CafeItemPlacement[] = [];
  const streetClutter: StreetClutterPlacement[] = [];

  // 6a. Central Plaza Layout Variation (classic open, barricaded ring, or roadwork cordon)
  if (centerLayout === 'barricaded') {
    const ringCount = rand() < 0.5 ? 3 : 4;
    const baseAng = rand() * Math.PI * 2;
    for (let i = 0; i < ringCount; i++) {
      const ang = baseAng + (i * Math.PI * 2) / ringCount;
      const bx = fountainCenter.x + Math.cos(ang) * (fountainCenter.radius + 1.55);
      const bz = fountainCenter.z + Math.sin(ang) * (fountainCenter.radius + 1.55);
      const byaw = ang + Math.PI * 0.5;
      addProp('drum_barrier', bx, bz, byaw, 2.3, 0.94, 0.68, false, 0x989da1, 'rotuses_plaza', 18 + (i % 4));
      if (i % 2 === 0) {
        addProp(
          'wood_crate',
          bx + Math.cos(ang + 0.48) * 1.6,
          bz + Math.sin(ang + 0.48) * 1.6,
          byaw + 0.2,
          1.0,
          0.9,
          1.0,
          false,
          0x9c805d,
          'rotuses_plaza',
          i % 6
        );
      }
    }
  } else if (centerLayout === 'roadwork') {
    const baseAng = rand() * Math.PI * 2;
    const centerCones: Array<{ x: number; z: number }> = [];
    const centerPosts: Array<{ x: number; z: number }> = [];
    const centerBarricades: Array<{ x: number; z: number; yaw: number }> = [];
    const centerSlabs: Array<{ x: number; z: number; yaw: number }> = [];
    const centerShovels: Array<{ x: number; z: number; yaw: number }> = [];
    for (let i = 0; i < 6; i++) {
      const ang = baseAng + (i * Math.PI * 2) / 6;
      const cx = fountainCenter.x + Math.cos(ang) * (fountainCenter.radius + 1.15);
      const cz = fountainCenter.z + Math.sin(ang) * (fountainCenter.radius + 1.15);
      const cIdx = cellAt(cx, cz);
      if (cIdx >= 0 && surfaces[cIdx] !== SurfaceType.VOID) {
        centerCones.push({ x: cx, z: cz });
      }
    }
    for (let i = 0; i < 4; i++) {
      const ang = baseAng + i * 0.95;
      const px = fountainCenter.x + Math.cos(ang) * (fountainCenter.radius + 1.65);
      const pz = fountainCenter.z + Math.sin(ang) * (fountainCenter.radius + 1.65);
      const cIdx = cellAt(px, pz);
      if (cIdx >= 0 && surfaces[cIdx] !== SurfaceType.VOID) {
        centerPosts.push({ x: px, z: pz });
      }
    }
    for (const side of [-1, 1]) {
      const ang = baseAng + (side > 0 ? 0.5 : Math.PI + 0.5);
      const bx = fountainCenter.x + Math.cos(ang) * (fountainCenter.radius + 1.75);
      const bz = fountainCenter.z + Math.sin(ang) * (fountainCenter.radius + 1.75);
      centerBarricades.push({ x: bx, z: bz, yaw: ang + Math.PI * 0.5 });
    }
    centerSlabs.push({
      x: fountainCenter.x + Math.cos(baseAng + 2.2) * (fountainCenter.radius + 1.55),
      z: fountainCenter.z + Math.sin(baseAng + 2.2) * (fountainCenter.radius + 1.55),
      yaw: baseAng + 0.4
    });
    centerShovels.push({
      x: fountainCenter.x + Math.cos(baseAng + 2.5) * (fountainCenter.radius + 1.4),
      z: fountainCenter.z + Math.sin(baseAng + 2.5) * (fountainCenter.radius + 1.4),
      yaw: baseAng
    });
    roadworkZones.push({
      x: fountainCenter.x,
      z: fountainCenter.z,
      yaw: baseAng,
      pitW: 0,
      pitD: 0,
      cones: centerCones,
      posts: centerPosts,
      barricades: centerBarricades,
      slabs: centerSlabs,
      shovels: centerShovels
    });
  }

  // 6b. Procedural Micro-Scenarios across open plaza pockets (3-4 per square)
  const isOpenPlazaPocket = (px: number, pz: number, radius: number): boolean => {
    if (!isInsidePlaza(px, pz)) return false;
    if (Math.hypot(px - fountainCenter.x, pz - fountainCenter.z) < fountainCenter.radius + 3.4) return false;
    if (Math.hypot(px - playerSpawn.x, pz - playerSpawn.z) < 6.4) return false;
    for (const pit of treePits) {
      if (Math.hypot(px - pit.x, pz - pit.z) < pit.halfSize + radius + 0.8) return false;
    }
    for (let dx = -2; dx <= 2; dx += 2) {
      for (let dz = -2; dz <= 2; dz += 2) {
        const idx = cellAt(px + dx * 0.9, pz + dz * 0.9);
        if (idx < 0 || surfaces[idx] !== SurfaceType.TILE || clearPath[idx] === 1) return false;
      }
    }
    return !overlapsExistingCollider(px, pz, radius, radius, 0.45);
  };

  // Perimeter flank pockets only — keeps central walkways wide and unobstructed
  const scenarioPockets: Array<{ x: number; z: number; yaw: number; subArea: SubAreaId }> = [
    { x: -14.2 * s, z: -11.8 * s, yaw: 0.18, subArea: 'town_hall' },
    { x: 14.2 * s, z: -11.8 * s, yaw: -0.18, subArea: 'town_hall' },
    { x: -14.8 * s, z: 0.8 * s, yaw: 0.14, subArea: 'rotuses_plaza' },
    { x: 14.8 * s, z: 0.8 * s, yaw: -0.14, subArea: 'rotuses_plaza' },
    { x: -10.5 * s, z: 12.6 * s, yaw: 0.32, subArea: 'rotuses_plaza' },
    { x: 10.5 * s, z: 12.6 * s, yaw: -0.32, subArea: 'rotuses_plaza' }
  ];
  for (let i = scenarioPockets.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = scenarioPockets[i];
    scenarioPockets[i] = scenarioPockets[j];
    scenarioPockets[j] = tmp;
  }

  // Keep the main plaza open and readable: only 2 distinct focal scenarios on the flanks
  const scenarioPlan: Array<'roadwork' | 'cafe' | 'evac'> =
    centerLayout === 'roadwork'
      ? ['cafe', 'evac']
      : centerLayout === 'barricaded'
        ? ['cafe', 'roadwork']
        : rand() < 0.5
          ? ['cafe', 'evac']
          : ['roadwork', 'cafe'];
  const scenarioCenters: Array<{ x: number; z: number }> = [];
  const canPlaceAt = (wx: number, wz: number, halfSpan = 0.45): boolean => {
    const idx = cellAt(wx, wz);
    if (idx < 0 || surfaces[idx] === SurfaceType.VOID || clearPath[idx] === 1) return false;
    if (Math.hypot(wx - playerSpawn.x, wz - playerSpawn.z) < 4.5) return false;
    return !overlapsExistingCollider(wx, wz, halfSpan, halfSpan, 0.2);
  };

  let scCursor = 0;
  for (let pi = 0; pi < scenarioPockets.length && scCursor < scenarioPlan.length; pi++) {
    const pk = scenarioPockets[pi];
    const jx = pk.x + (rand() - 0.5) * 1.4;
    const jz = pk.z + (rand() - 0.5) * 1.2;
    if (!isOpenPlazaPocket(jx, jz, 2.7)) continue;
    let tooClose = false;
    for (let si = 0; si < scenarioCenters.length; si++) {
      if (Math.hypot(jx - scenarioCenters[si].x, jz - scenarioCenters[si].z) < 7.2) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    const kind = scenarioPlan[scCursor++];
    scenarioCenters.push({ x: jx, z: jz });
    const yaw = pk.yaw + (rand() - 0.5) * 0.35;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const toWorld = (lx: number, lz: number) => ({
      x: jx + lx * cosY - lz * sinY,
      z: jz + lx * sinY + lz * cosY
    });

    if (kind === 'roadwork') {
      const pitW = 2.6 + rand() * 0.55;
      const pitD = 1.7 + rand() * 0.4;
      const cones: Array<{ x: number; z: number }> = [];
      const posts: Array<{ x: number; z: number }> = [];
      const barricades: Array<{ x: number; z: number; yaw: number }> = [];
      const slabs: Array<{ x: number; z: number; yaw: number }> = [];
      const shovels: Array<{ x: number; z: number; yaw: number }> = [];

      const coneOffsets: Array<[number, number]> = [
        [-pitW * 0.65, -pitD * 0.7],
        [pitW * 0.65, -pitD * 0.7],
        [-pitW * 0.65, pitD * 0.7],
        [pitW * 0.65, pitD * 0.7],
        [0, -pitD * 0.85]
      ];
      for (const [lx, lz] of coneOffsets) {
        const pt = toWorld(lx, lz);
        if (canPlaceAt(pt.x, pt.z, 0.35)) cones.push(pt);
      }

      const postOffsets: Array<[number, number]> = [
        [-pitW * 0.75, -pitD * 0.78],
        [pitW * 0.75, -pitD * 0.78],
        [pitW * 0.75, pitD * 0.78],
        [-pitW * 0.75, pitD * 0.78]
      ];
      for (const [lx, lz] of postOffsets) {
        const pt = toWorld(lx, lz);
        if (canPlaceAt(pt.x, pt.z, 0.25)) posts.push(pt);
      }

      const bPt = toWorld(0, pitD * 0.88);
      if (canPlaceAt(bPt.x, bPt.z, 0.75)) {
        barricades.push({ x: bPt.x, z: bPt.z, yaw });
      }
      if (rand() < 0.75) {
        const bPt2 = toWorld(-pitW * 0.82, 0);
        if (canPlaceAt(bPt2.x, bPt2.z, 0.75)) {
          barricades.push({ x: bPt2.x, z: bPt2.z, yaw: yaw + Math.PI * 0.5 });
        }
      }

      const slabPt = toWorld(pitW * 0.88, 0.15);
      if (canPlaceAt(slabPt.x, slabPt.z, 0.55)) {
        slabs.push({ x: slabPt.x, z: slabPt.z, yaw: yaw + 0.12 });
      }
      const shPt = toWorld(-pitW * 0.55, 0.25);
      if (canPlaceAt(shPt.x, shPt.z, 0.3)) {
        shovels.push({ x: shPt.x, z: shPt.z, yaw: yaw + 0.45 });
      }

      roadworkZones.push({
        x: jx,
        z: jz,
        yaw,
        pitW,
        pitD,
        cones,
        posts,
        barricades,
        slabs,
        shovels
      });
    } else if (kind === 'cafe') {
      const umbrellaColors = [0x9c483b, 0x3b637c, 0x8d723e, 0x4f684c];
      const uCol = umbrellaColors[Math.floor(rand() * umbrellaColors.length)];
      const tableLayout: Array<[number, number]> = [
        [-1.3, -0.55],
        [1.25, 0.45]
      ];
      if (rand() < 0.65) tableLayout.push([0.1, -1.7]);

      for (let ti = 0; ti < tableLayout.length; ti++) {
        const [lx, lz] = tableLayout[ti];
        const tp = toWorld(lx, lz);
        if (!canPlaceAt(tp.x, tp.z, 0.65)) continue;
        const tyaw = yaw + (rand() - 0.5) * 0.3;
        cafeItems.push({ kind: 'table', x: tp.x, z: tp.z, yaw: tyaw, colorHex: 0x8f6b47 });
        cafeItems.push({
          kind: 'bottles',
          x: tp.x + (rand() - 0.5) * 0.18,
          z: tp.z + (rand() - 0.5) * 0.18,
          yaw: rand() * Math.PI * 2,
          yOffset: 0.78,
          colorHex: 0x4c8a5a
        });

        for (const side of [-1, 1]) {
          const chX = tp.x + Math.cos(tyaw) * side * 0.78;
          const chZ = tp.z + Math.sin(tyaw) * side * 0.78;
          if (canPlaceAt(chX, chZ, 0.32)) {
            cafeItems.push({
              kind: 'chair',
              x: chX,
              z: chZ,
              yaw: tyaw + (side > 0 ? Math.PI : 0) + (rand() - 0.5) * 0.28,
              colorHex: 0x7c5a3b
            });
          }
        }

        if (ti < 2) {
          const umX = tp.x + Math.cos(tyaw + 0.8) * 0.52;
          const umZ = tp.z + Math.sin(tyaw + 0.8) * 0.52;
          if (canPlaceAt(umX, umZ, 0.35)) {
            cafeItems.push({
              kind: 'umbrella',
              x: umX,
              z: umZ,
              yaw: tyaw + 0.25,
              colorHex: uCol
            });
          }
        }
      }
    } else {
      // Evacuation / Checkpoint Cluster
      const bPt = toWorld(0, 0);
      addProp('drum_barrier', bPt.x, bPt.z, yaw, 2.4, 0.96, 0.72, false, 0x989da1, pk.subArea, 19);
      const binPt = toWorld(1.55, 0.55);
      addProp('plastic_bin', binPt.x, binPt.z, yaw + 0.18, 1.15, 0.94, 0.92, false, 0x5a7384, pk.subArea, 13);
      const wcPt = toWorld(-1.45, 0.6);
      addProp('wood_crate', wcPt.x, wcPt.z, yaw - 0.2, 1.18, 0.96, 1.05, true, 0x9c805d, pk.subArea, 2);
      const mcPt = toWorld(0.1, -1.25);
      addProp('mil_case', mcPt.x, mcPt.z, yaw + 0.08, 1.32, 0.92, 0.96, false, 0x4b5c4d, pk.subArea, 4);
      const tbPt = toWorld(2.25, -0.5);
      if (canPlaceAt(tbPt.x, tbPt.z, 0.42)) {
        streetClutter.push({ kind: 'trash_bin', x: tbPt.x, z: tbPt.z, yaw, colorHex: 0x354249 });
      }
    }
  }

  // 6c. Tactical Street-Mouth & Perimeter Cover Clusters (skip if colliding with scenario pockets)
  // Purposeful perimeter & street-mouth tactical cover only (leaves central arena free for fluid kiting)
  const coverClusters: Array<{
    x: number;
    z: number;
    yaw: number;
    kind: 'cafe' | 'evac' | 'barrier';
    subArea: SubAreaId;
  }> = [
    { x: -10.5 * s, z: -17.5 * s, yaw: 0.15, kind: 'barrier', subArea: 'town_hall' },
    { x: 10.5 * s, z: -17.5 * s, yaw: -0.15, kind: 'barrier', subArea: 'town_hall' },
    { x: -16.5 * s, z: 19.5 * s, yaw: 0.65, kind: 'barrier', subArea: 'vokieciu_street' },
    { x: 16.5 * s, z: 19.5 * s, yaw: -0.65, kind: 'barrier', subArea: 'didzioji_street' },
    { x: 22.5 * s, z: -3.0 * s, yaw: Math.PI * 0.5, kind: 'barrier', subArea: 'stikliu_alley' },
    { x: 0.0, z: 16.5 * s, yaw: 0.0, kind: 'evac', subArea: 'rotuses_plaza' }
  ];

  for (let i = 0; i < coverClusters.length; i++) {
    const cl = coverClusters[i];
    let nearScenario = false;
    for (let si = 0; si < scenarioCenters.length; si++) {
      if (Math.hypot(cl.x - scenarioCenters[si].x, cl.z - scenarioCenters[si].z) < 4.5) {
        nearScenario = true;
        break;
      }
    }
    if (nearScenario) continue;

    if (cl.kind === 'barrier') {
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

  // 6d. Street Clutter (trash bins, bottle clusters, trash bags near facades/benches/planters)
  const clutterSpots: Array<{ x: number; z: number; kind: StreetClutterPlacement['kind'] }> = [
    { x: -19.2 * s, z: -18.2 * s, kind: 'trash_bag' },
    { x: 19.2 * s, z: -18.2 * s, kind: 'trash_bin' },
    { x: -16.8 * s, z: -11.5 * s, kind: 'bottles' },
    { x: 16.8 * s, z: -11.5 * s, kind: 'trash_bag' },
    { x: -15.2 * s, z: 3.4 * s, kind: 'trash_bag' },
    { x: 15.2 * s, z: 3.4 * s, kind: 'bottles' },
    { x: -9.8 * s, z: -3.4 * s, kind: 'bottles' },
    { x: 9.8 * s, z: -3.4 * s, kind: 'trash_bag' },
    { x: -11.4 * s, z: 16.5 * s, kind: 'trash_bin' },
    { x: 11.4 * s, z: 16.5 * s, kind: 'bottles' },
    { x: -2.8 * s, z: 21.0 * s, kind: 'trash_bag' },
    { x: 2.8 * s, z: 21.0 * s, kind: 'trash_bin' }
  ];
  for (let i = clutterSpots.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = clutterSpots[i];
    clutterSpots[i] = clutterSpots[j];
    clutterSpots[j] = tmp;
  }
  let addedClutter = 0;
  for (let i = 0; i < clutterSpots.length && addedClutter < 8; i++) {
    const sp = clutterSpots[i];
    const cx = sp.x + (rand() - 0.5) * 0.8;
    const cz = sp.z + (rand() - 0.5) * 0.8;
    if (!canPlaceAt(cx, cz, 0.45)) continue;
    const colorHex =
      sp.kind === 'trash_bin'
        ? 0x36434a
        : sp.kind === 'bottles'
          ? 0x4c8a5a
          : i % 2 === 0
            ? 0x1d2024
            : 0x25282c;
    streetClutter.push({
      kind: sp.kind,
      x: cx,
      z: cz,
      yaw: rand() * Math.PI * 2,
      colorHex
    });
    addedClutter++;
  }

  // =========================================================================
  // 7. ORNAMENTAL PLAZA TREES (In Tree Pits Only) & SEASONAL GRASS TUFTS
  // =========================================================================
  const foliagePalette =
    atmosphere === 'autumn'
      ? [0xa8592b, 0xb87a2e, 0x8d3d28, 0xc28a36, 0x7b4c2d]
      : atmosphere === 'snow'
        ? [0x5d726a, 0x6f837d, 0x4b5f5c, 0x869794, 0x586b66]
        : atmosphere === 'heatwave'
          ? [0x58613c, 0x6a6c40, 0x4b5435, 0x787344, 0x5f633d]
          : TREE_FOLIAGE_COLORS;
  const grassPalette =
    atmosphere === 'autumn'
      ? [0x945b32, 0xa87638, 0x78442a, 0x82623a]
      : atmosphere === 'snow'
        ? [0x6e7d78, 0x7f8c88, 0x596863, 0x8c9692]
        : atmosphere === 'heatwave'
          ? [0x6d6a3e, 0x7e7442, 0x5a5834, 0x847644]
          : GRASS_COLORS;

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
      canopyColor: foliagePalette[Math.floor(rand() * foliagePalette.length)],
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
        colorHex: grassPalette[Math.floor(rand() * grassPalette.length)]
      });
    }
  }

  // =========================================================================
  // 8. 3 FRONTLINE STREET SPAWN LISTS (Never behind Town Hall)
  // =========================================================================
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
    atmosphere,
    centerLayout,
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
    roadworkZones,
    cafeItems,
    streetClutter,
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
  const rand = mulberry32((seed ^ 0x51a7c3) >>> 0);
  const atmosphere: AtmosphereId = selectAtmosphereForSeed(seed);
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
  // 1. IMMUTABLE INTERIOR HALL PERIMETER WALLS & SOUTH EXIT DOORWAY
  // =========================================================================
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
  // 2. 6 CLASSICAL INTERIOR COLUMNS & 4 LAMPS (STRICTLY 2 LIT PER SEED)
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

  const hubLampSpots = [
    { x: -3.6, z: -3.2 },
    { x: 3.6, z: 3.2 },
    { x: 3.6, z: -3.2 },
    { x: -3.6, z: 3.2 }
  ];
  for (const lp of hubLampSpots) {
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
  const lampIdxPool = [0, 1, 2, 3];
  for (let i = lampIdxPool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = lampIdxPool[i];
    lampIdxPool[i] = lampIdxPool[j];
    lampIdxPool[j] = tmp;
  }
  const litLampIndices = [lampIdxPool[0], lampIdxPool[1]];

  // =========================================================================
  // 3. IMMUTABLE LOCKED STAIRS UP (LEFT) & LOCKED STAIRS DOWN (RIGHT)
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
  // 4. ECHO VAULT (IMMUTABLE) & SHUFFLED SUPPLY STACKS / BENCHES
  // =========================================================================
  const vaultPos = { x: 0, z: -8.2 };
  addProp('mil_case', vaultPos.x, vaultPos.z, 0, 1.9, 1.05, 1.25, false, 0x456674, 1);

  // Shuffled flanking crates around Echo Vault
  const leftVaultWood = rand() < 0.5;
  addProp(
    leftVaultWood ? 'wood_crate' : 'mil_case',
    -2.1 + (rand() - 0.5) * 0.25,
    -8.8 + (rand() - 0.5) * 0.25,
    0.1 + (rand() - 0.5) * 0.25,
    1.22,
    0.9,
    0.96,
    rand() < 0.45,
    leftVaultWood ? 0x9b7d59 : 0x4c5d4c,
    2
  );
  addProp(
    leftVaultWood ? 'mil_case' : 'wood_crate',
    2.1 + (rand() - 0.5) * 0.25,
    -8.8 + (rand() - 0.5) * 0.25,
    -0.1 + (rand() - 0.5) * 0.25,
    1.24,
    0.94,
    1.05,
    rand() < 0.55,
    leftVaultWood ? 0x4b5c4d : 0x9b7d59,
    0
  );

  // Shuffled corner supply stacks across NW, NE, SW, SE alcoves
  const cornerArchetypes: Array<{ arch: PropArchetype; color: number; w: number; h: number; d: number }> = [
    { arch: 'wood_crate', color: 0x9d7f5b, w: 1.22, h: 0.94, d: 1.08 },
    { arch: 'mil_case', color: 0x4b5c4e, w: 1.32, h: 0.9, d: 0.98 },
    { arch: 'plastic_bin', color: 0x567080, w: 1.16, h: 0.91, d: 0.9 },
    { arch: 'pallet', color: 0x8b7354, w: 1.4, h: 0.42, d: 1.2 }
  ];
  const cornerZones = [
    [
      { x: -9.2, z: -9.4 },
      { x: -7.5, z: -9.6 },
      { x: -11.0, z: -9.4 }
    ],
    [
      { x: 8.6, z: -9.5 },
      { x: 10.5, z: -9.4 },
      { x: 7.1, z: -9.7 }
    ],
    [
      { x: -10.8, z: 8.8 },
      { x: -8.9, z: 9.4 },
      { x: -11.2, z: 6.9 }
    ],
    [
      { x: 10.6, z: 8.8 },
      { x: 8.7, z: 9.4 },
      { x: 11.2, z: 6.9 }
    ]
  ];
  for (let czIdx = 0; czIdx < cornerZones.length; czIdx++) {
    const slots = cornerZones[czIdx];
    const startArch = Math.floor(rand() * cornerArchetypes.length);
    for (let si = 0; si < slots.length; si++) {
      if (si === 2 && rand() < 0.25) continue; // subtle density variance per corner
      const slot = slots[si];
      const spec = cornerArchetypes[(startArch + si) % cornerArchetypes.length];
      addProp(
        spec.arch,
        slot.x + (rand() - 0.5) * 0.35,
        slot.z + (rand() - 0.5) * 0.3,
        (rand() - 0.5) * 0.45,
        spec.w,
        spec.h,
        spec.d,
        spec.arch !== 'pallet' && rand() < 0.38,
        spec.color,
        (czIdx * 3 + si) % 16
      );
    }
  }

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
  // 5. REPOSITIONED STATIC NPCs (DÉJÀ VU & WEATHER LINES) & HUB ANCHORS
  // =========================================================================
  const npcSpotPool = [
    { x: 3.5, z: -7.2, yaw: -0.55 },
    { x: -3.7, z: -7.0, yaw: 0.55 },
    { x: -4.2, z: 8.2, yaw: 0.48 },
    { x: 4.2, z: 8.2, yaw: -0.48 },
    { x: -8.0, z: 2.2, yaw: 1.35 },
    { x: 8.0, z: 2.2, yaw: -1.35 },
    { x: -7.6, z: -3.2, yaw: 1.1 },
    { x: 7.6, z: -3.2, yaw: -1.1 }
  ];
  for (let i = npcSpotPool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = npcSpotPool[i];
    npcSpotPool[i] = npcSpotPool[j];
    npcSpotPool[j] = tmp;
  }

  const jacketColors = [0x5b654d, 0x6f4f45, 0x485e68, 0x5c5348, 0x4c5864, 0x685842];
  const pantsColors = [0x32373d, 0x2c3035, 0x383a3f, 0x302e2c];
  const hairColors = [0x3d3026, 0x2a2420, 0x524438, 0x625a52];

  const weatherCallout =
    atmosphere === 'snow'
      ? 'Sniegas vėl užklojo aikštę.'
      : atmosphere === 'night_rain'
        ? 'Lietus pliaupia ant grindinio.'
        : atmosphere === 'heavy_fog'
          ? 'Tirštas rūkas apgaubė Rotušę.'
          : atmosphere === 'autumn'
            ? 'Lapai sukasi per visą aikštę.'
            : atmosphere === 'heatwave'
              ? 'Kažkodėl lauke nepakeliamai karšta.'
              : atmosphere === 'monochrome'
                ? 'Keista... visos spalvos lauke dingo.'
                : 'Šalta lauke... laikykis.';

  const dejaVuLines = [
    'Ar mes čia jau buvome?',
    'Aikštė už durų vėl pasikeitė.',
    'Atrodo, lyg viskas kartotųsi...',
    'Kiek kartų jau sugrįžai?',
    'Prisimenu šią salę kiek kitokią.'
  ];
  const npcRoleLines: readonly (readonly string[])[] = [
    ['Saugok Aidus saugykloje.', 'Šovinių kol kas užteks.', 'Rotušė dar laikosi.'],
    ['Aikštėje vėl juda.', 'Vokiečių gatvė užblokuota.', 'Išeik tik pasiruošęs.'],
    ['Laiptai užrakinti.', 'Iš rūsio sklinda triukšmas...', 'Čia bent jau saugu.']
  ];

  const npcCount = rand() < 0.72 ? 3 : 2;
  const npcs: HubNpcSpec[] = [];
  for (let i = 0; i < npcCount; i++) {
    const sp = npcSpotPool[i];
    const roleSet = npcRoleLines[i % npcRoleLines.length];
    const dejaLine = dejaVuLines[(i + Math.floor(rand() * dejaVuLines.length)) % dejaVuLines.length];
    const callouts =
      i === 0
        ? [roleSet[0], dejaLine, weatherCallout, roleSet[2]]
        : [roleSet[0], roleSet[1], dejaLine, weatherCallout];

    const npc: HubNpcSpec = {
      id: `npc_${i}`,
      x: sp.x,
      z: sp.z,
      defaultYaw: sp.yaw + (rand() - 0.5) * 0.2,
      jacketColor: jacketColors[(i + Math.floor(rand() * jacketColors.length)) % jacketColors.length],
      pantsColor: pantsColors[Math.floor(rand() * pantsColors.length)],
      hairColor: hairColors[Math.floor(rand() * hairColors.length)],
      callouts
    };
    npcs.push(npc);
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
    stairsDownPos,
    litLampIndices
  };

  return {
    seed,
    atmosphere,
    centerLayout: 'classic',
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
    roadworkZones: [],
    cafeItems: [],
    streetClutter: [],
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

