import type { RunState } from './run';

const RUN_KEY = 'kus.run.v1';
const RECORDS_KEY = 'kus.records.v1';

export interface RunRecords {
  finished: number;
  won: number;
  bestBattle: number;
}

export class RunStore {
  records: RunRecords;

  constructor() {
    this.records = { finished: 0, won: 0, bestBattle: 0, ...read<RunRecords>(RECORDS_KEY) };
  }

  load(): RunState | null {
    const run = read<RunState>(RUN_KEY);
    return run?.version === 1 && (run.status === 'battle' || run.status === 'reward') ? run : null;
  }

  save(run: RunState): void {
    localStorage.setItem(RUN_KEY, JSON.stringify(run));
  }

  end(run: RunState): void {
    const reached = run.status === 'won' ? run.battles.length : run.battle + 1;
    this.records.finished++;
    this.records.bestBattle = Math.max(this.records.bestBattle, reached);
    if (run.status === 'won') this.records.won++;
    this.saveRecords();
    localStorage.removeItem(RUN_KEY);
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
