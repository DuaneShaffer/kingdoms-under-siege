import { describe, expect, it } from 'vitest';
import { newRun, type Reward, RUN_LENGTH } from '../run';
import { boonsFirst, chase, marketRun, type RunResult, SKIP, synergy, unsalliedLosses } from './bots';

const boon = (id: string): Reward => ({ type: 'boon', id });

describe('the synergy bot', () => {
  const run = newRun(1);

  it('prefers a rule boon over a number boon it likes as much', () => {
    expect(synergy(boon('bell-ringers'), run)).toBeLessThan(synergy(boon('black-powder'), run));
    expect(synergy(boon('ransom'), run)).toBeLessThan(synergy(boon('bitter-cold'), { ...run, boons: ['shatter'] }));
  });

  it('still skips the rule boons it cannot use', () => {
    expect(synergy(boon('engineers'), run)).toBe(SKIP);
    expect(synergy(boon('long-shadows'), run)).toBe(SKIP);
  });
});

describe('the market', () => {
  it('shops through every reward screen of a run without fighting', () => {
    const run = marketRun(2003, { rank: boonsFirst });
    expect(run).toMatchObject({ status: 'battle', battle: RUN_LENGTH - 1 });
    expect(run.boons.length).toBeGreaterThanOrEqual(RUN_LENGTH);
    expect(marketRun(2003, { rank: boonsFirst })).toEqual(run);
    expect(marketRun(2003, { rank: chase('frost') })).not.toEqual(run);
  });
});

describe('the balance invariants', () => {
  const result = (seed: number, status: 'won' | 'lost', sallied: boolean[]): RunResult => ({
    run: { ...newRun(seed), status },
    livesAfterBattle: [],
    crownsEarned: [],
    purchases: 0,
    battles: sallied.map((s) => ({
      level: 'ashford',
      won: !s,
      boonGains: {},
      honours: { marksman: 0, sapper: 0, winter: 0, steward: 0 },
      sallied: s,
      sallyKills: 0,
      night: { towerSeconds: 0, darkSeconds: 0 },
      nightLeaks: 0,
    })),
  });

  it('names the lost runs that never sallied', () => {
    expect(unsalliedLosses([result(1, 'lost', [false, true]), result(2, 'lost', [false, false]), result(3, 'won', [false]), result(4, 'lost', [])])).toEqual([2, 4]);
  });
});
