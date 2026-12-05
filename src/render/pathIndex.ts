import type { Vec2 } from '../sim/math';

export type PathKind = 'route' | 'river';

export interface PathLine {
  points: readonly Vec2[];
  pad: number;
  kind: PathKind;
}

export interface PathIndex {
  readonly cap: number;
  distance(x: number, z: number, kind?: PathKind): number;
}

const STRIDE = 6;
const KIND_CODE: Record<PathKind, number> = { route: 0, river: 1 };

export function createPathIndex(lines: readonly PathLine[], cap: number, cell = 2): PathIndex {
  const segments: number[] = [];
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const line of lines) {
    const reach = cap + line.pad;
    for (let i = 0; i < line.points.length - 1; i++) {
      const a = line.points[i];
      const b = line.points[i + 1];
      segments.push(a.x, a.z, b.x, b.z, line.pad, KIND_CODE[line.kind]);
      minX = Math.min(minX, a.x - reach, b.x - reach);
      minZ = Math.min(minZ, a.z - reach, b.z - reach);
      maxX = Math.max(maxX, a.x + reach, b.x + reach);
      maxZ = Math.max(maxZ, a.z + reach, b.z + reach);
    }
  }
  const count = segments.length / STRIDE;
  if (count === 0) return { cap, distance: () => cap };

  const data = Float64Array.from(segments);
  const columns = Math.max(1, Math.ceil((maxX - minX) / cell));
  const rows = Math.max(1, Math.ceil((maxZ - minZ) / cell));
  const columnOf = (x: number) => Math.min(columns - 1, Math.max(0, Math.floor((x - minX) / cell)));
  const rowOf = (z: number) => Math.min(rows - 1, Math.max(0, Math.floor((z - minZ) / cell)));

  const buckets: number[][] = Array.from({ length: columns * rows }, () => []);
  for (let s = 0; s < count; s++) {
    const o = s * STRIDE;
    const reach = cap + data[o + 4];
    const c0 = columnOf(Math.min(data[o], data[o + 2]) - reach);
    const c1 = columnOf(Math.max(data[o], data[o + 2]) + reach);
    const r0 = rowOf(Math.min(data[o + 1], data[o + 3]) - reach);
    const r1 = rowOf(Math.max(data[o + 1], data[o + 3]) + reach);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) buckets[r * columns + c].push(s);
  }
  const starts = new Uint32Array(buckets.length + 1);
  buckets.forEach((bucket, i) => (starts[i + 1] = starts[i] + bucket.length));
  const members = new Uint32Array(starts[buckets.length]);
  buckets.forEach((bucket, i) => members.set(bucket, starts[i]));

  return {
    cap,
    distance(x, z, kind) {
      if (x < minX || x > maxX || z < minZ || z > maxZ) return cap;
      const wanted = kind === undefined ? -1 : KIND_CODE[kind];
      const bucket = rowOf(z) * columns + columnOf(x);
      let best = cap;
      for (let m = starts[bucket]; m < starts[bucket + 1]; m++) {
        const o = members[m] * STRIDE;
        if (wanted >= 0 && data[o + 5] !== wanted) continue;
        const d = segmentDistance(x, z, data[o], data[o + 1], data[o + 2], data[o + 3]) - data[o + 4];
        if (d < best) best = d;
      }
      return best;
    },
  };
}

function segmentDistance(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lengthSq = abx * abx + abz * abz;
  if (lengthSq === 0) return Math.hypot(x - ax, z - az);
  const t = Math.max(0, Math.min(1, ((x - ax) * abx + (z - az) * abz) / lengthSq));
  return Math.hypot(x - (ax + abx * t), z - (az + abz * t));
}
