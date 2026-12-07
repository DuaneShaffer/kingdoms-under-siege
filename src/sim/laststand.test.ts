import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../data/enemies';
import { LAST_STAND } from '../data/keep';
import type { WaveGroup } from '../data/types';
import { Game } from './game';
import { advanceUntil, field, loadoutWith, ofType, untilEvent } from './testing';

const goblins = field([{ enemy: 'goblin', count: 8, interval: 0.5 }], { lives: 6 });
const fromCastle = (e: { x: number; z: number }) => Math.hypot(e.x - 11, e.z);

function nearCastle(group: WaveGroup, overrides: Parameters<typeof loadoutWith>[0] = {}) {
  const game = new Game(field([group], { lives: 6 }), loadoutWith(overrides));
  game.startWave();
  advanceUntil(game, () => game.enemies.length > 0 && fromCastle(game.enemies[0]) < LAST_STAND.radius - 1, 120);
  game.drainEvents();
  return { game, enemy: game.enemies[0] };
}

describe('Last Stand', () => {
  it('starts each battle with the garrison ready unless the run has spent it', () => {
    expect(new Game(goblins).lastStandReady).toBe(true);
    const spent = new Game(goblins, loadoutWith({ lastStandSpent: true }));
    expect(spent.lastStandReady).toBe(false);
    spent.debugReadyLastStand();
    expect(spent.lastStandReady).toBe(true);
  });

  it('sallies once when a leak brings the castle to five lives, striking everything within four paces', () => {
    const game = new Game(goblins);
    game.startWave();
    const events = untilEvent(game, 'lastStand');
    const sallies = ofType(events, 'lastStand');
    expect(sallies).toHaveLength(1);
    expect(game.lives).toBe(LAST_STAND.lives);
    const { struck } = sallies[0];
    expect(struck).toBeGreaterThanOrEqual(5);
    expect(sallies[0]).toMatchObject({ x: 11, z: 0, radius: LAST_STAND.radius });

    const blows = ofType(events, 'enemyHit').filter((e) => e.projectile === 'sally');
    expect(blows).toHaveLength(struck);
    for (const blow of blows) {
      expect(blow.amount).toBe(game.sallyDamage());
      expect(fromCastle(blow)).toBeLessThanOrEqual(LAST_STAND.radius + ENEMIES.goblin.radius);
    }
    const survivors = game.enemies.filter((e) => e.alive);
    for (const e of survivors) {
      expect(e.health).toBe(e.maxHealth);
      expect(fromCastle(e)).toBeGreaterThan(LAST_STAND.radius + ENEMIES.goblin.radius);
    }
    const kills = ofType(events, 'enemyKilled').length;
    expect(kills).toBe(struck);
    expect(game.lastStandReady).toBe(false);
    expect(game.stats.lastStand).toEqual({ wave: 1, struck, damage: ENEMIES.goblin.health * kills, kills });

    const later = untilEvent(game, 'victory', 1, 60);
    expect(ofType(later, 'enemyLeaked').length).toBeGreaterThan(0);
    expect(ofType(later, 'lastStand')).toEqual([]);
  });

  it('goes through armour like any other blow', () => {
    const { game, enemy } = nearCastle({ enemy: 'knight', count: 1, interval: 1 });
    game.debugLoseLives(1);
    const blow = ofType(game.drainEvents(), 'enemyHit')[0];
    expect(blow).toMatchObject({ enemyId: enemy.id, projectile: 'sally', amount: LAST_STAND.damage - ENEMIES.knight.armor });
    expect(enemy.health).toBe(enemy.maxHealth - (LAST_STAND.damage - ENEMIES.knight.armor));
    expect(game.stats.armor.sally).toEqual({ raw: LAST_STAND.damage, rawIntoArmor: LAST_STAND.damage, absorbed: ENEMIES.knight.armor });
  });

  it('strikes flyers', () => {
    const { game, enemy } = nearCastle({ enemy: 'harpy', count: 1, interval: 1 });
    game.debugLoseLives(1);
    expect(ofType(game.drainEvents(), 'enemyHit')).toMatchObject([{ enemyId: enemy.id, projectile: 'sally', flying: true }]);
  });

  it('strikes harder as the enemy grows stronger', () => {
    const { game, enemy } = nearCastle({ enemy: 'knight', count: 1, interval: 1 }, { threat: 4 });
    const blow = Math.round(LAST_STAND.damage * game.healthMultiplier(1));
    expect(game.sallyDamage()).toBe(blow);
    expect(blow).toBeGreaterThan(LAST_STAND.damage);
    game.debugLoseLives(1);
    expect(ofType(game.drainEvents(), 'enemyHit')[0]).toMatchObject({ enemyId: enemy.id, amount: blow - ENEMIES.knight.armor });
  });

  it('never fires on the leak that loses the battle', () => {
    const game = new Game(field([{ enemy: 'goblin', count: 3, interval: 0.3 }], { lives: 1 }));
    game.startWave();
    const events = untilEvent(game, 'defeat');
    expect(ofType(events, 'defeat')).toHaveLength(1);
    expect(ofType(events, 'lastStand')).toEqual([]);
    expect(game.lastStandReady).toBe(true);
  });

  it('never fires once spent', () => {
    const game = new Game(goblins, loadoutWith({ lastStandSpent: true }));
    expect(game.lastStandReady).toBe(false);
    game.startWave();
    const events = untilEvent(game, 'defeat');
    expect(ofType(events, 'defeat')).toHaveLength(1);
    expect(ofType(events, 'lastStand')).toEqual([]);
    expect(game.stats.lastStand).toBeNull();
  });

  it('fires on the next leak if the castle starts a battle at five or fewer', () => {
    const game = new Game(goblins, loadoutWith({ lives: 4 }));
    game.startWave();
    const events = untilEvent(game, 'lastStand');
    expect(ofType(events, 'enemyLeaked')).toEqual([{ type: 'enemyLeaked', livesLost: 1, kind: 'goblin', livesLeft: 3 }]);
    expect(ofType(events, 'lastStand')).toHaveLength(1);
  });

  it('ignores leaks that cost nothing', () => {
    const game = new Game(goblins);
    game.cheats.invulnerable = true;
    game.startWave();
    const events = untilEvent(game, 'victory');
    expect(ofType(events, 'enemyLeaked')).toHaveLength(8);
    expect(ofType(events, 'lastStand')).toEqual([]);
    expect(game.lastStandReady).toBe(true);
  });

  it('reports lives left on every leak', () => {
    const game = new Game(goblins);
    game.startWave();
    const leaks = ofType(untilEvent(game, 'victory'), 'enemyLeaked');
    expect(leaks.length).toBeGreaterThan(1);
    let lives = 6;
    for (const leak of leaks) {
      lives = Math.max(0, lives - leak.livesLost);
      expect(leak.livesLeft).toBe(lives);
    }
    expect(game.lives).toBe(lives);
  });

  it('is deterministic', () => {
    const play = () => {
      const game = new Game(goblins);
      game.startWave();
      return JSON.stringify(untilEvent(game, 'victory'));
    };
    expect(play()).toBe(play());
  });

  it('debugLoseLives runs the real path', () => {
    const game = new Game(goblins);
    game.debugLoseLives(1);
    expect(game.drainEvents()).toEqual([
      { type: 'enemyLeaked', livesLost: 1, kind: 'goblin', livesLeft: 5 },
      { type: 'lastStand', x: 11, z: 0, radius: LAST_STAND.radius, struck: 0 },
    ]);
    game.debugLoseLives(5);
    expect(game.phase).toBe('lost');
    expect(ofType(game.drainEvents(), 'defeat')).toHaveLength(1);
    game.debugLoseLives(1);
    expect(game.drainEvents()).toEqual([]);
    expect(game.stats.leaksByWave).toEqual([6]);
  });
});
