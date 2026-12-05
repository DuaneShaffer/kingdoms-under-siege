import { describe, expect, it } from 'vitest';
import { SELL_REFUND_RATE, TOWERS } from '../data/towers';
import { Game } from './game';
import type { VeteranOrder } from './loadout';
import { field, loadoutWith } from './testing';

const quiet = field([{ enemy: 'goblin', count: 1, interval: 1 }]);
const longbow: VeteranOrder = { kind: 'watchtower', branch: 0, tier: 1, kills: 27, from: 'ashford' };

function placed(game: Game, x = 0, z = 2) {
  const tower = game.placeVeteran(x, z);
  if (!tower || typeof tower === 'string') throw new Error(`could not place: ${tower}`);
  return tower;
}

describe('Veterans', () => {
  it('waits to be placed and costs nothing', () => {
    const game = new Game({ ...quiet, startingGold: 0 }, loadoutWith({ veteran: longbow }));
    expect(game.placementProblem('watchtower', 0, 2)).toBe('gold');
    expect(game.placementProblem('watchtower', 0, 2, true)).toBeNull();
    const tower = placed(game);
    expect(tower).toMatchObject({ kind: 'watchtower', branch: 0, tier: 1, veteran: true, invested: 0 });
    expect(tower.stats).toEqual(game.statsFor('watchtower', TOWERS.watchtower.branches[0].tiers[0].stats));
    expect(game.gold).toBe(0);
    expect(game.veteran).toBeNull();
    expect(game.veteranStats()).toBeNull();
    expect(game.placeVeteran(3, 2)).toBeNull();
    expect(game.drainEvents()).toEqual([
      { type: 'towerBuilt', x: 0, z: 2 },
      { type: 'veteranPlaced', towerId: tower.id, x: 0, z: 2 },
    ]);
  });

  it('reports a bad spot and keeps waiting', () => {
    const game = new Game(quiet, loadoutWith({ veteran: longbow }));
    expect(game.placeVeteran(0, 0)).toBe('road');
    expect(game.veteran).toEqual(longbow);
  });

  it('does not use up the free first build of an unlocked tower', () => {
    const game = new Game(quiet, loadoutWith({ freeTowers: ['frost'], veteran: { ...longbow, kind: 'frost' } }));
    placed(game);
    expect(game.costOf('frost')).toBe(0);
  });

  it('sells for nothing but refunds upgrades bought on it', () => {
    const game = new Game(quiet, loadoutWith({ veteran: longbow }));
    const tower = placed(game);
    expect(game.sellValue(tower)).toBe(0);
    expect(game.upgrade(tower.id, 0)).toBe(true);
    expect(game.sellValue(tower)).toBe(Math.floor(170 * SELL_REFUND_RATE));
  });

  it('carries its old kills on its record', () => {
    const game = new Game(quiet, loadoutWith({ veteran: longbow }));
    const tower = placed(game);
    expect(game.stats.towers.get(tower.id)).toMatchObject({ veteranOf: 'ashford', carriedKills: 27, kills: 0, tier: 1 });
    expect(game.stats.peakTowers).toBe(1);
  });

  it('counts toward Bare Walls', () => {
    const game = new Game(quiet, loadoutWith({ veteran: longbow, maxTowers: 1 }));
    placed(game);
    expect(game.build('watchtower', 3, 2)).toBe('vow');
  });
});
