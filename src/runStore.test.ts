import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { finishBattle, newRun, RUN_LENGTH, type RunState, takeOpening } from './run';
import { lastWin, localDayKey, RunStore } from './runStore';
import { dailySeed } from './seedWords';

function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (i) => [...items.keys()][i] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, String(value)),
  };
}

const RECORDS_KEY = 'kus.records.v1';
const won = (seed: number, boons: string[] = []): RunState => ({ ...newRun(seed), battle: RUN_LENGTH - 1, status: 'won', lives: 12, boons });
const fell = (seed: number, boons: string[]): RunState => ({ ...finishBattle(newRun(seed), false, 0), boons });
const abandoned = (seed: number, boons: string[]): RunState => ({ ...newRun(seed), battle: 2, status: 'lost', boons });

describe('the saved run', () => {
  beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));
  afterEach(() => vi.unstubAllGlobals());

  it('comes back on the opening pick if it was saved there', () => {
    const run = newRun(4);
    new RunStore().save(run);
    expect(new RunStore().load()).toEqual(run);
    new RunStore().save(takeOpening(run, 0));
    expect(new RunStore().load()).toMatchObject({ status: 'battle', battle: 0, boons: takeOpening(run, 0).boons });
  });
});

describe('giving up a run', () => {
  beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));
  afterEach(() => vi.unstubAllGlobals());

  it('forgets a run abandoned on the opening pick without recording it', () => {
    const store = new RunStore();
    store.save(newRun(dailySeed()));
    store.abandon(newRun(dailySeed()));
    expect(store.load()).toBeNull();
    expect(store.records).toMatchObject({ finished: 0, bestBattle: 0, roll: [] });
    expect(store.records.daily).toBeUndefined();
  });

  it('counts a run abandoned before its first battle ends but keeps it off the Roll', () => {
    const store = new RunStore();
    const picked = takeOpening(newRun(6), 0);
    store.save(picked);
    store.abandon(picked);
    expect(store.load()).toBeNull();
    expect(store.records).toMatchObject({ finished: 1, roll: [] });
  });

  it('enrols a run that fell in its first battle with its opening boon', () => {
    const store = new RunStore();
    store.end(finishBattle(takeOpening(newRun(7), 0), false, 0));
    expect(store.records.roll).toHaveLength(1);
    expect(store.records.roll![0]).toMatchObject({ reached: 1, abandoned: false });
  });

  it('records the saved run when a new run starts over it after a reload', () => {
    const saved = { ...takeOpening(newRun(10), 0), battle: 2 };
    new RunStore().save(saved);
    const store = new RunStore();
    const next = newRun(11);
    store.begin(next, null);
    expect(store.records).toMatchObject({ finished: 1, bestBattle: 3 });
    expect(store.records.roll![0]).toMatchObject({ seed: 10, abandoned: true });
    expect(new RunStore().load()).toEqual(next);
  });

  it('records the run in play when a new run starts over it', () => {
    const store = new RunStore();
    const playing = { ...takeOpening(newRun(12), 0), battle: 1 };
    store.save(playing);
    store.begin(newRun(13), playing);
    expect(store.records).toMatchObject({ finished: 1, bestBattle: 2 });
  });

  it('records nothing more for a run that is already over', () => {
    const store = new RunStore();
    const lost = finishBattle(takeOpening(newRun(8), 0), false, 0);
    store.end(lost);
    store.abandon(lost);
    store.abandon(won(9, ['tax']));
    expect(store.records).toMatchObject({ finished: 1, won: 0 });
    expect(store.records.roll).toHaveLength(1);
  });
});

describe('the Roll of Arms', () => {
  beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));
  afterEach(() => vi.unstubAllGlobals());

  it('adds won runs and runs with boons, newest first, keeping the last twelve', () => {
    const store = new RunStore();
    store.end(won(1));
    store.end(fell(2, ['fletchers']));
    expect(store.records.roll!.map((e) => e.seed)).toEqual([2, 1]);
    expect(store.records.roll![0]).toEqual({ seed: 2, day: localDayKey(), won: false, reached: 1, lives: 0, abandoned: false, daily: false, boons: ['fletchers'] });
    expect(store.records.roll![1]).toMatchObject({ won: true, reached: RUN_LENGTH, lives: 12, boons: [] });
    for (let seed = 10; seed < 30; seed++) store.end(fell(seed, ['masons']));
    expect(store.records.roll).toHaveLength(12);
    expect(store.records.roll![0].seed).toBe(29);
    expect(new RunStore().records.roll).toEqual(store.records.roll);
  });

  it('skips losses without boons', () => {
    const store = new RunStore();
    store.end(fell(3, []));
    store.end(abandoned(4, []));
    expect(store.records.roll).toEqual([]);
    expect(store.records.finished).toBe(2);
  });

  it('marks abandoned runs and daily runs', () => {
    const store = new RunStore();
    store.end(abandoned(5, ['tax']));
    store.end(won(dailySeed(), ['walls']));
    expect(store.records.roll![1]).toMatchObject({ seed: 5, abandoned: true, won: false });
    expect(store.records.roll![0]).toMatchObject({ daily: true, abandoned: false, won: true });
  });

  it('loads old records that have no roll', () => {
    localStorage.setItem(RECORDS_KEY, JSON.stringify({ finished: 4, won: 1, bestBattle: 5 }));
    const store = new RunStore();
    expect(store.records).toMatchObject({ finished: 4, won: 1, bestBattle: 5, roll: [] });
    expect(lastWin(store.records)).toBeNull();
  });

  it('drops malformed entries', () => {
    const good = { seed: 8, day: '2026-12-01', won: true, reached: 5, lives: 3, abandoned: false, daily: false, boons: ['fletchers'] };
    const roll = [good, null, 'x', { ...good, seed: '8' }, { ...good, boons: 'fletchers' }, { ...good, boons: [1] }, { ...good, won: 'yes' }];
    localStorage.setItem(RECORDS_KEY, JSON.stringify({ finished: 1, won: 1, bestBattle: 5, roll }));
    expect(new RunStore().records.roll).toEqual([good]);
    localStorage.setItem(RECORDS_KEY, JSON.stringify({ finished: 1, won: 1, bestBattle: 5, roll: 'nonsense' }));
    expect(new RunStore().records.roll).toEqual([]);
  });

  it('date Roll entries by the player’s own calendar', () => {
    expect(localDayKey(new Date(2026, 11, 4, 23, 30))).toBe('2026-12-04');
    expect(localDayKey(new Date(2027, 0, 9, 0, 5))).toBe('2027-01-09');
  });

  it('finds the newest win', () => {
    const store = new RunStore();
    store.end(won(1, ['tax']));
    store.end(won(2, ['walls']));
    store.end(fell(3, ['masons']));
    expect(lastWin(store.records)?.seed).toBe(2);
  });

  it('keeps the newest win in the last slot when later runs would trim it away', () => {
    const store = new RunStore();
    store.end(won(1, ['tax']));
    store.end(won(2, ['walls']));
    for (let seed = 10; seed < 30; seed++) store.end(fell(seed, ['masons']));
    const roll = store.records.roll!;
    expect(roll).toHaveLength(12);
    expect(roll.slice(0, 11).map((e) => e.seed)).toEqual([29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19]);
    expect(roll[11]).toMatchObject({ seed: 2, won: true });
    expect(lastWin(new RunStore().records)?.seed).toBe(2);
  });
});
