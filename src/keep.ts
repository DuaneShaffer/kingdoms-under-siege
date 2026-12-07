import { SHIELD_SLOTS, WOUNDS } from './data/keep';

export function woundsAt(lives: number): number {
  return WOUNDS.filter((wound) => wound.lives >= lives).length;
}

export function shieldsAt(lives: number): number {
  return Math.min(SHIELD_SLOTS, Math.max(0, lives));
}

export function fallen(before: number, after: number): number[] {
  return slotsFrom(after, before).reverse();
}

export function rehung(before: number, after: number): number[] {
  return slotsFrom(before, after);
}

function slotsFrom(low: number, high: number): number[] {
  const slots: number[] = [];
  for (let slot = Math.max(0, low); slot < Math.min(high, SHIELD_SLOTS); slot++) slots.push(slot);
  return slots;
}
