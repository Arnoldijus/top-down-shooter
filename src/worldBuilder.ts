import * as THREE from 'three';
import { bakeGroundTexture, getMaterialTextureSet } from './textures';
import { SpatialHash } from './spatialHash';
import {
  CarPlacement,
  EnemyCanopyTarget,
  GameSettings,
  PropArchetype,
  TreePlacement,
  WorldGrid
} from './types';

export interface CarRuntimeState {
  placement: CarPlacement;
  hp: number;
  headlightsBroken: boolean;
  smoking: boolean;
  smokeAccum: number;
  wobbleTimer: number;
  wobbleDirX: number;
  wobbleDirZ: number;
  chassisIndices: number[];
  glassIndices: number[];
  headlightIndices: number[];
  beamIndices: number[];
  baseChassisMatrices: THREE.Matrix4[];
  baseGlassMatrices: THREE.Matrix4[];
  baseHeadlightMatrices: THREE.Matrix4[];
  baseBeamMatrices: THREE.Matrix4[];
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
  getFadedTreeCount: () => number;
  hitCar: (
    carIdx: number,
    hitX: number,
    hitZ: number,
    dirX: number,
    dirZ: number
  ) => { brokeHeadlights: boolean };
  hitTree: (treeIdx: number, dirX: number, dirZ: number) => void;
  updateCars: (
    dt: number,
    emitSmoke: (x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, color: number) => void
  ) => void;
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
  // 1x1x1 normalized trapezoidal concrete Jersey barrier profile extruded along X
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
  const groundGeo = trackGeo(new THREE.PlaneGeometry(grid.worldSize, grid.worldSize));
  const groundMat = trackMat(new THREE.MeshLambertMaterial({ map: groundTex }));
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.rotation.x = -Math.PI * 0.5;
  groundMesh.position.y = 0;
  groundMesh.receiveShadow = false;
  group.add(groundMesh);

  const dummy = new THREE.Object3D();
  const tempColor = new THREE.Color();

  // 2. Walls, Planters, and Rubble Mounds
  const wallGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const wallMat = trackMat(
    new THREE.MeshLambertMaterial({ map: texSet.concrete, color: 0xffffff })
  );
  const wallCount = Math.max(1, grid.walls.length);
  const wallMesh = new THREE.InstancedMesh(wallGeo, wallMat, wallCount);
  wallMesh.frustumCulled = false;

  if (grid.walls.length === 0) {
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    wallMesh.setMatrixAt(0, dummy.matrix);
    wallMesh.setColorAt(0, tempColor.setHex(0x626769));
  } else {
    for (let i = 0; i < grid.walls.length; i++) {
      const w = grid.walls[i];
      dummy.position.set(w.x, w.h * 0.5, w.z);
      dummy.rotation.set(0, -w.yaw, 0);
      dummy.scale.set(w.w, w.h, w.d);
      dummy.updateMatrix();
      wallMesh.setMatrixAt(i, dummy.matrix);
      wallMesh.setColorAt(i, tempColor.setHex(w.colorHex));
    }
  }
  wallMesh.instanceMatrix.needsUpdate = true;
  if (wallMesh.instanceColor) wallMesh.instanceColor.needsUpdate = true;
  group.add(wallMesh);

  // 3. Crates & Urban Props (5 modular archetypes across instanced batches)
  const propsByArch: Record<PropArchetype, typeof grid.props> = {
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
    items: typeof grid.props,
    tex: THREE.CanvasTexture
  ) => {
    if (items.length === 0) return;
    let totalBoxes = 0;
    for (const p of items) totalBoxes += p.stackedTop ? 2 : 1;
    const mat = trackMat(new THREE.MeshLambertMaterial({ map: tex, color: 0xffffff }));
    const mesh = new THREE.InstancedMesh(wallGeo, mat, totalBoxes);
    mesh.frustumCulled = false;
    let idx = 0;
    for (const p of items) {
      dummy.position.set(p.x, p.h * 0.5, p.z);
      dummy.rotation.set(0, -p.yaw, 0);
      dummy.scale.set(p.w, p.h, p.d);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      mesh.setColorAt(idx, tempColor.setHex(p.colorHex));
      idx++;

      if (p.stackedTop) {
        const topH = p.h * 0.72;
        dummy.position.set(p.x + 0.04, p.h + topH * 0.5, p.z - 0.03);
        dummy.rotation.set(0, -p.yaw + 0.24, 0);
        dummy.scale.set(p.w * 0.72, topH, p.d * 0.72);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);
        mesh.setColorAt(idx, tempColor.setHex(p.colorHex).offsetHSL(0, 0, -0.04));
        idx++;
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
  };

  buildBoxPropBatch(propsByArch.wood_crate, texSet.woodCrate);
  buildBoxPropBatch(propsByArch.pallet, texSet.woodCrate);
  buildBoxPropBatch(propsByArch.mil_case, texSet.metalCase);
  buildBoxPropBatch(propsByArch.plastic_bin, texSet.plasticBin);

  // Drums & Jersey Barriers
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
      dummy.position.set(d.x, d.h * 0.5, d.z);
      dummy.rotation.set(0, -d.yaw, 0);
      dummy.scale.set(1, d.h, 1);
      dummy.updateMatrix();
      drumMesh.setMatrixAt(di, dummy.matrix);
      drumMesh.setColorAt(di, tempColor.setHex(d.colorHex));
      di++;
      if (d.stackedTop) {
        dummy.position.set(d.x + 0.54, d.h * 0.44, d.z + 0.32);
        dummy.rotation.set(0, -d.yaw + 0.6, 0);
        dummy.scale.set(0.92, d.h * 0.88, 0.92);
        dummy.updateMatrix();
        drumMesh.setMatrixAt(di, dummy.matrix);
        drumMesh.setColorAt(di, tempColor.setHex(d.colorHex).offsetHSL(0.02, 0, -0.05));
        di++;
      }
    }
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
      jerseyMesh.setColorAt(i, tempColor.setHex(b.colorHex));
    }
    jerseyMesh.instanceMatrix.needsUpdate = true;
    if (jerseyMesh.instanceColor) jerseyMesh.instanceColor.needsUpdate = true;
    group.add(jerseyMesh);
  }

  // 4. Vehicles (4 Archetypes: Sedan, Hatchback, Van, Pickup) with Working Headlights
  const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.24, 10));
  wheelGeo.rotateX(Math.PI * 0.5);
  const wheelMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x1d2023 }));

  const chassisMat = trackMat(
    new THREE.MeshLambertMaterial({ map: texSet.carPaint, color: 0xffffff })
  );
  const glassMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x222c34 }));
  const headlightMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfff0be }));
  const beamGeo = trackGeo(new THREE.BufferGeometry());
  beamGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0.04, -0.18, 0, 0.04, 0.18, 4.4, 0.04, -1.25, 4.4, 0.04, 1.25], 3)
  );
  beamGeo.setIndex([0, 2, 1, 1, 2, 3]);
  beamGeo.computeVertexNormals();
  const beamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xd9cb94,
      transparent: true,
      opacity: 0.13,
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

  if (grid.cars.length === 0) {
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    carChassisMesh.setMatrixAt(0, dummy.matrix);
    carChassisMesh.setMatrixAt(1, dummy.matrix);
    carGlassMesh.setMatrixAt(0, dummy.matrix);
    for (let w = 0; w < 4; w++) carWheelMesh.setMatrixAt(w, dummy.matrix);
    carHeadlightMesh.setMatrixAt(0, dummy.matrix);
    carHeadlightMesh.setMatrixAt(1, dummy.matrix);
    carBeamMesh.setMatrixAt(0, dummy.matrix);
    carBeamMesh.setMatrixAt(1, dummy.matrix);
    carChassisMesh.setColorAt(0, tempColor.setHex(0x555555));
    carChassisMesh.setColorAt(1, tempColor.setHex(0x555555));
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
        // Pickup truck: front cab + low rear cargo bed
        mHull0 = makeWorldMat(0, 0.58, 0, L, 0.68, W);
        mHull1 = makeWorldMat(0.35, 1.18, 0, L * 0.38, 0.58, W * 0.9);
        mGlass = makeWorldMat(0.35, 1.16, 0, L * 0.4, 0.42, W * 0.92);
      }

      carChassisMesh.setMatrixAt(cIdx0, mHull0);
      carChassisMesh.setMatrixAt(cIdx1, mHull1);
      carChassisMesh.setColorAt(cIdx0, tempColor.setHex(car.colorHex));
      carChassisMesh.setColorAt(cIdx1, tempColor.setHex(car.colorHex).offsetHSL(0, 0, 0.02));
      carGlassMesh.setMatrixAt(i, mGlass);

      // 4 wheels
      const wheelOffsets = [
        [car.halfL * 0.62, 0.32, car.halfW - 0.05],
        [car.halfL * 0.62, 0.32, -car.halfW + 0.05],
        [-car.halfL * 0.62, 0.32, car.halfW - 0.05],
        [-car.halfL * 0.62, 0.32, -car.halfW + 0.05]
      ];
      for (let w = 0; w < 4; w++) {
        const [wx, wy, wz] = wheelOffsets[w];
        const mW = makeWorldMat(wx, wy, wz, 1, 1, 1);
        carWheelMesh.setMatrixAt(i * 4 + w, mW);
      }

      // 2 working headlights + ground light beams
      const hl0 = makeWorldMat(car.halfL + 0.02, 0.56, car.halfW * 0.62, 0.08, 0.16, 0.24);
      const hl1 = makeWorldMat(car.halfL + 0.02, 0.56, -car.halfW * 0.62, 0.08, 0.16, 0.24);
      const bm0 = makeWorldMat(car.halfL + 0.05, 0.02, car.halfW * 0.62, 1, 1, 1);
      const bm1 = makeWorldMat(car.halfL + 0.05, 0.02, -car.halfW * 0.62, 1, 1, 1);

      carHeadlightMesh.setMatrixAt(cIdx0, hl0);
      carHeadlightMesh.setMatrixAt(cIdx1, hl1);
      carBeamMesh.setMatrixAt(cIdx0, bm0);
      carBeamMesh.setMatrixAt(cIdx1, bm1);

      carStates.push({
        placement: car,
        hp: 100,
        headlightsBroken: false,
        smoking: false,
        smokeAccum: 0,
        wobbleTimer: 0,
        wobbleDirX: 0,
        wobbleDirZ: 0,
        chassisIndices: [cIdx0, cIdx1],
        glassIndices: [i],
        headlightIndices: [cIdx0, cIdx1],
        beamIndices: [cIdx0, cIdx1],
        baseChassisMatrices: [mHull0, mHull1],
        baseGlassMatrices: [mGlass],
        baseHeadlightMatrices: [hl0, hl1],
        baseBeamMatrices: [bm0, bm1]
      });
    }
  }
  carChassisMesh.instanceMatrix.needsUpdate = true;
  if (carChassisMesh.instanceColor) carChassisMesh.instanceColor.needsUpdate = true;
  carGlassMesh.instanceMatrix.needsUpdate = true;
  carWheelMesh.instanceMatrix.needsUpdate = true;
  carHeadlightMesh.instanceMatrix.needsUpdate = true;
  carBeamMesh.instanceMatrix.needsUpdate = true;
  group.add(carChassisMesh, carGlassMesh, carWheelMesh, carHeadlightMesh, carBeamMesh);

  // 5. Tall Trees (4 Modular Archetypes, 20+ Visual Variants, Canopy Occlusion Fade)
  const treeStates: TreeRuntimeState[] = [];
  let totalTrunks = 0;
  let totalBroadCanopies = 0;
  let totalConiferCanopies = 0;

  // Deterministic per-tree part builder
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

    if (t.archetype === 'dead') {
      trunks.push({ ox: 0, oy: h * 0.45, oz: 0, rx: 0.05, ry: t.yaw, rz: -0.04, sx: r * 0.92, sy: h * 0.9, sz: r * 0.92 });
      for (let b = 0; b < 3; b++) {
        const ang = t.yaw + b * 2.1;
        const bh = h * 0.34;
        trunks.push({
          ox: Math.cos(ang) * 0.45,
          oy: h * (0.56 + b * 0.1),
          oz: Math.sin(ang) * 0.45,
          rx: Math.sin(ang) * 0.65,
          ry: ang,
          rz: -Math.cos(ang) * 0.65,
          sx: r * 0.42,
          sy: bh,
          sz: r * 0.42
        });
      }
      // Sparse dead twig clusters
      canopies.push({
        ox: Math.cos(t.yaw) * 0.7,
        oy: h * 0.78,
        oz: Math.sin(t.yaw) * 0.7,
        sx: cr * 0.48,
        sy: cr * 0.32,
        sz: cr * 0.48,
        rotY: t.yaw
      });
      canopies.push({
        ox: -Math.cos(t.yaw) * 0.5,
        oy: h * 0.88,
        oz: -Math.sin(t.yaw) * 0.5,
        sx: cr * 0.4,
        sy: cr * 0.28,
        sz: cr * 0.4,
        rotY: t.yaw + 1.1
      });
      return { trunks, canopies, kind: 'broadleaf' as const };
    }

    // Broadleaf tall urban / woodland tree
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
        sy: h * 0.3,
        sz: r * 0.55
      });
    }
    canopies.push({ ox: 0, oy: h * 0.84, oz: 0, sx: cr * 1.05, sy: cr * 0.78, sz: cr * 1.05, rotY: t.yaw });
    for (let p = 0; p < 3; p++) {
      const ang = t.yaw + p * 2.09;
      canopies.push({
        ox: Math.cos(ang) * cr * 0.56,
        oy: h * (0.72 + (p % 2) * 0.08),
        oz: Math.sin(ang) * cr * 0.56,
        sx: cr * 0.76,
        sy: cr * 0.64,
        sz: cr * 0.76,
        rotY: ang
      });
    }
    return { trunks, canopies, kind: 'broadleaf' as const };
  };

  const preSpecs = grid.trees.map((t) => buildTreeSpecs(t));
  for (const sp of preSpecs) {
    totalTrunks += sp.trunks.length;
    if (sp.kind === 'conifer') totalConiferCanopies += sp.canopies.length;
    else totalBroadCanopies += sp.canopies.length;
  }

  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.66, 1.0, 1.0, 7));
  const trunkMat = trackMat(new THREE.MeshLambertMaterial({ map: texSet.bark, color: 0xffffff }));
  const treeTrunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, totalTrunks));
  treeTrunkMesh.frustumCulled = false;

  const broadGeo = trackGeo(new THREE.IcosahedronGeometry(1.0, 0));
  const broadMat = trackMat(new THREE.MeshLambertMaterial({ map: texSet.foliage, color: 0xffffff }));
  const broadCanopyMesh = new THREE.InstancedMesh(
    broadGeo,
    broadMat,
    Math.max(1, totalBroadCanopies)
  );
  broadCanopyMesh.frustumCulled = false;

  const coniferGeo = trackGeo(new THREE.ConeGeometry(1.0, 1.0, 6));
  const coniferMat = trackMat(new THREE.MeshLambertMaterial({ map: texSet.foliage, color: 0xffffff }));
  const coniferCanopyMesh = new THREE.InstancedMesh(
    coniferGeo,
    coniferMat,
    Math.max(1, totalConiferCanopies)
  );
  coniferCanopyMesh.frustumCulled = false;

  let trunkCursor = 0;
  let broadCursor = 0;
  let coniferCursor = 0;

  for (let i = 0; i < grid.trees.length; i++) {
    const t = grid.trees[i];
    const sp = preSpecs[i];
    const trunkMeshIndices: number[] = [];
    const canopyMeshIndices: number[] = [];

    for (let ti = 0; ti < sp.trunks.length; ti++) {
      trunkMeshIndices.push(trunkCursor);
      treeTrunkMesh.setColorAt(trunkCursor, tempColor.setHex(t.barkColor));
      trunkCursor++;
    }
    for (const cp of sp.canopies) {
      void cp;
      if (sp.kind === 'conifer') {
        canopyMeshIndices.push(coniferCursor);
        coniferCanopyMesh.setColorAt(coniferCursor, tempColor.setHex(t.canopyColor));
        coniferCursor++;
      } else {
        canopyMeshIndices.push(broadCursor);
        broadCanopyMesh.setColorAt(broadCursor, tempColor.setHex(t.canopyColor));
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
      trunkSpecs: sp.trunks,
      canopyKind: sp.kind,
      canopyMeshIndices,
      canopySpecs: sp.canopies
    });

    spatialHash.insertCanopy(t.id, t.x, t.z, t.canopyRadius * t.canopyFullness + 0.5);
  }

  if (totalTrunks === 0) {
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    treeTrunkMesh.setMatrixAt(0, dummy.matrix);
    treeTrunkMesh.setColorAt(0, tempColor.setHex(0x4c4036));
  }
  if (totalBroadCanopies === 0) {
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    broadCanopyMesh.setMatrixAt(0, dummy.matrix);
    broadCanopyMesh.setColorAt(0, tempColor.setHex(0x3d4d37));
  }
  if (totalConiferCanopies === 0) {
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    coniferCanopyMesh.setMatrixAt(0, dummy.matrix);
    coniferCanopyMesh.setColorAt(0, tempColor.setHex(0x35463a));
  }
  if (treeTrunkMesh.instanceColor) treeTrunkMesh.instanceColor.needsUpdate = true;
  if (broadCanopyMesh.instanceColor) broadCanopyMesh.instanceColor.needsUpdate = true;
  if (coniferCanopyMesh.instanceColor) coniferCanopyMesh.instanceColor.needsUpdate = true;

  group.add(treeTrunkMesh, broadCanopyMesh, coniferCanopyMesh);

  // Pre-allocated transparent Canopy Occlusion Fade proxy pool (active for overlapping player/enemy trees)
  const canopyProxies: CanopyFadeProxy[] = [];
  for (let p = 0; p < 24; p++) {
    const pGroup = new THREE.Group();
    pGroup.visible = false;
    const bMat = trackMat(
      new THREE.MeshLambertMaterial({
        map: texSet.foliage,
        color: 0xffffff,
        transparent: true,
        depthWrite: false,
        opacity: 1
      })
    );
    const cMat = trackMat(
      new THREE.MeshLambertMaterial({
        map: texSet.foliage,
        color: 0xffffff,
        transparent: true,
        depthWrite: false,
        opacity: 1
      })
    );
    const broadParts: THREE.Mesh[] = [];
    const coniferParts: THREE.Mesh[] = [];
    for (let k = 0; k < 4; k++) {
      const bm = new THREE.Mesh(broadGeo, bMat);
      bm.visible = false;
      pGroup.add(bm);
      broadParts.push(bm);

      const cm = new THREE.Mesh(coniferGeo, cMat);
      cm.visible = false;
      pGroup.add(cm);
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
        dummy.position.set(t.x, -50, t.z);
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        targetInstMesh.setMatrixAt(ts.canopyMeshIndices[j], dummy.matrix);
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
      mat.color.setHex(t.canopyColor);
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

  // 6. Instanced Grass Tufts (Strictly on DIRT)
  const maxGrassCount = Math.max(1, grid.grass.length);
  const grassGeo = trackGeo(createGrassTuftGeometry());
  const grassMat = trackMat(
    new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide })
  );
  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, maxGrassCount);
  grassMesh.frustumCulled = false;

  if (grid.grass.length === 0) {
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(0, dummy.matrix);
    grassMesh.setColorAt(0, tempColor.setHex(0x4b5c3e));
  } else {
    for (let i = 0; i < grid.grass.length; i++) {
      const g = grid.grass[i];
      dummy.position.set(g.x, 0.01, g.z);
      dummy.rotation.set(0, g.yaw, 0);
      dummy.scale.set(g.scale, g.scale, g.scale);
      dummy.updateMatrix();
      grassMesh.setMatrixAt(i, dummy.matrix);
      grassMesh.setColorAt(i, tempColor.setHex(g.colorHex));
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
    // Check player footprint, camera-to-player sightline corridor, and aim reticle footprint
    spatialHash.queryCanopies(playerX, playerZ, 1.4, overlapIds);
    spatialHash.queryCanopies(playerX + camDirX * 3.0, playerZ + camDirZ * 3.0, 2.2, overlapIds);
    spatialHash.queryCanopies(playerX + camDirX * 6.0, playerZ + camDirZ * 6.0, 2.4, overlapIds);
    spatialHash.queryCanopies(reticleX, reticleZ, 1.25, overlapIds);

    // Also fade canopies overlapping alerted, aiming, or firing enemies within combat range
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

    // Update any swaying trees hit by gunfire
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

  const getFadedTreeCount = () => {
    let count = 0;
    for (const id of activeFadingSet) {
      const ts = treeStates[id];
      if (ts && ts.fadeOpacity < 0.9) count++;
    }
    return count;
  };

  const hitTree = (treeIdx: number, dirX: number, dirZ: number) => {
    const ts = treeStates[treeIdx];
    if (!ts) return;
    ts.swayTimer = 0.34;
    ts.swayDirX = dirX;
    ts.swayDirZ = dirZ;
  };

  const hitCar = (
    carIdx: number,
    hitX: number,
    hitZ: number,
    dirX: number,
    dirZ: number
  ): { brokeHeadlights: boolean } => {
    const cs = carStates[carIdx];
    if (!cs) return { brokeHeadlights: false };
    cs.hp = Math.max(0, cs.hp - 25);
    cs.wobbleTimer = 0.28;
    cs.wobbleDirX = dirX;
    cs.wobbleDirZ = dirZ;
    if (cs.hp <= 55) {
      cs.smoking = true;
    }

    let brokeHeadlights = false;
    if (!cs.headlightsBroken) {
      // Check if bullet impacted near front half of vehicle
      const fwdX = Math.cos(cs.placement.yaw);
      const fwdZ = Math.sin(cs.placement.yaw);
      const relFwd = (hitX - cs.placement.x) * fwdX + (hitZ - cs.placement.z) * fwdZ;
      if (relFwd > 0.15 || cs.hp <= 50) {
        cs.headlightsBroken = true;
        brokeHeadlights = true;
        dummy.position.set(0, -50, 0);
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        for (const hi of cs.headlightIndices) carHeadlightMesh.setMatrixAt(hi, dummy.matrix);
        for (const bi of cs.beamIndices) carBeamMesh.setMatrixAt(bi, dummy.matrix);
        carHeadlightMesh.instanceMatrix.needsUpdate = true;
        carBeamMesh.instanceMatrix.needsUpdate = true;
      }
    }
    return { brokeHeadlights };
  };

  const tempMat = new THREE.Matrix4();
  const offsetMat = new THREE.Matrix4();

  const updateCars = (
    dt: number,
    emitSmoke: (x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, color: number) => void
  ) => {
    let chassisDirty = false;
    for (let i = 0; i < carStates.length; i++) {
      const cs = carStates[i];
      if (cs.wobbleTimer > 0) {
        cs.wobbleTimer = Math.max(0, cs.wobbleTimer - dt);
        const w = Math.sin(cs.wobbleTimer * 36) * cs.wobbleTimer * 0.14;
        offsetMat.makeRotationFromEuler(
          new THREE.Euler(cs.wobbleDirZ * w, 0, -cs.wobbleDirX * w)
        );
        for (let k = 0; k < cs.chassisIndices.length; k++) {
          tempMat.multiplyMatrices(cs.baseChassisMatrices[k], offsetMat);
          carChassisMesh.setMatrixAt(cs.chassisIndices[k], tempMat);
        }
        carGlassMesh.setMatrixAt(
          cs.glassIndices[0],
          tempMat.multiplyMatrices(cs.baseGlassMatrices[0], offsetMat)
        );
        chassisDirty = true;
      }
      if (cs.smoking) {
        cs.smokeAccum += dt;
        if (cs.smokeAccum >= 0.14) {
          cs.smokeAccum = 0;
          const fwdX = Math.cos(cs.placement.yaw);
          const fwdZ = Math.sin(cs.placement.yaw);
          const hoodX = cs.placement.x + fwdX * (cs.placement.halfL * 0.68);
          const hoodZ = cs.placement.z + fwdZ * (cs.placement.halfL * 0.68);
          emitSmoke(
            hoodX + (Math.random() - 0.5) * 0.35,
            0.96,
            hoodZ + (Math.random() - 0.5) * 0.35,
            (Math.random() - 0.5) * 0.45,
            1.15 + Math.random() * 0.55,
            (Math.random() - 0.5) * 0.45,
            0.42 + Math.random() * 0.25,
            0x363b40
          );
        }
      }
    }
    if (chassisDirty) {
      carChassisMesh.instanceMatrix.needsUpdate = true;
      carGlassMesh.instanceMatrix.needsUpdate = true;
    }
  };

  const dispose = () => {
    groundTex.dispose();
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
    getFadedTreeCount,
    hitCar,
    hitTree,
    updateCars,
    dispose
  };
}
