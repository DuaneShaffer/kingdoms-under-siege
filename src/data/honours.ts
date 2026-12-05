import type { HonourKind, HonourSpec } from './types';

export const HONOUR_THRESHOLD = 3;
export const MARKSMAN_MULTIPLIER = 3;
export const CRATER = { slowFactor: 0.7, duration: 3, radiusScale: 0.6, linger: 0.25, cap: 16 } as const;
export const WINTER = { chilledSeconds: 6, frozenSeconds: 1 } as const;
export const STEWARD_CAP = { damage: 1, rate: 0.8 } as const;

export const HONOUR_ORDER: HonourKind[] = ['marksman', 'sapper', 'winter', 'steward'];

export const HONOURS: Record<HonourKind, HonourSpec> = {
  marksman: {
    kind: 'marksman',
    name: 'Marksman’s Honour',
    category: 'arrow',
    emblem: 'pheon',
    rule: 'Each arrow tower’s first shot at an enemy deals triple damage.',
    short: 'first shot at each enemy deals triple',
  },
  sapper: {
    kind: 'sapper',
    name: 'Sapper’s Honour',
    category: 'siege',
    emblem: 'mattock',
    rule: 'Shells leave a crater that slows enemies on foot by 30% for 3 seconds.',
    short: 'shells leave slowing craters',
  },
  winter: {
    kind: 'winter',
    name: 'Winter’s Honour',
    category: 'frost',
    emblem: 'icicles',
    rule: 'An enemy chilled for 6 seconds straight freezes solid for 1 second.',
    short: 'six seconds chilled freezes solid',
  },
  steward: {
    kind: 'steward',
    name: 'Steward’s Honour',
    category: 'support',
    emblem: 'staff',
    rule: 'War Banner auras add together instead of only the strongest counting.',
    short: 'banner auras stack',
  },
};
