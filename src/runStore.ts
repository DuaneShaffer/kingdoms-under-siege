import { isRunOver, restoreRun, type RunState } from './run';
import { dailySeed } from './seedWords';

const RUN_KEY = 'kus.run.v1';
const RECORDS_KEY = 'kus.records.v1';
const ROLL_SIZE = 12;

export interface DailyRecord {
  day: string;
  reached: number;
  won: boolean;
}

export interface RollEntry {
  seed: number;
  day: string;
  won: boolean;
  reached: number;
  lives: number;
  abandoned: boolean;
  daily: boolean;
  boons: string[];
}

export interface RunRecords {
  finished: number;
  won: number;
  bestBattle: number;
  daily?: DailyRecord;
  roll?: RollEntry[];
}

export function lastWin(records: RunRecords): RollEntry | null {
  return records.roll?.find((entry) => entry.won) ?? null;
}

export function dayKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function localDayKey(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export class RunStore {
  records: RunRecords;

  constructor() {
    this.records = { finished: 0, won: 0, bestBattle: 0, ...read<RunRecords>(RECORDS_KEY) };
    this.records.roll = sanitizeRoll(this.records.roll);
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
    const abandonedAtFirst = run.status === 'lost' && run.lives > 0 && run.battle === 0;
    if ((run.boons.length && !abandonedAtFirst) || run.status === 'won') this.enrol(run, reached);
    this.saveRecords();
    localStorage.removeItem(RUN_KEY);
  }

  begin(next: RunState, current: RunState | null): void {
    const previous = current ?? this.load();
    if (previous) this.abandon(previous);
    this.save(next);
  }

  abandon(run: RunState): void {
    if (isRunOver(run)) return;
    if (run.status === 'opening') localStorage.removeItem(RUN_KEY);
    else this.end({ ...run, status: 'lost' });
  }

  private noteDaily(reached: number, won: boolean): void {
    const day = dayKey();
    const earlier = this.records.daily?.day === day ? this.records.daily : null;
    this.records.daily = { day, reached: Math.max(reached, earlier?.reached ?? 0), won: won || !!earlier?.won };
  }

  private enrol(run: RunState, reached: number): void {
    const entry: RollEntry = {
      seed: run.seed,
      day: localDayKey(),
      won: run.status === 'won',
      reached,
      lives: run.lives,
      abandoned: run.status === 'lost' && run.lives > 0,
      daily: run.seed === dailySeed(),
      boons: [...run.boons],
    };
    const roll = [entry, ...(this.records.roll ?? [])];
    const kept = roll.slice(0, ROLL_SIZE);
    const win = roll.find((e) => e.won);
    if (win && !kept.includes(win)) kept[ROLL_SIZE - 1] = win;
    this.records.roll = kept;
  }

  private saveRecords(): void {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(this.records));
  }
}

function sanitizeRoll(roll: unknown): RollEntry[] {
  if (!Array.isArray(roll)) return [];
  return roll.filter(
    (e): e is RollEntry =>
      !!e &&
      typeof e === 'object' &&
      typeof e.seed === 'number' &&
      typeof e.won === 'boolean' &&
      Array.isArray(e.boons) &&
      e.boons.every((b: unknown) => typeof b === 'string'),
  );
}

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}
