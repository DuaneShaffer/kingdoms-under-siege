import type { Lighting } from '../data/types';

export interface LightingPreset {
  haze: number;
  sun: number;
  sunIntensity: number;
  sunPosition: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  exposure: number;
  fogNear: number;
  fogFar: number;
  vignette: [number, number, number, number];
  windowGlow: number;
}

export interface Daylight {
  clock: number;
  nightness: number;
  windowGlow: number;
}

export const PRESETS: Readonly<Record<Lighting, Readonly<LightingPreset>>> = {
  morning: {
    haze: 0xdfe3df,
    sun: 0xffd9b0,
    sunIntensity: 2.9,
    sunPosition: [-22, 17, -4],
    hemiSky: 0xdfe8f5,
    hemiGround: 0x56603f,
    hemiIntensity: 1.4,
    exposure: 1.15,
    fogNear: 0.98,
    fogFar: 1.8,
    vignette: [40, 46, 60, 0.28],
    windowGlow: 0.35,
  },
  noon: {
    haze: 0xbfd2d6,
    sun: 0xfff0d6,
    sunIntensity: 3.2,
    sunPosition: [-20, 24, -6],
    hemiSky: 0xdfeaff,
    hemiGround: 0x3f4a2e,
    hemiIntensity: 1.25,
    exposure: 1.15,
    fogNear: 1.0,
    fogFar: 1.95,
    vignette: [18, 28, 24, 0.32],
    windowGlow: 0,
  },
  dusk: {
    haze: 0xe3b394,
    sun: 0xffb98a,
    sunIntensity: 2.7,
    sunPosition: [22, 18, -8],
    hemiSky: 0xb9bde6,
    hemiGround: 0x55474a,
    hemiIntensity: 1.5,
    exposure: 1.12,
    fogNear: 1.0,
    fogFar: 1.85,
    vignette: [74, 36, 20, 0.34],
    windowGlow: 1.8,
  },
  night: {
    haze: 0x1f2a48,
    sun: 0xb8c8ff,
    sunIntensity: 1.1,
    sunPosition: [16, 26, 12],
    hemiSky: 0x8ea2d8,
    hemiGround: 0x2b3142,
    hemiIntensity: 1.05,
    exposure: 1.05,
    fogNear: 1.0,
    fogFar: 1.9,
    vignette: [10, 14, 32, 0.36],
    windowGlow: 2.6,
  },
};

export const CLOCK: Readonly<Record<Lighting, number>> = { morning: 0, noon: 1, dusk: 2, night: 3 };
export const NIGHT_CAP = { touch: 2.8, bright: 2.45 } as const;
export const DAY_FADE = { part: 6, drift: 3, still: 1 } as const;
export const WIND_LOOK = { strength: 0.6, title: 0.5, gust: 1, ease: 3 } as const;

const KEYFRAMES = [PRESETS.morning, PRESETS.noon, PRESETS.dusk, PRESETS.night];
const LAST_KEY = KEYFRAMES.length - 1;
const WALK_WITHIN_PART = 0.6;

export const clockOf = (lighting: Lighting): number => CLOCK[lighting];

export function dayClock(parts: readonly Lighting[], wave: number): number {
  const index = Math.min(parts.length - 1, Math.max(0, wave - 1));
  const part = parts[index];
  let start = index;
  while (start > 0 && parts[start - 1] === part) start--;
  let end = index + 1;
  while (end < parts.length && parts[end] === part) end++;
  return CLOCK[part] + (WALK_WITHIN_PART * (index - start)) / (end - start);
}

export const nightnessAt = (clock: number): number => Math.min(1, Math.max(0, clock - CLOCK.dusk));
export const TOUCH_RIM_GAIN = 1 / nightnessAt(NIGHT_CAP.touch);

export function presetAt(clock: number, out: LightingPreset = blankPreset()): LightingPreset {
  const c = Math.min(LAST_KEY, Math.max(0, clock));
  const i = Math.min(LAST_KEY - 1, Math.floor(c));
  const t = c - i;
  const a = KEYFRAMES[i];
  const b = KEYFRAMES[i + 1];
  out.haze = mixHex(a.haze, b.haze, t);
  out.sun = mixHex(a.sun, b.sun, t);
  out.sunIntensity = mix(a.sunIntensity, b.sunIntensity, t);
  for (let k = 0; k < 3; k++) out.sunPosition[k] = mix(a.sunPosition[k], b.sunPosition[k], t);
  out.hemiSky = mixHex(a.hemiSky, b.hemiSky, t);
  out.hemiGround = mixHex(a.hemiGround, b.hemiGround, t);
  out.hemiIntensity = mix(a.hemiIntensity, b.hemiIntensity, t);
  out.exposure = mix(a.exposure, b.exposure, t);
  out.fogNear = mix(a.fogNear, b.fogNear, t);
  out.fogFar = mix(a.fogFar, b.fogFar, t);
  for (let k = 0; k < 4; k++) out.vignette[k] = mix(a.vignette[k], b.vignette[k], t);
  out.windowGlow = mix(a.windowGlow, b.windowGlow, t);
  return out;
}

function blankPreset(): LightingPreset {
  return { ...PRESETS.noon, sunPosition: [0, 0, 0], vignette: [0, 0, 0, 0] };
}

const mix = (a: number, b: number, t: number): number => a * (1 - t) + b * t;
const CHANNEL_SHIFTS = [16, 8, 0] as const;

function mixHex(a: number, b: number, t: number): number {
  let out = 0;
  for (const shift of CHANNEL_SHIFTS) out |= Math.round(mix((a >> shift) & 0xff, (b >> shift) & 0xff, t)) << shift;
  return out;
}
