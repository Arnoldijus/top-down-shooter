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

export async function loadCharacter(): Promise<LoadedCharacter> {
  const loader = new FBXLoader();

  const model = await loader.loadAsync(ANIM_FILES.idle);

  // Sutvarkom medžiagas ir išjungiam frustumCulled
  model.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;

      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        if (!m) return;
        m.transparent = false;
        m.opacity = 1;
        m.depthWrite = true;
        m.side = THREE.DoubleSide;
        m.needsUpdate = true;
      });
    }
  });

  // Automatiškai pritaikom ūgį iki ~1.75 m (nesvarbu ar Mixamo eksportavo cm, ar m)
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  box.getSize(size);
  if (size.y > 0.001) {
    const scaleFactor = 1.75 / size.y;
    model.scale.setScalar(scaleFactor);
  } else {
    model.scale.setScalar(0.01);
  }

  // Pastatom kojas tiksliai ant žemės (y = 0)
  model.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(model);
  model.position.y -= scaledBox.min.y;

  const mixer = new THREE.AnimationMixer(model);
  const actions = {} as Record<AnimName, THREE.AnimationAction>;

  if (model.animations.length > 0) {
    const clip = model.animations[0];
    clip.name = 'idle';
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

  return { model, mixer, actions, play, updateLocomotion };
}
