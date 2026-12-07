import { describe, expect, it } from 'vitest';
import {
  canonicalTier,
  type DeviceLimits,
  dueForFrame,
  frameBudget,
  FrameGovernor,
  GLOW_BUDGETS,
  glowBudget,
  guessTier,
  lighterTier,
  readSavedTier,
  resolveTier,
  stepTier,
  TIERS,
  TOP_TIER,
  VsyncEstimate,
  vsyncsPerFrame,
} from './quality';

const desktop = (devicePixelRatio: number): DeviceLimits => ({ devicePixelRatio, maxPixelRatio: 2, maxShadowMapSize: 2048, touch: false });
const phone: DeviceLimits = { devicePixelRatio: 3, maxPixelRatio: 1.5, maxShadowMapSize: 1024, touch: true };

const VSYNC_60 = 1000 / 60;

function seeded(seed: number): () => number {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

describe('resolveTier', () => {
  it('keeps the current desktop look at the top tier', () => {
    expect(resolveTier(5, desktop(1))).toEqual({ pixelRatio: 1, shadowMapSize: 2048, shadowEvery: 1, enemyShadows: true, frameCapFps: 0, titleHalfRate: false });
  });

  it('steps the pixel ratio down on a hi-DPI screen', () => {
    const ratios = [5, 4, 2, 1, 0].map((t) => resolveTier(t, desktop(2)).pixelRatio);
    expect(ratios.map((r) => +r.toFixed(2))).toEqual([2, 1.5, 1, 0.85, 0.7]);
    expect(resolveTier(0, desktop(2)).frameCapFps).toBe(30);
    expect(resolveTier(1, desktop(2)).frameCapFps).toBe(0);
  });

  it('matches the existing touch preset at the top tier', () => {
    expect(resolveTier(5, phone)).toEqual({ pixelRatio: 1.5, shadowMapSize: 1024, shadowEvery: 1, enemyShadows: true, frameCapFps: 0, titleHalfRate: true });
  });

  it('never draws more shadow casters per frame on a lower tier', () => {
    const casterLoad = (t: number) => {
      const s = resolveTier(t, desktop(2));
      return (s.enemyShadows ? 2 : 1) / s.shadowEvery;
    };
    for (let t = 1; t <= TOP_TIER; t++) expect(casterLoad(t - 1)).toBeLessThanOrEqual(casterLoad(t));
    expect(casterLoad(0)).toBeLessThan(casterLoad(TOP_TIER - 1));
  });
});

describe('glowBudget', () => {
  it('glow budgets never shrink as tiers rise, and Low keeps the fewest', () => {
    expect(GLOW_BUDGETS).toHaveLength(TIERS.length);
    for (let tier = 1; tier <= TOP_TIER; tier++) {
      expect(glowBudget(tier).torches).toBeGreaterThanOrEqual(glowBudget(tier - 1).torches);
      expect(glowBudget(tier).pools).toBeGreaterThanOrEqual(glowBudget(tier - 1).pools);
    }
    expect(glowBudget(0).torches).toBeLessThan(glowBudget(1).torches);
    expect(glowBudget(0).pools).toBeLessThan(glowBudget(1).pools);
  });
});

describe('lighterTier', () => {
  it('finds the next tier down that cuts shadow work, passing over tiers that only ease the graphics card', () => {
    expect([5, 4, 3, 2, 1, 0].map((t) => lighterTier(t, desktop(1)))).toEqual([4, 1, 1, 1, 1, 0]);
    expect([5, 4, 2, 1].map((t) => lighterTier(t, phone))).toEqual([4, 1, 1, 1]);
  });
});

describe('stepTier', () => {
  it('skips tiers that look the same on this device', () => {
    expect(stepTier(3, -1, desktop(1))).toBe(1);
    expect(stepTier(1, 1, desktop(1))).toBe(3);
    expect(stepTier(4, -1, phone)).toBe(2);
  });

  it('treats pixel ratios that differ only by float noise as the same', () => {
    expect(stepTier(3, -1, desktop(1.0000000298))).toBe(1);
  });

  it('stays put at either end', () => {
    expect(stepTier(0, -1, desktop(1))).toBe(0);
    expect(stepTier(5, 1, desktop(1))).toBe(5);
  });
});

describe('canonicalTier', () => {
  it('moves a tier up to the highest one that looks the same', () => {
    expect(canonicalTier(2, desktop(1))).toBe(3);
    expect(canonicalTier(3, desktop(1))).toBe(3);
    expect(canonicalTier(2, desktop(2))).toBe(2);
    expect(canonicalTier(0, desktop(1))).toBe(0);
  });
});

describe('guessTier', () => {
  it.each([
    ['Google SwiftShader', 0],
    ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', 0],
    ['llvmpipe (LLVM 15.0.7, 256 bits)', 0],
    ['ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)', 0],
    ['ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)', 2],
    ['Intel(R) HD Graphics 6000', 2],
    ['ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 5],
    ['ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 5],
    ['ANGLE (AMD, Radeon (TM) Pro WX 4100 (0x000067E3) Direct3D11 vs_5_0 ps_5_0, D3D11)', 5],
    ['Apple M1', 5],
    ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)', 5],
    ['', 5],
  ])('%s → %i', (renderer, tier) => {
    expect(guessTier(renderer)).toBe(tier);
  });
});

describe('readSavedTier', () => {
  const gpu = 'Apple M1';
  it.each([null, '{', '[]', 'null', JSON.stringify({ tier: 3, gpu: 'other' }), JSON.stringify({ tier: 6, gpu }), JSON.stringify({ tier: -1, gpu }), JSON.stringify({ tier: 2.5, gpu })])(
    'rejects %s',
    (raw) => {
      expect(readSavedTier(raw, gpu)).toBeNull();
    },
  );

  it('accepts a tier saved on the same GPU', () => {
    expect(readSavedTier(JSON.stringify({ tier: 3, gpu }), gpu)).toBe(3);
  });
});

function rafStream(vsyncMs: number, count: number, random: () => number, doubledShare = 0.05): number[] {
  const out: number[] = [];
  let t = 1000;
  for (let i = 0; i < count; i++) {
    const vsyncs = random() < doubledShare ? 2 : 1;
    t += vsyncs * vsyncMs;
    out.push(t + (random() * 2 - 1));
  }
  return out;
}

describe('frame pacing', () => {
  it.each([
    [60, 1000 / 60],
    [120, 1000 / 120],
    [144, 1000 / 144],
  ])('estimates the vsync of a %i Hz display', (_hz, vsyncMs) => {
    const estimate = new VsyncEstimate();
    expect(estimate.ms).toBeCloseTo(VSYNC_60, 2);
    for (const t of rafStream(vsyncMs, 300, seeded(7))) estimate.add(t);
    expect(Math.abs(estimate.ms - vsyncMs)).toBeLessThan(0.6);
  });

  it('still finds the display rate when most frames take two vsyncs', () => {
    const estimate = new VsyncEstimate();
    for (const t of rafStream(VSYNC_60, 300, seeded(5), 0.7)) estimate.add(t);
    expect(Math.abs(estimate.ms - VSYNC_60)).toBeLessThan(0.6);
  });

  it('holds a 30 fps cap evenly when each frame costs 20 to 30 ms of main thread', () => {
    const random = seeded(19);
    const estimate = new VsyncEstimate();
    const rendered: number[] = [];
    let last = -1;
    let vsync = 0;
    for (let frame = 0; frame < 1500; frame++) {
      const now = vsync * VSYNC_60 + (random() - 0.5) * 0.2;
      estimate.add(now);
      const k = vsyncsPerFrame(estimate.ms, 30, false);
      let busyUntil = now;
      if (last < 0 || dueForFrame(now - last, estimate.ms, k)) {
        busyUntil = now + 20 + random() * 10;
        if (frame > 100) rendered.push(now);
        last = now;
      }
      vsync = Math.max(vsync + 1, Math.ceil(busyUntil / VSYNC_60));
    }
    const intervals = rendered.slice(1).map((t, i) => t - rendered[i]);
    expect(intervals.every((d) => Math.abs(d - 2 * VSYNC_60) <= 1.5)).toBe(true);
  });

  it('ignores gaps from hidden tabs', () => {
    const estimate = new VsyncEstimate();
    for (const t of [0, 16.7, 33.3, 5000, 5016.7, 5033.3, 5050, 5066.7]) estimate.add(t);
    expect(estimate.ms).toBeCloseTo(16.7, 0);
  });

  it('counts vsyncs per frame for a cap or a half-rate title', () => {
    expect(vsyncsPerFrame(16.67, 30, false)).toBe(2);
    expect(vsyncsPerFrame(8.33, 30, false)).toBe(4);
    expect(vsyncsPerFrame(6.94, 30, false)).toBe(5);
    expect(vsyncsPerFrame(1000 / 75, 30, false)).toBe(2);
    expect(vsyncsPerFrame(1000 / 90, 30, false)).toBe(3);
    expect(vsyncsPerFrame(1000 / 100, 30, false)).toBe(3);
    expect(vsyncsPerFrame(1000 / 165, 30, false)).toBe(5);
    expect(vsyncsPerFrame(16.67, 0, true)).toBe(2);
    expect(vsyncsPerFrame(16.67, 0, false)).toBe(1);
  });

  it('keeps every frame on a display or browser capped at 30 Hz', () => {
    expect(vsyncsPerFrame(1000 / 30, 30, false)).toBe(1);
    expect(vsyncsPerFrame(1000 / 30, 0, true)).toBe(1);
    expect(frameBudget(1000 / 30, 1)).toBeCloseTo(1000 / 30);
    expect(frameBudget(1000 / 144, 1)).toBeCloseTo(VSYNC_60);
    expect(frameBudget(VSYNC_60, 2)).toBeCloseTo(2 * VSYNC_60);
  });

  it.each([
    [60, 1, 0],
    [75, 1, 0],
    [120, 1, 0],
    [144, 1, 0],
    [165, 0.5, 0],
    [75, 0, 0.1],
    [75, 0, 0.005],
    [165, 0, 0.1],
    [165, 0, 0.005],
  ])('renders a 30 fps cap at an even cadence on %i Hz (jitter %f ms, timer step %f ms)', (hz, jitter, timerStep) => {
    const vsyncMs = 1000 / hz;
    const random = seeded(11);
    const estimate = new VsyncEstimate();
    const rendered: number[] = [];
    let last = -1;
    let t = 1000;
    for (let i = 0; i < 2000; i++) {
      t += vsyncMs;
      const now = timerStep ? Math.round(t / timerStep) * timerStep : t + (random() * 2 - 1) * jitter;
      estimate.add(now);
      const k = vsyncsPerFrame(estimate.ms, 30, false);
      if (last >= 0 && !dueForFrame(now - last, estimate.ms, k)) continue;
      if (i > 100) rendered.push(now);
      last = now;
    }
    const k = vsyncsPerFrame(vsyncMs, 30, false);
    for (let i = 1; i < rendered.length; i++) expect(Math.abs(rendered[i] - rendered[i - 1] - k * vsyncMs)).toBeLessThanOrEqual(2.1);
  });
});

function clampStep(t: number, dir: 1 | -1): number {
  return Math.min(TOP_TIER, Math.max(0, t + dir));
}

interface Fed {
  changes: [number, number][];
  end: number;
}

function feed(governor: FrameGovernor, intervals: (i: number) => number, durationMs: number, start = 0, calm = true, stopOnChange = false): Fed {
  const changes: [number, number][] = [];
  let now = start;
  for (let i = 0; now < start + durationMs; i++) {
    const interval = intervals(i);
    now += interval;
    const next = governor.sample(interval, VSYNC_60, now, calm);
    if (next === null) continue;
    changes.push([now, next]);
    if (stopOnChange) break;
  }
  return { changes, end: now };
}

const tiers = (fed: Fed) => fed.changes.map(([, t]) => t);
const smooth = () => VSYNC_60;
const janky = () => 2 * VSYNC_60;

describe('FrameGovernor', () => {
  it('leaves a smooth device alone for ten minutes', () => {
    const governor = new FrameGovernor(5, TOP_TIER, clampStep);
    expect(feed(governor, smooth, 600000).changes).toEqual([]);
  });

  it('drops two tiers after one window that misses every frame', () => {
    const governor = new FrameGovernor(5, TOP_TIER, clampStep);
    expect(tiers(feed(governor, janky, 4100))).toEqual([3]);
  });

  it('drops one tier after two windows with a few misses', () => {
    const governor = new FrameGovernor(5, TOP_TIER, clampStep);
    const pattern = (i: number) => (i % 120 < 10 ? 2 * VSYNC_60 : VSYNC_60);
    const first = feed(governor, pattern, 130 * VSYNC_60);
    expect(first.changes).toEqual([]);
    expect(tiers(feed(governor, pattern, 130 * VSYNC_60, first.end))).toEqual([4]);
  });

  it.each([
    ['a 2% miss rate', (i: number) => (i % 100 < 2 ? 2 * VSYNC_60 : VSYNC_60)],
    ['one 80 ms spike per window', (i: number) => (i % 120 === 60 ? 80 : VSYNC_60)],
    ['a tab-switch gap', (i: number) => (i === 500 ? 5000 : VSYNC_60)],
  ])('ignores %s', (_name, pattern) => {
    const governor = new FrameGovernor(5, TOP_TIER, clampStep);
    expect(feed(governor, pattern, 120000).changes).toEqual([]);
  });

  it('ignores samples during a hold', () => {
    const governor = new FrameGovernor(5, TOP_TIER, clampStep);
    governor.hold(0, 10000);
    expect(feed(governor, janky, 9900).changes).toEqual([]);
  });

  it('ignores samples while a new tier settles', () => {
    const governor = new FrameGovernor(5, TOP_TIER, clampStep);
    const drop = feed(governor, janky, 4100, 0, true, true);
    const settling = feed(governor, janky, 950, drop.end);
    const window = feed(governor, janky, 119 * 2 * VSYNC_60 - 1, settling.end);
    expect([...settling.changes, ...window.changes]).toEqual([]);
    expect(tiers(feed(governor, janky, 3 * 2 * VSYNC_60, window.end, true, true))).toEqual([1]);
  });

  it('stops at the floor', () => {
    const governor = new FrameGovernor(0, TOP_TIER, clampStep);
    expect(feed(governor, () => 3 * VSYNC_60, 60000).changes).toEqual([]);
  });

  it('never probes upward while the battle is busy', () => {
    const governor = new FrameGovernor(5, TOP_TIER, clampStep);
    const drop = feed(governor, janky, 4100);
    expect(governor.tier).toBe(3);
    expect(feed(governor, smooth, 600000, drop.end, false).changes).toEqual([]);
  });

  it('probes upward after 30 s of clean frames', () => {
    const governor = new FrameGovernor(3, TOP_TIER, clampStep);
    const probe = feed(governor, smooth, 40000, 0, true, true);
    expect(tiers(probe)).toEqual([4]);
    expect(probe.end).toBeGreaterThanOrEqual(30000);
    expect(probe.end).toBeLessThan(32500);
  });

  it('waits out the backoff after a drop and doubles it after each failed probe', () => {
    const governor = new FrameGovernor(4, TOP_TIER, clampStep);
    const pattern = (i: number) => (i % 120 < 10 ? 2 * VSYNC_60 : VSYNC_60);
    const drop = feed(governor, pattern, 300 * VSYNC_60, 0, true, true);
    expect(tiers(drop)).toEqual([3]);

    const probe = feed(governor, smooth, 70000, drop.end, true, true);
    expect(tiers(probe)).toEqual([4]);
    expect(probe.end - drop.end).toBeGreaterThanOrEqual(60000);
    expect(probe.end - drop.end).toBeLessThan(62500);

    let now = probe.end;
    for (const block of [120000, 240000]) {
      const fail = feed(governor, janky, 6000, now, true, true);
      expect(tiers(fail)).toEqual([3]);
      const retry = feed(governor, smooth, block + 10000, fail.end, true, true);
      expect(tiers(retry)).toEqual([4]);
      expect(retry.end - fail.end).toBeGreaterThanOrEqual(block);
      expect(retry.end - fail.end).toBeLessThan(block + 2500);
      now = retry.end;
    }
  });

  it('settles on the best tier this device can hold in a ten-minute session', () => {
    const cost = [10, 12, 14, 15, 18, 22];
    const random = seeded(3);
    const governor = new FrameGovernor(5, TOP_TIER, clampStep);
    const intervalFor = (tier: number) => Math.ceil(cost[tier] / VSYNC_60) * VSYNC_60 + (random() * 2 - 1);
    const best = 3;
    let now = 0;
    let settledAt: number | null = null;
    let timeAtBest = 0;
    let changesAfter = 0;
    while (now < 600000) {
      const interval = intervalFor(governor.tier);
      const tier = governor.tier;
      now += interval;
      if (tier === best) timeAtBest += interval;
      const next = governor.sample(interval, VSYNC_60, now, true);
      if (next === null) continue;
      if (settledAt !== null) changesAfter++;
      else if (next === best) settledAt = now;
    }
    expect(settledAt).not.toBeNull();
    expect(settledAt!).toBeLessThan(20000);
    expect(timeAtBest / now).toBeGreaterThanOrEqual(0.95);
    expect(changesAfter).toBeLessThanOrEqual(8);
  });
});


const desktopStep = (t: number, dir: 1 | -1) => stepTier(t, dir, desktop(1));
const phoneStep = (t: number, dir: 1 | -1) => stepTier(t, dir, phone);
const marginal = (i: number) => (i % 120 < 10 ? 2 * VSYNC_60 : VSYNC_60);

describe('FrameGovernor on real devices', () => {
  it('waits out the full backoff when the starting tier has a look-alike below it', () => {
    const start = canonicalTier(2, desktop(1));
    const governor = new FrameGovernor(start, TOP_TIER, desktopStep);
    const drop = feed(governor, marginal, 300 * VSYNC_60, 0, true, true);
    expect(tiers(drop)).toEqual([1]);
    const probe = feed(governor, smooth, 70000, drop.end, true, true);
    expect(tiers(probe)).toEqual([3]);
    expect(probe.end - drop.end).toBeGreaterThanOrEqual(60000);
  });

  it('walks a phone down only through tiers that change something', () => {
    const governor = new FrameGovernor(TOP_TIER, TOP_TIER, phoneStep);
    const seen = tiers(feed(governor, janky, 30000));
    expect(seen.length).toBeGreaterThan(0);
    for (const tier of seen) expect(canonicalTier(tier, phone)).toBe(tier);
    expect(governor.tier).toBe(0);
  });
});

function feedWork(governor: FrameGovernor, interval: number, workMs: number, durationMs: number, start: number, calm: boolean, budget?: number): number {
  let now = start;
  while (now < start + durationMs) {
    now += interval;
    governor.sample(interval, budget ?? (governor.capped ? 2 * VSYNC_60 : VSYNC_60), now, calm, workMs);
  }
  return now;
}

describe('FrameGovernor when the processor is the bottleneck', () => {
  it('caps the frame rate instead of lowering detail, and saves nothing', () => {
    const governor = new FrameGovernor(TOP_TIER, TOP_TIER, desktopStep);
    const end = feedWork(governor, 2 * VSYNC_60, 15, 10000, 0, false);
    expect(governor.capped).toBe(true);
    expect(governor.tier).toBe(TOP_TIER);
    const later = feedWork(governor, 2 * VSYNC_60, 15, 60000, end, false, 2 * VSYNC_60);
    expect(governor.tier).toBe(TOP_TIER);
    expect(governor.tierToSave(later, VSYNC_60)).toBeNull();
  });

  it('still lowers detail when the frame work is light', () => {
    const governor = new FrameGovernor(TOP_TIER, TOP_TIER, desktopStep);
    feedWork(governor, 2 * VSYNC_60, 3, 10000, 0, false);
    expect(governor.capped).toBe(false);
    expect(governor.tier).toBeLessThan(TOP_TIER);
  });

  it('lifts the cap after a calm, clean spell once the backoff has passed, and recaps if it fails', () => {
    const governor = new FrameGovernor(TOP_TIER, TOP_TIER, desktopStep);
    let now = feedWork(governor, 2 * VSYNC_60, 15, 10000, 0, false);
    expect(governor.capped).toBe(true);
    while (governor.capped && now < 120000) now = feedWork(governor, 2 * VSYNC_60, 8, 1000, now, true, 2 * VSYNC_60);
    expect(governor.capped).toBe(false);
    expect(now).toBeGreaterThanOrEqual(60000);
    now = feedWork(governor, 2 * VSYNC_60, 15, 6000, now, true);
    expect(governor.capped).toBe(true);
    expect(governor.tier).toBe(TOP_TIER);
  });
});

function feedPattern(governor: FrameGovernor, frame: (i: number) => [interval: number, work: number], budget: number, durationMs: number, start: number): number {
  let now = start;
  for (let i = 0; now < start + durationMs; i++) {
    const [interval, work] = frame(i);
    now += interval;
    governor.sample(interval, budget, now, false, work);
  }
  return now;
}

describe('FrameGovernor when capped frames still miss', () => {
  const desktopLighter = (t: number) => lighterTier(t, desktop(1));
  const CAPPED_BUDGET = 2 * VSYNC_60;
  const slowCapped = (): [number, number] => [3 * VSYNC_60, 30];

  function cappedAtTop(): { governor: FrameGovernor; now: number } {
    const governor = new FrameGovernor(TOP_TIER, TOP_TIER, desktopStep, desktopLighter);
    const now = feedWork(governor, 2 * VSYNC_60, 15, 10000, 0, false);
    expect(governor.capped).toBe(true);
    expect(governor.tier).toBe(TOP_TIER);
    return { governor, now };
  }

  it('lowers detail to the tiers that cut processor work, then stops at the last one', () => {
    const { governor, now } = cappedAtTop();
    const first = feedPattern(governor, slowCapped, CAPPED_BUDGET, 10000, now);
    expect(governor.tier).toBe(4);
    const second = feedPattern(governor, slowCapped, CAPPED_BUDGET, 10000, first);
    expect(governor.tier).toBe(1);
    feedPattern(governor, slowCapped, CAPPED_BUDGET, 60000, second);
    expect(governor.tier).toBe(1);
    expect(governor.capped).toBe(true);
  });

  function feedUntilDrop(governor: FrameGovernor, frame: (i: number) => [number, number], start: number): number {
    let now = start;
    for (let i = 0; governor.tier === TOP_TIER; i++) now = feedPattern(governor, () => frame(i), CAPPED_BUDGET, 1, now);
    return now;
  }

  it('does not save a drop from a few capped misses', () => {
    const { governor, now } = cappedAtTop();
    const fewMisses = (i: number): [number, number] => (i % 120 < 12 ? [3 * VSYNC_60, 30] : [2 * VSYNC_60, 20]);
    const dropped = feedUntilDrop(governor, fewMisses, now);
    expect(governor.tier).toBe(4);
    const calm = feedPattern(governor, () => [2 * VSYNC_60, 12], CAPPED_BUDGET, 25000, dropped);
    expect(governor.tierToSave(calm, VSYNC_60)).toBeNull();
    expect(governor.tier).toBe(4);
  });

  it('saves a drop once every capped frame misses and the tier has held for 20 s', () => {
    const { governor, now } = cappedAtTop();
    const droppedAt = feedUntilDrop(governor, slowCapped, now);
    expect(governor.tier).toBe(4);
    expect(governor.tierToSave(droppedAt + 19000, VSYNC_60)).toBeNull();
    expect(governor.tierToSave(droppedAt + 20001, VSYNC_60)).toBe(4);
  });
});

describe('FrameGovernor saving', () => {
  it('does not save a drop from one short burst', () => {
    const governor = new FrameGovernor(TOP_TIER, TOP_TIER, desktopStep);
    const drop = feed(governor, marginal, 300 * VSYNC_60, 0, false, true);
    expect(tiers(drop)).toEqual([4]);
    const calm = feed(governor, smooth, 25000, drop.end, false);
    expect(governor.tierToSave(calm.end, VSYNC_60)).toBeNull();
  });

  it('saves a drop once the misses are confirmed and the tier has held for 20 s', () => {
    const governor = new FrameGovernor(TOP_TIER, TOP_TIER, desktopStep);
    const drop = feed(governor, janky, 4100, 0, false, true);
    expect(tiers(drop)).toEqual([3]);
    expect(governor.tierToSave(drop.end + 19000, VSYNC_60)).toBeNull();
    expect(governor.tierToSave(drop.end + 20000, VSYNC_60)).toBe(3);
    expect(governor.tierToSave(drop.end + 40000, VSYNC_60)).toBeNull();
  });

  it('saves a step up after it has held for 20 s', () => {
    const governor = new FrameGovernor(1, TOP_TIER, desktopStep);
    const probe = feed(governor, smooth, 40000, 0, true, true);
    expect(tiers(probe)).toEqual([3]);
    expect(governor.tierToSave(probe.end + 10000, VSYNC_60)).toBeNull();
    expect(governor.tierToSave(probe.end + 20000, VSYNC_60)).toBe(3);
  });

  it('leaves the tier alone and saves nothing when the browser only draws at 30 Hz', () => {
    for (const device of [desktop(1), phone]) {
      const governor = new FrameGovernor(TOP_TIER, TOP_TIER, (t, dir) => stepTier(t, dir, device));
      const estimate = new VsyncEstimate();
      const settings = resolveTier(TOP_TIER, device);
      const random = seeded(23);
      let now = 0;
      let last = -1;
      while (now < 180000) {
        now += 1000 / 30 + (random() - 0.5) * 0.4;
        estimate.add(now);
        const k = vsyncsPerFrame(estimate.ms, settings.frameCapFps, settings.titleHalfRate);
        if (last >= 0 && !dueForFrame(now - last, estimate.ms, k)) continue;
        const interval = last < 0 ? 0 : now - last;
        last = now;
        if (interval > 0) expect(governor.sample(interval, frameBudget(estimate.ms, k), now, true, 4)).toBeNull();
        expect(governor.tierToSave(now, estimate.ms)).toBeNull();
      }
      expect(governor.tier).toBe(TOP_TIER);
    }
  });
});
