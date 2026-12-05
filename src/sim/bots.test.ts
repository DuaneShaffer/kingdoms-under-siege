import { describe, expect, it } from 'vitest';
import { newRun, type Reward } from '../run';
import { SKIP, synergy } from './bots';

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
