import { describe, expect, it } from 'vitest';
import { armsOf } from './arms';
import { blazonOf } from './blazon';

const cases: [string[], string][] = [
  [[], 'Azure, a mullet Or'],
  [['fletchers', 'keen-eyes', 'quick-hands', 'masons'], 'Azure, three arrows Or, on a chief Gules a tower Argent'],
  [['bitter-cold'], 'Argent, a snowflake Azure'],
  [['black-powder', 'wide-blast'], 'Sable, two grenades Or'],
  [['fletchers', 'black-powder'], 'Per pale Azure and Sable, dexter an arrow, sinister a grenade, all Or'],
  [['fletchers', 'keen-eyes', 'bitter-cold'], 'Per pale Azure and Argent, dexter two arrows Or, sinister a snowflake Azure'],
  [['fletchers', 'keen-eyes', 'quick-hands', 'black-powder'], 'Per pale Azure and Sable, dexter three arrows in pale, sinister a grenade, all Or'],
  [
    ['fletchers', 'black-powder', 'bitter-cold'],
    'Quarterly: first, Azure, an arrow Or; second, Sable, a grenade Or; third, Argent, a snowflake Azure; fourth, Azure, a mullet Or',
  ],
  [['war-chest'], 'Azure, a mullet Or, on a chief Gules a key Argent'],
  [['bounty', 'masons'], 'Azure, a mullet Or, on a chief Gules a tower Argent and a plate'],
  [['walls', 'walls'], 'Azure, a mullet Or, on a chief Gules two portcullises Argent'],
  [['rallying-cry', 'masons'], 'Gules, a pennon Or, on a chief Azure a tower Argent'],
  [
    ['fletchers', 'black-powder', 'bitter-cold', 'rallying-cry', 'masons'],
    'Quarterly: first, Azure, an arrow Or; second, Sable, a grenade Or; third, Argent, a snowflake Azure; fourth, Gules, a pennon Or; on a chief Or a tower Sable',
  ],
  [
    ['fletchers', 'keen-eyes', 'quick-hands', 'black-powder', 'masons', 'war-chest', 'tax', 'walls'],
    'Per pale Azure and Sable, dexter three arrows in pale, sinister a grenade, all Or, on a chief Gules a tower and a key Argent',
  ],
  [['shatter', 'tarred-arrows', 'ransom'], 'Per pale Sable and Azure, dexter a grenade, sinister an arrow, all Or, on a chief Gules a fetterlock Argent'],
];

describe('blazon', () => {
  it.each(cases)('blazons %j', (boons, expected) => {
    expect(blazonOf(armsOf(boons))).toBe(expected);
  });

  it('holds back what will not fit on the shield', () => {
    expect(armsOf(['fletchers', 'keen-eyes', 'quick-hands', 'black-powder', 'masons', 'war-chest', 'tax', 'walls']).hidden).toEqual(['tax', 'walls']);
  });

  it('names compound charges and plurals', () => {
    expect(blazonOf(armsOf(['heavy-volley']))).toBe('Azure, a mullet Or, on a chief Gules a sheaf of arrows Argent');
    expect(blazonOf(armsOf(['long-shadows', 'deep-winter', 'second-quiver']))).toBe(
      'Azure, a mullet Or, on a chief Gules a sun in splendour, an estoile and a quiver of arrows Argent',
    );
    expect(blazonOf(armsOf(['walls', 'walls', 'walls']))).toBe('Azure, a mullet Or, on a chief Gules three portcullises Argent');
    expect(blazonOf(armsOf(['bounty']))).toBe('Azure, a mullet Or, on a chief Gules a plate');
  });

  it('names a roundel on a gold chief by its own tincture', () => {
    expect(blazonOf(armsOf(['fletchers', 'black-powder', 'bitter-cold', 'rallying-cry', 'bounty']))).toMatch(/; on a chief Or a pellet$/);
  });
});
