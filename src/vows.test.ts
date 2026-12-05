import { describe, expect, it } from 'vitest';
import { isVowId, judgeVow, VOW_ORDER, VOWS, vowLoadout, vowProgress, type VowTally, type VowWatch } from './vows';

const tally = (t: Partial<VowTally> = {}): VowTally => ({ leaks: 0, earlyCalls: 0, peakTowers: 0, ...t });
const watch = (t: Partial<VowWatch> = {}): VowWatch => ({ leaks: 0, earlyCalls: 0, towers: 0, ...t });

describe('vows', () => {
  it('Not One Stone pays for a clean battle and costs Crowns after any leak', () => {
    expect(judgeVow('not-one-stone', tally())).toEqual({ id: 'not-one-stone', kept: true, crowns: 3 });
    expect(judgeVow('not-one-stone', tally({ leaks: 1 }))).toEqual({ id: 'not-one-stone', kept: false, crowns: -2 });
  });

  it('By the Third Bell pays once enough waves are called early', () => {
    expect(judgeVow('third-bell', tally({ earlyCalls: 6 }))).toEqual({ id: 'third-bell', kept: true, crowns: 3 });
    expect(judgeVow('third-bell', tally({ earlyCalls: 9 }))!.crowns).toBe(3);
    expect(judgeVow('third-bell', tally({ earlyCalls: 5 }))).toEqual({ id: 'third-bell', kept: false, crowns: 0 });
  });

  it('Bare Walls pays when the field never held too many towers', () => {
    expect(judgeVow('bare-walls', tally({ peakTowers: 7 }))).toEqual({ id: 'bare-walls', kept: true, crowns: 3 });
    expect(judgeVow('bare-walls', tally({ peakTowers: 8 }))).toEqual({ id: 'bare-walls', kept: false, crowns: 0 });
  });

  it('judge no vow as nothing and cap towers only for Bare Walls', () => {
    expect(judgeVow(null, tally({ leaks: 5 }))).toBeNull();
    expect(vowLoadout('bare-walls')).toEqual({ maxTowers: 7 });
    expect(vowLoadout('third-bell')).toEqual({});
    expect(vowLoadout(null)).toEqual({});
  });

  it('report progress during the battle', () => {
    expect(vowProgress('not-one-stone', watch())).toEqual({ state: 'holding', label: 'No foe through' });
    expect(vowProgress('not-one-stone', watch({ leaks: 2 }))).toEqual({ state: 'broken', label: 'A foe reached the walls' });
    expect(vowProgress('third-bell', watch({ earlyCalls: 2 }))).toEqual({ state: 'holding', label: '2 of 6 called early' });
    expect(vowProgress('third-bell', watch({ earlyCalls: 6 }))).toEqual({ state: 'kept', label: '6 of 6 called early' });
    expect(vowProgress('third-bell', watch({ earlyCalls: 8 }))).toEqual({ state: 'kept', label: '6 of 6 called early' });
    expect(vowProgress('bare-walls', watch({ towers: 4 }))).toEqual({ state: 'holding', label: '4 of 7 towers' });
  });

  it('state their terms from the tunable limits', () => {
    expect(VOWS['third-bell'].terms).toBe('Call six waves early.');
    expect(VOWS['bare-walls'].terms).toBe('Hold the field with seven towers at most.');
  });

  it('recognise only known vow ids', () => {
    for (const id of VOW_ORDER) expect(isVowId(id)).toBe(true);
    expect(isVowId('oath-of-silence')).toBe(false);
    expect(isVowId(null)).toBe(false);
    expect(isVowId(3)).toBe(false);
  });
});
