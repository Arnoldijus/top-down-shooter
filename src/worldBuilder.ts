import * as THREE from 'three';
import { bakeGroundTexture, getMaterialTextureSet } from './textures';
import { SpatialHash } from './spatialHash';
import {
  CarPlacement,
  EnemyCanopyTarget,
  GameSettings,
  PropArchetype,
  PropPlacement,
  TreePlacement,
  WallSegment,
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
    dirZ: number
  ) => { brokeHeadlights: boolean };
  hitProp: (
    propIdx: number,
    damage: number
  ) => { kind: 'wood' | 'plastic' | 'metal' | 'concrete'; destroyed: boolean };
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
    wallMesh.setColorAt(0, tempColor.setHex(0x626769));
  } else {
    for (let i = 0; i < boxWallSegs.length; i++) {
      const w = boxWallSegs[i];
      dummy.position.set(w.x, (w.yOffset ?? 0) + w.h * 0.5, w.z);
      dummy.rotation.set(0, -w.yaw, 0);
      dummy.scale.set(w.w, w.h, w.d);
      dummy.updateMatrix();
      wallMesh.setMatrixAt(i, dummy.matrix);
      wallMesh.setColorAt(i, tempColor.setHex(w.colorHex));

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
  group.add(wallMesh);

  // 2b. Town Hall Portico Columns (Instanced + Occlusion Fading)
  const colMesh = new THREE.InstancedMesh(colGeo, colMat, Math.max(1, colSegs.length));
  colMesh.frustumCulled = false;
  if (colSegs.length === 0) {
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    colMesh.setMatrixAt(0, dummy.matrix);
    colMesh.setColorAt(0, tempColor.setHex(0xd8dce0));
  } else {
    for (let i = 0; i < colSegs.length; i++) {
      const c = colSegs[i];
      dummy.position.set(c.x, (c.yOffset ?? 0) + c.h * 0.5, c.z);
      dummy.rotation.set(0, -c.yaw, 0);
      dummy.scale.set(c.w, c.h, c.d);
      dummy.updateMatrix();
      colMesh.setMatrixAt(i, dummy.matrix);
      colMesh.setColorAt(i, tempColor.setHex(c.colorHex));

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
  group.add(colMesh);

  // 2c. Central Low Stone Fountain
  for (const f of fountainSegs) {
    const r = f.w * 0.5;
    const basinGeo = trackGeo(new THREE.CylinderGeometry(r, r * 1.04, f.h, 12));
    const basinMat = trackMat(new THREE.MeshLambertMaterial({ map: texSet.concrete, color: f.colorHex }));
    const basinMesh = new THREE.Mesh(basinGeo, basinMat);
    basinMesh.position.set(f.x, f.h * 0.5, f.z);
    group.add(basinMesh);

    const waterGeo = trackGeo(new THREE.CylinderGeometry(r * 0.84, r * 0.84, 0.08, 12));
    const waterMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x3b5866 }));
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.set(f.x, f.h - 0.12, f.z);
    group.add(waterMesh);

    const pedGeo = trackGeo(new THREE.CylinderGeometry(r * 0.24, r * 0.34, 1.25, 8));
    const pedMesh = new THREE.Mesh(pedGeo, basinMat);
    pedMesh.position.set(f.x, 0.62, f.z);
    group.add(pedMesh);
  }

  // 2d. Wooden/Stone Benches
  if (benchSegs.length > 0) {
    const benchMat = trackMat(new THREE.MeshLambertMaterial({ map: texSet.woodCrate, color: 0xffffff }));
    const benchMesh = new THREE.InstancedMesh(wallGeo, benchMat, benchSegs.length * 2);
    benchMesh.frustumCulled = false;
    let bi = 0;
    for (const b of benchSegs) {
      // Seat plank
      dummy.position.set(b.x, 0.44, b.z);
      dummy.rotation.set(0, -b.yaw, 0);
      dummy.scale.set(b.w, 0.14, b.d * 0.72);
      dummy.updateMatrix();
      benchMesh.setMatrixAt(bi, dummy.matrix);
      benchMesh.setColorAt(bi, tempColor.setHex(b.colorHex));
      bi++;

      // Stone base block
      dummy.position.set(b.x, 0.2, b.z);
      dummy.rotation.set(0, -b.yaw, 0);
      dummy.scale.set(b.w * 0.82, 0.38, b.d * 0.55);
      dummy.updateMatrix();
      benchMesh.setMatrixAt(bi, dummy.matrix);
      benchMesh.setColorAt(bi, tempColor.setHex(0x8a8f94));
      bi++;
    }
    benchMesh.instanceMatrix.needsUpdate = true;
    if (benchMesh.instanceColor) benchMesh.instanceColor.needsUpdate = true;
    group.add(benchMesh);
  }

  // 2e. Period Streetlamps (slender dark-iron posts + warm muted lantern heads)
  if (lampSegs.length > 0) {
    const poleGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.13, 1, 6));
    const poleMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x2a3036 }));
    const poleMesh = new THREE.InstancedMesh(poleGeo, poleMat, lampSegs.length);
    poleMesh.frustumCulled = false;

    const bulbGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.42, 0.32));
    const bulbMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf4dca4 }));
    const bulbMesh = new THREE.InstancedMesh(bulbGeo, bulbMat, lampSegs.length);
    bulbMesh.frustumCulled = false;

    for (let i = 0; i < lampSegs.length; i++) {
      const lp = lampSegs[i];
      dummy.position.set(lp.x, lp.h * 0.5, lp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, lp.h, 1);
      dummy.updateMatrix();
      poleMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(lp.x, lp.h + 0.18, lp.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bulbMesh.setMatrixAt(i, dummy.matrix);
    }
    poleMesh.instanceMatrix.needsUpdate = true;
    bulbMesh.instanceMatrix.needsUpdate = true;
    group.add(poleMesh, bulbMesh);
  }

  // Occluder Fade Proxy Pool (reusable lightweight transparent proxies for blocking walls/columns)
  const occluderProxies: OccluderFadeProxy[] = [];
  const OCCLUDER_PROXY_COUNT = 12;
  for (let p = 0; p < OCCLUDER_PROXY_COUNT; p++) {
    const mat = trackMat(
      new THREE.MeshLambertMaterial({
        map: texSet.concrete,
        color: 0xd0d4d8,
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
      proxy.mat.color.setHex(os.seg.colorHex);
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
      mesh.setColorAt(idx, tempColor.setHex(p.colorHex));
      indices.push(idx);
      idx++;

      if (p.stackedTop) {
        const topH = p.h * 0.72;
        dummy.position.set(p.x + 0.04, p.h + topH * 0.5, p.z - 0.03);
        dummy.rotation.set(0, -p.yaw + 0.24, 0);
        dummy.scale.set(p.w * 0.72, topH, p.d * 0.72);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);
        mesh.setColorAt(idx, tempColor.setHex(p.colorHex).offsetHSL(0, 0, -0.04));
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
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
  };

  buildBoxPropBatch(propsByArch.wood_crate, texSet.woodCrate, 'wood', 1550, true);
  buildBoxPropBatch(propsByArch.pallet, texSet.woodCrate, 'wood', 1350, true);
  buildBoxPropBatch(propsByArch.mil_case, texSet.metalCase, 'metal', 9999, false);
  buildBoxPropBatch(propsByArch.plastic_bin, texSet.plasticBin, 'plastic', 1480, true);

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
      drumMesh.setColorAt(di, tempColor.setHex(d.colorHex));
      indices.push(di);
      di++;
      if (d.stackedTop) {
        dummy.position.set(d.x + 0.54, d.h * 0.44, d.z + 0.32);
        dummy.rotation.set(0, -d.yaw + 0.6, 0);
        dummy.scale.set(0.92, d.h * 0.88, 0.92);
        dummy.updateMatrix();
        drumMesh.setMatrixAt(di, dummy.matrix);
        drumMesh.setColorAt(di, tempColor.setHex(d.colorHex).offsetHSL(0.02, 0, -0.05));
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
    jerseyMesh.instanceMatrix.needsUpdate = true;
    if (jerseyMesh.instanceColor) jerseyMesh.instanceColor.needsUpdate = true;
    group.add(jerseyMesh);
  }

  // 4. Vehicles (~80% headlights OFF; ~20% ON with soft alpha-gradient cones)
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
      color: 0xf4e8be,
      transparent: true,
      opacity: 0.22,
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
      carChassisMesh.setColorAt(cIdx0, tempColor.setHex(car.colorHex));
      carChassisMesh.setColorAt(cIdx1, tempColor.setHex(car.colorHex).offsetHSL(0, 0, 0.02));
      carGlassMesh.setMatrixAt(i, mGlass);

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

      carStates.push({
        placement: car,
        hp: 100,
        headlightsBroken: !car.headlightsOn,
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
    treeTrunkMesh.setColorAt(0, tempColor.setHex(0x4c4036));
  }
  if (totalBroadCanopies === 0) {
    broadCanopyMesh.setMatrixAt(0, hiddenMat);
    broadCanopyMesh.setColorAt(0, tempColor.setHex(0x3d4d37));
  }
  if (totalConiferCanopies === 0) {
    coniferCanopyMesh.setMatrixAt(0, hiddenMat);
    coniferCanopyMesh.setColorAt(0, tempColor.setHex(0x35463a));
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
      treeTrunkMesh.setColorAt(trunkCursor, tempColor.setHex(t.barkColor));
      trunkCursor++;
    }
    for (let j = 0; j < item.canopies.length; j++) {
      if (item.kind === 'conifer') {
        canopyMeshIndices.push(coniferCursor);
        coniferCanopyMesh.setColorAt(
          coniferCursor,
          tempColor.setHex(t.canopyColor).offsetHSL(0, 0, j * 0.015)
        );
        coniferCursor++;
      } else {
        canopyMeshIndices.push(broadCursor);
        broadCanopyMesh.setColorAt(
          broadCursor,
          tempColor.setHex(t.canopyColor).offsetHSL(0, 0, (j % 2 === 0 ? 1 : -1) * 0.02)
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
  group.add(treeTrunkMesh, broadCanopyMesh, coniferCanopyMesh);

  const canopyProxies: CanopyFadeProxy[] = [];
  const MAX_CANOPY_PROXIES = 8;
  for (let p = 0; p < MAX_CANOPY_PROXIES; p++) {
    const pGroup = new THREE.Group();
    pGroup.visible = false;
    const bMat = trackMat(
      new THREE.MeshLambertMaterial({
        map: texSet.foliage,
        color: 0x4b5b3e,
        transparent: true,
        opacity: 0.25,
        depthWrite: false
      })
    );
    const cMat = trackMat(
      new THREE.MeshLambertMaterial({
        map: texSet.foliage,
        color: 0x35463a,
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

  const hitTree = (treeIdx: number, dirX: number, dirZ: number) => {
    const ts = treeStates[treeIdx];
    if (!ts) return;
    ts.swayTimer = 0.34;
    ts.swayDirX = dirX;
    ts.swayDirZ = dirZ;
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
    if (ps.hp <= 0) {
      ps.destroyed = true;
      if (ps.mesh) {
        for (const instIdx of ps.instanceIndices) {
          ps.mesh.setMatrixAt(instIdx, hiddenMat);
        }
        ps.mesh.instanceMatrix.needsUpdate = true;
      }
      // Disable corresponding collider in grid.colliders
      for (let i = 0; i < grid.colliders.length; i++) {
        const c = grid.colliders[i];
        if (c.kind === 'prop' && c.refIndex === propIdx) {
          c.disabled = true;
        }
      }
      return { kind: ps.materialKind, destroyed: true };
    }
    return { kind: ps.materialKind, destroyed: false };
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
      const fwdX = Math.cos(cs.placement.yaw);
      const fwdZ = Math.sin(cs.placement.yaw);
      const relFwd = (hitX - cs.placement.x) * fwdX + (hitZ - cs.placement.z) * fwdZ;
      if (relFwd > 0.15 || cs.hp <= 50) {
        cs.headlightsBroken = true;
        brokeHeadlights = true;
        for (const hi of cs.headlightIndices) carHeadlightMesh.setMatrixAt(hi, hiddenMat);
        for (const bi of cs.beamIndices) carBeamMesh.setMatrixAt(bi, hiddenMat);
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
    updateOccluders,
    getFadedTreeCount,
    getFadedOccluderCount,
    hitCar,
    hitProp,
    hitTree,
    updateCars,
    dispose
  };
}
