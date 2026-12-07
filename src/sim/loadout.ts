import { ABILITIES, ABILITY_ORDER } from '../data/abilities';
import { BOONS } from '../data/boons';
import { HONOUR_ORDER, HONOUR_THRESHOLD, HONOURS } from '../data/honours';
import { TOWER_ORDER, TOWERS } from '../data/towers';
import type {
  AbilityKind,
  AbilitySpec,
  BoonSpec,
  DaySpec,
  HonourKind,
  KingdomEffect,
  RuleEffect,
  TowerCategory,
  TowerEffect,
  TowerKind,
  TowerStats,
} from '../data/types';

export interface VeteranOrder {
  kind: TowerKind;
  branch: number;
  tier: number;
  kills: number;
  from: string;
}

export interface Loadout {
  towers: TowerKind[];
  abilities: AbilityKind[];
  boons: string[];
  freeTowers?: TowerKind[];
  lives?: number;
  threat: number;
  crowns?: number;
  maxTowers?: number;
  veteran?: VeteranOrder;
  day?: DaySpec;
  lastStandSpent?: boolean;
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

export const NO_RULES: Required<RuleEffect> = Object.freeze({
  chilledArrowDamage: 0,
  chilledShellDamage: 0,
  alarmRate: 0,
  loneRange: 0,
  beaconChain: 0,
  sellRefund: 0,
  volleyCharges: 0,
  knightRansom: 0,
  bannerBounty: 0,
});

export function ruleEffectOf(boonIds: readonly string[]): Required<RuleEffect> {
  const total = { ...NO_RULES };
  for (const id of boonIds) {
    const e = BOONS[id]?.rules;
    if (!e) continue;
    for (const key of Object.keys(total) as (keyof RuleEffect)[]) total[key] += e[key] ?? 0;
  }
  return total;
}

export function boonCategory(boon: BoonSpec): TowerCategory | null {
  const scope = boon.scope;
  if ('category' in scope) return scope.category;
  if ('tower' in scope) return TOWERS[scope.tower].category;
  return null;
}

export function honoursOf(boonIds: readonly string[]): HonourKind[] {
  const counts = new Map<TowerCategory, number>();
  for (const id of new Set(boonIds)) {
    const boon = BOONS[id];
    const category = boon && boonCategory(boon);
    if (category) counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  return HONOUR_ORDER.filter((kind) => (counts.get(HONOURS[kind].category) ?? 0) >= HONOUR_THRESHOLD);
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

export function abilitySpecFor(kind: AbilityKind, k: Required<KingdomEffect>, rules: Required<RuleEffect> = NO_RULES): AbilitySpec {
  const base = ABILITIES[kind];
  const spec: AbilitySpec = { ...base, cooldown: round2(base.cooldown / (1 + k.abilityRecharge)) };
  if (kind === 'volley') {
    spec.damage = Math.round(base.damage! * (1 + k.volleyDamage));
    spec.radius = round2(base.radius! * (1 + k.volleyRadius));
    spec.charges = 1 + rules.volleyCharges;
  }
  if (kind === 'freeze' && base.slow) spec.slow = { ...base.slow, duration: base.slow.duration * (1 + k.freezeDuration) };
  return spec;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
