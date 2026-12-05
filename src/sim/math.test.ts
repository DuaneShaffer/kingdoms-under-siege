import { describe, expect, it } from 'vitest';
import { distance, seededRandom, within } from './math';

function nextUp(x: number): number {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  view.setBigUint64(0, view.getBigUint64(0) + (x >= 0 ? 1n : -1n));
  return view.getFloat64(0);
}

function nextDown(x: number): number {
  return -nextUp(-x);
}

describe('within', () => {
  it('agrees with distance on random pairs and on limits one ulp either side of the exact distance', () => {
    const random = seededRandom(17);
    const mismatches: { a: { x: number; z: number }; b: { x: number; z: number }; limit: number }[] = [];
    let checked = 0;
    for (let i = 0; i < 20000; i++) {
      const scale = 10 ** Math.floor(random() * 4 - 2);
      const a = { x: (random() * 2 - 1) * 30, z: (random() * 2 - 1) * 30 };
      const b = { x: a.x + (random() * 2 - 1) * scale * 5, z: a.z + (random() * 2 - 1) * scale * 5 };
      const exact = distance(a, b);
      for (const limit of [exact, nextUp(exact), nextDown(exact), exact * (1 + 1e-12), exact * (1 - 1e-12), random() * scale * 8, 0]) {
        if (within(a, b, limit) !== (exact <= limit)) mismatches.push({ a, b, limit });
        checked++;
      }
    }
    expect(mismatches).toEqual([]);
    expect(checked).toBe(140000);
  });

  it('never reaches past a negative limit', () => {
    expect(within({ x: 0, z: 0 }, { x: 0, z: 0 }, -1)).toBe(false);
    expect(within({ x: 0, z: 0 }, { x: 0, z: 0 }, 0)).toBe(true);
  });
});
