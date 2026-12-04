export type TowerKind = 'watchtower' | 'bombard' | 'frost' | 'banner';
export type EnemyKind = 'goblin' | 'wolf' | 'orc' | 'shaman' | 'harpy' | 'knight';
export type ProjectileKind = 'arrow' | 'shell' | 'frost';
export type TargetMode = 'first' | 'last' | 'strongest' | 'closest';
export type AbilityKind = 'volley' | 'freeze';
export type Lighting = 'morning' | 'noon' | 'dusk';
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

export interface BoonSpec {
  id: string;
  name: string;
  description: string;
  scope: BoonScope;
  tower?: TowerEffect;
  kingdom?: KingdomEffect;
  repeatable?: boolean;
}
