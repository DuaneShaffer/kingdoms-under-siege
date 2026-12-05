import type { ChargeKind, Tincture } from '../data/types';
import type { Arms, Charge } from './arms';
import { type Arrangement, type ArmsLayout, layoutArms } from './layout';

const TINCTURE_NAME: Record<Tincture, string> = { or: 'Or', argent: 'Argent', gules: 'Gules', azure: 'Azure', sable: 'Sable', vert: 'Vert' };
const COUNT = ['', 'a', 'two', 'three', 'four', 'five', 'six'];
const ORDINAL = ['first', 'second', 'third', 'fourth'];

const COMPOUND: Partial<Record<ChargeKind, [string, string]>> = {
  portcullis: ['portcullis', 'portcullises'],
  sheaf: ['sheaf of arrows', 'sheaves of arrows'],
  sun: ['sun in splendour', 'suns in splendour'],
  quiver: ['quiver of arrows', 'quivers of arrows'],
};

const ROUNDEL: Record<Tincture, [string, string]> = {
  or: ['bezant', 'bezants'],
  argent: ['plate', 'plates'],
  gules: ['torteau', 'torteaux'],
  azure: ['hurt', 'hurts'],
  sable: ['pellet', 'pellets'],
  vert: ['pomme', 'pommes'],
};

interface Group {
  kind: ChargeKind;
  tincture: Tincture;
  count: number;
}

export function tinctureName(t: Tincture): string {
  return TINCTURE_NAME[t];
}

export function blazonOf(arms: Arms, layout: ArmsLayout = layoutArms(arms, 'shield')): string {
  const [first, second] = arms.sections;
  const arrangement = (i: number): Arrangement => layout.arrangements[i] ?? 'default';
  let field: string;
  if (arms.division === 'plain') {
    field = `${tinctureName(first.tincture)}, ${chargeList(first.charges, arrangement(0))}`;
  } else if (arms.division === 'perPale') {
    const shared = sharedTincture([...first.charges, ...second.charges]);
    const head = `Per pale ${tinctureName(first.tincture)} and ${tinctureName(second.tincture)}`;
    field = shared
      ? `${head}, dexter ${chargeList(first.charges, arrangement(0), false)}, sinister ${chargeList(second.charges, arrangement(1), false)}, all ${tinctureName(shared)}`
      : `${head}, dexter ${chargeList(first.charges, arrangement(0))}, sinister ${chargeList(second.charges, arrangement(1))}`;
  } else {
    const quarters = arms.sections.map((s, i) => `${ORDINAL[i]}, ${tinctureName(s.tincture)}, ${chargeList(s.charges, arrangement(i))}`);
    field = `Quarterly: ${quarters.join('; ')}`;
  }
  if (!arms.chief) return field;
  const joiner = arms.division === 'quarterly' ? ';' : ',';
  return `${field}${joiner} on a chief ${tinctureName(arms.chief.tincture)} ${chargeList(arms.chief.charges, 'default')}`;
}

function sharedTincture(charges: Charge[]): Tincture | null {
  const tinctures = new Set(charges.map((c) => c.tincture));
  return tinctures.size === 1 ? [...tinctures][0] : null;
}

function groupsOf(charges: Charge[]): Group[] {
  const groups: Group[] = [];
  for (const c of charges) {
    const found = groups.find((g) => g.kind === c.kind && g.tincture === c.tincture);
    if (found) found.count++;
    else groups.push({ kind: c.kind, tincture: c.tincture, count: 1 });
  }
  return groups;
}

function chargeList(charges: Charge[], arrangement: Arrangement, withTincture = true): string {
  const groups = groupsOf(charges);
  const plain = groups.filter((g) => g.kind !== 'roundel');
  const roundels = groups.filter((g) => g.kind === 'roundel').map((g) => counted(g.count, ROUNDEL[g.tincture]));
  const parts: string[] = [];
  if (plain.length) {
    const once = sharedTincture(plain.map((g) => ({ kind: g.kind, tincture: g.tincture, boonId: null })));
    const names = plain.map((g) => counted(g.count, nameOf(g.kind)) + (once || !withTincture ? '' : ` ${tinctureName(g.tincture)}`));
    let list = joinAnd(names);
    if (arrangement === 'in pale') list += ' in pale';
    if (once && withTincture) list += ` ${tinctureName(once)}`;
    parts.push(list);
  }
  parts.push(...roundels);
  return parts.join(' and ');
}

function nameOf(kind: ChargeKind): [string, string] {
  return COMPOUND[kind] ?? [kind, `${kind}s`];
}

function counted(count: number, [one, many]: [string, string]): string {
  if (count === 1) return `${/^[aeiou]/.test(one) ? 'an' : 'a'} ${one}`;
  return `${COUNT[count] ?? String(count)} ${many}`;
}

function joinAnd(items: string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}
