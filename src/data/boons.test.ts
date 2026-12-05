import { describe, expect, it } from 'vitest';
import { boonCategory } from '../sim/loadout';
import { BOON_IDS, BOONS, CATEGORY_CHARGE } from './boons';
import { HONOUR_THRESHOLD, HONOURS } from './honours';

const boons = BOON_IDS.map((id) => BOONS[id]);

describe('boon data', () => {
  it('keeps every boon description short and plain', () => {
    for (const boon of boons) {
      expect(boon.description.length, boon.id).toBeLessThanOrEqual(80);
      expect(boon.description.endsWith('.'), boon.id).toBe(true);
      expect(boon.description, boon.id).not.toContain('!');
    }
  });

  it('gives every boon a charge, and field boons their category’s', () => {
    for (const boon of boons) {
      expect(boon.charge, boon.id).toBeTruthy();
      const category = boonCategory(boon);
      if (category) expect(boon.charge, boon.id).toBe(CATEGORY_CHARGE[category]);
    }
  });

  it('leaves every Honour reachable', () => {
    for (const honour of Object.values(HONOURS)) {
      expect(boons.filter((b) => boonCategory(b) === honour.category).length, honour.kind).toBeGreaterThanOrEqual(HONOUR_THRESHOLD);
    }
  });

  it('uses unique ids', () => {
    expect(new Set(BOON_IDS).size).toBe(BOON_IDS.length);
  });
});
