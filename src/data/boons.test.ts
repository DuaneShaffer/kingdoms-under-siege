import { describe, expect, it } from 'vitest';
import { boonCategory, round2 } from '../sim/loadout';
import { BOON_IDS, BOONS, CATEGORY_CHARGE } from './boons';
import { HONOUR_THRESHOLD, HONOURS } from './honours';
import { SELL_REFUND_RATE } from './towers';

const boons = BOON_IDS.map((id) => BOONS[id]);
const STATED_WHOLE = new Set(['startingGold', 'waveBonus', 'lives', 'knightRansom']);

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

  it('leaves every Honour one boon of slack', () => {
    for (const honour of Object.values(HONOURS)) {
      expect(boons.filter((b) => boonCategory(b) === honour.category).length, honour.kind).toBeGreaterThanOrEqual(HONOUR_THRESHOLD + 1);
    }
  });

  it('states every fractional effect in its description', () => {
    for (const boon of boons) {
      const effects = Object.entries({ ...boon.tower, ...boon.kingdom, ...boon.rules }).filter((e): e is [string, number] => typeof e[1] === 'number');
      for (const [key, value] of effects) {
        if (key === 'sellRefund') {
          const refund = Math.min(1, round2(SELL_REFUND_RATE + value));
          expect(boon.description, boon.id).toContain(refund === 1 ? 'everything' : `${Math.round(refund * 100)}%`);
        } else if (value > 0 && value < 1) {
          expect(boon.description, `${boon.id} ${key}`).toContain(`${Math.round(value * 100)}%`);
        } else if (STATED_WHOLE.has(key)) {
          expect(boon.description, `${boon.id} ${key}`).toContain(`${value}`);
        }
      }
    }
  });

  it('uses unique ids', () => {
    expect(new Set(BOON_IDS).size).toBe(BOON_IDS.length);
  });
});
