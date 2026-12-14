export const enum SurfaceType {
  VOID = 0,
  DIRT = 1,
  ASPHALT = 2,
  TILE = 3
}

export type SubAreaId =
  | 'town_hall'
  | 'rotuses_plaza'
  | 'vokieciu_street'
  | 'didzioji_street'
  | 'stikliu_alley';

export type WeaponId = 'pistol' | 'rifle';
export type EnemyArchetype = 'trooper' | 'rusher' | 'heavy' | 'shield' | 'grenadier';
export type HitMarkerKind = 'normal' | 'shield' | 'kill';

export interface CombatFeedback {
  onHitMarker?: (kind: HitMarkerKind) => void;
  onKill?: (count: number, isElite: boolean) => void;
  onHitstop?: (duration: number) => void;
}

export type ColliderHeight = 'low' | 'high' | 'boundary';
export type ColliderKind = 'prop' | 'car' | 'tree' | 'wall' | 'curb';

export interface ColliderBox {
  id: number;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  cos: number;
  sin: number;
  heightType: ColliderHeight;
  topY: number;
  kind: ColliderKind;
  refIndex: number;
  isCarCabin?: boolean;
  disabled?: boolean;
}

export type EnemyAIState =
  | 'ambient_patrol'
  | 'ambient_inspect'
  | 'ambient_social'
  | 'ambient_pause'
  | 'seek_cover'
  | 'cover_duck'
  | 'cover_peek'
  | 'flank'
  | 'fallback'
  | 'advance_cover';

export interface EnemyCanopyTarget {
  x: number;
  z: number;
}

export type CarArchetype = 'sedan' | 'hatchback' | 'van' | 'pickup';
export type TreeArchetype = 'broadleaf' | 'conifer' | 'multitrunk' | 'dead';
export type PropArchetype =
  | 'wood_crate'
  | 'pallet'
  | 'mil_case'
  | 'plastic_bin'
  | 'drum_barrier';

export interface CarPlacement {
  id: number;
  archetype: CarArchetype;
  x: number;
  z: number;
  yaw: number;
  halfW: number;
  halfL: number;
  colorHex: number;
  subArea: SubAreaId;
  headlightsOn: boolean;
}

export interface TreePlacement {
  id: number;
  archetype: TreeArchetype;
  x: number;
  z: number;
  yaw: number;
  height: number;
  trunkRadius: number;
  canopyRadius: number;
  canopyFullness: number;
  canopyColor: number;
  barkColor: number;
  inTreePit: boolean;
}

export interface PropPlacement {
  id: number;
  archetype: PropArchetype;
  variantIndex: number;
  x: number;
  z: number;
  yaw: number;
  w: number;
  h: number;
  d: number;
  stackedTop: boolean;
  colorHex: number;
  subArea: SubAreaId;
}

export interface WallSegment {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  yaw: number;
  colorHex: number;
  kind: 'ruin' | 'curb' | 'planter' | 'rubble' | 'building' | 'column' | 'step' | 'fountain' | 'bench' | 'lamp' | 'pediment';
  yOffset?: number;
  occluder?: boolean;
}

export interface GrassPlacement {
  x: number;
  z: number;
  yaw: number;
  scale: number;
  colorHex: number;
}

export interface StreetSpawnPoint {
  x: number;
  z: number;
  yaw: number;
  streetIndex: 0 | 1 | 2;
  subArea: SubAreaId;
}

export interface EnemySpawn {
  x: number;
  z: number;
  yaw: number;
  armored: boolean;
  archetype: EnemyArchetype;
  weapon: WeaponId;
  subArea: SubAreaId;
  coverX: number;
  coverZ: number;
  hasCover: boolean;
  startAlerted?: boolean;
}

export interface EcologicalAudit {
  carsTotal: number;
  carsOnAsphalt: number;
  treesTotal: number;
  treesOnDirt: number;
  grassTotal: number;
  grassOnDirt: number;
  treeVariantsCount: number;
  propVariantsCount: number;
  carArchetypesCount: number;
}

export interface WorldGrid {
  seed: number;
  gridSize: number;
  cellSize: number;
  worldSize: number;
  halfWorld: number;
  surfaces: Uint8Array;
  subAreas: Uint8Array;
  roadDirX: Float32Array;
  roadDirZ: Float32Array;
  clearPath: Uint8Array;
  treePits: Array<{ x: number; z: number; halfSize: number }>;
  parkingStalls: Array<{ x: number; z: number; yaw: number }>;
  roadMarkings: Array<{
    kind: 'dash' | 'stop' | 'stall' | 'crosswalk';
    x: number;
    z: number;
    yaw: number;
    len: number;
    wid: number;
  }>;
  cars: CarPlacement[];
  trees: TreePlacement[];
  props: PropPlacement[];
  walls: WallSegment[];
  grass: GrassPlacement[];
  colliders: ColliderBox[];
  playerSpawn: { x: number; z: number; yaw: number };
  enemySpawns: EnemySpawn[];
  streetSpawns: [StreetSpawnPoint[], StreetSpawnPoint[], StreetSpawnPoint[]];
  fountainCenter: { x: number; z: number; radius: number };
  audit: EcologicalAudit;
}

export interface GameSettings {
  arenaSize: number;
  dashCooldown: number;
  cameraLookAhead: number;
  pistolTurnSpeed: number;
  rifleTurnSpeed: number;
  hitFlinchForce: number;
  cameraKickback: number;
  aimSettleSpeed: number;
  pistolMagSize: number;
  rifleMagSize: number;
  reloadTime: number;
  dirtGrassDensity: number;
  treeHeightScale: number;
  canopyFadeOpacity: number;
  renderHeight: number;
  showBarrelLead: boolean;
  enemyAccuracy: number;
  enemyCourage: number;
  playerMoveSpeed: number;
  firingSpeedMul: number;
  shotgunEffectiveRange: number;
  rifleEffectiveRange: number;
  groundSpreadScale: number;
  rusherSpeed: number;
  enemyProjectileSpeedMul: number;
  rifleFireInterval: number;
  impactForceMul: number;
  hitVignetteStrength: number;
  rusherHp: number;
  shieldHeatCapacity: number;
  shieldRestDuration: number;
  heavyAimTime: number;
  heavyArmorCapacity: number;
}

export const DEFAULT_SETTINGS: GameSettings = {
  arenaSize: 100,
  dashCooldown: 1.8,
  cameraLookAhead: 1.4,
  pistolTurnSpeed: 22,
  rifleTurnSpeed: 18,
  hitFlinchForce: 1,
  cameraKickback: 0.4,
  aimSettleSpeed: 1,
  pistolMagSize: 6,
  rifleMagSize: 30,
  reloadTime: 1.4,
  dirtGrassDensity: 1.65,
  treeHeightScale: 1.4,
  canopyFadeOpacity: 0.3,
  renderHeight: 480,
  showBarrelLead: true,
  enemyAccuracy: 1.8,
  enemyCourage: 1.4,
  playerMoveSpeed: 5,
  firingSpeedMul: 0.7,
  shotgunEffectiveRange: 9,
  rifleEffectiveRange: 15.5,
  groundSpreadScale: 2.2,
  rusherSpeed: 5,
  enemyProjectileSpeedMul: 1.6,
  rifleFireInterval: 0.31,
  impactForceMul: 1,
  hitVignetteStrength: 1,
  rusherHp: 55,
  shieldHeatCapacity: 360,
  shieldRestDuration: 4,
  heavyAimTime: 0.5,
  heavyArmorCapacity: 320
};

export interface WeaponSpec {
  id: WeaponId;
  label: string;
  fireInterval: number;
  damage: number;
  armorDamage: number;
  baseSpread: number;
  maxSpread: number;
  moveSpreadFactor: number;
  turnSpreadFactor: number;
  recoilBloom: number;
  kickStrength: number;
  knockback: number;
  range: number;
  muzzleOffsetForward: number;
  muzzleOffsetRight: number;
  muzzleHeight: number;
}

export const WEAPON_SPECS: Record<WeaponId, WeaponSpec> = {
  pistol: {
    id: 'pistol',
    label: 'SHOTGUN',
    fireInterval: 0.58,
    damage: 18,
    armorDamage: 10,
    baseSpread: 0.025,
    maxSpread: 0.14,
    moveSpreadFactor: 0.012,
    turnSpreadFactor: 0.015,
    recoilBloom: 0.035,
    kickStrength: 0.42,
    knockback: 2.4,
    range: 18,
    muzzleOffsetForward: 0.68,
    muzzleOffsetRight: 0.18,
    muzzleHeight: 1.24
  },
  rifle: {
    id: 'rifle',
    label: 'HEAVY RIFLE',
    fireInterval: 0.24,
    damage: 32,
    armorDamage: 34,
    baseSpread: 0.008,
    maxSpread: 0.11,
    moveSpreadFactor: 0.012,
    turnSpreadFactor: 0.015,
    recoilBloom: 0.018,
    kickStrength: 0.44,
    knockback: 0.64,
    range: 52,
    muzzleOffsetForward: 0.94,
    muzzleOffsetRight: 0.21,
    muzzleHeight: 1.2
  }
};

export const SUBAREA_NAMES: Record<SubAreaId, string> = {
  town_hall: 'VILNIUS TOWN HALL',
  rotuses_plaza: 'ROTUŠĖS AIKŠTĖ',
  vokieciu_street: 'VOKIEČIŲ G.',
  didzioji_street: 'DIDŽIOJI G.',
  stikliu_alley: 'STIKLIŲ ALLEY'
};
