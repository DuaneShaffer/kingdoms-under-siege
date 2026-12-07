import { describe, expect, it } from 'vitest';
import { BOONS } from '../data/boons';
import { BALANCE_BAND, boonsFirst, playSeeds, synergy, synergyPlan, unsalliedLosses } from './bots';

describe('runs with stage 2 strategies', () => {
  it('are a coin flip for a builder who chases rule-boon synergies', () => {
    const { results, wins } = playSeeds('rule-boon synergies', { rank: synergy, plan: synergyPlan });
    const withRules = results.filter((r) => r.run.boons.some((id) => BOONS[id].rules)).length;
    console.log(`rule-boon synergies: ${withRules} of ${results.length} runs held a rule boon`);
    expect(withRules).toBeGreaterThanOrEqual(8);
    expect(wins).toBeGreaterThanOrEqual(BALANCE_BAND.min);
    expect(wins).toBeLessThanOrEqual(BALANCE_BAND.max);
    expect(unsalliedLosses(results)).toEqual([]);
  }, 300_000);

  it('are a coin flip for a builder sworn to Bare Walls who raises every levy', () => {
    const { results, wins } = playSeeds('a sworn levier', { rank: boonsFirst, vow: 'bare-walls', levy: true, reserve: 2 });
    expect(wins).toBeGreaterThanOrEqual(BALANCE_BAND.min);
    expect(wins).toBeLessThanOrEqual(BALANCE_BAND.max);
    expect(unsalliedLosses(results)).toEqual([]);
  }, 300_000);

  it('are a coin flip for a builder who reads the wind and the dark', () => {
    const { results, wins } = playSeeds('a builder who reads the wind and the dark', { rank: boonsFirst, weather: true });
    expect(wins).toBeGreaterThanOrEqual(BALANCE_BAND.min);
    expect(wins).toBeLessThanOrEqual(BALANCE_BAND.max);
    expect(unsalliedLosses(results)).toEqual([]);
  }, 300_000);
});
