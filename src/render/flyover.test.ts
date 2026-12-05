import { describe, expect, it } from 'vitest';
import { LEVELS } from '../data/levels';
import { Game } from '../sim/game';
import { FlightPath } from './flyover';

describe('FlightPath', () => {
  for (const level of LEVELS) {
    it(`sweeps ${level.id} from a gate to the castle end of the road`, () => {
      const game = new Game(level);
      const path = new FlightPath(game.routes);
      const out = { x: 0, z: 0 };
      const first = game.routes[0].start;
      const last = game.routes[game.routes.length - 1].end;
      expect(path.pointAt(0, out)).toEqual({ x: first.x, z: first.z });
      path.pointAt(path.duration, out);
      expect(out.x).toBeCloseTo(last.x);
      expect(out.z).toBeCloseTo(last.z);
      expect(path.duration).toBeGreaterThanOrEqual(3);
    });
  }

  it('visits every gate on a multi-gate field', () => {
    const level = LEVELS.find((l) => l.routes.length > 1)!;
    const game = new Game(level);
    const path = new FlightPath(game.routes);
    const out = { x: 0, z: 0 };
    const samples = Array.from({ length: 200 }, (_, i) => ({ ...path.pointAt((i / 199) * path.duration, out) }));
    for (const route of game.routes) {
      const nearest = Math.min(...samples.map((p) => Math.hypot(p.x - route.start.x, p.z - route.start.z)));
      expect(nearest).toBeLessThan(1);
    }
  });
});
