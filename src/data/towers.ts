import type { TowerKind, TowerSpec } from './types';

export const TOWERS: Record<TowerKind, TowerSpec> = {
  watchtower: {
    kind: 'watchtower',
    category: 'arrow',
    name: 'Watchtower',
    description: 'Cheap, steady arrows at a single target.',
    cost: 70,
    projectile: 'arrow',
    stats: { damage: 12, range: 3.6, cooldown: 0.7, projectileSpeed: 14 },
    branches: [
      {
        name: 'Longbow',
        tiers: [
          { cost: 100, description: 'Heavy arrows from much farther away.', stats: { damage: 32, range: 5, cooldown: 1.1, projectileSpeed: 18 } },
          { cost: 170, description: 'Bodkin points that punch through plate.', stats: { damage: 60, range: 5.8, cooldown: 1.1, projectileSpeed: 20 } },
        ],
      },
      {
        name: 'Rapid Fire',
        tiers: [
          { cost: 100, description: 'Light arrows loosed in quick succession.', stats: { damage: 9, range: 3.6, cooldown: 0.3, projectileSpeed: 16 } },
          { cost: 170, description: 'A volley every heartbeat.', stats: { damage: 11, range: 3.9, cooldown: 0.18, projectileSpeed: 18 } },
        ],
      },
    ],
  },
  bombard: {
    kind: 'bombard',
    category: 'siege',
    name: 'Bombard',
    description: 'Slow shells that burst and hit everything nearby.',
    cost: 120,
    projectile: 'shell',
    stats: { damage: 28, range: 3.4, cooldown: 2, projectileSpeed: 6, splashRadius: 1, groundOnly: true },
    branches: [
      {
        name: 'Siege Shell',
        tiers: [
          { cost: 150, description: 'Bigger charges, bigger blasts.', stats: { damage: 60, range: 3.8, cooldown: 2.3, projectileSpeed: 6, splashRadius: 1.2, groundOnly: true } },
          { cost: 230, description: 'Shells that crater the road.', stats: { damage: 115, range: 4.2, cooldown: 2.4, projectileSpeed: 6.5, splashRadius: 1.45, groundOnly: true } },
        ],
      },
      {
        name: 'Scattershot',
        tiers: [
          { cost: 150, description: 'Lighter shells, fired twice as often.', stats: { damage: 22, range: 3.4, cooldown: 1, projectileSpeed: 7, splashRadius: 1.3, groundOnly: true } },
          { cost: 230, description: 'A rain of shrapnel over the road.', stats: { damage: 30, range: 3.7, cooldown: 0.7, projectileSpeed: 7.5, splashRadius: 1.6, groundOnly: true } },
        ],
      },
    ],
  },
  frost: {
    kind: 'frost',
    category: 'frost',
    name: 'Frost Tower',
    description: 'Chills enemies so they walk slower for a while.',
    cost: 100,
    projectile: 'frost',
    stats: { damage: 4, range: 3.2, cooldown: 0.8, projectileSpeed: 10, slow: { factor: 0.6, duration: 1.5 } },
    branches: [
      {
        name: 'Deep Freeze',
        tiers: [
          { cost: 120, description: 'A harder, longer chill.', stats: { damage: 5, range: 3.6, cooldown: 0.8, projectileSpeed: 10, slow: { factor: 0.45, duration: 2 } } },
          { cost: 180, description: 'Each bolt freezes a whole cluster.', stats: { damage: 6, range: 4, cooldown: 0.8, projectileSpeed: 11, splashRadius: 1.1, slow: { factor: 0.35, duration: 2.5 } } },
        ],
      },
      {
        name: 'Ice Shards',
        tiers: [
          { cost: 120, description: 'Sharper ice, lighter chill.', stats: { damage: 16, range: 3.2, cooldown: 0.6, projectileSpeed: 12, slow: { factor: 0.75, duration: 1 } } },
          { cost: 180, description: 'Shards that cut as they freeze.', stats: { damage: 30, range: 3.6, cooldown: 0.5, projectileSpeed: 13, slow: { factor: 0.7, duration: 1.2 } } },
        ],
      },
    ],
  },
  banner: {
    kind: 'banner',
    category: 'support',
    name: 'War Banner',
    description: 'Inspires nearby towers to hit harder.',
    cost: 90,
    projectile: null,
    stats: { damage: 0, range: 2.6, cooldown: 0, projectileSpeed: 0, aura: { damage: 0.15, rate: 0 } },
    branches: [
      {
        name: 'War Drums',
        tiers: [
          { cost: 110, description: 'Drummers quicken every bowstring nearby.', stats: { damage: 0, range: 2.8, cooldown: 0, projectileSpeed: 0, aura: { damage: 0.2, rate: 0.15 } } },
          { cost: 170, description: 'The whole line fights as one.', stats: { damage: 0, range: 3.2, cooldown: 0, projectileSpeed: 0, aura: { damage: 0.3, rate: 0.25 } } },
        ],
      },
      {
        name: 'Tithe Hall',
        tiers: [
          { cost: 110, description: 'Collects gold after every wave you beat.', stats: { damage: 0, range: 2.6, cooldown: 0, projectileSpeed: 0, aura: { damage: 0.15, rate: 0 }, income: 20 } },
          { cost: 170, description: 'A full treasury, and pride to match.', stats: { damage: 0, range: 2.8, cooldown: 0, projectileSpeed: 0, aura: { damage: 0.2, rate: 0 }, income: 45 } },
        ],
      },
    ],
  },
};

export const TOWER_ORDER: TowerKind[] = ['watchtower', 'bombard', 'frost', 'banner'];

export const SELL_REFUND_RATE = 0.7;

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];

export function rankName(kind: TowerKind, branch: number | null, tier: number): string {
  const spec = TOWERS[kind];
  return branch === null || tier === 0 ? spec.name : `${spec.branches[branch].name} ${ROMAN[tier] ?? tier}`;
}
