import type { EnemyKind, EnemySpec } from './types';

export const ENEMIES: Record<EnemyKind, EnemySpec> = {
  goblin: { kind: 'goblin', name: 'Goblin', health: 40, speed: 1.6, armor: 0, reward: 4, livesCost: 1, radius: 0.22 },
  wolf: { kind: 'wolf', name: 'Wolf', health: 28, speed: 2.5, armor: 0, reward: 2, livesCost: 1, radius: 0.24 },
  orc: { kind: 'orc', name: 'Orc', health: 130, speed: 1.05, armor: 1, reward: 9, livesCost: 2, radius: 0.32 },
  shaman: {
    kind: 'shaman',
    name: 'Shaman',
    health: 150,
    speed: 0.9,
    armor: 0,
    reward: 14,
    livesCost: 2,
    radius: 0.28,
    heal: { amount: 22, radius: 2, interval: 2.5 },
  },
  harpy: { kind: 'harpy', name: 'Harpy', health: 75, speed: 1.25, armor: 0, reward: 8, livesCost: 2, radius: 0.3, flying: true },
  knight: { kind: 'knight', name: 'Armored Knight', health: 360, speed: 0.7, armor: 6, reward: 18, livesCost: 4, radius: 0.34 },
};

export const ENEMY_NOTES: Partial<Record<EnemyKind, string>> = {
  wolf: 'Fast packs. Splash damage handles them best.',
  shaman: 'Heals nearby allies. Mark it and every tower in reach shoots it first.',
  harpy: 'Flies straight for the castle. Bombards cannot hit it.',
  knight: 'Heavy armor shrugs off light arrows.',
};

export const MIN_DAMAGE_FRACTION = 0.2;
export const PLATE_ARMOR = 3;
