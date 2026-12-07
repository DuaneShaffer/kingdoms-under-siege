import { describe, expect, it } from 'vitest';
import { BOON_IDS, BOONS } from '../data/boons';
import { HONOURS } from '../data/honours';
import { CHARGE_PATHS, EMBLEM_PATHS } from '../heraldry/art';
import { armsOf, liveryOf } from '../heraldry/arms';
import { blazonOf } from '../heraldry/blazon';
import { ARMS_SPRITE, chargeGlyph, medalsSvg, panelArms, rovingTarget, shieldSvg } from './shield';

const PATH_DATA = /^M[\d\s.,MCSQLZHVAcsqlzhva-]+$/;
const uses = (svg: string) => [...svg.matchAll(/<use href="#c-([a-z]+)"[^>]*?(?: data-boon="([^"]+)")?>/g)];
const count = (svg: string, needle: string) => svg.split(needle).length - 1;

describe('shield svg', () => {
  const boons = ['fletchers', 'keen-eyes', 'quick-hands', 'masons'];
  const arms = armsOf(boons);

  it('is an image labelled with its blazon and boons', () => {
    const svg = shieldSvg(arms, { size: 'panel' });
    expect(svg).toContain('role="img"');
    expect(svg).toContain(`aria-label="Your arms: ${blazonOf(arms)}. Boons: Fletchers' Guild, Keen Eyes, Quick Hands, Master Masons."`);
    expect(shieldSvg(armsOf([]), { size: 'menu' })).toContain('aria-label="Your arms: Azure, a mullet Or."');
    expect(shieldSvg(arms, { size: 'large', label: 'Your arms from <Amber>' })).toContain('aria-label="Your arms from &lt;Amber&gt;"');
  });

  it('draws one charge per visible boon, tagged with its boon', () => {
    const crowded = armsOf(['fletchers', 'keen-eyes', 'quick-hands', 'black-powder', 'masons', 'war-chest', 'tax', 'walls']);
    const drawn = uses(shieldSvg(crowded, { size: 'panel' }));
    expect(drawn.map((m) => m[2])).toEqual(['fletchers', 'keen-eyes', 'quick-hands', 'black-powder', 'masons', 'war-chest']);
    expect(drawn.map((m) => m[1])).toEqual(['arrow', 'arrow', 'arrow', 'grenade', 'tower', 'key']);
  });

  it('gives the same string for the same arms', () => {
    expect(shieldSvg(armsOf([...boons]), { size: 'panel', glint: true })).toBe(shieldSvg(arms, { size: 'panel', glint: true }));
  });

  it('draws two charges of one group with different hands', () => {
    const transforms = [...shieldSvg(armsOf(['walls', 'walls']), { size: 'panel' }).matchAll(/transform="([^"]+)"/g)].map((m) => m[1]);
    expect(transforms).toHaveLength(3);
    expect(new Set(transforms).size).toBe(3);
  });

  it('paints a chief only when the arms have one', () => {
    expect(shieldSvg(arms, { size: 'panel' })).toContain('data-region="chief"');
    expect(shieldSvg(armsOf(['fletchers']), { size: 'panel' })).not.toContain('data-region="chief"');
    expect(count(shieldSvg(arms, { size: 'panel' }), 'data-line="chief"')).toBe(1);
  });

  it('draws the partition lines', () => {
    expect(count(shieldSvg(armsOf(['fletchers']), { size: 'panel' }), 'data-line="division"')).toBe(0);
    expect(count(shieldSvg(armsOf(['fletchers', 'black-powder']), { size: 'panel' }), 'data-line="division"')).toBe(1);
    expect(count(shieldSvg(armsOf(['fletchers', 'black-powder', 'bitter-cold']), { size: 'panel' }), 'data-line="division"')).toBe(2);
  });

  it('keeps the tiny shield plain', () => {
    const tiny = shieldSvg(arms, { size: 'tiny' });
    expect(tiny).not.toContain('<title>');
    expect(tiny).not.toContain('arms-grain');
    expect(tiny).toContain('stroke-width="2.6"');
    expect(shieldSvg(arms, { size: 'panel' })).toContain('<title>Master Masons</title>');
    expect(shieldSvg(arms, { size: 'panel', titles: false })).not.toContain('<title>');
    expect(shieldSvg(arms, { size: 'large' })).toContain('arms-grain');
    expect(shieldSvg(arms, { size: 'mini' })).not.toContain('arms-grain');
  });

  it('adds the glint only when asked', () => {
    expect(shieldSvg(arms, { size: 'panel', glint: true })).toContain('arms__glint');
    expect(shieldSvg(arms, { size: 'panel' })).not.toContain('arms__glint');
  });
});

describe('medals', () => {
  it('hangs one medal per Honour, titled with its rule', () => {
    const arms = armsOf(['fletchers', 'keen-eyes', 'quick-hands', 'black-powder', 'wide-blast', 'skyward']);
    const svg = medalsSvg(arms.honours, liveryOf(arms));
    expect(count(svg, '<svg class="medal"')).toBe(2);
    expect(svg).toContain('data-honour="marksman"');
    expect(svg).toContain(`<title>${HONOURS.sapper.name}: ${HONOURS.sapper.rule}</title>`);
    expect(svg).toContain('href="#m-pheon"');
    expect(medalsSvg([], null)).toBe('');
  });

  it('counterchanges the emblem across the livery and falls back to Azure and Or', () => {
    const svg = medalsSvg(['steward'], null);
    expect(count(svg, 'href="#m-staff"')).toBe(2);
    expect(svg).toContain('clip-path="url(#medal-dexter)"');
    expect(svg).toContain('clip-path="url(#medal-sinister)"');
    expect(svg).toContain('#2e5aa8');
    expect(svg).toContain('#e0b03c');
  });
});

describe('charge glyphs', () => {
  it('shows a field boon on its category and a chief boon on Gules', () => {
    expect(chargeGlyph('bitter-cold')).toContain('href="#c-snowflake"');
    expect(chargeGlyph('bitter-cold')).toContain('fill="#f0ebdf"');
    expect(chargeGlyph('ransom')).toContain('href="#c-fetterlock"');
    expect(chargeGlyph('ransom')).toContain('fill="#c23b2f"');
    expect(chargeGlyph('unknown')).toContain('href="#c-mullet"');
    for (const id of BOON_IDS) expect(chargeGlyph(id)).toContain(`href="#c-${BOONS[id].charge}"`);
  });
});

describe('arms sprite', () => {
  it('holds a well-formed symbol for every charge and emblem', () => {
    for (const [kind, d] of Object.entries(CHARGE_PATHS)) {
      expect(d, kind).toMatch(PATH_DATA);
      expect(ARMS_SPRITE).toContain(`<symbol id="c-${kind}" viewBox="0 0 100 100">`);
    }
    for (const [emblem, d] of Object.entries(EMBLEM_PATHS)) {
      expect(d, emblem).toMatch(PATH_DATA);
      expect(ARMS_SPRITE).toContain(`<symbol id="m-${emblem}" viewBox="0 0 40 40">`);
    }
    for (const id of ['arms-clip', 'arms-shade', 'arms-glint', 'arms-grain', 'medal-dexter', 'medal-sinister']) expect(ARMS_SPRITE).toContain(`id="${id}"`);
    expect(ARMS_SPRITE).not.toContain('display:none');
  });
});

describe('the arms panel', () => {
  it('panel arms are a single tab stop', () => {
    const { shield, medals } = panelArms(armsOf(['fletchers', 'keen-eyes', 'quick-hands', 'masons']), medalsSvg(['marksman'], null));
    const both = shield + medals;
    expect(count(both, 'tabindex="0"')).toBe(1);
    expect(count(both, 'tabindex="-1"')).toBe(4);
    expect(count(both, 'aria-describedby="boon-keys"')).toBe(5);
    expect(shield.indexOf('tabindex="0"')).toBeGreaterThan(-1);
    expect(shield).toContain('role="group"');
    expect(shield).toContain(`aria-label="${BOONS.masons.name}: ${BOONS.masons.description}"`);
    expect(medals).toContain('<svg class="medal" tabindex="-1"');
  });

  it('starts on the first medal when the shield bears no boon', () => {
    const { shield, medals } = panelArms(armsOf([]), medalsSvg(['marksman', 'sapper'], null));
    expect(shield).not.toContain('tabindex');
    expect(count(medals, 'tabindex="0"')).toBe(1);
    expect(medals.indexOf('tabindex="0"')).toBeLessThan(medals.indexOf('tabindex="-1"'));
  });

  it('arrow keys rove and clamp', () => {
    expect(rovingTarget('ArrowRight', 0, 5)).toBe(1);
    expect(rovingTarget('ArrowDown', 1, 5)).toBe(2);
    expect(rovingTarget('ArrowRight', 4, 5)).toBe(4);
    expect(rovingTarget('ArrowLeft', 0, 5)).toBe(0);
    expect(rovingTarget('ArrowUp', 3, 5)).toBe(2);
    expect(rovingTarget('Home', 3, 5)).toBe(0);
    expect(rovingTarget('End', 0, 5)).toBe(4);
    expect(rovingTarget('Tab', 0, 5)).toBeNull();
    expect(rovingTarget('Escape', 2, 5)).toBeNull();
  });
});
