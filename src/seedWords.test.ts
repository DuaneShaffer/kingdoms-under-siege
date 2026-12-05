import { describe, expect, it } from 'vitest';
import { newRun } from './run';
import { dailySeed, parseSeed, randomSeed, SEED_SPACE, seedFromQuery, seedName, seedWords, wordsToSeed } from './seedWords';

describe('seed words', () => {
  it('names every seed with three distinct words and reads them back', () => {
    const seen = new Set<string>();
    let misread = 0;
    for (let seed = 0; seed < SEED_SPACE; seed++) {
      const words = seedWords(seed)!;
      if (wordsToSeed(words) !== seed) misread++;
      seen.add(words);
    }
    expect(misread).toBe(0);
    expect(seen.size).toBe(SEED_SPACE);
  });

  it('uses capitalised single words joined by hyphens', () => {
    expect(seedWords(0)).toBe('Amber-Adder-Barrow');
    expect(seedWords(SEED_SPACE - 1)).toBe('Woad-Wyvern-Paddock');
    for (const seed of [1, 4097, 123456]) expect(seedWords(seed)).toMatch(/^[A-Z][a-z]+-[A-Z][a-z]+-[A-Z][a-z]+$/);
  });

  it('falls back to the number for seeds outside the word space', () => {
    expect(seedWords(SEED_SPACE)).toBeNull();
    expect(seedWords(-1)).toBeNull();
    expect(seedWords(1.5)).toBeNull();
    expect(seedName(1_500_000_000)).toBe('1500000000');
    expect(seedName(42)).toBe(seedWords(42));
  });

  it('reads words loosely but rejects anything else', () => {
    const seed = wordsToSeed('Amber-Heron-Ford')!;
    expect(seed).not.toBeNull();
    expect(wordsToSeed('amber heron ford')).toBe(seed);
    expect(wordsToSeed(' AMBER_heron.Ford ')).toBe(seed);
    expect(wordsToSeed('Heron-Amber-Ford')).toBeNull();
    expect(wordsToSeed('Amber-Heron')).toBeNull();
    expect(wordsToSeed('Amber-Heron-London')).toBeNull();
  });

  it('draws random seeds from the word space', () => {
    expect(randomSeed(() => 0)).toBe(0);
    expect(randomSeed(() => 0.999999999)).toBe(SEED_SPACE - 1);
  });
});

describe('daily seed', () => {
  it('is the same all through a UTC day and changes the next', () => {
    const morning = dailySeed(new Date(Date.UTC(2026, 11, 4, 0, 0, 1)));
    expect(dailySeed(new Date(Date.UTC(2026, 11, 4, 23, 59, 59)))).toBe(morning);
    expect(dailySeed(new Date(Date.UTC(2026, 11, 5, 0, 0, 0)))).not.toBe(morning);
    expect(seedWords(morning)).not.toBeNull();
  });

  it('rarely repeats across a year', () => {
    const seeds = new Set(Array.from({ length: 365 }, (_, i) => dailySeed(new Date(Date.UTC(2027, 0, 1 + i)))));
    expect(seeds.size).toBeGreaterThan(360);
  });
});

describe('seed parameter', () => {
  const now = new Date(Date.UTC(2026, 11, 4, 12));

  it('accepts words, numbers and "daily"', () => {
    expect(seedFromQuery('?seed=Amber-Heron-Ford', now)).toBe(wordsToSeed('Amber-Heron-Ford'));
    expect(seedFromQuery('?seed=amber+heron+ford', now)).toBe(wordsToSeed('Amber-Heron-Ford'));
    expect(seedFromQuery('?seed=12345', now)).toBe(12345);
    expect(seedFromQuery('?seed=1500000000', now)).toBe(1_500_000_000);
    expect(seedFromQuery('?seed=daily', now)).toBe(dailySeed(now));
  });

  it('ignores a missing or unreadable seed', () => {
    expect(seedFromQuery('', now)).toBeNull();
    expect(seedFromQuery('?other=1', now)).toBeNull();
    expect(seedFromQuery('?seed=', now)).toBeNull();
    expect(seedFromQuery('?seed=-4', now)).toBeNull();
    expect(seedFromQuery('?seed=99999999999', now)).toBeNull();
    expect(parseSeed('Amber-Heron-Nowhere', now)).toBeNull();
  });

  it('starts the same run from the same words', () => {
    const seed = parseSeed('Amber-Heron-Ford')!;
    expect(newRun(seed)).toEqual(newRun(wordsToSeed('amber heron ford')!));
    expect(newRun(seed).seed).toBe(seed);
  });
});
