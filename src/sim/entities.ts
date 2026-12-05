import type {
  AbilityKind,
  EnemyKind,
  EnemySpec,
  ProjectileKind,
  Slow,
  TargetMode,
  TowerKind,
  TowerStats,
} from '../data/types';

export interface Enemy {
  id: number;
  kind: EnemyKind;
  spec: EnemySpec;
  wave: number;
  route: number;
  lane: number;
  health: number;
  maxHealth: number;
  distance: number;
  x: number;
  z: number;
  slowFactor: number;
  slowTimeLeft: number;
  healTimer: number;
  alive: boolean;
}

export interface Buff {
  damage: number;
  rate: number;
}

export interface Tower {
  id: number;
  kind: TowerKind;
  x: number;
  z: number;
  branch: number | null;
  tier: number;
  stats: TowerStats;
  buff: Buff;
  cooldownLeft: number;
  targetMode: TargetMode;
  targetId: number | null;
  aimHeading: number;
  invested: number;
}

export interface Projectile {
  id: number;
  kind: ProjectileKind;
  towerId: number;
  targetId: number | null;
  homing: boolean;
  fromX: number;
  fromZ: number;
  x: number;
  z: number;
  toX: number;
  toZ: number;
  speed: number;
  progress: number;
  flightTime: number;
  elapsed: number;
  damage: number;
  splashRadius: number;
  groundOnly: boolean;
  slow?: Slow;
}

export interface PendingVolley {
  x: number;
  z: number;
  timeLeft: number;
}

export interface TowerRecord {
  kind: TowerKind;
  branch: number | null;
  tier: number;
  damage: number;
  kills: number;
  sold: boolean;
}

export type DamageVia = ProjectileKind | 'volley';

export interface ArmorTally {
  raw: number;
  rawIntoArmor: number;
  absorbed: number;
}

export interface GameStats {
  towers: Map<number, TowerRecord>;
  abilityDamage: number;
  abilityKills: number;
  leaksByWave: number[];
  leaksByKind: Partial<Record<EnemyKind, number>>;
  armor: Record<DamageVia, ArmorTally>;
  arrowArmorByKind: Partial<Record<EnemyKind, ArmorTally>>;
  goldEarned: number;
  goldSpent: number;
  earlyCalls: number;
}

export type MarkClearReason = 'killed' | 'leaked' | 'replaced';

export type DamageSource = { tower: number } | { ability: AbilityKind };

export type GameEvent =
  | { type: 'waveStarted'; wave: number; early: boolean; bonus: number }
  | { type: 'waveCleared'; wave: number; bonus: number }
  | { type: 'enemyHit'; enemyId: number; x: number; z: number; amount: number; flying: boolean; projectile: DamageVia; glanced: boolean }
  | { type: 'enemyKilled'; enemyId: number; kind: EnemyKind; x: number; z: number; flying: boolean; reward: number }
  | { type: 'enemyLeaked'; livesLost: number; kind: EnemyKind }
  | { type: 'enemyHealed'; x: number; z: number; radius: number }
  | { type: 'shotFired'; towerId: number; projectile: ProjectileKind }
  | { type: 'impact'; projectile: ProjectileKind; x: number; z: number; radius: number }
  | { type: 'towerBuilt'; x: number; z: number }
  | { type: 'towerUpgraded'; x: number; z: number }
  | { type: 'towerSold'; x: number; z: number; refund: number }
  | { type: 'income'; x: number; z: number; amount: number }
  | { type: 'abilityUsed'; ability: AbilityKind; x?: number; z?: number }
  | { type: 'volleyLanded'; x: number; z: number; radius: number }
  | { type: 'marked'; enemyId: number; kind: EnemyKind; x: number; z: number }
  | { type: 'markCleared'; enemyId: number; reason: MarkClearReason }
  | { type: 'markReady' }
  | { type: 'victory' }
  | { type: 'defeat' };
