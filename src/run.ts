import { ABILITIES, ABILITY_ORDER } from './data/abilities';
import { BOON_IDS, BOONS } from './data/boons';
import { LEVELS } from './data/levels';
import { TOWER_ORDER, TOWERS } from './data/towers';
import type { AbilityKind, BoonSpec, LevelSpec, TowerKind } from './data/types';
import { boonApplies, type Loadout } from './sim/loadout';
import { seededRandom } from './sim/math';

export const RUN_LIVES = 20;
const THREAT_BY_BATTLE = [0, 1.25, 2.5, 3.6, 4.8];
export const RUN_LENGTH = THREAT_BY_BATTLE.length;
const STARTING_TOWERS: TowerKind[] = ['watchtower', 'bombard'];
const OFFER_SIZE = 3;
const SHOP_SIZE = 4;
const WALLS = 'walls';

const CROWNS_PER_WIN = 3;
const LIVES_KEPT_BONUS: { maxLeaks: number; crowns: number }[] = [
  { maxLeaks: 0, crowns: 2 },
  { maxLeaks: 3, crowns: 1 },
];
const EARLY_CALLS_PER_CROWN = 3;
const MAX_EARLY_CROWNS = 3;
const PRICE_BY_TYPE = { tower: 8, ability: 5, boon: 4 } as const;
const BOON_PRICES: Record<string, number> = { masons: 5, drillmasters: 5, 'war-chest': 5, walls: 3 };

export type Reward = { type: 'tower'; kind: TowerKind } | { type: 'ability'; kind: AbilityKind } | { type: 'boon'; id: string };

export interface ShopItem {
  reward: Reward;
  price: number;
  sold?: boolean;
}

export interface Earnings {
  leaks: number;
  win: number;
  livesKept: number;
  early: number;
  total: number;
}

type RunStatus = 'battle' | 'reward' | 'won' | 'lost';

export interface RunState {
  version: 2;
  seed: number;
  battles: string[];
  battle: number;
  towers: TowerKind[];
  abilities: AbilityKind[];
  boons: string[];
  lives: number;
  status: RunStatus;
  offer: Reward[];
  freeTaken: boolean;
  freeChoice: number | null;
  crowns: number;
  shop: ShopItem[];
  rerolls: number;
  earned: Earnings | null;
  carried: number;
  bought: Reward[];
}

type RunStateV1 = Omit<RunState, 'version' | 'freeTaken' | 'freeChoice' | 'crowns' | 'shop' | 'rerolls' | 'earned' | 'carried' | 'bought'> & { version: 1 };

export function newRun(seed: number): RunState {
  const random = seededRandom(seed);
  const [first, ...rest] = LEVELS.map((l) => l.id);
  const middle = shuffle(rest, random);
  const late = shuffle(LEVELS.map((l) => l.id).filter((id) => id !== middle[middle.length - 1]), random).slice(0, RUN_LENGTH - 1 - middle.length);
  return {
    version: 2,
    seed,
    battles: [first, ...middle, ...late],
    battle: 0,
    towers: [...STARTING_TOWERS],
    abilities: [],
    boons: [],
    lives: RUN_LIVES,
    status: 'battle',
    offer: [],
    freeTaken: false,
    freeChoice: null,
    crowns: 0,
    shop: [],
    rerolls: 0,
    earned: null,
    carried: 0,
    bought: [],
  };
}

export function restoreRun(saved: unknown): RunState | null {
  if (!saved || typeof saved !== 'object') return null;
  const run = saved as RunState | RunStateV1;
  if (run.status !== 'battle' && run.status !== 'reward') return null;
  if (run.version === 2) return { ...run, freeChoice: run.freeChoice ?? null, carried: run.carried ?? 0, bought: run.bought ?? [] };
  if (run.version !== 1) return null;
  const migrated: RunState = { ...run, version: 2, freeTaken: false, freeChoice: null, crowns: 0, shop: [], rerolls: 0, earned: null, carried: 0, bought: [] };
  if (migrated.status === 'reward') migrated.shop = rollShop(migrated);
  return migrated;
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

export function earningsFor(livesBefore: number, livesLeft: number, earlyCalls: number): Earnings {
  const leaks = Math.max(0, livesBefore - livesLeft);
  const win = CROWNS_PER_WIN;
  const livesKept = LIVES_KEPT_BONUS.find((tier) => leaks <= tier.maxLeaks)?.crowns ?? 0;
  const early = Math.min(MAX_EARLY_CROWNS, Math.floor(earlyCalls / EARLY_CALLS_PER_CROWN));
  return { leaks, win, livesKept, early, total: win + livesKept + early };
}

export function finishBattle(run: RunState, won: boolean, livesLeft: number, earlyCalls = 0): RunState {
  const cleared = { offer: [], shop: [], freeTaken: false, freeChoice: null, rerolls: 0, bought: [], carried: run.crowns };
  if (!won) return { ...run, ...cleared, lives: 0, status: 'lost', earned: null };
  const earned = earningsFor(run.lives, livesLeft, earlyCalls);
  const next: RunState = { ...run, ...cleared, lives: livesLeft, crowns: run.crowns + earned.total, earned };
  if (isFinalBattle(run)) return { ...next, status: 'won' };
  const withOffer: RunState = { ...next, status: 'reward', offer: rollOffer(next) };
  return { ...withOffer, shop: rollShop(withOffer) };
}

export function takeFree(run: RunState, index: number): RunState {
  const reward = run.offer[index];
  if (run.status !== 'reward' || run.freeTaken || !reward) return run;
  return grant({ ...run, freeTaken: true, freeChoice: index }, reward);
}

export function canBuy(run: RunState, index: number): boolean {
  const item = run.shop[index];
  return run.status === 'reward' && !!item && !item.sold && run.crowns >= item.price && rewardAvailable(item.reward, run);
}

export function buy(run: RunState, index: number): RunState {
  if (!canBuy(run, index)) return run;
  const item = run.shop[index];
  const shop = run.shop.map((s, i) => (i === index ? { ...s, sold: true } : s));
  return grant({ ...run, crowns: run.crowns - item.price, shop, bought: [...run.bought, item.reward] }, item.reward);
}

export function rerollCost(run: RunState): number {
  return run.rerolls + 1;
}

export function canReroll(run: RunState): boolean {
  return run.status === 'reward' && run.crowns >= rerollCost(run);
}

export function reroll(run: RunState): RunState {
  if (!canReroll(run)) return run;
  const next: RunState = { ...run, crowns: run.crowns - rerollCost(run), rerolls: run.rerolls + 1 };
  return { ...next, shop: rollShop(next, run.shop) };
}

export function marchOn(run: RunState): RunState {
  if (run.status !== 'reward' || !run.freeTaken) return run;
  return { ...run, battle: run.battle + 1, status: 'battle', offer: [], shop: [], freeTaken: false, freeChoice: null, rerolls: 0, earned: null, carried: 0, bought: [] };
}

export function priceOf(reward: Reward): number {
  return reward.type === 'boon' ? (BOON_PRICES[reward.id] ?? PRICE_BY_TYPE.boon) : PRICE_BY_TYPE[reward.type];
}

function grant(run: RunState, reward: Reward): RunState {
  const next = { ...run };
  if (reward.type === 'tower') next.towers = sortTowers([...run.towers, reward.kind]);
  else if (reward.type === 'ability') next.abilities = ABILITY_ORDER.filter((k) => k === reward.kind || run.abilities.includes(k));
  else {
    next.boons = [...run.boons, reward.id];
    next.lives = run.lives + (BOONS[reward.id].kingdom?.lives ?? 0);
  }
  next.shop = next.shop.map((item) => (item.sold || rewardAvailable(item.reward, next) ? item : { ...item, sold: true }));
  return next;
}

function rewardAvailable(reward: Reward, run: RunState): boolean {
  if (reward.type === 'tower') return !run.towers.includes(reward.kind);
  if (reward.type === 'ability') return !run.abilities.includes(reward.kind);
  return boonEligible(BOONS[reward.id], run);
}

function unlocksFor(run: RunState): Reward[] {
  return [
    ...TOWER_ORDER.filter((k) => !run.towers.includes(k)).map((kind): Reward => ({ type: 'tower', kind })),
    ...ABILITY_ORDER.filter((k) => !run.abilities.includes(k)).map((kind): Reward => ({ type: 'ability', kind })),
  ];
}

function boonsFor(run: RunState): Reward[] {
  return BOON_IDS.filter((id) => boonEligible(BOONS[id], run)).map((id): Reward => ({ type: 'boon', id }));
}

function rollOffer(run: RunState): Reward[] {
  const random = seededRandom(run.seed * 31 + run.battle * 7919 + 1);
  const unlocks = shuffle(unlocksFor(run), random);
  const boons = shuffle(boonsFor(run), random);
  const offer: Reward[] = [];
  if (unlocks.length) offer.push(unlocks.shift()!);
  while (offer.length < OFFER_SIZE && (boons.length || unlocks.length)) offer.push((boons.length ? boons : unlocks).shift()!);
  return offer;
}

function rollShop(run: RunState, previous: ShopItem[] = []): ShopItem[] {
  const random = seededRandom(run.seed * 37 + run.battle * 7919 + run.rerolls * 104729 + 2);
  const offered = new Set(run.offer.map(rewardKey));
  const stale = new Set(previous.map((item) => rewardKey(item.reward)));
  const fresh = (reward: Reward) => !offered.has(rewardKey(reward));
  const isNew = (reward: Reward) => !stale.has(rewardKey(reward));
  const walls: Reward = { type: 'boon', id: WALLS };
  const wallsSlot = run.rerolls === 0 && fresh(walls) && rewardAvailable(walls, run) ? 1 : 0;
  const unlocks = shuffle(unlocksFor(run).filter(fresh), random);
  const boons = shuffle(boonsFor(run).filter((r) => fresh(r) && !(wallsSlot && rewardKey(r) === WALLS)), random);
  const lead = unlocks.find(isNew) ?? unlocks[0];
  const others = unlocks.filter((r) => r !== lead);
  const queue = [...boons.filter(isNew), ...others.filter(isNew), ...boons.filter((r) => !isNew(r)), ...others.filter((r) => !isNew(r))];
  const picks = (lead ? [lead, ...queue] : queue).slice(0, SHOP_SIZE - wallsSlot);
  if (wallsSlot) picks.push(walls);
  return picks.map((reward) => ({ reward, price: priceOf(reward) }));
}

function rewardKey(reward: Reward): string {
  return reward.type === 'boon' ? reward.id : `${reward.type}:${reward.kind}`;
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
