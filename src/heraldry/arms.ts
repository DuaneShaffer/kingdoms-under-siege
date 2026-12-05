import { BOONS, CATEGORY_CHARGE } from '../data/boons';
import type { ChargeKind, HonourKind, Tincture, TowerCategory } from '../data/types';
import { boonCategory, honoursOf } from '../sim/loadout';

export interface Charge {
  kind: ChargeKind;
  tincture: Tincture;
  boonId: string | null;
}

export interface Section {
  tincture: Tincture;
  category: TowerCategory | null;
  charges: Charge[];
}

export type Division = 'plain' | 'perPale' | 'quarterly';

export interface Arms {
  division: Division;
  sections: Section[];
  chief: { tincture: Tincture; charges: Charge[] } | null;
  honours: HonourKind[];
  hidden: string[];
}

export interface Livery {
  colour: Tincture;
  metal: Tincture;
  chief: Tincture | null;
}

export const CHARGE_CAP = 6;
export const CHIEF_CAP = 3;

export const CATEGORY_ARMS: Record<TowerCategory, { field: Tincture; charge: Tincture; kind: ChargeKind }> = {
  arrow: { field: 'azure', charge: 'or', kind: CATEGORY_CHARGE.arrow },
  siege: { field: 'sable', charge: 'or', kind: CATEGORY_CHARGE.siege },
  frost: { field: 'argent', charge: 'azure', kind: CATEGORY_CHARGE.frost },
  support: { field: 'gules', charge: 'or', kind: CATEGORY_CHARGE.support },
};

export const KINGS_SECTION: Section = { tincture: 'azure', category: null, charges: [{ kind: 'mullet', tincture: 'or', boonId: null }] };

export const TINCTURE_HEX: Record<Tincture, number> = { or: 0xe0b03c, argent: 0xf0ebdf, gules: 0xc23b2f, azure: 0x2e5aa8, sable: 0x25222a, vert: 0x3d7a43 };

export const METALS: ReadonlySet<Tincture> = new Set(['or', 'argent']);

const CHIEF_TINCTURES: Tincture[] = ['gules', 'azure', 'sable', 'or'];

interface Instance {
  order: number;
  boonId: string;
  kind: ChargeKind;
}

interface FieldInstance extends Instance {
  category: TowerCategory;
}

export function armsOf(boons: readonly string[]): Arms {
  const field: FieldInstance[] = [];
  const chief: Instance[] = [];
  boons.forEach((boonId, order) => {
    const boon = BOONS[boonId];
    if (!boon) return;
    const category = boonCategory(boon);
    if (category) field.push({ order, boonId, kind: CATEGORY_ARMS[category].kind, category });
    else chief.push({ order, boonId, kind: boon.charge });
  });

  const chiefShown = Math.min(chief.length, CHIEF_CAP, field.length ? Math.max(1, CHARGE_CAP - field.length) : CHIEF_CAP);
  const fieldShown = Math.min(field.length, CHARGE_CAP - chiefShown);
  const shownChief = chief.slice(0, chiefShown);
  const hidden: Instance[] = chief.slice(chiefShown);
  const shownField = trimField(field, fieldShown, hidden);

  const categories = [...new Set(field.map((i) => i.category))];
  const sectionOf = (category: TowerCategory): Section => ({
    tincture: CATEGORY_ARMS[category].field,
    category,
    charges: shownField
      .filter((i) => i.category === category)
      .map((i) => ({ kind: i.kind, tincture: CATEGORY_ARMS[category].charge, boonId: i.boonId })),
  });
  const kings = (): Section => ({ ...KINGS_SECTION, charges: KINGS_SECTION.charges.map((c) => ({ ...c })) });
  const sections = categories.map(sectionOf);
  if (sections.length === 0) sections.push(kings());
  if (sections.length === 3) sections.push(kings());

  let chiefBand: Arms['chief'] = null;
  if (shownChief.length) {
    const tincture = CHIEF_TINCTURES.find((t) => sections.every((s) => s.tincture !== t))!;
    const chargeTincture: Tincture = tincture === 'or' ? 'sable' : 'argent';
    chiefBand = { tincture, charges: shownChief.map((i) => ({ kind: i.kind, tincture: chargeTincture, boonId: i.boonId })) };
  }

  return {
    division: sections.length === 1 ? 'plain' : sections.length === 2 ? 'perPale' : 'quarterly',
    sections,
    chief: chiefBand,
    honours: honoursOf(boons),
    hidden: hidden.sort((a, b) => a.order - b.order).map((i) => i.boonId),
  };
}

function trimField(field: FieldInstance[], cap: number, hidden: Instance[]): FieldInstance[] {
  const shown = [...field];
  const firstSeen = (category: TowerCategory) => field.findIndex((i) => i.category === category);
  while (shown.length > cap) {
    const counts = new Map<TowerCategory, number>();
    for (const i of shown) counts.set(i.category, (counts.get(i.category) ?? 0) + 1);
    const [category] = [...counts].sort(([a, na], [b, nb]) => nb - na || firstSeen(b) - firstSeen(a))[0];
    let newest = shown.length - 1;
    while (shown[newest].category !== category) newest--;
    hidden.push(...shown.splice(newest, 1));
  }
  return shown;
}

export function liveryOf(arms: Arms): Livery | null {
  const section = arms.sections.find((s) => s.category);
  if (!section) return null;
  const { field, charge } = CATEGORY_ARMS[section.category!];
  const fieldIsMetal = METALS.has(field);
  return { colour: fieldIsMetal ? charge : field, metal: fieldIsMetal ? field : charge, chief: arms.chief?.tincture ?? null };
}
