import { NIGHT, WIND, WIND_FROM } from './data/day';
import type { Lighting } from './data/types';
import type { GameStats, LightKind } from './sim/entities';
import type { Game } from './sim/game';

export const DAY_WORDS: Record<Lighting, string> = { morning: 'Morning', noon: 'Noon', dusk: 'Dusk', night: 'Night' };

export const NIGHT_REPORT_SHARE = 0.4;

const LIGHT_NAMES: Record<LightKind, string> = {
  castle: 'the castle walls',
  gate: 'the gate braziers',
  banner: 'a War Banner',
  shell: 'shell fire',
  volley: 'burning arrows',
};

const percent = (n: number) => `${Math.round(n * 100)}%`;
const reach = (n: number) => n.toFixed(1);

export function compassName(from: number): string {
  return WIND_FROM[from];
}

export function windShort(from: number): string {
  return `wind from the ${compassName(from)}`;
}

export function windLine(): string {
  return `Arrows carry ${percent(WIND.reach)} farther downwind and fall ${percent(WIND.reach)} short upwind.`;
}

export function nightRule(): string {
  return `Towers more than ${NIGHT.lightReach} paces from a light lose ${percent(NIGHT.rangeLoss)} of their reach.`;
}

export function lightName(kind: LightKind): string {
  return LIGHT_NAMES[kind];
}

export function litLine(kind: LightKind): string {
  return `Lit by ${lightName(kind)}: full range.`;
}

export function nightFallsAt(parts: readonly Lighting[], fromWave: number): number | null {
  for (let wave = Math.max(1, fromWave); wave <= parts.length; wave++) if (parts[wave - 1] === 'night') return wave;
  return parts.length > 0 && fromWave > parts.length && parts[parts.length - 1] === 'night' ? fromWave : null;
}

export function duskLine(parts: readonly Lighting[], wave: number): string {
  const fall = nightFallsAt(parts, wave);
  if (fall === null) return 'Dusk.';
  return fall === wave + 1 ? 'Dusk. Night falls after this wave.' : `Dusk. Night falls at wave ${fall}.`;
}

export function darkLine(base: number, dark: number): string {
  return `In the dark: range ${reach(base)} → ${reach(dark)}. Build within ${NIGHT.lightReach} paces of a light.`;
}

export function windReachLine(from: number, range: number): string {
  return `Wind from the ${compassName(from)}: ${reach(range * (1 + WIND.reach))} downwind, ${reach(range * (1 - WIND.reach))} upwind.`;
}

export function windTurnSub(from: number): string {
  return `It blows from the ${compassName(from)} now.`;
}

export function nightTally(dark: number, shooters: number): string {
  if (shooters === 0) return `build within ${NIGHT.lightReach} paces of a light`;
  if (dark === 0) return 'every tower has light';
  return `${dark} of ${shooters} ${shooters === 1 ? 'tower' : 'towers'} in the dark`;
}

export function lightSources(): string {
  return `Light comes from ${LIGHT_NAMES.castle}, ${LIGHT_NAMES.gate}, War Banners, ${LIGHT_NAMES.shell} and ${LIGHT_NAMES.volley}.`;
}

export function nightNearNote(): string {
  return `Night falls after this wave. ${lightSources()}`;
}

export function windNearNote(): string {
  return 'The wind turns before this wave.';
}

export function darkHint(range: number): string {
  return `reach ${reach(range)} in the dark`;
}

export function litHint(kind: LightKind): string {
  return `full reach by ${lightName(kind)}`;
}

export function lightsHint(towers: number): string {
  return `lights ${towers} dark ${towers === 1 ? 'tower' : 'towers'}`;
}

export function darkTouchHint(range: number): string {
  return `In the dark: reach falls to ${reach(range)}. Tap again to build.`;
}

export type SkyView = Pick<Game, 'day' | 'daylight' | 'windFrom' | 'night' | 'dayWave' | 'windTurnsAt' | 'totalWaves'>;

export function skyLine(game: SkyView): string {
  const wind = game.windFrom === null ? '' : `, ${windShort(game.windFrom)}`;
  const lines = [`${DAY_WORDS[game.daylight]}${wind}.`];
  const fall = game.day && !game.night ? nightFallsAt(game.day.parts, game.dayWave) : null;
  if (game.night) lines.push(nightRule());
  else if (fall !== null && fall <= game.totalWaves) lines.push(`Night falls at wave ${fall}.`);
  if (game.windTurnsAt !== null) lines.push(`The wind turns at wave ${game.windTurnsAt}.`);
  return lines.join(' ');
}

export function nightReport(stats: Pick<GameStats, 'night'>, nightLeaks: number): string | null {
  const { towerSeconds, darkSeconds } = stats.night;
  if (nightLeaks <= 0 || towerSeconds <= 0) return null;
  const share = darkSeconds / towerSeconds;
  if (share < NIGHT_REPORT_SHARE) return null;
  const lives = nightLeaks === 1 ? '1 life was' : `${nightLeaks} lives were`;
  return `At night, ${percent(share)} of your towers stood in the dark and ${lives} lost.`;
}
