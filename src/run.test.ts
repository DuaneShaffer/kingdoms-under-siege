import { describe, expect, it } from 'vitest';
import { BOONS } from './data/boons';
import { boonEligible, chooseReward, finishBattle, loadoutFor, newRun, RUN_LENGTH, RUN_LIVES, type RunState } from './run';

const winThrough = (run: RunState, battles: number): RunState => {
  for (let i = 0; i < battles; i++) run = chooseReward(finishBattle(run, true, run.lives), finishBattle(run, true, run.lives).offer[0]);
  return run;
};

describe('runs', () => {
  it('start at Ashford with the basic towers and a full castle', () => {
    const run = newRun(1);
    expect(run.battles).toHaveLength(RUN_LENGTH);
    expect(run.battles[0]).toBe('ashford');
    expect(run.battles[3]).not.toBe(run.battles[2]);
    expect(run.towers).toEqual(['watchtower', 'bombard']);
    expect(run.abilities).toEqual([]);
    expect(run.lives).toBe(RUN_LIVES);
  });

  it('carry lives between battles and offer three distinct rewards, led by an unlock', () => {
    const run = finishBattle(newRun(2), true, 13);
    expect(run.status).toBe('reward');
    expect(run.lives).toBe(13);
    expect(run.offer).toHaveLength(3);
    expect(new Set(run.offer.map((r) => JSON.stringify(r))).size).toBe(3);
    expect(['tower', 'ability']).toContain(run.offer[0].type);
    expect(loadoutFor(run).lives).toBe(13);
  });

  it('are deterministic for a seed', () => {
    expect(finishBattle(newRun(7), true, 20).offer).toEqual(finishBattle(newRun(7), true, 20).offer);
  });

  it('apply the chosen reward and move to the next battle', () => {
    const offered = finishBattle(newRun(3), true, 20);
    const next = chooseReward(offered, { type: 'tower', kind: 'frost' });
    expect(next.battle).toBe(1);
    expect(next.status).toBe('battle');
    expect(next.towers).toEqual(['watchtower', 'bombard', 'frost']);
    expect(loadoutFor(next).freeTowers).toEqual(['frost']);
    const healed = chooseReward(finishBattle(next, true, 9), { type: 'boon', id: 'walls' });
    expect(healed.lives).toBe(14);
  });

  it('only offer boons that do something for this run', () => {
    const base = { towers: ['watchtower', 'bombard'] as const, abilities: [], boons: [] };
    const run = { ...base, towers: [...base.towers] };
    expect(boonEligible(BOONS['bitter-cold'], run)).toBe(false);
    expect(boonEligible(BOONS['fletchers'], run)).toBe(true);
    expect(boonEligible(BOONS['couriers'], run)).toBe(false);
    expect(boonEligible(BOONS['fletchers'], { ...run, boons: ['fletchers'] })).toBe(false);
    expect(boonEligible(BOONS['walls'], { ...run, boons: ['walls'] })).toBe(true);
  });

  it('end in victory after the last battle and in defeat on any loss', () => {
    const last = winThrough(newRun(4), RUN_LENGTH - 1);
    expect(last.battle).toBe(RUN_LENGTH - 1);
    expect(finishBattle(last, true, 5).status).toBe('won');
    expect(finishBattle(newRun(4), false, 0).status).toBe('lost');
  });
});
