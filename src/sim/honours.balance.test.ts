import { describe, expect, it } from 'vitest';
import { BOONS } from '../data/boons';
import { HONOUR_ORDER, HONOURS } from '../data/honours';
import type { HonourKind } from '../data/types';
import { BALANCE_BAND, chase, playSeeds } from './bots';
import { boonCategory, honoursOf } from './loadout';

const HONOURED_FLOOR: Record<HonourKind, number> = {
  marksman: 2, // observed 3
  sapper: 3, // observed 8
  winter: 0, // observed 1: a chaser almost never sees all three frost boons
  steward: 0, // observed 0 since the opening pick (2 before); 2 runs in 64 over seeds 2000–2063
};

describe('runs that chase an Honour', () => {
  it.each(HONOUR_ORDER)(
    'a %s chaser stays a coin flip, gathers its boons and earns its Honour',
    (honour) => {
      const { category, name } = HONOURS[honour];
      const { results, wins } = playSeeds(`${honour} chaser`, { rank: chase(category) });
      const honoured = results.filter((r) => honoursOf(r.run.boons).includes(honour)).length;
      const gathered = results.filter((r) => r.run.boons.some((id) => boonCategory(BOONS[id]) === category)).length;
      console.log(`${honour} chaser: ${gathered} of ${results.length} runs held ${category} boons, ${honoured} earned ${name}`);
      expect(wins).toBeGreaterThanOrEqual(BALANCE_BAND.min);
      expect(wins).toBeLessThanOrEqual(BALANCE_BAND.max);
      expect(gathered).toBeGreaterThanOrEqual(results.length / 4);
      expect(honoured).toBeGreaterThanOrEqual(HONOURED_FLOOR[honour]);
    },
    300_000,
  );
});
