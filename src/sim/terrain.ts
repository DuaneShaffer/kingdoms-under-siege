import type { LevelSpec } from '../data/types';
import { distance, distanceToPolyline, seededRandom, toVec2, type Vec2 } from './math';
import type { Route } from './route';

export type ObstacleKind = 'pine' | 'oak' | 'rock';

export interface Obstacle extends Vec2 {
  kind: ObstacleKind;
  radius: number;
  scale: number;
  rotation: number;
}

export interface River {
  points: Vec2[];
  width: number;
}

const OBSTACLE_RADIUS: Record<ObstacleKind, number> = { pine: 0.4, oak: 0.5, rock: 0.4 };

export function riversOf(level: LevelSpec): River[] {
  return (level.rivers ?? []).map((r) => ({ points: r.points.map(toVec2), width: r.width }));
}

export function distanceToRiver(river: River, p: Vec2): number {
  return distanceToPolyline(p, river.points);
}

export function generateObstacles(level: LevelSpec, routes: Route[], rivers: River[]): Obstacle[] {
  const random = seededRandom(level.decorSeed);
  const obstacles: Obstacle[] = [];
  const castle = toVec2(level.castle);
  const roadClearance = level.roadWidth / 2 + 0.9;

  const place = (kind: ObstacleKind, count: number) => {
    let placed = 0;
    for (let attempt = 0; attempt < count * 40 && placed < count; attempt++) {
      const scale = 0.8 + random() * 0.5;
      const radius = OBSTACLE_RADIUS[kind] * scale;
      const x = (random() * 2 - 1) * (level.halfWidth - 0.5);
      const z = (random() * 2 - 1) * (level.halfDepth - 0.5);
      const p = { x, z };
      if (routes.some((r) => r.distanceTo(p) < roadClearance + radius)) continue;
      if (rivers.some((r) => distanceToRiver(r, p) < r.width / 2 + radius + 0.3)) continue;
      if (distance(p, castle) < 2.6) continue;
      if (obstacles.some((o) => distance(o, p) < o.radius + radius + 0.35)) continue;
      obstacles.push({ x, z, kind, radius, scale, rotation: random() * Math.PI * 2 });
      placed++;
    }
  };

  place('rock', level.rockCount);
  const pines = Math.round(level.treeCount * 0.6);
  place('pine', pines);
  place('oak', level.treeCount - pines);
  return obstacles;
}
