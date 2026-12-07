import type { Lighting } from './types';

export const ONE_DAY: readonly Lighting[] = ['morning', 'morning', 'morning', 'noon', 'noon', 'noon', 'noon', 'dusk', 'dusk', 'night'];
export const WIND_TURN_WAVE = 6;
export const WIND_TURNS = [3, 4, 5] as const;
export const WIND = { reach: 0.12 } as const;
export const NIGHT = { rangeLoss: 0.25, lightReach: 3, wallReach: 1.25, shellSeconds: 4, volleySeconds: 6, mergeRadius: 1, cap: 24 } as const;
export const CASTLE_REACH = NIGHT.lightReach + NIGHT.wallReach;
export const TITLE_WIND_FROM = 6;
const S = Math.SQRT1_2;
export const WIND_FROM = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const;
// Downwind unit vector for each "from" quarter. North is −z, as the HUD's gate names already use.
export const DOWNWIND: readonly (readonly [number, number])[] = [[0, 1], [-S, S], [-1, 0], [-S, -S], [0, -1], [S, -S], [1, 0], [S, S]];
