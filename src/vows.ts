import type { Loadout } from './sim/loadout';

export type VowId = 'not-one-stone' | 'third-bell' | 'bare-walls';
export const VOW_ORDER: VowId[] = ['not-one-stone', 'third-bell', 'bare-walls'];
export const THIRD_BELL_CALLS = 6;
export const BARE_WALLS_TOWERS = 7;

export interface VowSpec {
  id: VowId;
  name: string;
  terms: string;
  reward: number;
  penalty: number;
}

const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const countWord = (n: number) => COUNT_WORDS[n] ?? String(n);

export const VOWS: Record<VowId, VowSpec> = {
  'not-one-stone': { id: 'not-one-stone', name: 'Not One Stone', terms: 'Let no enemy reach the walls.', reward: 3, penalty: 2 },
  'third-bell': { id: 'third-bell', name: 'By the Third Bell', terms: `Call ${countWord(THIRD_BELL_CALLS)} waves early.`, reward: 3, penalty: 0 },
  'bare-walls': { id: 'bare-walls', name: 'Bare Walls', terms: `Hold the field with ${countWord(BARE_WALLS_TOWERS)} towers at most.`, reward: 3, penalty: 0 },
};

export interface VowTally {
  leaks: number;
  earlyCalls: number;
  peakTowers: number;
}

export interface VowWatch {
  leaks: number;
  earlyCalls: number;
  towers: number;
}

export interface VowOutcome {
  id: VowId;
  kept: boolean;
  crowns: number;
}

export type VowState = 'holding' | 'kept' | 'broken';

export function isVowId(x: unknown): x is VowId {
  return typeof x === 'string' && (VOW_ORDER as string[]).includes(x);
}

function vowKept(id: VowId, t: VowTally): boolean {
  if (id === 'not-one-stone') return t.leaks === 0;
  if (id === 'third-bell') return t.earlyCalls >= THIRD_BELL_CALLS;
  return t.peakTowers <= BARE_WALLS_TOWERS;
}

export function judgeVow(id: VowId | null, t: VowTally): VowOutcome | null {
  if (!id) return null;
  const kept = vowKept(id, t);
  return { id, kept, crowns: kept ? VOWS[id].reward : 0 - VOWS[id].penalty };
}

export function vowProgress(id: VowId, t: VowWatch): { state: VowState; label: string } {
  if (id === 'not-one-stone') return t.leaks > 0 ? { state: 'broken', label: 'A foe reached the walls' } : { state: 'holding', label: 'No foe through' };
  if (id === 'third-bell') {
    const calls = Math.min(t.earlyCalls, THIRD_BELL_CALLS);
    return { state: calls >= THIRD_BELL_CALLS ? 'kept' : 'holding', label: `${calls} of ${THIRD_BELL_CALLS} called early` };
  }
  return { state: 'holding', label: `${t.towers} of ${BARE_WALLS_TOWERS} towers` };
}

export function vowLoadout(id: VowId | null): Pick<Loadout, 'maxTowers'> {
  return id === 'bare-walls' ? { maxTowers: BARE_WALLS_TOWERS } : {};
}
