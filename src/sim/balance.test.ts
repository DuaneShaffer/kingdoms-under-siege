import { describe, expect, it } from 'vitest';
import { ONE_DAY } from '../data/day';
import { LEVEL_1 } from '../data/level1';
import { LEVEL_2 } from '../data/level2';
import { LEVEL_3 } from '../data/level3';
import type { DaySpec, LevelSpec } from '../data/types';
import { type Action, autoplay, BALANCE_BAND, boonsFirst, competent, competentWithSupport, playSeeds, type Strategy, unlocksFirst, unsalliedLosses } from './bots';
import { Game } from './game';
import { FULL_LOADOUT } from './loadout';

const halfhearted = competent.slice(0, 10);
const careless: Action[] = [{ build: 'watchtower' }, { build: 'watchtower' }, { build: 'watchtower' }];

function report(name: string, level: LevelSpec, plan: Action[]) {
  const result = autoplay(level, plan);
  console.log(`${level.id} ${name}: lives after each wave ${result.livesAfterWave.join(' ')}, gold left ${result.game.gold}`);
  return result;
}

describe('level 1 balance', () => {
  it('can be won by a sensible build that keeps spending', () => {
    const { game } = report('competent', LEVEL_1, competent);
    expect(game.phase).toBe('won');
    expect(game.lives).toBeGreaterThanOrEqual(10);
  });

  it('punishes a player who stops investing midway', () => {
    expect(report('halfhearted', LEVEL_1, halfhearted).game.phase).toBe('lost');
  });

  it('is lost by a player who stops investing early', () => {
    const { game, livesAfterWave } = report('careless', LEVEL_1, careless);
    expect(game.phase).toBe('lost');
    expect(livesAfterWave.length).toBeGreaterThanOrEqual(4);
  });
});

describe.each([LEVEL_2, LEVEL_3])('$name balance', (level) => {
  it('can be won by a sensible build that uses every tower', () => {
    const { game } = report('support', level, competentWithSupport);
    expect(game.phase).toBe('won');
    expect(game.lives).toBeGreaterThanOrEqual(6);
  });

  it('is lost by the level 1 build without support towers', () => {
    expect(report('halfhearted', level, halfhearted).game.phase).toBe('lost');
  });
});

describe.each([LEVEL_1, LEVEL_2, LEVEL_3])('$name through one day', (level) => {
  it('can still be won by its sensible build from morning to night', () => {
    const day: DaySpec = { parts: ONE_DAY, winds: [6, 2], turnAt: 6 };
    const plan = level === LEVEL_1 ? competent : competentWithSupport;
    const { game, livesAfterWave } = autoplay(new Game(level, { ...FULL_LOADOUT, day }), plan);
    const { darkSeconds, towerSeconds } = game.stats.night;
    console.log(`${level.id} through one day: lives after each wave ${livesAfterWave.join(' ')}, dark ${darkSeconds.toFixed(1)} of ${towerSeconds.toFixed(1)} tower-seconds`);
    expect(game.phase).toBe('won');
  });
});

describe('runs', () => {
  it.each([
    ['new towers', { rank: unlocksFirst }],
    ['boons', { rank: boonsFirst }],
  ] as [string, Strategy][])('are a coin flip for a steady builder who prefers %s and never uses abilities', (name, strategy) => {
    const { results, wins } = playSeeds(name, strategy);
    expect(wins).toBeGreaterThanOrEqual(BALANCE_BAND.min);
    expect(wins).toBeLessThanOrEqual(BALANCE_BAND.max);
    expect(unsalliedLosses(results)).toEqual([]);
  }, 300_000);
});
