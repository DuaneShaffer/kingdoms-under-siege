import { describe, expect, it } from 'vitest';
import { rankName } from './data/towers';
import { finishBattle, marchOn, newRun, type RunState, takeFree } from './run';
import { runSummary, topTower } from './runSummary';
import { wordsToSeed } from './seedWords';
import type { GameStats, TowerRecord } from './sim/entities';

const seed = wordsToSeed('Amber-Heron-Ford')!;

const emptyTally = () => ({ raw: 0, rawIntoArmor: 0, absorbed: 0 });

function statsWith(...records: Partial<TowerRecord>[]): GameStats {
  const towers = new Map(records.map((r, i): [number, TowerRecord] => [i + 1, { kind: 'watchtower', branch: null, tier: 0, damage: 0, kills: 0, sold: false, ...r }]));
  return {
    towers,
    abilityDamage: 0,
    abilityKills: 0,
    leaksByWave: [],
    leaksByKind: {},
    armor: { arrow: emptyTally(), shell: emptyTally(), frost: emptyTally(), volley: emptyTally(), sally: emptyTally() },
    arrowArmorByKind: {},
    goldEarned: 0,
    goldSpent: 0,
    earlyCalls: 0,
    boonGains: {},
    honours: { marksman: 0, sapper: 0, winter: 0, steward: 0 },
    peakTowers: 0,
    lastStand: null,
    night: { towerSeconds: 0, darkSeconds: 0 },
  };
}

const stats = statsWith({ kind: 'bombard', damage: 2400, kills: 19 }, { kind: 'watchtower', branch: 0, tier: 2, damage: 1900, kills: 27 }, { kind: 'frost', damage: 300, kills: 2 });

describe('rank names', () => {
  it('names base towers and branch ranks', () => {
    expect(rankName('watchtower', null, 0)).toBe('Watchtower');
    expect(rankName('watchtower', 0, 1)).toBe('Longbow I');
    expect(rankName('bombard', 1, 2)).toBe('Scattershot II');
  });
});

describe('run summary', () => {
  it('describes a lost run with the wave it fell on and the top killer', () => {
    const lost = finishBattle(newRun(seed), false, 0);
    expect(runSummary(lost, { stats, wave: 8 })).toBe('Kingdoms Under Siege · Amber-Heron-Ford · fell at battle 1, wave 8 · Longbow II, 27 kills');
  });

  it('describes a won run', () => {
    let run: RunState = newRun(seed);
    for (let i = 0; i < 4; i++) run = marchOn(takeFree(finishBattle(run, true, run.lives - 1), 0));
    run = finishBattle(run, true, run.lives - 2);
    expect(run.status).toBe('won');
    expect(runSummary(run, { stats, wave: 10 })).toBe(`Kingdoms Under Siege · Amber-Heron-Ford · held all 5 battles, ${run.lives} lives left · Longbow II, 27 kills`);
  });

  it('describes a battle won mid-run', () => {
    const run = finishBattle(newRun(seed), true, 19);
    expect(runSummary(run, { stats, wave: 10 })).toContain('won battle 1 of 5, 19 lives left');
  });

  it('copes with no battle stats, no kills and old numeric seeds', () => {
    const lost = { ...finishBattle(newRun(1_500_000_000), false, 0) };
    expect(runSummary(lost)).toBe('Kingdoms Under Siege · 1500000000 · fell at battle 1');
    expect(runSummary(lost, { stats: statsWith({}), wave: 3 })).toBe('Kingdoms Under Siege · 1500000000 · fell at battle 1, wave 3');
  });

  it('adds the arms and Honours', () => {
    const run = { ...finishBattle(newRun(seed), false, 0), boons: ['fletchers', 'keen-eyes', 'quick-hands', 'masons'] };
    expect(runSummary(run, { stats, wave: 8 })).toBe(
      'Kingdoms Under Siege · Amber-Heron-Ford · fell at battle 1, wave 8 · Longbow II, 27 kills · Azure, three arrows Or, on a chief Gules a tower Argent · Marksman’s Honour',
    );
    const twoHonours = { ...run, boons: ['fletchers', 'keen-eyes', 'quick-hands', 'black-powder', 'wide-blast', 'shatter'] };
    expect(runSummary(twoHonours)).toMatch(/ · Marksman’s Honour, Sapper’s Honour$/);
    expect(runSummary({ ...run, boons: ['masons'] })).toBe('Kingdoms Under Siege · Amber-Heron-Ford · fell at battle 1 · Azure, a mullet Or, on a chief Gules a tower Argent');
  });

  it('breaks ties in kills by damage and uses singulars', () => {
    const tied = statsWith({ kind: 'frost', damage: 10, kills: 1 }, { kind: 'bombard', damage: 50, kills: 1 });
    expect(topTower(tied)?.kind).toBe('bombard');
    const won = { ...finishBattle(newRun(seed), true, 1) };
    expect(runSummary(won, { stats: tied, wave: 10 })).toBe('Kingdoms Under Siege · Amber-Heron-Ford · won battle 1 of 5, 1 life left · Bombard, 1 kill');
  });
});
