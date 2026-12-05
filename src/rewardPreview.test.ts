import { describe, expect, it } from 'vitest';
import type { TowerKind } from './data/types';
import { previewReward, type OwnedTower } from './rewardPreview';
import type { RunState } from './run';

const run = (overrides: Partial<Pick<RunState, 'towers' | 'abilities' | 'boons' | 'lives'>> = {}) => ({
  towers: ['watchtower', 'bombard'] as TowerKind[],
  abilities: [],
  boons: [],
  lives: 18,
  ...overrides,
});

const longbowII: OwnedTower = { kind: 'watchtower', branch: 0, tier: 2 };
const watchtower: OwnedTower = { kind: 'watchtower', branch: null, tier: 0 };
const bombard: OwnedTower = { kind: 'bombard', branch: null, tier: 0 };
const boon = (id: string) => ({ type: 'boon', id }) as const;

describe('reward preview', () => {
  it('shows what a damage boon does to the towers you built', () => {
    expect(previewReward(boon('fletchers'), run(), [longbowII, longbowII, longbowII, watchtower])).toEqual([
      'Your 3 Longbow II towers: 60 → 72 damage',
      'Your Watchtower: 12 → 14 damage',
    ]);
  });

  it('stacks on boons you already hold', () => {
    expect(previewReward(boon('fletchers'), run({ boons: ['fletchers'] }), [longbowII])).toEqual(['Your Longbow II: 72 → 84 damage']);
  });

  it('falls back to the plain tower when none were built', () => {
    expect(previewReward(boon('wide-blast'), run(), [watchtower])).toEqual(['Bombard: blast 1 → 1.3']);
  });

  it('describes rate, range and flyer boons', () => {
    expect(previewReward(boon('quick-hands'), run(), [watchtower, watchtower])).toEqual(['Your 2 Watchtowers: 1.4 → 1.7 shots/s']);
    expect(previewReward(boon('keen-eyes'), run(), [watchtower])).toEqual(['Your Watchtower: range 3.6 → 4.1']);
    expect(previewReward(boon('skyward'), run(), [bombard])).toEqual(['Your Bombard: can now hit flyers']);
  });

  it('describes frost and banner boons', () => {
    const owned = run({ towers: ['watchtower', 'bombard', 'frost', 'banner'] });
    expect(previewReward(boon('bitter-cold'), owned, [{ kind: 'frost', branch: null, tier: 0 }])).toEqual(['Your Frost Tower: slows 40% → 52%']);
    expect(previewReward(boon('rallying-cry'), owned, [{ kind: 'banner', branch: 0, tier: 1 }])).toEqual(['Your War Drums I: +20% → +30% damage nearby, +15% → +22% speed nearby']);
  });

  it('prices discount boons per tower', () => {
    expect(previewReward(boon('masons'), run(), [])).toEqual(['Watchtower 70 → 62 gold (upgrades 12% off too)', 'Bombard 120 → 106 gold (upgrades 12% off too)']);
  });

  it('caps the number of lines', () => {
    const owned = run({ towers: ['watchtower', 'bombard', 'frost', 'banner'] });
    expect(previewReward(boon('drillmasters'), owned, [watchtower, bombard, longbowII, { kind: 'frost', branch: 1, tier: 2 }])).toHaveLength(3);
    expect(previewReward(boon('drillmasters'), owned, [watchtower, bombard], 10)).toHaveLength(3);
  });

  it('describes kingdom boons where there is something to compare', () => {
    expect(previewReward(boon('walls'), run(), [])).toEqual(['Castle: 18 → 23 lives']);
    expect(previewReward(boon('war-chest'), run(), [])).toEqual([]);
    expect(previewReward(boon('war-chest'), run({ boons: ['war-chest'] }), [])).toEqual(['Extra gold each battle: 75 → 150']);
    expect(previewReward(boon('couriers'), run({ abilities: ['volley', 'freeze'] }), [])).toEqual(['Volley: recharges in 40 → 30.8 s', "Winter's Breath: recharges in 75 → 57.7 s"]);
    expect(previewReward(boon('heavy-volley'), run({ abilities: ['volley'] }), [])).toEqual(['Volley: 70 → 112 damage, radius 2.2 → 2.6']);
    expect(previewReward(boon('deep-winter'), run({ abilities: ['freeze'] }), [])).toEqual(["Winter's Breath: lasts 4 → 8 s"]);
  });

  it('says nothing for new towers and abilities', () => {
    expect(previewReward({ type: 'tower', kind: 'frost' }, run(), [])).toEqual([]);
    expect(previewReward({ type: 'ability', kind: 'volley' }, run(), [])).toEqual([]);
  });
});
