import { describe, expect, it } from 'vitest';
import { Route } from './route';

describe('Route', () => {
  const square = new Route(
    [
      { x: 0, z: 0 },
      { x: 10, z: 0 },
      { x: 10, z: 10 },
    ],
    2,
  );

  it('starts and ends on the first and last waypoints', () => {
    expect(square.pointAt(0)).toEqual({ x: 0, z: 0 });
    const end = square.pointAt(square.length);
    expect(end.x).toBeCloseTo(10);
    expect(end.z).toBeCloseTo(10);
  });

  it('is shorter than the sharp-cornered path by the rounded corner', () => {
    const quarterArc = (Math.PI / 2) * 2;
    expect(square.length).toBeCloseTo(20 - 4 + quarterArc, 1);
  });

  it('clamps distances beyond either end', () => {
    expect(square.pointAt(-5)).toEqual(square.pointAt(0));
    expect(square.pointAt(square.length + 5)).toEqual(square.pointAt(square.length));
  });

  it('measures distance from the rounded route, not the raw corner', () => {
    expect(square.distanceTo({ x: 10, z: 0 })).toBeGreaterThan(0.5);
    expect(square.distanceTo({ x: 5, z: 1 })).toBeCloseTo(1);
  });

  it('faces along the direction of travel', () => {
    expect(square.headingAt(1)).toBeCloseTo(Math.PI / 2);
    expect(square.headingAt(square.length - 1)).toBeCloseTo(0);
  });
});
