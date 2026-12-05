import { describe, expect, it, vi } from 'vitest';
import { LEVELS } from '../data/levels';
import { Game } from '../sim/game';
import { distanceToPolyline, seededRandom } from '../sim/math';
import { createPathIndex, type PathKind, type PathLine } from './pathIndex';

const CAP = 4;

function linesOf(game: Game): PathLine[] {
  return [
    ...game.routes.map((r) => ({ points: r.points, pad: 0, kind: 'route' as const })),
    ...game.rivers.map((r) => ({ points: r.points, pad: r.width / 2, kind: 'river' as const })),
  ];
}

function bruteForce(lines: readonly PathLine[], x: number, z: number, kind?: PathKind): number {
  let best = CAP;
  for (const line of lines) if (!kind || line.kind === kind) best = Math.min(best, distanceToPolyline({ x, z }, [...line.points]) - line.pad);
  return best;
}

function samplePoints(): [number, number][] {
  const points: [number, number][] = [];
  for (let i = 0; i <= 120; i++) for (let j = 0; j <= 120; j++) points.push([-45 + (i * 90) / 120, -45 + (j * 90) / 120]);
  const random = seededRandom(17);
  for (let k = 0; k < 2000; k++) points.push([(random() * 2 - 1) * 50, (random() * 2 - 1) * 50]);
  return points;
}

const level = (id: string) => LEVELS.find((l) => l.id === id)!;

describe('createPathIndex', () => {
  for (const spec of LEVELS) {
    it(`matches brute-force capped distance on ${spec.id}`, () => {
      const lines = linesOf(new Game(spec));
      const index = createPathIndex(lines, CAP);
      let worst = 0;
      for (const [x, z] of samplePoints()) worst = Math.max(worst, Math.abs(index.distance(x, z) - bruteForce(lines, x, z)));
      expect(worst).toBeLessThan(1e-9);
    });
  }

  it('kind filter returns route-only and river-only minima', () => {
    const game = new Game(level('riverbend'));
    expect(game.rivers.length).toBeGreaterThan(0);
    const lines = linesOf(game);
    const index = createPathIndex(lines, CAP);
    let routeHits = 0;
    let riverHits = 0;
    for (const [x, z] of samplePoints()) {
      const route = index.distance(x, z, 'route');
      const river = index.distance(x, z, 'river');
      expect(Math.abs(route - bruteForce(lines, x, z, 'route'))).toBeLessThan(1e-9);
      expect(Math.abs(river - bruteForce(lines, x, z, 'river'))).toBeLessThan(1e-9);
      expect(index.distance(x, z)).toBe(Math.min(route, river));
      if (route < CAP && route < river) routeHits++;
      if (river < CAP && river < route) riverHits++;
    }
    expect(routeHits).toBeGreaterThan(0);
    expect(riverHits).toBeGreaterThan(0);
  });

  it('returns cap far from paths and outside grid bounds', () => {
    const index = createPathIndex(linesOf(new Game(level('ashford'))), CAP);
    expect(index.cap).toBe(CAP);
    expect(index.distance(500, 500)).toBe(CAP);
    expect(index.distance(-45, -45)).toBe(CAP);
  });

  it('is negative on a river centreline', () => {
    const river = new Game(level('riverbend')).rivers[0];
    const index = createPathIndex([{ points: river.points, pad: river.width / 2, kind: 'river' }], CAP);
    const [a, b] = river.points;
    expect(index.distance((a.x + b.x) / 2, (a.z + b.z) / 2)).toBeCloseTo(-river.width / 2, 9);
  });

  it('empty line list returns cap', () => {
    const index = createPathIndex([], CAP);
    expect(index.distance(0, 0)).toBe(CAP);
    expect(index.distance(0, 0, 'river')).toBe(CAP);
  });

  it('PATH_QUERY_CAP covers every clearance', async () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    const { PATH_QUERY_CAP, PATH_CLEARANCES, roadClearance } = await import('./world');
    vi.unstubAllGlobals();
    const widest = Math.max(...LEVELS.map((l) => l.roadWidth));
    for (const clearance of [...Object.values(PATH_CLEARANCES), roadClearance(widest)]) expect(PATH_QUERY_CAP).toBeGreaterThanOrEqual(clearance);
  });
});
