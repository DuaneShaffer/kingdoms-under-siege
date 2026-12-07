import { describe, expect, it } from 'vitest';
import { BOON_IDS, BOONS } from './data/boons';
import { ONE_DAY, WIND_TURN_WAVE } from './data/day';
import { TOWER_ORDER } from './data/towers';
import type { TowerKind } from './data/types';
import { BALANCE_SEEDS } from './sim/bots';
import type { TowerRecord } from './sim/entities';
import { Game } from './sim/game';
import {
  type BattleNotes,
  boonEligible,
  buy,
  canBuy,
  canReroll,
  dayFor,
  describeReward,
  earningsFor,
  enlistVeteran,
  finishBattle,
  levelFor,
  livesGainedAtReward,
  loadoutFor,
  marchOn,
  newRun,
  NO_NOTES,
  OPENING_CHOICES,
  OPENING_PICKS,
  openingPicksLeft,
  pickVeteran,
  priceOf,
  reroll,
  rerollCost,
  restoreRun,
  type Reward,
  RUN_LENGTH,
  RUN_LIVES,
  type RunState,
  swearVow,
  takeFree,
  takeOpening,
} from './run';
import type { VowId } from './vows';

const winThrough = (run: RunState, battles: number): RunState => {
  for (let i = 0; i < battles; i++) run = marchOn(takeFree(finishBattle(run, true, run.lives), 0));
  return run;
};

const key = (r: Reward) => JSON.stringify(r);
const frost: Reward = { type: 'tower', kind: 'frost' };
const fletchers: Reward = { type: 'boon', id: 'fletchers' };
const walls: Reward = { type: 'boon', id: 'walls' };
const item = (reward: Reward, price = priceOf(reward)) => ({ reward, price });
const atReward = (overrides: Partial<RunState>): RunState => ({ ...finishBattle(newRun(5), true, 20), ...overrides });

describe('runs', () => {
  it('start at Ashford with the basic towers, a full castle and an empty purse', () => {
    const run = newRun(1);
    expect(run.version).toBe(4);
    expect(run).toMatchObject({ status: 'opening', battle: 0 });
    expect(run.battles).toHaveLength(RUN_LENGTH);
    expect(run.battles[0]).toBe('ashford');
    expect(run.battles[3]).not.toBe(run.battles[2]);
    expect(run.towers).toEqual(['watchtower', 'bombard']);
    expect(run.abilities).toEqual([]);
    expect(run.lives).toBe(RUN_LIVES);
    expect(run.crowns).toBe(0);
  });

  it('carry lives between battles and offer three distinct rewards, led by an unlock', () => {
    const run = finishBattle(newRun(2), true, 13);
    expect(run.status).toBe('reward');
    expect(run.lives).toBe(13);
    expect(run.offer).toHaveLength(3);
    expect(new Set(run.offer.map(key)).size).toBe(3);
    expect(['tower', 'ability']).toContain(run.offer[0].type);
    expect(run.freeTaken).toBe(false);
    expect(loadoutFor(run).lives).toBe(13);
  });

  it('offers a locked tower before any ability', () => {
    for (const seed of BALANCE_SEEDS) {
      const opened = newRun(seed);
      const run = finishBattle(opened.status === 'opening' ? takeOpening(opened, 0) : opened, true, 20);
      expect(run.offer[0].type, String(seed)).toBe('tower');
    }
  });

  it('offers abilities once every tower is owned', () => {
    for (const seed of BALANCE_SEEDS) {
      const run = finishBattle({ ...takeOpening(newRun(seed), 0), towers: [...TOWER_ORDER] }, true, 20);
      expect(run.offer[0].type, String(seed)).toBe('ability');
    }
  });

  it('stock a priced shop that never repeats the free offer and keeps Mended Walls on the shelf', () => {
    for (let seed = 0; seed < 20; seed++) {
      const run = finishBattle(newRun(seed), true, 20);
      const keys = run.shop.map((s) => key(s.reward));
      expect(run.shop).toHaveLength(4);
      expect(new Set(keys).size).toBe(4);
      expect(keys.some((k) => run.offer.map(key).includes(k))).toBe(false);
      expect(['tower', 'ability']).toContain(run.shop[0].reward.type);
      for (const s of run.shop) expect(s.price).toBe(priceOf(s.reward));
      if (!run.offer.some((r) => key(r) === key(walls))) expect(run.shop[3].reward).toEqual(walls);
    }
    expect(priceOf(frost)).toBeGreaterThan(priceOf(fletchers));
  });

  it('are deterministic for a seed', () => {
    const a = finishBattle(newRun(7), true, 20);
    const b = finishBattle(newRun(7), true, 20);
    expect(a.offer).toEqual(b.offer);
    expect(a.shop).toEqual(b.shop);
  });

  it('pay Crowns for a win, with bonuses for lives kept and waves called early', () => {
    const none = { vow: null, spent: 0 };
    expect(earningsFor(20, 20, 0)).toEqual({ leaks: 0, win: 3, livesKept: 2, early: 0, ...none, total: 5 });
    expect(earningsFor(20, 17, 3)).toEqual({ leaks: 3, win: 3, livesKept: 1, early: 1, ...none, total: 5 });
    expect(earningsFor(25, 21, 8)).toEqual({ leaks: 4, win: 3, livesKept: 0, early: 2, ...none, total: 5 });
    expect(earningsFor(20, 5, 20)).toEqual({ leaks: 15, win: 3, livesKept: 0, early: 3, ...none, total: 6 });
    const run = finishBattle({ ...newRun(2), crowns: 2 }, true, 20, 6);
    expect(run.earned).toEqual({ leaks: 0, win: 3, livesKept: 2, early: 2, ...none, total: 7 });
    expect(run.crowns).toBe(9);
    expect(run.carried).toBe(2);
    const lost = finishBattle(run, false, 0);
    expect(lost.status).toBe('lost');
    expect(lost.earned).toBeNull();
  });

  it('take one free reward, once', () => {
    const run = atReward({ offer: [frost, fletchers], shop: [item(frost), item(walls)] });
    const taken = takeFree(run, 0);
    expect(taken).toMatchObject({ freeTaken: true, freeChoice: 0 });
    expect(taken.towers).toEqual(['watchtower', 'bombard', 'frost']);
    expect(taken.shop[0].sold).toBe(true);
    expect(taken.shop[1].sold).toBeFalsy();
    expect(takeFree(taken, 1)).toBe(taken);
    expect(takeFree(run, 5)).toBe(run);
    expect(takeFree({ ...run, status: 'battle' }, 0).freeTaken).toBe(false);
  });

  it('sell shop items for Crowns, once each, and mark anything the purchase made redundant', () => {
    const run = atReward({ crowns: 10, lives: 9, shop: [item(frost, 7), item(fletchers), item(fletchers), item(walls), item(walls)] });
    expect(canBuy(run, 0)).toBe(true);
    const bought = buy(run, 1);
    expect(bought.crowns).toBe(6);
    expect(bought.boons).toEqual(['fletchers']);
    expect(bought.shop[1].sold).toBe(true);
    expect(bought.shop[2].sold).toBe(true);
    expect(buy(bought, 1)).toBe(bought);
    expect(buy(bought, 2)).toBe(bought);
    expect(canBuy(bought, 0)).toBe(false);
    expect(buy(bought, 0)).toBe(bought);
    const healed = buy(bought, 3);
    expect(healed.lives).toBe(14);
    expect(healed.shop[4].sold).toBeFalsy();
    expect(buy(healed, 4).lives).toBe(19);
    expect(healed.bought).toEqual([fletchers, walls]);
    expect(buy({ ...run, status: 'battle' }, 1).crowns).toBe(10);
  });

  it('reroll the shop for a rising price, deterministically', () => {
    const run = atReward({ crowns: 6 });
    expect(rerollCost(run)).toBe(1);
    const once = reroll(run);
    expect(once.crowns).toBe(5);
    expect(once.rerolls).toBe(1);
    expect(once.offer).toEqual(run.offer);
    expect(rerollCost(once)).toBe(2);
    expect(reroll(run)).toEqual(once);
    const twice = reroll(once);
    expect(twice.crowns).toBe(3);
    expect(rerollCost(twice)).toBe(3);
    const thrice = reroll(twice);
    expect(thrice.crowns).toBe(0);
    expect(canReroll(thrice)).toBe(false);
    expect(reroll(thrice)).toBe(thrice);
    const shops = [run, once, twice, thrice].map((r) => JSON.stringify(r.shop));
    expect(new Set(shops).size).toBeGreaterThan(1);
    for (const r of [once, twice, thrice]) expect(r.shop.some((s) => r.offer.some((o) => key(o) === key(s.reward)))).toBe(false);
  });

  it('restock with wares that were not just on the shelf', () => {
    for (let seed = 0; seed < 20; seed++) {
      const run = { ...finishBattle(newRun(seed), true, 20), crowns: 10 };
      const once = reroll(run);
      const before = new Set(run.shop.map((s) => key(s.reward)));
      expect(once.shop).toHaveLength(4);
      expect(once.shop.some((s) => before.has(key(s.reward)))).toBe(false);
    }
  });

  it('march on only after the free reward, keeping unspent Crowns', () => {
    const run = atReward({ crowns: 3 });
    expect(marchOn(run)).toBe(run);
    const next = marchOn(reroll(takeFree(run, 0)));
    expect(next.battle).toBe(1);
    expect(next.status).toBe('battle');
    expect(next.crowns).toBe(2);
    expect(next).toMatchObject({ offer: [], shop: [], freeTaken: false, freeChoice: null, rerolls: 0, earned: null });
    const later = finishBattle(next, true, next.lives);
    expect(later.crowns).toBe(2 + later.earned!.total);
    expect(rerollCost(later)).toBe(1);
  });

  it('only offer boons that do something for this run', () => {
    const base = { towers: ['watchtower', 'bombard'] as const, abilities: [], boons: [] };
    const run = { ...base, towers: [...base.towers] };
    expect(boonEligible(BOONS['bitter-cold'], run)).toBe(false);
    expect(boonEligible(BOONS['fletchers'], run)).toBe(true);
    expect(boonEligible(BOONS['couriers'], run)).toBe(false);
    expect(boonEligible(BOONS['fletchers'], { ...run, boons: ['fletchers'] })).toBe(false);
    expect(boonEligible(BOONS['walls'], { ...run, boons: ['walls'] })).toBe(true);
  });

  it('only offer rule boons once you hold what they need', () => {
    const run = { towers: ['watchtower', 'bombard'] as TowerKind[], abilities: [] as RunState['abilities'], boons: [] };
    const eligible = (id: string, holdings = run) => boonEligible(BOONS[id], holdings);
    for (const id of ['tarred-arrows', 'shatter', 'beacons', 'gleaners', 'second-quiver']) expect(eligible(id), id).toBe(false);
    for (const id of ['bell-ringers', 'long-shadows', 'engineers', 'ransom']) expect(eligible(id), id).toBe(true);
    const withFrost = { ...run, towers: [...run.towers, 'frost'] as TowerKind[] };
    expect(eligible('tarred-arrows', withFrost)).toBe(true);
    expect(eligible('shatter', withFrost)).toBe(true);
    const withBanner = { ...run, towers: [...run.towers, 'banner'] as TowerKind[] };
    expect(eligible('beacons', withBanner)).toBe(true);
    expect(eligible('gleaners', withBanner)).toBe(true);
    expect(eligible('second-quiver', { ...run, abilities: ['volley'] })).toBe(true);
  });

  it('price rule boons', () => {
    const prices: Record<string, number> = { shatter: 5, gleaners: 5, 'bell-ringers': 3, 'long-shadows': 3, engineers: 3 };
    for (const id of BOON_IDS.filter((id) => BOONS[id].rules)) expect(priceOf({ type: 'boon', id }), id).toBe(prices[id] ?? 4);
  });

  it('end in victory after the last battle and in defeat on any loss', () => {
    const last = winThrough(newRun(4), RUN_LENGTH - 1);
    expect(last.battle).toBe(RUN_LENGTH - 1);
    expect(finishBattle(last, true, 5).status).toBe('won');
    expect(finishBattle(newRun(4), false, 0).status).toBe('lost');
  });
});

describe('the opening pick', () => {
  const startingKit = { towers: ['watchtower', 'bombard'] as TowerKind[], abilities: [] as RunState['abilities'], boons: [] };
  const boonId = (r: Reward) => (r.type === 'boon' ? r.id : '');
  const seeds = Array.from({ length: 200 }, (_, seed) => seed);

  it('never asks for more picks than it offers', () => {
    expect(OPENING_PICKS).toBeGreaterThan(0);
    expect(OPENING_PICKS).toBeLessThanOrEqual(OPENING_CHOICES);
  });

  it('offers distinct boons that each do something for the starting kit', () => {
    for (const seed of seeds.slice(0, 40)) {
      const run = newRun(seed);
      expect(run.offer).toHaveLength(OPENING_CHOICES);
      expect(new Set(run.offer.map(key)).size).toBe(OPENING_CHOICES);
      for (const reward of run.offer) {
        expect(reward.type).toBe('boon');
        expect(boonEligible(BOONS[boonId(reward)], startingKit), boonId(reward)).toBe(true);
      }
    }
  });

  it('draws from every boon the starting kit can use, rule boons included', () => {
    const eligible = BOON_IDS.filter((id) => boonEligible(BOONS[id], startingKit));
    const offered = new Set(seeds.flatMap((seed) => newRun(seed).offer.map(boonId)));
    expect([...offered].sort()).toEqual([...eligible].sort());
    expect(eligible.filter((id) => BOONS[id].rules)).toEqual(['bell-ringers', 'long-shadows', 'engineers', 'ransom']);
  });

  it('is the same for the same seed and differs between seeds', () => {
    expect(newRun(7).offer).toEqual(newRun(7).offer);
    expect(new Set(seeds.map((seed) => JSON.stringify(newRun(seed).offer))).size).toBeGreaterThan(seeds.length / 2);
  });

  it('grants the chosen boon and readies the first battle', () => {
    const run = newRun(11);
    expect(openingPicksLeft(run)).toBe(OPENING_PICKS);
    const id = boonId(run.offer[1]);
    const taken = takeOpening(run, 1);
    expect(taken).toMatchObject({ status: 'battle', battle: 0, offer: [], boons: [id], lives: run.lives + (BOONS[id].kingdom?.lives ?? 0) });
    expect(openingPicksLeft(taken)).toBe(0);
    expect(loadoutFor(taken).boons).toEqual([id]);
    expect(finishBattle(taken, true, taken.lives).status).toBe('reward');
  });

  it('adds Mended Walls to the castle when chosen', () => {
    const seed = seeds.find((s) => newRun(s).offer.some((r) => key(r) === key(walls)))!;
    const run = newRun(seed);
    expect(takeOpening(run, run.offer.findIndex((r) => key(r) === key(walls))).lives).toBe(RUN_LIVES + BOONS.walls.kingdom!.lives!);
  });

  it('can be taken only once, and only from the opening', () => {
    const run = newRun(12);
    const taken = takeOpening(run, 0);
    expect(takeOpening(taken, 1)).toBe(taken);
    expect(takeOpening(taken, 0)).toBe(taken);
    expect(takeOpening(run, OPENING_CHOICES)).toBe(run);
    expect(takeOpening(finishBattle(taken, true, 20), 0).boons).toEqual(taken.boons);
    expect(takeFree(run, 0)).toBe(run);
    expect(marchOn(run)).toBe(run);
  });

  it('survives a save and restore before and after the pick', () => {
    const run = newRun(13);
    const roundTrip = (r: RunState) => restoreRun(JSON.parse(JSON.stringify(r)));
    expect(roundTrip(run)).toEqual(run);
    expect(roundTrip(takeOpening(run, 2))).toEqual(takeOpening(run, 2));
  });
});

describe('saved runs from before the opening pick', () => {
  const v3 = (run: RunState) => JSON.parse(JSON.stringify({ ...run, version: 3 }));
  const firstBattle: RunState = { ...newRun(14), status: 'battle', offer: [] };

  it('restore a battle save unchanged, without an opening pick', () => {
    expect(restoreRun(v3(firstBattle))).toEqual(firstBattle);
    expect(openingPicksLeft(firstBattle)).toBe(0);
    const later = winThrough(firstBattle, 2);
    expect(restoreRun(v3(later))).toEqual(later);
  });

  it('restore a reward save unchanged', () => {
    const reward = swearVow(finishBattle(firstBattle, true, 17, 4), 'third-bell');
    expect(restoreRun(v3(reward))).toEqual(reward);
  });
});

describe('saved runs', () => {
  const v1 = (status: string) => {
    const { freeTaken: _f, crowns: _c, shop: _s, rerolls: _r, earned: _e, carried: _ca, bought: _b, vow: _v, veteran: _vt, ...rest } = finishBattle(newRun(9), true, 15);
    return JSON.parse(JSON.stringify({ ...rest, version: 1, status, offer: status === 'reward' ? rest.offer : [] }));
  };

  it('upgrade a version 1 save mid-reward with an empty purse and a fresh shop', () => {
    const run = restoreRun(v1('reward'))!;
    expect(run).toMatchObject({ version: 4, status: 'reward', crowns: 0, freeTaken: false, freeChoice: null, rerolls: 0, earned: null, lives: 15, vow: null, veteran: null });
    expect(run.offer).toHaveLength(3);
    expect(run.shop).toHaveLength(4);
    expect(restoreRun(v1('reward'))).toEqual(run);
    expect(marchOn(takeFree(run, 0)).battle).toBe(1);
  });

  it('upgrade a version 1 save between battles', () => {
    expect(restoreRun(v1('battle'))).toMatchObject({ version: 4, status: 'battle', shop: [], crowns: 0, vow: null, veteran: null });
  });

  it('ignore finished, unknown or broken saves', () => {
    expect(restoreRun(v1('won'))).toBeNull();
    expect(restoreRun({ ...v1('battle'), version: 99 })).toBeNull();
    expect(restoreRun(null)).toBeNull();
    expect(restoreRun('nonsense')).toBeNull();
    const current = finishBattle(newRun(3), true, 20);
    expect(restoreRun(JSON.parse(JSON.stringify(current)))).toEqual(current);
  });
});

const record = (kind: TowerKind, damage: number, kills: number, extra: Partial<TowerRecord> = {}): TowerRecord => ({
  kind,
  branch: null,
  tier: 0,
  damage,
  kills,
  sold: false,
  ...extra,
});
const notes = (towers: TowerRecord[], extra: Partial<BattleNotes> = {}): BattleNotes => ({ ...NO_NOTES, towers, ...extra });
const battleWith = (vow: VowId | null): RunState => marchOn(swearVow(takeFree(finishBattle(newRun(5), true, 20), 0), vow));

describe('vows', () => {
  it('can be sworn, changed and withdrawn on the reward screen only', () => {
    const run = atReward({});
    const sworn = swearVow(run, 'not-one-stone');
    expect(sworn.vow).toBe('not-one-stone');
    const changed = swearVow(sworn, 'third-bell');
    expect(changed.vow).toBe('third-bell');
    expect(swearVow(changed, 'third-bell').vow).toBeNull();
    expect(swearVow(changed, null).vow).toBeNull();
    const battle = newRun(1);
    expect(swearVow(battle, 'bare-walls')).toBe(battle);
    expect(swearVow(run, 'oath-of-silence' as VowId)).toBe(run);
  });

  it('carry Not One Stone into the next battle and judge it there', () => {
    const run = battleWith('not-one-stone');
    expect(run).toMatchObject({ status: 'battle', battle: 1, vow: 'not-one-stone' });
    const kept = finishBattle(run, true, run.lives);
    expect(kept.earned).toMatchObject({ vow: { id: 'not-one-stone', kept: true, crowns: 3 }, total: 8 });
    expect(kept.vow).toBeNull();
  });

  it('charge for a broken Not One Stone', () => {
    const run = battleWith('not-one-stone');
    const broken = finishBattle(run, true, run.lives - 1);
    expect(broken.earned).toMatchObject({ livesKept: 1, vow: { id: 'not-one-stone', kept: false, crowns: -2 }, total: 2 });
  });

  it('cap the towers only during the battle sworn on Bare Walls', () => {
    const atScreen = swearVow(takeFree(finishBattle(newRun(5), true, 20), 0), 'bare-walls');
    expect(loadoutFor(atScreen).maxTowers).toBeUndefined();
    const battle = marchOn(atScreen);
    expect(loadoutFor(battle).maxTowers).toBe(7);
    expect(loadoutFor(finishBattle(battle, true, battle.lives, 0, notes([], { peakTowers: 6 }))).maxTowers).toBeUndefined();
    expect(loadoutFor(newRun(5)).maxTowers).toBeUndefined();
  });
});

describe('crowns in battle', () => {
  it('deduct what was spent and report it', () => {
    const run = finishBattle({ ...newRun(2), crowns: 5 }, true, 20, 0, notes([], { crownsSpent: 3 }));
    expect(run.earned).toMatchObject({ spent: 3, total: 5 });
    expect(run.carried).toBe(2);
    expect(run.crowns).toBe(7);
  });

  it('never spend more than the purse', () => {
    const run = finishBattle({ ...newRun(2), crowns: 5 }, true, 20, 0, notes([], { crownsSpent: 9 }));
    expect(run.earned!.spent).toBe(5);
    expect(run.carried).toBe(0);
    expect(run.crowns).toBe(5);
  });

  it('pass the purse into the battle', () => {
    expect(loadoutFor({ ...newRun(1), crowns: 4 }).crowns).toBe(4);
  });
});

describe('veterans', () => {
  const longbow = record('watchtower', 900, 30, { branch: 0, tier: 2 });
  const scattershot = record('bombard', 2400, 19, { branch: 1, tier: 2 });

  it('offer the tower that dealt the most damage, back at base rank', () => {
    const run = finishBattle(newRun(5), true, 20, 0, notes([longbow, scattershot, record('frost', 300, 2)]));
    expect(run.veteran).toEqual({ kind: 'bombard', branch: 1, tier: 0, kills: 19, from: 'ashford', enlisted: true });
  });

  it('skip sold and support towers, and offer nothing when no tower dealt damage', () => {
    const picked = pickVeteran([record('bombard', 3000, 40, { sold: true }), record('banner', 0, 0), record('watchtower', 100, 3)], 'ashford');
    expect(picked?.kind).toBe('watchtower');
    expect(pickVeteran([record('banner', 0, 0)], 'ashford')).toBeNull();
    expect(pickVeteran([], 'ashford')).toBeNull();
  });

  it('break damage ties by kills, then by build order', () => {
    expect(pickVeteran([record('frost', 500, 4), record('watchtower', 500, 9)], 'x')?.kind).toBe('watchtower');
    expect(pickVeteran([record('frost', 500, 4), record('watchtower', 500, 4)], 'x')?.kind).toBe('frost');
  });

  it('bring a never-ranked tower back at base rank on the first branch', () => {
    expect(pickVeteran([record('watchtower', 400, 6)], 'riverbend')).toEqual({ kind: 'watchtower', branch: 0, tier: 0, kills: 6, from: 'riverbend', enlisted: true });
  });

  it('add up kills carried from earlier battles', () => {
    expect(pickVeteran([record('watchtower', 400, 5, { carriedKills: 27, veteranOf: 'ashford' })], 'riverbend')?.kills).toBe(32);
  });

  it('can be left behind or enlisted, and march with the order', () => {
    const run = takeFree(finishBattle(newRun(5), true, 20, 0, notes([scattershot])), 0);
    expect(loadoutFor(run).veteran).toBeUndefined();
    expect(marchOn(enlistVeteran(run, false)).veteran).toBeNull();
    const battle = marchOn(enlistVeteran(enlistVeteran(run, false), true));
    expect(battle.veteran).toMatchObject({ kind: 'bombard', enlisted: true });
    expect(loadoutFor(battle).veteran).toEqual({ kind: 'bombard', branch: 1, tier: 0, kills: 19, from: 'ashford' });
    const fresh = newRun(5);
    expect(enlistVeteran(fresh, true)).toBe(fresh);
    const none = atReward({ veteran: null });
    expect(enlistVeteran(none, true)).toBe(none);
  });

  it('are not offered after the final battle or a defeat', () => {
    const last = winThrough(newRun(4), RUN_LENGTH - 1);
    expect(finishBattle(last, true, 5, 0, notes([scattershot])).veteran).toBeNull();
    expect(finishBattle(newRun(4), false, 0, 0, notes([scattershot])).veteran).toBeNull();
  });

  it('leave the offer and shop untouched', () => {
    const plain = finishBattle(newRun(7), true, 20);
    const noted = finishBattle(newRun(7), true, 20, 0, notes([longbow, scattershot], { peakTowers: 9 }));
    expect(noted.offer).toEqual(plain.offer);
    expect(noted.shop).toEqual(plain.shop);
  });
});

describe('saved runs from stage 2', () => {
  const withVeteran = () => finishBattle(newRun(3), true, 20, 0, notes([record('bombard', 800, 11, { branch: 0, tier: 1 })]));

  it('upgrade a version 2 save with no vow, no Veteran and nothing spent', () => {
    const { vow: _v, veteran: _vt, earned, ...rest } = finishBattle(newRun(3), true, 18, 3);
    const { vow: _ev, spent: _es, ...oldEarned } = earned!;
    const v2 = JSON.parse(JSON.stringify({ ...rest, version: 2, earned: oldEarned }));
    const run = restoreRun(v2)!;
    expect(run).toMatchObject({ version: 4, status: 'reward', vow: null, veteran: null, lives: 18 });
    expect(run.earned).toEqual({ ...oldEarned, vow: null, spent: 0 });
    expect(restoreRun(JSON.parse(JSON.stringify(run)))).toEqual(run);
  });

  it('keep a sworn vow and an offered Veteran through a round trip', () => {
    const run = swearVow(withVeteran(), 'third-bell');
    expect(run.veteran).not.toBeNull();
    expect(restoreRun(JSON.parse(JSON.stringify(run)))).toEqual(run);
  });

  it('drop an unknown vow and a malformed or unowned Veteran', () => {
    const run = withVeteran();
    const vet = run.veteran!;
    expect(restoreRun({ ...run, vow: 'oath-of-silence' })!.vow).toBeNull();
    expect(restoreRun({ ...run, veteran: { ...vet, kind: 'catapult' } })!.veteran).toBeNull();
    expect(restoreRun({ ...run, veteran: { ...vet, kind: 'frost' } })!.veteran).toBeNull();
    expect(restoreRun({ ...run, veteran: { ...vet, tier: '1' } })!.veteran).toBeNull();
    expect(restoreRun({ ...run, veteran: { ...vet, tier: 1, branch: 5 } })!.veteran).toBeNull();
    expect(restoreRun({ ...run, veteran: { ...vet, tier: 3 } })!.veteran).toBeNull();
    expect(restoreRun({ ...run, veteran: { ...vet, tier: 0.5 } })!.veteran).toBeNull();
    expect(restoreRun({ ...run, veteran: { ...vet, kills: -1 } })!.veteran).toBeNull();
    expect(restoreRun({ ...run, veteran: { ...vet, from: 7 } })!.veteran).toBeNull();
    expect(restoreRun({ ...run, veteran: 'bombard' })!.veteran).toBeNull();
    const { enlisted: _e, ...unmarked } = vet;
    expect(restoreRun({ ...run, veteran: unmarked })!.veteran).toEqual({ ...vet, enlisted: true });
  });
});

describe('Last Stand across a run', () => {
  const sallied: BattleNotes = { ...NO_NOTES, lastStand: true };

  it('start with the garrison ready', () => {
    expect(newRun(1).lastStandSpent).toBe(false);
    expect(loadoutFor(newRun(1)).lastStandSpent).toBe(false);
  });

  it('remember a sally for the rest of the run', () => {
    const won = finishBattle({ ...newRun(4), status: 'battle', offer: [] }, true, 5, 0, sallied);
    expect(won.lastStandSpent).toBe(true);
    const marched = marchOn(takeFree(won, 0));
    expect(marched.lastStandSpent).toBe(true);
    expect(loadoutFor(marched).lastStandSpent).toBe(true);
    expect(finishBattle(marched, true, 5).lastStandSpent).toBe(true);
    expect(finishBattle({ ...newRun(4), status: 'battle', offer: [] }, false, 0, 0, sallied).lastStandSpent).toBe(true);
  });

  it('keep the garrison ready when nothing sallied', () => {
    const run = winThrough({ ...newRun(4), status: 'battle', offer: [] }, 2);
    expect(run.lastStandSpent).toBe(false);
    expect(finishBattle(run, false, 0).lastStandSpent).toBe(false);
  });
});

describe('saved runs from before Last Stand', () => {
  const battle: RunState = { ...newRun(15), status: 'battle', offer: [] };
  const withoutGarrison = (run: RunState, version: number) => {
    const { lastStandSpent: _l, ...rest } = run;
    return JSON.parse(JSON.stringify({ ...rest, version }));
  };

  it('upgrade a version 3 save with the garrison ready, and round-trip it', () => {
    const run = restoreRun(withoutGarrison(winThrough(battle, 1), 3))!;
    expect(run).toEqual(winThrough(battle, 1));
    expect(run.lastStandSpent).toBe(false);
    expect(restoreRun(JSON.parse(JSON.stringify(run)))).toEqual(run);
  });

  it('restore a version 4 save written before Last Stand with the garrison ready', () => {
    const saved = withoutGarrison(battle, 4);
    expect('lastStandSpent' in saved).toBe(false);
    expect(restoreRun(saved)).toEqual(battle);
  });

  it('treat a malformed lastStandSpent as ready', () => {
    expect(restoreRun({ ...battle, lastStandSpent: 'yes' })!.lastStandSpent).toBe(false);
    expect(restoreRun({ ...battle, lastStandSpent: true })!.lastStandSpent).toBe(true);
  });
});

describe('lives on the reward screen', () => {
  it('count lives bought on this reward screen', () => {
    const run = atReward({ offer: [walls, frost, fletchers], shop: [item(walls)], crowns: 10 });
    const both = buy(takeFree(run, 0), 0);
    expect(livesGainedAtReward(both)).toBe(10);
    expect(livesGainedAtReward(run)).toBe(0);
    expect(livesGainedAtReward(takeFree(run, 1))).toBe(0);
    expect(livesGainedAtReward(marchOn(both))).toBe(0);
  });
});

describe('the day of each battle', () => {
  it('dayFor is fixed by seed and battle and draws on its own stream', () => {
    expect(dayFor({ seed: 9, battle: 2 })).toEqual(dayFor({ seed: 9, battle: 2 }));
    for (let seed = 0; seed < 40; seed++) {
      for (let battle = 0; battle < RUN_LENGTH; battle++) {
        const { parts, winds, turnAt } = dayFor({ seed, battle });
        expect(parts).toBe(ONE_DAY);
        expect(turnAt).toBe(WIND_TURN_WAVE);
        for (const w of winds) expect(Number.isInteger(w) && w >= 0 && w < 8).toBe(true);
        expect([3, 4, 5]).toContain((winds[1] - winds[0] + 8) % 8);
      }
    }
    expect(dayFor(takeOpening(newRun(7), 0))).toEqual(dayFor(newRun(7)));
  });

  it('every quarter of the compass blows somewhere in the balance seeds', () => {
    const first = new Set<number>();
    for (let seed = 2000; seed < 2016; seed++) for (let battle = 0; battle < RUN_LENGTH; battle++) first.add(dayFor({ seed, battle }).winds[0]);
    expect(first.size).toBeGreaterThanOrEqual(6);
  });

  it('loadoutFor carries the day and the garrison in every status', () => {
    const opening = newRun(8);
    const battle = takeOpening(opening, 0);
    const reward = finishBattle(battle, true, 20, 0, { ...NO_NOTES, lastStand: true });
    for (const run of [opening, battle, reward]) {
      const loadout = loadoutFor(run);
      expect(loadout.day).toEqual(dayFor(run));
      expect(loadout.lastStandSpent).toBe(run.lastStandSpent);
    }
    expect(loadoutFor(reward).lastStandSpent).toBe(true);
  });
});

describe('saved runs naming things the game no longer has', () => {
  const ghostBoon = { type: 'boon', id: 'ghost-guild' };
  const catapult = { type: 'tower', kind: 'catapult' };
  const meteor = { type: 'ability', kind: 'meteor' };
  const clean = atReward({
    abilities: ['volley'],
    boons: ['fletchers'],
    offer: [frost, fletchers, walls],
    freeTaken: true,
    freeChoice: 1,
    shop: [item(frost), item(walls)],
    bought: [walls],
  });
  const stale = {
    ...clean,
    towers: [...clean.towers, 'catapult', 'constructor'],
    abilities: ['meteor', 'volley', 'volley'],
    boons: ['ghost-guild', 'fletchers', 'toString'],
    offer: [frost, ghostBoon, fletchers, walls],
    freeChoice: 2,
    shop: [item(frost), { reward: catapult, price: 8 }, item(walls), 'junk', { reward: meteor, price: 5 }],
    bought: [walls, meteor, ghostBoon],
  };

  it('drop unknown towers, abilities, boons and rewards, keeping the free pick on the same reward', () => {
    const run = restoreRun(JSON.parse(JSON.stringify(stale)))!;
    expect(run).toEqual(clean);
    expect(restoreRun(JSON.parse(JSON.stringify(run)))).toEqual(run);
  });

  it('leave nothing behind that the reward screen or the battle cannot read', () => {
    const run = restoreRun(JSON.parse(JSON.stringify({ ...stale, freeTaken: false, freeChoice: null })))!;
    for (const reward of [...run.offer, ...run.shop.map((s) => s.reward), ...run.bought]) expect(describeReward(reward).name).toBeTruthy();
    expect(() => run.shop.forEach((_, i) => canBuy(run, i))).not.toThrow();
    expect(livesGainedAtReward(takeFree(run, 1))).toBe(BOONS.walls.kingdom!.lives);
    expect(() => new Game(levelFor(run), loadoutFor(marchOn(takeFree(run, 0))))).not.toThrow();
  });

  it('forget a free pick that was itself unknown', () => {
    expect(restoreRun({ ...stale, freeChoice: 1 })!.freeChoice).toBeNull();
    expect(restoreRun({ ...stale, freeChoice: 9 })!.freeChoice).toBeNull();
  });

  it('keep the starting towers and empty out lists that are not lists', () => {
    const run = restoreRun({ ...stale, towers: 'catapult', abilities: null, boons: { fletchers: true }, offer: 7, shop: undefined, bought: 'walls' })!;
    expect(run).toMatchObject({ towers: ['watchtower', 'bombard'], abilities: [], boons: [], offer: [], shop: [], bought: [], freeChoice: null });
  });

  it('forget an earned vow the game no longer has', () => {
    const earned = { ...clean.earned!, vow: { id: 'ghost-vow', kept: true, crowns: 2 } };
    expect(restoreRun(JSON.parse(JSON.stringify({ ...stale, earned })))!.earned!.vow).toBeNull();
    const vow = { id: 'not-one-stone' as VowId, kept: false, crowns: -2 };
    expect(restoreRun({ ...stale, earned: { ...earned, vow } })!.earned!.vow).toEqual(vow);
  });

  it('roll a fresh free offer when every offered reward was unknown', () => {
    const run = restoreRun({ ...stale, offer: [ghostBoon, catapult, meteor], freeTaken: false, freeChoice: null })!;
    expect(run.offer).toHaveLength(3);
    expect(marchOn(takeFree(run, 0)).status).toBe('battle');
  });

  it('roll a fresh opening when every opening boon was unknown', () => {
    const run = restoreRun({ ...newRun(7), offer: [ghostBoon, { type: 'boon', id: 'toString' }] })!;
    expect(run.offer).toHaveLength(OPENING_CHOICES);
    expect(takeOpening(run, 0).status).toBe('battle');
  });

  it('clean older saves on the way up the version ladder', () => {
    const { lastStandSpent: _l, ...v3 } = { ...stale, version: 3 };
    expect(restoreRun(JSON.parse(JSON.stringify(v3)))).toEqual(clean);
  });
});
