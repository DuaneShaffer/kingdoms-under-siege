import type { AbilityKind, AbilitySpec } from './types';

export const ABILITIES: Record<AbilityKind, AbilitySpec> = {
  volley: {
    kind: 'volley',
    name: 'Volley',
    description: 'Archers on the walls rain arrows on an area you choose.',
    cooldown: 40,
    radius: 2.2,
    damage: 70,
    delay: 0.8,
  },
  freeze: {
    kind: 'freeze',
    name: "Winter's Breath",
    description: 'Every enemy on the field slows to a crawl for a few seconds.',
    cooldown: 75,
    slow: { factor: 0.45, duration: 4 },
  },
};

export const ABILITY_ORDER: AbilityKind[] = ['volley', 'freeze'];
