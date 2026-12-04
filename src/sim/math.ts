export interface Vec2 {
  x: number;
  z: number;
}

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const abx = b.x - a.x;
  const abz = b.z - a.z;
  const lengthSq = abx * abx + abz * abz;
  if (lengthSq === 0) return distance(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.z - a.z) * abz) / lengthSq));
  return Math.hypot(p.x - (a.x + abx * t), p.z - (a.z + abz * t));
}

export function distanceToPolyline(p: Vec2, points: Vec2[]): number {
  let best = Infinity;
  for (let i = 0; i < points.length - 1; i++) best = Math.min(best, distanceToSegment(p, points[i], points[i + 1]));
  return best;
}

export function toVec2([x, z]: [number, number]): Vec2 {
  return { x, z };
}

export function headingOf(dx: number, dz: number): number {
  return Math.atan2(dx, dz);
}

export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
