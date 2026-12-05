import { describe, expect, it } from 'vitest';
import { CRATER } from '../data/honours';
import { SELL_REFUND_RATE, TOWERS } from '../data/towers';
import type { WaveGroup } from '../data/types';
import type { Enemy } from './entities';
import { chilled, Game } from './game';
import type { VeteranOrder } from './loadout';
import { advance, advanceUntil, built, field, loadoutWith, ofType, untilEvent } from './testing';

const quiet = field([{ enemy: 'goblin', count: 1, interval: 1 }]);
const lone = (enemy: 'orc' | 'knight'): WaveGroup[] => [{ enemy, count: 1, interval: 1 }];

function spawned(wave: WaveGroup[], boons: string[], tower: 'watchtower' | 'bombard', prepare: (e: Enemy) => void = () => {}) {
  const game = new Game(field(wave), loadoutWith({ boons }));
  built(game, tower, tower === 'watchtower' ? -11 : -9, 1.5);
  game.startWave();
  advanceUntil(game, () => game.enemies.length > 0);
  const enemy = game.enemies[0];
  prepare(enemy);
  return { game, enemy };
}

describe('rule and Honour combinations', () => {
  it('Marksman and Tarred multiply on a chilled first shot', () => {
    const { game } = spawned(lone('knight'), ['keen-eyes', 'quick-hands', 'tarred-arrows'], 'watchtower', (k) => Object.assign(k, { slowFactor: 0.6, slowTimeLeft: 60 }));
    expect(game.honours.has('marksman')).toBe(true);
    const hits = ofType(untilEvent(game, 'enemyHit', 2), 'enemyHit');
    expect(hits.map((e) => e.amount)).toEqual([43, 10]);
    expect(hits[0]).toMatchObject({ boost: 'tarred', honour: 'marksman' });
    expect(hits[1]).toMatchObject({ boost: 'tarred' });
    expect(hits[1]).not.toHaveProperty('honour');
  });

  it('a crater slows but never chills', () => {
    const { game, enemy: orc } = spawned(lone('orc'), ['wide-blast', 'skyward', 'shatter'], 'bombard');
    expect(game.honours.has('sapper')).toBe(true);
    game.craters.push({ x: 0, z: 0, radius: 30, timeLeft: 60 });
    advance(game, 1 / 60);
    expect(orc.speedFactor).toBe(CRATER.slowFactor);
    expect(chilled(orc)).toBe(false);
    const events = untilEvent(game, 'enemyHit', 2);
    expect(ofType(events, 'enemyHit').map((e) => e.amount)).toEqual([27, 27]);
    expect(ofType(events, 'craterFormed').length).toBeGreaterThan(0);
    expect(ofType(events, 'shattered')).toEqual([]);
  });

  it('Shatter breaks a Winter freeze', () => {
    const { game, enemy: orc } = spawned(lone('orc'), ['shatter'], 'bombard', (o) => Object.assign(o, { frozenTimeLeft: 60, chilledFor: 3, slowFactor: 0.45, slowTimeLeft: 5 }));
    const events = untilEvent(game, 'enemyHit');
    expect(ofType(events, 'enemyHit')[0]).toMatchObject({ amount: 55, boost: 'shatter' });
    expect(ofType(events, 'shattered')).toHaveLength(1);
    expect([orc.frozenTimeLeft, orc.chilledFor, orc.slowTimeLeft, orc.slowFactor]).toEqual([0, 0, 0, 1]);
    expect(chilled(orc)).toBe(false);
  });

  it('Steward stacks direct auras and the Chain relays the stacked value without adding to it', () => {
    const game = new Game(quiet, loadoutWith({ boons: ['royal-charter', 'beacons', 'gleaners'] }));
    built(game, 'banner', -1.5, 4);
    built(game, 'banner', -1.5, 2.5);
    const inner = built(game, 'watchtower', 0, 4);
    const outer = built(game, 'watchtower', 1.5, 4);
    advance(game, 1 / 60);
    expect(inner.buff).toEqual({ damage: 0.3, rate: 0, range: 0, banners: 2 });
    expect(outer.buff).toEqual({ damage: 0.3, rate: 0, range: 0, banners: 0, relayed: true });
  });

  it('Muster refills a Second Quiver', () => {
    const game = new Game(quiet, loadoutWith({ boons: ['second-quiver'], crowns: 2 }));
    expect(game.useAbility('volley', 0, 0)).toBe(true);
    expect(game.useAbility('volley', 0, 0)).toBe(true);
    expect(game.abilityCharges.volley).toBe(0);
    expect(game.musterReserves()).toBe(true);
    expect(game.abilityCharges.volley).toBe(2);
    expect(game.abilityCooldowns.volley).toBe(0);
    expect(game.crownsLeft).toBe(0);
  });

  it('a Veteran’s refund covers only its upgrades, even with Royal Engineers', () => {
    const longbow: VeteranOrder = { kind: 'watchtower', branch: 0, tier: 1, kills: 27, from: 'ashford' };
    const upgradeCost = TOWERS.watchtower.branches[0].tiers[1].cost;
    function refundAfterUpgrade(boons: string[]): number {
      const game = new Game(quiet, loadoutWith({ boons, veteran: longbow }));
      const tower = game.placeVeteran(0, 2);
      if (!tower || typeof tower === 'string') throw new Error(`could not place: ${tower}`);
      expect(game.upgrade(tower.id, 0)).toBe(true);
      return game.sellValue(tower);
    }
    expect(refundAfterUpgrade(['engineers'])).toBe(upgradeCost);
    expect(refundAfterUpgrade([])).toBe(Math.floor(upgradeCost * SELL_REFUND_RATE));
  });

  it('Bell-Ringers adds to a War Drums rate', () => {
    const game = new Game(field([], { waves: [[{ enemy: 'wolf', count: 1, interval: 1 }], [{ enemy: 'goblin', count: 1, interval: 1 }]] }), loadoutWith({ boons: ['bell-ringers'] }));
    const banner = built(game, 'banner', 0, 8);
    expect(game.upgrade(banner.id, 0)).toBe(true);
    const tower = built(game, 'watchtower', 1.5, 8);
    game.startWave();
    untilEvent(game, 'bellsRung');
    expect(tower.buff.rate).toBe(0.15);
    expect(game.effectiveCooldown(tower)).toBeCloseTo(TOWERS.watchtower.stats.cooldown / (1 + 0.15 + 0.5));
  });
});
