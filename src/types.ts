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
export type BossKind =
  | 'taranas'
  | 'twin_heavy'
  | 'twin_grenadier'
  | 'pirotechnikas'
  | 'budelis';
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
  nonBlocking?: boolean;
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
  crashed?: boolean;
  crashSmoking?: boolean;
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
  bossKind?: BossKind;
  isSquadLeader?: boolean;
  actIndex?: number;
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

export type LocationId = 'HUB' | 'SQUARE';
export type EchoStackMap = Record<string, number>;
export type HubInteractKind = 'exit_square' | 'echo_vault' | 'stairs_up' | 'stairs_down';

export interface HubInteractAnchor {
  kind: HubInteractKind;
  x: number;
  z: number;
  y: number;
  radius: number;
  promptText: string;
  locked?: boolean;
}

export interface HubNpcSpec {
  id: string;
  x: number;
  z: number;
  defaultYaw: number;
  jacketColor: number;
  pantsColor: number;
  hairColor: number;
  callouts: readonly string[];
}

export interface HubCalloutView {
  active: boolean;
  anchorX: number;
  anchorY: number;
  anchorZ: number;
  text: string;
  age: number;
  duration: number;
}

export type AtmosphereId =
  | 'overcast'
  | 'autumn'
  | 'night_rain'
  | 'snow'
  | 'heatwave'
  | 'heavy_fog'
  | 'monochrome';

export const ATMOSPHERE_LABELS: Record<AtmosphereId, string> = {
  overcast: 'OVERCAST',
  autumn: 'AUTUMN',
  night_rain: 'NIGHT RAIN',
  snow: 'SNOW',
  heatwave: 'HEATWAVE',
  heavy_fog: 'HEAVY FOG',
  monochrome: 'MONOCHROME'
};

export function selectAtmosphereForSeed(seed: number): AtmosphereId {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  const r = h / 4294967296;
  if (r < 0.1) return 'monochrome';
  if (r < 0.28) return 'overcast';
  if (r < 0.44) return 'autumn';
  if (r < 0.6) return 'night_rain';
  if (r < 0.75) return 'snow';
  if (r < 0.88) return 'heatwave';
  return 'heavy_fog';
}

export function desaturateHex(hex: number, contrast = 1.16): number {
  const r = (hex >> 16) & 0xff;
  const g = (hex >> 8) & 0xff;
  const b = hex & 0xff;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const c = Math.max(14, Math.min(242, Math.round((lum - 128) * contrast + 128)));
  return (c << 16) | (c << 8) | c;
}

export type CenterLayoutId = 'classic' | 'barricaded' | 'roadwork';

export interface RoadworkZonePlacement {
  x: number;
  z: number;
  yaw: number;
  pitW: number;
  pitD: number;
  cones: Array<{ x: number; z: number }>;
  posts: Array<{ x: number; z: number }>;
  barricades: Array<{ x: number; z: number; yaw: number }>;
  slabs: Array<{ x: number; z: number; yaw: number }>;
  shovels: Array<{ x: number; z: number; yaw: number }>;
}

export interface CafeItemPlacement {
  kind: 'table' | 'chair' | 'umbrella' | 'bottles';
  x: number;
  z: number;
  yaw: number;
  yOffset?: number;
  colorHex: number;
}

export interface StreetClutterPlacement {
  kind: 'trash_bin' | 'bottles' | 'trash_bag';
  x: number;
  z: number;
  yaw: number;
  colorHex: number;
}

export interface HubMetadata {
  anchors: HubInteractAnchor[];
  npcs: HubNpcSpec[];
  vaultPos: { x: number; z: number };
  doorwayPos: { x: number; z: number; width: number };
  stairsUpPos: { x: number; z: number };
  stairsDownPos: { x: number; z: number };
  litLampIndices?: number[];
}

export interface WorldGrid {
  seed: number;
  atmosphere: AtmosphereId;
  centerLayout: CenterLayoutId;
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
    kind: 'dash' | 'stop' | 'stall' | 'crosswalk' | 'skid';
    x: number;
    z: number;
    yaw: number;
    len: number;
    wid: number;
  }>;
  roadworkZones: RoadworkZonePlacement[];
  cafeItems: CafeItemPlacement[];
  streetClutter: StreetClutterPlacement[];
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
  hubMeta?: HubMetadata;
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
  dashCooldown: 1.9,
  cameraLookAhead: 2.1,
  pistolTurnSpeed: 24,
  rifleTurnSpeed: 20,
  hitFlinchForce: 1.25,
  cameraKickback: 0.52,
  aimSettleSpeed: 1.25,
  pistolMagSize: 6,
  rifleMagSize: 30,
  reloadTime: 1.35,
  dirtGrassDensity: 1.65,
  treeHeightScale: 1.4,
  canopyFadeOpacity: 0.3,
  renderHeight: 480,
  showBarrelLead: false,
  enemyAccuracy: 1.6,
  enemyCourage: 1.35,
  playerMoveSpeed: 4.1,
  firingSpeedMul: 0.74,
  shotgunEffectiveRange: 10,
  rifleEffectiveRange: 18,
  groundSpreadScale: 1.1,
  rusherSpeed: 3.9,
  enemyProjectileSpeedMul: 1.1,
  rifleFireInterval: 0.26,
  impactForceMul: 1.25,
  hitVignetteStrength: 1,
  rusherHp: 55,
  shieldHeatCapacity: 360,
  shieldRestDuration: 4,
  heavyAimTime: 0.55,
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
    fireInterval: 0.64,
    damage: 20,
    armorDamage: 14,
    baseSpread: 0.018,
    maxSpread: 0.09,
    moveSpreadFactor: 0.006,
    turnSpreadFactor: 0.005,
    recoilBloom: 0.022,
    kickStrength: 0.62,
    knockback: 3.2,
    range: 20,
    muzzleOffsetForward: 0.68,
    muzzleOffsetRight: 0.18,
    muzzleHeight: 1.24
  },
  rifle: {
    id: 'rifle',
    label: 'HEAVY RIFLE',
    fireInterval: 0.26,
    damage: 34,
    armorDamage: 38,
    baseSpread: 0.004,
    maxSpread: 0.055,
    moveSpreadFactor: 0.005,
    turnSpreadFactor: 0.004,
    recoilBloom: 0.012,
    kickStrength: 0.44,
    knockback: 1.0,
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

export type EchoCategory = 'long_range' | 'short_range';

export interface WeaponEchoDef {
  id: string;
  name: string;
  category: EchoCategory;
  weight: number;
  description: string;
  spreadMul: number;
  burstCount: number;
  magMul: number;
  reloadMul: number;
  damageMul: number;
  fireIntervalMul: number;
  heatPerShot: number;
  rangeMul: number;
  knockbackMul: number;
}

export interface WeaponProgressionState {
  slots: [WeaponEchoDef | null, WeaponEchoDef | null];
  scars: WeaponEchoDef[];
  evolutions: number;
  resonanceLevel: number;
  heat: number;
  overheated: boolean;
}

export interface WeaponSynergyInfo {
  kind: 'none' | 'long_range' | 'short_range' | 'hybrid';
  name: string;
  summary: string;
  damageMul: number;
  spreadMul: number;
  knockbackMul: number;
  reloadMul: number;
  fireIntervalMul: number;
  coolRateMul: number;
}

export interface EffectiveWeaponMods {
  spreadMul: number;
  burstCount: number;
  magMul: number;
  reloadMul: number;
  damageMul: number;
  fireIntervalMul: number;
  heatPerShot: number;
  rangeMul: number;
  knockbackMul: number;
  coolRateMul: number;
  synergy: WeaponSynergyInfo;
}

type EchoPartial = Pick<WeaponEchoDef, 'id' | 'name' | 'category' | 'weight' | 'description'> &
  Partial<Omit<WeaponEchoDef, 'id' | 'name' | 'category' | 'weight' | 'description'>>;

function makeEcho(partial: EchoPartial): WeaponEchoDef {
  return {
    id: partial.id,
    name: partial.name,
    category: partial.category,
    weight: partial.weight,
    description: partial.description,
    spreadMul: partial.spreadMul ?? 1,
    burstCount: partial.burstCount ?? 1,
    magMul: partial.magMul ?? 1,
    reloadMul: partial.reloadMul ?? 1,
    damageMul: partial.damageMul ?? 1,
    fireIntervalMul: partial.fireIntervalMul ?? 1,
    heatPerShot: partial.heatPerShot ?? 0,
    rangeMul: partial.rangeMul ?? 1,
    knockbackMul: partial.knockbackMul ?? 1
  };
}

export interface ScarTuningConfig {
  scarStrengthMul: number;
  evolutionsPerResonance: number;
  resonanceDamageBonus: number;
  resonanceReloadBonus: number;
  synergyLongDamageMul: number;
  synergyLongSpreadMul: number;
  synergyShortKnockbackMul: number;
  synergyShortDamageMul: number;
  synergyHybridReloadMul: number;
  heatCoolRate: number;
  overheatCoolRate: number;
}

export const MAX_WEAPON_SCARS = 5;

export const DEFAULT_SCAR_CONFIG: ScarTuningConfig = {
  scarStrengthMul: 0.30,
  evolutionsPerResonance: 2,
  resonanceDamageBonus: 0.06,
  resonanceReloadBonus: 0.05,
  synergyLongDamageMul: 1.15,
  synergyLongSpreadMul: 0.85,
  synergyShortKnockbackMul: 1.05,
  synergyShortDamageMul: 1.12,
  synergyHybridReloadMul: 0.85,
  heatCoolRate: 26,
  overheatCoolRate: 38
};

export type EchoTunableKey =
  | 'weight'
  | 'spreadMul'
  | 'burstCount'
  | 'magMul'
  | 'reloadMul'
  | 'damageMul'
  | 'fireIntervalMul'
  | 'heatPerShot'
  | 'rangeMul'
  | 'knockbackMul';

export const ECHO_TUNABLE_KEYS: readonly EchoTunableKey[] = [
  'weight',
  'spreadMul',
  'burstCount',
  'magMul',
  'reloadMul',
  'damageMul',
  'fireIntervalMul',
  'heatPerShot',
  'rangeMul',
  'knockbackMul'
];

export const FACTORY_ECHO_POOL: readonly Readonly<WeaponEchoDef>[] = [
  // Long Range (5)
  makeEcho({
    id: 'tight_bore',
    name: 'Tight Bore',
    category: 'long_range',
    weight: 26,
    description: '-50% spread',
    spreadMul: 0.5
  }),
  makeEcho({
    id: 'double_tap_burst',
    name: 'Double-Tap Burst',
    category: 'long_range',
    weight: 22,
    description: '2-round burst, -30% spread, +15% faster fire',
    burstCount: 2,
    spreadMul: 0.7,
    fireIntervalMul: 0.85
  }),
  makeEcho({
    id: 'extended_drum',
    name: 'Extended Drum',
    category: 'long_range',
    weight: 22,
    description: '2x magazine, +60% reload time',
    magMul: 2,
    reloadMul: 1.6
  }),
  makeEcho({
    id: 'heavy_caliber',
    name: 'Heavy Caliber',
    category: 'long_range',
    weight: 18,
    description: '+80% damage, +35% slower fire',
    damageMul: 1.8,
    fireIntervalMul: 1.35
  }),
  makeEcho({
    id: 'overclocked_bolt',
    name: 'Overclocked Bolt',
    category: 'long_range',
    weight: 12,
    description: '+35% fire rate, +8 heat/shot (can overheat)',
    fireIntervalMul: 0.65,
    heatPerShot: 8
  }),
  // Short Range (5)
  makeEcho({
    id: 'full_choke',
    name: 'Full Choke',
    category: 'short_range',
    weight: 26,
    description: '-50% cone spread, +50% effective range',
    spreadMul: 0.5,
    rangeMul: 1.5
  }),
  makeEcho({
    id: 'twin_shell_burst',
    name: 'Twin-Shell Burst',
    category: 'short_range',
    weight: 22,
    description: '2-shell burst, +40% reload time',
    burstCount: 2,
    reloadMul: 1.4
  }),
  makeEcho({
    id: 'extended_tube',
    name: 'Extended Tube',
    category: 'short_range',
    weight: 22,
    description: '2x shells, +50% reload time',
    magMul: 2,
    reloadMul: 1.5
  }),
  makeEcho({
    id: 'magnum_buckshot',
    name: 'Magnum Buckshot',
    category: 'short_range',
    weight: 18,
    description: '+80% damage, +15% knockback, +35% slower fire',
    damageMul: 1.8,
    knockbackMul: 1.15,
    fireIntervalMul: 1.35
  }),
  makeEcho({
    id: 'slam_fire_receiver',
    name: 'Slam-Fire Receiver',
    category: 'short_range',
    weight: 12,
    description: '+40% fire rate, +11 heat/shot (can overheat)',
    fireIntervalMul: 0.6,
    heatPerShot: 11
  })
];

export const WEAPON_ECHO_POOL: WeaponEchoDef[] = FACTORY_ECHO_POOL.map((e) => ({ ...e }));

export function getLiveEchoById(id: string): WeaponEchoDef | undefined {
  const baseId = id.endsWith('_scar') ? id.slice(0, -5) : id;
  for (let i = 0; i < WEAPON_ECHO_POOL.length; i++) {
    if (WEAPON_ECHO_POOL[i].id === baseId) {
      return WEAPON_ECHO_POOL[i];
    }
  }
  return undefined;
}

export function createInitialWeaponProgression(): WeaponProgressionState {
  return {
    slots: [null, null],
    scars: [],
    evolutions: 0,
    resonanceLevel: 0,
    heat: 0,
    overheated: false
  };
}

export function rollWeightedEcho(rng: () => number = Math.random): WeaponEchoDef {
  let totalWeight = 0;
  for (let i = 0; i < WEAPON_ECHO_POOL.length; i++) {
    totalWeight += Math.max(0, WEAPON_ECHO_POOL[i].weight);
  }
  if (totalWeight <= 0) {
    return WEAPON_ECHO_POOL[0];
  }
  let roll = rng() * totalWeight;
  for (let i = 0; i < WEAPON_ECHO_POOL.length; i++) {
    roll -= Math.max(0, WEAPON_ECHO_POOL[i].weight);
    if (roll <= 0) {
      return WEAPON_ECHO_POOL[i];
    }
  }
  return WEAPON_ECHO_POOL[WEAPON_ECHO_POOL.length - 1];
}

function scaleDelta(val: number, scale: number): number {
  return 1 + (val - 1) * scale;
}

function formatPctDelta(mul: number): string {
  const pct = Math.round((mul - 1) * 100);
  return pct >= 0 ? `+${pct}%` : `${pct}%`;
}

export function formatEchoDescription(echo: WeaponEchoDef): string {
  const parts: string[] = [];
  if (echo.burstCount >= 2) {
    parts.push(echo.category === 'short_range' ? '2-shell burst' : '2-round burst');
  }
  if (Math.abs(echo.damageMul - 1) > 1e-3) parts.push(`${formatPctDelta(echo.damageMul)} damage`);
  if (Math.abs(echo.spreadMul - 1) > 1e-3) parts.push(`${formatPctDelta(echo.spreadMul)} spread`);
  if (Math.abs(echo.magMul - 1) > 1e-3) {
    const magText = echo.magMul.toFixed(2).replace(/\.?0+$/, '');
    parts.push(`${magText}x ${echo.category === 'short_range' ? 'shells' : 'mag'}`);
  }
  if (Math.abs(echo.rangeMul - 1) > 1e-3) parts.push(`${formatPctDelta(echo.rangeMul)} range`);
  if (Math.abs(echo.knockbackMul - 1) > 1e-3) parts.push(`${formatPctDelta(echo.knockbackMul)} knockback`);
  if (Math.abs(echo.fireIntervalMul - 1) > 1e-3) parts.push(`${formatPctDelta(echo.fireIntervalMul)} interval`);
  if (Math.abs(echo.reloadMul - 1) > 1e-3) parts.push(`${formatPctDelta(echo.reloadMul)} reload`);
  if (echo.heatPerShot > 0.05) {
    parts.push(`+${Math.round(echo.heatPerShot * 10) / 10} heat/shot`);
  }
  return parts.length > 0 ? parts.join(' · ') : 'No active modifiers';
}

export function updateEchoDescription(echo: WeaponEchoDef): void {
  echo.description = formatEchoDescription(echo);
}

export function createScarFromEcho(
  echo: WeaponEchoDef,
  scarStrengthMul: number = DEFAULT_SCAR_CONFIG.scarStrengthMul
): WeaponEchoDef {
  const base = getLiveEchoById(echo.id) ?? echo;
  const scale = Math.max(0.05, scarStrengthMul);
  const spreadMul = scaleDelta(base.spreadMul, scale);
  const magMul = scaleDelta(base.magMul, scale);
  const reloadMul = scaleDelta(base.reloadMul, scale);
  const damageMul = scaleDelta(base.damageMul, scale);
  const fireIntervalMul = scaleDelta(base.fireIntervalMul, scale);
  const rangeMul = scaleDelta(base.rangeMul, scale);
  const knockbackMul = scaleDelta(base.knockbackMul, scale);
  const heatPerShot = base.heatPerShot > 0 ? Math.round(base.heatPerShot * scale * 10) / 10 : 0;
  const burstCount = base.burstCount > 1 ? Math.max(2, Math.round(base.burstCount)) : 1;

  const scar: WeaponEchoDef = {
    id: `${base.id}_scar`,
    name: base.name,
    category: base.category,
    weight: base.weight,
    description: '',
    spreadMul,
    burstCount,
    magMul,
    reloadMul,
    damageMul,
    fireIntervalMul,
    heatPerShot,
    rangeMul,
    knockbackMul
  };
  scar.description = formatEchoDescription(scar);
  return scar;
}

export const TUNING_STORAGE_KEY = 'vilnius_shooter_defaults_v2';

export interface SavedTuningBundle {
  settings: GameSettings;
  scarConfig: ScarTuningConfig;
  echoTuning: Record<string, Partial<WeaponEchoDef>>;
}

export function extractEchoTuningMap(): Record<string, Partial<WeaponEchoDef>> {
  const out: Record<string, Partial<WeaponEchoDef>> = {};
  for (let i = 0; i < WEAPON_ECHO_POOL.length; i++) {
    const echo = WEAPON_ECHO_POOL[i];
    const entry: Partial<WeaponEchoDef> = {};
    for (let k = 0; k < ECHO_TUNABLE_KEYS.length; k++) {
      const key = ECHO_TUNABLE_KEYS[k];
      entry[key] = echo[key];
    }
    out[echo.id] = entry;
  }
  return out;
}

export function resetEchoPoolToFactory(): void {
  for (let i = 0; i < FACTORY_ECHO_POOL.length; i++) {
    Object.assign(WEAPON_ECHO_POOL[i], FACTORY_ECHO_POOL[i]);
  }
}

export function applyEchoTuningMap(echoTuning?: Record<string, Partial<WeaponEchoDef>>): void {
  resetEchoPoolToFactory();
  if (!echoTuning || typeof echoTuning !== 'object') return;
  for (let i = 0; i < WEAPON_ECHO_POOL.length; i++) {
    const echo = WEAPON_ECHO_POOL[i];
    const factory = FACTORY_ECHO_POOL[i];
    const patch = echoTuning[echo.id];
    if (!patch || typeof patch !== 'object') continue;

    let statModified = false;
    for (let k = 0; k < ECHO_TUNABLE_KEYS.length; k++) {
      const key = ECHO_TUNABLE_KEYS[k];
      const raw = patch[key];
      if (typeof raw !== 'number' || !Number.isFinite(raw)) continue;

      let clean = raw;
      if (key === 'weight') clean = Math.max(1, Math.round(raw));
      else if (key === 'burstCount') clean = raw >= 1.5 ? 2 : 1;
      else if (key === 'heatPerShot') clean = Math.max(0, raw);
      else clean = Math.max(0.05, raw);

      echo[key] = clean;
      if (key !== 'weight' && Math.abs(clean - factory[key]) > 1e-4) {
        statModified = true;
      }
    }
    if (statModified) {
      updateEchoDescription(echo);
    }
  }
}

export function loadSavedDefaults(
  targetSettings: GameSettings,
  targetScarConfig: ScarTuningConfig
): boolean {
  Object.assign(targetSettings, DEFAULT_SETTINGS);
  Object.assign(targetScarConfig, DEFAULT_SCAR_CONFIG);
  resetEchoPoolToFactory();

  try {
    const raw = window.localStorage.getItem(TUNING_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<SavedTuningBundle> | null;
    if (!parsed || typeof parsed !== 'object') return false;

    if (parsed.settings && typeof parsed.settings === 'object') {
      const s = parsed.settings as unknown as Record<string, unknown>;
      for (const key of Object.keys(DEFAULT_SETTINGS) as Array<keyof GameSettings>) {
        const val = s[key];
        if (typeof DEFAULT_SETTINGS[key] === 'boolean') {
          if (typeof val === 'boolean') {
            (targetSettings[key] as boolean) = val;
          }
        } else if (typeof val === 'number' && Number.isFinite(val)) {
          (targetSettings[key] as number) = val;
        }
      }
    }

    if (parsed.scarConfig && typeof parsed.scarConfig === 'object') {
      const sc = parsed.scarConfig as unknown as Record<string, unknown>;
      for (const key of Object.keys(DEFAULT_SCAR_CONFIG) as Array<keyof ScarTuningConfig>) {
        const val = sc[key];
        if (typeof val === 'number' && Number.isFinite(val)) {
          targetScarConfig[key] = val;
        }
      }
    }

    if (parsed.echoTuning && typeof parsed.echoTuning === 'object') {
      applyEchoTuningMap(parsed.echoTuning);
    }
    return true;
  } catch {
    return false;
  }
}

export function saveDefaultsToStorage(bundle: SavedTuningBundle): boolean {
  try {
    window.localStorage.setItem(TUNING_STORAGE_KEY, JSON.stringify(bundle));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedDefaults(): boolean {
  try {
    window.localStorage.removeItem(TUNING_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

export const PLAYER_SAVE_STORAGE_KEY = 'vilnius_shooter_save_v1';

export interface SerializedWeaponProg {
  slotIds: [string | null, string | null];
  scarIds: string[];
  evolutions: number;
  resonanceLevel: number;
}

export interface PlayerSaveData {
  version: 1;
  vaultEchoes: EchoStackMap;
  weaponProg: Record<WeaponId, SerializedWeaponProg>;
  currentSeed?: number;
}

export function normalizeEchoBaseId(id: string): string {
  return id.endsWith('_scar') ? id.slice(0, -5) : id;
}

export function countEchoStackTotal(map: EchoStackMap): number {
  let total = 0;
  for (const val of Object.values(map)) {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      total += Math.floor(val);
    }
  }
  return total;
}

function createEmptySerializedWeaponProg(): SerializedWeaponProg {
  return {
    slotIds: [null, null],
    scarIds: [],
    evolutions: 0,
    resonanceLevel: 0
  };
}

function parseSerializedWeaponProg(raw: unknown): SerializedWeaponProg {
  const out = createEmptySerializedWeaponProg();
  if (!raw || typeof raw !== 'object') return out;
  const obj = raw as Record<string, unknown>;

  if (Array.isArray(obj.slotIds)) {
    for (let i = 0; i < 2; i++) {
      const s = obj.slotIds[i];
      if (typeof s === 'string') {
        const norm = normalizeEchoBaseId(s);
        if (getLiveEchoById(norm)) {
          out.slotIds[i] = norm;
        }
      }
    }
  }

  if (Array.isArray(obj.scarIds)) {
    for (let i = 0; i < obj.scarIds.length; i++) {
      const s = obj.scarIds[i];
      if (typeof s === 'string') {
        const norm = normalizeEchoBaseId(s);
        if (getLiveEchoById(norm)) {
          out.scarIds.push(norm);
        }
      }
    }
  }

  if (typeof obj.evolutions === 'number' && Number.isFinite(obj.evolutions)) {
    out.evolutions = Math.max(0, Math.floor(obj.evolutions));
  }
  if (typeof obj.resonanceLevel === 'number' && Number.isFinite(obj.resonanceLevel)) {
    out.resonanceLevel = Math.max(0, Math.floor(obj.resonanceLevel));
  }
  return out;
}

export function loadPlayerSave(): PlayerSaveData | null {
  try {
    const raw = window.localStorage.getItem(PLAYER_SAVE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlayerSaveData> | null;
    if (!parsed || typeof parsed !== 'object') return null;

    const cleanVault: EchoStackMap = {};
    if (parsed.vaultEchoes && typeof parsed.vaultEchoes === 'object') {
      for (const [k, v] of Object.entries(parsed.vaultEchoes)) {
        if (typeof v !== 'number' || !Number.isFinite(v)) continue;
        const count = Math.floor(v);
        if (count <= 0) continue;
        const norm = normalizeEchoBaseId(k);
        if (getLiveEchoById(norm)) {
          cleanVault[norm] = (cleanVault[norm] ?? 0) + count;
        }
      }
    }

    const wp = parsed.weaponProg as Partial<Record<WeaponId, unknown>> | undefined;
    const savedSeed =
      typeof parsed.currentSeed === 'number' &&
      Number.isFinite(parsed.currentSeed) &&
      parsed.currentSeed > 0
        ? (parsed.currentSeed >>> 0) || undefined
        : undefined;
    return {
      version: 1,
      vaultEchoes: cleanVault,
      weaponProg: {
        pistol: parseSerializedWeaponProg(wp?.pistol),
        rifle: parseSerializedWeaponProg(wp?.rifle)
      },
      currentSeed: savedSeed
    };
  } catch {
    return null;
  }
}

export function savePlayerSave(data: PlayerSaveData): boolean {
  try {
    window.localStorage.setItem(PLAYER_SAVE_STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function clearPlayerSave(): boolean {
  try {
    window.localStorage.removeItem(PLAYER_SAVE_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

