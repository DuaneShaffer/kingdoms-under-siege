export const LAST_STAND = { lives: 5, radius: 4, damage: 150 } as const;
export const WALL_SHIELDS = 20;
export const RESERVE_SHIELDS = 6;
export const SHIELD_SLOTS = WALL_SHIELDS + RESERVE_SHIELDS;
export type WoundKind = 'cracked' | 'burning' | 'torn';
export const WOUNDS: readonly { kind: WoundKind; lives: number }[] = [
  { kind: 'cracked', lives: 14 },
  { kind: 'burning', lives: 8 },
  { kind: 'torn', lives: 3 },
];
