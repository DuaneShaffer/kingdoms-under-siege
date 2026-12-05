import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../data/enemies';
import { LEVEL_1 } from '../data/level1';
import type { LevelSpec, WaveGroup } from '../data/types';
import type { GameEvent } from './entities';
import { Game, MARK_COOLDOWN } from './game';

const field = (wave: WaveGroup[]): LevelSpec => ({
  ...LEVEL_1,
  routes: [
    [
      [-12, 0],
      [12, 0],
    ],
  ],
  rivers: [],
  castle: [11, 0],
  treeCount: 0,
  rockCount: 0,
  startingGold: 5000,
  waves: [wave],
});

function advance(game: Game, seconds: number, events: GameEvent[] = []): GameEvent[] {
  for (let t = 0; t < seconds - 1e-9 && !game.over; t += 1 / 60) {
    game.update(1 / 60);
    events.push(...game.drainEvents());
  }
  return events;
}

function advanceUntil(game: Game, done: () => boolean, limit = 60): void {
  for (let t = 0; t < limit && !done(); t += 1 / 60) game.update(1 / 60);
}

describe("the King's Mark", () => {
  it('needs no unlock and starts ready', () => {
    const game = new Game(field([{ enemy: 'goblin', count: 1, interval: 1 }]), { towers: ['watchtower'], abilities: [], boons: [], threat: 0 });
    expect(game.markReady).toBe(true);
    expect(game.markCooldownLeft).toBe(0);
    expect(game.markCooldown).toBe(MARK_COOLDOWN);
    expect(game.markEnemy(999)).toBe(false);
  });

  it('marks a live enemy and starts the cooldown', () => {
    const game = new Game(field([{ enemy: 'goblin', count: 2, interval: 1 }]));
    game.startWave();
    advance(game, 0.1);
    const [goblin] = game.enemies;
    expect(game.markEnemy(goblin.id)).toBe(true);
    expect(game.markedId).toBe(goblin.id);
    expect(game.markReady).toBe(false);
    expect(game.markCooldownLeft).toBe(MARK_COOLDOWN);
    expect(game.drainEvents()).toContainEqual({ type: 'marked', enemyId: goblin.id, kind: 'goblin', x: goblin.x, z: goblin.z });
    advance(game, 1.2);
    expect(game.markEnemy(game.enemies[1].id)).toBe(false);
  });

  it('makes every tower that can reach the marked enemy shoot it, whatever its targeting', () => {
    const game = new Game(field([{ enemy: 'orc', count: 3, interval: 1.2 }]));
    const first = game.build('watchtower', 0, 1.5);
    const strong = game.build('watchtower', 1, 1.5);
    const far = game.build('watchtower', 9, 1.5);
    if (typeof first === 'string' || typeof strong === 'string' || typeof far === 'string') throw new Error(`could not build`);
    game.setTargetMode(strong.id, 'closest');
    game.startWave();
    advanceUntil(game, () => game.enemies.length === 3 && game.enemies[2].x > -1.5);
    const trailing = game.enemies[2];
    expect(first.targetId).not.toBe(trailing.id);
    game.markEnemy(trailing.id);
    advance(game, 1 / 60);
    expect(first.targetId).toBe(trailing.id);
    expect(strong.targetId).toBe(trailing.id);
    expect(far.targetId).not.toBe(trailing.id);
  });

  it('lets towers that cannot hit the marked enemy pick their own targets', () => {
    const game = new Game(field([{ enemy: 'harpy', count: 1, interval: 1 }, { enemy: 'orc', count: 1, interval: 1 }]));
    const bombard = game.build('bombard', -8, 1.5);
    if (typeof bombard === 'string') throw new Error(bombard);
    game.startWave();
    advanceUntil(game, () => game.enemies.length === 2 && game.enemies.every((e) => e.x > -9));
    const harpy = game.enemies.find((e) => e.kind === 'harpy')!;
    const orc = game.enemies.find((e) => e.kind === 'orc')!;
    game.markEnemy(harpy.id);
    advance(game, 1 / 60);
    expect(bombard.targetId).toBe(orc.id);
  });

  it('lasts past the cooldown until the enemy dies, then says why it cleared', () => {
    const game = new Game(field([{ enemy: 'knight', count: 1, interval: 1 }]));
    for (let x = -4; x <= 8; x += 1.5) game.build('watchtower', x, 1.5);
    game.startWave();
    advance(game, 0.5);
    const knight = game.enemies[0];
    game.markEnemy(knight.id);
    const events = advance(game, MARK_COOLDOWN + 0.1);
    expect(events.filter((e) => e.type === 'markReady')).toHaveLength(1);
    expect(game.markReady).toBe(true);
    expect(game.markedId).toBe(knight.id);
    advance(game, 30, events);
    expect(knight.alive).toBe(false);
    expect(game.markedId).toBeNull();
    expect(events).toContainEqual({ type: 'markCleared', enemyId: knight.id, reason: 'killed' });
  });

  it('clears when the marked enemy reaches the castle', () => {
    const game = new Game(field([{ enemy: 'wolf', count: 1, interval: 1 }]));
    game.startWave();
    advance(game, 0.2);
    const wolf = game.enemies[0];
    game.markEnemy(wolf.id);
    const events = advance(game, 15);
    expect(events).toContainEqual({ type: 'markCleared', enemyId: wolf.id, reason: 'leaked' });
    expect(game.markedId).toBeNull();
  });

  it('moves to a new enemy once ready again', () => {
    const game = new Game(field([{ enemy: 'knight', count: 2, interval: 1 }]));
    game.startWave();
    advance(game, 1.5);
    const [a, b] = game.enemies;
    game.markEnemy(a.id);
    advance(game, MARK_COOLDOWN + 0.05);
    game.drainEvents();
    expect(game.markEnemy(a.id)).toBe(false);
    expect(game.markEnemy(b.id)).toBe(true);
    expect(game.drainEvents().map((e) => e.type)).toEqual(['markCleared', 'marked']);
  });

  it('is unavailable once the battle is over', () => {
    const game = new Game(field([{ enemy: 'goblin', count: 1, interval: 1 }]));
    game.debugWin();
    expect(game.markReady).toBe(false);
  });
});

describe('armor bookkeeping', () => {
  it('flags hits that armor blunts and tallies what it absorbed', () => {
    const game = new Game(field([{ enemy: 'knight', count: 1, interval: 1 }]));
    game.build('watchtower', -6, 1.5);
    game.startWave();
    const events = advance(game, 8);
    const hits = events.filter((e) => e.type === 'enemyHit');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.glanced)).toBe(true);
    const tally = game.stats.armor.arrow;
    expect(tally.absorbed).toBe(hits.length * ENEMIES.knight.armor);
    expect(tally.rawIntoArmor).toBe(tally.raw);
    expect(tally.absorbed / tally.rawIntoArmor).toBeCloseTo(0.5);
    expect(game.stats.armor.shell.raw).toBe(0);
  });

  it('does not call heavy hits or hits on unarmored enemies glancing', () => {
    const game = new Game(field([{ enemy: 'knight', count: 1, interval: 1 }, { enemy: 'goblin', count: 1, interval: 1, startAt: 0.5 }]));
    const longbow = game.build('watchtower', -6, 1.5);
    if (typeof longbow === 'string') throw new Error(longbow);
    game.upgrade(longbow.id, 0);
    game.upgrade(longbow.id, 0);
    game.startWave();
    const events = advance(game, 8);
    const hits = events.filter((e) => e.type === 'enemyHit');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((h) => h.glanced)).toBe(false);
    expect(game.stats.armor.arrow.raw).toBeGreaterThan(game.stats.armor.arrow.rawIntoArmor);
    const { knight, goblin } = game.stats.arrowArmorByKind;
    expect(knight!.raw + goblin!.raw).toBe(game.stats.armor.arrow.raw);
    expect(goblin!.absorbed).toBe(0);
    expect(knight!.absorbed).toBe(game.stats.armor.arrow.absorbed);
  });

  it('counts lives lost by enemy kind', () => {
    const game = new Game(field([{ enemy: 'knight', count: 1, interval: 1 }, { enemy: 'goblin', count: 2, interval: 1 }]));
    game.startWave();
    const events = advance(game, 40);
    expect(game.stats.leaksByKind).toEqual({ knight: ENEMIES.knight.livesCost, goblin: 2 * ENEMIES.goblin.livesCost });
    expect(events.filter((e) => e.type === 'enemyLeaked').map((e) => e.kind).sort()).toEqual(['goblin', 'goblin', 'knight']);
  });
});

describe('the Mark against shamans', () => {
  function healPulses(mark: boolean) {
    const game = new Game(field([{ enemy: 'orc', count: 5, interval: 0.9 }, { enemy: 'shaman', count: 1, interval: 1, startAt: 1.8 }]));
    for (const x of [-6, -3, 0]) game.build('watchtower', x, 1.5);
    game.build('bombard', -4, -1.5);
    game.startWave();
    let pulses = 0;
    for (let t = 0; t < 60 && game.outstandingEnemies > 0; t += 1 / 60) {
      game.update(1 / 60);
      const shaman = game.enemies.find((e) => e.kind === 'shaman');
      if (mark && shaman && game.markedId === null) game.markEnemy(shaman.id);
      pulses += game.drainEvents().filter((e) => e.type === 'enemyHealed').length;
    }
    return pulses;
  }

  it('shortens a shaman’s work without stopping it', () => {
    const unmarked = healPulses(false);
    const marked = healPulses(true);
    expect(marked).toBeLessThan(unmarked);
    expect(marked).toBeGreaterThanOrEqual(2);
  });
});
