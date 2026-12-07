import { describe, expect, it } from 'vitest';
import { NIGHT, ONE_DAY, WIND } from '../data/day';
import { ENEMIES } from '../data/enemies';
import { LEVEL_1 } from '../data/level1';
import { TOWER_ORDER, TOWERS } from '../data/towers';
import type { DaySpec, WaveGroup } from '../data/types';
import { autoplay, competent } from './bots';
import type { Enemy, GameEvent, Tower } from './entities';
import { baseReachOf, Game, GATE_AT, reachOf } from './game';
import { FULL_LOADOUT } from './loadout';
import { advance, advanceUntil, built, field, loadoutWith, ofType, untilEvent } from './testing';

const oneGoblin: WaveGroup[] = [{ enemy: 'goblin', count: 1, interval: 1 }];
const tenWaves = field(oneGoblin, { waves: Array.from({ length: 10 }, () => oneGoblin) });
const westThenEast: DaySpec = { parts: ONE_DAY, winds: [6, 2], turnAt: 6 };

const dayGame = (day: DaySpec = westThenEast) => new Game(tenWaves, loadoutWith({ day }));
const always = (part: 'noon' | 'night'): DaySpec => ({ parts: [part], winds: [6, 6], turnAt: 99 });
const enemyAt = (x: number, z: number) => ({ alive: true, spec: ENEMIES.goblin, x, z }) as Enemy;
const transient = (game: Game) => game.lights.filter((l) => l.kind === 'shell' || l.kind === 'volley');

function upgraded(game: Game, tower: Tower, times: number): Tower {
  for (let i = 0; i < times; i++) expect(game.upgrade(tower.id, 0)).toBe(true);
  return tower;
}

function settle(game: Game): void {
  game.update(1 / 60);
  game.drainEvents();
}

function playWave(game: Game): GameEvent[] {
  game.startWave();
  const events = game.drainEvents();
  advanceUntil(game, () => game.enemies.length > 0);
  game.debugClearEnemies();
  advanceUntil(game, () => game.phase !== 'wave');
  return [...events, ...game.drainEvents()];
}

function playWaves(game: Game, count: number): GameEvent[] {
  return Array.from({ length: count }, () => playWave(game)).flat();
}

describe('the day', () => {
  it('a battle without a day keeps its level light, no wind and no lights', () => {
    const game = new Game(tenWaves);
    expect(game.daylight).toBe(tenWaves.lighting);
    expect(game.night).toBe(false);
    expect(game.wind).toBeNull();
    expect(game.lights).toEqual([]);
    const events = playWaves(game, 10);
    expect(game.phase).toBe('won');
    expect(ofType(events, 'dayTurned')).toEqual([]);
    expect(ofType(events, 'windTurned')).toEqual([]);
  });

  it('one day runs morning, noon, dusk and night across ten waves', () => {
    const game = dayGame();
    expect(game.daylight).toBe('morning');
    const turns = ofType(playWaves(game, 10), 'dayTurned').map(({ part, wave }) => ({ part, wave }));
    expect(turns).toEqual([
      { part: 'noon', wave: 4 },
      { part: 'dusk', wave: 8 },
      { part: 'night', wave: 10 },
    ]);
  });

  it('night falls when wave 10 is next, or the moment it is called early', () => {
    const waiting = dayGame();
    playWaves(waiting, 9);
    expect(waiting.night).toBe(true);

    const eager = dayGame();
    playWaves(eager, 8);
    eager.startWave();
    advanceUntil(eager, () => eager.enemies.length > 0);
    eager.drainEvents();
    expect(eager.night).toBe(false);
    eager.startWave();
    expect(eager.drainEvents().map((e) => e.type)).toEqual(['waveStarted', 'dayTurned']);
    expect(eager.night).toBe(true);
  });

  it('the wind blows from its first quarter, then turns once at wave 6', () => {
    const game = dayGame();
    expect(game.wind).toEqual({ x: 1, z: 0 });
    expect(game.windFrom).toBe(6);
    expect(game.windTurnsAt).toBe(6);
    const turns = ofType(playWaves(game, 10), 'windTurned');
    expect(turns).toEqual([{ type: 'windTurned', from: 2, wave: 6 }]);
    expect(game.wind).toEqual({ x: -1, z: 0 });
    expect(game.windTurnsAt).toBeNull();
  });

  it('debug skip and debug controls carry the light and the wind', () => {
    const game = dayGame();
    game.debugSkipTo(10);
    expect(game.night).toBe(true);
    expect(game.wind).toEqual({ x: -1, z: 0 });
    expect(game.drainEvents()).toEqual([
      { type: 'dayTurned', part: 'night', wave: 10 },
      { type: 'windTurned', from: 2, wave: 10 },
    ]);
    game.debugTurnWind();
    expect(game.wind).toEqual({ x: 1, z: 0 });
    game.debugSetDaylight('noon');
    expect(game.night).toBe(false);
    expect(game.drainEvents()).toEqual([
      { type: 'windTurned', from: 6, wave: 10 },
      { type: 'dayTurned', part: 'noon', wave: 10 },
    ]);
  });

  it('the castle walls, gate braziers and War Banners keep towers lit', () => {
    const game = dayGame({ parts: ['night'], winds: [6, 6], turnAt: 99 });
    const gate = game.routes[0].pointAt(GATE_AT);
    expect(game.lights.map(({ kind, x, z }) => ({ kind, x, z }))).toEqual([
      { kind: 'castle', x: 11, z: 0 },
      { kind: 'gate', x: gate.x, z: gate.z },
    ]);
    built(game, 'banner', -4, 1.5);
    expect(game.litBy(8, 1.5)).toBe('castle');
    expect(game.litBy(-10, 1.5)).toBe('gate');
    expect(game.litBy(-2, 1.5)).toBe('banner');
    expect(game.litBy(2, 1.5)).toBeNull();
  });

  it('two gates that stand together share one brazier light', () => {
    const forked = field(oneGoblin, {
      routes: [
        [[-12, 0], [12, 0]],
        [[-12, 0], [0, 6], [12, 0]],
      ],
    });
    const game = new Game(forked, loadoutWith({ day: westThenEast }));
    expect(game.lights.filter((l) => l.kind === 'gate')).toHaveLength(1);
  });

  it('banners themselves never darken', () => {
    const game = new Game(tenWaves, loadoutWith({ day: always('night') }));
    const banner = built(game, 'banner', 2, 1.5);
    settle(game);
    expect(banner.dark).toBe(false);
    expect(game.litBy(2, 1.5)).toBe('banner');
    expect(reachOf(banner)).toBe(baseReachOf(banner));
  });
});

describe('the wind', () => {
  it('arrows reach 12% farther downwind and 12% shorter upwind', () => {
    const game = new Game(tenWaves, loadoutWith({ day: always('noon') }));
    const tower = built(game, 'watchtower', 0, 1.5);
    expect(game.wind).toEqual({ x: 1, z: 0 });
    const cases: [number, number, boolean][] = [
      [4.0, 1.5, true],
      [4.05, 1.5, false],
      [-3.15, 1.5, true],
      [-3.2, 1.5, false],
      [0, 5.07, true],
      [0, 5.09, false],
    ];
    for (const [x, z, reached] of cases) expect(game.reaches(tower, enemyAt(x, z)), `${x}, ${z}`).toBe(reached);
  });

  it('only arrow towers feel the wind', () => {
    const game = new Game(tenWaves, loadoutWith({ day: always('noon') }));
    const bombard = built(game, 'bombard', -4, 1.5);
    const frost = built(game, 'frost', 4, 1.5);
    const longbow = upgraded(game, built(game, 'watchtower', 0, -1.5), 1);
    expect(game.reachCentre(bombard)).toEqual({ x: -4, z: 1.5 });
    expect(game.reachCentre(frost)).toEqual({ x: 4, z: 1.5 });
    expect(game.driftAt('bombard', 3.4)).toEqual({ x: 0, z: 0 });
    expect(reachOf(longbow)).toBe(5);
    const centre = game.reachCentre(longbow);
    expect(centre.x).toBeCloseTo(WIND.reach * 5, 12);
    expect(centre.z).toBe(-1.5);
  });

  it('never blows in a battle without a day', () => {
    const game = new Game(tenWaves);
    const tower = built(game, 'watchtower', 0, 1.5);
    expect(game.reachCentre(tower)).toEqual({ x: 0, z: 1.5 });
    expect(game.reaches(tower, enemyAt(3.6, 1.5))).toBe(true);
    expect(game.reaches(tower, enemyAt(-3.6, 1.5))).toBe(true);
    expect(game.reaches(tower, enemyAt(3.65, 1.5))).toBe(false);
  });
});

describe('the night', () => {
  const night = () => new Game(tenWaves, loadoutWith({ day: always('night') }));

  it('at night a tower far from every light loses a quarter of its reach', () => {
    const game = night();
    const watchtower = built(game, 'watchtower', -2, 1.5);
    const longbow = upgraded(game, built(game, 'watchtower', 2, 1.5), 2);
    settle(game);
    expect(watchtower.dark).toBe(true);
    expect(reachOf(watchtower)).toBe(2.7);
    expect(reachOf(longbow)).toBe(4.35);
  });

  it('towers near the castle or a gate stay lit, and dawn lifts the dark', () => {
    const game = night();
    const byCastle = built(game, 'watchtower', 8, 1.5);
    const byGate = built(game, 'watchtower', -10, 1.5);
    const alone = built(game, 'watchtower', 2, 1.5);
    settle(game);
    expect([byCastle.dark, byGate.dark, alone.dark]).toEqual([false, false, true]);
    game.debugSetDaylight('dusk');
    expect(alone.dark).toBe(false);
    expect(reachOf(alone)).toBe(3.6);
  });

  it('a banner lights the towers around it, and selling it lets the dark back in', () => {
    const game = night();
    const tower = built(game, 'watchtower', -2, 1.5);
    const banner = built(game, 'banner', -4, 1.5);
    settle(game);
    expect(tower.dark).toBe(false);
    game.sell(banner.id);
    settle(game);
    expect(tower.dark).toBe(true);
  });

  it('shell fire lights the ground for 4 seconds, and only at night', () => {
    const shelled = (part: 'noon' | 'night') => {
      const game = new Game(field([], { waves: [[{ enemy: 'orc', count: 4, interval: 1 }], oneGoblin] }), loadoutWith({ day: always(part) }));
      const bombard = built(game, 'bombard', -4, 1.5);
      const tower = built(game, 'watchtower', -4, -1.5);
      settle(game);
      game.startWave();
      untilEvent(game, 'impact');
      return { game, bombard, tower };
    };
    const { game, bombard, tower } = shelled('night');
    expect(tower.dark).toBe(true);
    expect(transient(game).map((l) => l.kind)).toEqual(['shell']);
    settle(game);
    expect(game.litBy(tower.x, tower.z)).toBe('shell');
    expect(tower.dark).toBe(false);

    game.sell(bombard.id);
    game.debugClearEnemies();
    advanceUntil(game, () => game.projectiles.every((p) => p.kind !== 'shell'));
    advance(game, NIGHT.shellSeconds + 0.05);
    expect(game.over).toBe(false);
    expect(transient(game)).toEqual([]);
    expect(tower.dark).toBe(true);

    expect(transient(shelled('noon').game)).toEqual([]);
  });

  it('a Volley at night burns for 6 seconds', () => {
    const volley = (part: 'noon' | 'night') => {
      const game = new Game(tenWaves, loadoutWith({ day: always(part) }));
      game.useAbility('volley', -2, 0);
      untilEvent(game, 'volleyLanded');
      return game;
    };
    const lit = transient(volley('night'));
    expect(lit).toHaveLength(1);
    expect(lit[0]).toMatchObject({ kind: 'volley', x: -2, z: 0, reach: NIGHT.lightReach });
    expect(lit[0].timeLeft).toBeCloseTo(NIGHT.volleySeconds, 1);
    expect(transient(volley('noon'))).toEqual([]);
  });

  it('transient lights merge nearby and are capped', () => {
    const merged = night();
    merged.kindle('shell', 0, 4, 2);
    merged.kindle('shell', 0.5, 4, 3);
    merged.kindle('volley', 0.5, 4, 1);
    expect(transient(merged).map(({ kind, x, timeLeft }) => ({ kind, x, timeLeft }))).toEqual([
      { kind: 'shell', x: 0, timeLeft: 3 },
      { kind: 'volley', x: 0.5, timeLeft: 1 },
    ]);

    const capped = night();
    const xs = Array.from({ length: NIGHT.cap + 3 }, (_, i) => i * 2 - 30);
    for (const x of xs) capped.kindle('shell', x, 6, NIGHT.shellSeconds);
    expect(transient(capped).map((l) => l.x)).toEqual(xs.slice(3));
    expect(capped.lights.slice(0, 2).map((l) => l.kind)).toEqual(['castle', 'gate']);
  });

  it('darkness, Long Shadows and wind compose through reachOf', () => {
    const game = new Game(tenWaves, loadoutWith({ day: always('night'), boons: ['long-shadows'] }));
    const tower = built(game, 'watchtower', -2, 1.5);
    settle(game);
    expect(baseReachOf(tower)).toBe(4.5);
    expect(reachOf(tower)).toBe(3.38);
    expect(game.reachCentre(tower).x - tower.x).toBeCloseTo(WIND.reach * 3.38, 12);
  });

  it('rangeAt previews darkness from lasting lights only, and driftAt matches reachCentre', () => {
    const game = night();
    expect(game.rangeAt('watchtower', -2, 1.5)).toBe(2.7);
    expect(game.rangeAt('bombard', -2, 1.5)).toBe(2.55);
    expect(game.rangeAt('banner', -2, 1.5)).toBe(2.6);
    expect(game.rangeAt('watchtower', 8, 1.5)).toBe(3.6);
    game.kindle('shell', -2, 0, NIGHT.shellSeconds);
    expect(game.litBy(-2, 1.5)).toBe('shell');
    expect(game.rangeAt('watchtower', -2, 1.5)).toBe(2.7);

    const quiet = night();
    const range = quiet.rangeAt('watchtower', -2, 1.5);
    const tower = built(quiet, 'watchtower', -2, 1.5);
    settle(quiet);
    const drift = quiet.driftAt('watchtower', range);
    expect(quiet.reachCentre(tower)).toEqual({ x: tower.x + drift.x, z: tower.z + drift.z });
    expect(new Game(tenWaves, loadoutWith({ day: always('noon') })).rangeAt('watchtower', -2, 1.5)).toBe(3.6);
  });

  it('unlitRangeAt is the daytime range of a dark spot at night, for every tower and tier, alone or in company', () => {
    for (const boons of [[], ['long-shadows']]) {
      for (const company of [false, true]) {
        const dark = new Game(tenWaves, loadoutWith({ day: always('night'), boons }));
        const noon = new Game(tenWaves, loadoutWith({ day: always('noon'), boons }));
        if (company) for (const game of [dark, noon]) built(game, 'watchtower', -2, 1.5);
        for (const kind of TOWER_ORDER) {
          const spec = TOWERS[kind];
          for (const base of [spec.stats, ...spec.branches.flatMap((b) => b.tiers.map((t) => t.stats))]) {
            const stats = dark.statsFor(kind, base);
            const daytime = noon.rangeAt(kind, -2, 1.5, stats);
            expect(dark.unlitRangeAt(kind, -2, 1.5, stats)).toBe(daytime);
            if (spec.projectile) expect(dark.rangeAt(kind, -2, 1.5, stats)).toBeLessThan(daytime);
            if (spec.projectile && boons.length) expect(daytime > stats.range).toBe(!company);
          }
        }
      }
    }
  });

  it('night time in the dark is counted only while a wave is on the road', () => {
    const counted = (part: 'noon' | 'night') => {
      const game = new Game(field([{ enemy: 'orc', count: 6, interval: 1 }]), loadoutWith({ day: always(part) }));
      built(game, 'watchtower', -2, 1.5);
      built(game, 'watchtower', 8, 1.5);
      built(game, 'banner', 4, -6);
      advance(game, 1);
      const planning = { ...game.stats.night };
      game.startWave();
      advance(game, 1);
      return { planning, wave: game.stats.night };
    };
    const dark = counted('night');
    expect(dark.planning).toEqual({ towerSeconds: 0, darkSeconds: 0 });
    expect(dark.wave.towerSeconds).toBeCloseTo(2, 1);
    expect(dark.wave.darkSeconds).toBeCloseTo(1, 1);
    expect(counted('noon').wave).toEqual({ towerSeconds: 0, darkSeconds: 0 });
  });

  it('the same seed and moves give the same battle with the day on', () => {
    const play = () => {
      const { game } = autoplay(new Game(LEVEL_1, { ...FULL_LOADOUT, day: westThenEast }), competent);
      return JSON.stringify(game.drainEvents());
    };
    const first = play();
    expect(first).toContain('"dayTurned"');
    expect(play()).toBe(first);
  });
});
