import { BOONS } from '../data/boons';
import { TOWERS } from '../data/towers';
import type { LevelSpec, TowerCategory, TowerKind, TowerStats } from '../data/types';
import { buy, canBuy, finishBattle, levelFor, loadoutFor, marchOn, newRun, notesFrom, openingTaken, type Reward, type RunState, swearVow, takeFree, takeOpening } from '../run';
import type { VowId } from '../vows';
import type { GameStats } from './entities';
import { Game } from './game';
import { boonCategory } from './loadout';

export type Action = { build: TowerKind } | { upgrade: TowerKind; branch: number };

export function bestSpot(game: Game, kind: TowerKind, free = false, stats: TowerStats = game.statsFor(kind, TOWERS[kind].stats)) {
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
      if (game.placementProblem(kind, x, z, free)) continue;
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
  if ('build' in action && game.atTowerCap) return true;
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

export function autoplay(level: LevelSpec | Game, plan: Action[]) {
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

export const competent: Action[] = [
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

export const competentWithSupport: Action[] = [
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

export type Preference = (reward: Reward, run: RunState) => number;

export const SKIP = 100;

export interface Strategy {
  rank: Preference;
  plan?: (run: RunState) => Action[];
  vow?: VowId;
  levy?: boolean;
  reserve?: number;
}

export interface BattleLog {
  level: string;
  won: boolean;
  boonGains: GameStats['boonGains'];
  honours: GameStats['honours'];
}

export interface RunResult {
  run: RunState;
  livesAfterBattle: number[];
  crownsEarned: number[];
  purchases: number;
  battles: BattleLog[];
}

export const unlocksFirst: Preference = (r) => (r.type === 'tower' ? 0 : r.type === 'boon' ? 1 : 2);
export const boonsFirst: Preference = (r) => (r.type === 'boon' ? 0 : 1);

const SYNERGY_RANK: Record<string, number> = {
  shatter: 1,
  'tarred-arrows': 1,
  gleaners: 2,
  beacons: 2,
  ransom: 3,
  'lingering-chill': 3,
  'bitter-cold': 3,
  'bell-ringers': 4,
  'rallying-cry': 4,
  'black-powder': 4,
  fletchers: 4,
  'long-shadows': SKIP,
  engineers: SKIP,
  'second-quiver': SKIP,
  couriers: SKIP,
  'heavy-volley': SKIP,
  'deep-winter': SKIP,
};

const RULE_TIEBREAK = 0.25;

export const synergy: Preference = (r, run) => {
  if (r.type === 'ability') return SKIP;
  if (r.type === 'tower') return r.kind === 'frost' ? 0 : 0.5;
  const chillPayoff = run.boons.includes('shatter') || run.boons.includes('tarred-arrows');
  if (!chillPayoff && (r.id === 'lingering-chill' || r.id === 'bitter-cold')) return 6;
  const rank = SYNERGY_RANK[r.id] ?? 5;
  return rank < SKIP && BOONS[r.id].rules ? rank - RULE_TIEBREAK : rank;
};

export function chase(category: TowerCategory): Preference {
  return (r) => {
    if (r.type === 'boon') return boonCategory(BOONS[r.id]) === category ? 0 : 2;
    if (r.type === 'tower') return TOWERS[r.kind].category === category ? 1 : 3;
    return 4;
  };
}

export function steadyPlan(run: RunState): Action[] {
  return run.towers.includes('banner') ? competentWithSupport : competent;
}

export function synergyPlan(run: RunState): Action[] {
  const chillPayoff = run.boons.includes('shatter') || run.boons.includes('tarred-arrows');
  const shatter = run.boons.includes('shatter');
  return steadyPlan(run).map((a) => {
    if (!('upgrade' in a)) return a;
    if ((chillPayoff && a.upgrade === 'frost') || (shatter && a.upgrade === 'bombard')) return { ...a, branch: 0 };
    return a;
  });
}

function shopWithPreference(run: RunState, strategy: Strategy) {
  const reserve = strategy.reserve ?? 0;
  for (let bought = 0; ; bought++) {
    const wanted = run.shop
      .map((item, index) => ({ item, index, rank: strategy.rank(item.reward, run) }))
      .filter(({ item, index, rank }) => canBuy(run, index) && item.reward.type !== 'ability' && rank < SKIP && run.crowns - item.price >= reserve)
      .sort((a, b) => a.rank - b.rank);
    if (!wanted.length) return { run, bought };
    run = buy(run, wanted[0].index);
  }
}

function preferred(run: RunState, strategy: Strategy, indices: number[]): number {
  return indices.sort((a, b) => strategy.rank(run.offer[a], run) - strategy.rank(run.offer[b], run))[0];
}

function placeVeteran(game: Game) {
  if (!game.veteran) return;
  const spot = bestSpot(game, game.veteran.kind, true, game.veteranStats()!);
  if (spot) game.placeVeteran(spot.x, spot.z);
}

export function playRun(seed: number, strategy: Strategy): RunResult {
  const plan = strategy.plan ?? steadyPlan;
  let run: RunState = newRun(seed);
  while (run.status === 'opening') {
    const open = run.offer.map((_, i) => i).filter((i) => !openingTaken(run, run.offer[i]));
    const next = takeOpening(run, preferred(run, strategy, open));
    if (next === run) break;
    run = next;
  }
  const livesAfterBattle: number[] = [];
  const crownsEarned: number[] = [];
  const battles: BattleLog[] = [];
  let purchases = 0;
  while (run.status === 'battle') {
    const game = new Game(levelFor(run), loadoutFor(run));
    placeVeteran(game);
    if (strategy.levy) while (game.canLevy()) game.levy();
    autoplay(game, plan(run));
    const won = game.phase === 'won';
    battles.push({ level: game.level.id, won, boonGains: { ...game.stats.boonGains }, honours: { ...game.stats.honours } });
    if (process.env.DEBUG_BALANCE) console.log(`run ${seed} ${game.level.id}: ${won ? 'won' : 'lost'} gains ${JSON.stringify(game.stats.boonGains)} honours ${JSON.stringify(game.stats.honours)}`);
    run = finishBattle(run, won, game.lives, game.stats.earlyCalls, notesFrom(game));
    livesAfterBattle.push(run.lives);
    if (run.earned) crownsEarned.push(run.earned.total);
    if (run.status !== 'reward') break;
    if (strategy.vow) run = swearVow(run, strategy.vow);
    const shopped = shopWithPreference(takeFree(run, preferred(run, strategy, run.offer.map((_, i) => i))), strategy);
    purchases += shopped.bought;
    run = marchOn(shopped.run);
  }
  return { run, livesAfterBattle, crownsEarned, purchases, battles };
}

export const BALANCE_SEEDS = Array.from({ length: 16 }, (_, i) => 2000 + i);
export const BALANCE_BAND = { min: 4, max: 12 } as const;

export function playSeeds(name: string, strategy: Strategy): { results: RunResult[]; wins: number } {
  const results = BALANCE_SEEDS.map((seed) => playRun(seed, strategy));
  for (const { run, livesAfterBattle, crownsEarned } of results) {
    console.log(`${name} run ${run.seed}: ${run.status} ${run.battles.join(' > ')} lives ${livesAfterBattle.join(' ')} crowns ${crownsEarned.join(' ')} towers ${run.towers.join(',')} boons ${run.boons.join(',')}`);
  }
  const wins = results.filter((r) => r.run.status === 'won').length;
  const earned = results.flatMap((r) => r.crownsEarned);
  const screens = results.reduce((n, r) => n + r.livesAfterBattle.length - 1, 0);
  const purchases = results.reduce((n, r) => n + r.purchases, 0);
  const perWin = earned.length ? (earned.reduce((a, b) => a + b, 0) / earned.length).toFixed(1) : '0';
  const perScreen = screens ? (purchases / screens).toFixed(2) : '0';
  console.log(`${name}: runs won ${wins} of ${results.length}, crowns per win ${perWin}, purchases per reward screen ${perScreen}`);
  return { results, wins };
}
