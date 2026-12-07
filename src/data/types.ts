export type TowerKind = 'watchtower' | 'bombard' | 'frost' | 'banner';
export type EnemyKind = 'goblin' | 'wolf' | 'orc' | 'shaman' | 'harpy' | 'knight';
export type ProjectileKind = 'arrow' | 'shell' | 'frost';
export type TargetMode = 'first' | 'last' | 'strongest' | 'closest';
export type AbilityKind = 'volley' | 'freeze';
export type Lighting = 'morning' | 'noon' | 'dusk' | 'night';
export type TowerCategory = 'arrow' | 'siege' | 'frost' | 'support';

export interface Slow {
  factor: number;
  duration: number;
}

export interface Aura {
  damage: number;
  rate: number;
}

export interface TowerStats {
  damage: number;
  range: number;
  cooldown: number;
  projectileSpeed: number;
  splashRadius?: number;
  slow?: Slow;
  groundOnly?: boolean;
  aura?: Aura;
  income?: number;
}

export interface UpgradeTier {
  cost: number;
  description: string;
  stats: TowerStats;
}

export interface Branch {
  name: string;
  tiers: UpgradeTier[];
}

export interface TowerSpec {
  kind: TowerKind;
  category: TowerCategory;
  name: string;
  description: string;
  cost: number;
  projectile: ProjectileKind | null;
  stats: TowerStats;
  branches: [Branch, Branch];
}

export interface Heal {
  amount: number;
  radius: number;
  interval: number;
}

export interface EnemySpec {
  kind: EnemyKind;
  name: string;
  health: number;
  speed: number;
  armor: number;
  reward: number;
  livesCost: number;
  radius: number;
  flying?: boolean;
  heal?: Heal;
}

export interface AbilitySpec {
  kind: AbilityKind;
  name: string;
  description: string;
  cooldown: number;
  radius?: number;
  damage?: number;
  delay?: number;
  slow?: Slow;
  charges?: number;
}

export interface WaveGroup {
  enemy: EnemyKind;
  count: number;
  interval: number;
  startAt?: number;
  route?: number;
}

export interface RiverSpec {
  points: [number, number][];
  width: number;
}

export interface DaySpec {
  parts: readonly Lighting[]; // one per wave; the last entry repeats past its end
  winds: readonly [number, number]; // compass quarter the wind blows FROM: before turnAt, then from turnAt on
  turnAt: number; // the wave whose light brings the turn; > totalWaves means never
}

export interface LevelSpec {
  id: string;
  name: string;
  routes: [number, number][][];
  rivers?: RiverSpec[];
  cornerRadius: number;
  roadWidth: number;
  halfWidth: number;
  halfDepth: number;
  castle: [number, number];
  startingGold: number;
  lives: number;
  waveClearBonus: number;
  healthGrowthPerWave: number;
  decorSeed: number;
  treeCount: number;
  rockCount: number;
  lighting: Lighting;
  waves: WaveGroup[][];
}

export interface TowerEffect {
  damage?: number;
  rate?: number;
  range?: number;
  splash?: number;
  slowStrength?: number;
  slowDuration?: number;
  aura?: number;
  discount?: number;
  hitsFlyers?: boolean;
}

export interface KingdomEffect {
  startingGold?: number;
  waveBonus?: number;
  bounty?: number;
  lives?: number;
  abilityRecharge?: number;
  volleyDamage?: number;
  volleyRadius?: number;
  freezeDuration?: number;
}

export type BoonScope = { tower: TowerKind } | { category: TowerCategory } | { allTowers: true } | { ability: AbilityKind } | { anyAbility: true } | { kingdom: true };

export interface RuleEffect {
  chilledArrowDamage?: number;
  chilledShellDamage?: number;
  alarmRate?: number;
  loneRange?: number;
  beaconChain?: number;
  sellRefund?: number;
  volleyCharges?: number;
  knightRansom?: number;
  bannerBounty?: number;
}

export interface BoonRequirement {
  towers?: TowerKind[];
  abilities?: AbilityKind[];
}

export type Tincture = 'or' | 'argent' | 'gules' | 'azure' | 'sable' | 'vert';

export type ChargeKind =
  | 'arrow' | 'grenade' | 'snowflake' | 'pennon'
  | 'tower' | 'sword' | 'key' | 'roundel' | 'purse' | 'portcullis' | 'horseshoe' | 'sheaf' | 'estoile'
  | 'bell' | 'sun' | 'hammer' | 'quiver' | 'fetterlock'
  | 'mullet';

export type HonourKind = 'marksman' | 'sapper' | 'winter' | 'steward';

export type HonourEmblem = 'pheon' | 'mattock' | 'icicles' | 'staff';

export interface HonourSpec {
  kind: HonourKind;
  name: string;
  category: TowerCategory;
  rule: string;
  short: string;
  emblem: HonourEmblem;
}

export interface BoonSpec {
  id: string;
  name: string;
  description: string;
  scope: BoonScope;
  charge: ChargeKind;
  tower?: TowerEffect;
  kingdom?: KingdomEffect;
  rules?: RuleEffect;
  requires?: BoonRequirement;
  repeatable?: boolean;
}
