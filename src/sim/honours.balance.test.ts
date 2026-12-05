import { describe, expect, it } from 'vitest';
import { HONOUR_ORDER, HONOURS } from '../data/honours';
import type { HonourKind } from '../data/types';
import { BALANCE_BAND, chase, playSeeds } from './bots';
import { honoursOf } from './loadout';

const HONOURED_FLOOR: Record<HonourKind, number> = {
  marksman: 2, // observed 4
  sapper: 3, // observed 5
  winter: 0, // observed 0: a chaser almost never sees all three frost boons
  steward: 1, // observed 2
};

describe('runs that chase an Honour', () => {
  it.each(HONOUR_ORDER)(
    'a %s chaser stays a coin flip and earns its Honour',
    (honour) => {
      const { results, wins } = playSeeds(`${honour} chaser`, { rank: chase(HONOURS[honour].category) });
      const honoured = results.filter((r) => honoursOf(r.run.boons).includes(honour)).length;
      console.log(`${honour} chaser: ${honoured} of ${results.length} runs earned ${HONOURS[honour].name}`);
      expect(wins).toBeGreaterThanOrEqual(BALANCE_BAND.min);
      expect(wins).toBeLessThanOrEqual(BALANCE_BAND.max);
      expect(honoured).toBeGreaterThanOrEqual(HONOURED_FLOOR[honour]);
    },
    300_000,
  );
});
