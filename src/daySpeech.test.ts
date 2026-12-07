import { describe, expect, it } from 'vitest';
import { DOWNWIND, NIGHT, ONE_DAY, WIND, WIND_FROM } from './data/day';
import type { DaySpec, Lighting, WaveGroup } from './data/types';
import {
  compassName,
  DAY_WORDS,
  darkHint,
  darkLine,
  darkTouchHint,
  duskLine,
  lightName,
  lightsHint,
  lightSources,
  litHint,
  litLine,
  NIGHT_REPORT_SHARE,
  nightFallsAt,
  nightNearNote,
  nightReport,
  nightRule,
  nightTally,
  skyLine,
  windLine,
  windReachLine,
  windShort,
  windTurnSub,
} from './daySpeech';
import type { LightKind } from './sim/entities';
import { Game } from './sim/game';
import { field, loadoutWith } from './sim/testing';

const pct = (n: number) => `${Math.round(n * 100)}%`;
const LIGHT_KINDS: LightKind[] = ['castle', 'gate', 'banner', 'shell', 'volley'];

describe('day speech', () => {
  it('wind lines name the quarter and read WIND.reach', () => {
    expect(WIND_FROM.map((_, i) => compassName(i))).toEqual([...WIND_FROM]);
    expect(DOWNWIND).toHaveLength(WIND_FROM.length);
    expect(windShort(6)).toBe('wind from the west');
    expect(windShort(7)).toBe('wind from the north-west');
    expect(windTurnSub(2)).toBe('It blows from the east now.');
    expect(windLine()).toBe(`Arrows carry ${pct(WIND.reach)} farther downwind and fall ${pct(WIND.reach)} short upwind.`);
    expect(windLine()).toContain(pct(WIND.reach));
  });

  it('the night rule reads NIGHT', () => {
    expect(nightRule()).toContain(`${NIGHT.lightReach} paces`);
    expect(nightRule()).toContain(pct(NIGHT.rangeLoss));
    expect(darkLine(3.6, 2.7)).toBe(`In the dark: range 3.6 → 2.7. Build within ${NIGHT.lightReach} paces of a light.`);
  });

  it('the night tally counts dark shooters', () => {
    expect(nightTally(0, 0)).toBe(`build within ${NIGHT.lightReach} paces of a light`);
    expect(nightTally(0, 3)).toBe('every tower has light');
    expect(nightTally(1, 1)).toBe('1 of 1 tower in the dark');
    expect(nightTally(2, 3)).toBe('2 of 3 towers in the dark');
  });

  it('nightFallsAt finds the first night wave or null', () => {
    expect(nightFallsAt(ONE_DAY, 1)).toBe(10);
    expect(nightFallsAt(ONE_DAY, 10)).toBe(10);
    expect(nightFallsAt(ONE_DAY, 12)).toBe(12);
    expect(nightFallsAt(['morning', 'noon', 'dusk'], 1)).toBeNull();
    expect(nightFallsAt(['noon', 'night', 'night'], 1)).toBe(2);
    expect(nightFallsAt([], 1)).toBeNull();
  });

  it('dusk tells how far off the night is', () => {
    expect(duskLine(ONE_DAY, 8)).toBe('Dusk. Night falls at wave 10.');
    expect(duskLine(ONE_DAY, 9)).toBe('Dusk. Night falls after this wave.');
    expect(duskLine(['morning', 'dusk'], 2)).toBe('Dusk.');
  });

  it('light names cover every light kind', () => {
    const names = LIGHT_KINDS.map(lightName);
    expect(new Set(names).size).toBe(LIGHT_KINDS.length);
    for (const name of names) expect(name).toMatch(/\S/);
    expect(litLine('castle')).toBe('Lit by the castle walls: full range.');
    for (const kind of LIGHT_KINDS) if (kind !== 'banner') expect(lightSources()).toContain(lightName(kind));
    expect(nightNearNote()).toBe(`Night falls after this wave. ${lightSources()}`);
    expect(litHint('banner')).toBe('full reach by a War Banner');
  });

  it('reach lines round like the inspector', () => {
    expect(windReachLine(6, 3.6)).toBe('Wind from the west: 4.0 downwind, 3.2 upwind.');
    expect(darkHint(2.7)).toBe('reach 2.7 in the dark');
    expect(darkTouchHint(2.7)).toBe('In the dark: reach falls to 2.7. Tap again to build.');
    expect(darkLine(4.5, 3.375)).toContain('4.5 → 3.4');
    expect(lightsHint(1)).toBe('lights 1 dark tower');
    expect(lightsHint(3)).toBe('lights 3 dark towers');
  });

  it('the night report appears only when the dark cost lives', () => {
    const night = (towerSeconds: number, darkSeconds: number) => ({ night: { towerSeconds, darkSeconds } });
    expect(nightReport(night(100, 60), 5)).toBe('At night, 60% of your towers stood in the dark and 5 lives were lost.');
    expect(nightReport(night(100, 60), 1)).toBe('At night, 60% of your towers stood in the dark and 1 life was lost.');
    expect(nightReport(night(100, 60), 0)).toBeNull();
    expect(nightReport(night(100, NIGHT_REPORT_SHARE * 100 - 1), 4)).toBeNull();
    expect(nightReport(night(100, NIGHT_REPORT_SHARE * 100), 4)).not.toBeNull();
    expect(nightReport(night(0, 0), 3)).toBeNull();
  });

  it('the sky line tells the light, the wind and what comes next', () => {
    const goblin: WaveGroup[] = [{ enemy: 'goblin', count: 1, interval: 1 }];
    const level = field(goblin, { waves: Array.from({ length: 10 }, () => goblin) });
    const day: DaySpec = { parts: ONE_DAY, winds: [6, 2], turnAt: 6 };
    const game = new Game(level, loadoutWith({ day }));
    expect(skyLine(game)).toBe('Morning, wind from the west. Night falls at wave 10. The wind turns at wave 6.');
    game.debugSkipTo(10);
    expect(skyLine(game)).toBe(`Night, wind from the east. ${nightRule()}`);
    const plain = new Game(level);
    expect(skyLine(plain)).toBe(`${DAY_WORDS[level.lighting]}.`);
  });

  it('names every part of the day', () => {
    const parts: Lighting[] = ['morning', 'noon', 'dusk', 'night'];
    expect(parts.map((p) => DAY_WORDS[p])).toEqual(['Morning', 'Noon', 'Dusk', 'Night']);
  });
});
