import type { Vec2 } from '../sim/math';
import type { Route } from '../sim/route';
import { easeInOutSine } from './easing';

const SAMPLE_STEP = 0.5;
const JOIN_TOLERANCE = 0.1;
const GLIDE_WEIGHT = 0.4;
const BASE_SECONDS = 3;
const SECONDS_PER_EXTRA_GATE = 0.8;

interface Waypoint extends Vec2 {
  at: number;
}

export class FlightPath {
  readonly duration: number;
  private readonly waypoints: Waypoint[] = [];

  constructor(routes: readonly Route[]) {
    const last = routes.length - 1;
    routes.forEach((route, i) => {
      const end = i === last ? route.length : joinDistance(route, routes[last]);
      for (let d = 0; d < end; d += SAMPLE_STEP) this.push(route.pointAt(d), i > 0 && d === 0 ? GLIDE_WEIGHT : 1);
      this.push(route.pointAt(end), 1);
    });
    this.duration = BASE_SECONDS + SECONDS_PER_EXTRA_GATE * last;
  }

  get start(): Vec2 {
    return this.waypoints[0];
  }

  pointAt(seconds: number, out: Vec2): Vec2 {
    const total = this.waypoints[this.waypoints.length - 1].at;
    const at = easeInOutSine(Math.min(1, seconds / this.duration)) * total;
    let i = 1;
    while (i < this.waypoints.length - 1 && this.waypoints[i].at < at) i++;
    const a = this.waypoints[i - 1];
    const b = this.waypoints[i];
    const t = b.at === a.at ? 1 : (at - a.at) / (b.at - a.at);
    out.x = a.x + (b.x - a.x) * t;
    out.z = a.z + (b.z - a.z) * t;
    return out;
  }

  private push(p: Vec2, weight: number): void {
    const prev = this.waypoints[this.waypoints.length - 1];
    const at = prev ? prev.at + Math.hypot(p.x - prev.x, p.z - prev.z) * weight : 0;
    this.waypoints.push({ x: p.x, z: p.z, at });
  }
}

function joinDistance(route: Route, trunk: Route): number {
  for (let d = 0; d < route.length; d += SAMPLE_STEP / 2) {
    if (trunk.distanceTo(route.pointAt(d)) < JOIN_TOLERANCE) return d;
  }
  return route.length;
}
