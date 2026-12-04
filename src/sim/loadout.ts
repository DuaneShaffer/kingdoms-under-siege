import { ABILITIES, ABILITY_ORDER } from '../data/abilities';
import { BOONS } from '../data/boons';
import { TOWER_ORDER, TOWERS } from '../data/towers';
import type { AbilityKind, AbilitySpec, BoonSpec, KingdomEffect, TowerEffect, TowerKind, TowerStats } from '../data/types';

export interface Loadout {
  towers: TowerKind[];
  abilities: AbilityKind[];
  boons: string[];
  freeTowers?: TowerKind[];
  lives?: number;
  threat: number;
}

export const FULL_LOADOUT: Loadout = { towers: TOWER_ORDER, abilities: ABILITY_ORDER, boons: [], threat: 0 };

const MAX_DISCOUNT = 0.5;
const MIN_SLOW_FACTOR = 0.15;

export function boonApplies(boon: BoonSpec, kind: TowerKind): boolean {
  const scope = boon.scope;
  if ('tower' in scope) return scope.tower === kind;
  if ('category' in scope) return scope.category === TOWERS[kind].category;
  return 'allTowers' in scope;
}

export function towerEffectFor(boonIds: string[], kind: TowerKind): Required<TowerEffect> {
  const total: Required<TowerEffect> = { damage: 0, rate: 0, range: 0, splash: 0, slowStrength: 0, slowDuration: 0, aura: 0, discount: 0, hitsFlyers: false };
  for (const id of boonIds) {
    const boon = BOONS[id];
    if (!boon?.tower || !boonApplies(boon, kind)) continue;
    const { hitsFlyers, ...numeric } = boon.tower;
    for (const [key, value] of Object.entries(numeric) as [keyof typeof numeric, number][]) total[key] += value;
    total.hitsFlyers ||= !!hitsFlyers;
  }
  total.discount = Math.min(MAX_DISCOUNT, total.discount);
  return total;
}

export function kingdomEffectOf(boonIds: string[]): Required<KingdomEffect> {
  const total: Required<KingdomEffect> = { startingGold: 0, waveBonus: 0, bounty: 0, lives: 0, abilityRecharge: 0, volleyDamage: 0, volleyRadius: 0, freezeDuration: 0 };
  for (const id of boonIds) {
    const e = BOONS[id]?.kingdom;
    if (!e) continue;
    for (const key of Object.keys(total) as (keyof KingdomEffect)[]) total[key] += e[key] ?? 0;
  }
  return total;
}

export function applyTowerEffect(base: TowerStats, e: Required<TowerEffect>): TowerStats {
  const stats: TowerStats = {
    ...base,
    damage: Math.round(base.damage * (1 + e.damage)),
    cooldown: base.cooldown / (1 + e.rate),
    range: round2(base.range * (1 + e.range)),
  };
  if (base.splashRadius) stats.splashRadius = round2(base.splashRadius * (1 + e.splash));
  if (base.slow) {
    stats.slow = {
      factor: round2(Math.max(MIN_SLOW_FACTOR, 1 - (1 - base.slow.factor) * (1 + e.slowStrength))),
      duration: round2(base.slow.duration * (1 + e.slowDuration)),
    };
  }
  if (base.aura) stats.aura = { damage: round2(base.aura.damage * (1 + e.aura)), rate: round2(base.aura.rate * (1 + e.aura)) };
  if (e.hitsFlyers) stats.groundOnly = false;
  return stats;
}

export function discounted(cost: number, e: Required<TowerEffect>): number {
  return Math.round(cost * (1 - e.discount));
}

export function abilitySpecFor(kind: AbilityKind, k: Required<KingdomEffect>): AbilitySpec {
  const base = ABILITIES[kind];
  const spec: AbilitySpec = { ...base, cooldown: round2(base.cooldown / (1 + k.abilityRecharge)) };
  if (kind === 'volley') {
    spec.damage = Math.round(base.damage! * (1 + k.volleyDamage));
    spec.radius = round2(base.radius! * (1 + k.volleyRadius));
  }
  if (kind === 'freeze' && base.slow) spec.slow = { ...base.slow, duration: base.slow.duration * (1 + k.freezeDuration) };
  return spec;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
