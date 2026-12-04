import { describe, expect, it } from 'vitest';
import { BOONS } from './data/boons';
import {
  boonEligible,
  buy,
  canBuy,
  canReroll,
  earningsFor,
  finishBattle,
  loadoutFor,
  marchOn,
  newRun,
  priceOf,
  reroll,
  rerollCost,
  restoreRun,
  type Reward,
  RUN_LENGTH,
  RUN_LIVES,
  type RunState,
  takeFree,
} from './run';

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
    expect(run.version).toBe(2);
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
    expect(earningsFor(20, 20, 0)).toEqual({ leaks: 0, win: 3, livesKept: 2, early: 0, total: 5 });
    expect(earningsFor(20, 17, 3)).toEqual({ leaks: 3, win: 3, livesKept: 1, early: 1, total: 5 });
    expect(earningsFor(25, 21, 8)).toEqual({ leaks: 4, win: 3, livesKept: 0, early: 2, total: 5 });
    expect(earningsFor(20, 5, 20)).toEqual({ leaks: 15, win: 3, livesKept: 0, early: 3, total: 6 });
    const run = finishBattle({ ...newRun(2), crowns: 2 }, true, 20, 6);
    expect(run.earned).toEqual({ leaks: 0, win: 3, livesKept: 2, early: 2, total: 7 });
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

  it('end in victory after the last battle and in defeat on any loss', () => {
    const last = winThrough(newRun(4), RUN_LENGTH - 1);
    expect(last.battle).toBe(RUN_LENGTH - 1);
    expect(finishBattle(last, true, 5).status).toBe('won');
    expect(finishBattle(newRun(4), false, 0).status).toBe('lost');
  });
});

describe('saved runs', () => {
  const v1 = (status: string) => {
    const { freeTaken: _f, crowns: _c, shop: _s, rerolls: _r, earned: _e, carried: _ca, bought: _b, ...rest } = finishBattle(newRun(9), true, 15);
    return JSON.parse(JSON.stringify({ ...rest, version: 1, status, offer: status === 'reward' ? rest.offer : [] }));
  };

  it('upgrade a version 1 save mid-reward with an empty purse and a fresh shop', () => {
    const run = restoreRun(v1('reward'))!;
    expect(run).toMatchObject({ version: 2, status: 'reward', crowns: 0, freeTaken: false, freeChoice: null, rerolls: 0, earned: null, lives: 15 });
    expect(run.offer).toHaveLength(3);
    expect(run.shop).toHaveLength(4);
    expect(restoreRun(v1('reward'))).toEqual(run);
    expect(marchOn(takeFree(run, 0)).battle).toBe(1);
  });

  it('upgrade a version 1 save between battles', () => {
    expect(restoreRun(v1('battle'))).toMatchObject({ version: 2, status: 'battle', shop: [], crowns: 0 });
  });

  it('ignore finished, unknown or broken saves', () => {
    expect(restoreRun(v1('won'))).toBeNull();
    expect(restoreRun({ ...v1('battle'), version: 3 })).toBeNull();
    expect(restoreRun(null)).toBeNull();
    expect(restoreRun('nonsense')).toBeNull();
    const current = finishBattle(newRun(3), true, 20);
    expect(restoreRun(JSON.parse(JSON.stringify(current)))).toEqual(current);
  });
});
