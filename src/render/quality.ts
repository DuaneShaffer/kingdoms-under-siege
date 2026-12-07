export type GraphicsMode = 'auto' | 'high' | 'low';

export interface Tier {
  pixelRatioCap: number;
  renderScale: number;
  shadowMapSize: number;
  shadowEvery: number;
  enemyShadows: boolean;
  frameCapFps: number;
}

export interface DeviceLimits {
  devicePixelRatio: number;
  maxPixelRatio: number;
  maxShadowMapSize: number;
  touch: boolean;
}

export interface QualitySettings {
  pixelRatio: number;
  shadowMapSize: number;
  shadowEvery: number;
  enemyShadows: boolean;
  frameCapFps: number;
  titleHalfRate: boolean;
}

export const TIERS: readonly Tier[] = [
  { pixelRatioCap: 1, renderScale: 0.7, shadowMapSize: 1024, shadowEvery: 2, enemyShadows: false, frameCapFps: 30 },
  { pixelRatioCap: 1, renderScale: 0.85, shadowMapSize: 1024, shadowEvery: 2, enemyShadows: false, frameCapFps: 0 },
  { pixelRatioCap: 1, renderScale: 1, shadowMapSize: 1024, shadowEvery: 2, enemyShadows: true, frameCapFps: 0 },
  { pixelRatioCap: 1.5, renderScale: 1, shadowMapSize: 1024, shadowEvery: 2, enemyShadows: true, frameCapFps: 0 },
  { pixelRatioCap: 1.5, renderScale: 1, shadowMapSize: 2048, shadowEvery: 2, enemyShadows: true, frameCapFps: 0 },
  { pixelRatioCap: 2, renderScale: 1, shadowMapSize: 2048, shadowEvery: 1, enemyShadows: true, frameCapFps: 0 },
];
export const TOP_TIER = TIERS.length - 1;
export const LOW_TIER = 0;

export const GLOW_BUDGETS = [
  { torches: 24, pools: 8 },
  { torches: 48, pools: 12 },
  { torches: 48, pools: 12 },
  { torches: 96, pools: 24 },
  { torches: 96, pools: 24 },
  { torches: 96, pools: 24 },
] as const;
export type GlowBudget = (typeof GLOW_BUDGETS)[number];

export function glowBudget(tier: number): GlowBudget {
  return GLOW_BUDGETS[tier];
}

export function resolveTier(tier: number, device: DeviceLimits): QualitySettings {
  const t = TIERS[tier];
  return {
    pixelRatio: Math.min(device.devicePixelRatio, device.maxPixelRatio, t.pixelRatioCap) * t.renderScale,
    shadowMapSize: Math.min(t.shadowMapSize, device.maxShadowMapSize),
    shadowEvery: t.shadowEvery,
    enemyShadows: t.enemyShadows,
    frameCapFps: t.frameCapFps,
    titleHalfRate: device.touch,
  };
}

const PIXEL_RATIO_STEPS = 100;

function sameSettings(a: QualitySettings, b: QualitySettings): boolean {
  return (
    Math.round(a.pixelRatio * PIXEL_RATIO_STEPS) === Math.round(b.pixelRatio * PIXEL_RATIO_STEPS) &&
    a.shadowMapSize === b.shadowMapSize &&
    a.shadowEvery === b.shadowEvery &&
    a.enemyShadows === b.enemyShadows &&
    a.frameCapFps === b.frameCapFps &&
    a.titleHalfRate === b.titleHalfRate
  );
}

export function stepTier(tier: number, dir: 1 | -1, device: DeviceLimits): number {
  const current = resolveTier(tier, device);
  let next = tier + dir;
  while (next >= 0 && next <= TOP_TIER && sameSettings(resolveTier(next, device), current)) next += dir;
  if (next < 0 || next > TOP_TIER) return tier;
  return dir > 0 ? canonicalTier(next, device) : next;
}

const shadowCasterLoad = (s: QualitySettings) => (s.enemyShadows ? 2 : 1) / s.shadowEvery;

export function lighterTier(tier: number, device: DeviceLimits): number {
  const load = shadowCasterLoad(resolveTier(tier, device));
  for (let next = tier - 1; next >= 0; next--) if (shadowCasterLoad(resolveTier(next, device)) < load) return next;
  return tier;
}

export function canonicalTier(tier: number, device: DeviceLimits): number {
  const settings = resolveTier(tier, device);
  while (tier < TOP_TIER && sameSettings(resolveTier(tier + 1, device), settings)) tier++;
  return tier;
}

const SOFTWARE_GPU = /SwiftShader|llvmpipe|softpipe|Basic Render|Software Adapter/i;
const INTEL_GPU = /Intel/i;
const INTEL_BASIC = /\b(U?HD) Graphics/i;
const INTEL_FAST = /Iris|Arc/i;

export function guessTier(renderer: string): number {
  if (SOFTWARE_GPU.test(renderer)) return 0;
  if (INTEL_GPU.test(renderer) && INTEL_BASIC.test(renderer) && !INTEL_FAST.test(renderer)) return 2;
  return TOP_TIER;
}

export function readSavedTier(raw: string | null, gpu: string): number | null {
  if (raw === null) return null;
  try {
    const saved: unknown = JSON.parse(raw);
    if (typeof saved !== 'object' || saved === null) return null;
    const { tier, gpu: savedGpu } = saved as { tier?: unknown; gpu?: unknown };
    if (savedGpu !== gpu || typeof tier !== 'number' || !Number.isInteger(tier) || tier < 0 || tier > TOP_TIER) return null;
    return tier;
  } catch {
    return null;
  }
}

const VSYNC_SAMPLES = 61;
const VSYNC_RECOMPUTE_EVERY = 15;
const SHORT_DELTA_QUANTILE = 0.1;
const SINGLE_VSYNC_SPREAD = 1.5;
const VSYNC_MIN_SAMPLES = 5;
const VSYNC_MAX_DELTA_MS = 100;
const DEFAULT_VSYNC_MS = 1000 / 60;
const FULL_RATE_BUDGET_MS = 1000 / 60;
const SLOW_DISPLAY_VSYNC_MS = 22;
const CAP_ROUNDING_BIAS = 0.35;
export const CPU_CAP_FPS = 30;

export class VsyncEstimate {
  private readonly ring = new Float64Array(VSYNC_SAMPLES);
  private readonly sorted = new Float64Array(VSYNC_SAMPLES);
  private count = 0;
  private next = 0;
  private sinceUpdate = 0;
  private last = -1;
  private estimate = DEFAULT_VSYNC_MS;

  add(now: number): void {
    const delta = now - this.last;
    const first = this.last < 0;
    this.last = now;
    if (first || delta <= 0 || delta > VSYNC_MAX_DELTA_MS) return;
    this.ring[this.next] = delta;
    this.next = (this.next + 1) % VSYNC_SAMPLES;
    if (this.count < VSYNC_SAMPLES) this.count++;
    else if (++this.sinceUpdate < VSYNC_RECOMPUTE_EVERY) return;
    if (this.count < VSYNC_MIN_SAMPLES) return;
    this.sinceUpdate = 0;
    this.recompute();
  }

  get ms(): number {
    return this.estimate;
  }

  private recompute(): void {
    const n = this.count;
    const full = n === VSYNC_SAMPLES;
    const sorted = full ? this.sorted : this.sorted.subarray(0, n);
    sorted.set(full ? this.ring : this.ring.subarray(0, n));
    sorted.sort();
    const shortest = sorted[Math.floor(n * SHORT_DELTA_QUANTILE)];
    let singles = 0;
    while (singles < n && sorted[singles] < shortest * SINGLE_VSYNC_SPREAD) singles++;
    this.estimate = sorted[singles >> 1];
  }
}

export function slowDisplay(vsyncMs: number): boolean {
  return vsyncMs > SLOW_DISPLAY_VSYNC_MS;
}

export function vsyncsPerFrame(vsyncMs: number, capFps: number, halfRate: boolean): number {
  const capped = capFps ? Math.max(1, Math.floor(1000 / capFps / vsyncMs + CAP_ROUNDING_BIAS)) : 1;
  return Math.max(capped, halfRate && !slowDisplay(vsyncMs) ? 2 : 1);
}

export function dueForFrame(sinceLastMs: number, vsyncMs: number, k: number): boolean {
  return Math.round(sinceLastMs / vsyncMs) >= k;
}

export function frameBudget(vsyncMs: number, k: number): number {
  return Math.max(k * vsyncMs, FULL_RATE_BUDGET_MS);
}

const WINDOW_SAMPLES = 120;
const MAX_SAMPLE_MS = 250;
const MISS_FACTOR = 1.3;
const CPU_BOUND_SHARE = 0.7;
const SEVERE_SHARE = 0.5;
const DOWN_SHARE = 0.03;
const CLEAN_SHARE = 0.01;
const PROBE_AFTER_MS = 30000;
const SETTLE_HOLD_MS = 1000;
const DEFAULT_HOLD_MS = 1500;
const BACKOFF_BASE_MS = 60000;
const BACKOFF_MAX_MS = 900000;
const SAVE_AFTER_MS = 20000;
const SAVE_EVIDENCE = 3;

const backoff = (failures: number) => Math.min(BACKOFF_BASE_MS * 2 ** (failures - 1), BACKOFF_MAX_MS);

export class FrameGovernor {
  private current: number;
  private readonly top: number;
  private readonly step: (tier: number, dir: 1 | -1) => number;
  private readonly lighter: (tier: number) => number;
  private samples = 0;
  private misses = 0;
  private cpuMisses = 0;
  private spanMs = 0;
  private strikes = 0;
  private cleanMs = 0;
  private heldUntil = -Infinity;
  private probedFrom: number | null = null;
  private probingUncap = false;
  private cpuCapped = false;
  private capFailures = 0;
  private uncapBlockedUntil = -Infinity;
  private evidence = 0;
  private persisted: number;
  private changedAt = -Infinity;
  private readonly failures = new Map<number, number>();
  private readonly blockedUntil = new Map<number, number>();

  constructor(tier: number, top: number, step: (tier: number, dir: 1 | -1) => number, lighter = (t: number) => step(t, -1)) {
    this.current = this.persisted = tier;
    this.top = top;
    this.step = step;
    this.lighter = lighter;
  }

  get tier(): number {
    return this.current;
  }

  get capped(): boolean {
    return this.cpuCapped;
  }

  hold(now: number, ms = DEFAULT_HOLD_MS): void {
    this.heldUntil = Math.max(this.heldUntil, now + ms);
    this.samples = this.misses = this.cpuMisses = this.spanMs = 0;
    this.strikes = 0;
  }

  sample(intervalMs: number, budgetMs: number, now: number, calm: boolean, workMs = 0): number | null {
    if (intervalMs > MAX_SAMPLE_MS || now < this.heldUntil) return null;
    this.samples++;
    this.spanMs += intervalMs;
    if (intervalMs > MISS_FACTOR * budgetMs) {
      this.misses++;
      if (workMs >= CPU_BOUND_SHARE * budgetMs) this.cpuMisses++;
    }
    if (this.samples < WINDOW_SAMPLES) return null;

    const share = this.misses / this.samples;
    const cpuBound = this.cpuMisses * 2 > this.misses;
    const span = this.spanMs;
    const probedFrom = this.probedFrom;
    const probingUncap = this.probingUncap;
    this.samples = this.misses = this.cpuMisses = this.spanMs = 0;
    this.probedFrom = null;
    this.probingUncap = false;

    if (share > DOWN_SHARE && probingUncap) {
      this.cap(now);
      return null;
    }
    if (share > DOWN_SHARE && probedFrom !== null) {
      if (!cpuBound) this.evidence += SAVE_EVIDENCE;
      return this.down(now, probedFrom);
    }
    if (share > DOWN_SHARE) {
      const severe = share >= SEVERE_SHARE;
      this.cleanMs = 0;
      if (!cpuBound || this.cpuCapped) this.evidence += severe ? SAVE_EVIDENCE : 1;
      if (!severe && ++this.strikes < 2) return null;
      this.strikes = 0;
      if (!cpuBound) return this.down(now, this.below(this.current, severe ? 2 : 1));
      if (this.cpuCapped) return this.down(now, this.lighter(this.current));
      this.cap(now);
      return null;
    }
    this.strikes = 0;
    this.cleanMs = share <= CLEAN_SHARE ? this.cleanMs + span : 0;
    if (!calm || this.cleanMs < PROBE_AFTER_MS) return null;
    if (!this.cpuCapped) return this.up(now);
    this.uncap(now);
    return null;
  }

  tierToSave(now: number, vsyncMs: number): number | null {
    if (this.current === this.persisted || now - this.changedAt < SAVE_AFTER_MS || slowDisplay(vsyncMs)) return null;
    if (this.current < this.persisted && this.evidence < SAVE_EVIDENCE) return null;
    this.persisted = this.current;
    return this.current;
  }

  private below(tier: number, steps: number): number {
    for (let i = 0; i < steps; i++) tier = this.step(tier, -1);
    return tier;
  }

  private down(now: number, target: number): number | null {
    if (target >= this.current) return null;
    for (let t = this.current; t > target; ) {
      const failures = (this.failures.get(t) ?? 0) + 1;
      this.failures.set(t, failures);
      this.blockedUntil.set(t, now + backoff(failures));
      const next = this.step(t, -1);
      if (next === t) break;
      t = next;
    }
    return this.settle(now, target);
  }

  private up(now: number): number | null {
    if (this.current >= this.top) return null;
    const next = this.step(this.current, 1);
    if (next === this.current || now < (this.blockedUntil.get(next) ?? -Infinity)) return null;
    const from = this.current;
    this.settle(now, next);
    this.probedFrom = from;
    return next;
  }

  private cap(now: number): void {
    this.cpuCapped = true;
    this.uncapBlockedUntil = now + backoff(++this.capFailures);
    this.cleanMs = 0;
    this.hold(now, SETTLE_HOLD_MS);
  }

  private uncap(now: number): void {
    if (now < this.uncapBlockedUntil) return;
    this.cpuCapped = false;
    this.probingUncap = true;
    this.cleanMs = 0;
    this.hold(now, SETTLE_HOLD_MS);
  }

  private settle(now: number, tier: number): number {
    this.current = tier;
    this.changedAt = now;
    this.cleanMs = 0;
    this.hold(now, SETTLE_HOLD_MS);
    return tier;
  }
}
