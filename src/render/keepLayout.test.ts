import { describe, expect, it } from 'vitest';
import { NIGHT } from '../data/day';
import { RESERVE_SHIELDS, SHIELD_SLOTS, WALL_SHIELDS } from '../data/keep';
import { fallen } from '../keep';
import { PITCH, YAW } from './cameraAngles';
import { CASTLE, HEATER, heaterOutline, SHIELD_LAYOUT, type ShieldSlot, shieldNormal } from './keepLayout';

const CORNER_TOWER_EDGE = 0.89;
const TO_CAMERA = [Math.sin(YAW) * Math.cos(PITCH), Math.sin(PITCH), Math.cos(YAW) * Math.cos(PITCH)];
const rowOf = (row: ShieldSlot['row']) => SHIELD_LAYOUT.filter((s) => s.row === row);

describe('keep layout', () => {
  it('hangs twenty shields on the south curtain and six in reserve on the keep', () => {
    expect(SHIELD_LAYOUT).toHaveLength(SHIELD_SLOTS);
    expect(rowOf('lower')).toHaveLength(WALL_SHIELDS / 2);
    expect(rowOf('upper')).toHaveLength(WALL_SHIELDS / 2);
    expect(rowOf('reserve')).toHaveLength(RESERVE_SHIELDS);
    SHIELD_LAYOUT.forEach((slot, i) => expect(slot.index).toBe(i));
    for (const slot of [...rowOf('lower'), ...rowOf('upper')]) expect(slot.z).toBeGreaterThan(CASTLE.half + CASTLE.wallThickness / 2);
    for (const slot of rowOf('reserve')) expect(slot.z).toBeGreaterThan(CASTLE.keepHalf);
  });

  it('turns every shield toward the camera', () => {
    for (const slot of SHIELD_LAYOUT) {
      const n = shieldNormal(slot.yaw, slot.tilt);
      expect(n[0] * TO_CAMERA[0] + n[1] * TO_CAMERA[1] + n[2] * TO_CAMERA[2]).toBeGreaterThanOrEqual(0.5);
    }
  });

  it('keeps shields off the corner towers and the keep edges, and apart in each row', () => {
    for (const slot of [...rowOf('lower'), ...rowOf('upper')]) expect(Math.abs(slot.x) + HEATER.width / 2).toBeLessThanOrEqual(CORNER_TOWER_EDGE);
    for (const slot of rowOf('reserve')) expect(Math.abs(slot.x) + HEATER.width / 2).toBeLessThanOrEqual(CASTLE.keepHalf);
    for (const row of ['lower', 'upper', 'reserve'] as const) {
      const slots = rowOf(row);
      for (let i = 1; i < slots.length; i++) expect(slots[i].x - slots[i - 1].x).toBeGreaterThanOrEqual(HEATER.width);
    }
  });

  it('keeps the top row under the battlements and the reserves clear of the windows and the eave', () => {
    for (const slot of rowOf('upper')) expect(slot.y + HEATER.height / 2).toBeLessThan(CASTLE.wallHeight);
    for (const slot of rowOf('lower')) expect(slot.y + HEATER.height / 2).toBeLessThan(rowOf('upper')[0].y - HEATER.height / 2);
    for (const slot of rowOf('reserve')) {
      expect(slot.y - HEATER.height / 2).toBeGreaterThan(1.3 + 0.1);
      expect(slot.y + HEATER.height / 2).toBeLessThan(1.8);
    }
  });

  it('drops the east end of the top row first and keeps the gate end of the bottom row for last', () => {
    for (const row of ['lower', 'upper', 'reserve'] as const) {
      const slots = rowOf(row);
      for (let i = 1; i < slots.length; i++) {
        expect(slots[i].index).toBeGreaterThan(slots[i - 1].index);
        expect(slots[i].x).toBeGreaterThan(slots[i - 1].x);
      }
    }
    const [firstToFall] = fallen(WALL_SHIELDS, WALL_SHIELDS - 1);
    expect(SHIELD_LAYOUT[firstToFall].row).toBe('upper');
    expect(SHIELD_LAYOUT[firstToFall].x).toBe(Math.max(...rowOf('upper').map((s) => s.x)));
    expect(SHIELD_LAYOUT[0].row).toBe('lower');
    expect(SHIELD_LAYOUT[0].x).toBe(Math.min(...rowOf('lower').map((s) => s.x)));
  });

  it('heater outline is closed, symmetric and fits HEATER', () => {
    const outline = heaterOutline();
    expect(outline[0]).toEqual(outline[outline.length - 1]);
    for (const [x, y] of outline) expect(outline.some(([mx, my]) => Math.abs(mx + x) < 1e-12 && Math.abs(my - y) < 1e-12)).toBe(true);
    const xs = outline.map(([x]) => x);
    const ys = outline.map(([, y]) => y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(HEATER.width, 6);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(HEATER.height, 6);
    const point = outline.findIndex(([x, y]) => x === 0 && y === Math.min(...ys));
    const dexter = outline.slice(1, point + 1);
    const sinister = outline.slice(point, -1);
    for (let i = 1; i < dexter.length; i++) expect(dexter[i][1]).toBeLessThanOrEqual(dexter[i - 1][1]);
    for (let i = 1; i < sinister.length; i++) expect(sinister[i][1]).toBeGreaterThanOrEqual(sinister[i - 1][1]);
  });

  it("the night rule's wall reach matches the drawn walls", () => {
    expect(NIGHT.wallReach).toBe(CASTLE.half);
  });
});
