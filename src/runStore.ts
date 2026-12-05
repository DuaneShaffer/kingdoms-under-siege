import { restoreRun, type RunState } from './run';
import { dailySeed } from './seedWords';

const RUN_KEY = 'kus.run.v1';
const RECORDS_KEY = 'kus.records.v1';

export interface DailyRecord {
  day: string;
  reached: number;
  won: boolean;
}

export interface RunRecords {
  finished: number;
  won: number;
  bestBattle: number;
  daily?: DailyRecord;
}

export function dayKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export class RunStore {
  records: RunRecords;

  constructor() {
    this.records = { finished: 0, won: 0, bestBattle: 0, ...read<RunRecords>(RECORDS_KEY) };
  }

  load(): RunState | null {
    return restoreRun(read<unknown>(RUN_KEY));
  }

  save(run: RunState): void {
    localStorage.setItem(RUN_KEY, JSON.stringify(run));
  }

  end(run: RunState): void {
    const reached = run.status === 'won' ? run.battles.length : run.battle + 1;
    this.records.finished++;
    this.records.bestBattle = Math.max(this.records.bestBattle, reached);
    if (run.status === 'won') this.records.won++;
    if (run.seed === dailySeed()) this.noteDaily(reached, run.status === 'won');
    this.saveRecords();
    localStorage.removeItem(RUN_KEY);
  }

  private noteDaily(reached: number, won: boolean): void {
    const day = dayKey();
    const earlier = this.records.daily?.day === day ? this.records.daily : null;
    this.records.daily = { day, reached: Math.max(reached, earlier?.reached ?? 0), won: won || !!earlier?.won };
  }

  private saveRecords(): void {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(this.records));
  }
}

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}
