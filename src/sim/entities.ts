import type {
  AbilityKind,
  EnemyKind,
  EnemySpec,
  HonourKind,
  Lighting,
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
  speedFactor: number;
  miredTimeLeft: number;
  chilledFor: number;
  frozenTimeLeft: number;
  shotBy: number[];
  healTimer: number;
  alive: boolean;
}

export interface Buff {
  damage: number;
  rate: number;
  range: number;
  banners: number;
  relayed?: boolean;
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
  veteran?: boolean;
  dark: boolean;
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
  honour?: HonourKind;
}

export interface PendingVolley {
  x: number;
  z: number;
  timeLeft: number;
}

export interface Crater {
  x: number;
  z: number;
  radius: number;
  timeLeft: number;
}

export interface TowerRecord {
  kind: TowerKind;
  branch: number | null;
  tier: number;
  damage: number;
  kills: number;
  sold: boolean;
  veteranOf?: string;
  carriedKills?: number;
}

export type DamageVia = ProjectileKind | 'volley' | 'sally';

export type LightKind = 'castle' | 'gate' | 'banner' | 'shell' | 'volley';

export interface Light {
  kind: LightKind;
  x: number;
  z: number;
  reach: number;
  timeLeft: number; // Infinity for fixed lights
}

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
  boonGains: Partial<Record<string, number>>;
  honours: Record<HonourKind, number>;
  peakTowers: number;
  lastStand: { wave: number; struck: number; damage: number; kills: number } | null;
  night: { towerSeconds: number; darkSeconds: number };
}

export type MarkClearReason = 'killed' | 'leaked' | 'replaced';

export type DamageSource = { tower: number } | { ability: AbilityKind } | { sally: true };

export type GameEvent =
  | { type: 'waveStarted'; wave: number; early: boolean; bonus: number }
  | { type: 'waveCleared'; wave: number; bonus: number }
  | { type: 'enemyHit'; enemyId: number; x: number; z: number; amount: number; flying: boolean; projectile: DamageVia; glanced: boolean; boost?: 'tarred' | 'shatter'; honour?: HonourKind }
  | { type: 'enemyKilled'; enemyId: number; kind: EnemyKind; x: number; z: number; flying: boolean; reward: number; gleaned?: boolean }
  | { type: 'enemyLeaked'; livesLost: number; kind: EnemyKind; livesLeft: number }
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
  | { type: 'shattered'; enemyId: number; x: number; z: number }
  | { type: 'bellsRung'; fresh: boolean }
  | { type: 'craterFormed'; x: number; z: number; radius: number; duration: number }
  | { type: 'frozenSolid'; enemyId: number; x: number; z: number }
  | { type: 'levied'; gold: number; leviesLeft: number }
  | { type: 'reservesMustered'; abilities: AbilityKind[] }
  | { type: 'veteranPlaced'; towerId: number; x: number; z: number }
  | { type: 'lastStand'; x: number; z: number; radius: number; struck: number }
  | { type: 'dayTurned'; part: Lighting; wave: number }
  | { type: 'windTurned'; from: number; wave: number }
  | { type: 'victory' }
  | { type: 'defeat' };
