import { describe, expect, it } from 'vitest';
import { BOON_IDS } from '../data/boons';
import { seededRandom } from '../sim/math';
import { SHIELD_PATH } from './art';
import { armsOf } from './arms';
import { BANNER, layoutArms, type PlacedCharge } from './layout';

type Pt = [number, number];

function flatten(d: string): Pt[] {
  const tokens = d.match(/[MLCZ]|-?\d*\.?\d+/g)!;
  const out: Pt[] = [];
  let cur: Pt = [0, 0];
  let cmd = '';
  let i = 0;
  const next = () => Number(tokens[i++]);
  while (i < tokens.length) {
    if (/[MLCZ]/.test(tokens[i])) cmd = tokens[i++];
    if (cmd === 'M' || cmd === 'L') {
      cur = [next(), next()];
      out.push(cur);
    } else if (cmd === 'C') {
      const a = cur;
      const b: Pt = [next(), next()];
      const c: Pt = [next(), next()];
      const e: Pt = [next(), next()];
      for (let s = 1; s <= 24; s++) {
        const u = s / 24;
        const v = 1 - u;
        out.push([v ** 3 * a[0] + 3 * v * v * u * b[0] + 3 * v * u * u * c[0] + u ** 3 * e[0], v ** 3 * a[1] + 3 * v * v * u * b[1] + 3 * v * u * u * c[1] + u ** 3 * e[1]]);
      }
      cur = e;
    }
  }
  return out;
}

function contains(poly: Pt[], [x, y]: Pt): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

function distanceToEdge(poly: Pt[], p: Pt, closed = true): number {
  let best = Infinity;
  const last = closed ? poly.length : poly.length - 1;
  for (let i = 0; i < last; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
  }
  return best;
}

const clearance = (poly: Pt[], c: PlacedCharge) => (contains(poly, [c.cx, c.cy]) ? 1 : -1) * distanceToEdge(poly, [c.cx, c.cy]) - c.size / 2;

const rng = seededRandom(5);
const SAMPLES = Array.from({ length: 1500 }, () => Array.from({ length: Math.floor(rng() * 13) }, () => BOON_IDS[Math.floor(rng() * BOON_IDS.length)]));
const shield = flatten(SHIELD_PATH);

describe('arms layout', () => {
  it('keeps every charge inside the shield and inside its own part of the field', () => {
    for (const boons of SAMPLES) {
      const layout = layoutArms(armsOf(boons), 'shield');
      const chiefLine = layout.chiefLine ? flatten(layout.chiefLine) : null;
      const chiefRegion = layout.chiefLine ? layout.regions.length - 1 : -1;
      for (const c of layout.charges) {
        expect(clearance(shield, c), JSON.stringify({ boons, c })).toBeGreaterThan(0);
        expect(clearance(flatten(layout.regions[c.region].d), c), JSON.stringify({ boons, c })).toBeGreaterThan(0);
        if (chiefLine && c.region !== chiefRegion) expect(c.cy - c.size / 2).toBeGreaterThan(Math.max(...chiefLine.map((p) => p[1])));
      }
    }
  });

  it('never lets two charges overlap', () => {
    for (const boons of SAMPLES) {
      const { charges } = layoutArms(armsOf(boons), 'shield');
      for (let i = 0; i < charges.length; i++)
        for (let j = i + 1; j < charges.length; j++) {
          const [a, b] = [charges[i], charges[j]];
          expect(Math.hypot(a.cx - b.cx, a.cy - b.cy), JSON.stringify(boons)).toBeGreaterThanOrEqual(0.9 * ((a.size + b.size) / 2));
        }
    }
  });

  it('lays the same arms out the same way every time', () => {
    const boons = ['walls', 'fletchers', 'walls', 'keen-eyes', 'bitter-cold'];
    expect(layoutArms(armsOf(boons), 'shield')).toEqual(layoutArms(armsOf([...boons]), 'shield'));
    expect(layoutArms(armsOf(boons), 'banner')).toEqual(layoutArms(armsOf([...boons]), 'banner'));
  });

  it('gives each copy of a repeated boon its own lean', () => {
    const [a, b] = layoutArms(armsOf(['walls', 'walls']), 'shield').charges.filter((c) => c.boonId === 'walls');
    expect(a.rotate).not.toBe(b.rotate);
  });

  it('stacks three charges in pale only in a per pale half', () => {
    for (const boons of SAMPLES) {
      const arms = armsOf(boons);
      layoutArms(arms, 'shield').arrangements.forEach((arrangement, i) => {
        const inPale = arms.division === 'perPale' && arms.sections[i].charges.length === 3;
        expect(arrangement, JSON.stringify(boons)).toBe(inPale ? 'in pale' : 'default');
      });
    }
    expect(layoutArms(armsOf(['fletchers', 'keen-eyes', 'quick-hands']), 'shield').arrangements).toEqual(['default']);
  });

  it('keeps banner charges on the cloth', () => {
    for (const boons of SAMPLES) {
      for (const c of layoutArms(armsOf(boons), 'banner').charges) {
        const r = c.size / 2;
        expect(c.cx - r).toBeGreaterThan(0);
        expect(c.cx + r).toBeLessThan(BANNER.width);
        expect(c.cy - r).toBeGreaterThan(0);
        expect(c.cy + r).toBeLessThan(BANNER.height);
      }
    }
  });

  it('draws division lines for the partitions and a line under the chief', () => {
    expect(layoutArms(armsOf(['fletchers']), 'shield').lines).toHaveLength(0);
    expect(layoutArms(armsOf(['fletchers', 'bitter-cold']), 'shield').lines).toHaveLength(1);
    expect(layoutArms(armsOf(['fletchers', 'bitter-cold', 'skyward']), 'shield').lines).toHaveLength(2);
    expect(layoutArms(armsOf(['fletchers']), 'shield').chiefLine).toBeNull();
    expect(layoutArms(armsOf(['fletchers', 'masons']), 'shield').chiefLine).not.toBeNull();
  });
});
