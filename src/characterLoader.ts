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

// Jei failus įkėlei ne į public/models/, pakeisk kelią čia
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

  // 1. Užkraunam bazinį modelį iš idle failo
  const model = await loader.loadAsync(ANIM_FILES.idle);
  model.scale.setScalar(0.01); // Mixamo standartinis mastelis

  model.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });

  const mixer = new THREE.AnimationMixer(model);
  const actions = {} as Record<AnimName, THREE.AnimationAction>;

  if (model.animations.length > 0) {
    const clip = model.animations[0];
    clip.name = 'idle';
    actions.idle = mixer.clipAction(clip);
    actions.idle.setLoop(THREE.LoopRepeat, Infinity);
  }

  // 2. Iš likusių 4 failų ištraukiam tik animacijas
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

  // Patogus perjungimas pagal judėjimą personažo atžvilgiu (-1 iki 1)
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
