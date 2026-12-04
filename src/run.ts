import { ABILITIES, ABILITY_ORDER } from './data/abilities';
import { BOON_IDS, BOONS } from './data/boons';
import { LEVELS } from './data/levels';
import { TOWER_ORDER, TOWERS } from './data/towers';
import type { AbilityKind, BoonSpec, LevelSpec, TowerKind } from './data/types';
import { boonApplies, type Loadout } from './sim/loadout';
import { seededRandom } from './sim/math';

export const RUN_LIVES = 20;
const THREAT_BY_BATTLE = [0, 0.45, 0.9, 1.35, 1.8];
export const RUN_LENGTH = THREAT_BY_BATTLE.length;
const STARTING_TOWERS: TowerKind[] = ['watchtower', 'bombard'];
const OFFER_SIZE = 3;

export type Reward = { type: 'tower'; kind: TowerKind } | { type: 'ability'; kind: AbilityKind } | { type: 'boon'; id: string };

type RunStatus = 'battle' | 'reward' | 'won' | 'lost';

export interface RunState {
  version: 1;
  seed: number;
  battles: string[];
  battle: number;
  towers: TowerKind[];
  abilities: AbilityKind[];
  boons: string[];
  lives: number;
  status: RunStatus;
  offer: Reward[];
}

export function newRun(seed: number): RunState {
  const random = seededRandom(seed);
  const [first, ...rest] = LEVELS.map((l) => l.id);
  const middle = shuffle(rest, random);
  const late = shuffle(LEVELS.map((l) => l.id).filter((id) => id !== middle[middle.length - 1]), random).slice(0, RUN_LENGTH - 1 - middle.length);
  return {
    version: 1,
    seed,
    battles: [first, ...middle, ...late],
    battle: 0,
    towers: [...STARTING_TOWERS],
    abilities: [],
    boons: [],
    lives: RUN_LIVES,
    status: 'battle',
    offer: [],
  };
}

export function levelFor(run: RunState): LevelSpec {
  return LEVELS.find((l) => l.id === run.battles[run.battle]) ?? LEVELS[0];
}

function isFinalBattle(run: RunState): boolean {
  return run.battle === run.battles.length - 1;
}

export function loadoutFor(run: RunState): Loadout {
  return {
    towers: run.towers,
    abilities: run.abilities,
    boons: run.boons,
    freeTowers: run.towers.filter((k) => !STARTING_TOWERS.includes(k)),
    lives: run.lives,
    threat: THREAT_BY_BATTLE[run.battle] ?? 0,
  };
}

export function finishBattle(run: RunState, won: boolean, livesLeft: number): RunState {
  if (!won) return { ...run, lives: 0, status: 'lost', offer: [] };
  const next = { ...run, lives: livesLeft };
  if (isFinalBattle(run)) return { ...next, status: 'won' };
  return { ...next, status: 'reward', offer: rollOffer(next) };
}

export function chooseReward(run: RunState, reward: Reward): RunState {
  if (run.status !== 'reward') return run;
  const next: RunState = { ...run, battle: run.battle + 1, status: 'battle', offer: [] };
  if (reward.type === 'tower') next.towers = sortTowers([...run.towers, reward.kind]);
  else if (reward.type === 'ability') next.abilities = ABILITY_ORDER.filter((k) => k === reward.kind || run.abilities.includes(k));
  else {
    next.boons = [...run.boons, reward.id];
    next.lives = run.lives + (BOONS[reward.id].kingdom?.lives ?? 0);
  }
  return next;
}

function rollOffer(run: RunState): Reward[] {
  const random = seededRandom(run.seed * 31 + run.battle * 7919 + 1);
  const unlocks: Reward[] = [
    ...TOWER_ORDER.filter((k) => !run.towers.includes(k)).map((kind): Reward => ({ type: 'tower', kind })),
    ...ABILITY_ORDER.filter((k) => !run.abilities.includes(k)).map((kind): Reward => ({ type: 'ability', kind })),
  ];
  const boons = BOON_IDS.filter((id) => boonEligible(BOONS[id], run)).map((id): Reward => ({ type: 'boon', id }));
  const offer: Reward[] = [];
  const shuffledUnlocks = shuffle(unlocks, random);
  const shuffledBoons = shuffle(boons, random);
  if (shuffledUnlocks.length) offer.push(shuffledUnlocks.shift()!);
  while (offer.length < OFFER_SIZE && (shuffledBoons.length || shuffledUnlocks.length)) {
    offer.push((shuffledBoons.length ? shuffledBoons : shuffledUnlocks).shift()!);
  }
  return offer;
}

export function isRunOver(run: RunState): boolean {
  return run.status === 'won' || run.status === 'lost';
}

export function boonEligible(boon: BoonSpec, run: Pick<RunState, 'towers' | 'abilities' | 'boons'>): boolean {
  if (!boon.repeatable && run.boons.includes(boon.id)) return false;
  const scope = boon.scope;
  if ('tower' in scope || 'category' in scope) return run.towers.some((k) => boonApplies(boon, k));
  if ('ability' in scope) return run.abilities.includes(scope.ability);
  if ('anyAbility' in scope) return run.abilities.length > 0;
  return true;
}

interface RewardInfo {
  label: string;
  name: string;
  description: string;
}

export function describeReward(reward: Reward): RewardInfo {
  if (reward.type === 'tower') {
    const spec = TOWERS[reward.kind];
    return { label: 'New tower', name: spec.name, description: `${spec.description} Your first one in every battle is free.` };
  }
  if (reward.type === 'ability') {
    const spec = ABILITIES[reward.kind];
    return { label: 'New ability', name: spec.name, description: spec.description };
  }
  const boon = BOONS[reward.id];
  return { label: 'Boon', name: boon.name, description: boon.description };
}

function sortTowers(kinds: TowerKind[]): TowerKind[] {
  return TOWER_ORDER.filter((k) => kinds.includes(k));
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
