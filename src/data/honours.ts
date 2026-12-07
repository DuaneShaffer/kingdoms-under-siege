import type { HonourKind, HonourSpec } from './types';

export const HONOUR_THRESHOLD = 3;
export const MARKSMAN_MULTIPLIER = 3;
export const CRATER = { slowFactor: 0.7, duration: 3, radiusScale: 0.6, linger: 0.25, cap: 16 } as const;
export const WINTER = { chilledSeconds: 6, frozenSeconds: 1 } as const;
export const STEWARD_CAP = { damage: 1, rate: 0.8 } as const;

export const HONOUR_ORDER: HonourKind[] = ['marksman', 'sapper', 'winter', 'steward'];

const TIMES: Partial<Record<number, string>> = { 2: 'double', 3: 'triple', 4: 'quadruple' };
const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const times = (n: number) => TIMES[n] ?? `${n}×`;
const countWord = (n: number) => COUNT_WORDS[n] ?? String(n);
const seconds = (n: number) => `${n} second${n === 1 ? '' : 's'}`;
const percent = (fraction: number) => `${Math.round(fraction * 100)}%`;

export const HONOURS: Record<HonourKind, HonourSpec> = {
  marksman: {
    kind: 'marksman',
    name: 'Marksman’s Honour',
    category: 'arrow',
    emblem: 'pheon',
    rule: `Each arrow tower’s first shot at an enemy deals ${times(MARKSMAN_MULTIPLIER)} damage.`,
    short: `first shot at each enemy deals ${times(MARKSMAN_MULTIPLIER)}`,
  },
  sapper: {
    kind: 'sapper',
    name: 'Sapper’s Honour',
    category: 'siege',
    emblem: 'mattock',
    rule: `Shells leave a crater that slows enemies on foot by ${percent(1 - CRATER.slowFactor)} for ${seconds(CRATER.duration)}.`,
    short: 'shells leave slowing craters',
  },
  winter: {
    kind: 'winter',
    name: 'Winter’s Honour',
    category: 'frost',
    emblem: 'icicles',
    rule: `An enemy chilled for ${seconds(WINTER.chilledSeconds)} straight freezes solid for ${seconds(WINTER.frozenSeconds)}.`,
    short: `${countWord(WINTER.chilledSeconds)} seconds chilled freezes solid`,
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
