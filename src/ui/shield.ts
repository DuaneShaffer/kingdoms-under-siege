import { BOONS } from '../data/boons';
import { HONOURS } from '../data/honours';
import type { HonourKind, Tincture } from '../data/types';
import { CHARGE_PATHS, EMBLEM_PATHS, INK, SHIELD_PATH } from '../heraldry/art';
import { type Arms, CATEGORY_ARMS, KINGS_SECTION, type Livery, TINCTURE_HEX } from '../heraldry/arms';
import { blazonOf } from '../heraldry/blazon';
import { layoutArms } from '../heraldry/layout';
import { boonCategory } from '../sim/loadout';

export type ShieldSize = 'tiny' | 'mini' | 'menu' | 'panel' | 'large';

export interface ShieldOptions {
  size: ShieldSize;
  label?: string;
  glint?: boolean;
  titles?: boolean;
}

export const SHIELD_WIDTH: Record<ShieldSize, number> = { tiny: 31, mini: 35, menu: 96, panel: 124, large: 168 };

const GILT = '#e2b33c';
const MEDAL_DISC = 'M20 23.6C27.4 23.5 33.1 29.4 33 36.8C32.9 44.1 27.2 49.8 19.9 49.7C12.7 49.6 6.9 43.9 7 36.6C7.1 29.3 12.8 23.7 20 23.6Z';
const MEDAL_RIBBON = 'M11.2 1.4C17 1 23 1 28.8 1.4C29 8.4 29 15.2 28.6 22.2C25.6 20.4 22.8 18.6 20 16.6C17.2 18.6 14.4 20.4 11.4 22.2C11 15.2 11 8.4 11.2 1.4Z';
const MEDAL_STRIPE = 'M18 1.2C19.4 1.1 20.6 1.1 22 1.2C22.1 6.8 22.1 12.2 21.9 17.8C21.2 17.4 20.6 16.9 20 16.6C19.4 16.9 18.8 17.4 18.1 17.8C17.9 12.2 17.9 6.8 18 1.2Z';
const MEDAL_RING = 'M20 15.4C22.4 15.4 23.6 17.6 23.4 19.8C23.3 21.7 22.3 23.6 20.1 23.8C17.6 23.9 16.4 21.8 16.6 19.6C16.7 17.4 17.9 15.4 20 15.4ZM20 17.4C19 17.4 18.6 18.6 18.6 19.7C18.6 20.7 19.1 21.9 20.1 21.8C21.1 21.8 21.5 20.6 21.4 19.6C21.4 18.5 20.9 17.4 20 17.4Z';

const hex = (t: Tincture) => `#${TINCTURE_HEX[t].toString(16).padStart(6, '0')}`;
const num = (v: number) => String(Math.round(v * 100) / 100);

export function escapeSvgText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export const ARMS_SPRITE = `<svg xmlns="http://www.w3.org/2000/svg" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true" focusable="false"><defs>
<clipPath id="arms-clip" clipPathUnits="userSpaceOnUse"><path d="${SHIELD_PATH}"/></clipPath>
<radialGradient id="arms-shade" cx=".3" cy=".16" r="1" fx=".24" fy=".1"><stop offset="0" stop-color="#fff8e6" stop-opacity=".3"/><stop offset=".38" stop-color="#fff8e6" stop-opacity="0"/><stop offset=".74" stop-color="#1c120c" stop-opacity=".1"/><stop offset="1" stop-color="#1c120c" stop-opacity=".38"/></radialGradient>
<linearGradient id="arms-glint" x1="0" y1="0" x2="1" y2=".42"><stop offset=".36" stop-color="#fffbe8" stop-opacity="0"/><stop offset=".5" stop-color="#fffbe8" stop-opacity=".62"/><stop offset=".64" stop-color="#fffbe8" stop-opacity="0"/></linearGradient>
<filter id="arms-grain" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".5 .38" numOctaves="2" seed="11" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .14 0 0 0 0 .09 0 0 0 0 .05 1.5 0 0 0 -.56"/></filter>
<clipPath id="medal-dexter" clipPathUnits="userSpaceOnUse"><path d="M-1 -1L20.2 -1C19.8 18 20.5 36 20.1 53L-1 53Z"/></clipPath>
<clipPath id="medal-sinister" clipPathUnits="userSpaceOnUse"><path d="M41 -1L20.2 -1C19.8 18 20.5 36 20.1 53L41 53Z"/></clipPath>
</defs>${Object.entries(CHARGE_PATHS)
  .map(([kind, d]) => `<symbol id="c-${kind}" viewBox="0 0 100 100"><path fill-rule="evenodd" d="${d}"/></symbol>`)
  .join('')}${Object.entries(EMBLEM_PATHS)
  .map(([emblem, d]) => `<symbol id="m-${emblem}" viewBox="0 0 40 40"><path fill-rule="evenodd" d="${d}"/></symbol>`)
  .join('')}</svg>`;

export function shieldSvg(arms: Arms, opts: ShieldOptions): string {
  const layout = layoutArms(arms, 'shield');
  const tiny = opts.size === 'tiny';
  const titles = (opts.titles ?? true) && !tiny;
  const rich = opts.size === 'panel' || opts.size === 'large';
  const chargeStroke = tiny ? 2.6 : 3.6;
  const label = opts.label ?? defaultLabel(arms, blazonOf(arms, layout));
  const width = SHIELD_WIDTH[opts.size];

  const regions = layout.regions.map((r, i) => `<path d="${r.d}" fill="${hex(r.tincture)}"${i === layout.regions.length - 1 && arms.chief ? ' data-region="chief"' : ''}/>`).join('');
  const charges = layout.charges
    .map((c) => {
      const half = c.size / 2;
      const name = c.boonId && BOONS[c.boonId] ? BOONS[c.boonId].name : null;
      const title = titles && name ? `<title>${escapeSvgText(name)}</title>` : '';
      const boon = c.boonId ? ` data-boon="${escapeSvgText(c.boonId)}"` : '';
      return `<use href="#c-${c.kind}" x="${num(c.cx - half)}" y="${num(c.cy - half)}" width="${num(c.size)}" height="${num(c.size)}" transform="rotate(${num(c.rotate)} ${num(c.cx)} ${num(c.cy)})" fill="${hex(c.tincture)}" stroke="${INK}" stroke-width="${chargeStroke}" stroke-linejoin="round" stroke-linecap="round" fill-rule="evenodd"${boon}>${title}</use>`;
    })
    .join('');
  const line = (d: string, kind: string) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round" data-line="${kind}"/>`;
  const lines = layout.lines.map((d) => line(d, 'division')).join('') + (layout.chiefLine ? line(layout.chiefLine, 'chief') : '');
  const finish = `<rect width="100" height="116" fill="url(#arms-shade)"/>${rich ? '<rect width="100" height="116" filter="url(#arms-grain)" opacity=".32"/>' : ''}${opts.glint ? '<rect class="arms__glint" width="100" height="116" fill="url(#arms-glint)"/>' : ''}`;
  const rims = `<path d="${SHIELD_PATH}" fill="none" stroke="${GILT}" stroke-width="${tiny ? 4 : 5.5}" opacity=".75"/><path d="${SHIELD_PATH}" fill="none" stroke="${INK}" stroke-width="${tiny ? 2.4 : 3}" stroke-linejoin="round"/>`;

  return `<svg class="arms arms--${opts.size}" viewBox="0 0 100 116" width="${width}" height="${num(width * 1.16)}" role="img" aria-label="${escapeSvgText(label)}"><g clip-path="url(#arms-clip)">${regions}${charges}${lines}${finish}</g>${rims}</svg>`;
}

function defaultLabel(arms: Arms, blazon: string): string {
  const ids = [...arms.sections.flatMap((s) => s.charges), ...(arms.chief?.charges ?? [])].map((c) => c.boonId).filter((id): id is string => !!id);
  const names = [...new Set([...ids, ...arms.hidden])].filter((id) => BOONS[id]).map((id) => BOONS[id].name);
  return `Your arms: ${blazon}.${names.length ? ` Boons: ${names.join(', ')}.` : ''}`;
}

export function panelArms(arms: Arms, medals: string): { shield: string; medals: string } {
  let stops = 0;
  const stop = () => `tabindex="${stops++ === 0 ? 0 : -1}" aria-describedby="boon-keys"`;
  const shield = shieldSvg(arms, { size: 'panel', titles: false })
    .replace('role="img"', 'role="group"')
    .replace(/ data-boon="([^"]+)"/g, (_, id: string) => ` ${stop()} role="img" aria-label="${escapeSvgText(BOONS[id] ? `${BOONS[id].name}: ${BOONS[id].description}` : id)}" data-boon="${id}"`);
  return { shield, medals: medals.replaceAll('<svg class="medal"', () => `<svg class="medal" ${stop()}`) };
}

const ROVING_STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

export function rovingTarget(key: string, index: number, count: number): number | null {
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  const step = ROVING_STEPS[key];
  return step === undefined ? null : Math.max(0, Math.min(count - 1, index + step));
}

export function medalsSvg(honours: readonly HonourKind[], livery: Livery | null): string {
  const colour = hex(livery?.colour ?? 'azure');
  const metal = hex(livery?.metal ?? 'or');
  return honours
    .map((kind) => {
      const h = HONOURS[kind];
      const text = escapeSvgText(`${h.name}: ${h.rule}`);
      const emblem = (fill: string, side: string) =>
        `<use href="#m-${h.emblem}" x="10.4" y="27.2" width="19.2" height="19.2" fill="${fill}" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round" clip-path="url(#medal-${side})"/>`;
      return `<svg class="medal" viewBox="0 0 40 52" data-honour="${kind}" role="img" aria-label="${text}"><title>${text}</title><path d="${MEDAL_RIBBON}" fill="${colour}" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/><path d="${MEDAL_STRIPE}" fill="${metal}"/><path d="${MEDAL_RING}" fill="${metal}" fill-rule="evenodd" stroke="${INK}" stroke-width=".9"/><path d="${MEDAL_DISC}" fill="${metal}"/><path d="${MEDAL_DISC}" fill="${colour}" clip-path="url(#medal-dexter)"/>${emblem(metal, 'dexter')}${emblem(colour, 'sinister')}<path d="${MEDAL_DISC}" fill="none" stroke="${GILT}" stroke-width="2.2"/><path d="${MEDAL_DISC}" fill="none" stroke="${INK}" stroke-width="1.3"/></svg>`;
    })
    .join('');
}

export function chargeGlyph(boonId: string): string {
  const boon = BOONS[boonId];
  const category = boon ? boonCategory(boon) : null;
  const [field, charge, kind] = category
    ? [CATEGORY_ARMS[category].field, CATEGORY_ARMS[category].charge, CATEGORY_ARMS[category].kind]
    : boon
      ? (['gules', 'argent', boon.charge] as const)
      : ([KINGS_SECTION.tincture, KINGS_SECTION.charges[0].tincture, KINGS_SECTION.charges[0].kind] as const);
  return `<svg class="glyph" viewBox="0 0 100 116" width="24" height="28" aria-hidden="true" focusable="false"><path d="${SHIELD_PATH}" fill="${hex(field)}"/><use href="#c-${kind}" x="10" y="8" width="80" height="80" fill="${hex(charge)}" stroke="${INK}" stroke-width="6.5" stroke-linejoin="round" stroke-linecap="round" fill-rule="evenodd"/><path d="${SHIELD_PATH}" fill="none" stroke="${INK}" stroke-width="6.5" stroke-linejoin="round"/></svg>`;
}
