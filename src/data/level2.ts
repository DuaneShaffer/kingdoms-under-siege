import type { LevelSpec } from './types';

const TRUNK: [number, number][] = [
  [1, 1],
  [6, 1],
  [6, 5],
  [9.6, 5],
];

export const LEVEL_2: LevelSpec = {
  id: 'twin-fords',
  name: 'Twin Fords',
  routes: [
    [[-13.5, -6.5], [-6, -6.5], [-6, -2], [1, -2], ...TRUNK],
    [[-13.5, 6.5], [-8.5, 6.5], [-8.5, 3], [-3, 3], [-3, 1], ...TRUNK],
  ],
  cornerRadius: 1.3,
  roadWidth: 1.1,
  halfWidth: 12,
  halfDepth: 8.5,
  castle: [11, 5],
  startingGold: 450,
  lives: 20,
  waveClearBonus: 45,
  healthGrowthPerWave: 0.08,
  decorSeed: 4410,
  treeCount: 26,
  rockCount: 14,
  lighting: 'morning',
  waves: [
    [
      { enemy: 'goblin', count: 5, interval: 1, route: 0 },
      { enemy: 'goblin', count: 5, interval: 1, route: 1, startAt: 3 },
    ],
    [
      { enemy: 'wolf', count: 8, interval: 0.45, route: 1 },
      { enemy: 'goblin', count: 6, interval: 0.9, route: 0, startAt: 2 },
    ],
    [
      { enemy: 'orc', count: 4, interval: 1.8, route: 0 },
      { enemy: 'orc', count: 4, interval: 1.8, route: 1, startAt: 1 },
      { enemy: 'wolf', count: 8, interval: 0.4, route: 0, startAt: 7 },
    ],
    [
      { enemy: 'shaman', count: 2, interval: 4, route: 1 },
      { enemy: 'orc', count: 6, interval: 1.2, route: 1, startAt: 0.8 },
      { enemy: 'goblin', count: 12, interval: 0.5, route: 0, startAt: 2 },
    ],
    [
      { enemy: 'wolf', count: 10, interval: 0.35, route: 0 },
      { enemy: 'wolf', count: 10, interval: 0.35, route: 1, startAt: 5 },
      { enemy: 'knight', count: 2, interval: 3, route: 0, startAt: 8 },
    ],
    [
      { enemy: 'knight', count: 4, interval: 2.5, route: 1 },
      { enemy: 'shaman', count: 2, interval: 5, route: 1, startAt: 1.5 },
      { enemy: 'orc', count: 8, interval: 1, route: 0, startAt: 2 },
    ],
    [
      { enemy: 'goblin', count: 24, interval: 0.3, route: 0 },
      { enemy: 'wolf', count: 16, interval: 0.3, route: 1, startAt: 3 },
      { enemy: 'shaman', count: 3, interval: 3, route: 0, startAt: 6 },
      { enemy: 'orc', count: 8, interval: 1, route: 0, startAt: 6.5 },
    ],
    [
      { enemy: 'knight', count: 6, interval: 2, route: 0 },
      { enemy: 'knight', count: 6, interval: 2, route: 1, startAt: 1 },
      { enemy: 'shaman', count: 4, interval: 3, startAt: 3 },
    ],
    [
      { enemy: 'wolf', count: 30, interval: 0.22 },
      { enemy: 'orc', count: 14, interval: 0.8, startAt: 4 },
      { enemy: 'shaman', count: 4, interval: 2.5, startAt: 6 },
    ],
    [
      { enemy: 'knight', count: 10, interval: 1.6 },
      { enemy: 'shaman', count: 6, interval: 2.2, startAt: 2 },
      { enemy: 'orc', count: 16, interval: 0.8, startAt: 4 },
      { enemy: 'wolf', count: 30, interval: 0.25, startAt: 10 },
    ],
  ],
};
