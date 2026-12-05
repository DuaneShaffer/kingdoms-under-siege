import { describe, expect, it } from 'vitest';
import { ALARM_SECONDS } from '../data/boons';
import { ENEMIES } from '../data/enemies';
import { SELL_REFUND_RATE, TOWERS } from '../data/towers';
import type { EnemyKind, WaveGroup } from '../data/types';
import type { Enemy, GameEvent } from './entities';
import { Game, NO_BUFF, reachOf, relayInspiration } from './game';
import { abilitySpecFor, kingdomEffectOf, NO_RULES, ruleEffectOf } from './loadout';
import { advance, advanceUntil, built, field, loadoutWith, ofType, untilEvent } from './testing';

const quiet = field([{ enemy: 'goblin', count: 1, interval: 1 }]);
const one = (enemy: EnemyKind): WaveGroup[] => [{ enemy, count: 1, interval: 1 }];
const chill = (enemy: Enemy) => Object.assign(enemy, { slowFactor: 0.6, slowTimeLeft: 60 });

function firstHit(enemy: EnemyKind, tower: 'watchtower' | 'bombard', boons: string[], prepare: (e: Enemy) => void = () => {}) {
  const game = new Game(field(one(enemy)), loadoutWith({ boons }));
  built(game, tower, tower === 'watchtower' ? -11 : -9, 1.5);
  game.startWave();
  advanceUntil(game, () => game.enemies.length > 0);
  const target = game.enemies[0];
  prepare(target);
  const events = untilEvent(game, 'enemyHit');
  return { game, target, events, hit: ofType(events, 'enemyHit')[0] };
}

describe('Tarred Arrows', () => {
  it('adds 35% to arrow hits on a chilled enemy, enough to bite through plate', () => {
    const tarred = firstHit('knight', 'watchtower', ['tarred-arrows'], chill);
    expect(tarred.hit).toMatchObject({ amount: 10, boost: 'tarred', projectile: 'arrow' });
    expect(tarred.game.stats.boonGains['tarred-arrows']).toBe(4);
    const control = firstHit('knight', 'watchtower', [], chill);
    expect(control.hit.amount).toBe(6);
    expect(control.hit).not.toHaveProperty('boost');
  });

  it('leaves unchilled enemies and other projectiles alone', () => {
    const unchilled = firstHit('knight', 'watchtower', ['tarred-arrows']);
    expect(unchilled.hit.amount).toBe(6);
    expect(unchilled.hit).not.toHaveProperty('boost');
    const shell = firstHit('orc', 'bombard', ['tarred-arrows'], chill);
    expect(shell.hit).toMatchObject({ amount: 27, projectile: 'shell' });
    expect(shell.hit).not.toHaveProperty('boost');
    expect(shell.game.stats.boonGains).toEqual({});
  });
});

describe('Shatter', () => {
  it('doubles a shell on a chilled enemy and breaks the chill', () => {
    const { game, target, events, hit } = firstHit('orc', 'bombard', ['shatter'], chill);
    expect(hit).toMatchObject({ amount: 55, boost: 'shatter', projectile: 'shell' });
    expect(target.slowFactor).toBe(1);
    expect(target.slowTimeLeft).toBe(0);
    expect(ofType(events, 'shattered')).toEqual([{ type: 'shattered', enemyId: target.id, x: expect.any(Number), z: expect.any(Number) }]);
    expect(game.stats.boonGains.shatter).toBe(28);
  });

  it('unchilled shells are unchanged', () => {
    const { events, hit } = firstHit('orc', 'bombard', ['shatter']);
    expect(hit.amount).toBe(27);
    expect(hit).not.toHaveProperty('boost');
    expect(ofType(events, 'shattered')).toEqual([]);
  });
});

describe('Bell-Ringers', () => {
  const leaky = (wolves: number) => field([], { waves: [[{ enemy: 'wolf', count: wolves, interval: 2 }], one('goblin')] });
  const cooldown = TOWERS.watchtower.stats.cooldown;

  function bellTower(wolves: number, boons = ['bell-ringers']) {
    const game = new Game(leaky(wolves), loadoutWith({ boons }));
    const tower = built(game, 'watchtower', 0, 8);
    game.startWave();
    return { game, tower };
  }

  it('a leak makes every tower shoot 50% faster for 5 seconds', () => {
    const { game, tower } = bellTower(1);
    const events = untilEvent(game, 'bellsRung');
    expect(ofType(events, 'bellsRung')).toEqual([{ type: 'bellsRung', fresh: true }]);
    expect(game.alarmLeft).toBe(ALARM_SECONDS);
    expect(game.alarmRateNow).toBe(0.5);
    expect(game.effectiveCooldown(tower)).toBeCloseTo(cooldown / 1.5);
    advance(game, ALARM_SECONDS + 0.05);
    expect(game.alarmLeft).toBe(0);
    expect(game.effectiveCooldown(tower)).toBe(cooldown);
  });

  it('cuts the cooldown already running when the bells first ring', () => {
    const { game, tower } = bellTower(1);
    const events: GameEvent[] = [];
    for (let i = 0; i < 60 * 60 && !ofType(events, 'bellsRung').length; i++) {
      tower.cooldownLeft = 0.6;
      game.update(1 / 60);
      events.push(...game.drainEvents());
    }
    expect(tower.cooldownLeft).toBeCloseTo(0.6 / 1.5 - 1 / 60);
  });

  it('a second leak restarts the bells rather than stacking', () => {
    const { game, tower } = bellTower(2);
    untilEvent(game, 'bellsRung');
    advance(game, 1);
    const second = untilEvent(game, 'bellsRung');
    expect(ofType(second, 'bellsRung')).toEqual([{ type: 'bellsRung', fresh: false }]);
    expect(game.alarmLeft).toBe(ALARM_SECONDS);
    expect(game.effectiveCooldown(tower)).toBeCloseTo(cooldown / 1.5);
  });

  it('without the boon a leak changes nothing', () => {
    const { game, tower } = bellTower(1, []);
    const events = untilEvent(game, 'enemyLeaked');
    expect(ofType(events, 'bellsRung')).toEqual([]);
    expect(game.alarmLeft).toBe(0);
    expect(game.effectiveCooldown(tower)).toBe(cooldown);
    expect(game.lives).toBe(quiet.lives - ENEMIES.wolf.livesCost);
  });
});

describe('Long Shadows', () => {
  const shadowed = () => new Game(quiet, loadoutWith({ boons: ['long-shadows'] }));
  const settle = (game: Game) => advance(game, 1 / 60);

  it('a lone tower reaches 25% farther until a neighbour stands within 2.5', () => {
    const game = shadowed();
    const lone = built(game, 'watchtower', 0, 3);
    settle(game);
    expect(reachOf(lone)).toBe(4.5);
    expect(lone.buff).toEqual({ damage: 0, rate: 0, range: 0.25, banners: 0 });
    const far = built(game, 'watchtower', 3, 3);
    settle(game);
    expect([reachOf(lone), reachOf(far)]).toEqual([4.5, 4.5]);
    game.sell(far.id);
    const neighbour = built(game, 'watchtower', 2, 3);
    settle(game);
    expect([reachOf(lone), reachOf(neighbour)]).toEqual([3.6, 3.6]);
    game.sell(neighbour.id);
    settle(game);
    expect(reachOf(lone)).toBe(4.5);
  });

  it('a banner counts as a neighbour but never gains range', () => {
    const game = shadowed();
    const banner = built(game, 'banner', -6, 3);
    settle(game);
    expect(banner.buff).toBe(NO_BUFF);
    const tower = built(game, 'watchtower', -4, 3);
    settle(game);
    expect(reachOf(tower)).toBe(3.6);
    expect(tower.buff).toMatchObject({ damage: 0.15, range: 0 });
    expect(reachOf(banner)).toBe(TOWERS.banner.stats.range);
  });

  it('towers shoot enemies in the extra reach', () => {
    function everTargets(boons: string[]): boolean {
      const game = new Game(field([{ enemy: 'goblin', count: 3, interval: 1 }]), loadoutWith({ boons }));
      const tower = built(game, 'watchtower', 0, 4);
      game.startWave();
      let targeted = false;
      for (let i = 0; i < 30 * 60 && !game.over; i++) {
        game.update(1 / 60);
        targeted ||= tower.targetId !== null;
      }
      return targeted;
    }
    expect(everTargets(['long-shadows'])).toBe(true);
    expect(everTargets([])).toBe(false);
  });

  it('rangeAt previews the lone reach for the ghost', () => {
    const game = shadowed();
    expect(game.rangeAt('watchtower', 0, 3)).toBe(4.5);
    built(game, 'watchtower', 0, 3);
    expect(game.rangeAt('watchtower', 2, 3)).toBe(3.6);
    expect(game.rangeAt('watchtower', 6, 3)).toBe(4.5);
    expect(game.rangeAt('banner', 6, 3)).toBe(TOWERS.banner.stats.range);
    expect(new Game(quiet, loadoutWith()).rangeAt('watchtower', 0, 3)).toBe(3.6);
  });

  it('reachOf scales range by the range buff', () => {
    const game = new Game(quiet, loadoutWith());
    const tower = built(game, 'watchtower', 0, 3);
    expect(reachOf(tower)).toBe(3.6);
    expect(reachOf({ ...tower, buff: { damage: 0, rate: 0, range: 0.25, banners: 0 } })).toBe(4.5);
  });
});

describe('Chain of Beacons', () => {
  function line(boons: string[], xs = [2, 3.5, 5]) {
    const game = new Game(quiet, loadoutWith({ boons }));
    const banner = built(game, 'banner', 0, 3);
    const towers = xs.map((x) => built(game, 'watchtower', x, 3));
    advance(game, 1 / 60);
    return { game, banner, towers };
  }

  it('passes inspiration down a line of towers 1.5 apart', () => {
    const { towers } = line(['beacons']);
    expect(towers.map((t) => t.buff.damage)).toEqual([0.15, 0.15, 0.15]);
    expect(towers.map((t) => !!t.buff.relayed)).toEqual([false, true, true]);
    expect(towers.map((t) => t.buff.banners)).toEqual([1, 0, 0]);
    expect(line([]).towers.map((t) => t.buff.damage)).toEqual([0.15, 0, 0]);
  });

  it('a gap wider than 1.5 breaks the chain', () => {
    const { towers } = line(['beacons'], [2, 3.5, 5, 7]);
    expect(towers[2].buff.damage).toBe(0.15);
    expect(towers[3].buff).toBe(NO_BUFF);
  });

  it('the chain carries the strongest inspiration in it', () => {
    const { game, banner, towers } = line(['beacons']);
    expect(game.upgrade(banner.id, 0)).toBe(true);
    advance(game, 1 / 60);
    expect(towers[2].buff).toMatchObject({ damage: 0.2, rate: 0.15, relayed: true });
  });

  it('one link only when BEACON_HOPS is 1', () => {
    const shooters = [2, 3.5, 5].map((x) => ({ x, z: 3 }));
    const direct = [
      { damage: 0.15, rate: 0, banners: 1 },
      { damage: 0, rate: 0, banners: 0 },
      { damage: 0, rate: 0, banners: 0 },
    ];
    expect(relayInspiration(shooters, direct, 1).map((b) => b.damage)).toEqual([0.15, 0.15, 0]);
    expect(relayInspiration(shooters, direct).map((b) => b.damage)).toEqual([0.15, 0.15, 0.15]);
  });
});

describe('Royal Engineers', () => {
  const twoWaves = field([], { waves: [one('goblin'), one('goblin')] });
  const cost = TOWERS.watchtower.cost;

  it('refunds everything between waves and 70% during one', () => {
    const game = new Game(twoWaves, loadoutWith({ boons: ['engineers'] }));
    const start = game.gold;
    const first = built(game, 'watchtower', 0, 3);
    expect(game.sellValue(first)).toBe(cost);
    game.sell(first.id);
    expect(game.gold).toBe(start);
    expect(game.stats.boonGains.engineers).toBe(cost - Math.floor(cost * SELL_REFUND_RATE));

    const tower = built(game, 'watchtower', 0, 3);
    game.startWave();
    expect(game.sellValue(tower)).toBe(Math.floor(cost * SELL_REFUND_RATE));
    advanceUntil(game, () => game.phase === 'planning');
    expect(game.phase).toBe('planning');
    expect(game.sellValue(tower)).toBe(cost);
  });

  it('without the boon it is 70% everywhere', () => {
    const game = new Game(twoWaves, loadoutWith());
    const tower = built(game, 'watchtower', 0, 3);
    expect(game.sellValue(tower)).toBe(Math.floor(cost * SELL_REFUND_RATE));
    game.sell(tower.id);
    expect(game.stats.boonGains).toEqual({});
  });
});

describe('Second Quiver', () => {
  it('holds two charges and refills them one at a time', () => {
    const game = new Game(quiet, loadoutWith({ boons: ['second-quiver'] }));
    expect(game.maxCharges('volley')).toBe(2);
    expect(game.abilityCharges.volley).toBe(2);
    expect(game.useAbility('volley', 0, 0)).toBe(true);
    expect(game.useAbility('volley', 0, 0)).toBe(true);
    expect(game.useAbility('volley', 0, 0)).toBe(false);
    advance(game, 40.05);
    expect(game.abilityCharges.volley).toBe(1);
    expect(game.abilityCooldowns.volley).toBeCloseTo(40, 0);
    advance(game, 40);
    expect(game.abilityCharges.volley).toBe(2);
    expect(game.abilityCooldowns.volley).toBe(0);
  });

  it('one charge without the boon, as before', () => {
    const game = new Game(quiet, loadoutWith());
    expect(game.maxCharges('volley')).toBe(1);
    expect(game.useAbility('volley', 0, 0)).toBe(true);
    expect(game.useAbility('volley', 0, 0)).toBe(false);
    expect(game.abilityCooldowns.volley).toBe(40);
    advance(game, 40.05);
    expect(game.abilityReady('volley')).toBe(true);
    expect(game.abilityCooldowns.volley).toBe(0);
  });

  it('gives the volley spec its charges', () => {
    const k = kingdomEffectOf([]);
    expect(abilitySpecFor('volley', k, ruleEffectOf(['second-quiver'])).charges).toBe(2);
    expect(abilitySpecFor('volley', k).charges).toBe(1);
    expect(abilitySpecFor('freeze', k, ruleEffectOf(['second-quiver'])).charges).toBeUndefined();
  });
});

function clearedRewards(wave: WaveGroup[], boons: string[], banner?: { x: number; z: number; lead?: boolean }) {
  const game = new Game(field(wave), loadoutWith({ boons }));
  if (banner) built(game, 'banner', banner.x, banner.z);
  game.startWave();
  advanceUntil(game, () => game.enemies.length === wave.reduce((n, g) => n + g.count, 0) && (!banner?.lead || game.enemies[0].x >= banner.x));
  game.drainEvents();
  game.debugClearEnemies();
  return { game, kills: ofType(game.drainEvents(), 'enemyKilled') };
}

describe('Ransom', () => {
  it('Armored Knights pay 10 more gold', () => {
    const { game, kills } = clearedRewards([...one('knight'), ...one('goblin')], ['ransom']);
    expect(Object.fromEntries(kills.map((k) => [k.kind, k.reward]))).toEqual({ knight: ENEMIES.knight.reward + 10, goblin: ENEMIES.goblin.reward });
    expect(kills.some((k) => 'gleaned' in k)).toBe(false);
    expect(game.stats.boonGains).toEqual({ ransom: 10 });
  });
});

describe('Gleaners', () => {
  it('kills inside a banner’s circle pay double', () => {
    const { game, kills } = clearedRewards([{ enemy: 'goblin', count: 2, interval: 3 }], ['gleaners'], { x: -6, z: 1.5, lead: true });
    const [lead, trailing] = kills;
    expect(lead).toMatchObject({ reward: 8, gleaned: true });
    expect(trailing.reward).toBe(4);
    expect(trailing).not.toHaveProperty('gleaned');
    expect(game.stats.boonGains).toEqual({ gleaners: 4 });
  });

  it('doubles Ransom and Bounty Hunters too', () => {
    const knight = clearedRewards(one('knight'), ['gleaners', 'ransom'], { x: -11, z: 1.5 });
    expect(knight.kills[0]).toMatchObject({ reward: 56, gleaned: true });
    expect(knight.game.stats.boonGains).toEqual({ ransom: 10, gleaners: 28 });
    const goblin = clearedRewards(one('goblin'), ['gleaners', 'bounty'], { x: -11, z: 1.5 });
    expect(goblin.kills[0]).toMatchObject({ reward: 10, gleaned: true });
  });
});

describe('ruleEffectOf', () => {
  it('sums rule effects and leaves the rest at zero', () => {
    expect(ruleEffectOf(['shatter', 'ransom'])).toEqual({ ...NO_RULES, chilledShellDamage: 1, knightRansom: 10 });
    expect(ruleEffectOf(['nope'])).toEqual(NO_RULES);
  });
});
