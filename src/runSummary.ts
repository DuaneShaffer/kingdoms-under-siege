import { HONOURS } from './data/honours';
import { rankName } from './data/towers';
import { armsOf } from './heraldry/arms';
import { blazonOf } from './heraldry/blazon';
import type { RunState } from './run';
import { seedName } from './seedWords';
import type { GameStats, TowerRecord } from './sim/entities';

export const GAME_TITLE = 'Kingdoms Under Siege';

export interface LastBattle {
  stats: GameStats;
  wave: number;
}

export function runSummary(run: RunState, last?: LastBattle): string {
  const parts = [GAME_TITLE, seedName(run.seed), outcomeOf(run, last)];
  const top = last && topTower(last.stats);
  if (top) parts.push(`${rankName(top.kind, top.branch, top.tier)}, ${plural(top.kills, 'kill')}`);
  if (run.boons.length > 0) {
    const arms = armsOf(run.boons);
    parts.push(blazonOf(arms));
    if (arms.honours.length) parts.push(arms.honours.map((h) => HONOURS[h].name).join(', '));
  }
  return parts.join(' · ');
}

export function topTower(stats: GameStats): TowerRecord | null {
  let best: TowerRecord | null = null;
  for (const r of stats.towers.values()) {
    if (!best || r.kills > best.kills || (r.kills === best.kills && r.damage > best.damage)) best = r;
  }
  return best && (best.kills > 0 || best.damage > 0) ? best : null;
}

function outcomeOf(run: RunState, last?: LastBattle): string {
  const battle = run.battle + 1;
  const total = run.battles.length;
  const lives = `${plural(run.lives, 'life', 'lives')} left`;
  switch (run.status) {
    case 'lost':
      return last ? `fell at battle ${battle}, wave ${last.wave}` : `fell at battle ${battle}`;
    case 'won':
      return `held all ${total} battles, ${lives}`;
    case 'reward':
      return `won battle ${battle} of ${total}, ${lives}`;
    case 'opening':
    case 'battle':
      return `battle ${battle} of ${total}, ${lives}`;
  }
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
