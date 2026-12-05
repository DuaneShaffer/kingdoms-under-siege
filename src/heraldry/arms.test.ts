import { describe, expect, it } from 'vitest';
import { BOON_IDS, BOONS } from '../data/boons';
import { boonCategory } from '../sim/loadout';
import { type Arms, armsOf, CHARGE_CAP, CHIEF_CAP, KINGS_SECTION, liveryOf } from './arms';

const chargesOf = (arms: Arms) => [...arms.sections.flatMap((s) => s.charges), ...(arms.chief?.charges ?? [])];
const chiefBoons = BOON_IDS.filter((id) => !boonCategory(BOONS[id]));

describe('arms', () => {
  it('divides the field by how many categories are held', () => {
    expect(armsOf([]).division).toBe('plain');
    expect(armsOf(['masons']).division).toBe('plain');
    expect(armsOf(['fletchers', 'keen-eyes']).division).toBe('plain');
    expect(armsOf(['fletchers', 'bitter-cold']).division).toBe('perPale');
    expect(armsOf(['fletchers', 'bitter-cold', 'skyward']).division).toBe('quarterly');
    expect(armsOf(['fletchers', 'bitter-cold', 'skyward', 'gleaners']).division).toBe('quarterly');
  });

  it('puts the first category acquired on the dexter side and keeps it there', () => {
    const run = ['bitter-cold', 'fletchers', 'keen-eyes', 'quick-hands', 'lingering-chill', 'black-powder'];
    for (let n = 2; n <= run.length; n++) {
      const arms = armsOf(run.slice(0, n));
      expect(arms.sections[0].category).toBe('frost');
      expect(arms.sections[1].category).toBe('arrow');
    }
  });

  it('gives the fourth quarter to the King when three categories are held', () => {
    const arms = armsOf(['fletchers', 'black-powder', 'bitter-cold']);
    expect(arms.sections).toHaveLength(4);
    expect(arms.sections[3]).toEqual(KINGS_SECTION);
    expect(arms.sections[3]).not.toBe(KINGS_SECTION);
    expect(armsOf([]).sections).toEqual([KINGS_SECTION]);
  });

  it('shows at most six charges, three in the chief, and keeps one in the chief when the field is full', () => {
    const many = [...BOON_IDS, ...BOON_IDS];
    for (let n = 0; n <= many.length; n++) {
      const arms = armsOf(many.slice(0, n));
      const shown = chargesOf(arms).filter((c) => c.boonId);
      expect(shown.length).toBeLessThanOrEqual(CHARGE_CAP);
      expect(arms.chief?.charges.length ?? 0).toBeLessThanOrEqual(CHIEF_CAP);
      expect(shown.length + arms.hidden.length).toBe(n);
    }
    const crowded = armsOf(['fletchers', 'keen-eyes', 'quick-hands', 'black-powder', 'wide-blast', 'skyward', 'bitter-cold', 'masons', 'war-chest']);
    expect(crowded.chief?.charges).toHaveLength(1);
    expect(crowded.chief?.charges[0].boonId).toBe('masons');
  });

  it('trims the biggest stack first, newest boon first', () => {
    const arms = armsOf(['fletchers', 'keen-eyes', 'quick-hands', 'fletchers', 'black-powder', 'wide-blast', 'skyward', 'masons']);
    const kinds = chargesOf(arms).map((c) => c.kind);
    expect(kinds.filter((k) => k === 'arrow')).toHaveLength(3);
    expect(kinds.filter((k) => k === 'grenade')).toHaveLength(2);
    expect(kinds.filter((k) => k === 'tower')).toHaveLength(1);
    expect(arms.hidden).toEqual(['fletchers', 'skyward']);
  });

  it('keeps every category on the shield however many boons are held', () => {
    const arms = armsOf(['fletchers', 'keen-eyes', 'quick-hands', 'tarred-arrows', 'black-powder', 'bitter-cold', 'rallying-cry', 'masons', 'bounty']);
    expect(arms.sections.map((s) => s.category)).toEqual(['arrow', 'siege', 'frost', 'support']);
    expect(arms.sections.every((s) => s.charges.length > 0)).toBe(true);
  });

  it('picks a chief tincture that clashes with no part of the field', () => {
    const runs = [
      ['masons'],
      ['rallying-cry', 'masons'],
      ['fletchers', 'black-powder', 'masons'],
      ['fletchers', 'black-powder', 'bitter-cold', 'rallying-cry', 'masons'],
      ['rallying-cry', 'black-powder', 'tax'],
    ];
    for (const run of runs) {
      const arms = armsOf(run);
      expect(arms.sections.map((s) => s.tincture)).not.toContain(arms.chief!.tincture);
      for (const c of arms.chief!.charges) expect(c.tincture).toBe(arms.chief!.tincture === 'or' ? 'sable' : 'argent');
    }
    expect(armsOf(['fletchers']).chief).toBeNull();
  });

  it('counts every chief boon as a charge of its own', () => {
    for (const id of chiefBoons) expect(armsOf([id]).chief?.charges[0]).toMatchObject({ kind: BOONS[id].charge, boonId: id });
  });

  it('skips boons it does not know', () => {
    expect(armsOf(['nonsense', 'fletchers', 'also-nonsense'])).toEqual(armsOf(['fletchers']));
  });

  it('lists the Honours held', () => {
    expect(armsOf(['fletchers', 'keen-eyes', 'quick-hands', 'bitter-cold']).honours).toEqual(['marksman']);
    expect(armsOf(['fletchers', 'keen-eyes']).honours).toEqual([]);
  });

  it('dresses the towers in the livery of the first category', () => {
    expect(liveryOf(armsOf(['fletchers']))).toEqual({ colour: 'azure', metal: 'or', chief: null });
    expect(liveryOf(armsOf(['skyward']))).toEqual({ colour: 'sable', metal: 'or', chief: null });
    expect(liveryOf(armsOf(['bitter-cold']))).toEqual({ colour: 'azure', metal: 'argent', chief: null });
    expect(liveryOf(armsOf(['gleaners', 'masons']))).toEqual({ colour: 'gules', metal: 'or', chief: 'azure' });
    expect(liveryOf(armsOf(['bitter-cold', 'fletchers']))?.metal).toBe('argent');
    expect(liveryOf(armsOf([]))).toBeNull();
    expect(liveryOf(armsOf(['masons', 'walls']))).toBeNull();
  });
});
