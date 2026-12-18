import * as THREE from 'three';
import { bakeGroundTexture, getMaterialTextureSet } from './textures';
import { SpatialHash } from './spatialHash';
import { StructureHitFxPayload, StructureMaterialKind } from './particles';
import {
  CarPlacement,
  ColliderBox,
  desaturateHex,
  EnemyCanopyTarget,
  GameSettings,
  HubCalloutView,
  PropArchetype,
  PropPlacement,
  TreePlacement,
  WallSegment,
  WorldGrid
} from './types';

export type StructureHitResult = StructureHitFxPayload;

const FLAME_COLORS_WB = [0xff6a18, 0xff9224, 0xffb638] as const;

export type CarLifeState = 'intact' | 'burning' | 'burned_out' | 'exploded';

export interface CarHitResult {
  brokeHeadlights: boolean;
  brokeGlass: boolean;
  detachedParts: number;
  ignited: boolean;
  willExplode: boolean;
  carX: number;
  carZ: number;
  colorHex: number;
  detachStage?: 'none' | 'trim' | 'panel';
  tireBurst?: boolean;
  tireX?: number;
  tireZ?: number;
}

export interface CarUpdateCallbacks {
  emitSmoke: (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    colorHex: number,
    maxLife?: number,
    grow?: number
  ) => void;
  emitFlame: (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    colorHex: number,
    maxLife: number
  ) => void;
  emitSparkBurst: (
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    count: number,
    colorHex: number,
    speedMul?: number
  ) => void;
  requestFireLight: (
    x: number,
    y: number,
    z: number,
    colorHex: number,
    intensity: number,
    distance?: number
  ) => void;
  onCarBurnout: (x: number, z: number, halfL: number, halfW: number) => void;
  onCarExplode: (x: number, z: number, radius: number, carIdx: number) => void;
}

export interface CarRuntimeState {
  placement: CarPlacement;
  hp: number;
  maxHp: number;
  state: CarLifeState;
  headlightsBroken: boolean;
  glassBroken: boolean;
  partStage75Done: boolean;
  partStage45Done: boolean;
  smoking: boolean;
  smokeAccum: number;
  flameAccum: number;
  flareSparkAccum: number;
  fireTimer: number;
  fireDuration: number;
  residualSmokeTimer: number;
  willExplode: boolean;
  explodeDelay: number;
  baseColorHex: number;
  wobbleTimer: number;
  wobbleDirX: number;
  wobbleDirZ: number;
  chassisIndices: number[];
  glassIndices: number[];
  headlightIndices: number[];
  beamIndices: number[];
  wheelIndices: number[];
  baseChassisMatrices: THREE.Matrix4[];
  baseGlassMatrices: THREE.Matrix4[];
  baseHeadlightMatrices: THREE.Matrix4[];
  baseBeamMatrices: THREE.Matrix4[];
  baseWheelMatrices: THREE.Matrix4[];
  stage85GlassDone: boolean;
  stage70TrimDone: boolean;
  stage55TireDone: boolean;
  stage40PanelDone: boolean;
  stage25SmokeDone: boolean;
}

interface PropRuntimeState {
  placement: PropPlacement;
  hp: number;
  maxHp: number;
  destructible: boolean;
  destroyed: boolean;
  materialKind: 'wood' | 'plastic' | 'metal' | 'concrete';
  mesh: THREE.InstancedMesh | null;
  instanceIndices: number[];
}

interface OccluderRuntimeState {
  id: number;
  seg: WallSegment;
  isColumn: boolean;
  mesh: THREE.InstancedMesh;
  instanceIndex: number;
  baseMatrix: THREE.Matrix4;
  fadeOpacity: number;
  proxySlot: number;
}

interface OccluderFadeProxy {
  inUseBy: number;
  boxMesh: THREE.Mesh;
  colMesh: THREE.Mesh;
  mat: THREE.MeshLambertMaterial;
}

interface CanopyPartSpec {
  ox: number;
  oy: number;
  oz: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
}

interface TrunkPartSpec {
  ox: number;
  oy: number;
  oz: number;
  rx: number;
  ry: number;
  rz: number;
  sx: number;
  sy: number;
  sz: number;
}

interface TreeRuntimeState {
  placement: TreePlacement;
  fadeOpacity: number;
  swayTimer: number;
  swayDirX: number;
  swayDirZ: number;
  proxySlot: number;
  trunkMeshIndices: number[];
  trunkSpecs: TrunkPartSpec[];
  canopyKind: 'broadleaf' | 'conifer';
  canopyMeshIndices: number[];
  canopySpecs: CanopyPartSpec[];
}

interface CanopyFadeProxy {
  inUseByTree: number;
  group: THREE.Group;
  broadParts: THREE.Mesh[];
  coniferParts: THREE.Mesh[];
  broadMat: THREE.MeshLambertMaterial;
  coniferMat: THREE.MeshLambertMaterial;
}

export interface BuiltWorld {
  grid: WorldGrid;
  group: THREE.Group;
  spatialHash: SpatialHash;
  groundTex: THREE.CanvasTexture;
  grassMesh: THREE.InstancedMesh;
  maxGrassCount: number;
  carStates: CarRuntimeState[];
  carChassisMesh: THREE.InstancedMesh;
  carGlassMesh: THREE.InstancedMesh;
  carHeadlightMesh: THREE.InstancedMesh;
  carBeamMesh: THREE.InstancedMesh;
  treeTrunkMesh: THREE.InstancedMesh;
  broadCanopyMesh: THREE.InstancedMesh;
  coniferCanopyMesh: THREE.InstancedMesh;
  treeStates: TreeRuntimeState[];
  lastTreeHeightScale: number;
  updateGrassDensity: (density: number) => void;
  updateTrees: (
    dt: number,
    playerX: number,
    playerZ: number,
    reticleX: number,
    reticleZ: number,
    camDirX: number,
    camDirZ: number,
    combatEnemies: ReadonlyArray<EnemyCanopyTarget>,
    settings: GameSettings
  ) => void;
  updateOccluders: (
    dt: number,
    playerX: number,
    playerZ: number,
    reticleX: number,
    reticleZ: number,
    camDirX: number,
    camDirZ: number,
    combatEnemies: ReadonlyArray<EnemyCanopyTarget>
  ) => void;
  getFadedTreeCount: () => number;
  getFadedOccluderCount: () => number;
  hitCar: (
    carIdx: number,
    hitX: number,
    hitZ: number,
    dirX: number,
    dirZ: number,
    damage?: number
  ) => CarHitResult;
  hitProp: (
    propIdx: number,
    damage: number
  ) => { kind: 'wood' | 'plastic' | 'metal' | 'concrete'; destroyed: boolean };
  hitStructure: (
    collider: ColliderBox,
    hitX: number,
    hitY: number,
    hitZ: number,
    dirX: number,
    dirZ: number,
    damage: number
  ) => StructureHitResult;
  hitTree: (treeIdx: number, dirX: number, dirZ: number) => void;
  damageStructuresInRadius: (
    cx: number,
    cz: number,
    radius: number,
    damage: number,
    onStructHit: (hx: number, hy: number, hz: number, dx: number, dz: number, info: StructureHitResult) => void
  ) => void;
  updateCars: (dt: number, callbacks: CarUpdateCallbacks) => void;
  updateHub?: (dt: number, playerX: number, playerZ: number) => readonly HubCalloutView[];
  dispose: () => void;
}

function createGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const bladeCount = 3;
  for (let i = 0; i < bladeCount; i++) {
    const angle = (i / bladeCount) * Math.PI * 2 + 0.25;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const w = 0.085;
    const h = 0.36 + (i % 2) * 0.08;
    const lean = 0.09;

    const x0 = -cos * w;
    const z0 = -sin * w;
    const x1 = cos * w;
    const z1 = sin * w;
    const xt = -sin * lean;
    const zt = cos * lean;

    positions.push(x0, 0, z0, x1, 0, z1, xt, h, zt);
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

function createJerseyBarrierGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, 0);
  shape.lineTo(0.5, 0);
  shape.lineTo(0.45, 0.22);
  shape.lineTo(0.22, 0.55);
  shape.lineTo(0.16, 1.0);
  shape.lineTo(-0.16, 1.0);
  shape.lineTo(-0.22, 0.55);
  shape.lineTo(-0.45, 0.22);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1,
    bevelEnabled: false,
    steps: 1
  });
  geo.translate(0, 0, -0.5);
  geo.rotateY(Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

export function buildWorldScene(grid: WorldGrid, settings: GameSettings): BuiltWorld {
  const isHub = Boolean(grid.hubMeta);
  const texSet = getMaterialTextureSet();
  const group = new THREE.Group();
  const spatialHash = new SpatialHash(grid);

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };

  // 1. Baked Overcast Ground Plane
  const groundTex = bakeGroundTexture(grid);
  if (!isHub && groundTex.image instanceof HTMLCanvasElement) {
    const gCanvas = groundTex.image;
    const gCtx = gCanvas.getContext('2d');
    if (gCtx) {
      const img = gCtx.getImageData(0, 0, gCanvas.width, gCanvas.height);
      const d = img.data;
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      const pxCount = Math.max(1, d.length >> 2);
      for (let i = 0; i < d.length; i += 4) {
        sumR += d[i];
        sumG += d[i + 1];
        sumB += d[i + 2];
      }
      const meanR = sumR / pxCount;
      const meanG = sumG / pxCount;
      const meanB = sumB / pxCount;
      const keep = 0.74;
      const valMul = 0.62;
      const w = gCanvas.width;
      for (let i = 0; i < d.length; i += 4) {
        const px = (i >> 2) % w;
        const py = (i >> 2) / w;
        // Subtle organic rain-wet puddle variation across the plaza
        const puddle =
          0.5 +
          0.5 *
            Math.sin(px * 0.032 + Math.cos(py * 0.027) * 2.1) *
            Math.cos(py * 0.035 - Math.sin(px * 0.021) * 1.8);
        const wetDark = puddle > 0.68 ? 0.76 : 1.0;
        const nr = (meanR + (d[i] - meanR) * keep) * valMul * 0.92 * wetDark;
        const ng = (meanG + (d[i + 1] - meanG) * keep) * valMul * 0.98 * wetDark;
        const nb = (meanB + (d[i + 2] - meanB) * keep) * valMul * 1.12 * wetDark;
        d[i] = Math.max(0, Math.min(255, Math.round(nr)));
        d[i + 1] = Math.max(0, Math.min(255, Math.round(ng)));
        d[i + 2] = Math.max(0, Math.min(255, Math.round(nb)));
      }
      gCtx.putImageData(img, 0, 0);
      groundTex.needsUpdate = true;
    }
  }
  const groundGeo = trackGeo(new THREE.PlaneGeometry(grid.worldSize, grid.worldSize));
  const groundMat = trackMat(
    !isHub
      ? new THREE.MeshPhongMaterial({
          map: groundTex,
          specular: grid.atmosphere === 'night_rain' ? 0x86b8ec : 0x5c84b2,
          shininess: grid.atmosphere === 'night_rain' ? 78 : 54
        })
      : new THREE.MeshLambertMaterial({ map: groundTex })
  );
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.rotation.x = -Math.PI * 0.5;
  groundMesh.position.y = 0;
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  const dummy = new THREE.Object3D();
  const tempColor = new THREE.Color();
  const isMono = grid.atmosphere === 'monochrome';
  const toneHex = (hex: number, contrast = 1.16): number =>
    isMono ? desaturateHex(hex, contrast) : hex;

  // 2. Walls, Town Hall Facade, Columns, Steps, Fountain, Benches & Streetlamps
  const wallGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const wallMat = trackMat(
    new THREE.MeshLambertMaterial({ map: texSet.concrete, color: 0xffffff })
  );
  const colGeo = trackGeo(new THREE.CylinderGeometry(0.48, 0.52, 1, 12));
  const colMat = trackMat(
    new THREE.MeshLambertMaterial({ map: texSet.concrete, color: 0xffffff })
  );

  const boxWallSegs: WallSegment[] = [];
  const colSegs: WallSegment[] = [];
  const fountainSegs: WallSegment[] = [];
  const benchSegs: WallSegment[] = [];
  const lampSegs: WallSegment[] = [];

  for (const w of grid.walls) {
    if (w.kind === 'column') colSegs.push(w);
    else if (w.kind === 'fountain') fountainSegs.push(w);
    else if (w.kind === 'bench') benchSegs.push(w);
    else if (w.kind === 'lamp') lampSegs.push(w);
    else boxWallSegs.push(w);
  }

  const occluderStates: OccluderRuntimeState[] = [];

  // 2a. Box walls (Town Hall facade, pediment, steps, Old Town buildings, planters)
  const wallCount = Math.max(1, boxWallSegs.length);
  const wallMesh = new THREE.InstancedMesh(wallGeo, wallMat, wallCount);
  wallMesh.frustumCulled = false;

  if (boxWallSegs.length === 0) {
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    wallMesh.setMatrixAt(0, dummy.matrix);
    wallMesh.setColorAt(0, tempColor.setHex(toneHex(0x626769)));
  } else {
    for (let i = 0; i < boxWallSegs.length; i++) {
      const w = boxWallSegs[i];
      dummy.position.set(w.x, (w.yOffset ?? 0) + w.h * 0.5, w.z);
      dummy.rotation.set(0, -w.yaw, 0);
      dummy.scale.set(w.w, w.h, w.d);
      dummy.updateMatrix();
      wallMesh.setMatrixAt(i, dummy.matrix);
      wallMesh.setColorAt(i, tempColor.setHex(toneHex(w.colorHex)));

      if (w.occluder) {
        const oid = occluderStates.length;
        occluderStates.push({
          id: oid,
          seg: w,
          isColumn: false,
          mesh: wallMesh,
          instanceIndex: i,
          baseMatrix: dummy.matrix.clone(),
          fadeOpacity: 1.0,
          proxySlot: -1
        });
        spatialHash.insertOccluder(oid, w.x, w.z, w.w * 0.5, w.d * 0.5, w.yaw);
      }
    }
  }
  wallMesh.instanceMatrix.needsUpdate = true;
  if (wallMesh.instanceColor) wallMesh.instanceColor.needsUpdate = true;
  wallMesh.castShadow = true;
  wallMesh.receiveShadow = true;
  group.add(wallMesh);

  // 2b. Town Hall Portico Columns (Instanced + Occlusion Fading)
  const colMesh = new THREE.InstancedMesh(colGeo, colMat, Math.max(1, colSegs.length));
  colMesh.frustumCulled = false;
  if (colSegs.length === 0) {
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    colMesh.setMatrixAt(0, dummy.matrix);
    colMesh.setColorAt(0, tempColor.setHex(toneHex(0xd8dce0)));
  } else {
    for (let i = 0; i < colSegs.length; i++) {
      const c = colSegs[i];
      dummy.position.set(c.x, (c.yOffset ?? 0) + c.h * 0.5, c.z);
      dummy.rotation.set(0, -c.yaw, 0);
      dummy.scale.set(c.w, c.h, c.d);
      dummy.updateMatrix();
      colMesh.setMatrixAt(i, dummy.matrix);
      colMesh.setColorAt(i, tempColor.setHex(toneHex(c.colorHex)));

      if (c.occluder) {
        const oid = occluderStates.length;
        occluderStates.push({
          id: oid,
          seg: c,
          isColumn: true,
          mesh: colMesh,
          instanceIndex: i,
          baseMatrix: dummy.matrix.clone(),
          fadeOpacity: 1.0,
          proxySlot: -1
        });
        spatialHash.insertOccluder(oid, c.x, c.z, c.w * 0.6, c.d * 0.6, c.yaw);
      }
    }
  }
  colMesh.instanceMatrix.needsUpdate = true;
  if (colMesh.instanceColor) colMesh.instanceColor.needsUpdate = true;
  colMesh.castShadow = true;
  colMesh.receiveShadow = true;
  group.add(colMesh);

  // 2c. Neoclassical Tiered Stone Fountain (progressively destructible upper bowls & spire)
  interface FountainRuntimeState {
    x: number;
    z: number;
    hp: number;
    maxHp: number;
    stage: number;
    upperGroup: THREE.Group;
    midGroup: THREE.Group;
  }
  const fountainStates: FountainRuntimeState[] = [];
  for (const f of fountainSegs) {
    const r = f.w * 0.5;
    const stoneLightMat = trackMat(
      new THREE.MeshLambertMaterial({ map: texSet.concrete, color: toneHex(0xc8c0b2) })
    );
    const stoneMidMat = trackMat(
      new THREE.MeshLambertMaterial({ map: texSet.concrete, color: toneHex(0xb4aca0) })
    );
    const stoneDarkMat = trackMat(
      new THREE.MeshLambertMaterial({ map: texSet.concrete, color: toneHex(0x9a9387) })
    );
    const waterMat = trackMat(
      new THREE.MeshLambertMaterial({
        color: toneHex(0x4b7d8e),
        emissive: toneHex(0x142830),
        emissiveIntensity: 0.45
      })
    );
    const waterFoamMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: toneHex(0xbde2ee),
        transparent: true,
        opacity: 0.45,
        depthWrite: false
      })
    );

    // Wide octagonal stepped plinth
    const step1 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(r * 1.06, r * 1.1, 0.16, 8)), stoneDarkMat);
    step1.position.set(f.x, 0.08, f.z);
    const step2 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(r * 0.96, r * 1.0, 0.16, 8)), stoneMidMat);
    step2.position.set(f.x, 0.24, f.z);
    group.add(step1, step2);

    // Recessed blue-teal water surface inside the basin
    const waterMesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(r * 0.84, r * 0.84, 0.12, 8)),
      waterMat
    );
    waterMesh.position.set(f.x, 0.52, f.z);
    group.add(waterMesh);

    // Hollow octagonal stone coping rim (8 segments around the water)
    const rimRadius = r * 0.85;
    const segLen = 2 * rimRadius * Math.tan(Math.PI / 8) + 0.12;
    const rimGeo = trackGeo(new THREE.BoxGeometry(segLen, 0.46, 0.36));
    const capGeo = trackGeo(new THREE.BoxGeometry(segLen + 0.06, 0.1, 0.46));
    for (let s = 0; s < 8; s++) {
      const ang = (s * Math.PI) / 4 + Math.PI / 8;
      const rx = f.x + Math.sin(ang) * rimRadius;
      const rz = f.z + Math.cos(ang) * rimRadius;
      const wallSeg = new THREE.Mesh(rimGeo, stoneMidMat);
      wallSeg.position.set(rx, 0.52, rz);
      wallSeg.rotation.y = ang;
      const capSeg = new THREE.Mesh(capGeo, stoneLightMat);
      capSeg.position.set(rx, 0.78, rz);
      capSeg.rotation.y = ang;
      group.add(wallSeg, capSeg);
    }

    // Multi-tiered neoclassical center sculpture pedestal & bowls (destructible in 2 stages)
    const basePlinth = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.62, 0.78, 0.72, 8)), stoneMidMat);
    basePlinth.position.set(f.x, 0.68, f.z);

    const midGroup = new THREE.Group();
    const lowerBowl = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.18, 0.56, 0.34, 10)), stoneLightMat);
    lowerBowl.position.set(f.x, 1.24, f.z);
    const lowerWater = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.02, 1.02, 0.06, 10)), waterMat);
    lowerWater.position.set(f.x, 1.4, f.z);
    const upperShaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.38, 0.78, 8)), stoneMidMat);
    upperShaft.position.set(f.x, 1.78, f.z);
    midGroup.add(lowerBowl, lowerWater, upperShaft);

    const upperGroup = new THREE.Group();
    const upperBowl = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.72, 0.32, 0.24, 10)), stoneLightMat);
    upperBowl.position.set(f.x, 2.24, f.z);
    const finial = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.2, 0.52, 8)), stoneLightMat);
    finial.position.set(f.x, 2.58, f.z);
    upperGroup.add(upperBowl, finial);

    // Subtle water splash foam ring around central pedestal
    const splashGeo = trackGeo(new THREE.RingGeometry(0.85, 1.25, 16));
    splashGeo.rotateX(-Math.PI * 0.5);
    const splashMesh = new THREE.Mesh(splashGeo, waterFoamMat);
    splashMesh.position.set(f.x, 0.59, f.z);

    group.add(basePlinth, midGroup, upperGroup, splashMesh);
    fountainStates.push({
      x: f.x,
      z: f.z,
      hp: 260,
      maxHp: 260,
      stage: 0,
      upperGroup,
      midGroup
    });
  }

  // 2d. Wooden/Stone Benches (destructible planks + stone base)
  interface BenchRuntimeState {
    x: number;
    z: number;
    yaw: number;
    w: number;
    d: number;
    colorHex: number;
    hp: number;
    maxHp: number;
    destroyed: boolean;
    seatIdx: number;
    baseIdx: number;
    colliderIds: number[];
  }
  const benchStates: BenchRuntimeState[] = [];
  let benchMeshRef: THREE.InstancedMesh | null = null;

  if (benchSegs.length > 0) {
    const benchMat = trackMat(new THREE.MeshLambertMaterial({ map: texSet.woodCrate, color: 0xffffff }));
    const benchMesh = new THREE.InstancedMesh(wallGeo, benchMat, benchSegs.length * 2);
    benchMesh.frustumCulled = false;
    benchMeshRef = benchMesh;
    let bi = 0;
    for (const b of benchSegs) {
      const seatIdx = bi;
      // Seat plank
      dummy.position.set(b.x, 0.44, b.z);
      dummy.rotation.set(0, -b.yaw, 0);
      dummy.scale.set(b.w, 0.14, b.d * 0.72);
      dummy.updateMatrix();
      benchMesh.setMatrixAt(bi, dummy.matrix);
      benchMesh.setColorAt(bi, tempColor.setHex(toneHex(b.colorHex)));
      bi++;

      const baseIdx = bi;
      // Stone base block
      dummy.position.set(b.x, 0.2, b.z);
      dummy.rotation.set(0, -b.yaw, 0);
      dummy.scale.set(b.w * 0.82, 0.38, b.d * 0.55);
      dummy.updateMatrix();
      benchMesh.setMatrixAt(bi, dummy.matrix);
      benchMesh.setColorAt(bi, tempColor.setHex(toneHex(0x8a8f94)));
      bi++;

      benchStates.push({
        x: b.x,
        z: b.z,
        yaw: b.yaw,
        w: b.w,
        d: b.d,
        colorHex: b.colorHex,
        hp: 45,
        maxHp: 45,
        destroyed: false,
        seatIdx,
        baseIdx,
        colliderIds: []
      });
    }
    benchMesh.instanceMatrix.needsUpdate = true;
    if (benchMesh.instanceColor) benchMesh.instanceColor.needsUpdate = true;
    group.add(benchMesh);
  }

  // 2e. Period Streetlamps (slender dark-iron posts + emissive lantern heads + cheap light pools + max 2 PointLights)
  interface LampRuntimeState {
    x: number;
    z: number;
    h: number;
    hp: number;
    lit: boolean;
    poleIdx: number;
    bulbIdx: number;
    pointLight: THREE.PointLight | null;
    colliderIds: number[];
  }
  const lampStates: LampRuntimeState[] = [];
  let lampBulbMeshRef: THREE.InstancedMesh | null = null;
  let lampGlowMeshRef: THREE.InstancedMesh | null = null;
  let lampGlowTex: THREE.CanvasTexture | null = null;

  if (lampSegs.length > 0) {
    const poleGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.13, 1, 6));
    const poleMat = trackMat(new THREE.MeshLambertMaterial({ color: toneHex(0x2a3036) }));
    const poleMesh = new THREE.InstancedMesh(poleGeo, poleMat, lampSegs.length);
    poleMesh.frustumCulled = false;

    const bulbGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.42, 0.32));
    const bulbMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const bulbMesh = new THREE.InstancedMesh(bulbGeo, bulbMat, lampSegs.length);
    bulbMesh.frustumCulled = false;
    lampBulbMeshRef = bulbMesh;

    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = 64;
    glowCanvas.height = 64;
    const gCtx = glowCanvas.getContext('2d');
    if (gCtx) {
      const grad = gCtx.createRadialGradient(32, 32, 1, 32, 32, 31);
      grad.addColorStop(0, 'rgba(255, 196, 94, 0.44)');
      grad.addColorStop(0.35, 'rgba(255, 162, 58, 0.22)');
      grad.addColorStop(0.7, 'rgba(235, 132, 42, 0.07)');
      grad.addColorStop(1, 'rgba(235, 132, 42, 0.0)');
      gCtx.fillStyle = grad;
      gCtx.fillRect(0, 0, 64, 64);
    }
    lampGlowTex = new THREE.CanvasTexture(glowCanvas);
    const glowGeo = trackGeo(new THREE.PlaneGeometry(11.0, 11.0));
    glowGeo.rotateX(-Math.PI * 0.5);
    const glowOpacity = isHub
      ? 0.55
      : grid.atmosphere === 'night_rain'
        ? 0.78
        : grid.atmosphere === 'heavy_fog'
          ? 0.64
          : 0.56;
    const glowScale = !isHub && grid.atmosphere === 'night_rain'
      ? 1.4
      : !isHub && grid.atmosphere === 'heavy_fog'
        ? 1.24
        : 1.14;
    const glowMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: lampGlowTex,
        color: isMono ? 0xdadada : 0xffffff,
        transparent: true,
        opacity: glowOpacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    const lampGlowMesh = new THREE.InstancedMesh(glowGeo, glowMat, lampSegs.length);
    lampGlowMesh.frustumCulled = false;
    lampGlowMeshRef = lampGlowMesh;

    // Pick at most 2 central lamps (or HUB litLampIndices) to receive a real non-shadow PointLight
    const rankedLampIndices = lampSegs
      .map((lp, idx) => ({ idx, distSq: lp.x * lp.x + lp.z * lp.z }))
      .sort((a, b) => a.distSq - b.distSq);
    const hubLitSet =
      isHub && grid.hubMeta?.litLampIndices && grid.hubMeta.litLampIndices.length > 0
        ? new Set<number>(grid.hubMeta.litLampIndices.slice(0, 2))
        : null;
    const pointLightLampSet = new Set<number>();
    if (hubLitSet) {
      for (const idx of hubLitSet) {
        if (idx >= 0 && idx < lampSegs.length) pointLightLampSet.add(idx);
      }
    } else {
      for (let k = 0; k < Math.min(3, rankedLampIndices.length); k++) {
        pointLightLampSet.add(rankedLampIndices[k].idx);
      }
    }

    for (let i = 0; i < lampSegs.length; i++) {
      const lp = lampSegs[i];
      const isLampLit = hubLitSet ? hubLitSet.has(i) : true;
      dummy.position.set(lp.x, lp.h * 0.5, lp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, lp.h, 1);
      dummy.updateMatrix();
      poleMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(lp.x, lp.h + 0.18, lp.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bulbMesh.setMatrixAt(i, dummy.matrix);
      bulbMesh.setColorAt(
        i,
        tempColor.setHex(isLampLit ? toneHex(isHub ? 0xffe09c : 0xf6df9f) : 0x1b1f25)
      );

      if (isLampLit) {
        dummy.position.set(lp.x, 0.032, lp.z);
        dummy.scale.set(glowScale, 1, glowScale);
        dummy.updateMatrix();
        lampGlowMesh.setMatrixAt(i, dummy.matrix);
      } else {
        dummy.position.set(0, -100, 0);
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        lampGlowMesh.setMatrixAt(i, dummy.matrix);
      }

      let ptLight: THREE.PointLight | null = null;
      if (isLampLit && pointLightLampSet.has(i)) {
        ptLight = isHub
          ? new THREE.PointLight(toneHex(0xffb854), 3.4, 18.0, 1.35)
          : new THREE.PointLight(
              toneHex(grid.atmosphere === 'night_rain' ? 0xffaa3b : 0xffb84d),
              grid.atmosphere === 'night_rain' ? 4.8 : 3.2,
              grid.atmosphere === 'night_rain' ? 21.0 : 17.5,
              1.45
            );
        ptLight.castShadow = false;
        ptLight.position.set(lp.x, lp.h + 0.05, lp.z);
        group.add(ptLight);
      }

      lampStates.push({
        x: lp.x,
        z: lp.z,
        h: lp.h,
        hp: isLampLit ? 24 : 0,
        lit: isLampLit,
        poleIdx: i,
        bulbIdx: i,
        pointLight: ptLight,
        colliderIds: []
      });
    }
    poleMesh.instanceMatrix.needsUpdate = true;
    bulbMesh.instanceMatrix.needsUpdate = true;
    if (bulbMesh.instanceColor) bulbMesh.instanceColor.needsUpdate = true;
    lampGlowMesh.instanceMatrix.needsUpdate = true;
    group.add(poleMesh, bulbMesh, lampGlowMesh);
  }

  const extinguishLamp = (lampIdx: number): boolean => {
    const ls = lampStates[lampIdx];
    if (!ls || !ls.lit) return false;
    ls.lit = false;
    ls.hp = 0;
    if (lampBulbMeshRef) {
      lampBulbMeshRef.setColorAt(ls.bulbIdx, tempColor.setHex(0x1b1f25));
      if (lampBulbMeshRef.instanceColor) lampBulbMeshRef.instanceColor.needsUpdate = true;
    }
    if (lampGlowMeshRef) {
      dummy.position.set(0, -100, 0);
      dummy.scale.set(0, 0, 0);
      dummy.updateMatrix();
      lampGlowMeshRef.setMatrixAt(ls.bulbIdx, dummy.matrix);
      lampGlowMeshRef.instanceMatrix.needsUpdate = true;
    }
    if (ls.pointLight) {
      ls.pointLight.intensity = 0;
    }
    return true;
  };

  // Occluder Fade Proxy Pool (reusable lightweight transparent proxies for blocking walls/columns)
  const occluderProxies: OccluderFadeProxy[] = [];
  const OCCLUDER_PROXY_COUNT = 12;
  for (let p = 0; p < OCCLUDER_PROXY_COUNT; p++) {
    const mat = trackMat(
      new THREE.MeshLambertMaterial({
        map: texSet.concrete,
        color: toneHex(0xd0d4d8),
        transparent: true,
        opacity: 0.3,
        depthWrite: false
      })
    );
    const boxMesh = new THREE.Mesh(wallGeo, mat);
    boxMesh.visible = false;
    boxMesh.renderOrder = 3;
    const colProxyMesh = new THREE.Mesh(colGeo, mat);
    colProxyMesh.visible = false;
    colProxyMesh.renderOrder = 3;
    group.add(boxMesh, colProxyMesh);
    occluderProxies.push({
      inUseBy: -1,
      boxMesh,
      colMesh: colProxyMesh,
      mat
    });
  }

  const syncSingleOccluder = (os: OccluderRuntimeState) => {
    const useProxy = os.fadeOpacity < 0.99 && os.proxySlot >= 0;
    if (useProxy) {
      dummy.position.set(0, -80, 0);
      dummy.scale.set(0, 0, 0);
      dummy.updateMatrix();
      os.mesh.setMatrixAt(os.instanceIndex, dummy.matrix);

      const proxy = occluderProxies[os.proxySlot];
      proxy.mat.color.setHex(toneHex(os.seg.colorHex));
      proxy.mat.opacity = os.fadeOpacity;
      const active = os.isColumn ? proxy.colMesh : proxy.boxMesh;
      const inactive = os.isColumn ? proxy.boxMesh : proxy.colMesh;
      inactive.visible = false;
      active.visible = true;
      active.position.set(os.seg.x, (os.seg.yOffset ?? 0) + os.seg.h * 0.5, os.seg.z);
      active.rotation.set(0, -os.seg.yaw, 0);
      active.scale.set(os.seg.w, os.seg.h, os.seg.d);
    } else {
      os.mesh.setMatrixAt(os.instanceIndex, os.baseMatrix);
    }
  };

  // 3. Crates & Urban Props (Tier 1 Wood/Plastic Crates with 2.5x HP + Clean Concrete Barriers)
  const propStates: PropRuntimeState[] = new Array(grid.props.length);
  const propsByArch: Record<PropArchetype, PropPlacement[]> = {
    wood_crate: [],
    pallet: [],
    mil_case: [],
    plastic_bin: [],
    drum_barrier: []
  };
  for (const p of grid.props) {
    propsByArch[p.archetype].push(p);
  }

  const buildBoxPropBatch = (
    items: PropPlacement[],
    tex: THREE.CanvasTexture,
    matKind: 'wood' | 'plastic' | 'metal',
    baseHp: number,
    destructible: boolean
  ) => {
    if (items.length === 0) return;
    let totalBoxes = 0;
    for (const p of items) totalBoxes += p.stackedTop ? 2 : 1;
    const mat = trackMat(new THREE.MeshLambertMaterial({ map: tex, color: 0xffffff }));
    const mesh = new THREE.InstancedMesh(wallGeo, mat, totalBoxes);
    mesh.frustumCulled = false;
    let idx = 0;
    for (const p of items) {
      const indices: number[] = [];
      dummy.position.set(p.x, p.h * 0.5, p.z);
      dummy.rotation.set(0, -p.yaw, 0);
      dummy.scale.set(p.w, p.h, p.d);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      mesh.setColorAt(idx, tempColor.setHex(toneHex(p.colorHex)));
      indices.push(idx);
      idx++;

      if (p.stackedTop) {
        const topH = p.h * 0.72;
        dummy.position.set(p.x + 0.04, p.h + topH * 0.5, p.z - 0.03);
        dummy.rotation.set(0, -p.yaw + 0.24, 0);
        dummy.scale.set(p.w * 0.72, topH, p.d * 0.72);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);
        mesh.setColorAt(idx, tempColor.setHex(toneHex(p.colorHex)).offsetHSL(0, 0, -0.04));
        indices.push(idx);
        idx++;
      }

      // 2.5x Tier 1 durability (~40-60 hits at ~30 dmg/hit => ~1350-1650 HP)
      const hp = p.stackedTop ? baseHp * 1.15 : baseHp;
      propStates[p.id] = {
        placement: p,
        hp,
        maxHp: hp,
        destructible,
        destroyed: false,
        materialKind: matKind,
        mesh,
        instanceIndices: indices
      };
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
  };

  buildBoxPropBatch(propsByArch.wood_crate, texSet.woodCrate, 'wood', 55, true);
  buildBoxPropBatch(propsByArch.pallet, texSet.woodCrate, 'wood', 48, true);
  buildBoxPropBatch(propsByArch.mil_case, texSet.metalCase, 'metal', 9999, false);
  buildBoxPropBatch(propsByArch.plastic_bin, texSet.plasticBin, 'plastic', 95, true);

  // Drums & Clean Concrete Jersey Barriers
  const drums = propsByArch.drum_barrier.filter((p) => p.variantIndex < 18);
  const barriers = propsByArch.drum_barrier.filter((p) => p.variantIndex >= 18);

  if (drums.length > 0) {
    let drumSlots = 0;
    for (const d of drums) drumSlots += d.stackedTop ? 2 : 1;
    const drumGeo = trackGeo(new THREE.CylinderGeometry(0.36, 0.37, 1.0, 10));
    const drumMat = trackMat(
      new THREE.MeshLambertMaterial({ map: texSet.metalCase, color: 0xffffff })
    );
    const drumMesh = new THREE.InstancedMesh(drumGeo, drumMat, drumSlots);
    drumMesh.frustumCulled = false;
    let di = 0;
    for (const d of drums) {
      const indices: number[] = [];
      dummy.position.set(d.x, d.h * 0.5, d.z);
      dummy.rotation.set(0, -d.yaw, 0);
      dummy.scale.set(1, d.h, 1);
      dummy.updateMatrix();
      drumMesh.setMatrixAt(di, dummy.matrix);
      drumMesh.setColorAt(di, tempColor.setHex(toneHex(d.colorHex)));
      indices.push(di);
      di++;
      if (d.stackedTop) {
        dummy.position.set(d.x + 0.54, d.h * 0.44, d.z + 0.32);
        dummy.rotation.set(0, -d.yaw + 0.6, 0);
        dummy.scale.set(0.92, d.h * 0.88, 0.92);
        dummy.updateMatrix();
        drumMesh.setMatrixAt(di, dummy.matrix);
        drumMesh.setColorAt(di, tempColor.setHex(toneHex(d.colorHex)).offsetHSL(0.02, 0, -0.05));
        indices.push(di);
        di++;
      }
      propStates[d.id] = {
        placement: d,
        hp: 9999,
        maxHp: 9999,
        destructible: false,
        destroyed: false,
        materialKind: 'metal',
        mesh: drumMesh,
        instanceIndices: indices
      };
    }
    drumMesh.castShadow = true;
    drumMesh.receiveShadow = true;
    drumMesh.instanceMatrix.needsUpdate = true;
    if (drumMesh.instanceColor) drumMesh.instanceColor.needsUpdate = true;
    group.add(drumMesh);
  }

  if (barriers.length > 0) {
    const jerseyGeo = trackGeo(createJerseyBarrierGeometry());
    const jerseyMat = trackMat(
      new THREE.MeshLambertMaterial({ map: texSet.concrete, color: 0xffffff })
    );
    const jerseyMesh = new THREE.InstancedMesh(jerseyGeo, jerseyMat, barriers.length);
    jerseyMesh.frustumCulled = false;
    for (let i = 0; i < barriers.length; i++) {
      const b = barriers[i];
      dummy.position.set(b.x, 0, b.z);
      dummy.rotation.set(0, -b.yaw, 0);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      jerseyMesh.setMatrixAt(i, dummy.matrix);
      jerseyMesh.setColorAt(i, tempColor.setHex(toneHex(b.colorHex)));
      propStates[b.id] = {
        placement: b,
        hp: 9999,
        maxHp: 9999,
        destructible: false,
        destroyed: false,
        materialKind: 'concrete',
        mesh: jerseyMesh,
        instanceIndices: [i]
      };
    }
    jerseyMesh.castShadow = true;
    jerseyMesh.receiveShadow = true;
    jerseyMesh.instanceMatrix.needsUpdate = true;
    if (jerseyMesh.instanceColor) jerseyMesh.instanceColor.needsUpdate = true;
    group.add(jerseyMesh);
  }

  // 4. Vehicles (~80% headlights OFF; ~20% ON with soft alpha-gradient cones)
  const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.24, 10));
  wheelGeo.rotateX(Math.PI * 0.5);
  const wheelMat = trackMat(new THREE.MeshLambertMaterial({ color: toneHex(0x1d2023) }));

  const chassisMat = trackMat(
    new THREE.MeshLambertMaterial({ map: texSet.carPaint, color: 0xffffff })
  );
  const glassMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xffffff }));
  const headlightMat = trackMat(new THREE.MeshBasicMaterial({ color: toneHex(0xfff0be) }));

  const beamGeo = trackGeo(new THREE.BufferGeometry());
  beamGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0.04, -0.22, 0, 0.04, 0.22, 5.2, 0.04, -1.65, 5.2, 0.04, 1.65], 3)
  );
  beamGeo.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 0, 1, 1], 2)
  );
  beamGeo.setIndex([0, 2, 1, 1, 2, 3]);
  beamGeo.computeVertexNormals();
  const beamMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: texSet.headlightBeam,
      color: toneHex(0xf4e8be),
      transparent: true,
      opacity: grid.atmosphere === 'night_rain' ? 0.36 : grid.atmosphere === 'heavy_fog' ? 0.3 : 0.22,
      depthWrite: false,
      side: THREE.DoubleSide
    })
  );

  const carCount = Math.max(1, grid.cars.length);
  const carChassisMesh = new THREE.InstancedMesh(wallGeo, chassisMat, carCount * 2);
  const carGlassMesh = new THREE.InstancedMesh(wallGeo, glassMat, carCount);
  const carWheelMesh = new THREE.InstancedMesh(wheelGeo, wheelMat, carCount * 4);
  const carHeadlightMesh = new THREE.InstancedMesh(wallGeo, headlightMat, carCount * 2);
  const carBeamMesh = new THREE.InstancedMesh(beamGeo, beamMat, carCount * 2);

  carChassisMesh.frustumCulled = false;
  carGlassMesh.frustumCulled = false;
  carWheelMesh.frustumCulled = false;
  carHeadlightMesh.frustumCulled = false;
  carBeamMesh.frustumCulled = false;

  const carStates: CarRuntimeState[] = [];
  const hiddenMat = new THREE.Matrix4().makeScale(0, 0, 0);

  if (grid.cars.length === 0) {
    carChassisMesh.setMatrixAt(0, hiddenMat);
    carChassisMesh.setMatrixAt(1, hiddenMat);
    carGlassMesh.setMatrixAt(0, hiddenMat);
    for (let w = 0; w < 4; w++) carWheelMesh.setMatrixAt(w, hiddenMat);
    carHeadlightMesh.setMatrixAt(0, hiddenMat);
    carHeadlightMesh.setMatrixAt(1, hiddenMat);
    carBeamMesh.setMatrixAt(0, hiddenMat);
    carBeamMesh.setMatrixAt(1, hiddenMat);
    carChassisMesh.setColorAt(0, tempColor.setHex(0x555555));
    carChassisMesh.setColorAt(1, tempColor.setHex(0x555555));
    carGlassMesh.setColorAt(0, tempColor.setHex(0x283540));
  } else {
    const carRoot = new THREE.Object3D();
    const partObj = new THREE.Object3D();
    carRoot.add(partObj);

    for (let i = 0; i < grid.cars.length; i++) {
      const car = grid.cars[i];
      carRoot.position.set(car.x, 0, car.z);
      carRoot.rotation.set(0, -car.yaw, 0);
      carRoot.updateMatrixWorld(true);

      const L = car.halfL * 2;
      const W = car.halfW * 2;
      const cIdx0 = i * 2;
      const cIdx1 = i * 2 + 1;

      const makeWorldMat = (lx: number, ly: number, lz: number, sx: number, sy: number, sz: number) => {
        partObj.position.set(lx, ly, lz);
        partObj.rotation.set(0, 0, 0);
        partObj.scale.set(sx, sy, sz);
        partObj.updateMatrixWorld(true);
        return partObj.matrixWorld.clone();
      };

      let mHull0: THREE.Matrix4;
      let mHull1: THREE.Matrix4;
      let mGlass: THREE.Matrix4;

      if (car.archetype === 'sedan') {
        mHull0 = makeWorldMat(0, 0.56, 0, L, 0.64, W);
        mHull1 = makeWorldMat(-0.18, 1.12, 0, L * 0.52, 0.54, W * 0.86);
        mGlass = makeWorldMat(-0.18, 1.1, 0, L * 0.54, 0.38, W * 0.88);
      } else if (car.archetype === 'hatchback') {
        mHull0 = makeWorldMat(0, 0.56, 0, L, 0.64, W);
        mHull1 = makeWorldMat(-0.34, 1.13, 0, L * 0.62, 0.56, W * 0.88);
        mGlass = makeWorldMat(-0.34, 1.1, 0, L * 0.64, 0.4, W * 0.9);
      } else if (car.archetype === 'van') {
        mHull0 = makeWorldMat(0, 0.62, 0, L, 0.72, W);
        mHull1 = makeWorldMat(-0.16, 1.38, 0, L * 0.84, 0.86, W * 0.94);
        mGlass = makeWorldMat(L * 0.24, 1.28, 0, L * 0.28, 0.48, W * 0.96);
      } else {
        mHull0 = makeWorldMat(0, 0.58, 0, L, 0.68, W);
        mHull1 = makeWorldMat(0.35, 1.18, 0, L * 0.38, 0.58, W * 0.9);
        mGlass = makeWorldMat(0.35, 1.16, 0, L * 0.4, 0.42, W * 0.92);
      }

      carChassisMesh.setMatrixAt(cIdx0, mHull0);
      carChassisMesh.setMatrixAt(cIdx1, mHull1);
      carChassisMesh.setColorAt(cIdx0, tempColor.setHex(toneHex(car.colorHex)));
      carChassisMesh.setColorAt(cIdx1, tempColor.setHex(toneHex(car.colorHex)).offsetHSL(0, 0, 0.02));
      carGlassMesh.setMatrixAt(i, mGlass);
      carGlassMesh.setColorAt(i, tempColor.setHex(toneHex(0x283540)));

      const wheelOffsets = [
        [car.halfL * 0.62, 0.32, car.halfW - 0.05],
        [car.halfL * 0.62, 0.32, -car.halfW + 0.05],
        [-car.halfL * 0.62, 0.32, car.halfW - 0.05],
        [-car.halfL * 0.62, 0.32, -car.halfW + 0.05]
      ];
      const wheelIndices: number[] = [];
      const baseWheelMatrices: THREE.Matrix4[] = [];
      for (let w = 0; w < 4; w++) {
        const [wx, wy, wz] = wheelOffsets[w];
        const mW = makeWorldMat(wx, wy, wz, 1, 1, 1);
        const wIdx = i * 4 + w;
        carWheelMesh.setMatrixAt(wIdx, mW);
        wheelIndices.push(wIdx);
        baseWheelMatrices.push(mW);
      }

      const hl0 = makeWorldMat(car.halfL + 0.02, 0.56, car.halfW * 0.62, 0.08, 0.16, 0.24);
      const hl1 = makeWorldMat(car.halfL + 0.02, 0.56, -car.halfW * 0.62, 0.08, 0.16, 0.24);
      const bm0 = makeWorldMat(car.halfL + 0.05, 0.02, car.halfW * 0.62, 1, 1, 1);
      const bm1 = makeWorldMat(car.halfL + 0.05, 0.02, -car.halfW * 0.62, 1, 1, 1);

      if (car.headlightsOn) {
        carHeadlightMesh.setMatrixAt(cIdx0, hl0);
        carHeadlightMesh.setMatrixAt(cIdx1, hl1);
        carBeamMesh.setMatrixAt(cIdx0, bm0);
        carBeamMesh.setMatrixAt(cIdx1, bm1);
      } else {
        carHeadlightMesh.setMatrixAt(cIdx0, hiddenMat);
        carHeadlightMesh.setMatrixAt(cIdx1, hiddenMat);
        carBeamMesh.setMatrixAt(cIdx0, hiddenMat);
        carBeamMesh.setMatrixAt(cIdx1, hiddenMat);
      }

      const carMaxHp = 420;
      const isCrashed = Boolean(car.crashed);
      const startHp = isCrashed ? Math.round(carMaxHp * 0.68) : carMaxHp;
      if (isCrashed) {
        carGlassMesh.setColorAt(i, tempColor.setHex(0x0a0d10));
        tempColor.setHex(toneHex(car.colorHex)).lerp(new THREE.Color(0x1a1c1e), 0.16);
        carChassisMesh.setColorAt(cIdx0, tempColor);
      }

      carStates.push({
        placement: car,
        hp: startHp,
        maxHp: carMaxHp,
        state: 'intact',
        headlightsBroken: !car.headlightsOn,
        glassBroken: isCrashed,
        partStage75Done: isCrashed,
        partStage45Done: false,
        smoking: Boolean(car.crashSmoking),
        smokeAccum: 0,
        flameAccum: 0,
        flareSparkAccum: 0,
        fireTimer: 0,
        fireDuration: 0,
        residualSmokeTimer: 0,
        willExplode: true,
        explodeDelay: 1.2,
        baseColorHex: toneHex(car.colorHex),
        wobbleTimer: 0,
        wobbleDirX: 0,
        wobbleDirZ: 0,
        chassisIndices: [cIdx0, cIdx1],
        glassIndices: [i],
        headlightIndices: [cIdx0, cIdx1],
        beamIndices: [cIdx0, cIdx1],
        wheelIndices,
        baseChassisMatrices: [mHull0, mHull1],
        baseGlassMatrices: [mGlass],
        baseHeadlightMatrices: [hl0, hl1],
        baseBeamMatrices: [bm0, bm1],
        baseWheelMatrices,
        stage85GlassDone: isCrashed,
        stage70TrimDone: isCrashed,
        stage55TireDone: false,
        stage40PanelDone: false,
        stage25SmokeDone: Boolean(car.crashSmoking)
      });
    }
  }
  carChassisMesh.instanceMatrix.needsUpdate = true;
  if (carChassisMesh.instanceColor) carChassisMesh.instanceColor.needsUpdate = true;
  carGlassMesh.instanceMatrix.needsUpdate = true;
  if (carGlassMesh.instanceColor) carGlassMesh.instanceColor.needsUpdate = true;
  carWheelMesh.instanceMatrix.needsUpdate = true;
  carHeadlightMesh.instanceMatrix.needsUpdate = true;
  carBeamMesh.instanceMatrix.needsUpdate = true;
  carChassisMesh.castShadow = true;
  carChassisMesh.receiveShadow = true;
  carWheelMesh.castShadow = true;
  group.add(carChassisMesh, carGlassMesh, carWheelMesh, carHeadlightMesh, carBeamMesh);

  // 5. Ornamental Plaza Trees (Canopy Occlusion Fade)
  const treeStates: TreeRuntimeState[] = [];
  let totalTrunks = 0;
  let totalBroadCanopies = 0;
  let totalConiferCanopies = 0;

  const buildTreeSpecs = (t: TreePlacement) => {
    const trunks: TrunkPartSpec[] = [];
    const canopies: CanopyPartSpec[] = [];
    const h = t.height;
    const r = t.trunkRadius;
    const cr = t.canopyRadius * t.canopyFullness;

    if (t.archetype === 'conifer') {
      trunks.push({ ox: 0, oy: h * 0.44, oz: 0, rx: 0, ry: t.yaw, rz: 0, sx: r, sy: h * 0.88, sz: r });
      for (let tier = 0; tier < 4; tier++) {
        const frac = tier / 3;
        const y = h * (0.34 + frac * 0.56);
        const rad = cr * (1.08 - frac * 0.66);
        const tierH = h * (0.28 - frac * 0.05);
        canopies.push({ ox: 0, oy: y, oz: 0, sx: rad, sy: tierH, sz: rad, rotY: t.yaw + tier * 0.45 });
      }
      return { trunks, canopies, kind: 'conifer' as const };
    }

    if (t.archetype === 'multitrunk') {
      for (let m = 0; m < 3; m++) {
        const ang = t.yaw + (m * Math.PI * 2) / 3;
        const tilt = 0.14 + (m % 2) * 0.06;
        const th = h * (0.64 + (m === 0 ? 0.1 : -0.04));
        const ox = Math.cos(ang) * r * 1.4;
        const oz = Math.sin(ang) * r * 1.4;
        trunks.push({
          ox,
          oy: th * 0.48,
          oz,
          rx: Math.sin(ang) * tilt,
          ry: ang,
          rz: -Math.cos(ang) * tilt,
          sx: r * 0.72,
          sy: th,
          sz: r * 0.72
        });
        canopies.push({
          ox: ox * 3.1,
          oy: th + cr * 0.25,
          oz: oz * 3.1,
          sx: cr * 0.78,
          sy: cr * 0.65,
          sz: cr * 0.78,
          rotY: ang
        });
      }
      canopies.push({
        ox: 0,
        oy: h * 0.82,
        oz: 0,
        sx: cr * 0.92,
        sy: cr * 0.72,
        sz: cr * 0.92,
        rotY: t.yaw + 0.5
      });
      return { trunks, canopies, kind: 'broadleaf' as const };
    }

    trunks.push({ ox: 0, oy: h * 0.38, oz: 0, rx: 0, ry: t.yaw, rz: 0, sx: r, sy: h * 0.76, sz: r });
    for (let f = 0; f < 2; f++) {
      const ang = t.yaw + f * Math.PI + 0.4;
      trunks.push({
        ox: Math.cos(ang) * 0.4,
        oy: h * 0.66,
        oz: Math.sin(ang) * 0.4,
        rx: Math.sin(ang) * 0.35,
        ry: ang,
        rz: -Math.cos(ang) * 0.35,
        sx: r * 0.55,
        sy: h * 0.34,
        sz: r * 0.55
      });
    }
    const offsets = [
      [0, h * 0.84, 0, 1.05, 0.85],
      [Math.cos(t.yaw) * cr * 0.52, h * 0.74, Math.sin(t.yaw) * cr * 0.52, 0.78, 0.68],
      [-Math.cos(t.yaw + 0.6) * cr * 0.48, h * 0.76, -Math.sin(t.yaw + 0.6) * cr * 0.48, 0.74, 0.64],
      [Math.sin(t.yaw) * cr * 0.36, h * 0.92, -Math.cos(t.yaw) * cr * 0.36, 0.66, 0.58]
    ];
    for (let c = 0; c < offsets.length; c++) {
      const [ox, oy, oz, radMul, hMul] = offsets[c];
      canopies.push({
        ox,
        oy,
        oz,
        sx: cr * radMul,
        sy: cr * hMul,
        sz: cr * radMul,
        rotY: t.yaw + c * 0.8
      });
    }
    return { trunks, canopies, kind: 'broadleaf' as const };
  };

  const prebuiltTrees = grid.trees.map((t) => {
    const built = buildTreeSpecs(t);
    totalTrunks += built.trunks.length;
    if (built.kind === 'conifer') totalConiferCanopies += built.canopies.length;
    else totalBroadCanopies += built.canopies.length;
    return { t, ...built };
  });

  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.75, 1.05, 1.0, 7));
  const barkMat = trackMat(new THREE.MeshLambertMaterial({ map: texSet.bark, color: 0xffffff }));
  const broadGeo = trackGeo(new THREE.IcosahedronGeometry(1.0, 1));
  const coniferGeo = trackGeo(new THREE.ConeGeometry(1.0, 1.0, 7));
  const foliageMat = trackMat(
    new THREE.MeshLambertMaterial({ map: texSet.foliage, color: 0xffffff })
  );

  const treeTrunkMesh = new THREE.InstancedMesh(trunkGeo, barkMat, Math.max(1, totalTrunks));
  const broadCanopyMesh = new THREE.InstancedMesh(
    broadGeo,
    foliageMat,
    Math.max(1, totalBroadCanopies)
  );
  const coniferCanopyMesh = new THREE.InstancedMesh(
    coniferGeo,
    foliageMat,
    Math.max(1, totalConiferCanopies)
  );
  treeTrunkMesh.frustumCulled = false;
  broadCanopyMesh.frustumCulled = false;
  coniferCanopyMesh.frustumCulled = false;

  if (totalTrunks === 0) {
    treeTrunkMesh.setMatrixAt(0, hiddenMat);
    treeTrunkMesh.setColorAt(0, tempColor.setHex(toneHex(0x4c4036)));
  }
  if (totalBroadCanopies === 0) {
    broadCanopyMesh.setMatrixAt(0, hiddenMat);
    broadCanopyMesh.setColorAt(0, tempColor.setHex(toneHex(0x3d4d37)));
  }
  if (totalConiferCanopies === 0) {
    coniferCanopyMesh.setMatrixAt(0, hiddenMat);
    coniferCanopyMesh.setColorAt(0, tempColor.setHex(toneHex(0x35463a)));
  }

  let trunkCursor = 0;
  let broadCursor = 0;
  let coniferCursor = 0;

  for (let i = 0; i < prebuiltTrees.length; i++) {
    const item = prebuiltTrees[i];
    const t = item.t;
    const trunkMeshIndices: number[] = [];
    const canopyMeshIndices: number[] = [];

    for (let j = 0; j < item.trunks.length; j++) {
      trunkMeshIndices.push(trunkCursor);
      treeTrunkMesh.setColorAt(trunkCursor, tempColor.setHex(toneHex(t.barkColor)));
      trunkCursor++;
    }
    for (let j = 0; j < item.canopies.length; j++) {
      if (item.kind === 'conifer') {
        canopyMeshIndices.push(coniferCursor);
        coniferCanopyMesh.setColorAt(
          coniferCursor,
          tempColor.setHex(toneHex(t.canopyColor)).offsetHSL(0, 0, j * 0.015)
        );
        coniferCursor++;
      } else {
        canopyMeshIndices.push(broadCursor);
        broadCanopyMesh.setColorAt(
          broadCursor,
          tempColor.setHex(toneHex(t.canopyColor)).offsetHSL(0, 0, (j % 2 === 0 ? 1 : -1) * 0.02)
        );
        broadCursor++;
      }
    }

    treeStates.push({
      placement: t,
      fadeOpacity: 1.0,
      swayTimer: 0,
      swayDirX: 0,
      swayDirZ: 0,
      proxySlot: -1,
      trunkMeshIndices,
      trunkSpecs: item.trunks,
      canopyKind: item.kind,
      canopyMeshIndices,
      canopySpecs: item.canopies
    });

    spatialHash.insertCanopy(t.id, t.x, t.z, t.canopyRadius * 1.12);
  }

  if (treeTrunkMesh.instanceColor) treeTrunkMesh.instanceColor.needsUpdate = true;
  if (broadCanopyMesh.instanceColor) broadCanopyMesh.instanceColor.needsUpdate = true;
  if (coniferCanopyMesh.instanceColor) coniferCanopyMesh.instanceColor.needsUpdate = true;
  treeTrunkMesh.castShadow = true;
  broadCanopyMesh.castShadow = true;
  coniferCanopyMesh.castShadow = true;
  group.add(treeTrunkMesh, broadCanopyMesh, coniferCanopyMesh);

  const canopyProxies: CanopyFadeProxy[] = [];
  const MAX_CANOPY_PROXIES = 8;
  for (let p = 0; p < MAX_CANOPY_PROXIES; p++) {
    const pGroup = new THREE.Group();
    pGroup.visible = false;
    const bMat = trackMat(
      new THREE.MeshLambertMaterial({
        map: texSet.foliage,
        color: toneHex(0x4b5b3e),
        transparent: true,
        opacity: 0.25,
        depthWrite: false
      })
    );
    const cMat = trackMat(
      new THREE.MeshLambertMaterial({
        map: texSet.foliage,
        color: toneHex(0x35463a),
        transparent: true,
        opacity: 0.25,
        depthWrite: false
      })
    );
    const broadParts: THREE.Mesh[] = [];
    const coniferParts: THREE.Mesh[] = [];
    for (let k = 0; k < 4; k++) {
      const bm = new THREE.Mesh(broadGeo, bMat);
      bm.visible = false;
      bm.renderOrder = 2;
      const cm = new THREE.Mesh(coniferGeo, cMat);
      cm.visible = false;
      cm.renderOrder = 2;
      pGroup.add(bm, cm);
      broadParts.push(bm);
      coniferParts.push(cm);
    }
    group.add(pGroup);
    canopyProxies.push({
      inUseByTree: -1,
      group: pGroup,
      broadParts,
      coniferParts,
      broadMat: bMat,
      coniferMat: cMat
    });
  }

  const syncSingleTreeTransform = (ts: TreeRuntimeState, heightScale: number) => {
    const t = ts.placement;
    const sway = ts.swayTimer > 0 ? Math.sin(ts.swayTimer * 28) * ts.swayTimer * 0.22 : 0;
    const swayRx = ts.swayDirZ * sway;
    const swayRz = -ts.swayDirX * sway;

    for (let j = 0; j < ts.trunkSpecs.length; j++) {
      const sp = ts.trunkSpecs[j];
      dummy.position.set(t.x + sp.ox, sp.oy * heightScale, t.z + sp.oz);
      dummy.rotation.set(sp.rx + swayRx * 0.5, sp.ry, sp.rz + swayRz * 0.5);
      dummy.scale.set(sp.sx, sp.sy * heightScale, sp.sz);
      dummy.updateMatrix();
      treeTrunkMesh.setMatrixAt(ts.trunkMeshIndices[j], dummy.matrix);
    }

    const useProxy = ts.fadeOpacity < 0.995 && ts.proxySlot >= 0;
    const targetInstMesh = ts.canopyKind === 'conifer' ? coniferCanopyMesh : broadCanopyMesh;

    for (let j = 0; j < ts.canopySpecs.length; j++) {
      const sp = ts.canopySpecs[j];
      if (useProxy) {
        targetInstMesh.setMatrixAt(ts.canopyMeshIndices[j], hiddenMat);
      } else {
        dummy.position.set(
          t.x + sp.ox + ts.swayDirX * sway * 1.8,
          sp.oy * heightScale,
          t.z + sp.oz + ts.swayDirZ * sway * 1.8
        );
        dummy.rotation.set(swayRx, sp.rotY, swayRz);
        dummy.scale.set(sp.sx, sp.sy * heightScale, sp.sz);
        dummy.updateMatrix();
        targetInstMesh.setMatrixAt(ts.canopyMeshIndices[j], dummy.matrix);
      }
    }

    if (useProxy) {
      const proxy = canopyProxies[ts.proxySlot];
      proxy.group.visible = true;
      const mat = ts.canopyKind === 'conifer' ? proxy.coniferMat : proxy.broadMat;
      mat.color.setHex(toneHex(t.canopyColor));
      mat.opacity = ts.fadeOpacity;
      for (let k = 0; k < 4; k++) {
        const bm = proxy.broadParts[k];
        const cm = proxy.coniferParts[k];
        if (k < ts.canopySpecs.length) {
          const sp = ts.canopySpecs[k];
          const activePart = ts.canopyKind === 'conifer' ? cm : bm;
          const inactivePart = ts.canopyKind === 'conifer' ? bm : cm;
          inactivePart.visible = false;
          activePart.visible = true;
          activePart.position.set(
            t.x + sp.ox + ts.swayDirX * sway * 1.8,
            sp.oy * heightScale,
            t.z + sp.oz + ts.swayDirZ * sway * 1.8
          );
          activePart.rotation.set(swayRx, sp.rotY, swayRz);
          activePart.scale.set(sp.sx, sp.sy * heightScale, sp.sz);
        } else {
          bm.visible = false;
          cm.visible = false;
        }
      }
    }
  };

  let lastTreeHeightScale = settings.treeHeightScale;
  for (const ts of treeStates) {
    syncSingleTreeTransform(ts, lastTreeHeightScale);
  }
  treeTrunkMesh.instanceMatrix.needsUpdate = true;
  broadCanopyMesh.instanceMatrix.needsUpdate = true;
  coniferCanopyMesh.instanceMatrix.needsUpdate = true;

  // 6. Instanced Grass Tufts (Strictly on DIRT tree pits)
  const maxGrassCount = Math.max(1, grid.grass.length);
  const grassGeo = trackGeo(createGrassTuftGeometry());
  const grassMat = trackMat(
    new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide })
  );
  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, maxGrassCount);
  grassMesh.frustumCulled = false;

  if (grid.grass.length === 0) {
    grassMesh.setMatrixAt(0, hiddenMat);
    grassMesh.setColorAt(0, tempColor.setHex(toneHex(0x4b5c3e)));
  } else {
    for (let i = 0; i < grid.grass.length; i++) {
      const g = grid.grass[i];
      dummy.position.set(g.x, 0.01, g.z);
      dummy.rotation.set(0, g.yaw, 0);
      dummy.scale.set(g.scale, g.scale, g.scale);
      dummy.updateMatrix();
      grassMesh.setMatrixAt(i, dummy.matrix);
      grassMesh.setColorAt(i, tempColor.setHex(toneHex(g.colorHex)));
    }
  }
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  group.add(grassMesh);

  const updateGrassDensity = (density: number) => {
    if (grid.grass.length === 0) {
      grassMesh.count = 0;
      return;
    }
    const frac = Math.max(0.05, Math.min(1.0, density * 0.55));
    grassMesh.count = Math.max(1, Math.floor(maxGrassCount * frac));
  };
  updateGrassDensity(settings.dirtGrassDensity);

  // Per-frame active canopy query buffers (zero allocation)
  const overlapIds: number[] = [];
  const overlapSet = new Set<number>();
  const activeFadingSet = new Set<number>();

  const updateTrees = (
    dt: number,
    playerX: number,
    playerZ: number,
    reticleX: number,
    reticleZ: number,
    camDirX: number,
    camDirZ: number,
    combatEnemies: ReadonlyArray<EnemyCanopyTarget>,
    curSettings: GameSettings
  ) => {
    let trunksDirty = false;
    let broadDirty = false;
    let coniferDirty = false;

    if (Math.abs(curSettings.treeHeightScale - lastTreeHeightScale) > 0.002) {
      lastTreeHeightScale = curSettings.treeHeightScale;
      for (const ts of treeStates) {
        syncSingleTreeTransform(ts, lastTreeHeightScale);
      }
      trunksDirty = true;
      broadDirty = true;
      coniferDirty = true;
    }

    overlapIds.length = 0;
    overlapSet.clear();
    spatialHash.queryCanopies(playerX, playerZ, 1.4, overlapIds);
    spatialHash.queryCanopies(playerX + camDirX * 3.0, playerZ + camDirZ * 3.0, 2.2, overlapIds);
    spatialHash.queryCanopies(playerX + camDirX * 6.0, playerZ + camDirZ * 6.0, 2.4, overlapIds);
    spatialHash.queryCanopies(reticleX, reticleZ, 1.25, overlapIds);

    for (let i = 0; i < combatEnemies.length; i++) {
      const e = combatEnemies[i];
      spatialHash.queryCanopies(e.x, e.z, 1.5, overlapIds);
      spatialHash.queryCanopies(e.x + camDirX * 3.0, e.z + camDirZ * 3.0, 2.0, overlapIds);
      spatialHash.queryCanopies(e.x + camDirX * 5.8, e.z + camDirZ * 5.8, 2.2, overlapIds);
    }

    for (let i = 0; i < overlapIds.length; i++) {
      const cid = overlapIds[i];
      overlapSet.add(cid);
      activeFadingSet.add(cid);
    }

    const fadeRate = dt * 9.5;
    for (const id of activeFadingSet) {
      const ts = treeStates[id];
      if (!ts) {
        activeFadingSet.delete(id);
        continue;
      }

      const isOverlapped = overlapSet.has(id);
      const targetOpacity = isOverlapped ? curSettings.canopyFadeOpacity : 1.0;
      const prevOpacity = ts.fadeOpacity;
      ts.fadeOpacity += (targetOpacity - ts.fadeOpacity) * Math.min(1, fadeRate);

      if (ts.fadeOpacity < 0.995 && ts.proxySlot < 0) {
        for (let p = 0; p < canopyProxies.length; p++) {
          if (canopyProxies[p].inUseByTree < 0) {
            canopyProxies[p].inUseByTree = id;
            ts.proxySlot = p;
            break;
          }
        }
      }

      if (ts.fadeOpacity >= 0.995 && !isOverlapped) {
        ts.fadeOpacity = 1.0;
        if (ts.proxySlot >= 0) {
          const proxy = canopyProxies[ts.proxySlot];
          proxy.inUseByTree = -1;
          proxy.group.visible = false;
          ts.proxySlot = -1;
        }
        activeFadingSet.delete(id);
      }

      if (Math.abs(ts.fadeOpacity - prevOpacity) > 0.0005 || ts.fadeOpacity === 1.0) {
        syncSingleTreeTransform(ts, lastTreeHeightScale);
        if (ts.canopyKind === 'conifer') coniferDirty = true;
        else broadDirty = true;
      }
    }

    for (let i = 0; i < treeStates.length; i++) {
      const ts = treeStates[i];
      if (ts.swayTimer <= 0) continue;
      ts.swayTimer = Math.max(0, ts.swayTimer - dt);
      syncSingleTreeTransform(ts, lastTreeHeightScale);
      trunksDirty = true;
      if (ts.canopyKind === 'conifer') coniferDirty = true;
      else broadDirty = true;
    }

    if (trunksDirty) treeTrunkMesh.instanceMatrix.needsUpdate = true;
    if (broadDirty) broadCanopyMesh.instanceMatrix.needsUpdate = true;
    if (coniferDirty) coniferCanopyMesh.instanceMatrix.needsUpdate = true;
  };

  // Per-frame High Wall & Town Hall Column Occlusion Fading (zero allocation)
  const occOverlapIds: number[] = [];
  const occOverlapSet = new Set<number>();
  const occActiveFadingSet = new Set<number>();

  const updateOccluders = (
    dt: number,
    playerX: number,
    playerZ: number,
    reticleX: number,
    reticleZ: number,
    camDirX: number,
    camDirZ: number,
    combatEnemies: ReadonlyArray<EnemyCanopyTarget>
  ) => {
    occOverlapIds.length = 0;
    occOverlapSet.clear();

    // Check corridor from player toward camera (+Z in 2.5D top-down view)
    spatialHash.queryOccluders(playerX + camDirX * 1.8, playerZ + camDirZ * 1.8, 1.4, occOverlapIds);
    spatialHash.queryOccluders(playerX + camDirX * 4.4, playerZ + camDirZ * 4.4, 1.9, occOverlapIds);
    spatialHash.queryOccluders(playerX + camDirX * 7.2, playerZ + camDirZ * 7.2, 2.0, occOverlapIds);
    spatialHash.queryOccluders(reticleX + camDirX * 2.2, reticleZ + camDirZ * 2.2, 1.2, occOverlapIds);

    for (let i = 0; i < combatEnemies.length; i++) {
      const e = combatEnemies[i];
      spatialHash.queryOccluders(e.x + camDirX * 1.8, e.z + camDirZ * 1.8, 1.4, occOverlapIds);
      spatialHash.queryOccluders(e.x + camDirX * 4.4, e.z + camDirZ * 4.4, 1.8, occOverlapIds);
      spatialHash.queryOccluders(e.x + camDirX * 6.8, e.z + camDirZ * 6.8, 1.9, occOverlapIds);
    }

    for (let i = 0; i < occOverlapIds.length; i++) {
      const oid = occOverlapIds[i];
      occOverlapSet.add(oid);
      occActiveFadingSet.add(oid);
    }

    let wallsDirty = false;
    let colsDirty = false;
    const fadeRate = dt * 10.0;

    for (const oid of occActiveFadingSet) {
      const os = occluderStates[oid];
      if (!os) {
        occActiveFadingSet.delete(oid);
        continue;
      }

      const isBlocking = occOverlapSet.has(oid);
      const targetOpacity = isBlocking ? 0.30 : 1.0;
      const prevOpacity = os.fadeOpacity;
      os.fadeOpacity += (targetOpacity - os.fadeOpacity) * Math.min(1, fadeRate);

      if (os.fadeOpacity < 0.99 && os.proxySlot < 0) {
        for (let p = 0; p < occluderProxies.length; p++) {
          if (occluderProxies[p].inUseBy < 0) {
            occluderProxies[p].inUseBy = oid;
            os.proxySlot = p;
            break;
          }
        }
      }

      if (os.fadeOpacity >= 0.99 && !isBlocking) {
        os.fadeOpacity = 1.0;
        if (os.proxySlot >= 0) {
          const proxy = occluderProxies[os.proxySlot];
          proxy.inUseBy = -1;
          proxy.boxMesh.visible = false;
          proxy.colMesh.visible = false;
          os.proxySlot = -1;
        }
        occActiveFadingSet.delete(oid);
      }

      if (Math.abs(os.fadeOpacity - prevOpacity) > 0.0005 || os.fadeOpacity === 1.0) {
        syncSingleOccluder(os);
        if (os.isColumn) colsDirty = true;
        else wallsDirty = true;
      }
    }

    if (wallsDirty) wallMesh.instanceMatrix.needsUpdate = true;
    if (colsDirty) colMesh.instanceMatrix.needsUpdate = true;
  };

  const getFadedTreeCount = () => {
    let count = 0;
    for (const id of activeFadingSet) {
      const ts = treeStates[id];
      if (ts && ts.fadeOpacity < 0.9) count++;
    }
    return count;
  };

  const getFadedOccluderCount = () => {
    let count = 0;
    for (const oid of occActiveFadingSet) {
      const os = occluderStates[oid];
      if (os && os.fadeOpacity < 0.9) count++;
    }
    return count;
  };

  const tempMat = new THREE.Matrix4();
  const offsetMat = new THREE.Matrix4();
  const buckleMat = new THREE.Matrix4();
  const tiltMat = new THREE.Matrix4();
  const tempEuler = new THREE.Euler();
  const tempAxis = new THREE.Vector3();

  // 6. Destructible Square Fixtures & Unified Structure Collider Registry
  let rngState = ((grid.seed ^ 0x9e3779b9) >>> 0) || 133791;
  const nextRand = (): number => {
    rngState = (rngState * 1664525 + 1013904223) >>> 0;
    return rngState / 4294967296;
  };

  let nextColliderId = grid.colliders.reduce((m, c) => Math.max(m, c.id), 0) + 1;
  const baseColliderTemplate = grid.colliders[0];
  const addFixtureCollider = (
    x: number,
    z: number,
    halfW: number,
    halfD: number,
    yaw: number,
    heightType: 'low' | 'high',
    topY: number,
    nonBlocking = false
  ): ColliderBox | null => {
    if (!baseColliderTemplate) return null;
    const col: ColliderBox = {
      ...baseColliderTemplate,
      id: nextColliderId++,
      kind: 'wall',
      refIndex: -1,
      x,
      z,
      halfW,
      halfD,
      cos: Math.cos(yaw),
      sin: Math.sin(yaw),
      heightType,
      topY,
      isCarCabin: false,
      disabled: false,
      nonBlocking
    };
    spatialHash.insertCollider(col);
    return col;
  };

  const placedFixtureSpots: { x: number; z: number; r: number }[] = [];
  for (const b of benchStates) placedFixtureSpots.push({ x: b.x, z: b.z, r: Math.max(b.w, b.d) * 0.55 });
  for (const l of lampStates) placedFixtureSpots.push({ x: l.x, z: l.z, r: 0.45 });

  const findOpenSpot = (
    baseX: number,
    baseZ: number,
    minClearance: number,
    selfRadius = 0.85
  ): { x: number; z: number } | null => {
    const radii = [0, 0.95, 1.85, 2.85, 3.85];
    for (let ri = 0; ri < radii.length; ri++) {
      const r = radii[ri];
      const steps = r === 0 ? 1 : 8;
      for (let si = 0; si < steps; si++) {
        const ang = (si / steps) * Math.PI * 2 + ri * 0.4;
        const cx = baseX + Math.cos(ang) * r;
        const cz = baseZ + Math.sin(ang) * r;
        if (Math.hypot(cx, cz) < 3.4) continue;
        if (
          !spatialHash.isWalkableCell(cx, cz) ||
          !spatialHash.isWalkableCell(cx + 0.5, cz) ||
          !spatialHash.isWalkableCell(cx - 0.5, cz) ||
          !spatialHash.isWalkableCell(cx, cz + 0.5) ||
          !spatialHash.isWalkableCell(cx, cz - 0.5)
        ) {
          continue;
        }
        if (spatialHash.isPointBlocked(cx, cz, minClearance)) continue;
        let overlap = false;
        for (let pi = 0; pi < placedFixtureSpots.length; pi++) {
          const sp = placedFixtureSpots[pi];
          if (Math.hypot(cx - sp.x, cz - sp.z) < sp.r + selfRadius) {
            overlap = true;
            break;
          }
        }
        if (!overlap) {
          return { x: cx, z: cz };
        }
      }
    }
    return null;
  };

  type FixtureKind =
    | 'bench'
    | 'lamp'
    | 'sandbag'
    | 'planter'
    | 'trash_bin'
    | 'sign'
    | 'elec_box'
    | 'window'
    | 'plaster'
    | 'concrete'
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

  interface StructureBinding {
    kind: FixtureKind;
    index: number;
    colorHex?: number;
  }

  const structureByColliderId = new Map<number, StructureBinding>();

  // Bind existing grid wall colliders -> bench, lamp, plaster (columns/tall walls), concrete (curbs/fountain/low stone)
  for (let i = 0; i < grid.colliders.length; i++) {
    const c = grid.colliders[i];
    if (c.kind !== 'wall') continue;

    let bound = false;
    for (let bi = 0; bi < benchStates.length; bi++) {
      const b = benchStates[bi];
      if (Math.hypot(c.x - b.x, c.z - b.z) < 0.45) {
        b.colliderIds.push(c.id);
        structureByColliderId.set(c.id, { kind: 'bench', index: bi, colorHex: toneHex(b.colorHex) });
        bound = true;
        break;
      }
    }
    if (bound) continue;

    for (let li = 0; li < lampStates.length; li++) {
      const l = lampStates[li];
      if (Math.hypot(c.x - l.x, c.z - l.z) < 0.45) {
        l.colliderIds.push(c.id);
        structureByColliderId.set(c.id, { kind: 'lamp', index: li });
        bound = true;
        break;
      }
    }
    if (bound) continue;

    for (let ci = 0; ci < colSegs.length; ci++) {
      const colSeg = colSegs[ci];
      if (Math.hypot(c.x - colSeg.x, c.z - colSeg.z) < 0.58) {
        structureByColliderId.set(c.id, {
          kind: 'plaster',
          index: ci,
          colorHex: toneHex(colSeg.colorHex)
        });
        bound = true;
        break;
      }
    }
    if (bound) continue;

    let fountainIdx = -1;
    let fColor = 0xc2bab0;
    for (let fi = 0; fi < fountainSegs.length; fi++) {
      const f = fountainSegs[fi];
      if (Math.hypot(c.x - f.x, c.z - f.z) < f.w * 0.5 + 0.55) {
        fountainIdx = fi;
        fColor = f.colorHex;
        break;
      }
    }
    if (fountainIdx >= 0) {
      structureByColliderId.set(c.id, {
        kind: 'fountain',
        index: fountainIdx,
        colorHex: toneHex(fColor)
      });
      continue;
    }

    let matchedWallColor = 0xe2ddd2;
    let bestWallDist = 9999;
    const directWall = c.refIndex >= 0 && c.refIndex < grid.walls.length ? grid.walls[c.refIndex] : null;
    if (directWall && Math.hypot(c.x - directWall.x, c.z - directWall.z) < Math.max(directWall.w, directWall.d) + 1.0) {
      matchedWallColor = directWall.colorHex;
    } else {
      for (let wi = 0; wi < boxWallSegs.length; wi++) {
        const bw = boxWallSegs[wi];
        const d = Math.hypot(c.x - bw.x, c.z - bw.z);
        if (d < bestWallDist) {
          bestWallDist = d;
          matchedWallColor = bw.colorHex;
        }
      }
    }

    if (c.topY >= 2.2) {
      structureByColliderId.set(c.id, {
        kind: 'plaster',
        index: -1,
        colorHex: toneHex(matchedWallColor)
      });
    } else {
      structureByColliderId.set(c.id, {
        kind: 'concrete',
        index: -1,
        colorHex: toneHex(matchedWallColor)
      });
    }
  }

  for (let bi = 0; bi < benchStates.length; bi++) {
    const b = benchStates[bi];
    if (b.colliderIds.length === 0) {
      const col = addFixtureCollider(b.x, b.z, b.w * 0.5, b.d * 0.5, b.yaw, 'low', 0.58);
      if (col) {
        b.colliderIds.push(col.id);
        structureByColliderId.set(col.id, { kind: 'bench', index: bi, colorHex: toneHex(b.colorHex) });
      }
    }
  }

  for (let li = 0; li < lampStates.length; li++) {
    const l = lampStates[li];
    if (l.colliderIds.length === 0) {
      const col = addFixtureCollider(l.x, l.z, 0.22, 0.22, 0, 'high', l.h);
      if (col) {
        l.colliderIds.push(col.id);
        structureByColliderId.set(col.id, { kind: 'lamp', index: li });
      }
    }
  }

  // 6a. Sandbag Barricades (5 stacked barricades; degrade in height under sustained gunfire)
  interface SandbagRuntimeState {
    x: number;
    z: number;
    yaw: number;
    hp: number;
    maxHp: number;
    stage: number;
    destroyed: boolean;
    indices: [number, number, number];
    collider: ColliderBox | null;
  }
  const sandbagStates: SandbagRuntimeState[] = [];
  let sandbagMeshRef: THREE.InstancedMesh | null = null;
  if (!isHub) {
    const sandbagAnchors: [number, number, number][] = [
      [-11.8, -8.5, 0.32],
      [11.8, -8.5, -0.32]
    ];
    const validBags: { x: number; z: number; yaw: number; col: ColliderBox | null }[] = [];
    for (let i = 0; i < sandbagAnchors.length; i++) {
      const [ax, az, ayaw] = sandbagAnchors[i];
      const spot = findOpenSpot(ax, az, 1.35, 1.15);
      if (!spot) continue;
      const col = addFixtureCollider(spot.x, spot.z, 1.05, 0.34, ayaw, 'low', 1.02);
      placedFixtureSpots.push({ x: spot.x, z: spot.z, r: 1.15 });
      validBags.push({ x: spot.x, z: spot.z, yaw: ayaw, col });
    }
    if (validBags.length > 0) {
      const sbMat = trackMat(new THREE.MeshLambertMaterial({ map: texSet.concrete, color: 0xffffff }));
      const sbMesh = new THREE.InstancedMesh(wallGeo, sbMat, validBags.length * 3);
      sbMesh.frustumCulled = false;
      sandbagMeshRef = sbMesh;
      for (let i = 0; i < validBags.length; i++) {
        const sb = validBags[i];
        const i0 = i * 3;
        const i1 = i * 3 + 1;
        const i2 = i * 3 + 2;

        dummy.position.set(sb.x, 0.17, sb.z);
        dummy.rotation.set(0, -sb.yaw, 0);
        dummy.scale.set(2.1, 0.34, 0.68);
        dummy.updateMatrix();
        sbMesh.setMatrixAt(i0, dummy.matrix);
        sbMesh.setColorAt(i0, tempColor.setHex(toneHex(0xb39f79)));

        dummy.position.set(sb.x, 0.49, sb.z);
        dummy.rotation.set(0, -sb.yaw + 0.04, 0);
        dummy.scale.set(1.88, 0.32, 0.6);
        dummy.updateMatrix();
        sbMesh.setMatrixAt(i1, dummy.matrix);
        sbMesh.setColorAt(i1, tempColor.setHex(toneHex(0xa8946f)));

        dummy.position.set(sb.x, 0.78, sb.z);
        dummy.rotation.set(0, -sb.yaw - 0.04, 0);
        dummy.scale.set(1.56, 0.28, 0.52);
        dummy.updateMatrix();
        sbMesh.setMatrixAt(i2, dummy.matrix);
        sbMesh.setColorAt(i2, tempColor.setHex(toneHex(0xbca882)));

        const stateIdx = sandbagStates.length;
        sandbagStates.push({
          x: sb.x,
          z: sb.z,
          yaw: sb.yaw,
          hp: 90,
          maxHp: 90,
          stage: 0,
          destroyed: false,
          indices: [i0, i1, i2],
          collider: sb.col
        });
        if (sb.col) {
          structureByColliderId.set(sb.col.id, { kind: 'sandbag', index: stateIdx });
        }
      }
      sbMesh.instanceMatrix.needsUpdate = true;
      if (sbMesh.instanceColor) sbMesh.instanceColor.needsUpdate = true;
      group.add(sbMesh);
    }
  }

  // 6b. Concrete Flower Planters (5 planters with soil slabs and lush foliage bushes)
  interface PlanterRuntimeState {
    x: number;
    z: number;
    yaw: number;
    hp: number;
    maxHp: number;
    stage: number;
    destroyed: boolean;
    boxIdx: number;
    soilIdx: number;
    foliageIndices: [number, number, number];
  }
  const planterStates: PlanterRuntimeState[] = [];
  let planterBoxMeshRef: THREE.InstancedMesh | null = null;
  let planterSoilMeshRef: THREE.InstancedMesh | null = null;
  let planterFoliageMeshRef: THREE.InstancedMesh | null = null;
  if (!isHub) {
    const planterAnchors: [number, number, number][] = [
      [-12.2, -15.5, 0.0],
      [12.2, -15.5, 0.0]
    ];
    const validPlanters: { x: number; z: number; yaw: number; col: ColliderBox | null }[] = [];
    for (let i = 0; i < planterAnchors.length; i++) {
      const [ax, az, ayaw] = planterAnchors[i];
      const spot = findOpenSpot(ax, az, 1.1, 0.9);
      if (!spot) continue;
      const col = addFixtureCollider(spot.x, spot.z, 0.74, 0.48, ayaw, 'low', 0.66);
      placedFixtureSpots.push({ x: spot.x, z: spot.z, r: 0.9 });
      validPlanters.push({ x: spot.x, z: spot.z, yaw: ayaw, col });
    }
    if (validPlanters.length > 0) {
      const boxMat = trackMat(new THREE.MeshLambertMaterial({ map: texSet.concrete, color: 0xffffff }));
      const soilMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xffffff }));
      const folGeo = trackGeo(new THREE.DodecahedronGeometry(0.28, 0));
      const folMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xffffff }));

      const pBoxMesh = new THREE.InstancedMesh(wallGeo, boxMat, validPlanters.length);
      const pSoilMesh = new THREE.InstancedMesh(wallGeo, soilMat, validPlanters.length);
      const pFolMesh = new THREE.InstancedMesh(folGeo, folMat, validPlanters.length * 3);
      pBoxMesh.frustumCulled = false;
      pSoilMesh.frustumCulled = false;
      pFolMesh.frustumCulled = false;
      planterBoxMeshRef = pBoxMesh;
      planterSoilMeshRef = pSoilMesh;
      planterFoliageMeshRef = pFolMesh;

      for (let i = 0; i < validPlanters.length; i++) {
        const pl = validPlanters[i];
        dummy.position.set(pl.x, 0.26, pl.z);
        dummy.rotation.set(0, -pl.yaw, 0);
        dummy.scale.set(1.48, 0.52, 0.96);
        dummy.updateMatrix();
        pBoxMesh.setMatrixAt(i, dummy.matrix);
        pBoxMesh.setColorAt(i, tempColor.setHex(toneHex(0x9ea3a7)));

        dummy.position.set(pl.x, 0.52, pl.z);
        dummy.rotation.set(0, -pl.yaw, 0);
        dummy.scale.set(1.26, 0.14, 0.74);
        dummy.updateMatrix();
        pSoilMesh.setMatrixAt(i, dummy.matrix);
        pSoilMesh.setColorAt(i, tempColor.setHex(toneHex(0x3a2a1e)));

        const cosY = Math.cos(pl.yaw);
        const sinY = Math.sin(pl.yaw);
        const bushOffsets: [number, number, number, number, number][] = [
          [-0.4, 0.72, 0.05, 1.0, 0x446338],
          [0.02, 0.76, -0.06, 1.12, 0x547442],
          [0.42, 0.71, 0.06, 0.95, 0x4b6c3c]
        ];
        const fIndices: [number, number, number] = [i * 3, i * 3 + 1, i * 3 + 2];
        for (let k = 0; k < 3; k++) {
          const [lx, ly, lz, sc, hex] = bushOffsets[k];
          const wx = pl.x + lx * cosY - lz * sinY;
          const wz = pl.z + lx * sinY + lz * cosY;
          dummy.position.set(wx, ly, wz);
          dummy.rotation.set(0.2 * k, k * 1.1, 0.12);
          dummy.scale.set(sc * 1.12, sc * 0.88, sc * 1.05);
          dummy.updateMatrix();
          pFolMesh.setMatrixAt(fIndices[k], dummy.matrix);
          pFolMesh.setColorAt(fIndices[k], tempColor.setHex(toneHex(hex)));
        }

        const pIdx = planterStates.length;
        planterStates.push({
          x: pl.x,
          z: pl.z,
          yaw: pl.yaw,
          hp: 75,
          maxHp: 75,
          stage: 0,
          destroyed: false,
          boxIdx: i,
          soilIdx: i,
          foliageIndices: fIndices
        });
        if (pl.col) {
          structureByColliderId.set(pl.col.id, {
            kind: 'planter',
            index: pIdx,
            colorHex: toneHex(0x9ea3a7)
          });
        }
      }
      pBoxMesh.instanceMatrix.needsUpdate = true;
      if (pBoxMesh.instanceColor) pBoxMesh.instanceColor.needsUpdate = true;
      pSoilMesh.instanceMatrix.needsUpdate = true;
      if (pSoilMesh.instanceColor) pSoilMesh.instanceColor.needsUpdate = true;
      pFolMesh.instanceMatrix.needsUpdate = true;
      if (pFolMesh.instanceColor) pFolMesh.instanceColor.needsUpdate = true;
      group.add(pBoxMesh, pSoilMesh, pFolMesh);
    }
  }

  // 6c. Metal Trash Bins / Dumpsters (6 bins that tilt, tip over, and spill pooled trash scraps)
  interface TrashBinRuntimeState {
    x: number;
    z: number;
    baseYaw: number;
    hp: number;
    destroyed: boolean;
    bodyIdx: number;
    lidIdx: number;
    tiltAngle: number;
    targetTilt: number;
    tiltDirX: number;
    tiltDirZ: number;
    colliderId: number;
  }
  const trashBinStates: TrashBinRuntimeState[] = [];
  let trashBinBodyMeshRef: THREE.InstancedMesh | null = null;
  let trashBinLidMeshRef: THREE.InstancedMesh | null = null;
  if (!isHub) {
    const binAnchors: [number, number, number][] = [
      [-13.5, -4.0, 0.2],
      [13.5, -4.0, -0.2],
      [-9.5, 11.5, 0.6],
      [9.5, 11.5, -0.6],
      [-4.8, -14.5, 0.1],
      [4.8, -14.5, -0.1]
    ];
    for (let bi = 0; bi < Math.min(3, benchStates.length); bi++) {
      const b = benchStates[bi * 2 % benchStates.length];
      if (bi < binAnchors.length) {
        binAnchors[bi] = [
          b.x + Math.cos(b.yaw) * (b.w * 0.5 + 0.95),
          b.z + Math.sin(b.yaw) * (b.w * 0.5 + 0.95),
          b.yaw
        ];
      }
    }
    const validBins: {
      x: number;
      z: number;
      yaw: number;
      colorHex: number;
      col: ColliderBox | null;
    }[] = [];
    for (let i = 0; i < binAnchors.length; i++) {
      const [ax, az, ayaw] = binAnchors[i];
      const spot = findOpenSpot(ax, az, 0.72, 0.55);
      if (!spot) continue;
      const col = addFixtureCollider(spot.x, spot.z, 0.36, 0.36, 0, 'low', 0.94, true);
      placedFixtureSpots.push({ x: spot.x, z: spot.z, r: 0.55 });
      validBins.push({
        x: spot.x,
        z: spot.z,
        yaw: ayaw,
        colorHex: i % 2 === 0 ? 0x344248 : 0x3d484d,
        col
      });
    }
    for (const sc of grid.streetClutter) {
      if (sc.kind !== 'trash_bin') continue;
      if (!spatialHash.isWalkableCell(sc.x, sc.z) || spatialHash.isPointBlocked(sc.x, sc.z, 0.42)) {
        continue;
      }
      const col = addFixtureCollider(sc.x, sc.z, 0.36, 0.36, 0, 'low', 0.94, true);
      placedFixtureSpots.push({ x: sc.x, z: sc.z, r: 0.55 });
      validBins.push({
        x: sc.x,
        z: sc.z,
        yaw: sc.yaw,
        colorHex: sc.colorHex,
        col
      });
    }
    if (validBins.length > 0) {
      const binBodyGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.29, 0.86, 10));
      binBodyGeo.translate(0, 0.43, 0);
      const binLidGeo = trackGeo(new THREE.CylinderGeometry(0.34, 0.34, 0.1, 10));
      binLidGeo.translate(0, 0.88, 0);
      const binMat = trackMat(new THREE.MeshLambertMaterial({ map: texSet.metalCase, color: 0xffffff }));

      const bodyMesh = new THREE.InstancedMesh(binBodyGeo, binMat, validBins.length);
      const lidMesh = new THREE.InstancedMesh(binLidGeo, binMat, validBins.length);
      bodyMesh.frustumCulled = false;
      lidMesh.frustumCulled = false;
      trashBinBodyMeshRef = bodyMesh;
      trashBinLidMeshRef = lidMesh;

      for (let i = 0; i < validBins.length; i++) {
        const vb = validBins[i];
        dummy.position.set(vb.x, 0, vb.z);
        dummy.rotation.set(0, -vb.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bodyMesh.setMatrixAt(i, dummy.matrix);
        bodyMesh.setColorAt(i, tempColor.setHex(toneHex(vb.colorHex)));
        lidMesh.setMatrixAt(i, dummy.matrix);
        lidMesh.setColorAt(i, tempColor.setHex(toneHex(0x283035)));

        const tbIdx = trashBinStates.length;
        trashBinStates.push({
          x: vb.x,
          z: vb.z,
          baseYaw: vb.yaw,
          hp: 55,
          destroyed: false,
          bodyIdx: i,
          lidIdx: i,
          tiltAngle: 0,
          targetTilt: 0,
          tiltDirX: 1,
          tiltDirZ: 0,
          colliderId: vb.col ? vb.col.id : -1
        });
        if (vb.col) {
          structureByColliderId.set(vb.col.id, { kind: 'trash_bin', index: tbIdx });
        }
      }
      bodyMesh.instanceMatrix.needsUpdate = true;
      if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;
      lidMesh.instanceMatrix.needsUpdate = true;
      if (lidMesh.instanceColor) lidMesh.instanceColor.needsUpdate = true;
      group.add(bodyMesh, lidMesh);
    }
  }

  // 6d. Road Signs & Street Bollards (7 metallic posts; bend/lean on hit; signs lose plate)
  interface SignRuntimeState {
    x: number;
    z: number;
    yaw: number;
    height: number;
    radiusScale: number;
    hp: number;
    hasPlate: boolean;
    plateKnockedOff: boolean;
    plateColor: number;
    poleIdx: number;
    plateIdx: number;
    bendAngle: number;
    bendDirX: number;
    bendDirZ: number;
    wobbleTimer: number;
  }
  const signStates: SignRuntimeState[] = [];
  let signPoleMeshRef: THREE.InstancedMesh | null = null;
  let signPlateMeshRef: THREE.InstancedMesh | null = null;
  if (!isHub) {
    const signAnchors: [number, number, number, boolean, number][] = [
      [-14.2, -9.8, 0.15, true, 0x2d6496],
      [14.2, -9.8, -0.15, true, 0xb54434],
      [-14.5, 9.6, 0.35, true, 0xd8a832],
      [14.5, 9.6, -0.35, true, 0x2d6496],
      [-3.2, 8.8, 0.0, false, 0x4b535b],
      [3.2, 8.8, 0.0, false, 0x4b535b],
      [0.0, -14.8, 0.0, false, 0xd8a832]
    ];
    const validSigns: {
      x: number;
      z: number;
      yaw: number;
      hasPlate: boolean;
      plateColor: number;
      col: ColliderBox | null;
    }[] = [];
    for (let i = 0; i < signAnchors.length; i++) {
      const [ax, az, ayaw, hasPlate, pColor] = signAnchors[i];
      const spot = findOpenSpot(ax, az, 0.55, 0.45);
      if (!spot) continue;
      const col = addFixtureCollider(
        spot.x,
        spot.z,
        0.22,
        0.22,
        0,
        hasPlate ? 'high' : 'low',
        hasPlate ? 2.35 : 0.88,
        true
      );
      placedFixtureSpots.push({ x: spot.x, z: spot.z, r: 0.45 });
      validSigns.push({ x: spot.x, z: spot.z, yaw: ayaw, hasPlate, plateColor: pColor, col });
    }
    const signPlates = validSigns.filter((s) => s.hasPlate);
    if (validSigns.length > 0) {
      const signPoleGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.068, 1.0, 6));
      signPoleGeo.translate(0, 0.5, 0);
      const signPoleMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xffffff }));
      const poleMesh = new THREE.InstancedMesh(signPoleGeo, signPoleMat, validSigns.length);
      poleMesh.frustumCulled = false;
      signPoleMeshRef = poleMesh;

      let plateMesh: THREE.InstancedMesh | null = null;
      if (signPlates.length > 0) {
        const plateGeo = trackGeo(new THREE.BoxGeometry(0.56, 0.56, 0.05));
        plateGeo.translate(0, 2.02, 0.03);
        const plateMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xffffff }));
        plateMesh = new THREE.InstancedMesh(plateGeo, plateMat, signPlates.length);
        plateMesh.frustumCulled = false;
        signPlateMeshRef = plateMesh;
      }

      let pSlot = 0;
      for (let i = 0; i < validSigns.length; i++) {
        const vs = validSigns[i];
        const h = vs.hasPlate ? 2.25 : 0.88;
        const rScale = vs.hasPlate ? 1.0 : 1.38;
        dummy.position.set(vs.x, 0, vs.z);
        dummy.rotation.set(0, -vs.yaw, 0);
        dummy.scale.set(rScale, h, rScale);
        dummy.updateMatrix();
        poleMesh.setMatrixAt(i, dummy.matrix);
        poleMesh.setColorAt(i, tempColor.setHex(toneHex(vs.hasPlate ? 0x5c646c : 0x3b4148)));

        let plateIdx = -1;
        if (vs.hasPlate && plateMesh) {
          plateIdx = pSlot++;
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          plateMesh.setMatrixAt(plateIdx, dummy.matrix);
          plateMesh.setColorAt(plateIdx, tempColor.setHex(toneHex(vs.plateColor)));
        }

        const stIdx = signStates.length;
        signStates.push({
          x: vs.x,
          z: vs.z,
          yaw: vs.yaw,
          height: h,
          radiusScale: rScale,
          hp: 45,
          hasPlate: vs.hasPlate,
          plateKnockedOff: !vs.hasPlate,
          plateColor: toneHex(vs.plateColor),
          poleIdx: i,
          plateIdx,
          bendAngle: 0,
          bendDirX: 0,
          bendDirZ: 1,
          wobbleTimer: 0
        });
        if (vs.col) {
          structureByColliderId.set(vs.col.id, {
            kind: 'sign',
            index: stIdx,
            colorHex: toneHex(vs.plateColor)
          });
        }
      }
      poleMesh.instanceMatrix.needsUpdate = true;
      if (poleMesh.instanceColor) poleMesh.instanceColor.needsUpdate = true;
      group.add(poleMesh);
      if (plateMesh) {
        plateMesh.instanceMatrix.needsUpdate = true;
        if (plateMesh.instanceColor) plateMesh.instanceColor.needsUpdate = true;
        group.add(plateMesh);
      }
    }
  }

  // 6e. Wall/Pole Electrical Boxes (6 boxes; short-circuit sparks and cut power to nearest street lamp)
  interface ElecBoxRuntimeState {
    x: number;
    z: number;
    yaw: number;
    hp: number;
    shorted: boolean;
    shortCircuitTimer: number;
    sparkAccum: number;
    linkedLampIdx: number;
    boxIdx: number;
    ledIdx: number;
  }
  const elecBoxStates: ElecBoxRuntimeState[] = [];
  let elecBoxMeshRef: THREE.InstancedMesh | null = null;
  let elecLedMeshRef: THREE.InstancedMesh | null = null;
  if (!isHub) {
    const candidateBoxes: { x: number; z: number; yaw: number; lampIdx: number }[] = [];
    for (let li = 0; li < lampStates.length && candidateBoxes.length < 6; li++) {
      const lp = lampStates[li];
      const ang = nextRand() * Math.PI * 2;
      for (let a = 0; a < 4; a++) {
        const theta = ang + a * (Math.PI * 0.5);
        const bx = lp.x + Math.cos(theta) * 0.36;
        const bz = lp.z + Math.sin(theta) * 0.36;
        if (spatialHash.isWalkableCell(bx, bz) && !spatialHash.isPointBlocked(bx, bz, 0.28)) {
          candidateBoxes.push({ x: bx, z: bz, yaw: theta, lampIdx: li });
          break;
        }
      }
    }
    if (candidateBoxes.length < 6 && lampStates.length > 0) {
      const fallbackPoints: [number, number][] = [
        [-10.2, 2.0],
        [10.2, 2.0],
        [-7.5, -13.5],
        [7.5, -13.5],
        [-15.5, -1.5],
        [15.5, -1.5]
      ];
      for (let i = 0; i < fallbackPoints.length && candidateBoxes.length < 6; i++) {
        const spot = findOpenSpot(fallbackPoints[i][0], fallbackPoints[i][1], 0.45, 0.38);
        if (!spot) continue;
        let nearestLamp = 0;
        let bestD = 99999;
        for (let li = 0; li < lampStates.length; li++) {
          const d = Math.hypot(spot.x - lampStates[li].x, spot.z - lampStates[li].z);
          if (d < bestD) {
            bestD = d;
            nearestLamp = li;
          }
        }
        candidateBoxes.push({ x: spot.x, z: spot.z, yaw: 0, lampIdx: nearestLamp });
      }
    }

    if (candidateBoxes.length > 0) {
      const boxMat = trackMat(new THREE.MeshLambertMaterial({ map: texSet.metalCase, color: 0xffffff }));
      const ledMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
      const eBoxMesh = new THREE.InstancedMesh(wallGeo, boxMat, candidateBoxes.length);
      const eLedMesh = new THREE.InstancedMesh(wallGeo, ledMat, candidateBoxes.length);
      eBoxMesh.frustumCulled = false;
      eLedMesh.frustumCulled = false;
      elecBoxMeshRef = eBoxMesh;
      elecLedMeshRef = eLedMesh;

      for (let i = 0; i < candidateBoxes.length; i++) {
        const cb = candidateBoxes[i];
        const col = addFixtureCollider(cb.x, cb.z, 0.24, 0.24, cb.yaw, 'high', 1.68);
        placedFixtureSpots.push({ x: cb.x, z: cb.z, r: 0.36 });

        dummy.position.set(cb.x, 1.24, cb.z);
        dummy.rotation.set(0, -cb.yaw, 0);
        dummy.scale.set(0.28, 0.58, 0.42);
        dummy.updateMatrix();
        eBoxMesh.setMatrixAt(i, dummy.matrix);
        eBoxMesh.setColorAt(i, tempColor.setHex(toneHex(0x5a636c)));

        const ledX = cb.x + Math.cos(cb.yaw) * 0.15;
        const ledZ = cb.z + Math.sin(cb.yaw) * 0.15;
        dummy.position.set(ledX, 1.38, ledZ);
        dummy.rotation.set(0, -cb.yaw, 0);
        dummy.scale.set(0.03, 0.08, 0.08);
        dummy.updateMatrix();
        eLedMesh.setMatrixAt(i, dummy.matrix);
        eLedMesh.setColorAt(i, tempColor.setHex(toneHex(0x58e27c)));

        const ebIdx = elecBoxStates.length;
        elecBoxStates.push({
          x: cb.x,
          z: cb.z,
          yaw: cb.yaw,
          hp: 35,
          shorted: false,
          shortCircuitTimer: 0,
          sparkAccum: 0,
          linkedLampIdx: cb.lampIdx,
          boxIdx: i,
          ledIdx: i
        });
        if (col) {
          structureByColliderId.set(col.id, { kind: 'elec_box', index: ebIdx });
        }
      }
      eBoxMesh.instanceMatrix.needsUpdate = true;
      if (eBoxMesh.instanceColor) eBoxMesh.instanceColor.needsUpdate = true;
      eLedMesh.instanceMatrix.needsUpdate = true;
      if (eLedMesh.instanceColor) eLedMesh.instanceColor.needsUpdate = true;
      group.add(eBoxMesh, eLedMesh);
    }
  }

  // 6f. Ground-Floor Storefront Windows (up to 14 windows on tall building facades)
  interface WindowRuntimeState {
    x: number;
    z: number;
    yaw: number;
    hp: number;
    shattered: boolean;
    backIdx: number;
    glassIdx: number;
    colliderId: number;
  }
  const windowStates: WindowRuntimeState[] = [];
  let windowBackMeshRef: THREE.InstancedMesh | null = null;
  let windowGlassMeshRef: THREE.InstancedMesh | null = null;
  if (!isHub) {
    const winPlacements: { x: number; z: number; yaw: number }[] = [];
    for (let wi = 0; wi < boxWallSegs.length && winPlacements.length < 14; wi++) {
      const w = boxWallSegs[wi];
      if (w.h < 3.2 || Math.max(w.w, w.d) < 4.0) continue;
      const ux = Math.cos(w.yaw);
      const uz = Math.sin(w.yaw);
      const nx = -uz;
      const nz = ux;
      const useWFace = w.w >= w.d;
      const span = useWFace ? w.w : w.d;
      const halfT = useWFace ? w.d * 0.5 : w.w * 0.5;
      const tanX = useWFace ? ux : nx;
      const tanZ = useWFace ? uz : nz;
      const fNx = useWFace ? nx : ux;
      const fNz = useWFace ? nz : uz;

      let chosenOutX = 0;
      let chosenOutZ = 0;
      let bestScore = -1e9;
      for (const sgn of [1, -1]) {
        const ox = fNx * sgn;
        const oz = fNz * sgn;
        const fx = w.x + ox * (halfT + 0.14);
        const fz = w.z + oz * (halfT + 0.14);
        const tx = w.x + ox * (halfT + 1.05);
        const tz = w.z + oz * (halfT + 1.05);
        if (!spatialHash.isWalkableCell(tx, tz) || spatialHash.isPointBlocked(tx, tz, 0.35)) continue;
        // Prefer face closer to square origin (0, 0)
        const sc = -(fx * fx + fz * fz);
        if (sc > bestScore) {
          bestScore = sc;
          chosenOutX = ox;
          chosenOutZ = oz;
        }
      }
      if (bestScore < -1e8) continue;

      const winYaw = Math.atan2(tanZ, tanX);
      const count = span >= 8.2 && winPlacements.length < 13 ? 2 : 1;
      for (let k = 0; k < count && winPlacements.length < 14; k++) {
        const along = count === 2 ? (k === 0 ? -2.2 : 2.2) : 0;
        const wx = w.x + tanX * along + chosenOutX * (halfT + 0.08);
        const wz = w.z + tanZ * along + chosenOutZ * (halfT + 0.08);
        const outCheckX = wx + chosenOutX * 0.55;
        const outCheckZ = wz + chosenOutZ * 0.55;
        if (!spatialHash.isWalkableCell(outCheckX, outCheckZ)) continue;
        winPlacements.push({ x: wx, z: wz, yaw: winYaw });
      }
    }

    if (winPlacements.length > 0) {
      const backMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xffffff }));
      const wGlassMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xffffff }));
      const backMesh = new THREE.InstancedMesh(wallGeo, backMat, winPlacements.length);
      const wGlassMesh = new THREE.InstancedMesh(wallGeo, wGlassMat, winPlacements.length);
      backMesh.frustumCulled = false;
      wGlassMesh.frustumCulled = false;
      windowBackMeshRef = backMesh;
      windowGlassMeshRef = wGlassMesh;

      for (let i = 0; i < winPlacements.length; i++) {
        const wp = winPlacements[i];
        const col = addFixtureCollider(wp.x, wp.z, 0.72, 0.11, wp.yaw, 'high', 2.45);

        dummy.position.set(wp.x, 1.48, wp.z);
        dummy.rotation.set(0, -wp.yaw, 0);
        dummy.scale.set(1.56, 1.72, 0.1);
        dummy.updateMatrix();
        backMesh.setMatrixAt(i, dummy.matrix);
        backMesh.setColorAt(i, tempColor.setHex(toneHex(0x18222a)));

        dummy.position.set(wp.x, 1.48, wp.z);
        dummy.rotation.set(0, -wp.yaw, 0);
        dummy.scale.set(1.38, 1.54, 0.07);
        dummy.updateMatrix();
        wGlassMesh.setMatrixAt(i, dummy.matrix);
        wGlassMesh.setColorAt(i, tempColor.setHex(toneHex(0x7ea2b6)));

        const wsIdx = windowStates.length;
        windowStates.push({
          x: wp.x,
          z: wp.z,
          yaw: wp.yaw,
          hp: 18,
          shattered: false,
          backIdx: i,
          glassIdx: i,
          colliderId: col ? col.id : -1
        });
        if (col) {
          structureByColliderId.set(col.id, { kind: 'window', index: wsIdx });
        }
      }
      backMesh.instanceMatrix.needsUpdate = true;
      if (backMesh.instanceColor) backMesh.instanceColor.needsUpdate = true;
      wGlassMesh.instanceMatrix.needsUpdate = true;
      if (wGlassMesh.instanceColor) wGlassMesh.instanceColor.needsUpdate = true;
      group.add(backMesh, wGlassMesh);
    }
  }

  // 6g. Procedural Roadwork / Repair Zones (pits, cones, caution tape posts, barricades, slabs, shovels)
  let cautionTapeTex: THREE.CanvasTexture | null = null;
  interface ConeRuntimeState {
    x: number;
    z: number;
    hp: number;
    destroyed: boolean;
    idx: number;
    tiltAngle: number;
    targetTilt: number;
    tiltDirX: number;
    tiltDirZ: number;
    colliderId: number;
  }
  const coneStates: ConeRuntimeState[] = [];
  let coneBodyMeshRef: THREE.InstancedMesh | null = null;
  let coneBandMeshRef: THREE.InstancedMesh | null = null;

  interface PostRuntimeState {
    x: number;
    z: number;
    hp: number;
    destroyed: boolean;
    idx: number;
    tiltAngle: number;
    targetTilt: number;
    tiltDirX: number;
    tiltDirZ: number;
    colliderId: number;
    ribbonIndices: number[];
  }
  const postStates: PostRuntimeState[] = [];
  let postMeshRef: THREE.InstancedMesh | null = null;

  interface TapeRibbonState {
    tapeIdx: number;
    snapped: boolean;
  }
  const tapeStates: TapeRibbonState[] = [];
  let tapeMeshRef: THREE.InstancedMesh | null = null;

  interface BarricadeRuntimeState {
    x: number;
    z: number;
    yaw: number;
    hp: number;
    destroyed: boolean;
    railIdx: number;
    legIdx0: number;
    legIdx1: number;
    colliderId: number;
  }
  const barricadeStates: BarricadeRuntimeState[] = [];
  let barricadeMeshRef: THREE.InstancedMesh | null = null;

  if (!isHub && grid.roadworkZones.length > 0) {
    // Pit spoil rims + low impassable-walk / shoot-over colliders
    let totalRims = 0;
    const pitSpecs: { x: number; z: number; yaw: number; pw: number; pd: number }[] = [];
    const coneSpecs: { x: number; z: number }[] = [];
    const postSpecs: { x: number; z: number }[] = [];
    const ribbonPairs: { aIdx: number; bIdx: number; ax: number; az: number; bx: number; bz: number }[] = [];
    const barricadeSpecs: { x: number; z: number; yaw: number }[] = [];
    const slabSpecs: { x: number; z: number; yaw: number }[] = [];
    const shovelSpecs: { x: number; z: number; yaw: number }[] = [];

    for (let zi = 0; zi < grid.roadworkZones.length; zi++) {
      const zone = grid.roadworkZones[zi];
      if (zone.pitW > 0 && zone.pitD > 0) {
        pitSpecs.push({ x: zone.x, z: zone.z, yaw: zone.yaw, pw: zone.pitW, pd: zone.pitD });
        totalRims += 4;
      }
      for (const c of zone.cones) coneSpecs.push(c);
      const zonePostStart = postSpecs.length;
      for (const p of zone.posts) postSpecs.push(p);
      const zonePostCount = zone.posts.length;
      if (zonePostCount >= 2) {
        for (let pi = 0; pi < zonePostCount - 1; pi++) {
          const pa = zone.posts[pi];
          const pb = zone.posts[pi + 1];
          if (Math.hypot(pb.x - pa.x, pb.z - pa.z) <= 6.2) {
            ribbonPairs.push({
              aIdx: zonePostStart + pi,
              bIdx: zonePostStart + pi + 1,
              ax: pa.x,
              az: pa.z,
              bx: pb.x,
              bz: pb.z
            });
          }
        }
        if (zonePostCount >= 3) {
          const pa = zone.posts[zonePostCount - 1];
          const pb = zone.posts[0];
          if (Math.hypot(pb.x - pa.x, pb.z - pa.z) <= 6.2) {
            ribbonPairs.push({
              aIdx: zonePostStart + zonePostCount - 1,
              bIdx: zonePostStart,
              ax: pa.x,
              az: pa.z,
              bx: pb.x,
              bz: pb.z
            });
          }
        }
      }
      for (const b of zone.barricades) barricadeSpecs.push(b);
      for (const sl of zone.slabs) slabSpecs.push(sl);
      for (const sh of zone.shovels) shovelSpecs.push(sh);
    }

    if (pitSpecs.length > 0 && totalRims > 0) {
      const rimMat = trackMat(new THREE.MeshLambertMaterial({ map: texSet.concrete, color: 0xffffff }));
      const rimMesh = new THREE.InstancedMesh(wallGeo, rimMat, totalRims);
      rimMesh.frustumCulled = false;
      let ri = 0;
      for (let pi = 0; pi < pitSpecs.length; pi++) {
        const pit = pitSpecs[pi];
        const col = addFixtureCollider(pit.x, pit.z, pit.pw * 0.48, pit.pd * 0.48, pit.yaw, 'low', 0.24, true);
        if (col) {
          structureByColliderId.set(col.id, {
            kind: 'roadwork_pit',
            index: pi,
            colorHex: toneHex(0x5c5244)
          });
        }
        const cosY = Math.cos(pit.yaw);
        const sinY = Math.sin(pit.yaw);
        const rims: [number, number, number, number, number][] = [
          [0, pit.pd * 0.52, pit.pw + 0.18, 0.16, 0.11],
          [0, -pit.pd * 0.52, pit.pw + 0.18, 0.16, 0.09],
          [pit.pw * 0.52, 0, 0.16, pit.pd, 0.10],
          [-pit.pw * 0.52, 0, 0.16, pit.pd, 0.12]
        ];
        for (let k = 0; k < rims.length; k++) {
          const [lx, lz, rw, rd, rh] = rims[k];
          const wx = pit.x + lx * cosY - lz * sinY;
          const wz = pit.z + lx * sinY + lz * cosY;
          dummy.position.set(wx, rh * 0.5, wz);
          dummy.rotation.set(0, -pit.yaw, 0);
          dummy.scale.set(rw, rh, rd);
          dummy.updateMatrix();
          rimMesh.setMatrixAt(ri, dummy.matrix);
          rimMesh.setColorAt(ri, tempColor.setHex(toneHex(k % 2 === 0 ? 0x4f473c : 0x5c5244)));
          ri++;
        }
      }
      rimMesh.instanceMatrix.needsUpdate = true;
      if (rimMesh.instanceColor) rimMesh.instanceColor.needsUpdate = true;
      group.add(rimMesh);
    }

    if (coneSpecs.length > 0) {
      const coneBodyGeo = trackGeo(new THREE.ConeGeometry(0.17, 0.56, 7));
      coneBodyGeo.translate(0, 0.28, 0);
      const coneBandGeo = trackGeo(new THREE.CylinderGeometry(0.105, 0.132, 0.12, 7));
      coneBandGeo.translate(0, 0.27, 0);
      const coneMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xffffff }));
      const cBodyMesh = new THREE.InstancedMesh(coneBodyGeo, coneMat, coneSpecs.length);
      const cBandMesh = new THREE.InstancedMesh(coneBandGeo, coneMat, coneSpecs.length);
      cBodyMesh.frustumCulled = false;
      cBandMesh.frustumCulled = false;
      coneBodyMeshRef = cBodyMesh;
      coneBandMeshRef = cBandMesh;

      for (let i = 0; i < coneSpecs.length; i++) {
        const c = coneSpecs[i];
        const col = addFixtureCollider(c.x, c.z, 0.18, 0.18, 0, 'low', 0.56, true);
        placedFixtureSpots.push({ x: c.x, z: c.z, r: 0.3 });
        dummy.position.set(c.x, 0, c.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        cBodyMesh.setMatrixAt(i, dummy.matrix);
        cBodyMesh.setColorAt(i, tempColor.setHex(toneHex(0xee6c24)));
        cBandMesh.setMatrixAt(i, dummy.matrix);
        cBandMesh.setColorAt(i, tempColor.setHex(toneHex(0xf2ede4)));

        const cIdx = coneStates.length;
        coneStates.push({
          x: c.x,
          z: c.z,
          hp: 14,
          destroyed: false,
          idx: i,
          tiltAngle: 0,
          targetTilt: 0,
          tiltDirX: 1,
          tiltDirZ: 0,
          colliderId: col ? col.id : -1
        });
        if (col) {
          structureByColliderId.set(col.id, {
            kind: 'cone',
            index: cIdx,
            colorHex: toneHex(0xee6c24)
          });
        }
      }
      cBodyMesh.instanceMatrix.needsUpdate = true;
      if (cBodyMesh.instanceColor) cBodyMesh.instanceColor.needsUpdate = true;
      cBandMesh.instanceMatrix.needsUpdate = true;
      if (cBandMesh.instanceColor) cBandMesh.instanceColor.needsUpdate = true;
      group.add(cBodyMesh, cBandMesh);
    }

    if (postSpecs.length > 0) {
      const postGeo = trackGeo(new THREE.CylinderGeometry(0.048, 0.06, 1.05, 6));
      postGeo.translate(0, 0.525, 0);
      const postMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xffffff }));
      const pMesh = new THREE.InstancedMesh(postGeo, postMat, postSpecs.length);
      pMesh.frustumCulled = false;
      postMeshRef = pMesh;

      for (let i = 0; i < postSpecs.length; i++) {
        const p = postSpecs[i];
        const col = addFixtureCollider(p.x, p.z, 0.16, 0.16, 0, 'high', 1.05, true);
        placedFixtureSpots.push({ x: p.x, z: p.z, r: 0.28 });
        dummy.position.set(p.x, 0, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pMesh.setMatrixAt(i, dummy.matrix);
        pMesh.setColorAt(i, tempColor.setHex(toneHex(0xdcb032)));

        const pIdx = postStates.length;
        postStates.push({
          x: p.x,
          z: p.z,
          hp: 18,
          destroyed: false,
          idx: i,
          tiltAngle: 0,
          targetTilt: 0,
          tiltDirX: 1,
          tiltDirZ: 0,
          colliderId: col ? col.id : -1,
          ribbonIndices: []
        });
        if (col) {
          structureByColliderId.set(col.id, {
            kind: 'caution_post',
            index: pIdx,
            colorHex: toneHex(0xdcb032)
          });
        }
      }
      pMesh.instanceMatrix.needsUpdate = true;
      if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
      group.add(pMesh);

      if (ribbonPairs.length > 0) {
        const tapeCanvas = document.createElement('canvas');
        tapeCanvas.width = 64;
        tapeCanvas.height = 16;
        const tCtx = tapeCanvas.getContext('2d');
        if (tCtx) {
          tCtx.fillStyle = isMono ? '#cfcfcf' : '#e6b822';
          tCtx.fillRect(0, 0, 64, 16);
          tCtx.fillStyle = '#1b1d20';
          for (let x = -16; x < 80; x += 16) {
            tCtx.beginPath();
            tCtx.moveTo(x, 16);
            tCtx.lineTo(x + 8, 16);
            tCtx.lineTo(x + 16, 0);
            tCtx.lineTo(x + 8, 0);
            tCtx.closePath();
            tCtx.fill();
          }
        }
        cautionTapeTex = new THREE.CanvasTexture(tapeCanvas);
        cautionTapeTex.wrapS = THREE.RepeatWrapping;
        cautionTapeTex.wrapT = THREE.ClampToEdgeWrapping;
        cautionTapeTex.colorSpace = THREE.SRGBColorSpace;
        cautionTapeTex.needsUpdate = true;

        const tapeGeo = trackGeo(new THREE.BoxGeometry(1, 0.075, 0.016));
        const tapeMat = trackMat(new THREE.MeshBasicMaterial({ map: cautionTapeTex, color: 0xffffff }));
        const tMesh = new THREE.InstancedMesh(tapeGeo, tapeMat, ribbonPairs.length);
        tMesh.frustumCulled = false;
        tapeMeshRef = tMesh;

        for (let i = 0; i < ribbonPairs.length; i++) {
          const rp = ribbonPairs[i];
          const dx = rp.bx - rp.ax;
          const dz = rp.bz - rp.az;
          const dist = Math.max(0.2, Math.hypot(dx, dz));
          const yaw = Math.atan2(dz, dx);
          dummy.position.set((rp.ax + rp.bx) * 0.5, 0.84, (rp.az + rp.bz) * 0.5);
          dummy.rotation.set(0, -yaw, 0);
          dummy.scale.set(dist, 1, 1);
          dummy.updateMatrix();
          tMesh.setMatrixAt(i, dummy.matrix);

          tapeStates.push({ tapeIdx: i, snapped: false });
          if (postStates[rp.aIdx]) postStates[rp.aIdx].ribbonIndices.push(i);
          if (postStates[rp.bIdx]) postStates[rp.bIdx].ribbonIndices.push(i);
        }
        tMesh.instanceMatrix.needsUpdate = true;
        group.add(tMesh);
      }
    }

    if (barricadeSpecs.length > 0) {
      const barMat = trackMat(new THREE.MeshLambertMaterial({ map: texSet.woodCrate, color: 0xffffff }));
      const bMesh = new THREE.InstancedMesh(wallGeo, barMat, barricadeSpecs.length * 3);
      bMesh.frustumCulled = false;
      barricadeMeshRef = bMesh;

      for (let i = 0; i < barricadeSpecs.length; i++) {
        const b = barricadeSpecs[i];
        const col = addFixtureCollider(b.x, b.z, 0.72, 0.22, b.yaw, 'low', 0.88, true);
        placedFixtureSpots.push({ x: b.x, z: b.z, r: 0.8 });

        const railIdx = i * 3;
        const legIdx0 = i * 3 + 1;
        const legIdx1 = i * 3 + 2;
        const cosY = Math.cos(b.yaw);
        const sinY = Math.sin(b.yaw);

        dummy.position.set(b.x, 0.76, b.z);
        dummy.rotation.set(0, -b.yaw, 0);
        dummy.scale.set(1.42, 0.24, 0.12);
        dummy.updateMatrix();
        bMesh.setMatrixAt(railIdx, dummy.matrix);
        bMesh.setColorAt(railIdx, tempColor.setHex(toneHex(0xd85a3a)));

        for (let li = 0; li < 2; li++) {
          const lx = li === 0 ? -0.54 : 0.54;
          const slot = li === 0 ? legIdx0 : legIdx1;
          dummy.position.set(b.x + lx * cosY, 0.42, b.z + lx * sinY);
          dummy.rotation.set(0, -b.yaw, 0);
          dummy.scale.set(0.12, 0.84, 0.28);
          dummy.updateMatrix();
          bMesh.setMatrixAt(slot, dummy.matrix);
          bMesh.setColorAt(slot, tempColor.setHex(toneHex(0x5a5f64)));
        }

        const bIdx = barricadeStates.length;
        barricadeStates.push({
          x: b.x,
          z: b.z,
          yaw: b.yaw,
          hp: 36,
          destroyed: false,
          railIdx,
          legIdx0,
          legIdx1,
          colliderId: col ? col.id : -1
        });
        if (col) {
          structureByColliderId.set(col.id, {
            kind: 'barricade',
            index: bIdx,
            colorHex: toneHex(0xd85a3a)
          });
        }
      }
      bMesh.instanceMatrix.needsUpdate = true;
      if (bMesh.instanceColor) bMesh.instanceColor.needsUpdate = true;
      group.add(bMesh);
    }

    if (slabSpecs.length > 0) {
      const slabMat = trackMat(new THREE.MeshLambertMaterial({ map: texSet.concrete, color: 0xffffff }));
      const sMesh = new THREE.InstancedMesh(wallGeo, slabMat, slabSpecs.length * 2);
      sMesh.frustumCulled = false;
      for (let i = 0; i < slabSpecs.length; i++) {
        const sl = slabSpecs[i];
        const col = addFixtureCollider(sl.x, sl.z, 0.52, 0.42, sl.yaw, 'low', 0.48, true);
        if (col) {
          structureByColliderId.set(col.id, {
            kind: 'concrete',
            index: -1,
            colorHex: toneHex(0x8c9196)
          });
        }
        dummy.position.set(sl.x, 0.1, sl.z);
        dummy.rotation.set(0, -sl.yaw, 0);
        dummy.scale.set(0.96, 0.2, 0.72);
        dummy.updateMatrix();
        sMesh.setMatrixAt(i * 2, dummy.matrix);
        sMesh.setColorAt(i * 2, tempColor.setHex(toneHex(0x8c9196)));

        dummy.position.set(sl.x + 0.04, 0.29, sl.z - 0.03);
        dummy.rotation.set(0, -(sl.yaw + 0.16), 0);
        dummy.scale.set(0.84, 0.18, 0.62);
        dummy.updateMatrix();
        sMesh.setMatrixAt(i * 2 + 1, dummy.matrix);
        sMesh.setColorAt(i * 2 + 1, tempColor.setHex(toneHex(0x989da2)));
      }
      sMesh.instanceMatrix.needsUpdate = true;
      if (sMesh.instanceColor) sMesh.instanceColor.needsUpdate = true;
      group.add(sMesh);
    }

    if (shovelSpecs.length > 0) {
      const shHandleGeo = trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 1.15, 5));
      shHandleGeo.translate(0, 0.56, 0);
      const shBladeGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.28, 0.03));
      shBladeGeo.translate(0, 0.14, 0.01);
      const shMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xffffff }));
      const shHandleMesh = new THREE.InstancedMesh(shHandleGeo, shMat, shovelSpecs.length);
      const shBladeMesh = new THREE.InstancedMesh(shBladeGeo, shMat, shovelSpecs.length);
      shHandleMesh.frustumCulled = false;
      shBladeMesh.frustumCulled = false;
      for (let i = 0; i < shovelSpecs.length; i++) {
        const sh = shovelSpecs[i];
        dummy.position.set(sh.x, 0.02, sh.z);
        dummy.rotation.set(0.36, -sh.yaw, 0.08);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        shHandleMesh.setMatrixAt(i, dummy.matrix);
        shHandleMesh.setColorAt(i, tempColor.setHex(toneHex(0x8b6c4a)));
        shBladeMesh.setMatrixAt(i, dummy.matrix);
        shBladeMesh.setColorAt(i, tempColor.setHex(toneHex(0x6c737a)));
      }
      shHandleMesh.instanceMatrix.needsUpdate = true;
      if (shHandleMesh.instanceColor) shHandleMesh.instanceColor.needsUpdate = true;
      shBladeMesh.instanceMatrix.needsUpdate = true;
      if (shBladeMesh.instanceColor) shBladeMesh.instanceColor.needsUpdate = true;
      group.add(shHandleMesh, shBladeMesh);
    }
  }

  // 6h & 6i. Outdoor Cafe Terraces + Street Clutter (Tables, Chairs, Umbrellas, Bottle Clusters, Trash Bags)
  interface BottleClusterState {
    x: number;
    z: number;
    yaw: number;
    yOffset: number;
    hp: number;
    destroyed: boolean;
    indices: [number, number, number];
    colliderId: number;
  }
  const bottleClusterStates: BottleClusterState[] = [];
  let bottleMeshRef: THREE.InstancedMesh | null = null;

  interface CafeTableState {
    x: number;
    z: number;
    yaw: number;
    colorHex: number;
    hp: number;
    destroyed: boolean;
    topIdx: number;
    baseIdx: number;
    colliderId: number;
    linkedBottles: number[];
  }
  const cafeTableStates: CafeTableState[] = [];
  let cafeTableTopMeshRef: THREE.InstancedMesh | null = null;
  let cafeTableBaseMeshRef: THREE.InstancedMesh | null = null;

  interface CafeChairState {
    x: number;
    z: number;
    baseYaw: number;
    colorHex: number;
    hp: number;
    destroyed: boolean;
    idx: number;
    tiltAngle: number;
    targetTilt: number;
    tiltDirX: number;
    tiltDirZ: number;
    colliderId: number;
  }
  const cafeChairStates: CafeChairState[] = [];
  let cafeChairSeatMeshRef: THREE.InstancedMesh | null = null;
  let cafeChairBackMeshRef: THREE.InstancedMesh | null = null;

  interface UmbrellaState {
    x: number;
    z: number;
    yaw: number;
    colorHex: number;
    hp: number;
    destroyed: boolean;
    poleIdx: number;
    canopyIdx: number;
    colliderId: number;
  }
  const umbrellaStates: UmbrellaState[] = [];
  let umbPoleMeshRef: THREE.InstancedMesh | null = null;
  let umbCanopyMeshRef: THREE.InstancedMesh | null = null;

  interface TrashBagState {
    x: number;
    z: number;
    yaw: number;
    hp: number;
    destroyed: boolean;
    idx: number;
    colliderId: number;
  }
  const trashBagStates: TrashBagState[] = [];
  let trashBagMeshRef: THREE.InstancedMesh | null = null;

  const shatterBottleCluster = (bIdx: number): boolean => {
    const bc = bottleClusterStates[bIdx];
    if (!bc || bc.destroyed) return false;
    bc.destroyed = true;
    bc.hp = 0;
    if (bottleMeshRef) {
      for (const instIdx of bc.indices) {
        bottleMeshRef.setMatrixAt(instIdx, hiddenMat);
      }
      bottleMeshRef.instanceMatrix.needsUpdate = true;
    }
    if (bc.colliderId >= 0) {
      spatialHash.disableCollider(bc.colliderId);
    }
    return true;
  };

  if (!isHub) {
    const bottleSpecs: {
      x: number;
      z: number;
      yaw: number;
      yOffset: number;
      colorHex: number;
    }[] = [];
    for (const ci of grid.cafeItems) {
      if (ci.kind === 'bottles') {
        bottleSpecs.push({
          x: ci.x,
          z: ci.z,
          yaw: ci.yaw,
          yOffset: ci.yOffset ?? 0,
          colorHex: ci.colorHex
        });
      }
    }
    for (const sc of grid.streetClutter) {
      if (sc.kind === 'bottles') {
        bottleSpecs.push({
          x: sc.x,
          z: sc.z,
          yaw: sc.yaw,
          yOffset: 0,
          colorHex: sc.colorHex
        });
      }
    }

    if (bottleSpecs.length > 0) {
      const botGeo = trackGeo(new THREE.CylinderGeometry(0.042, 0.045, 0.24, 6));
      botGeo.translate(0, 0.12, 0);
      const botMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xffffff }));
      const botMesh = new THREE.InstancedMesh(botGeo, botMat, bottleSpecs.length * 3);
      botMesh.frustumCulled = false;
      bottleMeshRef = botMesh;

      const offsets: [number, number][] = [
        [-0.07, -0.04],
        [0.08, -0.02],
        [0.0, 0.08]
      ];
      for (let i = 0; i < bottleSpecs.length; i++) {
        const bs = bottleSpecs[i];
        const isGround = bs.yOffset < 0.2;
        const col = isGround
          ? addFixtureCollider(bs.x, bs.z, 0.18, 0.18, bs.yaw, 'low', 0.28, true)
          : null;
        const cosY = Math.cos(bs.yaw);
        const sinY = Math.sin(bs.yaw);
        const indices: [number, number, number] = [i * 3, i * 3 + 1, i * 3 + 2];

        for (let k = 0; k < 3; k++) {
          const [ox, oz] = offsets[k];
          const wx = bs.x + ox * cosY - oz * sinY;
          const wz = bs.z + ox * sinY + oz * cosY;
          dummy.position.set(wx, bs.yOffset, wz);
          dummy.rotation.set(0, -bs.yaw + k * 0.7, 0);
          dummy.scale.set(1, 0.88 + k * 0.1, 1);
          dummy.updateMatrix();
          botMesh.setMatrixAt(indices[k], dummy.matrix);
          botMesh.setColorAt(
            indices[k],
            tempColor.setHex(toneHex(k === 1 ? 0x846032 : bs.colorHex))
          );
        }

        const bcIdx = bottleClusterStates.length;
        bottleClusterStates.push({
          x: bs.x,
          z: bs.z,
          yaw: bs.yaw,
          yOffset: bs.yOffset,
          hp: 6,
          destroyed: false,
          indices,
          colliderId: col ? col.id : -1
        });
        if (col) {
          structureByColliderId.set(col.id, {
            kind: 'bottle_cluster',
            index: bcIdx,
            colorHex: toneHex(bs.colorHex)
          });
        }
      }
      botMesh.instanceMatrix.needsUpdate = true;
      if (botMesh.instanceColor) botMesh.instanceColor.needsUpdate = true;
      group.add(botMesh);
    }

    const tableSpecs = grid.cafeItems.filter((c, i) => c.kind === 'table' && i % 2 === 0);
    if (tableSpecs.length > 0) {
      const topGeo = trackGeo(new THREE.CylinderGeometry(0.46, 0.46, 0.06, 10));
      topGeo.translate(0, 0.74, 0);
      const baseGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.18, 0.74, 8));
      baseGeo.translate(0, 0.37, 0);
      const topMat = trackMat(new THREE.MeshLambertMaterial({ map: texSet.woodCrate, color: 0xffffff }));
      const baseMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xffffff }));
      const tTopMesh = new THREE.InstancedMesh(topGeo, topMat, tableSpecs.length);
      const tBaseMesh = new THREE.InstancedMesh(baseGeo, baseMat, tableSpecs.length);
      tTopMesh.frustumCulled = false;
      tBaseMesh.frustumCulled = false;
      cafeTableTopMeshRef = tTopMesh;
      cafeTableBaseMeshRef = tBaseMesh;

      for (let i = 0; i < tableSpecs.length; i++) {
        const ts = tableSpecs[i];
        const col = addFixtureCollider(ts.x, ts.z, 0.44, 0.44, ts.yaw, 'low', 0.78, true);
        placedFixtureSpots.push({ x: ts.x, z: ts.z, r: 0.55 });

        dummy.position.set(ts.x, 0, ts.z);
        dummy.rotation.set(0, -ts.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        tTopMesh.setMatrixAt(i, dummy.matrix);
        tTopMesh.setColorAt(i, tempColor.setHex(toneHex(ts.colorHex)));
        tBaseMesh.setMatrixAt(i, dummy.matrix);
        tBaseMesh.setColorAt(i, tempColor.setHex(toneHex(0x282c32)));

        const linkedBottles: number[] = [];
        for (let bi = 0; bi < bottleClusterStates.length; bi++) {
          const bc = bottleClusterStates[bi];
          if (bc.yOffset >= 0.2 && Math.hypot(bc.x - ts.x, bc.z - ts.z) <= 0.52) {
            linkedBottles.push(bi);
          }
        }

        const ctIdx = cafeTableStates.length;
        cafeTableStates.push({
          x: ts.x,
          z: ts.z,
          yaw: ts.yaw,
          colorHex: toneHex(ts.colorHex),
          hp: 34,
          destroyed: false,
          topIdx: i,
          baseIdx: i,
          colliderId: col ? col.id : -1,
          linkedBottles
        });
        if (col) {
          structureByColliderId.set(col.id, {
            kind: 'cafe_table',
            index: ctIdx,
            colorHex: toneHex(ts.colorHex)
          });
        }
      }
      tTopMesh.instanceMatrix.needsUpdate = true;
      if (tTopMesh.instanceColor) tTopMesh.instanceColor.needsUpdate = true;
      tBaseMesh.instanceMatrix.needsUpdate = true;
      if (tBaseMesh.instanceColor) tBaseMesh.instanceColor.needsUpdate = true;
      group.add(tTopMesh, tBaseMesh);
    }

    const chairSpecs = grid.cafeItems.filter((c, i) => c.kind === 'chair' && i % 3 === 0);
    if (chairSpecs.length > 0) {
      const seatGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.06, 0.42));
      seatGeo.translate(0, 0.42, 0);
      const backGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.42, 0.06));
      backGeo.translate(0, 0.66, -0.18);
      const cMat = trackMat(new THREE.MeshLambertMaterial({ map: texSet.woodCrate, color: 0xffffff }));
      const cSeatMesh = new THREE.InstancedMesh(seatGeo, cMat, chairSpecs.length);
      const cBackMesh = new THREE.InstancedMesh(backGeo, cMat, chairSpecs.length);
      cSeatMesh.frustumCulled = false;
      cBackMesh.frustumCulled = false;
      cafeChairSeatMeshRef = cSeatMesh;
      cafeChairBackMeshRef = cBackMesh;

      for (let i = 0; i < chairSpecs.length; i++) {
        const ch = chairSpecs[i];
        const col = addFixtureCollider(ch.x, ch.z, 0.25, 0.25, ch.yaw, 'low', 0.68, true);
        placedFixtureSpots.push({ x: ch.x, z: ch.z, r: 0.34 });

        dummy.position.set(ch.x, 0, ch.z);
        dummy.rotation.set(0, -ch.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        cSeatMesh.setMatrixAt(i, dummy.matrix);
        cSeatMesh.setColorAt(i, tempColor.setHex(toneHex(ch.colorHex)));
        cBackMesh.setMatrixAt(i, dummy.matrix);
        cBackMesh.setColorAt(i, tempColor.setHex(toneHex(ch.colorHex)));

        const chIdx = cafeChairStates.length;
        cafeChairStates.push({
          x: ch.x,
          z: ch.z,
          baseYaw: ch.yaw,
          colorHex: toneHex(ch.colorHex),
          hp: 18,
          destroyed: false,
          idx: i,
          tiltAngle: 0,
          targetTilt: 0,
          tiltDirX: 1,
          tiltDirZ: 0,
          colliderId: col ? col.id : -1
        });
        if (col) {
          structureByColliderId.set(col.id, {
            kind: 'cafe_chair',
            index: chIdx,
            colorHex: toneHex(ch.colorHex)
          });
        }
      }
      cSeatMesh.instanceMatrix.needsUpdate = true;
      if (cSeatMesh.instanceColor) cSeatMesh.instanceColor.needsUpdate = true;
      cBackMesh.instanceMatrix.needsUpdate = true;
      if (cBackMesh.instanceColor) cBackMesh.instanceColor.needsUpdate = true;
      group.add(cSeatMesh, cBackMesh);
    }

    const umbrellaSpecs = grid.cafeItems.filter((c) => c.kind === 'umbrella');
    if (umbrellaSpecs.length > 0) {
      const umbPoleGeo = trackGeo(new THREE.CylinderGeometry(0.04, 0.05, 2.15, 6));
      umbPoleGeo.translate(0, 1.08, 0);
      const umbCanopyGeo = trackGeo(new THREE.ConeGeometry(1.18, 0.42, 8));
      umbCanopyGeo.translate(0, 2.12, 0);
      umbCanopyGeo.rotateX(0.14);
      const umbPoleMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xffffff }));
      const umbCanMat = trackMat(
        new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide })
      );
      const uPoleMesh = new THREE.InstancedMesh(umbPoleGeo, umbPoleMat, umbrellaSpecs.length);
      const uCanMesh = new THREE.InstancedMesh(umbCanopyGeo, umbCanMat, umbrellaSpecs.length);
      uPoleMesh.frustumCulled = false;
      uCanMesh.frustumCulled = false;
      umbPoleMeshRef = uPoleMesh;
      umbCanopyMeshRef = uCanMesh;

      for (let i = 0; i < umbrellaSpecs.length; i++) {
        const umb = umbrellaSpecs[i];
        const col = addFixtureCollider(umb.x, umb.z, 0.2, 0.2, umb.yaw, 'high', 2.25, true);
        placedFixtureSpots.push({ x: umb.x, z: umb.z, r: 0.35 });

        dummy.position.set(umb.x, 0, umb.z);
        dummy.rotation.set(0, -umb.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        uPoleMesh.setMatrixAt(i, dummy.matrix);
        uPoleMesh.setColorAt(i, tempColor.setHex(toneHex(0x464a4f)));
        uCanMesh.setMatrixAt(i, dummy.matrix);
        uCanMesh.setColorAt(i, tempColor.setHex(toneHex(umb.colorHex)));

        const uIdx = umbrellaStates.length;
        umbrellaStates.push({
          x: umb.x,
          z: umb.z,
          yaw: umb.yaw,
          colorHex: toneHex(umb.colorHex),
          hp: 26,
          destroyed: false,
          poleIdx: i,
          canopyIdx: i,
          colliderId: col ? col.id : -1
        });
        if (col) {
          structureByColliderId.set(col.id, {
            kind: 'umbrella',
            index: uIdx,
            colorHex: toneHex(umb.colorHex)
          });
        }
      }
      uPoleMesh.instanceMatrix.needsUpdate = true;
      if (uPoleMesh.instanceColor) uPoleMesh.instanceColor.needsUpdate = true;
      uCanMesh.instanceMatrix.needsUpdate = true;
      if (uCanMesh.instanceColor) uCanMesh.instanceColor.needsUpdate = true;
      group.add(uPoleMesh, uCanMesh);
    }

    const bagSpecs = grid.streetClutter.filter((c) => c.kind === 'trash_bag');
    if (bagSpecs.length > 0) {
      const bagGeo = trackGeo(new THREE.DodecahedronGeometry(0.32, 0));
      const bagMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xffffff }));
      const bMesh = new THREE.InstancedMesh(bagGeo, bagMat, bagSpecs.length);
      bMesh.frustumCulled = false;
      trashBagMeshRef = bMesh;

      for (let i = 0; i < bagSpecs.length; i++) {
        const bg = bagSpecs[i];
        const col = addFixtureCollider(bg.x, bg.z, 0.32, 0.32, bg.yaw, 'low', 0.45, true);
        placedFixtureSpots.push({ x: bg.x, z: bg.z, r: 0.42 });

        dummy.position.set(bg.x, 0.22, bg.z);
        dummy.rotation.set(0.12, -bg.yaw, 0.08);
        dummy.scale.set(1.12, 0.74, 1.0);
        dummy.updateMatrix();
        bMesh.setMatrixAt(i, dummy.matrix);
        bMesh.setColorAt(i, tempColor.setHex(toneHex(bg.colorHex)));

        const bgIdx = trashBagStates.length;
        trashBagStates.push({
          x: bg.x,
          z: bg.z,
          yaw: bg.yaw,
          hp: 16,
          destroyed: false,
          idx: i,
          colliderId: col ? col.id : -1
        });
        if (col) {
          structureByColliderId.set(col.id, {
            kind: 'trash_bag',
            index: bgIdx,
            colorHex: toneHex(bg.colorHex)
          });
        }
      }
      bMesh.instanceMatrix.needsUpdate = true;
      if (bMesh.instanceColor) bMesh.instanceColor.needsUpdate = true;
      group.add(bMesh);
    }
  }

  // 6j. Procedural Vilnius Square Mini-Scenes (Newsstands, Market Tents, Concrete Pipes & Brick Piles)
  interface MiniSceneRuntime {
    x: number;
    z: number;
    yaw: number;
    hp: number;
    destroyed: boolean;
    colorHex: number;
    colliderId: number;
    rootGroup: THREE.Group;
    intactParts: THREE.Object3D[];
    ruinParts: THREE.Object3D[];
  }
  const newsstandStates: MiniSceneRuntime[] = [];
  const marketTentStates: MiniSceneRuntime[] = [];
  const concretePipeStates: MiniSceneRuntime[] = [];
  const brickPileStates: MiniSceneRuntime[] = [];

  if (!isHub) {
    const woodStallMat = trackMat(new THREE.MeshLambertMaterial({ map: texSet.woodCrate, color: toneHex(0x7c5b3e) }));
    const kioskFrameMat = trackMat(new THREE.MeshLambertMaterial({ color: toneHex(0x28323a) }));
    const kioskGlassMat = trackMat(new THREE.MeshLambertMaterial({ color: toneHex(0x88b4c8) }));
    const paperStackMat = trackMat(new THREE.MeshLambertMaterial({ color: toneHex(0xe4ddd0) }));
    const pipeConcreteMat = trackMat(new THREE.MeshLambertMaterial({ map: texSet.concrete, color: toneHex(0x8d9398) }));
    const brickMat = trackMat(new THREE.MeshLambertMaterial({ map: texSet.concrete, color: toneHex(0x9a4a38) }));

    // A. Procedural Newsstands / Book Kiosks
    const newsstandAnchors: [number, number, number][] = [
      [-11.8, 2.8, 0.18],
      [12.2, -2.6, -0.22],
      [-6.5, 11.2, 0.08]
    ];
    for (let i = 0; i < newsstandAnchors.length; i++) {
      const [ax, az, ayaw] = newsstandAnchors[i];
      const spot = findOpenSpot(ax + (nextRand() - 0.5) * 2.4, az + (nextRand() - 0.5) * 2.4, 1.55, 1.35);
      if (!spot) continue;
      const yaw = ayaw + (nextRand() - 0.5) * 0.35;
      const col = addFixtureCollider(spot.x, spot.z, 1.05, 0.62, yaw, 'low', 1.15);
      placedFixtureSpots.push({ x: spot.x, z: spot.z, r: 1.45 });

      const g = new THREE.Group();
      g.position.set(spot.x, 0, spot.z);
      g.rotation.y = -yaw;

      const counter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.05, 0.92, 1.1)), woodStallMat);
      counter.position.set(0, 0.46, 0);
      const glassCase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.88, 0.72, 0.88)), kioskGlassMat);
      glassCase.position.set(0, 1.28, 0);
      const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.26, 0.14, 1.34)), kioskFrameMat);
      roof.position.set(0, 1.72, 0.04);
      roof.rotation.x = 0.08;
      const papers = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.42, 0.18, 0.62)), paperStackMat);
      papers.position.set(0, 1.01, 0.12);

      const ruinBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, 0.24, 1.05)), woodStallMat);
      ruinBase.position.set(0, 0.12, 0);
      ruinBase.visible = false;

      g.add(counter, glassCase, roof, papers, ruinBase);
      group.add(g);

      const idx = newsstandStates.length;
      newsstandStates.push({
        x: spot.x,
        z: spot.z,
        yaw,
        hp: 62,
        destroyed: false,
        colorHex: toneHex(0x88b4c8),
        colliderId: col ? col.id : -1,
        rootGroup: g,
        intactParts: [counter, glassCase, roof, papers],
        ruinParts: [ruinBase]
      });
      if (col) {
        structureByColliderId.set(col.id, { kind: 'newsstand', index: idx, colorHex: toneHex(0x88b4c8) });
      }
    }

    // B. Procedural Market / Flower Tents
    const tentColors = [0x9c463a, 0x3b6275, 0x8e6b38];
    const tentAnchors: [number, number, number][] = [
      [11.4, 6.2, -0.35],
      [-11.8, -10.2, 0.28],
      [6.4, 11.0, -0.14]
    ];
    for (let i = 0; i < tentAnchors.length; i++) {
      const [ax, az, ayaw] = tentAnchors[i];
      const spot = findOpenSpot(ax + (nextRand() - 0.5) * 2.6, az + (nextRand() - 0.5) * 2.6, 1.75, 1.55);
      if (!spot) continue;
      const yaw = ayaw + (nextRand() - 0.5) * 0.4;
      const col = addFixtureCollider(spot.x, spot.z, 1.15, 0.65, yaw, 'low', 0.92);
      placedFixtureSpots.push({ x: spot.x, z: spot.z, r: 1.6 });

      const cHex = toneHex(tentColors[(i + (grid.seed % 3)) % tentColors.length]);
      const canopyMat = trackMat(new THREE.MeshLambertMaterial({ color: cHex, side: THREE.DoubleSide }));
      const g = new THREE.Group();
      g.position.set(spot.x, 0, spot.z);
      g.rotation.y = -yaw;

      const table = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 0.78, 1.1)), woodStallMat);
      table.position.set(0, 0.39, 0);
      const canopy = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.75, 0.56, 4)), canopyMat);
      canopy.position.set(0, 2.38, 0);
      canopy.rotation.y = Math.PI * 0.25;

      const intact: THREE.Object3D[] = [table, canopy];
      const postGeo = trackGeo(new THREE.BoxGeometry(0.09, 2.15, 0.09));
      for (const sx of [-1.02, 1.02]) {
        for (const sz of [-0.52, 0.52]) {
          const post = new THREE.Mesh(postGeo, woodStallMat);
          post.position.set(sx, 1.07, sz);
          g.add(post);
          intact.push(post);
        }
      }

      const ruinPlank = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.15, 0.12, 0.95)), woodStallMat);
      ruinPlank.position.set(0, 0.06, 0);
      ruinPlank.rotation.y = 0.22;
      ruinPlank.visible = false;

      g.add(table, canopy, ruinPlank);
      group.add(g);

      const idx = marketTentStates.length;
      marketTentStates.push({
        x: spot.x,
        z: spot.z,
        yaw,
        hp: 48,
        destroyed: false,
        colorHex: cHex,
        colliderId: col ? col.id : -1,
        rootGroup: g,
        intactParts: intact,
        ruinParts: [ruinPlank]
      });
      if (col) {
        structureByColliderId.set(col.id, { kind: 'market_tent', index: idx, colorHex: cHex });
      }
    }

    // C. Procedural Concrete Drainage Pipes & Terracotta Brick Piles
    const pipeGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 2.1, 10));
    pipeGeo.rotateZ(Math.PI * 0.5);
    const pipeAnchors: [number, number, number][] = [
      [-9.2, 6.2, 0.42],
      [9.4, -6.5, -0.38],
      [0.5, 13.8, 0.05]
    ];
    for (let i = 0; i < pipeAnchors.length; i++) {
      const [ax, az, ayaw] = pipeAnchors[i];
      const spot = findOpenSpot(ax + (nextRand() - 0.5) * 2.2, az + (nextRand() - 0.5) * 2.2, 1.35, 1.15);
      if (!spot) continue;
      const yaw = ayaw + (nextRand() - 0.5) * 0.3;
      const isPipes = i % 2 === 0;
      const col = addFixtureCollider(spot.x, spot.z, 1.05, 0.52, yaw, 'low', 0.92);
      placedFixtureSpots.push({ x: spot.x, z: spot.z, r: 1.25 });

      const g = new THREE.Group();
      g.position.set(spot.x, 0, spot.z);
      g.rotation.y = -yaw;

      if (isPipes) {
        const p1 = new THREE.Mesh(pipeGeo, pipeConcreteMat);
        p1.position.set(0, 0.32, -0.34);
        const p2 = new THREE.Mesh(pipeGeo, pipeConcreteMat);
        p2.position.set(0, 0.32, 0.34);
        const p3 = new THREE.Mesh(pipeGeo, pipeConcreteMat);
        p3.position.set(0, 0.86, 0);
        g.add(p1, p2, p3);
        group.add(g);

        const idx = concretePipeStates.length;
        concretePipeStates.push({
          x: spot.x,
          z: spot.z,
          yaw,
          hp: 145,
          destroyed: false,
          colorHex: toneHex(0x8d9398),
          colliderId: col ? col.id : -1,
          rootGroup: g,
          intactParts: [p3],
          ruinParts: []
        });
        if (col) {
          structureByColliderId.set(col.id, { kind: 'concrete_pipe', index: idx, colorHex: toneHex(0x8d9398) });
        }
      } else {
        const b1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.75, 0.44, 0.92)), brickMat);
        b1.position.set(0, 0.22, 0);
        const b2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.42, 0.4, 0.78)), brickMat);
        b2.position.set(0.06, 0.64, -0.04);
        b2.rotation.y = 0.08;
        g.add(b1, b2);
        group.add(g);

        const idx = brickPileStates.length;
        brickPileStates.push({
          x: spot.x,
          z: spot.z,
          yaw,
          hp: 85,
          destroyed: false,
          colorHex: toneHex(0x9a4a38),
          colliderId: col ? col.id : -1,
          rootGroup: g,
          intactParts: [b2],
          ruinParts: []
        });
        if (col) {
          structureByColliderId.set(col.id, { kind: 'brick_pile', index: idx, colorHex: toneHex(0x9a4a38) });
        }
      }
    }
  }

  const hitTree = (treeIdx: number, dirX: number, dirZ: number) => {
    const ts = treeStates[treeIdx];
    if (!ts) return;
    ts.swayTimer = 0.34;
    ts.swayDirX = dirX;
    ts.swayDirZ = dirZ;
  };

  const blastQueryScratch: ColliderBox[] = [];
  const damageStructuresInRadius = (
    cx: number,
    cz: number,
    radius: number,
    damage: number,
    onStructHit: (hx: number, hy: number, hz: number, dx: number, dz: number, info: StructureHitResult) => void
  ) => {
    const nearby = spatialHash.queryRadius(cx, cz, radius, blastQueryScratch);
    const rSq = radius * radius;
    for (let i = 0; i < nearby.length; i++) {
      const c = nearby[i];
      if (c.disabled || c.isCarCabin || c.kind === 'car') continue;
      const dx = c.x - cx;
      const dz = c.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq > rSq) continue;
      const dist = Math.sqrt(dSq);
      const nx = dist > 0.01 ? dx / dist : 0;
      const nz = dist > 0.01 ? dz / dist : 1;
      if (c.kind === 'tree') {
        hitTree(c.refIndex, nx, nz);
        continue;
      }
      const falloff = Math.max(0.35, 1 - dist / radius);
      const info = hitStructure(c, c.x, Math.min(1.1, c.topY * 0.65), c.z, nx, nz, damage * falloff);
      if (info.destroyed || info.stageChanged || info.plateKnockedOff || info.lampCut) {
        onStructHit(c.x, Math.min(1.1, c.topY * 0.65), c.z, nx, nz, info);
      }
    }
  };

  const hitProp = (
    propIdx: number,
    damage: number
  ): { kind: 'wood' | 'plastic' | 'metal' | 'concrete'; destroyed: boolean } => {
    const ps = propStates[propIdx];
    if (!ps) return { kind: 'concrete', destroyed: false };
    // Concrete barriers NEVER darken or change color on hit
    if (!ps.destructible || ps.destroyed) {
      return { kind: ps.materialKind, destroyed: false };
    }
    ps.hp -= damage;
    if (ps.hp > 0 && ps.materialKind === 'wood' && ps.mesh && ps.instanceIndices.length > 0) {
      const hpFrac = ps.hp / Math.max(1, ps.maxHp);
      const p = ps.placement;
      const hScale = hpFrac < 0.35 ? 0.58 : hpFrac < 0.7 ? 0.8 : 1.0;
      const tilt = hpFrac < 0.35 ? 0.14 : hpFrac < 0.7 ? 0.06 : 0;
      dummy.position.set(p.x, p.h * hScale * 0.5, p.z);
      dummy.rotation.set(tilt, -p.yaw, -tilt * 0.6);
      dummy.scale.set(p.w * (0.9 + 0.1 * hScale), p.h * hScale, p.d * (0.9 + 0.1 * hScale));
      dummy.updateMatrix();
      ps.mesh.setMatrixAt(ps.instanceIndices[0], dummy.matrix);
      ps.mesh.instanceMatrix.needsUpdate = true;
    }
    if (ps.hp <= 0) {
      ps.destroyed = true;
      if (ps.mesh) {
        if (ps.materialKind === 'wood' && ps.instanceIndices.length > 0) {
          const p = ps.placement;
          dummy.position.set(p.x, 0.04, p.z);
          dummy.rotation.set(0, -(p.yaw + 0.32), 0);
          dummy.scale.set(p.w * 1.08, 0.06, p.d * 0.88);
          dummy.updateMatrix();
          ps.mesh.setMatrixAt(ps.instanceIndices[0], dummy.matrix);
          ps.mesh.setColorAt(ps.instanceIndices[0], tempColor.setHex(toneHex(0x765a3c)));

          if (ps.instanceIndices.length > 1) {
            dummy.position.set(p.x + 0.22, 0.035, p.z - 0.16);
            dummy.rotation.set(0, -(p.yaw - 0.68), 0);
            dummy.scale.set(p.w * 0.74, 0.05, p.d * 0.34);
            dummy.updateMatrix();
            ps.mesh.setMatrixAt(ps.instanceIndices[1], dummy.matrix);
            ps.mesh.setColorAt(ps.instanceIndices[1], tempColor.setHex(toneHex(0x694e33)));
          }
          for (let ii = 2; ii < ps.instanceIndices.length; ii++) {
            ps.mesh.setMatrixAt(ps.instanceIndices[ii], hiddenMat);
          }
          if (ps.mesh.instanceColor) ps.mesh.instanceColor.needsUpdate = true;
        } else {
          for (const instIdx of ps.instanceIndices) {
            ps.mesh.setMatrixAt(instIdx, hiddenMat);
          }
        }
        ps.mesh.instanceMatrix.needsUpdate = true;
      }
      spatialHash.disableCollidersByRef('prop', propIdx);
      return { kind: ps.materialKind, destroyed: true };
    }
    return { kind: ps.materialKind, destroyed: false };
  };

  const makeDefaultStructHit = (
    kind: StructureMaterialKind,
    colorHex = 0xdad4c8
  ): StructureHitResult => ({
    kind,
    destroyed: false,
    stageChanged: false,
    plateKnockedOff: false,
    lampCut: false,
    spillCount: 0,
    colorHex: toneHex(colorHex),
    extraX: 0,
    extraY: 0,
    extraZ: 0
  });

  const hitStructure = (
    collider: ColliderBox,
    _hitX: number,
    hitY: number,
    _hitZ: number,
    dirX: number,
    dirZ: number,
    damage: number
  ): StructureHitResult => {
    const binding = structureByColliderId.get(collider.id);
    if (!binding) {
      if (collider.kind === 'prop') {
        const pr = hitProp(collider.refIndex, damage);
        const mappedKind: StructureMaterialKind =
          pr.kind === 'wood' ? 'wood_crate' : pr.kind;
        const out = makeDefaultStructHit(mappedKind);
        out.destroyed = pr.destroyed;
        if (pr.kind === 'wood' && pr.destroyed) out.spillCount = 5;
        return out;
      }
      return makeDefaultStructHit(collider.topY >= 2.2 ? 'plaster' : 'concrete');
    }

    if (binding.kind === 'lamp') {
      const ls = lampStates[binding.index];
      const out = makeDefaultStructHit('lamp', 0xf6df9f);
      if (!ls) return out;
      if (ls.lit) {
        ls.hp -= damage;
        if (ls.hp <= 0 || hitY >= 0.85 || damage >= 18) {
          const turnedOff = extinguishLamp(binding.index);
          if (turnedOff) {
            out.destroyed = true;
            out.lampCut = true;
            out.extraX = ls.x;
            out.extraY = ls.h + 0.18;
            out.extraZ = ls.z;
          }
        }
      }
      return out;
    }

    if (binding.kind === 'bench') {
      const bs = benchStates[binding.index];
      const out = makeDefaultStructHit('bench', bs ? bs.colorHex : 0x8f6c47);
      if (!bs || bs.destroyed) return out;
      bs.hp -= damage;
      if (bs.hp <= 0) {
        bs.destroyed = true;
        out.destroyed = true;
        out.spillCount = 4;
        if (benchMeshRef) {
          dummy.position.set(bs.x + 0.08, 0.045, bs.z - 0.06);
          dummy.rotation.set(0, -(bs.yaw + 0.34), 0.06);
          dummy.scale.set(bs.w * 1.02, 0.07, bs.d * 0.62);
          dummy.updateMatrix();
          benchMeshRef.setMatrixAt(bs.seatIdx, dummy.matrix);
          benchMeshRef.setColorAt(bs.seatIdx, tempColor.setHex(toneHex(0x6f5338)));

          dummy.position.set(bs.x, 0.11, bs.z);
          dummy.rotation.set(0, -bs.yaw, 0);
          dummy.scale.set(bs.w * 0.82, 0.2, bs.d * 0.5);
          dummy.updateMatrix();
          benchMeshRef.setMatrixAt(bs.baseIdx, dummy.matrix);
          benchMeshRef.instanceMatrix.needsUpdate = true;
          if (benchMeshRef.instanceColor) benchMeshRef.instanceColor.needsUpdate = true;
        }
        for (let ci = 0; ci < bs.colliderIds.length; ci++) {
          spatialHash.disableCollider(bs.colliderIds[ci]);
        }
      }
      return out;
    }

    if (binding.kind === 'sandbag') {
      const sb = sandbagStates[binding.index];
      const out = makeDefaultStructHit('sandbag', 0xbca882);
      if (!sb || sb.destroyed) return out;
      sb.hp = Math.max(0, sb.hp - damage);
      if (sb.stage < 1 && sb.hp <= 60) {
        sb.stage = 1;
        out.stageChanged = true;
        if (sandbagMeshRef) {
          sandbagMeshRef.setMatrixAt(sb.indices[2], hiddenMat);
          sandbagMeshRef.instanceMatrix.needsUpdate = true;
        }
        if (sb.collider) sb.collider.topY = 0.68;
      }
      if (sb.stage < 2 && sb.hp <= 25) {
        sb.stage = 2;
        out.stageChanged = true;
        if (sandbagMeshRef) {
          sandbagMeshRef.setMatrixAt(sb.indices[1], hiddenMat);
          dummy.position.set(sb.x, 0.14, sb.z);
          dummy.rotation.set(0, -sb.yaw, 0);
          dummy.scale.set(2.14, 0.28, 0.72);
          dummy.updateMatrix();
          sandbagMeshRef.setMatrixAt(sb.indices[0], dummy.matrix);
          sandbagMeshRef.instanceMatrix.needsUpdate = true;
        }
        if (sb.collider) sb.collider.topY = 0.36;
      }
      if (sb.hp <= 0) {
        sb.stage = 3;
        sb.destroyed = true;
        out.destroyed = true;
        out.stageChanged = true;
        if (sandbagMeshRef) {
          dummy.position.set(sb.x, 0.1, sb.z);
          dummy.rotation.set(0, -sb.yaw + 0.06, 0);
          dummy.scale.set(2.2, 0.2, 0.76);
          dummy.updateMatrix();
          sandbagMeshRef.setMatrixAt(sb.indices[0], dummy.matrix);
          sandbagMeshRef.instanceMatrix.needsUpdate = true;
        }
        if (sb.collider) sb.collider.topY = 0.26;
      }
      return out;
    }

    if (binding.kind === 'planter') {
      const pl = planterStates[binding.index];
      const out = makeDefaultStructHit('planter', binding.colorHex ?? 0x9ea3a7);
      if (!pl || pl.destroyed) return out;
      pl.hp = Math.max(0, pl.hp - damage);
      if (pl.stage < 1 && pl.hp <= 50 && planterFoliageMeshRef) {
        pl.stage = 1;
        out.stageChanged = true;
        planterFoliageMeshRef.setMatrixAt(pl.foliageIndices[0], hiddenMat);
        planterFoliageMeshRef.instanceMatrix.needsUpdate = true;
      }
      if (pl.stage < 2 && pl.hp <= 22) {
        pl.stage = 2;
        out.stageChanged = true;
        if (planterFoliageMeshRef) {
          planterFoliageMeshRef.setMatrixAt(pl.foliageIndices[1], hiddenMat);
          planterFoliageMeshRef.instanceMatrix.needsUpdate = true;
        }
        if (planterBoxMeshRef) {
          planterBoxMeshRef.setColorAt(pl.boxIdx, tempColor.setHex(toneHex(0x888d91)));
          if (planterBoxMeshRef.instanceColor) planterBoxMeshRef.instanceColor.needsUpdate = true;
        }
      }
      if (pl.hp <= 0) {
        pl.stage = 3;
        pl.destroyed = true;
        out.destroyed = true;
        out.stageChanged = true;
        if (planterFoliageMeshRef) {
          planterFoliageMeshRef.setMatrixAt(pl.foliageIndices[2], hiddenMat);
          planterFoliageMeshRef.instanceMatrix.needsUpdate = true;
        }
        if (planterSoilMeshRef) {
          dummy.position.set(pl.x, 0.44, pl.z);
          dummy.rotation.set(0, -pl.yaw, 0);
          dummy.scale.set(1.2, 0.08, 0.68);
          dummy.updateMatrix();
          planterSoilMeshRef.setMatrixAt(pl.soilIdx, dummy.matrix);
          planterSoilMeshRef.instanceMatrix.needsUpdate = true;
        }
      }
      return out;
    }

    if (binding.kind === 'trash_bin') {
      const tb = trashBinStates[binding.index];
      const out = makeDefaultStructHit('trash_bin', 0x344248);
      if (!tb) return out;
      if (!tb.destroyed) {
        tb.hp = Math.max(0, tb.hp - damage);
        tb.tiltDirX = dirX;
        tb.tiltDirZ = dirZ;
        out.spillCount = 2;
        out.extraX = tb.x;
        out.extraZ = tb.z;
        if (tb.hp <= 30 && tb.targetTilt < 0.42) {
          tb.targetTilt = 0.42;
          out.stageChanged = true;
        }
        if (tb.hp <= 0) {
          tb.destroyed = true;
          tb.targetTilt = 1.48;
          out.destroyed = true;
          out.stageChanged = true;
          out.spillCount = 8;
          out.extraX = tb.x + dirX * 0.55;
          out.extraZ = tb.z + dirZ * 0.55;
          if (trashBinLidMeshRef) {
            trashBinLidMeshRef.setMatrixAt(tb.lidIdx, hiddenMat);
            trashBinLidMeshRef.instanceMatrix.needsUpdate = true;
          }
          if (tb.colliderId >= 0) {
            spatialHash.disableCollider(tb.colliderId);
          }
        }
      }
      return out;
    }

    if (binding.kind === 'sign') {
      const ss = signStates[binding.index];
      const out = makeDefaultStructHit('sign', ss ? ss.plateColor : 0x3e6f9e);
      if (!ss) return out;
      ss.hp = Math.max(0, ss.hp - damage);
      ss.bendDirX = dirX;
      ss.bendDirZ = dirZ;
      ss.bendAngle = Math.min(0.46, ss.bendAngle + 0.13);
      ss.wobbleTimer = 0.48;
      if (ss.hasPlate && !ss.plateKnockedOff && ss.hp <= 22) {
        ss.plateKnockedOff = true;
        out.plateKnockedOff = true;
        out.extraX = ss.x;
        out.extraY = 2.02;
        out.extraZ = ss.z;
        out.colorHex = ss.plateColor;
        if (signPlateMeshRef && ss.plateIdx >= 0) {
          signPlateMeshRef.setMatrixAt(ss.plateIdx, hiddenMat);
          signPlateMeshRef.instanceMatrix.needsUpdate = true;
        }
      }
      return out;
    }

    if (binding.kind === 'elec_box') {
      const eb = elecBoxStates[binding.index];
      const out = makeDefaultStructHit('elec_box', 0x58d4ff);
      if (!eb) return out;
      eb.shortCircuitTimer = Math.max(eb.shortCircuitTimer, eb.shorted ? 0.55 : 1.45);
      if (!eb.shorted) {
        eb.hp = Math.max(0, eb.hp - damage);
        if (eb.hp <= 0) {
          eb.shorted = true;
          eb.shortCircuitTimer = 2.6;
          out.destroyed = true;
          if (elecBoxMeshRef) {
            elecBoxMeshRef.setColorAt(eb.boxIdx, tempColor.setHex(0x22262b));
            if (elecBoxMeshRef.instanceColor) elecBoxMeshRef.instanceColor.needsUpdate = true;
          }
          if (elecLedMeshRef) {
            elecLedMeshRef.setColorAt(eb.ledIdx, tempColor.setHex(0x16191d));
            if (elecLedMeshRef.instanceColor) elecLedMeshRef.instanceColor.needsUpdate = true;
          }
          const lp = lampStates[eb.linkedLampIdx];
          if (lp && extinguishLamp(eb.linkedLampIdx)) {
            out.lampCut = true;
            out.extraX = lp.x;
            out.extraY = lp.h + 0.18;
            out.extraZ = lp.z;
          }
        }
      }
      return out;
    }

    if (binding.kind === 'window') {
      const ws = windowStates[binding.index];
      const out = makeDefaultStructHit('window', 0x7ea2b6);
      if (!ws || ws.shattered) return out;
      ws.hp = Math.max(0, ws.hp - damage);
      if (ws.hp <= 0) {
        ws.shattered = true;
        out.destroyed = true;
        if (windowGlassMeshRef) {
          windowGlassMeshRef.setMatrixAt(ws.glassIdx, hiddenMat);
          windowGlassMeshRef.instanceMatrix.needsUpdate = true;
        }
        if (windowBackMeshRef) {
          windowBackMeshRef.setColorAt(ws.backIdx, tempColor.setHex(0x0a0d11));
          if (windowBackMeshRef.instanceColor) windowBackMeshRef.instanceColor.needsUpdate = true;
        }
        if (ws.colliderId >= 0) {
          spatialHash.disableCollider(ws.colliderId);
        }
      }
      return out;
    }

    if (binding.kind === 'fountain') {
      const fs = fountainStates[binding.index];
      const out = makeDefaultStructHit('fountain', binding.colorHex ?? 0xc2bab0);
      if (!fs) return out;
      fs.hp = Math.max(0, fs.hp - damage);
      if (fs.stage < 1 && fs.hp <= fs.maxHp * 0.68) {
        fs.stage = 1;
        fs.upperGroup.visible = false;
        out.stageChanged = true;
        out.extraX = fs.x;
        out.extraY = 2.25;
        out.extraZ = fs.z;
      } else if (fs.stage < 2 && fs.hp <= fs.maxHp * 0.30) {
        fs.stage = 2;
        fs.midGroup.visible = false;
        out.stageChanged = true;
        out.destroyed = true;
        out.extraX = fs.x;
        out.extraY = 1.35;
        out.extraZ = fs.z;
      }
      return out;
    }

    if (binding.kind === 'roadwork_pit') {
      return makeDefaultStructHit('roadwork_pit', binding.colorHex ?? 0x5c5244);
    }

    if (binding.kind === 'cone') {
      const cs = coneStates[binding.index];
      const out = makeDefaultStructHit('cone', binding.colorHex ?? 0xee6c24);
      if (!cs || cs.destroyed) return out;
      cs.hp -= damage;
      cs.tiltDirX = dirX;
      cs.tiltDirZ = dirZ;
      if (cs.hp <= 0) {
        cs.destroyed = true;
        cs.targetTilt = 1.48;
        out.destroyed = true;
        if (cs.colliderId >= 0) spatialHash.disableCollider(cs.colliderId);
      } else {
        cs.targetTilt = Math.max(cs.targetTilt, 0.34);
      }
      return out;
    }

    if (binding.kind === 'caution_post') {
      const ps = postStates[binding.index];
      const out = makeDefaultStructHit('caution_post', binding.colorHex ?? 0xdcb032);
      if (!ps || ps.destroyed) return out;
      ps.hp -= damage;
      ps.tiltDirX = dirX;
      ps.tiltDirZ = dirZ;
      if (ps.hp <= 0) {
        ps.destroyed = true;
        ps.targetTilt = 1.48;
        out.destroyed = true;
        if (ps.colliderId >= 0) spatialHash.disableCollider(ps.colliderId);
        if (tapeMeshRef && ps.ribbonIndices.length > 0) {
          for (let ri = 0; ri < ps.ribbonIndices.length; ri++) {
            const rIdx = ps.ribbonIndices[ri];
            const st = tapeStates[rIdx];
            if (st && !st.snapped) {
              st.snapped = true;
              tapeMeshRef.setMatrixAt(st.tapeIdx, hiddenMat);
            }
          }
          tapeMeshRef.instanceMatrix.needsUpdate = true;
        }
      } else {
        ps.targetTilt = Math.max(ps.targetTilt, 0.25);
      }
      return out;
    }

    if (binding.kind === 'barricade') {
      const bs = barricadeStates[binding.index];
      const out = makeDefaultStructHit('barricade', binding.colorHex ?? 0xd85a3a);
      if (!bs || bs.destroyed) return out;
      bs.hp -= damage;
      if (bs.hp <= 0) {
        bs.destroyed = true;
        out.destroyed = true;
        if (barricadeMeshRef) {
          dummy.position.set(bs.x + dirX * 0.16, 0.06, bs.z + dirZ * 0.16);
          dummy.rotation.set(0, -(bs.yaw + 0.28), 0);
          dummy.scale.set(1.42, 0.08, 0.24);
          dummy.updateMatrix();
          barricadeMeshRef.setMatrixAt(bs.railIdx, dummy.matrix);

          const cosY = Math.cos(bs.yaw);
          const sinY = Math.sin(bs.yaw);
          for (let li = 0; li < 2; li++) {
            const lx = li === 0 ? -0.52 : 0.52;
            const slot = li === 0 ? bs.legIdx0 : bs.legIdx1;
            dummy.position.set(bs.x + lx * cosY, 0.04, bs.z + lx * sinY);
            dummy.rotation.set(0, -(bs.yaw + (li === 0 ? 0.45 : -0.35)), 0);
            dummy.scale.set(0.12, 0.07, 0.72);
            dummy.updateMatrix();
            barricadeMeshRef.setMatrixAt(slot, dummy.matrix);
          }
          barricadeMeshRef.instanceMatrix.needsUpdate = true;
        }
        if (bs.colliderId >= 0) spatialHash.disableCollider(bs.colliderId);
      }
      return out;
    }

    if (binding.kind === 'cafe_table') {
      const ct = cafeTableStates[binding.index];
      if (!ct || ct.destroyed) {
        return makeDefaultStructHit('cafe_table', binding.colorHex ?? 0x8f6b47);
      }
      ct.hp -= damage;
      let shatteredTopBottles = false;
      for (let i = 0; i < ct.linkedBottles.length; i++) {
        if (shatterBottleCluster(ct.linkedBottles[i])) {
          shatteredTopBottles = true;
        }
      }
      if (ct.hp <= 0) {
        ct.destroyed = true;
        const out = makeDefaultStructHit('cafe_table', ct.colorHex);
        out.destroyed = true;
        out.spillCount = 4;
        if (cafeTableTopMeshRef) {
          dummy.position.set(ct.x + dirX * 0.14, 0.04, ct.z + dirZ * 0.14);
          dummy.rotation.set(0.08, -(ct.yaw + 0.42), 0.12);
          dummy.scale.set(0.92, 0.7, 0.92);
          dummy.updateMatrix();
          cafeTableTopMeshRef.setMatrixAt(ct.topIdx, dummy.matrix);
          cafeTableTopMeshRef.setColorAt(ct.topIdx, tempColor.setHex(toneHex(0x6c4f33)));
          cafeTableTopMeshRef.instanceMatrix.needsUpdate = true;
          if (cafeTableTopMeshRef.instanceColor) cafeTableTopMeshRef.instanceColor.needsUpdate = true;
        }
        if (cafeTableBaseMeshRef) {
          cafeTableBaseMeshRef.setMatrixAt(ct.baseIdx, hiddenMat);
          cafeTableBaseMeshRef.instanceMatrix.needsUpdate = true;
        }
        if (ct.colliderId >= 0) spatialHash.disableCollider(ct.colliderId);
        return out;
      }
      if (shatteredTopBottles) {
        const botOut = makeDefaultStructHit('bottle_cluster', 0x4c8a5a);
        botOut.destroyed = true;
        return botOut;
      }
      return makeDefaultStructHit('cafe_table', ct.colorHex);
    }

    if (binding.kind === 'cafe_chair') {
      const ch = cafeChairStates[binding.index];
      const out = makeDefaultStructHit('cafe_chair', ch ? ch.colorHex : 0x7c5a3b);
      if (!ch || ch.destroyed) return out;
      ch.hp -= damage;
      ch.tiltDirX = dirX;
      ch.tiltDirZ = dirZ;
      if (ch.hp <= 0) {
        ch.destroyed = true;
        ch.targetTilt = 1.48;
        out.destroyed = true;
        if (ch.colliderId >= 0) spatialHash.disableCollider(ch.colliderId);
      } else {
        ch.targetTilt = Math.max(ch.targetTilt, 0.3);
      }
      return out;
    }

    if (binding.kind === 'umbrella') {
      const um = umbrellaStates[binding.index];
      const out = makeDefaultStructHit('umbrella', um ? um.colorHex : 0x9c483b);
      if (!um || um.destroyed) return out;
      um.hp -= damage;
      if (um.hp <= 0) {
        um.destroyed = true;
        out.destroyed = true;
        if (umbCanopyMeshRef) {
          umbCanopyMeshRef.setMatrixAt(um.canopyIdx, hiddenMat);
          umbCanopyMeshRef.instanceMatrix.needsUpdate = true;
        }
        if (umbPoleMeshRef) {
          const len = Math.hypot(dirX, dirZ) || 1;
          tempAxis.set(dirZ / len, 0, -(dirX / len)).normalize();
          tiltMat.makeRotationAxis(tempAxis, 1.44);
          offsetMat.makeRotationY(-um.yaw);
          tempMat.multiplyMatrices(tiltMat, offsetMat);
          tempMat.setPosition(um.x, 0.08, um.z);
          umbPoleMeshRef.setMatrixAt(um.poleIdx, tempMat);
          umbPoleMeshRef.instanceMatrix.needsUpdate = true;
        }
        if (um.colliderId >= 0) spatialHash.disableCollider(um.colliderId);
      }
      return out;
    }

    if (binding.kind === 'bottle_cluster') {
      const out = makeDefaultStructHit('bottle_cluster', binding.colorHex ?? 0x4c8a5a);
      if (shatterBottleCluster(binding.index)) {
        out.destroyed = true;
      }
      return out;
    }

    if (binding.kind === 'trash_bag') {
      const tb = trashBagStates[binding.index];
      const out = makeDefaultStructHit('trash_bag', binding.colorHex ?? 0x24282c);
      if (!tb || tb.destroyed) return out;
      tb.hp -= damage;
      if (tb.hp <= 0) {
        tb.destroyed = true;
        out.destroyed = true;
        if (trashBagMeshRef) {
          dummy.position.set(tb.x, 0.05, tb.z);
          dummy.rotation.set(0, -tb.yaw, 0);
          dummy.scale.set(1.36, 0.16, 1.28);
          dummy.updateMatrix();
          trashBagMeshRef.setMatrixAt(tb.idx, dummy.matrix);
          trashBagMeshRef.instanceMatrix.needsUpdate = true;
        }
        if (tb.colliderId >= 0) spatialHash.disableCollider(tb.colliderId);
      }
      return out;
    }

    if (binding.kind === 'newsstand') {
      const ns = newsstandStates[binding.index];
      const out = makeDefaultStructHit('newsstand', ns ? ns.colorHex : 0x88b4c8);
      if (!ns || ns.destroyed) return out;
      ns.hp -= damage;
      if (ns.hp <= 0) {
        ns.destroyed = true;
        out.destroyed = true;
        for (const p of ns.intactParts) p.visible = false;
        for (const p of ns.ruinParts) p.visible = true;
        if (ns.colliderId >= 0) spatialHash.disableCollider(ns.colliderId);
      }
      return out;
    }

    if (binding.kind === 'market_tent') {
      const mt = marketTentStates[binding.index];
      const out = makeDefaultStructHit('market_tent', mt ? mt.colorHex : 0x9c463a);
      if (!mt || mt.destroyed) return out;
      mt.hp -= damage;
      if (mt.hp <= 0) {
        mt.destroyed = true;
        out.destroyed = true;
        for (const p of mt.intactParts) p.visible = false;
        for (const p of mt.ruinParts) p.visible = true;
        if (mt.colliderId >= 0) spatialHash.disableCollider(mt.colliderId);
      }
      return out;
    }

    if (binding.kind === 'concrete_pipe') {
      const cp = concretePipeStates[binding.index];
      const out = makeDefaultStructHit('concrete_pipe', cp ? cp.colorHex : 0x8d9398);
      if (!cp || cp.destroyed) return out;
      cp.hp -= damage;
      if (cp.hp <= 0) {
        cp.destroyed = true;
        out.destroyed = true;
        for (const p of cp.intactParts) p.visible = false;
      }
      return out;
    }

    if (binding.kind === 'brick_pile') {
      const bp = brickPileStates[binding.index];
      const out = makeDefaultStructHit('brick_pile', bp ? bp.colorHex : 0x9a4a38);
      if (!bp || bp.destroyed) return out;
      bp.hp -= damage;
      if (bp.hp <= 0) {
        bp.destroyed = true;
        out.destroyed = true;
        for (const p of bp.intactParts) p.visible = false;
      }
      return out;
    }

    return makeDefaultStructHit(binding.kind, binding.colorHex ?? 0xe2ddd2);
  };

  const charredColor = new THREE.Color(0x1a1c1e);
  const setChassisScuff = (cs: CarRuntimeState, t: number) => {
    tempColor.setHex(cs.baseColorHex).lerp(charredColor, t);
    carChassisMesh.setColorAt(cs.chassisIndices[0], tempColor);
    tempColor.setHex(cs.baseColorHex).offsetHSL(0, 0, 0.02).lerp(charredColor, t);
    carChassisMesh.setColorAt(cs.chassisIndices[1], tempColor);
    if (carChassisMesh.instanceColor) carChassisMesh.instanceColor.needsUpdate = true;
  };

  const hitCar = (
    carIdx: number,
    hitX: number,
    hitZ: number,
    dirX: number,
    dirZ: number,
    damage = 20
  ): CarHitResult => {
    const cs = carStates[carIdx];
    if (!cs) {
      return {
        brokeHeadlights: false,
        brokeGlass: false,
        detachedParts: 0,
        ignited: false,
        willExplode: false,
        carX: hitX,
        carZ: hitZ,
        colorHex: 0x555555,
        detachStage: 'none',
        tireBurst: false
      };
    }

    cs.wobbleTimer = cs.state === 'intact' || cs.state === 'burning' ? 0.26 : 0.12;
    cs.wobbleDirX = dirX;
    cs.wobbleDirZ = dirZ;

    if (cs.state === 'burned_out' || cs.state === 'exploded') {
      return {
        brokeHeadlights: false,
        brokeGlass: false,
        detachedParts: 0,
        ignited: false,
        willExplode: cs.willExplode,
        carX: cs.placement.x,
        carZ: cs.placement.z,
        colorHex: 0x1a1c1e,
        detachStage: 'none',
        tireBurst: false
      };
    }

    cs.hp = Math.max(0, cs.hp - damage);
    const hpFrac = cs.hp / cs.maxHp;

    let brokeHeadlights = false;
    if (!cs.headlightsBroken) {
      const fwdX = Math.cos(cs.placement.yaw);
      const fwdZ = Math.sin(cs.placement.yaw);
      const relFwd = (hitX - cs.placement.x) * fwdX + (hitZ - cs.placement.z) * fwdZ;
      if (relFwd > 0.05 || hpFrac <= 0.85) {
        cs.headlightsBroken = true;
        brokeHeadlights = true;
        for (const hi of cs.headlightIndices) carHeadlightMesh.setMatrixAt(hi, hiddenMat);
        for (const bi of cs.beamIndices) carBeamMesh.setMatrixAt(bi, hiddenMat);
        carHeadlightMesh.instanceMatrix.needsUpdate = true;
        carBeamMesh.instanceMatrix.needsUpdate = true;
      }
    }

    let brokeGlass = false;
    let scuffLerp = -1;
    if (!cs.stage85GlassDone && hpFrac <= 0.85) {
      cs.stage85GlassDone = true;
      if (!cs.glassBroken) {
        cs.glassBroken = true;
        brokeGlass = true;
        carGlassMesh.setColorAt(cs.glassIndices[0], tempColor.setHex(0x0a0d10));
        if (carGlassMesh.instanceColor) carGlassMesh.instanceColor.needsUpdate = true;
      }
      scuffLerp = 0.06;
    }

    let detachedParts = 0;
    let detachStage: 'none' | 'trim' | 'panel' = 'none';
    if (!cs.stage70TrimDone && hpFrac <= 0.70) {
      cs.stage70TrimDone = true;
      cs.partStage75Done = true;
      detachedParts += Math.random() < 0.55 ? 2 : 1;
      detachStage = 'trim';
      scuffLerp = 0.14;
    }

    let tireBurst = false;
    let tireX = cs.placement.x;
    let tireZ = cs.placement.z;
    if (!cs.stage55TireDone && hpFrac <= 0.55 && cs.baseWheelMatrices.length > 0) {
      cs.stage55TireDone = true;
      tireBurst = true;
      let bestW = 0;
      let bestDistSq = 1e9;
      for (let w = 0; w < cs.baseWheelMatrices.length; w++) {
        const wm = cs.baseWheelMatrices[w];
        const wx = wm.elements[12];
        const wz = wm.elements[14];
        const dSq = (wx - hitX) * (wx - hitX) + (wz - hitZ) * (wz - hitZ);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestW = w;
        }
      }
      const flatMat = cs.baseWheelMatrices[bestW];
      tireX = flatMat.elements[12];
      tireZ = flatMat.elements[14];
      offsetMat.makeScale(1, 0.55, 1);
      flatMat.premultiply(offsetMat);
      carWheelMesh.setMatrixAt(cs.wheelIndices[bestW], flatMat);
      carWheelMesh.instanceMatrix.needsUpdate = true;

      const cx = tireX - cs.placement.x;
      const cz = tireZ - cs.placement.z;
      const clen = Math.hypot(cx, cz) || 1;
      tempAxis.set(cz / clen, 0, -(cx / clen)).normalize();
      tiltMat.makeRotationAxis(tempAxis, 0.055);
      for (let k = 0; k < cs.baseChassisMatrices.length; k++) {
        const bm = cs.baseChassisMatrices[k];
        bm.elements[12] -= cs.placement.x;
        bm.elements[13] -= 0.35;
        bm.elements[14] -= cs.placement.z;
        bm.premultiply(tiltMat);
        bm.elements[12] += cs.placement.x;
        bm.elements[13] += 0.35 - 0.045;
        bm.elements[14] += cs.placement.z;
        carChassisMesh.setMatrixAt(cs.chassisIndices[k], bm);
      }
      const gm = cs.baseGlassMatrices[0];
      gm.elements[12] -= cs.placement.x;
      gm.elements[13] -= 0.35;
      gm.elements[14] -= cs.placement.z;
      gm.premultiply(tiltMat);
      gm.elements[12] += cs.placement.x;
      gm.elements[13] += 0.35 - 0.045;
      gm.elements[14] += cs.placement.z;
      carGlassMesh.setMatrixAt(cs.glassIndices[0], gm);
      carChassisMesh.instanceMatrix.needsUpdate = true;
      carGlassMesh.instanceMatrix.needsUpdate = true;
      scuffLerp = 0.22;
    }

    if (!cs.stage40PanelDone && hpFrac <= 0.40) {
      cs.stage40PanelDone = true;
      cs.partStage45Done = true;
      detachedParts += Math.random() < 0.65 ? 2 : 1;
      detachStage = 'panel';
      scuffLerp = 0.30;
    }

    if (!cs.stage25SmokeDone && hpFrac <= 0.25) {
      cs.stage25SmokeDone = true;
      cs.smoking = true;
      scuffLerp = 0.38;
    }

    let ignited = false;
    if (cs.state === 'intact' && hpFrac <= 0.18) {
      cs.state = 'burning';
      cs.smoking = true;
      cs.fireTimer = 0;
      cs.fireDuration = 4.2;
      cs.willExplode = true;
      cs.explodeDelay = 4.2;

      if (!cs.headlightsBroken) {
        cs.headlightsBroken = true;
        brokeHeadlights = true;
        for (const hi of cs.headlightIndices) carHeadlightMesh.setMatrixAt(hi, hiddenMat);
        for (const bi of cs.beamIndices) carBeamMesh.setMatrixAt(bi, hiddenMat);
        carHeadlightMesh.instanceMatrix.needsUpdate = true;
        carBeamMesh.instanceMatrix.needsUpdate = true;
      }
      if (!cs.glassBroken) {
        cs.glassBroken = true;
        brokeGlass = true;
        carGlassMesh.setColorAt(cs.glassIndices[0], tempColor.setHex(0x0a0d10));
        if (carGlassMesh.instanceColor) carGlassMesh.instanceColor.needsUpdate = true;
      }

      scuffLerp = 0.48;
      ignited = true;
    }

    if (scuffLerp > 0) {
      setChassisScuff(cs, scuffLerp);
    }

    return {
      brokeHeadlights,
      brokeGlass,
      detachedParts,
      ignited,
      willExplode: cs.willExplode,
      carX: cs.placement.x,
      carZ: cs.placement.z,
      colorHex: cs.baseColorHex,
      detachStage,
      tireBurst,
      tireX,
      tireZ
    };
  };

  const updateCars = (dt: number, callbacks: CarUpdateCallbacks) => {
    let chassisDirty = false;
    let glassDirty = false;
    let chassisColorDirty = false;
    let glassColorDirty = false;

    for (let i = 0; i < carStates.length; i++) {
      const cs = carStates[i];
      if (cs.wobbleTimer > 0) {
        cs.wobbleTimer = Math.max(0, cs.wobbleTimer - dt);
        const w = Math.sin(cs.wobbleTimer * 36) * cs.wobbleTimer * 0.14;
        tempEuler.set(cs.wobbleDirZ * w, 0, -cs.wobbleDirX * w);
        offsetMat.makeRotationFromEuler(tempEuler);
        for (let k = 0; k < cs.chassisIndices.length; k++) {
          tempMat.multiplyMatrices(cs.baseChassisMatrices[k], offsetMat);
          carChassisMesh.setMatrixAt(cs.chassisIndices[k], tempMat);
        }
        carGlassMesh.setMatrixAt(
          cs.glassIndices[0],
          tempMat.multiplyMatrices(cs.baseGlassMatrices[0], offsetMat)
        );
        chassisDirty = true;
        glassDirty = true;
      }

      if (cs.state === 'intact') {
        if (cs.smoking) {
          cs.smokeAccum += dt;
          const smokeInterval = cs.stage25SmokeDone ? 0.105 : 0.15;
          if (cs.smokeAccum >= smokeInterval) {
            cs.smokeAccum = 0;
            const fwdX = Math.cos(cs.placement.yaw);
            const fwdZ = Math.sin(cs.placement.yaw);
            const hoodX = cs.placement.x + fwdX * (cs.placement.halfL * 0.65);
            const hoodZ = cs.placement.z + fwdZ * (cs.placement.halfL * 0.65);
            const smokeSize = cs.stage25SmokeDone
              ? 0.50 + Math.random() * 0.24
              : 0.40 + Math.random() * 0.22;
            callbacks.emitSmoke(
              hoodX + (Math.random() - 0.5) * 0.35,
              0.96,
              hoodZ + (Math.random() - 0.5) * 0.35,
              (Math.random() - 0.5) * 0.42,
              (cs.stage25SmokeDone ? 1.32 : 1.12) + Math.random() * 0.52,
              (Math.random() - 0.5) * 0.42,
              smokeSize,
              cs.stage25SmokeDone ? 0x24282d : 0x3a3f44,
              cs.stage25SmokeDone ? 1.45 : 1.35,
              cs.stage25SmokeDone ? 1.25 : 1.1
            );
          }
        }
      } else if (cs.state === 'burning') {
        cs.fireTimer += dt;
        const fwdX = Math.cos(cs.placement.yaw);
        const fwdZ = Math.sin(cs.placement.yaw);
        const hoodX = cs.placement.x + fwdX * (cs.placement.halfL * 0.55);
        const hoodZ = cs.placement.z + fwdZ * (cs.placement.halfL * 0.55);
        const flick = 0.8 + Math.sin(cs.fireTimer * 24 + i * 2.1) * 0.2;

        if (cs.willExplode) {
          const flareFrac = Math.min(1, cs.fireTimer / cs.explodeDelay);
          cs.flameAccum += dt;
          const flameInterval = 0.042 - flareFrac * 0.018;
          if (cs.flameAccum >= flameInterval) {
            cs.flameAccum = 0;
            const flameCount = flareFrac > 0.45 ? 2 : 1;
            for (let fl = 0; fl < flameCount; fl++) {
              const fx = cs.placement.x + (Math.random() - 0.5) * cs.placement.halfL * 1.35;
              const fz = cs.placement.z + (Math.random() - 0.5) * cs.placement.halfW * 1.35;
              const fColor = flareFrac > 0.72 ? 0xfff2a8 : flareFrac > 0.35 ? 0xffb838 : 0xff6e1a;
              callbacks.emitFlame(
                fx,
                0.88 + Math.random() * 0.52,
                fz,
                (Math.random() - 0.5) * 1.3,
                2.1 + Math.random() * 2.0,
                (Math.random() - 0.5) * 1.3,
                (0.65 + Math.random() * 0.48) * (1 + flareFrac * 0.75),
                fColor,
                0.38 + Math.random() * 0.22
              );
            }
          }

          cs.flareSparkAccum += dt;
          const sparkInterval = 0.14 - flareFrac * 0.075;
          if (cs.flareSparkAccum >= sparkInterval) {
            cs.flareSparkAccum = 0;
            const sx = hoodX + (Math.random() - 0.5) * 0.55;
            const sz = hoodZ + (Math.random() - 0.5) * 0.55;
            callbacks.emitSparkBurst(
              sx,
              1.05,
              sz,
              (Math.random() - 0.5) * 1.2,
              (Math.random() - 0.5) * 1.2,
              3 + Math.round(flareFrac * 4),
              flareFrac > 0.5 ? 0xffe48a : 0xffb347,
              1.1 + flareFrac * 0.65
            );
          }

          cs.smokeAccum += dt;
          if (cs.smokeAccum >= 0.068) {
            cs.smokeAccum = 0;
            callbacks.emitSmoke(
              hoodX + (Math.random() - 0.5) * 0.75,
              1.22,
              hoodZ + (Math.random() - 0.5) * 0.75,
              (Math.random() - 0.5) * 0.75,
              1.85 + Math.random() * 0.95,
              (Math.random() - 0.5) * 0.75,
              0.72 + Math.random() * 0.42,
              0x1a1d20,
              1.95,
              1.55
            );
          }

          callbacks.requestFireLight(
            hoodX,
            1.75,
            hoodZ,
            flareFrac > 0.65 ? 0xffc052 : 0xff7a22,
            (7.5 + flareFrac * 7.5) * flick,
            18.5
          );

          if (cs.fireTimer >= cs.explodeDelay) {
            cs.state = 'exploded';
            cs.smoking = false;
            cs.residualSmokeTimer = 3.2;
            cs.smokeAccum = 0;

            carChassisMesh.setColorAt(cs.chassisIndices[0], tempColor.setHex(0x17191b));
            carChassisMesh.setColorAt(cs.chassisIndices[1], tempColor.setHex(0x111315));
            chassisColorDirty = true;

            tempEuler.set(0.04, 0, -0.05);
            buckleMat.makeRotationFromEuler(tempEuler);
            const bx = cs.baseChassisMatrices[1].elements[12];
            const by = cs.baseChassisMatrices[1].elements[13];
            const bz = cs.baseChassisMatrices[1].elements[14];
            cs.baseChassisMatrices[1].elements[12] = 0;
            cs.baseChassisMatrices[1].elements[13] = 0;
            cs.baseChassisMatrices[1].elements[14] = 0;
            cs.baseChassisMatrices[1].premultiply(buckleMat);
            cs.baseChassisMatrices[1].elements[12] = bx;
            cs.baseChassisMatrices[1].elements[13] = by - 0.07;
            cs.baseChassisMatrices[1].elements[14] = bz;
            carChassisMesh.setMatrixAt(cs.chassisIndices[1], cs.baseChassisMatrices[1]);
            chassisDirty = true;

            cs.baseGlassMatrices[0].copy(hiddenMat);
            carGlassMesh.setMatrixAt(cs.glassIndices[0], hiddenMat);
            glassDirty = true;

            callbacks.onCarExplode(cs.placement.x, cs.placement.z, 6.8, i);
          }
        } else {
          const burnFrac = Math.min(1, cs.fireTimer / Math.max(0.1, cs.fireDuration));
          const dieDown = burnFrac > 0.8 ? (1 - burnFrac) / 0.2 : 1;

          cs.smokeAccum += dt;
          if (cs.smokeAccum >= 0.11) {
            cs.smokeAccum = 0;
            callbacks.emitSmoke(
              hoodX + (Math.random() - 0.5) * 0.55,
              1.05,
              hoodZ + (Math.random() - 0.5) * 0.55,
              (Math.random() - 0.5) * 0.45,
              1.3 + Math.random() * 0.65,
              (Math.random() - 0.5) * 0.45,
              (0.46 + Math.random() * 0.25) * (0.55 + 0.45 * dieDown),
              i % 2 === 0 ? 0x25282c : 0x32363b,
              1.45,
              1.2
            );
          }

          cs.flameAccum += dt;
          if (cs.flameAccum >= 0.065) {
            cs.flameAccum = 0;
            const useHood = Math.random() < 0.6;
            const fx = useHood
              ? hoodX + (Math.random() - 0.5) * 0.6
              : cs.placement.x + (Math.random() - 0.5) * cs.placement.halfL * 0.9;
            const fz = useHood
              ? hoodZ + (Math.random() - 0.5) * 0.6
              : cs.placement.z + (Math.random() - 0.5) * cs.placement.halfW * 0.9;
            const fHex = FLAME_COLORS_WB[Math.floor(Math.random() * 3)];
            callbacks.emitFlame(
              fx,
              0.88 + Math.random() * 0.35,
              fz,
              (Math.random() - 0.5) * 0.75,
              1.25 + Math.random() * 1.15,
              (Math.random() - 0.5) * 0.75,
              (0.36 + Math.random() * 0.28) * (0.4 + 0.6 * dieDown),
              fHex,
              0.32 + Math.random() * 0.18
            );
          }

          callbacks.requestFireLight(hoodX, 1.45, hoodZ, 0xff7a22, 4.6 * flick * dieDown, 11.5);

          if (cs.fireTimer >= cs.fireDuration) {
            cs.state = 'burned_out';
            cs.smoking = false;
            cs.residualSmokeTimer = 2.6;
            cs.smokeAccum = 0;

            carChassisMesh.setColorAt(cs.chassisIndices[0], tempColor.setHex(0x1b1d20));
            carChassisMesh.setColorAt(cs.chassisIndices[1], tempColor.setHex(0x151719));
            chassisColorDirty = true;

            carGlassMesh.setColorAt(cs.glassIndices[0], tempColor.setHex(0x08090b));
            glassColorDirty = true;

            callbacks.onCarBurnout(
              cs.placement.x,
              cs.placement.z,
              cs.placement.halfL,
              cs.placement.halfW
            );
          }
        }
      } else if (cs.residualSmokeTimer > 0) {
        cs.residualSmokeTimer = Math.max(0, cs.residualSmokeTimer - dt);
        cs.smokeAccum += dt;
        if (cs.smokeAccum >= 0.32) {
          cs.smokeAccum = 0;
          const fwdX = Math.cos(cs.placement.yaw);
          const fwdZ = Math.sin(cs.placement.yaw);
          const hoodX = cs.placement.x + fwdX * (cs.placement.halfL * 0.45);
          const hoodZ = cs.placement.z + fwdZ * (cs.placement.halfL * 0.45);
          callbacks.emitSmoke(
            hoodX + (Math.random() - 0.5) * 0.5,
            0.88,
            hoodZ + (Math.random() - 0.5) * 0.5,
            (Math.random() - 0.5) * 0.3,
            0.72 + Math.random() * 0.35,
            (Math.random() - 0.5) * 0.3,
            0.34 + Math.random() * 0.16,
            0x2b2e33,
            1.1,
            0.95
          );
        }
      }
    }

    if (chassisDirty) carChassisMesh.instanceMatrix.needsUpdate = true;
    if (glassDirty) carGlassMesh.instanceMatrix.needsUpdate = true;
    if (chassisColorDirty && carChassisMesh.instanceColor) carChassisMesh.instanceColor.needsUpdate = true;
    if (glassColorDirty && carGlassMesh.instanceColor) carGlassMesh.instanceColor.needsUpdate = true;

    let binDirty = false;
    let binLidDirty = false;
    for (let i = 0; i < trashBinStates.length; i++) {
      const tb = trashBinStates[i];
      if (Math.abs(tb.targetTilt - tb.tiltAngle) > 0.002) {
        tb.tiltAngle += (tb.targetTilt - tb.tiltAngle) * Math.min(1, dt * 8.5);
        const len = Math.hypot(tb.tiltDirX, tb.tiltDirZ) || 1;
        tempAxis.set(tb.tiltDirZ / len, 0, -(tb.tiltDirX / len)).normalize();
        tiltMat.makeRotationAxis(tempAxis, tb.tiltAngle);
        offsetMat.makeRotationY(-tb.baseYaw);
        tempMat.multiplyMatrices(tiltMat, offsetMat);
        tempMat.setPosition(tb.x, Math.sin(tb.tiltAngle) * 0.3, tb.z);
        if (trashBinBodyMeshRef) {
          trashBinBodyMeshRef.setMatrixAt(tb.bodyIdx, tempMat);
          binDirty = true;
        }
        if (!tb.destroyed && trashBinLidMeshRef) {
          trashBinLidMeshRef.setMatrixAt(tb.lidIdx, tempMat);
          binLidDirty = true;
        }
      }
    }
    if (binDirty && trashBinBodyMeshRef) trashBinBodyMeshRef.instanceMatrix.needsUpdate = true;
    if (binLidDirty && trashBinLidMeshRef) trashBinLidMeshRef.instanceMatrix.needsUpdate = true;

    let signPoleDirty = false;
    let signPlateDirty = false;
    for (let i = 0; i < signStates.length; i++) {
      const ss = signStates[i];
      if (ss.wobbleTimer > 0) {
        ss.wobbleTimer = Math.max(0, ss.wobbleTimer - dt);
        const totalAng = ss.bendAngle + Math.sin(ss.wobbleTimer * 28) * ss.wobbleTimer * 0.22;
        const len = Math.hypot(ss.bendDirX, ss.bendDirZ) || 1;
        tempAxis.set(ss.bendDirZ / len, 0, -(ss.bendDirX / len)).normalize();
        tiltMat.makeRotationAxis(tempAxis, totalAng);
        offsetMat.makeRotationY(-ss.yaw);
        buckleMat.makeScale(ss.radiusScale, ss.height, ss.radiusScale);
        tempMat.multiplyMatrices(offsetMat, buckleMat);
        tempMat.premultiply(tiltMat);
        tempMat.setPosition(ss.x, 0, ss.z);
        if (signPoleMeshRef) {
          signPoleMeshRef.setMatrixAt(ss.poleIdx, tempMat);
          signPoleDirty = true;
        }
        if (ss.hasPlate && !ss.plateKnockedOff && ss.plateIdx >= 0 && signPlateMeshRef) {
          tempMat.multiplyMatrices(tiltMat, offsetMat);
          tempMat.setPosition(ss.x, 0, ss.z);
          signPlateMeshRef.setMatrixAt(ss.plateIdx, tempMat);
          signPlateDirty = true;
        }
      }
    }
    if (signPoleDirty && signPoleMeshRef) signPoleMeshRef.instanceMatrix.needsUpdate = true;
    if (signPlateDirty && signPlateMeshRef) signPlateMeshRef.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < elecBoxStates.length; i++) {
      const eb = elecBoxStates[i];
      if (eb.shortCircuitTimer > 0) {
        eb.shortCircuitTimer = Math.max(0, eb.shortCircuitTimer - dt);
        eb.sparkAccum += dt;
        const flick = 0.45 + 0.55 * Math.abs(Math.sin(eb.shortCircuitTimer * 38 + i * 1.7));
        callbacks.requestFireLight(eb.x, 1.38, eb.z, 0x58d4ff, 3.8 * flick, 6.5);
        if (eb.sparkAccum >= 0.16) {
          eb.sparkAccum = 0;
          callbacks.emitSparkBurst(
            eb.x,
            1.24,
            eb.z,
            (Math.random() - 0.5) * 1.2,
            (Math.random() - 0.5) * 1.2,
            4,
            0x76e2ff,
            1.0
          );
        }
      }
    }

    let coneDirty = false;
    for (let i = 0; i < coneStates.length; i++) {
      const cs = coneStates[i];
      if (Math.abs(cs.targetTilt - cs.tiltAngle) > 0.002) {
        cs.tiltAngle += (cs.targetTilt - cs.tiltAngle) * Math.min(1, dt * 11.0);
        const len = Math.hypot(cs.tiltDirX, cs.tiltDirZ) || 1;
        tempAxis.set(cs.tiltDirZ / len, 0, -(cs.tiltDirX / len)).normalize();
        tempMat.makeRotationAxis(tempAxis, cs.tiltAngle);
        tempMat.setPosition(cs.x, Math.sin(cs.tiltAngle) * 0.16, cs.z);
        if (coneBodyMeshRef) coneBodyMeshRef.setMatrixAt(cs.idx, tempMat);
        if (coneBandMeshRef) coneBandMeshRef.setMatrixAt(cs.idx, tempMat);
        coneDirty = true;
      }
    }
    if (coneDirty) {
      if (coneBodyMeshRef) coneBodyMeshRef.instanceMatrix.needsUpdate = true;
      if (coneBandMeshRef) coneBandMeshRef.instanceMatrix.needsUpdate = true;
    }

    let postDirty = false;
    for (let i = 0; i < postStates.length; i++) {
      const ps = postStates[i];
      if (Math.abs(ps.targetTilt - ps.tiltAngle) > 0.002) {
        ps.tiltAngle += (ps.targetTilt - ps.tiltAngle) * Math.min(1, dt * 11.0);
        const len = Math.hypot(ps.tiltDirX, ps.tiltDirZ) || 1;
        tempAxis.set(ps.tiltDirZ / len, 0, -(ps.tiltDirX / len)).normalize();
        tempMat.makeRotationAxis(tempAxis, ps.tiltAngle);
        tempMat.setPosition(ps.x, Math.sin(ps.tiltAngle) * 0.06, ps.z);
        if (postMeshRef) postMeshRef.setMatrixAt(ps.idx, tempMat);
        postDirty = true;
      }
    }
    if (postDirty && postMeshRef) postMeshRef.instanceMatrix.needsUpdate = true;

    let chairDirty = false;
    for (let i = 0; i < cafeChairStates.length; i++) {
      const ch = cafeChairStates[i];
      if (Math.abs(ch.targetTilt - ch.tiltAngle) > 0.002) {
        ch.tiltAngle += (ch.targetTilt - ch.tiltAngle) * Math.min(1, dt * 10.5);
        const len = Math.hypot(ch.tiltDirX, ch.tiltDirZ) || 1;
        tempAxis.set(ch.tiltDirZ / len, 0, -(ch.tiltDirX / len)).normalize();
        tiltMat.makeRotationAxis(tempAxis, ch.tiltAngle);
        offsetMat.makeRotationY(-ch.baseYaw);
        tempMat.multiplyMatrices(tiltMat, offsetMat);
        tempMat.setPosition(ch.x, Math.sin(ch.tiltAngle) * 0.2, ch.z);
        if (cafeChairSeatMeshRef) cafeChairSeatMeshRef.setMatrixAt(ch.idx, tempMat);
        if (cafeChairBackMeshRef) cafeChairBackMeshRef.setMatrixAt(ch.idx, tempMat);
        chairDirty = true;
      }
    }
    if (chairDirty) {
      if (cafeChairSeatMeshRef) cafeChairSeatMeshRef.instanceMatrix.needsUpdate = true;
      if (cafeChairBackMeshRef) cafeChairBackMeshRef.instanceMatrix.needsUpdate = true;
    }
  };

  // 7. Hub-Only Visuals (Cool doorway daylight strip, Echo Vault marker, locked stairwell details & 3 NPCs)
  let daylightStripTex: THREE.CanvasTexture | null = null;
  let updateHub: ((dt: number, playerX: number, playerZ: number) => readonly HubCalloutView[]) | undefined;

  if (grid.hubMeta) {
    const meta = grid.hubMeta;

    // 7a. Atmosphere-tinted daylight strip spilling inward from south doorway (zero extra PointLights)
    let stripR = 136;
    let stripG = 194;
    let stripB = 244;
    let thresholdHex = 0x92c4ea;
    if (grid.atmosphere === 'autumn') {
      stripR = 238;
      stripG = 178;
      stripB = 112;
      thresholdHex = 0xe8b272;
    } else if (grid.atmosphere === 'night_rain') {
      stripR = 78;
      stripG = 124;
      stripB = 196;
      thresholdHex = 0x5584cc;
    } else if (grid.atmosphere === 'snow') {
      stripR = 212;
      stripG = 232;
      stripB = 250;
      thresholdHex = 0xd6ecfc;
    } else if (grid.atmosphere === 'heatwave') {
      stripR = 248;
      stripG = 206;
      stripB = 134;
      thresholdHex = 0xf6d08a;
    } else if (grid.atmosphere === 'heavy_fog') {
      stripR = 170;
      stripG = 182;
      stripB = 190;
      thresholdHex = 0xaebac2;
    } else if (grid.atmosphere === 'monochrome') {
      stripR = 196;
      stripG = 196;
      stripB = 196;
      thresholdHex = 0xc8c8c8;
    }

    const stripCanvas = document.createElement('canvas');
    stripCanvas.width = 64;
    stripCanvas.height = 64;
    const sCtx = stripCanvas.getContext('2d');
    if (sCtx) {
      const img = sCtx.createImageData(64, 64);
      const data = img.data;
      for (let py = 0; py < 64; py++) {
        // py=63 is south edge (doorway), py=0 is north interior edge
        const v = py / 63;
        const fwdAlpha = Math.pow(v, 1.55);
        for (let px = 0; px < 64; px++) {
          const u = (px + 0.5) / 64;
          const edge = Math.abs(u - 0.5) * 2;
          const sideFalloff = Math.pow(Math.max(0, 1 - edge), 1.35);
          const a = Math.max(0, Math.min(1, fwdAlpha * sideFalloff * 0.46));
          const idx = (py * 64 + px) * 4;
          data[idx] = stripR;
          data[idx + 1] = stripG;
          data[idx + 2] = stripB;
          data[idx + 3] = Math.round(a * 255);
        }
      }
      sCtx.putImageData(img, 0, 0);
    }
    daylightStripTex = new THREE.CanvasTexture(stripCanvas);
    daylightStripTex.magFilter = THREE.LinearFilter;
    daylightStripTex.minFilter = THREE.LinearFilter;
    daylightStripTex.generateMipmaps = false;
    daylightStripTex.colorSpace = THREE.SRGBColorSpace;
    daylightStripTex.wrapS = THREE.ClampToEdgeWrapping;
    daylightStripTex.wrapT = THREE.ClampToEdgeWrapping;
    daylightStripTex.needsUpdate = true;

    const stripGeo = trackGeo(new THREE.PlaneGeometry(6.2, 8.0));
    stripGeo.rotateX(-Math.PI * 0.5);
    const stripMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: daylightStripTex,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    const stripMesh = new THREE.Mesh(stripGeo, stripMat);
    stripMesh.position.set(meta.doorwayPos.x, 0.036, meta.doorwayPos.z - 3.65);
    group.add(stripMesh);

    const thresholdGlowGeo = trackGeo(new THREE.PlaneGeometry(4.9, 1.0));
    thresholdGlowGeo.rotateX(-Math.PI * 0.5);
    const thresholdGlowMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: thresholdHex,
        transparent: true,
        opacity: 0.44,
        depthWrite: false
      })
    );
    const thresholdGlowMesh = new THREE.Mesh(thresholdGlowGeo, thresholdGlowMat);
    thresholdGlowMesh.position.set(meta.doorwayPos.x, 0.155, meta.doorwayPos.z - 0.1);
    group.add(thresholdGlowMesh);

    // Slightly ajar dark-timber double doors framing the south exit
    const doorLeafGeo = trackGeo(new THREE.BoxGeometry(1.15, 2.25, 0.14));
    const doorLeafMat = trackMat(
      new THREE.MeshLambertMaterial({ map: texSet.woodCrate, color: toneHex(0x624d3b) })
    );
    for (const side of [-1, 1]) {
      const leaf = new THREE.Mesh(doorLeafGeo, doorLeafMat);
      leaf.position.set(meta.doorwayPos.x + side * 2.22, 1.15, meta.doorwayPos.z + 0.25);
      leaf.rotation.y = side * 0.45;
      group.add(leaf);
    }

    // 7b. Glowing Echo Vault Marker (hovering octahedron + subtle additive floor ring)
    const vaultBeaconGeo = trackGeo(new THREE.OctahedronGeometry(0.32, 0));
    const vaultBeaconMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x86ecf4 }));
    const vaultBeaconMesh = new THREE.Mesh(vaultBeaconGeo, vaultBeaconMat);
    vaultBeaconMesh.position.set(meta.vaultPos.x, 1.65, meta.vaultPos.z);
    group.add(vaultBeaconMesh);

    const vaultRingGeo = trackGeo(new THREE.RingGeometry(0.95, 1.18, 20));
    vaultRingGeo.rotateX(-Math.PI * 0.5);
    const vaultRingMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x7be0e8,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    );
    const vaultRingMesh = new THREE.Mesh(vaultRingGeo, vaultRingMat);
    vaultRingMesh.position.set(meta.vaultPos.x, 0.035, meta.vaultPos.z);
    group.add(vaultRingMesh);

    // 7c. Locked Stairwell Details (warning planks + dark stairwell recess & descending treads on right)
    const plankGeo = trackGeo(new THREE.BoxGeometry(2.72, 0.16, 0.1));
    const plankMat = trackMat(new THREE.MeshLambertMaterial({ color: toneHex(0x9c7244) }));

    const upPlank = new THREE.Mesh(plankGeo, plankMat);
    upPlank.position.set(meta.stairsUpPos.x, 0.88, 1.15);
    upPlank.rotation.z = 0.14;
    group.add(upPlank);

    const downPlank = new THREE.Mesh(plankGeo, plankMat);
    downPlank.position.set(meta.stairsDownPos.x, 0.88, 1.15);
    downPlank.rotation.z = -0.14;
    group.add(downPlank);

    const pitGeo = trackGeo(new THREE.PlaneGeometry(2.75, 6.45));
    pitGeo.rotateX(-Math.PI * 0.5);
    const pitMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x07090c }));
    const pitMesh = new THREE.Mesh(pitGeo, pitMat);
    pitMesh.position.set(meta.stairsDownPos.x, 0.03, -2.9);
    group.add(pitMesh);

    const treadGeo = trackGeo(new THREE.BoxGeometry(2.65, 1.0, 0.88));
    const downColors = [0x5a5f64, 0x3e4348, 0x272b2f, 0x16191c, 0x0c0e11];
    const downHeights = [0.18, 0.14, 0.1, 0.06, 0.03];
    for (let i = 0; i < downColors.length; i++) {
      const treadMat = trackMat(new THREE.MeshLambertMaterial({ color: downColors[i] }));
      const tread = new THREE.Mesh(treadGeo, treadMat);
      const h = downHeights[i];
      tread.scale.set(1, h, 1);
      tread.position.set(meta.stairsDownPos.x, h * 0.5 + 0.02, -0.1 - i * 0.95);
      group.add(tread);
    }

    // 7d. 3 Static Non-Combat NPCs (blocky character meshes matching player/enemy style)
    const npcShadowGeo = trackGeo(new THREE.CircleGeometry(0.54, 12));
    npcShadowGeo.rotateX(-Math.PI * 0.5);
    const npcShadowMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x0b0e10,
        transparent: true,
        opacity: 0.42,
        depthWrite: false
      })
    );
    const npcLegGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.72, 0.24));
    const npcTorsoGeo = trackGeo(new THREE.BoxGeometry(0.54, 0.68, 0.32));
    const npcShoulderGeo = trackGeo(new THREE.BoxGeometry(0.64, 0.16, 0.35));
    const npcHeadGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.32, 0.32));
    const npcHairGeo = trackGeo(new THREE.BoxGeometry(0.34, 0.14, 0.34));
    const npcArmGeo = trackGeo(new THREE.BoxGeometry(0.17, 0.54, 0.17));
    const npcSkinMat = trackMat(new THREE.MeshLambertMaterial({ color: toneHex(0xd8b69d) }));

    interface HubNpcRuntime {
      x: number;
      z: number;
      defaultYaw: number;
      currentYaw: number;
      root: THREE.Group;
      callouts: readonly string[];
      calloutCooldown: number;
      nextLineIdx: number;
      view: HubCalloutView;
    }

    const npcStates: HubNpcRuntime[] = [];
    const npcCalloutViews: HubCalloutView[] = [];

    for (let i = 0; i < meta.npcs.length; i++) {
      const spec = meta.npcs[i];
      const npcGroup = new THREE.Group();
      npcGroup.position.set(spec.x, 0, spec.z);
      npcGroup.rotation.y = spec.defaultYaw;

      const shadow = new THREE.Mesh(npcShadowGeo, npcShadowMat);
      shadow.position.y = 0.025;
      npcGroup.add(shadow);

      const pantsMat = trackMat(new THREE.MeshLambertMaterial({ color: toneHex(spec.pantsColor) }));
      const jacketMat = trackMat(new THREE.MeshLambertMaterial({ color: toneHex(spec.jacketColor) }));
      const shoulderColor = toneHex(
        new THREE.Color(spec.jacketColor).offsetHSL(0, 0, 0.07).getHex()
      );
      const shoulderMat = trackMat(new THREE.MeshLambertMaterial({ color: shoulderColor }));
      const hairMat = trackMat(new THREE.MeshLambertMaterial({ color: toneHex(spec.hairColor) }));

      const leftLeg = new THREE.Mesh(npcLegGeo, pantsMat);
      leftLeg.position.set(0.14, 0.36, 0);
      const rightLeg = new THREE.Mesh(npcLegGeo, pantsMat);
      rightLeg.position.set(-0.14, 0.36, 0);
      npcGroup.add(leftLeg, rightLeg);

      const torso = new THREE.Mesh(npcTorsoGeo, jacketMat);
      torso.position.y = 1.06;
      npcGroup.add(torso);

      const shoulderYoke = new THREE.Mesh(npcShoulderGeo, shoulderMat);
      shoulderYoke.position.set(0, 1.33, 0);
      npcGroup.add(shoulderYoke);

      const leftArm = new THREE.Mesh(npcArmGeo, jacketMat);
      leftArm.position.set(0.36, 1.03, 0);
      const rightArm = new THREE.Mesh(npcArmGeo, jacketMat);
      rightArm.position.set(-0.36, 1.03, 0);
      npcGroup.add(leftArm, rightArm);

      const head = new THREE.Mesh(npcHeadGeo, npcSkinMat);
      head.position.y = 1.58;
      npcGroup.add(head);

      const hair = new THREE.Mesh(npcHairGeo, hairMat);
      hair.position.set(0, 1.71, -0.02);
      npcGroup.add(hair);

      group.add(npcGroup);

      const view: HubCalloutView = {
        active: false,
        anchorX: spec.x,
        anchorY: 2.15,
        anchorZ: spec.z,
        text: '',
        age: 0,
        duration: 2.6
      };
      npcCalloutViews.push(view);
      npcStates.push({
        x: spec.x,
        z: spec.z,
        defaultYaw: spec.defaultYaw,
        currentYaw: spec.defaultYaw,
        root: npcGroup,
        callouts: spec.callouts,
        calloutCooldown: 1.5 + i * 1.6,
        nextLineIdx: 0,
        view
      });
    }

    const wrapHubAngle = (a: number): number => {
      while (a > Math.PI) a -= Math.PI * 2;
      while (a < -Math.PI) a += Math.PI * 2;
      return a;
    };

    let hubAnimPhase = 0;
    updateHub = (dt: number, playerX: number, playerZ: number): readonly HubCalloutView[] => {
      hubAnimPhase += dt;
      vaultBeaconMesh.rotation.y += dt * 1.4;
      vaultBeaconMesh.position.y = 1.62 + Math.sin(hubAnimPhase * 2.6) * 0.12;
      vaultRingMat.opacity = 0.34 + 0.12 * Math.sin(hubAnimPhase * 2.6);

      for (let i = 0; i < npcStates.length; i++) {
        const npc = npcStates[i];
        if (npc.view.active) {
          npc.view.age += dt;
          if (npc.view.age >= npc.view.duration) {
            npc.view.active = false;
          }
        }

        const dx = playerX - npc.x;
        const dz = playerZ - npc.z;
        const dist = Math.hypot(dx, dz);

        if (dist <= 5.6 && dist > 0.05) {
          const targetYaw = Math.atan2(dx, dz);
          const err = wrapHubAngle(targetYaw - npc.currentYaw);
          npc.currentYaw = wrapHubAngle(npc.currentYaw + err * Math.min(1, dt * 6.5));
        } else if (dist >= 6.4) {
          const err = wrapHubAngle(npc.defaultYaw - npc.currentYaw);
          npc.currentYaw = wrapHubAngle(npc.currentYaw + err * Math.min(1, dt * 2.4));
        }
        npc.root.rotation.y = npc.currentYaw;

        npc.calloutCooldown = Math.max(0, npc.calloutCooldown - dt);
        if (dist <= 4.6 && !npc.view.active && npc.calloutCooldown <= 0 && npc.callouts.length > 0) {
          npc.view.text = npc.callouts[npc.nextLineIdx % npc.callouts.length];
          npc.nextLineIdx++;
          npc.view.age = 0;
          npc.view.duration = 2.6;
          npc.view.active = true;
          npc.calloutCooldown = 6.5 + Math.random() * 4.5;
        }
      }

      return npcCalloutViews;
    };
  }

  const dispose = () => {
    groundTex.dispose();
    if (lampGlowTex) lampGlowTex.dispose();
    if (cautionTapeTex) cautionTapeTex.dispose();
    if (daylightStripTex) daylightStripTex.dispose();
    for (const g of disposableGeos) g.dispose();
    for (const m of disposableMats) m.dispose();
  };

  return {
    grid,
    group,
    spatialHash,
    groundTex,
    grassMesh,
    maxGrassCount,
    carStates,
    carChassisMesh,
    carGlassMesh,
    carHeadlightMesh,
    carBeamMesh,
    treeTrunkMesh,
    broadCanopyMesh,
    coniferCanopyMesh,
    treeStates,
    lastTreeHeightScale,
    updateGrassDensity,
    updateTrees,
    updateOccluders,
    getFadedTreeCount,
    getFadedOccluderCount,
    hitCar,
    hitProp,
    hitStructure,
    hitTree,
    damageStructuresInRadius,
    updateCars,
    updateHub,
    dispose
  };
}
