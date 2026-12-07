import { describe, expect, it } from 'vitest';
import { fallen, rehung, shieldsAt, woundsAt } from './keep';

describe('the keep', () => {
  it('opens one more wound at each threshold as lives fall', () => {
    expect([25, 15, 14, 9, 8, 4, 3, 0].map((lives) => woundsAt(lives))).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });

  it('hangs a shield for every life, up to the slots on the walls and keep', () => {
    expect([30, 25, -1].map((lives) => shieldsAt(lives))).toEqual([26, 25, 0]);
  });

  it('drops shields from the top slot down and rehangs them from the lowest up', () => {
    expect(fallen(16, 12)).toEqual([15, 14, 13, 12]);
    expect(fallen(30, 28)).toEqual([]);
    expect(rehung(16, 21)).toEqual([16, 17, 18, 19, 20]);
  });
});
