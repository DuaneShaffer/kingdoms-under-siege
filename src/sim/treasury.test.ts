import { describe, expect, it } from 'vitest';
import { Game, LEVY_CROWNS, LEVY_GOLD, LEVY_MAX, MUSTER_CROWNS } from './game';
import { advance, field, loadoutWith } from './testing';

const quiet = field([{ enemy: 'goblin', count: 1, interval: 1 }]);

describe('the treasury', () => {
  it('Levy turns a Crown into gold, twice a battle at most', () => {
    const game = new Game(quiet, loadoutWith({ crowns: 5 }));
    const gold = game.gold;
    expect(game.levy()).toBe(true);
    expect(game.gold).toBe(gold + LEVY_GOLD);
    expect(game.levy()).toBe(true);
    expect(game.gold).toBe(gold + 2 * LEVY_GOLD);
    expect(game.levy()).toBe(false);
    expect(game.gold).toBe(gold + 2 * LEVY_GOLD);
    expect(game.crownsSpent).toBe(LEVY_MAX * LEVY_CROWNS);
    expect(game.crownsLeft).toBe(5 - LEVY_MAX * LEVY_CROWNS);
    expect(game.stats.goldEarned).toBe(2 * LEVY_GOLD);
    expect(game.drainEvents().filter((e) => e.type === 'levied')).toEqual([
      { type: 'levied', gold: LEVY_GOLD, leviesLeft: 1 },
      { type: 'levied', gold: LEVY_GOLD, leviesLeft: 0 },
    ]);
  });

  it('Levy needs a Crown', () => {
    const game = new Game(quiet, loadoutWith());
    expect(game.canLevy()).toBe(false);
    expect(game.levy()).toBe(false);
    expect(game.crownsSpent).toBe(0);
  });

  it('Muster the Reserves costs two Crowns and readies every ability', () => {
    const game = new Game(quiet, loadoutWith({ crowns: 3 }));
    game.useAbility('volley', 0, 0);
    game.useAbility('freeze');
    game.startWave();
    advance(game, 0.5);
    game.markEnemy(game.enemies[0].id);
    const markLeft = game.markCooldownLeft;
    game.drainEvents();
    expect(game.musterReserves()).toBe(true);
    expect(game.abilityCooldowns).toEqual({ volley: 0, freeze: 0 });
    expect(game.abilityReady('volley') && game.abilityReady('freeze')).toBe(true);
    expect(game.crownsSpent).toBe(MUSTER_CROWNS);
    expect(game.drainEvents()).toContainEqual({ type: 'reservesMustered', abilities: ['volley', 'freeze'] });
    expect(game.markCooldownLeft).toBe(markLeft);
  });

  it('Muster refuses when nothing is recovering, no abilities are owned, or the purse is short', () => {
    expect(new Game(quiet, loadoutWith({ crowns: 5 })).musterReserves()).toBe(false);
    const unarmed = new Game(quiet, loadoutWith({ crowns: 5, abilities: [] }));
    expect(unarmed.musterReserves()).toBe(false);
    const poor = new Game(quiet, loadoutWith({ crowns: MUSTER_CROWNS - 1 }));
    poor.useAbility('volley', 0, 0);
    expect(poor.canMusterReserves()).toBe(false);
    expect(poor.musterReserves()).toBe(false);
    expect(poor.crownsLeft).toBe(MUSTER_CROWNS - 1);
  });

  it('the treasury closes when the battle ends', () => {
    const game = new Game(quiet, loadoutWith({ crowns: 5 }));
    game.useAbility('volley', 0, 0);
    game.debugWin();
    expect(game.levy()).toBe(false);
    expect(game.musterReserves()).toBe(false);
    expect(game.crownsLeft).toBe(5);
  });
});

describe('the vow of Bare Walls', () => {
  it('refuses a seventh tower until one is sold', () => {
    const game = new Game(quiet, loadoutWith({ maxTowers: 6 }));
    const built = [-8, -6, -4, -2, 0, 2].map((x) => game.build('watchtower', x, 2));
    expect(built.every((t) => typeof t !== 'string')).toBe(true);
    expect(game.atTowerCap).toBe(true);
    expect(game.build('watchtower', 4, 2)).toBe('vow');
    const first = built[0];
    if (typeof first === 'string') throw new Error(first);
    game.sell(first.id);
    expect(game.build('watchtower', 4, 2)).not.toBeTypeOf('string');
    expect(game.stats.peakTowers).toBe(6);
  });

  it('places no cap without the vow', () => {
    const game = new Game(quiet, loadoutWith());
    for (const x of [-8, -6, -4, -2, 0, 2, 4]) expect(game.build('watchtower', x, 2)).not.toBeTypeOf('string');
    expect(game.atTowerCap).toBe(false);
    expect(game.stats.peakTowers).toBe(7);
  });
});
