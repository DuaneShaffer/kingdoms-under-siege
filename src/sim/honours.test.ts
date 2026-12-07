import { describe, expect, it } from 'vitest';
import { BOONS } from '../data/boons';
import { ENEMIES } from '../data/enemies';
import { CRATER, HONOURS, MARKSMAN_MULTIPLIER, STEWARD_CAP, WINTER } from '../data/honours';
import type { GameEvent } from './entities';
import { Game } from './game';
import { boonCategory, honoursOf, round2 } from './loadout';
import { advance, advanceUntil, built, field, loadoutWith, ofType, untilEvent } from './testing';

describe('Honours', () => {
  it('counts tower-scoped boons toward their category', () => {
    const categoryOf = (id: string) => boonCategory(BOONS[id]);
    expect(categoryOf('skyward')).toBe('siege');
    expect(categoryOf('royal-charter')).toBe('support');
    expect(categoryOf('beacons')).toBe('support');
    expect(categoryOf('gleaners')).toBe('support');
    expect(categoryOf('tarred-arrows')).toBe('arrow');
    expect(categoryOf('shatter')).toBe('siege');
    for (const id of ['masons', 'walls', 'couriers', 'bell-ringers']) expect(categoryOf(id), id).toBeNull();
  });

  it('grants an Honour on the third boon of a category, and only then', () => {
    expect(honoursOf(['fletchers', 'keen-eyes'])).toEqual([]);
    expect(honoursOf(['fletchers', 'keen-eyes', 'quick-hands'])).toEqual(['marksman']);
    expect(honoursOf(['fletchers', 'keen-eyes', 'fletchers', 'masons', 'drillmasters', 'bounty'])).toEqual([]);
    expect(honoursOf(['gleaners', 'beacons', 'royal-charter', 'black-powder', 'wide-blast', 'shatter', 'fletchers'])).toEqual(['sapper', 'steward']);
  });

  it('states each Honour’s numbers from its constants', () => {
    const multiplier = MARKSMAN_MULTIPLIER === 3 ? 'triple' : `${MARKSMAN_MULTIPLIER}×`;
    expect(HONOURS.marksman.rule).toContain(`deals ${multiplier} damage`);
    expect(HONOURS.marksman.short).toContain(multiplier);
    expect(HONOURS.sapper.rule).toContain(`by ${Math.round((1 - CRATER.slowFactor) * 100)}% for ${CRATER.duration} seconds`);
    expect(HONOURS.winter.rule).toContain(`chilled for ${WINTER.chilledSeconds} seconds straight freezes solid for ${WINTER.frozenSeconds} second`);
    expect(HONOURS.winter.short).toMatch(WINTER.chilledSeconds === 6 ? /^six seconds/ : new RegExp(`^${WINTER.chilledSeconds} seconds`));
  });
});

describe('Marksman’s Honour', () => {
  const marksmen = ['keen-eyes', 'quick-hands', 'fletchers'];

  it('triples each arrow tower’s first shot at each enemy', () => {
    const game = new Game(field([{ enemy: 'orc', count: 2, interval: 3 }]), loadoutWith({ boons: marksmen }));
    expect(game.honours.has('marksman')).toBe(true);
    const first = built(game, 'watchtower', -11, 1.5);
    const tripled = 3 * game.effectiveDamage(first) - ENEMIES.orc.armor;
    const plain = game.effectiveDamage(first) - ENEMIES.orc.armor;
    const events: GameEvent[] = [];
    const hitsOn = (id: number) => ofType(events, 'enemyHit').filter((e) => e.enemyId === id);
    game.startWave();
    advanceUntil(game, () => game.enemies.length > 0);
    const a = game.enemies[0].id;
    for (let i = 0; i < 600 && hitsOn(a).length < 2; i++) advance(game, 1 / 60, events);
    expect(hitsOn(a).map((e) => e.amount)).toEqual([tripled, plain]);

    built(game, 'watchtower', -9, 1.5);
    const before = hitsOn(a).length;
    advance(game, 30, events);
    expect(game.phase).toBe('won');
    expect(hitsOn(a).slice(before).filter((e) => e.amount === tripled)).toHaveLength(1);
    const b = ofType(events, 'enemyHit').find((e) => e.enemyId !== a)!.enemyId;
    expect(hitsOn(b)[0].amount).toBe(tripled);
    expect(hitsOn(b).filter((e) => e.amount === tripled)).toHaveLength(2);

    const hits = ofType(events, 'enemyHit');
    for (const hit of hits) expect(hit.honour === 'marksman').toBe(hit.amount === tripled);
    expect(game.stats.honours.marksman).toBe(hits.filter((e) => e.honour).length);
    expect(game.stats.honours.marksman).toBe(4);
  });

  it('needs all three arrow boons and leaves shells, frost and Volley alone', () => {
    const two = new Game(field([{ enemy: 'orc', count: 1, interval: 1 }]), loadoutWith({ boons: ['keen-eyes', 'quick-hands'] }));
    expect(two.honours.has('marksman')).toBe(false);
    built(two, 'watchtower', -11, 1.5);
    two.startWave();
    expect(ofType(untilEvent(two, 'enemyHit'), 'enemyHit')[0]).toMatchObject({ amount: 11 });

    const game = new Game(field([{ enemy: 'orc', count: 1, interval: 1 }]), loadoutWith({ boons: marksmen }));
    built(game, 'bombard', -9, 1.5);
    built(game, 'frost', -11, 1.5);
    game.startWave();
    advanceUntil(game, () => game.enemies.length > 0);
    game.useAbility('volley', game.enemies[0].x, game.enemies[0].z);
    const hits = ofType(advance(game, 2.5), 'enemyHit');
    expect(new Set(hits.map((e) => e.projectile))).toEqual(new Set(['shell', 'frost', 'volley']));
    expect(hits.filter((e) => 'honour' in e)).toEqual([]);
    expect(hits.find((e) => e.projectile === 'shell')!.amount).toBe(27);
    expect(game.stats.honours.marksman).toBe(0);
  });
});

describe('Sapper’s Honour', () => {
  const sappers = ['black-powder', 'wide-blast', 'skyward'];

  it('shells leave a crater that slows walkers 30% for 3 s', () => {
    const game = new Game(field([{ enemy: 'orc', count: 1, interval: 1 }]), loadoutWith({ boons: sappers }));
    expect(game.honours.has('sapper')).toBe(true);
    const bombard = built(game, 'bombard', -9, 1.5);
    game.startWave();
    const [formed] = ofType(untilEvent(game, 'craterFormed'), 'craterFormed');
    expect(formed).toMatchObject({ radius: round2(bombard.stats.splashRadius! * CRATER.radiusScale), duration: CRATER.duration });
    expect(game.craters).toHaveLength(1);
    game.sell(bombard.id);
    advance(game, 1 / 60);
    const [orc] = game.enemies;
    expect(orc.miredTimeLeft).toBeGreaterThan(0);
    expect(orc.speedFactor).toBe(CRATER.slowFactor);
    expect(orc.slowTimeLeft).toBe(0);
    expect(game.stats.honours.sapper).toBe(1);
    advance(game, CRATER.duration + 0.05);
    expect(game.craters).toEqual([]);
  });

  it('craters never slow flyers', () => {
    const game = new Game(field([{ enemy: 'harpy', count: 1, interval: 1 }, { enemy: 'orc', count: 1, interval: 1 }]), loadoutWith({ boons: sappers }));
    game.startWave();
    advanceUntil(game, () => game.enemies.length === 2);
    game.craters.push({ x: 0, z: 0, radius: 30, timeLeft: 10 });
    advance(game, 1 / 60);
    expect(Object.fromEntries(game.enemies.map((e) => [e.kind, e.speedFactor]))).toEqual({ harpy: 1, orc: CRATER.slowFactor });
  });

  it('keeps at most 16 craters', () => {
    const game = new Game(field([{ enemy: 'knight', count: 30, interval: 0.4 }]), loadoutWith({ boons: sappers }));
    for (const x of [-11, -10, -9, -8]) for (const z of [-2.5, -1.5, 1.5, 2.5]) built(game, 'bombard', x, z);
    game.startWave();
    let formed = 0;
    let most = 0;
    for (let i = 0; i < 20 * 60 && !game.over; i++) {
      game.update(1 / 60);
      formed += ofType(game.drainEvents(), 'craterFormed').length;
      most = Math.max(most, game.craters.length);
    }
    expect(formed).toBeGreaterThan(CRATER.cap);
    expect(most).toBe(CRATER.cap);
  });

  it('only shells dig craters, and only with the Honour', () => {
    const frost = new Game(field([{ enemy: 'orc', count: 1, interval: 1 }]), loadoutWith({ boons: sappers }));
    built(frost, 'frost', -11, 1.5);
    frost.startWave();
    expect(ofType(advance(frost, 3), 'craterFormed')).toEqual([]);
    const plain = new Game(field([{ enemy: 'orc', count: 1, interval: 1 }]), loadoutWith({ boons: ['black-powder', 'wide-blast'] }));
    built(plain, 'bombard', -9, 1.5);
    plain.startWave();
    const events = advance(plain, 3);
    expect(ofType(events, 'impact').length).toBeGreaterThan(0);
    expect(ofType(events, 'craterFormed')).toEqual([]);
  });
});

describe('Winter’s Honour', () => {
  const frostBoons = ['bitter-cold', 'lingering-chill', 'ice-shards'];

  function breathe(boons: string[]) {
    const game = new Game(field([{ enemy: 'knight', count: 1, interval: 1 }]), loadoutWith({ boons }));
    game.startWave();
    advanceUntil(game, () => game.enemies.length > 0);
    expect(game.useAbility('freeze')).toBe(true);
    return { game, knight: game.enemies[0] };
  }

  it('chilled 6 s straight freezes for 1 s, then walks on', () => {
    const { game, knight } = breathe(['deep-winter', ...frostBoons]);
    expect(game.honours.has('winter')).toBe(true);
    const events: GameEvent[] = [];
    let steps = 0;
    while (steps < 15 * 60 && !ofType(events, 'frozenSolid').length) {
      advance(game, 1 / 60, events);
      steps++;
    }
    expect(Math.abs(steps - WINTER.chilledSeconds * 60)).toBeLessThanOrEqual(2);
    expect(ofType(events, 'frozenSolid')).toEqual([{ type: 'frozenSolid', enemyId: knight.id, x: knight.x, z: knight.z }]);
    expect(knight.speedFactor).toBe(0);
    const at = knight.distance;
    advance(game, WINTER.frozenSeconds - 0.05, events);
    expect(knight.distance).toBe(at);
    advance(game, 0.15, events);
    expect(knight.distance).toBeGreaterThan(at);
    advance(game, 10 - steps / 60 - WINTER.frozenSeconds - 0.1, events);
    expect(ofType(events, 'frozenSolid')).toHaveLength(1);
    expect(game.stats.honours.winter).toBe(1);
  });

  it('a 4 s chill never freezes, and nothing happens without the Honour', () => {
    const short = breathe(frostBoons);
    expect(ofType(advance(short.game, 10), 'frozenSolid')).toEqual([]);
    const unhonoured = breathe(['deep-winter']);
    expect(unhonoured.game.honours.has('winter')).toBe(false);
    expect(ofType(advance(unhonoured.game, 10), 'frozenSolid')).toEqual([]);
    expect(unhonoured.knight.frozenTimeLeft).toBe(0);
  });

  it('bombards aim where a frozen enemy stands', () => {
    const game = new Game(field([{ enemy: 'orc', count: 1, interval: 1 }]), loadoutWith());
    game.startWave();
    advanceUntil(game, () => (game.enemies[0]?.distance ?? 0) > 2);
    const orc = game.enemies[0];
    orc.frozenTimeLeft = 60;
    advance(game, 1 / 60);
    built(game, 'bombard', -9, 1.5);
    advance(game, 1 / 60);
    const [shell] = game.projectiles;
    expect(shell.toX).toBeCloseTo(orc.x, 6);
    expect(shell.toZ).toBeCloseTo(orc.z, 6);
  });
});

describe('Steward’s Honour', () => {
  const stewards = ['royal-charter', 'beacons', 'gleaners'];

  function underBanners(boons: string[], count = 2, drums = 0) {
    const game = new Game(field([{ enemy: 'goblin', count: 1, interval: 1 }]), loadoutWith({ boons }));
    const spots = [
      [-1.5, 4],
      [1.5, 4],
      [0, 5.5],
      [0, 2.5],
    ].slice(0, count);
    for (const [x, z] of spots) {
      const banner = built(game, 'banner', x, z);
      for (let i = 0; i < drums; i++) expect(game.upgrade(banner.id, 0)).toBe(true);
    }
    const tower = built(game, 'watchtower', 0, 4);
    advance(game, 1 / 60);
    return { game, tower };
  }

  it('banner auras add up, capped', () => {
    const plain = underBanners([]);
    expect(plain.tower.buff).toMatchObject({ damage: 0.15, rate: 0, banners: 2 });
    expect(plain.game.stats.honours.steward).toBe(0);
    const { game, tower } = underBanners(stewards);
    expect(game.honours.has('steward')).toBe(true);
    expect(tower.buff).toMatchObject({ damage: 0.3, rate: 0, banners: 2 });
    expect(game.stats.honours.steward).toBe(1);
    const capped = underBanners(stewards, 4, 2);
    expect(capped.tower.buff).toMatchObject({ damage: STEWARD_CAP.damage, rate: STEWARD_CAP.rate, banners: 4 });
  });
});
