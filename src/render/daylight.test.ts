import { describe, expect, it } from 'vitest';
import { ONE_DAY } from '../data/day';
import type { Lighting } from '../data/types';
import { CLOCK, dayClock, NIGHT_CAP, nightnessAt, PRESETS, presetAt } from './daylight';

const LIGHTINGS: readonly Lighting[] = ['morning', 'noon', 'dusk', 'night'];
const channel = (hex: number, shift: number) => (hex >> shift) & 0xff;
const luma = (hex: number) => (0.2126 * channel(hex, 16) + 0.7152 * channel(hex, 8) + 0.0722 * channel(hex, 0)) / 255;

describe('daylight', () => {
  it('dayClock puts waves 1, 4, 8 and 10 on the morning, noon, dusk and night keyframes and never runs backward', () => {
    expect(dayClock(ONE_DAY, 1)).toBe(CLOCK.morning);
    expect(dayClock(ONE_DAY, 4)).toBe(CLOCK.noon);
    expect(dayClock(ONE_DAY, 8)).toBe(CLOCK.dusk);
    expect(dayClock(ONE_DAY, 10)).toBe(CLOCK.night);
    const walk = [0, 0.2, 0.4, 1, 1.15, 1.3, 1.45, 2, 2.3, 3];
    walk.forEach((clock, i) => expect(dayClock(ONE_DAY, i + 1)).toBeCloseTo(clock, 9));
    for (let wave = 2; wave <= 12; wave++) expect(dayClock(ONE_DAY, wave)).toBeGreaterThanOrEqual(dayClock(ONE_DAY, wave - 1));
  });

  it('dayClock starts a later day at noon or dusk', () => {
    const afternoon: Lighting[] = ['noon', 'noon', 'dusk', 'dusk', 'night'];
    const nightfall: Lighting[] = ['dusk', 'dusk', 'night', 'night'];
    expect(dayClock(afternoon, 1)).toBe(CLOCK.noon);
    expect(dayClock(afternoon, 3)).toBe(CLOCK.dusk);
    expect(dayClock(afternoon, 5)).toBe(CLOCK.night);
    expect(dayClock(nightfall, 1)).toBe(CLOCK.dusk);
    expect(dayClock(nightfall, 3)).toBe(CLOCK.night);
  });

  it('presetAt returns each preset at its keyframe and clamps beyond night', () => {
    for (const lighting of LIGHTINGS) expect(presetAt(CLOCK[lighting])).toEqual(PRESETS[lighting]);
    expect(presetAt(CLOCK.night + 2)).toEqual(PRESETS.night);
    expect(presetAt(-1)).toEqual(PRESETS.morning);
  });

  it('presetAt blends channel by channel halfway between noon and dusk', () => {
    const { noon, dusk } = PRESETS;
    const blend = presetAt((CLOCK.noon + CLOCK.dusk) / 2);
    for (const key of ['haze', 'sun', 'hemiSky', 'hemiGround'] as const) {
      for (const shift of [16, 8, 0]) expect(channel(blend[key], shift)).toBe(Math.round((channel(noon[key], shift) + channel(dusk[key], shift)) / 2));
    }
    expect(blend.sunIntensity).toBeCloseTo((noon.sunIntensity + dusk.sunIntensity) / 2, 9);
    blend.sunPosition.forEach((v, k) => expect(v).toBeCloseTo((noon.sunPosition[k] + dusk.sunPosition[k]) / 2, 9));
    blend.vignette.forEach((v, k) => expect(v).toBeCloseTo((noon.vignette[k] + dusk.vignette[k]) / 2, 9));
    expect(blend.windowGlow).toBeCloseTo((noon.windowGlow + dusk.windowGlow) / 2, 9);
  });

  it('night stays readable', () => {
    const { night } = PRESETS;
    expect(night.exposure).toBeGreaterThanOrEqual(1);
    expect(night.hemiIntensity).toBeGreaterThanOrEqual(0.9);
    expect(luma(night.haze)).toBeGreaterThanOrEqual(0.02);
    expect(NIGHT_CAP.touch).toBeLessThan(3);
    expect(NIGHT_CAP.bright).toBeLessThan(NIGHT_CAP.touch);
    expect(nightnessAt(NIGHT_CAP.bright)).toBeGreaterThan(0);
  });

  it('the vignette warms by dusk', () => {
    const [duskRed, , duskBlue] = PRESETS.dusk.vignette;
    expect(duskRed).toBeGreaterThan(duskBlue);
    expect(duskRed).toBeGreaterThan(PRESETS.noon.vignette[0]);
  });
});
