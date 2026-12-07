import { ABILITIES, ABILITY_ORDER } from './data/abilities';
import { BOON_IDS, BOONS } from './data/boons';
import { ONE_DAY, WIND_TURN_WAVE, WIND_TURNS } from './data/day';
import { LEVELS } from './data/levels';
import { TOWER_ORDER, TOWERS } from './data/towers';
import type { AbilityKind, BoonSpec, DaySpec, LevelSpec, Lighting, TowerKind } from './data/types';
import type { TowerRecord } from './sim/entities';
import type { Game } from './sim/game';
import { boonApplies, type Loadout } from './sim/loadout';
import { seededRandom } from './sim/math';
import { isVowId, judgeVow, type VowId, type VowOutcome, vowLoadout } from './vows';

export const RUN_LIVES = 20;
const THREAT_BY_BATTLE = [0.75, 2.5, 2.6, 3.75, 5.0];
export const RUN_LENGTH = THREAT_BY_BATTLE.length;
const STARTING_TOWERS: TowerKind[] = ['watchtower', 'bombard'];
const OFFER_SIZE = 3;
export const OPENING_CHOICES = 3;
export const OPENING_PICKS = 1;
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
const BOON_PRICES: Record<string, number> = {
  masons: 5,
  drillmasters: 5,
  'war-chest': 5,
  walls: 3,
  shatter: 5,
  gleaners: 5,
  'bell-ringers': 3,
  'long-shadows': 3,
  engineers: 3,
};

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
  vow: VowOutcome | null;
  spent: number;
  total: number;
}

export interface Veteran {
  kind: TowerKind;
  branch: number;
  tier: number;
  kills: number;
  from: string;
  enlisted: boolean;
}

export interface BattleNotes {
  crownsSpent: number;
  peakTowers: number;
  towers: TowerRecord[];
  lastStand: boolean;
}

export const NO_NOTES: BattleNotes = { crownsSpent: 0, peakTowers: 0, towers: [], lastStand: false };

type RunStatus = 'opening' | 'battle' | 'reward' | 'won' | 'lost';

export interface RunState {
  version: 4;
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
  vow: VowId | null;
  veteran: Veteran | null;
  lastStandSpent: boolean;
}

type RunStateV3 = Omit<RunState, 'version' | 'status' | 'lastStandSpent'> & { version: 3; status: Exclude<RunStatus, 'opening'> };
type RunStateV2 = Omit<RunStateV3, 'version' | 'vow' | 'veteran' | 'earned'> & { version: 2; earned: Omit<Earnings, 'vow' | 'spent'> | null };
type RunStateV1 = Omit<RunStateV2, 'version' | 'freeTaken' | 'freeChoice' | 'crowns' | 'shop' | 'rerolls' | 'earned' | 'carried' | 'bought'> & { version: 1 };

export function newRun(seed: number): RunState {
  const random = seededRandom(seed);
  const [first, ...rest] = LEVELS.map((l) => l.id);
  const middle = shuffle(rest, random);
  const late = shuffle(LEVELS.map((l) => l.id).filter((id) => id !== middle[middle.length - 1]), random).slice(0, RUN_LENGTH - 1 - middle.length);
  const run: RunState = {
    version: 4,
    seed,
    battles: [first, ...middle, ...late],
    battle: 0,
    towers: [...STARTING_TOWERS],
    abilities: [],
    boons: [],
    lives: RUN_LIVES,
    status: 'opening',
    offer: [],
    freeTaken: false,
    freeChoice: null,
    crowns: 0,
    shop: [],
    rerolls: 0,
    earned: null,
    carried: 0,
    bought: [],
    vow: null,
    veteran: null,
    lastStandSpent: false,
  };
  return { ...run, offer: rollOpening(run) };
}

export function restoreRun(saved: unknown): RunState | null {
  if (!saved || typeof saved !== 'object') return null;
  let run = saved as RunStateV1 | RunStateV2 | RunStateV3 | RunState;
  if (run.status !== 'opening' && run.status !== 'battle' && run.status !== 'reward') return null;
  const freshShop = run.version === 1 && run.status === 'reward';
  if (run.version === 1) run = { ...run, version: 2, freeTaken: false, freeChoice: null, crowns: 0, shop: [], rerolls: 0, earned: null, carried: 0, bought: [] };
  if (run.version === 2) run = { ...run, version: 3, vow: null, veteran: null, earned: run.earned && { ...run.earned, vow: null, spent: 0 } };
  if (run.version === 3) run = { ...run, version: 4, lastStandSpent: false };
  if (run.version !== 4) return null;
  const towers = sortTowers([...STARTING_TOWERS, ...listOf(run.towers)]);
  const offer = listOf(run.offer).filter(isKnownReward);
  const chosen = run.freeChoice == null ? undefined : run.offer?.[run.freeChoice];
  const restored: RunState = {
    ...run,
    towers,
    abilities: ABILITY_ORDER.filter((k) => listOf(run.abilities).includes(k)),
    boons: listOf(run.boons).filter((id): id is string => BOON_IDS.includes(id as string)),
    offer,
    freeChoice: chosen && offer.includes(chosen) ? offer.indexOf(chosen) : null,
    shop: listOf(run.shop).filter((item): item is ShopItem => !!item && typeof item === 'object' && isKnownReward((item as ShopItem).reward)),
    carried: run.carried ?? 0,
    bought: listOf(run.bought).filter(isKnownReward),
    vow: isVowId(run.vow) ? run.vow : null,
    veteran: cleanVeteran(run.veteran, towers),
    earned: run.earned && { ...run.earned, vow: isVowId(run.earned.vow?.id) ? run.earned.vow : null, spent: run.earned.spent ?? 0 },
    lastStandSpent: run.lastStandSpent === true,
  };
  if (restored.status === 'opening' && restored.offer.every((r) => openingTaken(restored, r))) restored.offer = rollOpening(restored);
  if (restored.status === 'reward' && !restored.freeTaken && !restored.offer.length) restored.offer = rollOffer(restored);
  if (freshShop) restored.shop = rollShop(restored);
  return restored;
}

function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function isKnownReward(value: unknown): value is Reward {
  if (!value || typeof value !== 'object') return false;
  const reward = value as Partial<{ type: string; kind: string; id: string }>;
  if (reward.type === 'tower') return (TOWER_ORDER as string[]).includes(reward.kind!);
  if (reward.type === 'ability') return (ABILITY_ORDER as string[]).includes(reward.kind!);
  return reward.type === 'boon' && BOON_IDS.includes(reward.id!);
}

function cleanVeteran(v: unknown, towers: TowerKind[]): Veteran | null {
  if (!v || typeof v !== 'object') return null;
  const vet = v as Partial<Veteran>;
  if (typeof vet.kind !== 'string' || !(vet.kind in TOWERS) || !towers.includes(vet.kind) || typeof vet.from !== 'string') return null;
  const branches = TOWERS[vet.kind].branches;
  const whole = (n: unknown, max: number): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= max;
  if (!whole(vet.branch, branches.length - 1) || !whole(vet.tier, branches[vet.branch].tiers.length) || !whole(vet.kills, Infinity)) return null;
  return { ...(vet as Veteran), enlisted: vet.enlisted ?? true };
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
    crowns: run.crowns,
    day: dayFor(run),
    lastStandSpent: run.lastStandSpent,
    ...(run.status === 'battle' ? battleOrders(run) : {}),
  };
}

export function dayFor(run: Pick<RunState, 'seed' | 'battle'>): DaySpec {
  const random = seededRandom(run.seed * 53 + run.battle * 7919 + 5);
  const first = Math.floor(random() * 8);
  const turn = WIND_TURNS[Math.floor(random() * WIND_TURNS.length)];
  return { parts: partsFor(run), winds: [first, (first + turn) % 8], turnAt: WIND_TURN_WAVE };
}

function partsFor(_run: Pick<RunState, 'seed' | 'battle'>): readonly Lighting[] {
  // The Return chooses later days here in stage 4.
  return ONE_DAY;
}

function battleOrders(run: RunState): Pick<Loadout, 'maxTowers' | 'veteran'> {
  const v = run.veteran;
  return { ...vowLoadout(run.vow), ...(v ? { veteran: { kind: v.kind, branch: v.branch, tier: v.tier, kills: v.kills, from: v.from } } : {}) };
}

export function notesFrom(game: Pick<Game, 'crownsSpent' | 'stats'>): BattleNotes {
  return { crownsSpent: game.crownsSpent, peakTowers: game.stats.peakTowers, towers: [...game.stats.towers.values()], lastStand: game.stats.lastStand !== null };
}

export function earningsFor(livesBefore: number, livesLeft: number, earlyCalls: number, vow: VowOutcome | null = null, spent = 0): Earnings {
  const leaks = Math.max(0, livesBefore - livesLeft);
  const win = CROWNS_PER_WIN;
  const livesKept = LIVES_KEPT_BONUS.find((tier) => leaks <= tier.maxLeaks)?.crowns ?? 0;
  const early = Math.min(MAX_EARLY_CROWNS, Math.floor(earlyCalls / EARLY_CALLS_PER_CROWN));
  return { leaks, win, livesKept, early, vow, spent, total: win + livesKept + early + (vow?.crowns ?? 0) };
}

export function finishBattle(run: RunState, won: boolean, livesLeft: number, earlyCalls = 0, notes: BattleNotes = NO_NOTES): RunState {
  const spent = Math.min(run.crowns, Math.max(0, notes.crownsSpent));
  const lastStandSpent = run.lastStandSpent || notes.lastStand;
  const cleared = { offer: [], shop: [], freeTaken: false, freeChoice: null, rerolls: 0, bought: [], carried: run.crowns - spent, vow: null, veteran: null, lastStandSpent };
  if (!won) return { ...run, ...cleared, lives: 0, status: 'lost', earned: null };
  const leaks = Math.max(0, run.lives - livesLeft);
  const vow = judgeVow(run.vow, { leaks, earlyCalls, peakTowers: notes.peakTowers });
  const earned = earningsFor(run.lives, livesLeft, earlyCalls, vow, spent);
  const next: RunState = { ...run, ...cleared, lives: livesLeft, crowns: run.crowns - spent + earned.total, earned };
  if (isFinalBattle(run)) return { ...next, status: 'won' };
  const withOffer: RunState = { ...next, status: 'reward', veteran: pickVeteran(notes.towers, levelFor(run).id), offer: rollOffer(next) };
  return { ...withOffer, shop: rollShop(withOffer) };
}

export function livesGainedAtReward(run: RunState): number {
  if (run.status !== 'reward') return 0;
  const free = run.freeChoice === null ? [] : [run.offer[run.freeChoice]];
  return [...run.bought, ...free].reduce((lives, reward) => lives + (reward?.type === 'boon' ? (BOONS[reward.id].kingdom?.lives ?? 0) : 0), 0);
}

export function pickVeteran(records: readonly TowerRecord[], from: string): Veteran | null {
  let best: TowerRecord | null = null;
  for (const r of records) {
    if (r.sold || r.damage <= 0) continue;
    if (!best || r.damage > best.damage || (r.damage === best.damage && r.kills > best.kills)) best = r;
  }
  if (!best) return null;
  return { kind: best.kind, branch: best.branch ?? 0, tier: 0, kills: best.kills + (best.carriedKills ?? 0), from, enlisted: true };
}

export function swearVow(run: RunState, id: VowId | null): RunState {
  if (run.status !== 'reward' || (id !== null && !isVowId(id))) return run;
  return { ...run, vow: id === run.vow ? null : id };
}

export function enlistVeteran(run: RunState, on: boolean): RunState {
  if (run.status !== 'reward' || !run.veteran) return run;
  return { ...run, veteran: { ...run.veteran, enlisted: on } };
}

export function takeOpening(run: RunState, index: number): RunState {
  const reward = run.offer[index];
  if (run.status !== 'opening' || !reward || openingTaken(run, reward)) return run;
  const next = grant(run, reward);
  return openingPicksLeft(next) > 0 ? next : { ...next, status: 'battle', offer: [] };
}

export function openingTaken(run: Pick<RunState, 'boons'>, reward: Reward): boolean {
  return reward.type === 'boon' && run.boons.includes(reward.id);
}

export function openingPicksLeft(run: Pick<RunState, 'status' | 'boons'>): number {
  return run.status === 'opening' ? Math.max(0, OPENING_PICKS - run.boons.length) : 0;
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
  return {
    ...run,
    battle: run.battle + 1,
    status: 'battle',
    offer: [],
    shop: [],
    freeTaken: false,
    freeChoice: null,
    rerolls: 0,
    earned: null,
    carried: 0,
    bought: [],
    vow: run.vow,
    veteran: run.veteran?.enlisted ? run.veteran : null,
  };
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

function rollOpening(run: RunState): Reward[] {
  return shuffle(boonsFor(run), seededRandom(run.seed * 43 + 3)).slice(0, OPENING_CHOICES);
}

function rollOffer(run: RunState): Reward[] {
  const random = seededRandom(run.seed * 31 + run.battle * 7919 + 1);
  const unlocks = towersFirst(shuffle(unlocksFor(run), random));
  const boons = shuffle(boonsFor(run), random);
  const offer: Reward[] = [];
  if (unlocks.length) offer.push(unlocks.shift()!);
  while (offer.length < OFFER_SIZE && (boons.length || unlocks.length)) offer.push((boons.length ? boons : unlocks).shift()!);
  return offer;
}

function towersFirst(rewards: Reward[]): Reward[] {
  return [...rewards.filter((r) => r.type === 'tower'), ...rewards.filter((r) => r.type !== 'tower')];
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
  if (boon.requires?.towers?.some((k) => !run.towers.includes(k)) || boon.requires?.abilities?.some((k) => !run.abilities.includes(k))) return false;
  return scopeApplies(boon, run);
}

function scopeApplies(boon: BoonSpec, run: Pick<RunState, 'towers' | 'abilities'>): boolean {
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

function sortTowers(kinds: readonly unknown[]): TowerKind[] {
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
