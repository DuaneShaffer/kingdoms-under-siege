import { WIND_LOOK } from './daylight';

export const GUST = { rate: 0.35, floor: 0.6, swing: 0.4, spatial: 0.08 } as const;
export const LEAN = { floor: 0.75, swing: 0.25, rate: 0.9, spatial: 0.3, scale: 2.5, damp: 0.4 } as const;
export const FLAG_MAX_TURN = 0.8;

export const glslFloat = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));

export const gustAt = (elapsed: number, x = 0): number => GUST.floor + GUST.swing * Math.sin(elapsed * GUST.rate + x * GUST.spatial);

export const windState = { x: 1, z: 0, strength: WIND_LOOK.title, gust: 1 };

const g = glslFloat;

export const WIND_VERTEX = /* glsl */ `
vec4 mvPosition = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  vec3 root = instanceMatrix[3].xyz;
  mvPosition = instanceMatrix * mvPosition;
  float bend = max(0.0, uLift + transformed.y) * uSway * (${g(GUST.floor)} + ${g(GUST.swing)} * sin(uTime * ${g(GUST.rate)} + root.x * ${g(GUST.spatial)}));
  float ph = uTime * 1.8 + root.x * 0.45 + root.z * 0.31;
  float gust = ${g(LEAN.floor)} + ${g(LEAN.swing)} * uWind.w * sin(uTime * ${g(LEAN.rate)} + dot(root.xz, uWind.xy) * ${g(LEAN.spatial)});
  float lean = bend * ${g(LEAN.scale)} * uWind.z * gust;
  mvPosition.x += sin(ph) * bend * (1.0 - ${g(LEAN.damp)} * uWind.z) + uWind.x * lean;
  mvPosition.z += cos(ph * 0.8) * bend * 0.5 * (1.0 - ${g(LEAN.damp)} * uWind.z) + uWind.y * lean;
#endif
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;
`;

const headingOf = (x: number, z: number): number => Math.atan2(-z, x);

function wrapAngle(angle: number): number {
  return angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI));
}

export function flagHeading(x: number, z: number, yaw: number): number {
  const side = Math.sign(x * Math.cos(yaw) - z * Math.sin(yaw)) || 1;
  const axis = side > 0 ? yaw : yaw + Math.PI;
  const turn = wrapAngle(headingOf(x, z) - axis);
  return axis + Math.min(FLAG_MAX_TURN, Math.max(-FLAG_MAX_TURN, turn));
}

export function screenBearing(x: number, z: number, yaw: number): number {
  const right = x * Math.cos(yaw) - z * Math.sin(yaw);
  const up = -x * Math.sin(yaw) - z * Math.cos(yaw);
  const degrees = (Math.atan2(right, up) * 180) / Math.PI;
  return degrees < 0 ? degrees + 360 : degrees;
}
