import { describe, expect, it } from 'vitest';
import { BOONS } from '../data/boons';
import { HONOUR_ORDER, HONOURS } from '../data/honours';
import type { HonourKind } from '../data/types';
import { BALANCE_BAND, BALANCE_SEEDS, chase, marketRun, playSeeds, unsalliedLosses } from './bots';
import { boonCategory, honoursOf } from './loadout';

const HONOURED_FLOOR: Record<HonourKind, number> = {
  marksman: 3, // observed 5
  sapper: 4, // observed 6
  winter: 1, // observed 2
  steward: 1, // observed 1: support boons stay scarce even with towers first
};

const MARKET_FLOOR: Record<HonourKind, number> = {
  marksman: 9, // observed 10
  sapper: 10, // observed 11
  winter: 4, // observed 5
  steward: 2, // observed 3
};

describe('runs that chase an Honour', () => {
  it.each(HONOUR_ORDER)('a %s chaser can earn its Honour from the market alone', (honour) => {
    const { category } = HONOURS[honour];
    const honoured = BALANCE_SEEDS.filter((seed) => honoursOf(marketRun(seed, { rank: chase(category) }).boons).includes(honour)).length;
    console.log(`${honour} chaser at market: ${honoured} of ${BALANCE_SEEDS.length} runs could earn ${HONOURS[honour].name}`);
    expect(honoured).toBeGreaterThanOrEqual(MARKET_FLOOR[honour]);
  });

  it.each(HONOUR_ORDER)(
    'a %s chaser stays a coin flip, gathers its boons and earns its Honour',
    (honour) => {
      const { category, name } = HONOURS[honour];
      const { results, wins } = playSeeds(`${honour} chaser`, { rank: chase(category) });
      const honouredRuns = results.filter((r) => honoursOf(r.run.boons).includes(honour));
      const honoured = honouredRuns.length;
      const gathered = results.filter((r) => r.run.boons.some((id) => boonCategory(BOONS[id]) === category)).length;
      const fired = honouredRuns.reduce((n, r) => n + r.battles.reduce((m, b) => m + b.honours[honour], 0), 0);
      console.log(`${honour} chaser: ${gathered} of ${results.length} runs held ${category} boons, ${honoured} earned ${name}, which fired ${fired} times`);
      expect(wins).toBeGreaterThanOrEqual(BALANCE_BAND.min);
      expect(wins).toBeLessThanOrEqual(BALANCE_BAND.max);
      expect(gathered).toBeGreaterThanOrEqual(results.length / 4);
      expect(honoured).toBeGreaterThanOrEqual(HONOURED_FLOOR[honour]);
      if (honoured > 0) expect(fired).toBeGreaterThan(0);
      expect(unsalliedLosses(results)).toEqual([]);
    },
    300_000,
  );
});
