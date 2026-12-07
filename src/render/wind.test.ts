import { describe, expect, it } from 'vitest';
import { DOWNWIND, WIND_FROM } from '../data/day';
import { YAW } from './cameraAngles';
import { FLAG_MAX_TURN, flagHeading, glslFloat, gustAt, screenBearing, WIND_VERTEX } from './wind';

const angleBetween = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const RIGHT_HEADING = YAW;
const LEFT_HEADING = YAW + Math.PI;

describe('wind', () => {
  it('glslFloat never emits an integer literal', () => {
    expect(glslFloat(1)).toBe('1.0');
    expect(glslFloat(0.35)).toBe('0.35');
    expect(glslFloat(0.6)).toBe('0.6');
  });

  it('WIND_VERTEX keeps the exact sway term the trees were compiled with', () => {
    expect(WIND_VERTEX).toContain('(0.6 + 0.4 * sin(uTime * 0.35 + root.x * 0.08))');
  });

  it('WIND_VERTEX leans with uWind from the LEAN constants', () => {
    expect(WIND_VERTEX).toContain('float gust = 0.75 + 0.25 * uWind.w * sin(uTime * 0.9 + dot(root.xz, uWind.xy) * 0.3);');
    expect(WIND_VERTEX).toContain('float lean = bend * 2.5 * uWind.z * gust;');
    expect(WIND_VERTEX).toContain('mvPosition.x += sin(ph) * bend * (1.0 - 0.4 * uWind.z) + uWind.x * lean;');
    expect(WIND_VERTEX).toContain('mvPosition.z += cos(ph * 0.8) * bend * 0.5 * (1.0 - 0.4 * uWind.z) + uWind.y * lean;');
  });

  it("gustAt matches the shader's sway envelope", () => {
    for (let t = 0; t <= 60; t += 0.5) {
      expect(gustAt(t)).toBeGreaterThanOrEqual(0.2);
      expect(gustAt(t)).toBeLessThanOrEqual(1.0);
    }
    expect(gustAt(0)).toBe(0.6);
    expect(gustAt(Math.PI / 2 / 0.35)).toBeCloseTo(1.0, 9);
  });

  it('flagHeading keeps the fly within FLAG_MAX_TURN of the screen axis and leaves a west wind alone', () => {
    expect(flagHeading(1, 0, YAW)).toBe(0);
    const atCamera = flagHeading(Math.sin(YAW), Math.cos(YAW), YAW);
    expect(Math.min(angleBetween(atCamera, RIGHT_HEADING), angleBetween(atCamera, LEFT_HEADING))).toBeLessThanOrEqual(FLAG_MAX_TURN + 1e-9);
    for (const [x, z] of DOWNWIND) {
      const heading = flagHeading(x, z, YAW);
      expect(Math.min(angleBetween(heading, RIGHT_HEADING), angleBetween(heading, LEFT_HEADING))).toBeLessThanOrEqual(FLAG_MAX_TURN + 1e-9);
      expect(Math.cos(heading - Math.atan2(-z, x))).toBeGreaterThan(-1e-9);
    }
  });

  it('screenBearing points up for a wind blowing away from the camera, and right for one blowing screen-right', () => {
    expect(screenBearing(-Math.sin(YAW), -Math.cos(YAW), YAW)).toBeCloseTo(0, 9);
    expect(screenBearing(Math.cos(YAW), -Math.sin(YAW), YAW)).toBeCloseTo(90, 9);
    expect(screenBearing(Math.sin(YAW), Math.cos(YAW), YAW)).toBeCloseTo(180, 9);
    expect(screenBearing(-Math.cos(YAW), Math.sin(YAW), YAW)).toBeCloseTo(270, 9);
  });

  it('the vane points downwind: wind from the west turns the arrow screen-east after camera yaw', () => {
    const west = DOWNWIND[WIND_FROM.indexOf('west')];
    const bearing = screenBearing(west[0], west[1], YAW);
    expect(bearing).toBeGreaterThan(45);
    expect(bearing).toBeLessThan(135);
    const east = DOWNWIND[WIND_FROM.indexOf('east')];
    expect(screenBearing(east[0], east[1], YAW)).toBeCloseTo((bearing + 180) % 360, 9);
  });
});
