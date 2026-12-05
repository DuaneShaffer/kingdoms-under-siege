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

  it('shows what a rule boon does to chilled enemies', () => {
    const owned = run({ towers: ['watchtower', 'bombard', 'frost'] });
    expect(previewReward(boon('tarred-arrows'), owned, [longbowII, longbowII, longbowII])).toEqual(['Your 3 Longbow II towers: 60 → 81 damage to chilled enemies']);
    expect(previewReward(boon('tarred-arrows'), { ...owned, boons: ['fletchers'] }, [longbowII, longbowII, longbowII])[0]).toBe(
      'Your 3 Longbow II towers: 72 → 97 damage to chilled enemies',
    );
    expect(previewReward(boon('shatter'), owned, [bombard])).toEqual(['Your Bombard: 28 → 56 damage to chilled enemies']);
  });

  it('shows the alarm rate and the lone reach', () => {
    expect(previewReward(boon('bell-ringers'), run(), [watchtower, watchtower])[0]).toBe('Your 2 Watchtowers: 1.4 → 2.1 shots/s for 5 s after a leak');
    expect(previewReward(boon('long-shadows'), run(), [watchtower])).toEqual([
      'Your Watchtower: range 3.6 → 4.5 standing alone',
      'Bombard: range 3.4 → 4.3 standing alone',
    ]);
    const withBanner = run({ towers: ['watchtower', 'bombard', 'frost', 'banner'] });
    expect(previewReward(boon('long-shadows'), withBanner, [{ kind: 'banner', branch: null, tier: 0 }]).some((l) => l.includes('War Banner'))).toBe(false);
  });

  it('shows gold, refunds and charges from rule boons', () => {
    expect(previewReward(boon('ransom'), run(), [])).toEqual(['Armored Knight: 18 → 28 gold']);
    expect(previewReward(boon('ransom'), run({ boons: ['bounty'] }), [])).toEqual(['Armored Knight: 19 → 29 gold']);
    const banner = run({ towers: ['watchtower', 'bombard', 'banner'] });
    expect(previewReward(boon('gleaners'), banner, [])).toEqual(['Kills near a War Banner: Goblin 4 → 8 gold, Armored Knight 18 → 36 gold']);
    expect(previewReward(boon('engineers'), run(), [])).toEqual(['Selling between waves: 70% → 100% back']);
    expect(previewReward(boon('second-quiver'), run({ abilities: ['volley'] }), [])).toEqual(['Volley: 1 → 2 charges']);
    expect(previewReward(boon('beacons'), banner, [{ kind: 'banner', branch: null, tier: 0 }])).toEqual([]);
  });

  it('stacks Ransom and Bounty Hunters under Gleaners', () => {
    const banner = run({ towers: ['watchtower', 'bombard', 'banner'], boons: ['ransom', 'bounty'] });
    expect(previewReward(boon('gleaners'), banner, [])).toEqual(['Kills near a War Banner: Goblin 5 → 10 gold, Armored Knight 29 → 58 gold']);
  });

  it('leads with an Honour the boon completes', () => {
    const lines = previewReward(boon('quick-hands'), run({ boons: ['fletchers', 'keen-eyes'] }), [watchtower]);
    expect(lines[0]).toBe('Earns Marksman’s Honour: first shot at each enemy deals triple');
    expect(lines).toHaveLength(2);
  });

  it('hints when one more boon of a kind would earn an Honour', () => {
    expect(previewReward(boon('keen-eyes'), run({ boons: ['fletchers'] }), [watchtower])).toEqual([
      'Your Watchtower: range 3.6 → 4.1',
      'One more arrow boon earns Marksman’s Honour',
    ]);
    const banner = run({ towers: ['watchtower', 'bombard', 'banner'], boons: ['rallying-cry'] });
    expect(previewReward(boon('beacons'), banner, [])).toEqual(['One more banner boon earns Steward’s Honour']);
    expect(previewReward(boon('keen-eyes'), run(), [watchtower])).toEqual(['Your Watchtower: range 3.6 → 4.1']);
    expect(previewReward(boon('masons'), run({ boons: ['fletchers'] }), [])).toHaveLength(2);
  });

  it('says nothing for new towers and abilities', () => {
    expect(previewReward({ type: 'tower', kind: 'frost' }, run(), [])).toEqual([]);
    expect(previewReward({ type: 'ability', kind: 'volley' }, run(), [])).toEqual([]);
  });
});
