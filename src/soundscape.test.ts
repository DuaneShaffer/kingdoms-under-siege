import { describe, expect, it } from 'vitest';
import { ENEMIES } from './data/enemies';
import { LEVELS } from './data/levels';
import type { Lighting } from './data/types';
import { seededRandom } from './sim/math';
import {
  AMBIENCE,
  BIRD_PHRASES,
  BirdSinger,
  callLength,
  DAYPARTS,
  OwlKeeper,
  readAmbienceLevel,
  riverLevel,
  scheduleTolls,
  TOLL,
  tollPitch,
  tollStrikes,
  vanguardOf,
  WAVE_CALLS,
  windPan,
  windTargets,
  type WaveCall,
} from './soundscape';

const meanFreq = (call: WaveCall) => call.blasts.reduce((sum, b) => sum + b.freq, 0) / call.blasts.length;
const OLD_HORN_VOLUME = 0.1;

function countPhrases(seed: number, daypart: Lighting, options: { singing?: boolean; lite?: boolean } = {}) {
  const singer = new BirdSinger(seededRandom(seed));
  const log: { at: number; phrase: number; pan: number }[] = [];
  for (let t = 0; t <= 600; t += AMBIENCE.tickSeconds) {
    const call = singer.tick(t, options.singing ?? true, DAYPARTS[daypart], options.lite ?? false);
    if (call) log.push({ at: t, phrase: BIRD_PHRASES.indexOf(call.phrase), pan: call.pan });
  }
  return log;
}

describe('the soundscape', () => {
  it('every enemy kind has its own wave call', () => {
    expect(Object.keys(WAVE_CALLS).sort()).toEqual(Object.keys(ENEMIES).sort());
    const signatures = Object.values(WAVE_CALLS).map((c) => `${c.blasts.length}:${Math.round(meanFreq(c) / 25)}`);
    expect(new Set(signatures).size).toBe(signatures.length);
  });

  it('wolves call twice, short and high; knights once, long and low', () => {
    const { wolf, knight } = WAVE_CALLS;
    expect(wolf.blasts).toHaveLength(2);
    expect(knight.blasts).toHaveLength(1);
    expect(Math.max(...wolf.blasts.map((b) => b.length))).toBeLessThan(knight.blasts[0].length);
    expect(meanFreq(wolf)).toBeGreaterThan(meanFreq(knight) * 4);
  });

  it('wave calls stay short, ordered and no louder than the old horn', () => {
    for (const call of Object.values(WAVE_CALLS)) {
      expect(callLength(call)).toBeLessThanOrEqual(2);
      expect(call.volume).toBeLessThanOrEqual(OLD_HORN_VOLUME);
      call.blasts.slice(1).forEach((b, i) => expect(b.at).toBeGreaterThanOrEqual(call.blasts[i].at + call.blasts[i].length));
      expect(call.attack).toBeLessThan(Math.min(...call.blasts.map((b) => b.length)) / 2);
    }
  });

  it('vanguardOf picks the group that marches first', () => {
    const ashford = LEVELS.find((l) => l.name.startsWith('Ashford'))!;
    expect(vanguardOf(ashford.waves[2]).enemy).toBe('goblin');
    expect(vanguardOf(ashford.waves[5]).enemy).toBe('orc');
    expect(vanguardOf([{ enemy: 'orc', count: 1, interval: 1, startAt: 2 }, { enemy: 'wolf', count: 1, interval: 1, startAt: 0 }]).enemy).toBe('wolf');
    expect(vanguardOf([{ enemy: 'goblin', count: 1, interval: 1 }, { enemy: 'orc', count: 1, interval: 1 }]).enemy).toBe('goblin');
  });

  it('every wave on every field has a vanguard with a call', () => {
    for (const level of LEVELS) for (const wave of level.waves) expect(WAVE_CALLS[vanguardOf(wave).enemy]).toBeDefined();
  });

  it('the toll falls a semitone per life and holds at the top past twenty', () => {
    expect(tollPitch(20)).toBe(TOLL.root);
    expect(tollPitch(25)).toBe(TOLL.root);
    expect(tollPitch(19)).toBeCloseTo(TOLL.root * 2 ** (-1 / 12), 6);
    expect(tollPitch(0)).toBeCloseTo(TOLL.root * 2 ** (-20 / 12), 6);
    for (let lives = 20; lives > 0; lives--) expect(tollPitch(lives - 1)).toBeLessThan(tollPitch(lives));
  });

  it("a knight's leak tolls four times, each lower; the last life tolls once", () => {
    expect(tollStrikes(12, 4)).toEqual([15, 14, 13, 12]);
    expect(tollStrikes(0, 4)).toEqual([0]);
    expect(tollStrikes(19, 1)).toEqual([19]);
    expect(tollStrikes(5, 0)).toEqual([]);
    expect(tollStrikes(10, 6)).toEqual([13, 12, 11, 10]);
  });

  it('tolls queue behind each other and drop the backlog to the lowest', () => {
    expect(scheduleTolls(10, 0, [15, 14, 13]).map((s) => s.at)).toEqual([10, 10.5, 11]);
    expect(scheduleTolls(10, 10.3, [9])).toEqual([{ at: 10.3, lives: 9 }]);
    const late = scheduleTolls(10, 10 + TOLL.backlog + 0.01, [9, 8]);
    expect(late).toHaveLength(1);
    expect(late[0].at).toBeCloseTo(11.51, 9);
    expect(late[0].lives).toBe(8);
    expect(scheduleTolls(10, 0, [])).toEqual([]);
  });

  it('wind grows with the gust and with strength, and never exceeds its ceiling', () => {
    const at = (gust: number, strength: number) => windTargets(gust, strength);
    expect(at(1, 1).gain).toBeGreaterThan(at(0.5, 1).gain);
    expect(at(1, 1).cutoff).toBeGreaterThan(at(0.5, 1).cutoff);
    expect(at(1, 1).gain).toBeGreaterThan(at(1, 0.5).gain);
    expect(at(1, 0).gain).toBeGreaterThan(0);
    for (const gust of [0, 0.2, 0.6, 1]) {
      for (const strength of [-1, 0, 0.5, 1, 1.5, 3]) {
        const t = at(gust, strength);
        expect(t.gain).toBeLessThanOrEqual(AMBIENCE.wind.gain);
        expect(t.cutoff).toBeLessThanOrEqual(AMBIENCE.wind.cutoffMin + AMBIENCE.wind.cutoffSpan);
        expect(t.cutoff).toBeGreaterThanOrEqual(AMBIENCE.wind.cutoffMin);
      }
    }
    const out = { gain: 0, cutoff: 0 };
    expect(windTargets(1, 1, out)).toBe(out);
  });

  it('wind is heard from where it comes', () => {
    const fromWest = windPan({ x: -1, z: 0, strength: 1 }, 1, 0);
    expect(fromWest).toBeGreaterThan(0);
    expect(windPan({ x: 1, z: 0, strength: 1 }, 1, 0)).toBeLessThan(0);
    for (let a = 0; a < Math.PI * 2; a += 0.3) {
      expect(Math.abs(windPan({ x: Math.cos(a), z: Math.sin(a), strength: 1.5 }, 1, 0))).toBeLessThanOrEqual(AMBIENCE.wind.panMax);
    }
  });

  it('the river is loudest on the bank and never vanishes on its field', () => {
    const { near, reach, floor } = AMBIENCE.river;
    expect(riverLevel(0)).toBe(1);
    expect(riverLevel(near)).toBe(1);
    expect(riverLevel((near + reach) / 2)).toBeGreaterThan(floor);
    expect(riverLevel((near + reach) / 2)).toBeLessThan(1);
    expect(riverLevel(reach)).toBe(floor);
    expect(riverLevel(reach * 10)).toBe(floor);
    for (let d = 0; d < reach; d += 0.5) expect(riverLevel(d + 0.5)).toBeLessThanOrEqual(riverLevel(d));
  });

  it('birds sing in the morning, thin out at dusk, and are silent at night or once the horn sounds', () => {
    const morning = countPhrases(7, 'morning');
    expect(morning.length).toBeGreaterThanOrEqual(600 / 6 - 5);
    expect(morning.length).toBeLessThanOrEqual(600 / 2.5 + 5);
    expect(countPhrases(7, 'dusk').length).toBeLessThan(morning.length);
    expect(countPhrases(7, 'night')).toHaveLength(0);
    expect(countPhrases(7, 'morning', { singing: false })).toHaveLength(0);
    expect(countPhrases(7, 'morning', { lite: true }).length).toBeLessThanOrEqual(0.6 * morning.length);
    expect(countPhrases(7, 'morning')).toEqual(morning);

    const singer = new BirdSinger(seededRandom(3));
    for (let t = 0; t < 30; t += AMBIENCE.tickSeconds) singer.tick(t, true, DAYPARTS.morning, false);
    singer.silence(30);
    for (let t = 30; t < 30 + AMBIENCE.birds.afterClear[0]; t += AMBIENCE.tickSeconds) {
      expect(singer.tick(t, true, DAYPARTS.morning, false)).toBeNull();
    }
  });

  it('keeps the wood-pigeon to noon and dusk, and every phrase under the birds ceiling', () => {
    const pigeon = BIRD_PHRASES.length - 1;
    expect(countPhrases(11, 'morning').some((c) => c.phrase === pigeon)).toBe(false);
    expect(countPhrases(11, 'noon').some((c) => c.phrase === pigeon)).toBe(true);
    for (const c of countPhrases(11, 'noon')) expect(Math.abs(c.pan)).toBeLessThanOrEqual(AMBIENCE.birds.panMax);
    for (const phrase of BIRD_PHRASES) for (const n of phrase) expect(n.volume).toBeLessThanOrEqual(AMBIENCE.birds.gainMax);
  });

  it('the owl only calls at dusk and night', () => {
    const calls = (daypart: Lighting) => {
      const owl = new OwlKeeper(seededRandom(5));
      let n = 0;
      for (let t = 0; t <= 600; t += AMBIENCE.tickSeconds) {
        const pan = owl.tick(t, DAYPARTS[daypart]);
        if (pan !== null) {
          n++;
          expect(Math.abs(pan)).toBeLessThanOrEqual(AMBIENCE.owl.pan);
        }
      }
      return n;
    };
    expect(calls('morning')).toBe(0);
    expect(calls('noon')).toBe(0);
    expect(calls('dusk')).toBeGreaterThan(0);
    expect(calls('night')).toBeGreaterThan(calls('dusk'));
  });

  it('ambience level reads safely', () => {
    expect(readAmbienceLevel(null)).toBe('full');
    expect(readAmbienceLevel('soft')).toBe('soft');
    expect(readAmbienceLevel('off')).toBe('off');
    expect(readAmbienceLevel('loud')).toBe('full');
    expect(readAmbienceLevel('')).toBe('full');
  });
});
