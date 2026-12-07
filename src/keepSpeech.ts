import { LAST_STAND } from './data/keep';

export function lastStandRule(): string {
  return `At ${LAST_STAND.lives} lives or fewer, the garrison sallies once per run and strikes everything within ${LAST_STAND.radius} paces of the castle.`;
}

export function lastStandShort(): string {
  return `The garrison sallies once at ${LAST_STAND.lives} lives or fewer.`;
}

export function standWarning(): string {
  return `The keep is burning. At ${LAST_STAND.lives} lives the garrison sallies.`;
}

export function standSpent(): string {
  return 'The garrison has already sallied this run.';
}

export function standBanner(struck: number): string {
  if (struck === 0) return `The garrison sallies but finds no enemy within ${LAST_STAND.radius} paces.`;
  return `The garrison sallies and strikes ${struck} ${struck === 1 ? 'enemy' : 'enemies'}.`;
}
