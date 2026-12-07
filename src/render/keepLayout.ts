import { RESERVE_SHIELDS, WALL_SHIELDS, type WoundKind } from '../data/keep';

export const CASTLE = { half: 1.25, wallHeight: 0.9, wallThickness: 0.25, gatehouseHeight: 1.15, keepHalf: 0.65 } as const;
export const HEATER = { width: 0.16, height: 0.2, depth: 0.02 } as const;
export const SALLY_PORT = { x: -1.45, y: 0.3, z: 0 } as const;
export const SHIELD_STANDOFF = 0.012;

export interface ShieldSlot {
  index: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  tilt: number;
  row: 'upper' | 'lower' | 'reserve';
}

const ROW_SIZE = WALL_SHIELDS / 2;
const WALL_FACE = CASTLE.half + CASTLE.wallThickness / 2;
const WALL_TILT = 0.1;

const row = (r: ShieldSlot['row'], count: number, x0: number, step: number, y: number, z: number, tilt: number, first: number): ShieldSlot[] =>
  Array.from({ length: count }, (_, k) => ({ index: first + k, x: x0 + step * k, y, z, yaw: 0, tilt, row: r }));

export const SHIELD_LAYOUT: readonly ShieldSlot[] = [
  ...row('lower', ROW_SIZE, -0.756, 0.168, 0.5, WALL_FACE + SHIELD_STANDOFF, WALL_TILT, 0),
  ...row('upper', ROW_SIZE, -0.7875, 0.175, 0.788, WALL_FACE + SHIELD_STANDOFF, WALL_TILT, ROW_SIZE),
  ...row('reserve', RESERVE_SHIELDS, -0.5, 0.2, 1.6, CASTLE.keepHalf + SHIELD_STANDOFF, 0, WALL_SHIELDS),
];

export function shieldNormal(yaw: number, tilt: number): [number, number, number] {
  return [Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt)];
}

const SHOULDER = 0.3;

export function heaterOutline(curveSteps = 8): [number, number][] {
  const w = HEATER.width / 2;
  const top = HEATER.height / 2;
  const shoulder = top - SHOULDER * HEATER.height;
  const flank: [number, number][] = [];
  for (let i = 0; i <= curveSteps; i++) {
    const u = i / curveSteps;
    flank.push([i === curveSteps ? 0 : w * Math.cos((u * Math.PI) / 2), shoulder - u * (shoulder + top)]);
  }
  const left = flank
    .slice(0, -1)
    .reverse()
    .map(([x, y]): [number, number] => [-x, y]);
  return [[-w, top], [w, top], ...flank, ...left, [-w, top]];
}

export const WOUND_SPOTS: Readonly<Record<WoundKind, readonly (readonly [number, number, number])[]>> = {
  cracked: [[0.15, 1.2, 0.68]],
  burning: [
    [0.2, 2.07, 0.52],
    [-0.35, 1.98, 0.6],
    [0.55, 2.04, -0.15],
  ],
  torn: [[0.32, 3.4, 0]],
};
