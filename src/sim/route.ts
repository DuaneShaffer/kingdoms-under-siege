import { distanceToPolyline, headingOf, type Vec2 } from './math';

const ARC_SEGMENTS = 10;

export class Route {
  readonly points: Vec2[];
  readonly cumulative: number[];
  readonly length: number;

  constructor(waypoints: Vec2[], cornerRadius: number) {
    if (waypoints.length < 2) throw new Error('A route needs at least two waypoints.');
    this.points = roundCorners(waypoints, cornerRadius);
    this.cumulative = [0];
    for (let i = 1; i < this.points.length; i++) {
      const a = this.points[i - 1];
      const b = this.points[i];
      this.cumulative.push(this.cumulative[i - 1] + Math.hypot(b.x - a.x, b.z - a.z));
    }
    this.length = this.cumulative[this.cumulative.length - 1];
  }

  pointAt(d: number): Vec2 {
    const i = this.segmentIndexAt(d);
    const a = this.points[i];
    const b = this.points[i + 1];
    const segmentLength = this.cumulative[i + 1] - this.cumulative[i];
    const t = segmentLength === 0 ? 0 : (clamp(d, 0, this.length) - this.cumulative[i]) / segmentLength;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
  }

  headingAt(d: number): number {
    const i = this.segmentIndexAt(d);
    const a = this.points[i];
    const b = this.points[i + 1];
    return headingOf(b.x - a.x, b.z - a.z);
  }

  offsetPointAt(d: number, lateral: number): Vec2 {
    const p = this.pointAt(d);
    if (lateral === 0) return p;
    const heading = this.headingAt(d);
    return { x: p.x + Math.cos(heading) * lateral, z: p.z - Math.sin(heading) * lateral };
  }

  get start(): Vec2 {
    return this.points[0];
  }

  get end(): Vec2 {
    return this.points[this.points.length - 1];
  }

  distanceTo(p: Vec2): number {
    return distanceToPolyline(p, this.points);
  }

  private segmentIndexAt(d: number): number {
    const target = clamp(d, 0, this.length);
    let lo = 0;
    let hi = this.cumulative.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.cumulative[mid] <= target) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }
}

function roundCorners(waypoints: Vec2[], radius: number): Vec2[] {
  const out: Vec2[] = [waypoints[0]];
  for (let i = 1; i < waypoints.length - 1; i++) {
    const prev = waypoints[i - 1];
    const corner = waypoints[i];
    const next = waypoints[i + 1];
    const toPrev = normalize(prev.x - corner.x, prev.z - corner.z);
    const toNext = normalize(next.x - corner.x, next.z - corner.z);
    const cos = clamp(toPrev.x * toNext.x + toPrev.z * toNext.z, -1, 1);
    const angle = Math.acos(cos);
    if (angle > Math.PI - 1e-3 || radius <= 0) {
      out.push(corner);
      continue;
    }

    const maxTangent = Math.min(
      Math.hypot(prev.x - corner.x, prev.z - corner.z),
      Math.hypot(next.x - corner.x, next.z - corner.z),
    ) / 2;
    const tangent = Math.min(radius / Math.tan(angle / 2), maxTangent);
    const r = tangent * Math.tan(angle / 2);
    const start = { x: corner.x + toPrev.x * tangent, z: corner.z + toPrev.z * tangent };
    const end = { x: corner.x + toNext.x * tangent, z: corner.z + toNext.z * tangent };
    const bisector = normalize(toPrev.x + toNext.x, toPrev.z + toNext.z);
    const centerOffset = r / Math.sin(angle / 2);
    const center = { x: corner.x + bisector.x * centerOffset, z: corner.z + bisector.z * centerOffset };

    const a0 = Math.atan2(start.z - center.z, start.x - center.x);
    let sweep = Math.atan2(end.z - center.z, end.x - center.x) - a0;
    if (sweep > Math.PI) sweep -= Math.PI * 2;
    if (sweep < -Math.PI) sweep += Math.PI * 2;
    for (let s = 0; s <= ARC_SEGMENTS; s++) {
      const a = a0 + (sweep * s) / ARC_SEGMENTS;
      out.push({ x: center.x + Math.cos(a) * r, z: center.z + Math.sin(a) * r });
    }
  }
  out.push(waypoints[waypoints.length - 1]);
  return out;
}

function normalize(x: number, z: number): Vec2 {
  const length = Math.hypot(x, z) || 1;
  return { x: x / length, z: z / length };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
