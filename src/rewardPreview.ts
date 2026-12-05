import { ABILITIES } from './data/abilities';
import { ALARM_SECONDS, BOONS } from './data/boons';
import { ENEMIES } from './data/enemies';
import { HONOUR_ORDER, HONOUR_THRESHOLD, HONOURS } from './data/honours';
import { rankName, SELL_REFUND_RATE, TOWER_ORDER, TOWERS } from './data/towers';
import type { AbilitySpec, BoonSpec, RuleEffect, TowerCategory, TowerKind, TowerStats } from './data/types';
import type { Reward, RunState } from './run';
import {
  abilitySpecFor,
  applyTowerEffect,
  boonApplies,
  boonCategory,
  discounted,
  honoursOf,
  kingdomEffectOf,
  round2,
  ruleEffectOf,
  towerEffectFor,
} from './sim/loadout';

export interface OwnedTower {
  kind: TowerKind;
  branch: number | null;
  tier: number;
}

type RunHoldings = Pick<RunState, 'towers' | 'abilities' | 'boons' | 'lives'>;

type TowerGroup = OwnedTower & { count: number };
type Rules = Required<RuleEffect>;

const DEFAULT_LIMIT = 3;
const HONOUR_WORD: Record<TowerCategory, string> = { arrow: 'arrow', siege: 'siege', frost: 'frost', support: 'banner' };

export function previewReward(reward: Reward, run: RunHoldings, built: OwnedTower[] = [], limit = DEFAULT_LIMIT): string[] {
  if (reward.type !== 'boon') return [];
  const boon = BOONS[reward.id];
  if (!boon) return [];
  const after = [...run.boons, boon.id];
  const lines: string[] = [];
  if (boon.tower) {
    const kinds = run.towers.filter((k) => boonApplies(boon, k));
    if (boon.tower.discount) lines.push(...kinds.map((k) => costLine(k, run.boons, after)).filter(isLine));
    else lines.push(...towerLines(kinds, built, (g, base) => statChanges(applyTowerEffect(base, towerEffectFor(run.boons, g.kind)), applyTowerEffect(base, towerEffectFor(after, g.kind)))));
  }
  if (boon.kingdom) lines.push(...kingdomLines(run, run.boons, after));
  if (boon.rules) lines.push(...ruleLines(run, built, after));
  const honour = honourLine(boon, run.boons);
  if (honour?.earned) lines.unshift(honour.text);
  else if (honour) lines.push(honour.text);
  return lines.slice(0, limit);
}

function towerLines(kinds: TowerKind[], built: OwnedTower[], describe: (group: TowerGroup, base: TowerStats) => string): string[] {
  const groups = new Map<string, TowerGroup>();
  for (const t of built) {
    if (!kinds.includes(t.kind)) continue;
    const key = `${t.kind}:${t.branch}:${t.tier}`;
    const group = groups.get(key) ?? { kind: t.kind, branch: t.tier ? t.branch : null, tier: t.tier, count: 0 };
    group.count++;
    groups.set(key, group);
  }
  const unbuilt = kinds.filter((k) => !built.some((t) => t.kind === k)).map((kind) => ({ kind, branch: null, tier: 0, count: 0 }));
  const ordered = [...groups.values()].sort((a, b) => b.count - a.count || TOWER_ORDER.indexOf(a.kind) - TOWER_ORDER.indexOf(b.kind));
  const lines: string[] = [];
  for (const g of [...ordered, ...unbuilt]) {
    const change = describe(g, baseStats(g));
    if (change) lines.push(`${ownerLabel(g)}: ${change}`);
  }
  return lines;
}

function ruleLines(run: RunHoldings, built: OwnedTower[], after: string[]): string[] {
  const r0 = ruleEffectOf(run.boons);
  const r1 = ruleEffectOf(after);
  const shooters = run.towers.filter((k) => TOWERS[k].projectile);
  const lines = towerLines(shooters, built, (g, base) => {
    const stats = applyTowerEffect(base, towerEffectFor(run.boons, g.kind));
    const parts: string[] = [];
    const [c0, c1] = [chillBonus(g.kind, r0), chillBonus(g.kind, r1)];
    if (c0 !== c1) parts.push(`${Math.round(stats.damage * (1 + c0))} → ${Math.round(stats.damage * (1 + c1))} damage to chilled enemies`);
    if (r0.alarmRate !== r1.alarmRate) parts.push(`${shotsChange(stats.cooldown / (1 + r0.alarmRate), stats.cooldown / (1 + r1.alarmRate))} for ${ALARM_SECONDS} s after a leak`);
    if (r0.loneRange !== r1.loneRange) parts.push(`range ${num(round2(stats.range * (1 + r0.loneRange)))} → ${num(round2(stats.range * (1 + r1.loneRange)))} standing alone`);
    return parts.join(', ');
  });
  const bounty = kingdomEffectOf(run.boons).bounty;
  const knight = (r: Rules) => ENEMIES.knight.reward + bounty + r.knightRansom;
  if (r0.knightRansom !== r1.knightRansom) lines.push(`${ENEMIES.knight.name}: ${knight(r0)} → ${knight(r1)} gold`);
  if (r0.bannerBounty !== r1.bannerBounty) {
    const gleaned = (base: number) => `${Math.round(base * (1 + r0.bannerBounty))} → ${Math.round(base * (1 + r1.bannerBounty))} gold`;
    lines.push(`Kills near a War Banner: ${ENEMIES.goblin.name} ${gleaned(ENEMIES.goblin.reward + bounty)}, ${ENEMIES.knight.name} ${gleaned(knight(r1))}`);
  }
  if (r0.sellRefund !== r1.sellRefund) lines.push(`Selling between waves: ${pct(sellRate(r0))} → ${pct(sellRate(r1))} back`);
  const k = kingdomEffectOf(run.boons);
  for (const kind of run.abilities) {
    const [from, to] = [abilitySpecFor(kind, k, r0).charges ?? 1, abilitySpecFor(kind, k, r1).charges ?? 1];
    if (from !== to) lines.push(`${ABILITIES[kind].name}: ${from} → ${to} charges`);
  }
  return lines;
}

function chillBonus(kind: TowerKind, r: Rules): number {
  const projectile = TOWERS[kind].projectile;
  return projectile === 'arrow' ? r.chilledArrowDamage : projectile === 'shell' ? r.chilledShellDamage : 0;
}

function sellRate(r: Rules): number {
  return Math.min(1, round2(SELL_REFUND_RATE + r.sellRefund));
}

function honourLine(boon: BoonSpec, held: string[]): { text: string; earned: boolean } | null {
  const category = boonCategory(boon);
  if (!category || held.includes(boon.id)) return null;
  const honour = HONOUR_ORDER.find((h) => HONOURS[h].category === category);
  if (!honour) return null;
  const after = [...held, boon.id];
  if (honoursOf(after).includes(honour) && !honoursOf(held).includes(honour)) return { text: `Earns ${HONOURS[honour].name}: ${HONOURS[honour].short}`, earned: true };
  const count = new Set(after.filter((id) => BOONS[id] && boonCategory(BOONS[id]) === category)).size;
  return count === HONOUR_THRESHOLD - 1 ? { text: `One more ${HONOUR_WORD[category]} boon earns ${HONOURS[honour].name}`, earned: false } : null;
}

function baseStats({ kind, branch, tier }: OwnedTower): TowerStats {
  const spec = TOWERS[kind];
  return branch === null || tier === 0 ? spec.stats : spec.branches[branch].tiers[tier - 1].stats;
}

function ownerLabel(g: TowerGroup): string {
  const name = rankName(g.kind, g.branch, g.tier);
  if (g.count === 0) return name;
  if (g.count === 1) return `Your ${name}`;
  return `Your ${g.count} ${g.tier === 0 ? `${name}s` : `${name} towers`}`;
}

function statChanges(from: TowerStats, to: TowerStats): string {
  const parts: string[] = [];
  if (to.damage !== from.damage) parts.push(`${from.damage} → ${to.damage} damage`);
  if (to.cooldown !== from.cooldown) parts.push(shotsChange(from.cooldown, to.cooldown));
  if (to.range !== from.range) parts.push(`range ${num(from.range)} → ${num(to.range)}`);
  if (to.splashRadius !== from.splashRadius) parts.push(`blast ${num(from.splashRadius ?? 0)} → ${num(to.splashRadius ?? 0)}`);
  if (from.slow && to.slow && to.slow.factor !== from.slow.factor) parts.push(`slows ${pct(1 - from.slow.factor)} → ${pct(1 - to.slow.factor)}`);
  if (from.slow && to.slow && to.slow.duration !== from.slow.duration) parts.push(`chill ${num(from.slow.duration)} → ${num(to.slow.duration)} s`);
  if (from.aura && to.aura && to.aura.damage !== from.aura.damage) parts.push(`+${pct(from.aura.damage)} → +${pct(to.aura.damage)} damage nearby`);
  if (from.aura && to.aura && to.aura.rate !== from.aura.rate) parts.push(`+${pct(from.aura.rate)} → +${pct(to.aura.rate)} speed nearby`);
  if (from.groundOnly && !to.groundOnly) parts.push('can now hit flyers');
  return parts.join(', ');
}

function costLine(kind: TowerKind, before: string[], after: string[]): string | null {
  const cost = TOWERS[kind].cost;
  const from = discounted(cost, towerEffectFor(before, kind));
  const to = discounted(cost, towerEffectFor(after, kind));
  return from === to ? null : `${TOWERS[kind].name} ${from} → ${to} gold (upgrades ${pct(towerEffectFor(after, kind).discount)} off too)`;
}

function kingdomLines(run: RunHoldings, before: string[], after: string[]): string[] {
  const k0 = kingdomEffectOf(before);
  const k1 = kingdomEffectOf(after);
  const lines: string[] = [];
  if (k1.lives !== k0.lives) lines.push(`Castle: ${run.lives} → ${run.lives + k1.lives - k0.lives} lives`);
  if (k0.startingGold && k1.startingGold !== k0.startingGold) lines.push(`Extra gold each battle: ${k0.startingGold} → ${k1.startingGold}`);
  if (k0.waveBonus && k1.waveBonus !== k0.waveBonus) lines.push(`Extra gold each wave: ${k0.waveBonus} → ${k1.waveBonus}`);
  if (k0.bounty && k1.bounty !== k0.bounty) lines.push(`Extra gold each kill: ${k0.bounty} → ${k1.bounty}`);
  for (const kind of run.abilities) {
    const change = abilityChanges(abilitySpecFor(kind, k0), abilitySpecFor(kind, k1));
    if (change) lines.push(`${ABILITIES[kind].name}: ${change}`);
  }
  return lines;
}

function abilityChanges(from: AbilitySpec, to: AbilitySpec): string {
  const parts: string[] = [];
  if (to.damage !== from.damage) parts.push(`${from.damage} → ${to.damage} damage`);
  if (to.radius !== from.radius) parts.push(`radius ${num(from.radius ?? 0)} → ${num(to.radius ?? 0)}`);
  if (from.slow && to.slow && to.slow.duration !== from.slow.duration) parts.push(`lasts ${num(from.slow.duration)} → ${num(to.slow.duration)} s`);
  if (to.cooldown !== from.cooldown) parts.push(`recharges in ${num(from.cooldown)} → ${num(to.cooldown)} s`);
  return parts.join(', ');
}

function isLine(line: string | null): line is string {
  return line !== null;
}

function num(n: number): string {
  return String(Math.round(n * 10) / 10);
}

function shotsChange(fromCooldown: number, toCooldown: number): string {
  const [from, to] = [1 / fromCooldown, 1 / toCooldown];
  const digits = from.toFixed(1) === to.toFixed(1) ? 2 : 1;
  return `${from.toFixed(digits)} → ${to.toFixed(digits)} shots/s`;
}

function pct(n: number): string {
  return `${Math.round(n * 100)}%`;
}
