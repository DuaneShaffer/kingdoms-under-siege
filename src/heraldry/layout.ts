import type { ChargeKind, Tincture } from '../data/types';
import { seededRandom } from '../sim/math';
import { CHIEF_LINE } from './art';
import type { Arms, Charge } from './arms';

export type Frame = 'shield' | 'banner';
export type Arrangement = 'default' | 'in pale';

export interface Region {
  d: string;
  tincture: Tincture;
}

export interface PlacedCharge {
  kind: ChargeKind;
  tincture: Tincture;
  boonId: string | null;
  cx: number;
  cy: number;
  size: number;
  rotate: number;
  region: number;
}

export interface ArmsLayout {
  regions: Region[];
  lines: string[];
  chiefLine: string | null;
  charges: PlacedCharge[];
  arrangements: Arrangement[];
}

export const SHIELD_TIP = 112.6;
export const BANNER = { width: 100, height: 60, chief: 18 } as const;

const ROWS: Record<number, number[]> = { 1: [1], 2: [1, 1], 3: [2, 1], 4: [2, 2], 5: [2, 1, 2], 6: [3, 2, 1] };
const IN_PALE = [1, 1, 1];
const LEAN = [-3, 2.5, -1.5, 3, -2, 1];
const FILL = 0.84;
const EDGE_MARGIN = 3;

interface Point {
  x: number;
  y: number;
}

interface Curve {
  from: Point;
  c1: Point;
  c2: Point;
  to: Point;
}

interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

interface Geometry {
  width: number;
  bottom: number;
  fieldTop: (chief: boolean) => number;
  chiefLine: string;
  chiefUnder: string;
  chiefRow: { cy: number; x0: number; x1: number; cap: number };
  pale: (top: number) => Curve;
  paleSplit: (top: number, split: number) => [Curve, Curve];
  splitAt: (top: number) => number;
  fessHalves: (split: number) => [Curve, Curve];
  plainBox: (top: number) => Box;
  halfBoxes: (top: number) => [Box, Box];
  quarterBoxes: (top: number, split: number) => [Box, Box, Box, Box];
  halfWidthAt: (y: number) => number;
  loneCap: number;
  cap: number;
}

export function halfWidthAt(y: number): number {
  return y <= 52 ? 44 : 44 * Math.sqrt(Math.max(0, 1 - ((y - 52) / 60.6) ** 2));
}

const p = (x: number, y: number): Point => ({ x, y });
const n = (v: number) => String(Math.round(v * 100) / 100);
const at = (pt: Point) => `${n(pt.x)} ${n(pt.y)}`;
const forward = (c: Curve) => `C${at(c.c1)} ${at(c.c2)} ${at(c.to)}`;
const backward = (c: Curve) => `C${at(c.c2)} ${at(c.c1)} ${at(c.from)}`;
const curvePath = (...cs: Curve[]) => `M${at(cs[0].from)}${cs.map(forward).join('')}`;

const SHIELD: Geometry = {
  width: 100,
  bottom: 116,
  fieldTop: (chief) => (chief ? 33 : 5),
  chiefLine: CHIEF_LINE,
  chiefUnder: 'L101 33.4L95 33.4C68 32.6 30 34.1 5 33.2L-1 33.2',
  chiefRow: { cy: 19, x0: 14, x1: 86, cap: 22 },
  pale: (top) => ({ from: p(50.2, top), c1: p(49.6, 60), c2: p(50.8, 88), to: p(50.4, SHIELD_TIP) }),
  paleSplit: (top, split) => [
    { from: p(50.2, top), c1: p(49.7, top + (split - top) * 0.4), c2: p(50.5, top + (split - top) * 0.75), to: p(50, split) },
    { from: p(50, split), c1: p(49.6, split + (SHIELD_TIP - split) * 0.3), c2: p(50.8, split + (SHIELD_TIP - split) * 0.7), to: p(50.4, SHIELD_TIP) },
  ],
  splitAt: (top) => top + (SHIELD_TIP - top) * 0.42,
  fessHalves: (split) => [
    { from: p(-1, split + 0.4), c1: p(16, split - 0.6), c2: p(34, split + 0.5), to: p(50, split) },
    { from: p(50, split), c1: p(64, split - 0.5), c2: p(82, split + 0.6), to: p(101, split - 0.3) },
  ],
  plainBox: (top) => ({ x0: 12, x1: 88, y0: top + 4, y1: 100 }),
  halfBoxes: (top) => [
    { x0: 10, x1: 49, y0: top + 4, y1: 100 },
    { x0: 51, x1: 90, y0: top + 4, y1: 100 },
  ],
  quarterBoxes: (top, split) => [
    { x0: 10, x1: 49, y0: top + 3, y1: split - 2 },
    { x0: 51, x1: 90, y0: top + 3, y1: split - 2 },
    { x0: 10, x1: 49, y0: split + 2, y1: 98 },
    { x0: 51, x1: 90, y0: split + 2, y1: 98 },
  ],
  halfWidthAt,
  loneCap: 44,
  cap: 34,
};

const H = BANNER.height;
const BANNER_GEOMETRY: Geometry = {
  width: BANNER.width,
  bottom: H,
  fieldTop: (chief) => (chief ? BANNER.chief : 0),
  chiefLine: 'M-1 18.1C30 18.8 68 17.5 101 18.3',
  chiefUnder: 'L101 18.3C68 17.5 30 18.8 -1 18.1',
  chiefRow: { cy: 9.2, x0: 14, x1: 86, cap: 14.5 },
  pale: (top) => ({ from: p(50.2, top), c1: p(49.7, top + (H - top) * 0.4), c2: p(50.6, top + (H - top) * 0.75), to: p(50.3, H + 1) }),
  paleSplit: (top, split) => [
    { from: p(50.2, top), c1: p(49.7, top + (split - top) * 0.4), c2: p(50.5, top + (split - top) * 0.75), to: p(50, split) },
    { from: p(50, split), c1: p(49.6, split + (H - split) * 0.3), c2: p(50.7, split + (H - split) * 0.7), to: p(50.3, H + 1) },
  ],
  splitAt: (top) => top + (H - top) * 0.5,
  fessHalves: (split) => [
    { from: p(-1, split + 0.3), c1: p(16, split - 0.5), c2: p(34, split + 0.4), to: p(50, split) },
    { from: p(50, split), c1: p(64, split - 0.4), c2: p(82, split + 0.5), to: p(101, split - 0.2) },
  ],
  plainBox: (top) => ({ x0: 8, x1: 92, y0: top + 5, y1: H - 5 }),
  halfBoxes: (top) => [
    { x0: 6, x1: 47, y0: top + 4, y1: H - 4 },
    { x0: 53, x1: 94, y0: top + 4, y1: H - 4 },
  ],
  quarterBoxes: (top, split) => [
    { x0: 6, x1: 47, y0: top + 2.5, y1: split - 2 },
    { x0: 53, x1: 94, y0: top + 2.5, y1: split - 2 },
    { x0: 6, x1: 47, y0: split + 2, y1: H - 2.5 },
    { x0: 53, x1: 94, y0: split + 2, y1: H - 2.5 },
  ],
  halfWidthAt: () => 50,
  loneCap: 40,
  cap: 30,
};

export function layoutArms(arms: Arms, frame: Frame): ArmsLayout {
  const g = frame === 'shield' ? SHIELD : BANNER_GEOMETRY;
  const top = g.fieldTop(!!arms.chief);
  const right = g.width + 1;
  const low = g.bottom + 1;
  const regions: Region[] = [];
  const lines: string[] = [];
  const boxes: Box[] = [];
  const scales: number[] = [];

  if (arms.division === 'plain') {
    regions.push({ d: `M-1 -1L${right} -1L${right} ${low}L-1 ${low}Z`, tincture: arms.sections[0].tincture });
    boxes.push(g.plainBox(top));
    scales.push(1);
  } else if (arms.division === 'perPale') {
    const pale = g.pale(top);
    const down = `L${at(pale.from)}${forward(pale)}L${n(pale.to.x)} ${low}`;
    regions.push({ d: `M-1 -1L${n(pale.from.x)} -1${down}L-1 ${low}Z`, tincture: arms.sections[0].tincture });
    regions.push({ d: `M${right} -1L${n(pale.from.x)} -1${down}L${right} ${low}Z`, tincture: arms.sections[1].tincture });
    lines.push(curvePath(pale));
    boxes.push(...g.halfBoxes(top));
    scales.push(1, 1);
  } else {
    const split = g.splitAt(top);
    const [upper, lower] = g.paleSplit(top, split);
    const [left, rightHalf] = g.fessHalves(split);
    const [q1, q2, q3, q4] = arms.sections;
    regions.push({ d: `M-1 -1L${n(upper.from.x)} -1L${at(upper.from)}${forward(upper)}${backward(left)}Z`, tincture: q1.tincture });
    regions.push({ d: `M${right} -1L${n(upper.from.x)} -1L${at(upper.from)}${forward(upper)}${forward(rightHalf)}Z`, tincture: q2.tincture });
    regions.push({ d: `M${at(lower.from)}${forward(lower)}L${n(lower.to.x)} ${low}L-1 ${low}L${at(left.from)}${forward(left)}Z`, tincture: q3.tincture });
    regions.push({ d: `M${at(lower.from)}${forward(lower)}L${n(lower.to.x)} ${low}L${right} ${low}L${at(rightHalf.to)}${backward(rightHalf)}Z`, tincture: q4.tincture });
    lines.push(curvePath(upper, lower), curvePath(left, rightHalf));
    boxes.push(...g.quarterBoxes(top, split));
    scales.push(1, 1, frame === 'shield' ? 0.85 : 1, frame === 'shield' ? 0.85 : 1);
  }

  const charges: PlacedCharge[] = [];
  const arrangements: Arrangement[] = [];
  arms.sections.forEach((section, i) => {
    const lone = arms.division === 'plain' && section.charges.length === 1;
    const { placed, arrangement } = placeInBox(section.charges, boxes[i], g, lone ? g.loneCap : g.cap, scales[i]);
    arrangements.push(arrangement);
    charges.push(...placed.map((c) => ({ ...c, region: i })));
  });

  let chiefLine: string | null = null;
  if (arms.chief) {
    regions.push({ d: `M-1 -1L${right} -1${g.chiefUnder}Z`, tincture: arms.chief.tincture });
    chiefLine = g.chiefLine;
    charges.push(...placeChief(arms.chief.charges, g).map((c) => ({ ...c, region: regions.length - 1 })));
  }

  return { regions, lines, chiefLine, charges, arrangements };
}

type Unplaced = Omit<PlacedCharge, 'region'>;

function placeInBox(charges: Charge[], box: Box, g: Geometry, cap: number, scale: number): { placed: Unplaced[]; arrangement: Arrangement } {
  const count = charges.length;
  if (count === 0) return { placed: [], arrangement: 'default' };
  const tall = (box.x1 - box.x0) / (box.y1 - box.y0) < 0.75;
  const inPale = count === 3 && tall;
  const rows = inPale ? IN_PALE : ROWS[Math.min(count, 6)];
  const rowH = (box.y1 - box.y0) / rows.length;
  const rowY = (i: number) => box.y0 + rowH * (i + 0.5);
  const span = (y: number): [number, number] => {
    const half = g.halfWidthAt(y) - EDGE_MARGIN;
    return [Math.max(box.x0, g.width / 2 - half), Math.min(box.x1, g.width / 2 + half)];
  };
  const fits = (size: number) =>
    rows.every((k, i) => {
      const [a, b] = span(rowY(i) + size / 2);
      return size <= (FILL * (b - a)) / k && size <= FILL * rowH;
    });

  let lo = 0;
  let hi = cap;
  for (let step = 0; step < 24; step++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  const size = lo * scale;

  const slots: { cx: number; cy: number }[] = [];
  rows.forEach((k, i) => {
    const cy = rowY(i);
    const [a, b] = span(cy + size / 2);
    for (let j = 0; j < k; j++) slots.push({ cx: a + ((b - a) * (j + 0.5)) / k, cy });
  });
  return { placed: charges.map((c, i) => jitter(c, i, charges, slots[i].cx, slots[i].cy, size)), arrangement: inPale ? 'in pale' : 'default' };
}

function placeChief(charges: Charge[], g: Geometry): Unplaced[] {
  const { cy, x0, x1, cap } = g.chiefRow;
  const slot = (x1 - x0) / charges.length;
  const size = Math.min((FILL * (x1 - x0)) / charges.length, cap);
  return charges.map((c, i) => jitter(c, i, charges, x0 + slot * (i + 0.5), cy, size));
}

function jitter(c: Charge, i: number, group: Charge[], cx: number, cy: number, size: number): Unplaced {
  const indexInGroup = group.slice(0, i).filter((o) => o.kind === c.kind && o.tincture === c.tincture).length;
  const rng = seededRandom(fnv1a(c.boonId ?? 'king') + 977 * indexInGroup);
  const rotate = LEAN[i % LEAN.length] + (rng() - 0.5) * 8;
  const scaled = size * (0.95 + rng() * 0.09);
  return {
    kind: c.kind,
    tincture: c.tincture,
    boonId: c.boonId,
    cx: round2(cx + (rng() - 0.5) * 2.4),
    cy: round2(cy + (rng() - 0.5) * 2.4),
    size: round2(scaled),
    rotate: round2(rotate),
  };
}

export function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
