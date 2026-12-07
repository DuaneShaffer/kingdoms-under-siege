import { describe, expect, it } from 'vitest';
import { LAST_STAND } from './data/keep';
import { lastStandRule, lastStandShort, standBanner, standSpent, standWarning } from './keepSpeech';

describe('keep speech', () => {
  it('states the Last Stand rule from its constants', () => {
    for (const line of [lastStandRule(), lastStandShort(), standWarning()]) expect(line).toContain(`${LAST_STAND.lives} lives`);
    expect(lastStandRule()).toContain(`within ${LAST_STAND.radius} paces`);
    expect(lastStandRule()).not.toContain(String(LAST_STAND.damage));
    expect(standSpent()).toMatch(/already sallied/);
  });

  it('the Last Stand banner says what the sally struck', () => {
    expect(standBanner(3)).toBe('The garrison sallies and strikes 3 enemies.');
    expect(standBanner(1)).toBe('The garrison sallies and strikes 1 enemy.');
    expect(standBanner(0)).toBe(`The garrison sallies but finds no enemy within ${LAST_STAND.radius} paces.`);
  });
});
