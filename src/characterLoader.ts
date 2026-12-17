import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';

export type AnimName =
  | 'idle'
  | 'runForward'
  | 'runBackward'
  | 'strafeLeft'
  | 'strafeRight';

export interface LoadedCharacter {
  model: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Record<AnimName, THREE.AnimationAction>;
  weaponMount: THREE.Group | null;
  updateLocomotion: (localForward: number, localRight: number, dt: number) => void;
}

const BASE_PATH = '/models/';

const ANIM_FILES: Record<AnimName, string> = {
  idle: `${BASE_PATH}Rifle_Aiming_Idle.fbx`,
  runForward: `${BASE_PATH}Rifle_Run.fbx`,
  runBackward: `${BASE_PATH}Run_Backward.fbx`,
  strafeLeft: `${BASE_PATH}Strafe_left.fbx`,
  strafeRight: `${BASE_PATH}Strafe_right.fbx`,
};

function stripRootMotion(clip: THREE.AnimationClip): void {
  for (const track of clip.tracks) {
    if (track.name.toLowerCase().includes('hips') && track.name.endsWith('.position')) {
      const values = track.values;
      for (let i = 0; i < values.length; i += 3) {
        values[i] = 0;
        values[i + 2] = 0;
      }
    }
  }
}

export async function loadCharacter(): Promise<LoadedCharacter> {
  const loader = new FBXLoader();
  const model = await loader.loadAsync(ANIM_FILES.idle);

  let rightHandBone: THREE.Object3D | null = null;

  model.traverse((child) => {
    if (child.name && /righthand$/i.test(child.name.replace(/[:_]/g, ''))) {
      rightHandBone = child;
    }

    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;

      const oldMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const newMats = oldMats.map((m: any) => {
        const hasMap = Boolean(m && m.map);
        if (hasMap) {
          m.map.colorSpace = THREE.SRGBColorSpace;
        }
        return new THREE.MeshLambertMaterial({
          map: hasMap ? m.map : null,
          color: hasMap ? 0xffffff : 0x787e5c,
          emissive: 0x181c18,
          flatShading: true,
          side: THREE.DoubleSide,
        });
      });

      mesh.material = Array.isArray(mesh.material) ? newMats : newMats[0];
    }
  });

  // Automatiškai pritaikom ūgį iki ~1.75 m
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  box.getSize(size);
  const scaleFactor = size.y > 0.001 ? 1.75 / size.y : 0.01;
  model.scale.setScalar(scaleFactor);

  // Sucentruojam modelį X ir Z ašyse (kad stovėtų tiksliai ant šešėlio) ir pastatom ant žemės
  model.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(model);
  const center = new THREE.Vector3();
  scaledBox.getCenter(center);
  model.position.x -= center.x;
  model.position.z -= center.z;
  model.position.y -= scaledBox.min.y;

  let weaponMount: THREE.Group | null = null;
  if (rightHandBone) {
    weaponMount = new THREE.Group();
    weaponMount.scale.setScalar(1 / scaleFactor);
    (rightHandBone as THREE.Object3D).add(weaponMount);
  }

  const mixer = new THREE.AnimationMixer(model);
  const actions = {} as Record<AnimName, THREE.AnimationAction>;

  const setupAction = (name: AnimName, clip: THREE.AnimationClip, startWeight: number) => {
    clip.name = name;
    stripRootMotion(clip);
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.enabled = true;
    action.setEffectiveTimeScale(1);
    action.setEffectiveWeight(startWeight);
    action.play();
    actions[name] = action;
  };

  if (model.animations.length > 0) {
    setupAction('idle', model.animations[0], 1);
  }

  const otherAnims: AnimName[] = [
    'runForward',
    'runBackward',
    'strafeLeft',
    'strafeRight',
  ];

  await Promise.all(
    otherAnims.map(async (name) => {
      const animFbx = await loader.loadAsync(ANIM_FILES[name]);
      if (animFbx.animations.length > 0) {
        setupAction(name, animFbx.animations[0], 0);
      }
    })
  );

  // Dabartiniai svoriai sklandžiam maišymui
  const weights: Record<AnimName, number> = {
    idle: 1,
    runForward: 0,
    runBackward: 0,
    strafeLeft: 0,
    strafeRight: 0,
  };

  const updateLocomotion = (localForward: number, localRight: number, dt: number) => {
    // Normalizuojam greitį (apie 5.0 yra pilnas bėgimo greitis)
    const speed = Math.hypot(localForward, localRight);
    const moveBlend = Math.min(1, speed / 4.5);

    let targetIdle = 1 - moveBlend;
    let targetFwd = 0;
    let targetBack = 0;
    let targetLeft = 0;
    let targetRight = 0;

    if (speed > 0.15) {
      const nf = localForward / speed;
      const nr = localRight / speed;
      const absF = Math.abs(nf);
      const absR = Math.abs(nr);
      const sum = absF + absR || 1;

      if (nf > 0) targetFwd = (absF / sum) * moveBlend;
      else targetBack = (absF / sum) * moveBlend;

      if (nr > 0) targetRight = (absR / sum) * moveBlend;
      else targetLeft = (absR / sum) * moveBlend;
    } else {
      targetIdle = 1;
    }

    const targets: Record<AnimName, number> = {
      idle: targetIdle,
      runForward: targetFwd,
      runBackward: targetBack,
      strafeLeft: targetLeft,
      strafeRight: targetRight,
    };

    // Sklandus perėjimas tarp svorių (jokio staigaus peršokimo)
    const smooth = Math.min(1, dt * 10);
    for (const key of Object.keys(weights) as AnimName[]) {
      weights[key] += (targets[key] - weights[key]) * smooth;
      if (actions[key]) {
        actions[key].setEffectiveWeight(weights[key]);
      }
    }
  };

  return { model, mixer, actions, weaponMount, updateLocomotion };
}
