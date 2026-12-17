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
  play: (name: AnimName, fadeDuration?: number) => void;
  updateLocomotion: (localForward: number, localRight: number) => void;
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

  // Pastatom kojas ant žemės
  model.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(model);
  model.position.y -= scaledBox.min.y;

  // Sukuriam ginklo tvirtinimo tašką dešinėje rankoje (kompensuojam FBX mastelį)
  let weaponMount: THREE.Group | null = null;
  if (rightHandBone) {
    weaponMount = new THREE.Group();
    weaponMount.scale.setScalar(1 / scaleFactor);
    (rightHandBone as THREE.Object3D).add(weaponMount);
  }

  const mixer = new THREE.AnimationMixer(model);
  const actions = {} as Record<AnimName, THREE.AnimationAction>;

  if (model.animations.length > 0) {
    const clip = model.animations[0];
    clip.name = 'idle';
    stripRootMotion(clip);
    actions.idle = mixer.clipAction(clip);
    actions.idle.setLoop(THREE.LoopRepeat, Infinity);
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
        const clip = animFbx.animations[0];
        clip.name = name;
        stripRootMotion(clip);
        const action = mixer.clipAction(clip);
        action.setLoop(THREE.LoopRepeat, Infinity);
        actions[name] = action;
      }
    })
  );

  let currentAction: THREE.AnimationAction | null = null;

  const play = (name: AnimName, fadeDuration = 0.15) => {
    const next = actions[name];
    if (!next || next === currentAction) return;

    next.reset().fadeIn(fadeDuration).play();
    if (currentAction) {
      currentAction.fadeOut(fadeDuration);
    }
    currentAction = next;
  };

  const updateLocomotion = (localForward: number, localRight: number) => {
    const threshold = 0.1;

    if (Math.abs(localForward) < threshold && Math.abs(localRight) < threshold) {
      play('idle');
      return;
    }

    if (Math.abs(localForward) >= Math.abs(localRight)) {
      play(localForward > 0 ? 'runForward' : 'runBackward');
    } else {
      play(localRight > 0 ? 'strafeRight' : 'strafeLeft');
    }
  };

  play('idle', 0);

  return { model, mixer, actions, weaponMount, play, updateLocomotion };
}
