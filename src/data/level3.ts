import type { LevelSpec } from './types';

export const LEVEL_3: LevelSpec = {
  id: 'riverbend',
  name: 'Riverbend',
  routes: [
    [
      [-13.5, -1],
      [-7.5, -1],
      [-7.5, -5.5],
      [6.5, -5.5],
      [6.5, 0.5],
      [-3.5, 0.5],
      [-3.5, 5],
      [9.6, 5],
    ],
  ],
  rivers: [
    {
      points: [
        [1.5, -10.5],
        [2.6, -6],
        [1.2, -2],
        [1.4, 2],
        [2.8, 6],
        [2, 10.5],
      ],
      width: 1.5,
    },
  ],
  cornerRadius: 1.2,
  roadWidth: 1.1,
  halfWidth: 12,
  halfDepth: 8.5,
  castle: [11, 5],
  startingGold: 420,
  lives: 20,
  waveClearBonus: 50,
  healthGrowthPerWave: 0.12,
  decorSeed: 7302,
  treeCount: 24,
  rockCount: 8,
  lighting: 'dusk',
  waves: [
    [{ enemy: 'goblin', count: 10, interval: 0.8 }],
    [
      { enemy: 'harpy', count: 4, interval: 1.6 },
      { enemy: 'goblin', count: 8, interval: 0.7, startAt: 2 },
    ],
    [
      { enemy: 'orc', count: 8, interval: 1.3 },
      { enemy: 'wolf', count: 10, interval: 0.35, startAt: 5 },
    ],
    [
      { enemy: 'harpy', count: 8, interval: 1.2 },
      { enemy: 'shaman', count: 2, interval: 4, startAt: 3 },
      { enemy: 'orc', count: 6, interval: 1.2, startAt: 3.5 },
    ],
    [
      { enemy: 'knight', count: 4, interval: 3 },
      { enemy: 'goblin', count: 20, interval: 0.35, startAt: 2 },
      { enemy: 'harpy', count: 4, interval: 1.5, startAt: 8 },
    ],
    [
      { enemy: 'wolf', count: 24, interval: 0.25 },
      { enemy: 'shaman', count: 3, interval: 3, startAt: 4 },
      { enemy: 'orc', count: 10, interval: 0.9, startAt: 4.5 },
    ],
    [
      { enemy: 'harpy', count: 14, interval: 0.8 },
      { enemy: 'knight', count: 5, interval: 2.4, startAt: 4 },
    ],
    [
      { enemy: 'orc', count: 16, interval: 0.8 },
      { enemy: 'shaman', count: 5, interval: 2.6, startAt: 1 },
      { enemy: 'harpy', count: 8, interval: 1, startAt: 8 },
    ],
    [
      { enemy: 'knight', count: 9, interval: 1.8 },
      { enemy: 'wolf', count: 30, interval: 0.22, startAt: 3 },
      { enemy: 'harpy', count: 10, interval: 0.9, startAt: 10 },
    ],
    [
      { enemy: 'knight', count: 12, interval: 1.5 },
      { enemy: 'shaman', count: 6, interval: 2.2, startAt: 2 },
      { enemy: 'harpy', count: 18, interval: 0.7, startAt: 5 },
      { enemy: 'orc', count: 16, interval: 0.8, startAt: 8 },
    ],
  ],
};
