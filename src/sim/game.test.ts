import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../data/enemies';
import { LEVEL_1 } from '../data/level1';
import { TOWERS } from '../data/towers';
import type { LevelSpec } from '../data/types';
import { Game } from './game';
import type { Loadout } from './loadout';

const openField: LevelSpec = {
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
  waves: [[{ enemy: 'goblin', count: 1, interval: 1 }], [{ enemy: 'knight', count: 1, interval: 1 }]],
};

function runUntilWaveEnds(game: Game, limit = 120) {
  for (let t = 0; t < limit && !game.over && game.outstandingEnemies > 0; t += 0.1) game.update(0.1);
}

describe('placement', () => {
  it('rejects building on or beside the road', () => {
    const game = new Game(openField);
    expect(game.build('watchtower', 0, 0)).toBe('road');
    expect(game.build('watchtower', 0, 0.5)).toBe('road');
    expect(game.gold).toBe(openField.startingGold);
  });

  it('rejects building outside the battlefield', () => {
    const game = new Game(openField);
    expect(game.build('watchtower', 0, openField.halfDepth + 1)).toBe('bounds');
  });

  it('rejects towers placed too close together', () => {
    const game = new Game(openField);
    expect(game.build('watchtower', 0, 2)).not.toBeTypeOf('string');
    expect(game.build('watchtower', 0.5, 2)).toBe('tower');
  });

  it('rejects building on trees and rocks', () => {
    const game = new Game(LEVEL_1);
    const tree = game.obstacles[0];
    expect(game.placementProblem('watchtower', tree.x, tree.z)).toBe('obstacle');
  });

  it('only charges gold once every rule passes', () => {
    const game = new Game({ ...openField, startingGold: 50 });
    expect(game.build('watchtower', 0, 2)).toBe('gold');
    expect(game.gold).toBe(50);
    const rich = new Game(openField);
    rich.build('watchtower', 0, 2);
    expect(rich.gold).toBe(openField.startingGold - TOWERS.watchtower.cost);
  });

  it('snaps towers to a half-unit grid', () => {
    const game = new Game(openField);
    const tower = game.build('watchtower', 3.14, 2.2);
    expect(tower).toMatchObject({ x: 3, z: 2 });
  });

  it('allows building while a wave is in progress', () => {
    const game = new Game(openField);
    game.startWave();
    expect(game.build('watchtower', 0, 2)).not.toBeTypeOf('string');
  });
});

describe('waves', () => {
  it('costs lives when an enemy reaches the castle', () => {
    const game = new Game(openField);
    game.startWave();
    runUntilWaveEnds(game);
    expect(game.lives).toBe(openField.lives - ENEMIES.goblin.livesCost);
    expect(game.phase).toBe('planning');
  });

  it('pays the kill reward and the wave bonus', () => {
    const game = new Game(openField);
    game.build('watchtower', -10, 1.5);
    game.build('watchtower', -9, 1.5);
    const goldAfterBuilding = game.gold;
    game.startWave();
    runUntilWaveEnds(game);
    expect(game.lives).toBe(openField.lives);
    expect(game.gold).toBe(goldAfterBuilding + ENEMIES.goblin.reward + openField.waveClearBonus);
  });

  it('pays a bonus for calling the next wave early and runs both at once', () => {
    const game = new Game({ ...openField, waves: [[{ enemy: 'goblin', count: 4, interval: 1 }], [{ enemy: 'goblin', count: 2, interval: 1 }]] });
    expect(game.startWave()).toBe(true);
    game.update(0.5);
    const bonus = game.earlyCallBonus;
    expect(bonus).toBeGreaterThan(0);
    const gold = game.gold;
    expect(game.startWave()).toBe(true);
    expect(game.gold).toBe(gold + bonus);
    expect(game.activeWaves).toEqual([1, 2]);
    expect(game.startWave()).toBe(false);
  });

  it('pays each wave its clear bonus as it finishes', () => {
    const game = new Game({ ...openField, waves: [[{ enemy: 'goblin', count: 1, interval: 1 }], [{ enemy: 'goblin', count: 1, interval: 1, startAt: 3 }], [{ enemy: 'goblin', count: 1, interval: 1 }]] });
    for (let x = -10; x <= 8; x += 1.5) game.build('watchtower', x, 1.5);
    game.startWave();
    game.startWave();
    const cleared: number[] = [];
    for (let i = 0; i < 1200 && game.phase === 'wave'; i++) {
      game.update(1 / 60);
      for (const e of game.drainEvents()) if (e.type === 'waveCleared') cleared.push(e.wave);
    }
    expect(cleared).toEqual([1, 2]);
    expect(game.phase).toBe('planning');
  });

  it('declares victory after the last wave', () => {
    const game = new Game({ ...openField, startingGold: 2000 });
    for (let x = -10; x <= 8; x += 1.5) game.build('watchtower', x, 1.5);
    game.startWave();
    runUntilWaveEnds(game);
    game.startWave();
    runUntilWaveEnds(game);
    expect(game.phase).toBe('won');
  });

  it('declares defeat when the castle runs out of lives', () => {
    const game = new Game({ ...openField, lives: 1 });
    game.startWave();
    runUntilWaveEnds(game);
    expect(game.phase).toBe('lost');
    expect(game.lives).toBe(0);
  });
});

describe('combat', () => {
  it('reduces damage by armor, with a floor', () => {
    const game = new Game({ ...openField, waves: [[{ enemy: 'knight', count: 1, interval: 1 }]] });
    game.build('watchtower', -11, 1.5);
    game.startWave();
    const hits: number[] = [];
    for (let i = 0; i < 300 && hits.length === 0; i++) {
      game.update(1 / 60);
      for (const e of game.drainEvents()) if (e.type === 'enemyHit') hits.push(e.amount);
    }
    expect(hits[0]).toBe(TOWERS.watchtower.stats.damage - ENEMIES.knight.armor);
  });

  it('frost slows enemies down temporarily', () => {
    const game = new Game({ ...openField, waves: [[{ enemy: 'knight', count: 1, interval: 1 }]] });
    game.build('frost', -11, 1.5);
    game.startWave();
    for (let i = 0; i < 120; i++) game.update(1 / 60);
    const knight = game.enemies[0];
    expect(knight.slowFactor).toBe(TOWERS.frost.stats.slow!.factor);
  });

  it('bombard shells damage every enemy in the blast', () => {
    const game = new Game({ ...openField, waves: [[{ enemy: 'orc', count: 4, interval: 0.15 }]] });
    game.build('bombard', -9, 1.5);
    game.startWave();
    const hitIds = new Set<number>();
    for (let i = 0; i < 600; i++) {
      game.update(1 / 60);
      for (const e of game.drainEvents()) if (e.type === 'enemyHit') hitIds.add(e.enemyId);
    }
    expect(hitIds.size).toBeGreaterThan(1);
  });

  it('targets the enemy furthest along the road by default', () => {
    const game = new Game({ ...openField, waves: [[{ enemy: 'knight', count: 3, interval: 1 }]] });
    game.startWave();
    for (let i = 0; i < 4 * 60; i++) game.update(1 / 60);
    const tower = game.build('watchtower', -9, 1.5);
    if (typeof tower === 'string') throw new Error(tower);
    game.update(1 / 60);
    const leader = [...game.enemies].sort((a, b) => b.distance - a.distance)[0];
    expect(tower.targetId).toBe(leader.id);
  });
});

describe('upgrades', () => {
  it('locks out the other branch once one is chosen', () => {
    const game = new Game({ ...openField, startingGold: 1000 });
    const tower = game.build('watchtower', 0, 2);
    if (typeof tower === 'string') throw new Error(tower);
    expect(game.upgrade(tower.id, 0)).toBe(true);
    expect(game.upgrade(tower.id, 1)).toBe(false);
    expect(game.upgrade(tower.id, 0)).toBe(true);
    expect(tower.tier).toBe(2);
    expect(tower.stats).toEqual(TOWERS.watchtower.branches[0].tiers[1].stats);
    expect(game.upgrade(tower.id, 0)).toBe(false);
  });

  it('refunds part of everything spent on a sold tower', () => {
    const game = new Game({ ...openField, startingGold: 1000 });
    const tower = game.build('bombard', 0, 2);
    if (typeof tower === 'string') throw new Error(tower);
    game.upgrade(tower.id, 1);
    const spent = TOWERS.bombard.cost + TOWERS.bombard.branches[1].tiers[0].cost;
    game.sell(tower.id);
    expect(game.towers).toHaveLength(0);
    expect(game.gold).toBe(1000 - spent + Math.floor(spent * 0.7));
  });
});

describe('run loadouts', () => {
  const loadout = (overrides: Partial<Loadout> = {}): Loadout => ({ towers: ['watchtower', 'bombard'], abilities: [], boons: [], threat: 0, ...overrides });

  it('only lets you build towers and use abilities you have unlocked', () => {
    const game = new Game(openField, loadout());
    expect(game.build('frost', 0, 3)).toBe('locked');
    expect(game.abilityReady('volley')).toBe(false);
    expect(game.useAbility('volley', 0, 0)).toBe(false);
  });

  it('applies category boons to built and upgraded towers', () => {
    const game = new Game(openField, loadout({ boons: ['fletchers'] }));
    const tower = game.build('watchtower', 0, 3);
    if (typeof tower === 'string') throw new Error(tower);
    expect(tower.stats.damage).toBe(Math.round(TOWERS.watchtower.stats.damage * 1.2));
    game.debugAddGold(500);
    game.upgrade(tower.id, 0);
    expect(tower.stats.damage).toBe(Math.round(TOWERS.watchtower.branches[0].tiers[0].stats.damage * 1.2));
  });

  it('discounts towers and upgrades', () => {
    const game = new Game(openField, loadout({ boons: ['masons'] }));
    expect(game.costOf('watchtower')).toBe(Math.round(TOWERS.watchtower.cost * 0.88));
    expect(game.upgradeCostOf('watchtower', TOWERS.watchtower.branches[0].tiers[0])).toBe(Math.round(TOWERS.watchtower.branches[0].tiers[0].cost * 0.88));
  });

  it('lets bombards hit flyers with Skyward Mortars', () => {
    const plain = new Game(openField, loadout());
    const boosted = new Game(openField, loadout({ boons: ['skyward'] }));
    expect(plain.statsFor('bombard', TOWERS.bombard.stats).groundOnly).toBe(true);
    expect(boosted.statsFor('bombard', TOWERS.bombard.stats).groundOnly).toBe(false);
  });

  it('makes the first tower of an unlocked kind free each battle', () => {
    const game = new Game(openField, loadout({ towers: ['watchtower', 'bombard', 'frost'], freeTowers: ['frost'] }));
    expect(game.costOf('frost')).toBe(0);
    const gold = game.gold;
    expect(typeof game.build('frost', 0, 3)).not.toBe('string');
    expect(game.gold).toBe(gold);
    expect(game.costOf('frost')).toBe(TOWERS.frost.cost);
  });

  it('carries lives in and pays kingdom boons', () => {
    const game = new Game(openField, loadout({ lives: 7, boons: ['war-chest', 'bounty'] }));
    expect(game.lives).toBe(7);
    expect(game.gold).toBe(openField.startingGold + 75);
    game.build('watchtower', 0, 1.5);
    const before = game.gold;
    game.startWave();
    runUntilWaveEnds(game);
    expect(game.stats.goldEarned).toBe(ENEMIES.goblin.reward + 1 + openField.waveClearBonus);
    expect(game.gold).toBe(before + game.stats.goldEarned);
  });

  it('scales enemy counts and health with threat', () => {
    const level = { ...openField, waves: [[{ enemy: 'goblin' as const, count: 10, interval: 1 }]] };
    const game = new Game(level, loadout({ threat: 1 }));
    expect(game.nextWave![0].count).toBe(11);
    expect(game.healthMultiplier(1)).toBeCloseTo(1.15);
  });
});
