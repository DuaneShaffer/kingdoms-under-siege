import { describe, expect, it } from 'vitest';
import { LEVEL_1 } from '../data/level1';
import { LEVEL_2 } from '../data/level2';
import { LEVEL_3 } from '../data/level3';
import { TOWERS } from '../data/towers';
import type { LevelSpec, TowerKind } from '../data/types';
import { buy, canBuy, finishBattle, levelFor, loadoutFor, marchOn, newRun, type Reward, type RunState, takeFree } from '../run';
import { Game } from './game';

type Action = { build: TowerKind } | { upgrade: TowerKind; branch: number };

function bestSpot(game: Game, kind: TowerKind) {
  const stats = game.statsFor(kind, TOWERS[kind].stats);
  const range = stats.range;
  const samples: { x: number; z: number }[] = [];
  const flyersMatter = !stats.groundOnly && game.level.waves.some((w) => w.some((g) => g.enemy === 'harpy'));
  const paths = flyersMatter ? [...game.routes, ...game.flightRoutes] : game.routes;
  for (const route of paths) for (let d = 0; d < route.length; d += 0.25) samples.push(route.pointAt(d));
  const towers = game.towers.filter((t) => t.kind !== 'banner');
  let best: { x: number; z: number } | undefined;
  let bestScore = -1;
  for (let x = -game.level.halfWidth; x <= game.level.halfWidth; x += 0.5) {
    for (let z = -game.level.halfDepth; z <= game.level.halfDepth; z += 0.5) {
      if (game.placementProblem(kind, x, z)) continue;
      const score =
        kind === 'banner'
          ? towers.filter((t) => Math.hypot(t.x - x, t.z - z) <= range).length
          : samples.filter((s) => Math.hypot(s.x - x, s.z - z) <= range).length;
      if (score > bestScore) {
        bestScore = score;
        best = { x, z };
      }
    }
  }
  return best;
}

function attempt(game: Game, action: Action): boolean {
  const kind = 'build' in action ? action.build : action.upgrade;
  if (!game.owns(kind)) return true;
  if ('build' in action) {
    if (game.gold < game.costOf(action.build)) return false;
    const spot = bestSpot(game, action.build);
    return !!spot && typeof game.build(action.build, spot.x, spot.z) !== 'string';
  }
  const candidates = game.towers.filter((t) => t.kind === action.upgrade && game.nextUpgrade(t, action.branch));
  if (candidates.length === 0) return true;
  const continuesBranch = (t: (typeof candidates)[number]) => (t.branch === action.branch ? 0 : 1);
  const tower = candidates.sort((a, b) => continuesBranch(a) - continuesBranch(b) || a.tier - b.tier)[0];
  return game.upgrade(tower.id, action.branch);
}

function autoplay(level: LevelSpec | Game, plan: Action[]) {
  const game = level instanceof Game ? level : new Game(level);
  const queue = [...plan];
  const livesAfterWave: number[] = [];
  while (!game.over && game.nextWave) {
    while (queue.length && attempt(game, queue[0])) queue.shift();
    game.startWave();
    for (let t = 0; t < 600 && !game.over && game.outstandingEnemies > 0; t += 0.05) {
      game.update(0.05);
      if (queue.length && attempt(game, queue[0])) queue.shift();
    }
    livesAfterWave.push(game.lives);
    if (process.env.DEBUG_BALANCE) {
      const towers = game.towers.map((t) => t.kind[0] + t.tier).join(',');
      console.log(`${game.level.id} wave ${game.wavesStarted}: lives ${game.lives} gold ${game.gold} towers ${towers} next ${JSON.stringify(queue[0])}`);
    }
  }
  return { game, livesAfterWave };
}

const repeatTail = (tail: Action[]) => Array.from({ length: 30 }, () => tail).flat();

const competent: Action[] = [
  { build: 'watchtower' },
  { build: 'watchtower' },
  { build: 'frost' },
  { build: 'bombard' },
  { upgrade: 'watchtower', branch: 0 },
  { build: 'watchtower' },
  { upgrade: 'bombard', branch: 0 },
  { upgrade: 'frost', branch: 0 },
  { upgrade: 'watchtower', branch: 0 },
  { build: 'bombard' },
  { upgrade: 'watchtower', branch: 0 },
  { upgrade: 'bombard', branch: 0 },
  { upgrade: 'bombard', branch: 1 },
  { upgrade: 'watchtower', branch: 0 },
  { build: 'frost' },
  { upgrade: 'frost', branch: 1 },
  { upgrade: 'watchtower', branch: 0 },
  { upgrade: 'bombard', branch: 1 },
  { upgrade: 'frost', branch: 0 },
  { upgrade: 'watchtower', branch: 0 },
  ...repeatTail([
    { build: 'watchtower' },
    { upgrade: 'watchtower', branch: 0 },
    { upgrade: 'watchtower', branch: 0 },
    { build: 'bombard' },
    { upgrade: 'bombard', branch: 0 },
    { upgrade: 'bombard', branch: 0 },
  ]),
];

const competentWithSupport: Action[] = [
  ...competent.slice(0, 12),
  { build: 'banner' },
  ...competent.slice(12, 20),
  { upgrade: 'banner', branch: 0 },
  ...repeatTail([
    { build: 'watchtower' },
    { upgrade: 'watchtower', branch: 0 },
    { build: 'frost' },
    { upgrade: 'frost', branch: 1 },
    { upgrade: 'watchtower', branch: 0 },
    { build: 'banner' },
    { upgrade: 'banner', branch: 0 },
    { build: 'bombard' },
    { upgrade: 'bombard', branch: 1 },
    { upgrade: 'frost', branch: 1 },
  ]),
];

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

type Preference = (reward: Reward) => number;

const unlocksFirst: Preference = (r) => (r.type === 'tower' ? 0 : r.type === 'boon' ? 1 : 2);
const boonsFirst: Preference = (r) => (r.type === 'boon' ? 0 : 1);

function shopWithPreference(run: RunState, rank: Preference) {
  for (let bought = 0; ; bought++) {
    const choices = run.shop.map((item, index) => ({ item, index })).filter(({ index }) => canBuy(run, index));
    const wanted = choices.filter(({ item }) => item.reward.type !== 'ability').sort((a, b) => rank(a.item.reward) - rank(b.item.reward));
    if (!wanted.length) return { run, bought };
    run = buy(run, wanted[0].index);
  }
}

function playRun(seed: number, rank: Preference) {
  let run: RunState = newRun(seed);
  const livesAfterBattle: number[] = [];
  const crownsEarned: number[] = [];
  let purchases = 0;
  while (run.status === 'battle') {
    const game = new Game(levelFor(run), loadoutFor(run));
    autoplay(game, run.towers.includes('banner') ? competentWithSupport : competent);
    run = finishBattle(run, game.phase === 'won', game.lives, game.stats.earlyCalls);
    livesAfterBattle.push(run.lives);
    if (run.earned) crownsEarned.push(run.earned.total);
    if (run.status !== 'reward') break;
    const free = run.offer.map((reward, index) => ({ reward, index })).sort((a, b) => rank(a.reward) - rank(b.reward))[0];
    const shopped = shopWithPreference(takeFree(run, free.index), rank);
    purchases += shopped.bought;
    run = marchOn(shopped.run);
  }
  return { run, livesAfterBattle, crownsEarned, purchases };
}

describe('runs', () => {
  it.each([
    ['new towers', unlocksFirst],
    ['boons', boonsFirst],
  ])('are a coin flip for a steady builder who prefers %s, shops greedily and never uses abilities', (_, rank) => {
    const results = Array.from({ length: 16 }, (_, i) => playRun(2000 + i, rank));
    for (const { run, livesAfterBattle, crownsEarned } of results) {
      console.log(`run ${run.seed}: ${run.status} ${run.battles.join(' > ')} lives ${livesAfterBattle.join(' ')} crowns ${crownsEarned.join(' ')} towers ${run.towers.join(',')} boons ${run.boons.join(',')}`);
    }
    const wins = results.filter((r) => r.run.status === 'won').length;
    const earned = results.flatMap((r) => r.crownsEarned);
    const screens = results.reduce((n, r) => n + r.livesAfterBattle.length - 1, 0);
    const purchases = results.reduce((n, r) => n + r.purchases, 0);
    console.log(`runs won: ${wins} of ${results.length}, crowns per win ${(earned.reduce((a, b) => a + b, 0) / earned.length).toFixed(1)}, purchases per reward screen ${(purchases / screens).toFixed(2)}`);
    expect(wins).toBeGreaterThanOrEqual(4);
    expect(wins).toBeLessThanOrEqual(12);
  }, 300_000);
});
