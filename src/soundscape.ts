import { WALL_SHIELDS } from './data/keep';
import type { EnemyKind, Lighting, WaveGroup } from './data/types';

export type AmbienceLevel = 'full' | 'soft' | 'off';
export const AMBIENCE_LEVELS: Record<AmbienceLevel, number> = { full: 1, soft: 0.45, off: 0 };

export function readAmbienceLevel(raw: string | null): AmbienceLevel {
  return raw === 'soft' || raw === 'off' ? raw : 'full';
}

export interface Wind {
  x: number; // unit vector the wind blows toward
  z: number;
  strength: number; // 0..1.5, 1 = normal
}

export const AMBIENCE = {
  tickSeconds: 0.25,
  fadeIn: 2,
  waveDuck: 0.7,
  wind: { gain: 0.05, calm: 0.25, cutoffMin: 280, cutoffSpan: 620, q: 0.7, rate: 0.9, panMax: 0.5, timeConstant: 0.3 },
  river: { gain: 0.035, floor: 0.35, near: 2, reach: 9, cutoff: 900, q: 0.5, rate: 1.13, lfoHz: 0.23, lfoDepth: 0.25 },
  crickets: { gain: 0.012, carrier: 4400, carrier2: 4650, pulseHz: 32, chirpHz: 1.4, chirpHz2: 1.15 },
  birds: { gainMax: 0.025, panMax: 0.7, afterClear: [1.5, 3] as const },
  owl: { pan: 0.5 },
  turn: { swell: 2, rise: 1.2, fall: 3 },
} as const;

export interface DaypartMood {
  birdGap: readonly [number, number] | null;
  crickets: number;
  owlGap: readonly [number, number] | null;
  pigeon: boolean;
}

export const DAYPARTS: Record<Lighting, DaypartMood> = {
  morning: { birdGap: [2.5, 6], crickets: 0, owlGap: null, pigeon: false },
  noon: { birdGap: [4, 9], crickets: 0, owlGap: null, pigeon: true },
  dusk: { birdGap: [8, 15], crickets: 0.35, owlGap: [30, 50], pigeon: true },
  night: { birdGap: null, crickets: 1, owlGap: [14, 28], pigeon: false },
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function windTargets(
  gust: number,
  strength: number,
  out: { gain: number; cutoff: number } = { gain: 0, cutoff: 0 },
): { gain: number; cutoff: number } {
  const { gain, calm, cutoffMin, cutoffSpan } = AMBIENCE.wind;
  const s = Math.min(1, clamp(strength, 0, 1.5));
  out.gain = gain * (calm + (1 - calm) * s) * gust;
  out.cutoff = cutoffMin + cutoffSpan * gust * s;
  return out;
}

export function windPan(wind: Wind, rightX: number, rightZ: number): number {
  const max = AMBIENCE.wind.panMax;
  return clamp(-(wind.x * rightX + wind.z * rightZ) * max, -max, max);
}

export function riverLevel(distance: number): number {
  const { near, reach, floor } = AMBIENCE.river;
  if (distance <= near) return 1;
  if (distance >= reach) return floor;
  return lerp(1, floor, (distance - near) / (reach - near));
}

export interface CallBlast {
  at: number;
  freq: number;
  length: number;
  glide?: number; // end/start frequency ratio
}

export interface WaveCall {
  timbre: 'sawtooth' | 'square' | 'triangle';
  blasts: readonly CallBlast[];
  fifth: boolean;
  volume: number;
  attack: number;
  breath: number; // lowpass cutoff of the breath noise, Hz
}

export const WAVE_CALLS: Record<EnemyKind, WaveCall> = {
  goblin: {
    timbre: 'square',
    blasts: [
      { at: 0, freq: 392, length: 0.12, glide: 1.08 },
      { at: 0.17, freq: 392, length: 0.12, glide: 1.08 },
      { at: 0.34, freq: 440, length: 0.16, glide: 0.9 },
    ],
    fifth: false,
    volume: 0.06,
    attack: 0.02,
    breath: 900,
  },
  wolf: {
    timbre: 'sawtooth',
    blasts: [
      { at: 0, freq: 587, length: 0.22, glide: 0.92 },
      { at: 0.34, freq: 587, length: 0.26, glide: 0.88 },
    ],
    fifth: false,
    volume: 0.07,
    attack: 0.03,
    breath: 1400,
  },
  orc: {
    timbre: 'sawtooth',
    blasts: [
      { at: 0, freq: 131, length: 0.5 },
      { at: 0.62, freq: 131, length: 0.7, glide: 0.97 },
    ],
    fifth: true,
    volume: 0.09,
    attack: 0.06,
    breath: 500,
  },
  shaman: {
    timbre: 'triangle',
    blasts: [
      { at: 0, freq: 262, length: 0.5, glide: 1.19 },
      { at: 0.5, freq: 311, length: 0.6, glide: 0.84 },
    ],
    fifth: false,
    volume: 0.07,
    attack: 0.08,
    breath: 700,
  },
  harpy: {
    timbre: 'sawtooth',
    blasts: [
      { at: 0, freq: 698, length: 0.28, glide: 1.26 },
      { at: 0.36, freq: 784, length: 0.34, glide: 1.26 },
    ],
    fifth: false,
    volume: 0.05,
    attack: 0.02,
    breath: 2200,
  },
  knight: {
    timbre: 'sawtooth',
    blasts: [{ at: 0, freq: 110, length: 1.6 }],
    fifth: true,
    volume: 0.1,
    attack: 0.15,
    breath: 400,
  },
};

export const WAVE_CALL_GAP = 0.8;
export const FIFTH = { ratio: 1.5, volume: 0.6, offset: 0.04 } as const;

export function callLength(call: WaveCall): number {
  const last = call.blasts[call.blasts.length - 1];
  return last.at + last.length + (call.fifth ? FIFTH.offset : 0);
}

export function vanguardOf(wave: readonly WaveGroup[]): WaveGroup {
  let lead = wave[0];
  for (const group of wave) if ((group.startAt ?? 0) < (lead.startAt ?? 0)) lead = group;
  return lead;
}

export const TOLL = { root: 392, semitonesPerLife: 1, topLives: WALL_SHIELDS, gap: 0.5, maxStrikes: 4, backlog: 1.5 } as const;

export const TOLL_PARTIALS: readonly { ratio: number; volume: number; decay: number }[] = [
  { ratio: 0.5, volume: 0.1, decay: 2.6 },
  { ratio: 1, volume: 0.12, decay: 2.0 },
  { ratio: 1.2, volume: 0.05, decay: 1.4 },
  { ratio: 1.5, volume: 0.035, decay: 1.0 },
  { ratio: 2, volume: 0.03, decay: 0.7 },
  { ratio: 2.76, volume: 0.012, decay: 0.5 },
];

export function tollPitch(lives: number): number {
  const below = TOLL.topLives - clamp(lives, 0, TOLL.topLives);
  return TOLL.root * 2 ** ((-TOLL.semitonesPerLife * below) / 12);
}

export function tollStrikes(livesAfter: number, livesLost: number): number[] {
  if (livesAfter <= 0) return [0];
  const count = Math.min(livesLost, TOLL.maxStrikes);
  const strikes: number[] = [];
  for (let i = count - 1; i >= 0; i--) strikes.push(livesAfter + i);
  return strikes;
}

export function scheduleTolls(now: number, freeAt: number, strikes: readonly number[]): { at: number; lives: number }[] {
  if (strikes.length === 0) return [];
  const start = Math.max(now, freeAt);
  if (start - now > TOLL.backlog) return [{ at: start, lives: Math.min(...strikes) }];
  return strikes.map((lives, i) => ({ at: start + i * TOLL.gap, lives }));
}

export interface BirdNote {
  at: number;
  from: number;
  to: number;
  length: number;
  volume: number;
}

const note = (at: number, from: number, to: number, length: number, volume: number): BirdNote => ({ at, from, to, length, volume });

const FINCH: readonly BirdNote[] = [0, 1, 2, 3].map((i) => note(i * 0.09, 3800 - i * 200, 3600 - i * 200, 0.07, 0.02));
const ROBIN: readonly BirdNote[] = [note(0, 2600, 3200, 0.12, 0.022), note(0.16, 3100, 2500, 0.1, 0.02), note(0.32, 2900, 3400, 0.12, 0.022)];
const TIT: readonly BirdNote[] = [
  note(0, 4200, 4200, 0.1, 0.018),
  note(0.14, 3300, 3300, 0.12, 0.02),
  note(0.36, 4200, 4200, 0.1, 0.018),
  note(0.5, 3300, 3300, 0.12, 0.02),
];
const WOOD_PIGEON: readonly BirdNote[] = [note(0, 520, 480, 0.4, 0.025), note(0.55, 600, 560, 0.25, 0.025)];

export const BIRD_PHRASES: readonly (readonly BirdNote[])[] = [FINCH, ROBIN, TIT, WOOD_PIGEON];
const SONGBIRDS = BIRD_PHRASES.length - 1;

export interface BirdCall {
  phrase: readonly BirdNote[];
  pan: number;
}

export class BirdSinger {
  private nextAt = Number.NEGATIVE_INFINITY;
  private readonly call: BirdCall = { phrase: FINCH, pan: 0 };

  constructor(private readonly rng: () => number) {}

  tick(now: number, singing: boolean, mood: DaypartMood, lite: boolean): BirdCall | null {
    const gap = mood.birdGap;
    if (!singing || gap === null || this.nextAt === Number.NEGATIVE_INFINITY) {
      this.silence(now);
      return null;
    }
    if (now < this.nextAt) return null;
    this.nextAt = now + lerp(gap[0], gap[1], this.rng()) * (lite ? 2 : 1);
    this.call.phrase = BIRD_PHRASES[Math.floor(this.rng() * (mood.pigeon ? BIRD_PHRASES.length : SONGBIRDS))];
    this.call.pan = (this.rng() * 2 - 1) * AMBIENCE.birds.panMax;
    return this.call;
  }

  silence(now: number): void {
    const [soonest, latest] = AMBIENCE.birds.afterClear;
    this.nextAt = now + lerp(soonest, latest, this.rng());
  }
}

export class OwlKeeper {
  private nextAt: number | null = null;

  constructor(private readonly rng: () => number) {}

  tick(now: number, mood: DaypartMood): number | null {
    const gap = mood.owlGap;
    if (gap === null) {
      this.nextAt = null;
      return null;
    }
    const due = this.nextAt !== null && now >= this.nextAt;
    if (this.nextAt === null || due) this.nextAt = now + lerp(gap[0], gap[1], this.rng());
    return due ? (this.rng() * 2 - 1) * AMBIENCE.owl.pan : null;
  }
}
