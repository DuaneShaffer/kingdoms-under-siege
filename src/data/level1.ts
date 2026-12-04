import type { LevelSpec } from './types';

export const LEVEL_1: LevelSpec = {
  id: 'ashford',
  name: 'Ashford Meadow',
  routes: [
    [
      [-13.5, -5],
      [-6, -5],
      [-6, 2.5],
      [-1, 2.5],
      [-1, -4],
      [5, -4],
      [5, 4],
      [9.6, 4],
    ],
  ],
  cornerRadius: 1.4,
  roadWidth: 1.1,
  halfWidth: 12,
  halfDepth: 8.5,
  castle: [11, 4],
  startingGold: 350,
  lives: 20,
  waveClearBonus: 45,
  healthGrowthPerWave: 0.1,
  decorSeed: 1187,
  treeCount: 30,
  rockCount: 10,
  lighting: 'noon',
  waves: [
    [{ enemy: 'goblin', count: 6, interval: 1.1 }],
    [{ enemy: 'goblin', count: 10, interval: 0.9 }],
    [
      { enemy: 'goblin', count: 6, interval: 0.9 },
      { enemy: 'orc', count: 3, interval: 2, startAt: 4 },
    ],
    [
      { enemy: 'orc', count: 8, interval: 1.4 },
      { enemy: 'goblin', count: 10, interval: 0.6, startAt: 3 },
    ],
    [
      { enemy: 'knight', count: 3, interval: 3.5 },
      { enemy: 'goblin', count: 12, interval: 0.5, startAt: 2 },
    ],
    [
      { enemy: 'orc', count: 12, interval: 1 },
      { enemy: 'knight', count: 3, interval: 2.5, startAt: 5 },
      { enemy: 'goblin', count: 10, interval: 0.4, startAt: 8 },
    ],
    [
      { enemy: 'goblin', count: 30, interval: 0.3 },
      { enemy: 'orc', count: 8, interval: 1, startAt: 3 },
      { enemy: 'knight', count: 2, interval: 3, startAt: 8 },
    ],
    [
      { enemy: 'knight', count: 8, interval: 1.8 },
      { enemy: 'orc', count: 12, interval: 0.9, startAt: 2 },
    ],
    [
      { enemy: 'goblin', count: 35, interval: 0.25 },
      { enemy: 'knight', count: 7, interval: 2, startAt: 4 },
      { enemy: 'orc', count: 10, interval: 0.9, startAt: 8 },
    ],
    [
      { enemy: 'knight', count: 10, interval: 1.9 },
      { enemy: 'orc', count: 14, interval: 1.1, startAt: 1 },
      { enemy: 'goblin', count: 25, interval: 0.35, startAt: 6 },
    ],
  ],
};
