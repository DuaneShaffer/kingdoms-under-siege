import { LEVEL_1 } from '../data/level1';
import type { LevelSpec, TowerKind, WaveGroup } from '../data/types';
import type { GameEvent, Tower } from './entities';
import type { Game } from './game';
import { FULL_LOADOUT, type Loadout } from './loadout';

export const field = (wave: WaveGroup[], overrides: Partial<LevelSpec> = {}): LevelSpec => ({
  ...LEVEL_1,
  routes: [
    [
      [-12, 0],
      [12, 0],
    ],
  ],
  rivers: [],
  castle: [11, 0],
  treeCount: 0,
  rockCount: 0,
  startingGold: 5000,
  waves: [wave],
  ...overrides,
});

export function advance(game: Game, seconds: number, events: GameEvent[] = []): GameEvent[] {
  for (let t = 0; t < seconds - 1e-9 && !game.over; t += 1 / 60) {
    game.update(1 / 60);
    events.push(...game.drainEvents());
  }
  return events;
}

export function advanceUntil(game: Game, done: () => boolean, limit = 60): void {
  for (let t = 0; t < limit && !done(); t += 1 / 60) game.update(1 / 60);
}

export function loadoutWith(partial: Partial<Loadout> = {}): Loadout {
  return { ...FULL_LOADOUT, ...partial };
}

export function built(game: Game, kind: TowerKind, x: number, z: number): Tower {
  const tower = game.build(kind, x, z);
  if (typeof tower === 'string') throw new Error(`could not build a ${kind} at ${x}, ${z}: ${tower}`);
  return tower;
}

export function ofType<T extends GameEvent['type']>(events: readonly GameEvent[], type: T): Extract<GameEvent, { type: T }>[] {
  return events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);
}

export function untilEvent(game: Game, type: GameEvent['type'], count = 1, limit = 60): GameEvent[] {
  const events: GameEvent[] = [];
  for (let t = 0; t < limit && !game.over && ofType(events, type).length < count; t += 1 / 60) {
    game.update(1 / 60);
    events.push(...game.drainEvents());
  }
  return events;
}
