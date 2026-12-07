import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WALL_SHIELDS } from '../data/keep';
import type { Arms } from '../heraldry/arms';
import { seededRandom, type Vec2 } from '../sim/math';
import { GATE_AT, type Game } from '../sim/game';
import { distanceToRiver, type Obstacle, type River } from '../sim/terrain';
import type { Route } from '../sim/route';
import { brazierIron, buildCastle, flameTongues, flicker, isPlainGules, type KeepView } from './castle';
import { type Daylight, NIGHT_CAP, nightnessAt, WIND_LOOK } from './daylight';
import * as C from './palette';
import { createPathIndex, type PathIndex } from './pathIndex';
import { isTouchDevice } from './stage';
import { WIND_VERTEX, windState } from './wind';

const GROUND_SIZE = 90;
const GROUND_SEGMENTS = 120;

const SAND = 0xb5a77c;
const BANK_INNER = 0.3;
const BANK_OUTER = 0.65;
const RIVER_RUNOFF = 10;
const NEEDLES = 0x3f6b3f;
const LEAVES = 0x6d9a46;
const ROCK = 0x9a978f;
const PEBBLE = 0x9c917e;
const TUFT_BASE = 0x3e5a2c;
const TUFT_TIP = 0x9cc46a;
const FLOWER_COLORS = [0xf4efe2, 0xe9c84a, 0x9b7fd1, 0xd9665a];
const DECOR_DENSITY = isTouchDevice() ? 0.5 : 1;
const TUFT_COUNT = Math.round(2500 * DECOR_DENSITY);
const FLOWER_CLUMPS = Math.round(40 * DECOR_DENSITY);
const PEBBLES_PER_UNIT = 2.5 * DECOR_DENSITY;
const CLEARING_RADIUS = 0.6;

const HILL_FADE_START = 1.2;
const HILL_FADE_END = 4;
const FOREST_CLEARANCE = 2.2;
const BANK_CLEARANCE = BANK_OUTER - 0.2;
export const roadClearance = (roadWidth: number): number => roadWidth / 2 + 0.05;
export const PATH_CLEARANCES = { hillFade: HILL_FADE_END, forest: FOREST_CLEARANCE, bank: BANK_CLEARANCE } as const;
export const PATH_QUERY_CAP = 4;

const ambient = { uTime: { value: 0 }, uWind: { value: new THREE.Vector4(1, 0, WIND_LOOK.title, 1) } };

export interface World {
  readonly levelId: string;
  group: THREE.Group;
  castle: THREE.Group;
  readonly keep: KeepView;
  update(elapsed: number, dt: number): void;
  setClearings(points: readonly { x: number; z: number }[]): void;
  setCastleHit(amount: number): void;
  setArms(arms: Arms | null): void;
  setDaylight(daylight: Readonly<Daylight>): void;
  reset(): void;
}

export function setWorldWind(x: number, z: number, strength: number, gust: number): void {
  ambient.uWind.value.set(x, z, strength, gust);
  Object.assign(windState, { x, z, strength, gust });
}

export function brazierPoints(route: Route, roadWidth: number): { x: number; y: number; z: number }[] {
  const start = route.pointAt(GATE_AT);
  const heading = route.headingAt(GATE_AT);
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  return brazierSpots(roadWidth).map(([x, y, z]) => ({ x: start.x + x * cos + z * sin, y: y + FLAME_MIDDLE, z: start.z - x * sin + z * cos }));
}

const BRAZIER_OFFSET = 0.45;
const BRAZIER_TOP = 0.53;
const FLAME_MIDDLE = 0.12;

function brazierSpots(roadWidth: number): [number, number, number][] {
  const span = gateSpan(roadWidth);
  return [-1, 1].map((side) => [side * span, BRAZIER_TOP, BRAZIER_OFFSET]);
}

const gateSpan = (roadWidth: number): number => roadWidth / 2 + 0.35;

export function buildWorld(game: Game): World {
  const heightAt = createHeightField(game);
  const groundColorAt = createGroundColor(game, heightAt);
  const castle = buildCastle(game);
  const meadow = buildMeadow(game, heightAt);
  const gates = game.routes.map((route) => buildGate(route, game.level.roadWidth));
  const group = new THREE.Group();
  group.add(buildGround(heightAt, groundColorAt), buildForest(game, heightAt), castle.group, ...meadow.meshes, buildPebbles(game, heightAt));
  for (const gate of gates) group.add(gate.group);
  for (const river of riversOf(game)) group.add(buildRiver(river, heightAt, groundColorAt));
  const vergeColorAt = withRiverBanks(riversOf(game), groundColorAt);
  const roads = game.routes.map((route, i) => buildRoad(route, game.level.roadWidth, heightAt, vergeColorAt, i));
  for (const road of roads) group.add(road.group);
  const moonlitRoad = moonlightOn(roads.map((road) => road.surface));
  for (const route of game.routes) for (const river of game.rivers) for (const crossing of crossings(route, river)) group.add(buildBridge(crossing, game.level.roadWidth, river.width));
  const home = { x: castle.group.position.x, z: castle.group.position.z };
  return {
    levelId: game.level.id,
    group,
    castle: castle.group,
    keep: castle.keep,
    update(elapsed, dt) {
      ambient.uTime.value = elapsed;
      castle.animate(elapsed, dt);
      for (const gate of gates) gate.animate(elapsed);
    },
    setClearings: meadow.setClearings,
    setCastleHit: castle.setHit,
    setArms: castle.setArms,
    setDaylight(daylight) {
      castle.setWindowGlow(daylight.windowGlow);
      moonlitRoad(daylight.nightness);
    },
    reset() {
      castle.group.position.set(home.x, 0, home.z);
      castle.group.rotation.set(0, 0, 0);
      castle.setHit(0);
      castle.keep.show(WALL_SHIELDS);
      meadow.setClearings([]);
    },
  };
}

export function disposeWorld(world: World): void {
  world.group.removeFromParent();
  world.group.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      const materials = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of materials) {
        const map = (m as THREE.MeshStandardMaterial).map;
        if (map && !isPlainGules(map)) map.dispose();
        m.dispose();
      }
    }
    if (o instanceof THREE.InstancedMesh) o.dispose();
  });
}

type HeightField = (x: number, z: number) => number;
type ColorAt = (x: number, z: number, target: THREE.Color, height?: number) => THREE.Color;
type Jitter = (x: number, z: number) => number;

const noJitter: Jitter = () => 0;

function applyWind(material: THREE.Material, lift: number, sway: number): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = ambient.uTime;
    shader.uniforms.uWind = ambient.uWind;
    shader.uniforms.uLift = { value: lift };
    shader.uniforms.uSway = { value: sway };
    shader.vertexShader = `uniform float uTime;\nuniform vec4 uWind;\nuniform float uLift;\nuniform float uSway;\n${shader.vertexShader}`.replace(
      '#include <project_vertex>',
      WIND_VERTEX,
    );
  };
  material.customProgramCacheKey = () => 'wind';
  material.userData.wind = { lift, sway };
}

const windDepthMaterials = new Map<string, THREE.MeshDepthMaterial>();

function windDepthMaterial(lift: number, sway: number): THREE.MeshDepthMaterial {
  const key = `${lift}:${sway}`;
  let material = windDepthMaterials.get(key);
  if (!material) {
    material = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    applyWind(material, lift, sway);
    windDepthMaterials.set(key, material);
  }
  return material;
}

const WATER_FRAGMENT = /* glsl */ `
float across = abs(vRibbonUv.x - 0.5) * 2.0;
diffuseColor.rgb = mix(uDeep, uShallow, smoothstep(0.35, 1.0, across));
float flow = vRibbonUv.y * 1.3 - uTime * 0.45;
float streak = smoothstep(0.93, 1.0, sin(flow * 6.283 + sin(vRibbonUv.x * 11.0 + vRibbonUv.y * 0.7) * 1.5)) * (1.0 - across);
float foam = smoothstep(0.78, 0.98, across) * (0.6 + 0.4 * sin(vRibbonUv.y * 5.0 - uTime * 1.2 + vRibbonUv.x * 3.0));
diffuseColor.rgb = mix(diffuseColor.rgb, uFoam, clamp(streak * 0.35 + foam * 0.55, 0.0, 1.0));
`;

function waterMaterial(lift: number): THREE.MeshStandardMaterial {
  const material = surfaceMaterial(lift, { color: 0xffffff, roughness: 0.3, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uTime: ambient.uTime,
      uDeep: { value: new THREE.Color(0x2f6582) },
      uShallow: { value: new THREE.Color(0x5a9aa6) },
      uFoam: { value: new THREE.Color(0xeaf4f2) },
    });
    shader.vertexShader = `varying vec2 vRibbonUv;\n${shader.vertexShader}`.replace('#include <uv_vertex>', '#include <uv_vertex>\nvRibbonUv = uv;');
    shader.fragmentShader = `uniform float uTime;\nuniform vec3 uDeep;\nuniform vec3 uShallow;\nuniform vec3 uFoam;\nvarying vec2 vRibbonUv;\n${shader.fragmentShader}`.replace(
      '#include <color_fragment>',
      `#include <color_fragment>\n${WATER_FRAGMENT}`,
    );
  };
  material.customProgramCacheKey = () => 'water';
  return material;
}

const pathIndexes = new WeakMap<Game, PathIndex>();

function pathsOf(game: Game): PathIndex {
  let paths = pathIndexes.get(game);
  if (!paths) {
    paths = createPathIndex(
      [
        ...game.routes.map((r) => ({ points: r.points, pad: 0, kind: 'route' as const })),
        ...riversOf(game).map((r) => ({ points: r.points, pad: r.width / 2, kind: 'river' as const })),
      ],
      PATH_QUERY_CAP,
    );
    pathIndexes.set(game, paths);
  }
  return paths;
}

function createHeightField(game: Game): HeightField {
  const { halfWidth, halfDepth } = game.level;
  const paths = pathsOf(game);
  return (x, z) => {
    const outside = Math.max(Math.abs(x) - halfWidth, Math.abs(z) - halfDepth, 0);
    if (outside <= 0) return 0;
    const nearRoad = THREE.MathUtils.smoothstep(paths.distance(x, z), HILL_FADE_START, HILL_FADE_END);
    const rise = Math.pow(outside, 1.35) * 0.32 + noise(x * 0.35, z * 0.35) * Math.min(outside, 3) * 0.5;
    return Math.max(0, rise) * nearRoad;
  };
}

function createGroundColor(game: Game, heightAt: HeightField): ColorAt {
  const inside = new THREE.Color(C.GRASS);
  const outside = new THREE.Color(C.GRASS_OUTSIDE);
  const hill = new THREE.Color(C.HILL);
  const { halfWidth, halfDepth } = game.level;
  return (x, z, target, height = heightAt(x, z)) => {
    const edge = Math.max(Math.abs(x) - halfWidth, Math.abs(z) - halfDepth);
    const field = THREE.MathUtils.smoothstep(edge, -0.2, 0.4);
    const variation = noise(x * 0.6, z * 0.6) * 0.06 + noise(x * 2.3, z * 2.3) * 0.03;
    const patch = meadowPatch(x, z);
    return target
      .copy(inside)
      .lerp(outside, field)
      .lerp(hill, Math.min(1, height / 4))
      .offsetHSL(patch * 0.022, patch * 0.07, variation);
  };
}

function meadowPatch(x: number, z: number): number {
  return noise(x * 0.11 + 31, z * 0.11 - 17);
}

function withRiverBanks(rivers: readonly River[], groundColorAt: ColorAt): ColorAt {
  const sand = new THREE.Color(SAND);
  return (x, z, target) => {
    groundColorAt(x, z, target);
    for (const river of rivers) {
      const intoBank = river.width / 2 + BANK_OUTER - distanceToRiver(river, { x, z });
      const t = THREE.MathUtils.clamp(intoBank / (BANK_OUTER - BANK_INNER), 0, 1);
      if (t > 0) target.lerp(sand, t);
    }
    return target;
  };
}

function buildGround(heightAt: HeightField, groundColorAt: ColorAt): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE, GROUND_SEGMENTS, GROUND_SEGMENTS);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(position.count * 3);
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const h = heightAt(x, z);
    position.setY(i, h - 0.02);
    groundColorAt(x, z, color, h).toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();

  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
  mesh.receiveShadow = true;
  return mesh;
}

const ROAD_PROFILE: readonly [offset: number, shade: number][] = [
  [-0.55, 0.95],
  [-0.3, 1],
  [-0.25, 0.88],
  [-0.19, 1],
  [0, 1.05],
  [0.19, 1],
  [0.25, 0.88],
  [0.3, 1],
  [0.55, 0.95],
];

const ROAD_MOONLIGHT = 0.2;
const ROAD_MOONLIT_BY = nightnessAt(NIGHT_CAP.bright);

function buildRoad(
  route: Route,
  width: number,
  heightAt: HeightField,
  vergeColorAt: ColorAt,
  layer: number,
): { group: THREE.Group; surface: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();
  const points = densify(route.points, 0.35);
  const w = width / 2;
  const verge = [
    { offset: -w - 0.32, shade: 1, color: vergeColorAt },
    { offset: -w - 0.08, shade: 1, color: C.ROAD_SHOULDER },
    { offset: w + 0.08, shade: 1, color: C.ROAD_SHOULDER },
    { offset: w + 0.32, shade: 1, color: vergeColorAt },
  ];
  const surface = ROAD_PROFILE.map(([offset, shade]) => ({ offset: (offset * w) / 0.55, shade, color: C.ROAD }));
  const roadJitter: Jitter = (x, z) => noise(x * 3.1, z * 3.1) * 0.04 + noise(x * 0.35, z * 0.35) * 0.05;
  group.add(ribbon(points, verge, 0.004 + layer * 0.001, heightAt, (x, z) => noise(x * 1.7, z * 1.7) * 0.05));
  const road = ribbon(points, surface, 0.012 + layer * 0.003, heightAt, roadJitter);
  group.add(road);
  return { group, surface: road.material as THREE.MeshStandardMaterial };
}

function moonlightOn(surfaces: readonly THREE.MeshStandardMaterial[]): (nightness: number) => void {
  let shown = 0;
  return (nightness) => {
    if (nightness === shown) return;
    shown = nightness;
    const moonlight = ROAD_MOONLIGHT * Math.min(1, nightness / ROAD_MOONLIT_BY);
    for (const surface of surfaces) surface.color.setScalar(1 + moonlight);
  };
}

interface Stop {
  offset: number;
  shade: number;
  color: number | ColorAt;
}

function surfaceMaterial(lift: number, params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 - lift * 100, ...params });
}

function ribbon(
  points: Vec2[],
  stops: readonly Stop[],
  lift: number,
  heightAt: HeightField,
  jitter: Jitter,
  material: THREE.Material = surfaceMaterial(lift, { vertexColors: true }),
): THREE.Mesh {
  const k = stops.length;
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const c = new THREE.Color();
  let along = 0;

  points.forEach((p, i) => {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len;
    const nz = tx / len;
    along += Math.hypot(p.x - prev.x, p.z - prev.z);
    stops.forEach((stop, j) => {
      const x = p.x + nx * stop.offset;
      const z = p.z + nz * stop.offset;
      positions.push(x, heightAt(x, z) + lift, z);
      if (typeof stop.color === 'number') c.setHex(stop.color).offsetHSL(0, 0, jitter(x, z));
      else stop.color(x, z, c);
      c.multiplyScalar(Math.pow(stop.shade, 2.2));
      colors.push(c.r, c.g, c.b);
      uvs.push(j / (k - 1), along);
      if (i > 0 && j < k - 1) {
        const a = (i - 1) * k + j;
        indices.push(a, a + 1, a + k, a + 1, a + k + 1, a + k);
      }
    });
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

function densify(points: Vec2[], maxStep: number): Vec2[] {
  const out: Vec2[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / maxStep));
    for (let s = 1; s <= steps; s++) out.push({ x: a.x + ((b.x - a.x) * s) / steps, z: a.z + ((b.z - a.z) * s) / steps });
  }
  return out;
}

const scratchPosition = new THREE.Vector3();
const scratchRotation = new THREE.Quaternion();
const scratchScale = new THREE.Vector3();
const scratchEuler = new THREE.Euler();

function placement(x: number, y: number, z: number, yaw: number, scale: number, squash = 1): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    scratchPosition.set(x, y, z),
    scratchRotation.setFromEuler(scratchEuler.set(0, yaw, 0)),
    scratchScale.set(scale, scale * squash, scale),
  );
}

interface Instance {
  matrix: THREE.Matrix4;
  color: THREE.Color;
}

function instanced(geometry: THREE.BufferGeometry, material: THREE.Material, instances: readonly Instance[]): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, instances.length);
  instances.forEach((instance, i) => {
    mesh.setMatrixAt(i, instance.matrix);
    mesh.setColorAt(i, instance.color);
  });
  mesh.receiveShadow = true;
  return mesh;
}

interface Part {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  color: number;
  offset: THREE.Matrix4;
  colorJitter: number;
}

function buildForest(game: Game, heightAt: HeightField): THREE.Group {
  const parts = forestParts();
  const placements: Record<Obstacle['kind'], THREE.Matrix4[]> = { pine: [], oak: [], rock: [] };
  const add = (o: Pick<Obstacle, 'x' | 'z' | 'kind' | 'scale' | 'rotation'>) => {
    placements[o.kind].push(placement(o.x, heightAt(o.x, o.z), o.z, o.rotation, o.scale, o.kind === 'rock' ? 0.7 : 1));
  };

  for (const o of game.obstacles) add(o);

  const random = seededRandom(game.level.decorSeed + 99);
  const { halfWidth, halfDepth } = game.level;
  const castle = game.castle;
  const paths = pathsOf(game);
  for (let i = 0; i < 1400; i++) {
    const x = (random() * 2 - 1) * 38;
    const z = (random() * 2 - 1) * 30;
    const outside = Math.max(Math.abs(x) - halfWidth, Math.abs(z) - halfDepth);
    if (outside < 0.6) continue;
    if (paths.distance(x, z) < FOREST_CLEARANCE || Math.hypot(x - castle.x, z - castle.z) < 3.2) continue;
    if (random() > 0.45 + outside * 0.08) continue;
    const r = random();
    add({ x, z, kind: r < 0.62 ? 'pine' : r < 0.92 ? 'oak' : 'rock', scale: 0.9 + random() * 0.7, rotation: random() * Math.PI * 2 });
  }

  const group = new THREE.Group();
  const tint = new THREE.Color();
  for (const kind of Object.keys(parts) as Obstacle['kind'][]) {
    const matrices = placements[kind];
    if (!matrices.length) continue;
    for (const part of parts[kind]) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, matrices.length);
      matrices.forEach((m, i) => {
        mesh.setMatrixAt(i, m.clone().multiply(part.offset));
        const r = seededRandom(i * 31 + kind.length);
        tint.setHex(part.color).offsetHSL((r() - 0.5) * 0.04, (r() - 0.5) * 0.12, (r() - 0.5) * part.colorJitter);
        mesh.setColorAt(i, tint);
      });
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const wind = part.material.userData.wind as { lift: number; sway: number } | undefined;
      if (wind) mesh.customDepthMaterial = windDepthMaterial(wind.lift, wind.sway);
      group.add(mesh);
    }
  }
  return group;
}

function forestParts(): Record<Obstacle['kind'], Part[]> {
  const at = (y: number, sx = 1, sy = 1, sz = 1) =>
    new THREE.Matrix4().compose(new THREE.Vector3(0, y, 0), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
  const surface = () => new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true });
  const swaying = (lift: number, sway: number) => {
    const material = surface();
    applyWind(material, lift, sway);
    return material;
  };
  const trunk = surface();
  return {
    pine: [
      { geometry: new THREE.CylinderGeometry(0.07, 0.1, 0.5, 5), material: trunk, color: C.TIMBER_DARK, offset: at(0.25), colorJitter: 0.1 },
      { geometry: new THREE.ConeGeometry(0.5, 0.8, 7), material: swaying(0.75, 0.035), color: NEEDLES, offset: at(0.75), colorJitter: 0.18 },
      { geometry: new THREE.ConeGeometry(0.4, 0.7, 7), material: swaying(1.15, 0.035), color: NEEDLES, offset: at(1.15), colorJitter: 0.18 },
      { geometry: new THREE.ConeGeometry(0.27, 0.55, 7), material: swaying(1.5, 0.035), color: NEEDLES, offset: at(1.5), colorJitter: 0.18 },
    ],
    oak: [
      { geometry: new THREE.CylinderGeometry(0.08, 0.12, 0.6, 5), material: trunk, color: C.TIMBER_DARK, offset: at(0.3), colorJitter: 0.1 },
      {
        geometry: new THREE.IcosahedronGeometry(0.5, 0),
        material: swaying(0.95, 0.045),
        color: LEAVES,
        offset: at(0.95, 1, 0.85, 1),
        colorJitter: 0.2,
      },
      {
        geometry: new THREE.IcosahedronGeometry(0.34, 0),
        material: swaying(1.3, 0.045),
        color: LEAVES,
        offset: at(1.3, 1, 0.9, 1).premultiply(new THREE.Matrix4().makeTranslation(0.18, 0, -0.1)),
        colorJitter: 0.2,
      },
    ],
    rock: [{ geometry: new THREE.DodecahedronGeometry(0.4, 0), material: surface(), color: ROCK, offset: at(0.15, 1, 0.75, 0.85), colorJitter: 0.15 }],
  };
}

interface Meadow {
  meshes: THREE.InstancedMesh[];
  setClearings(points: readonly { x: number; z: number }[]): void;
}

function buildMeadow(game: Game, heightAt: HeightField): Meadow {
  const isOpen = openGround(game);
  const tuftMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  applyWind(tuftMaterial, 0, 0.3);
  const flowerMaterial = new THREE.MeshStandardMaterial({ roughness: 0.6, flatShading: true });
  applyWind(flowerMaterial, 0.1, 0.2);
  const meshes = [
    instanced(tuftGeometry(), tuftMaterial, scatterTufts(game, heightAt, isOpen)),
    instanced(new THREE.OctahedronGeometry(0.03, 0), flowerMaterial, scatterFlowers(game, heightAt, isOpen)),
  ];
  const bases = meshes.map((mesh) => Float32Array.from(mesh.instanceMatrix.array));

  return {
    meshes,
    setClearings(points) {
      meshes.forEach((mesh, k) => {
        const base = bases[k];
        const out = mesh.instanceMatrix.array;
        for (let i = 0; i < mesh.count; i++) {
          const o = i * 16;
          const cleared = isNearAny(points, base[o + 12], base[o + 14], CLEARING_RADIUS);
          for (let e = 0; e < 16; e++) out[o + e] = cleared && e < 12 ? 0 : base[o + e];
        }
        mesh.instanceMatrix.needsUpdate = true;
      });
    },
  };
}

function isNearAny(points: readonly { x: number; z: number }[], x: number, z: number, radius: number): boolean {
  for (const p of points) if ((p.x - x) ** 2 + (p.z - z) ** 2 < radius * radius) return true;
  return false;
}

function openGround(game: Game): (x: number, z: number) => boolean {
  const clearance = roadClearance(game.level.roadWidth);
  const paths = pathsOf(game);
  return (x, z) =>
    Math.hypot(x - game.castle.x, z - game.castle.z) >= 1.6 && paths.distance(x, z, 'route') >= clearance && paths.distance(x, z, 'river') >= BANK_CLEARANCE;
}

function tuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const normals: number[] = [];
  const base = new THREE.Color(TUFT_BASE);
  const tip = new THREE.Color(TUFT_TIP);
  for (let blade = 0; blade < 3; blade++) {
    const angle = (blade * Math.PI) / 3;
    const ax = Math.cos(angle) * 0.025;
    const az = -Math.sin(angle) * 0.025;
    const lean = blade % 2 ? 0.035 : -0.035;
    const tipX = Math.sin(angle) * lean;
    const tipZ = Math.cos(angle) * lean;
    positions.push(-ax, 0, -az, ax, 0, az, tipX, 0.16, tipZ, ax, 0, az, -ax, 0, -az, tipX, 0.16, tipZ);
    for (let face = 0; face < 2; face++) {
      colors.push(...base.toArray(), ...base.toArray(), ...tip.toArray());
      normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

function scatterTufts(game: Game, heightAt: HeightField, isOpen: (x: number, z: number) => boolean): Instance[] {
  const random = seededRandom(game.level.decorSeed + 7);
  const xRange = game.level.halfWidth + 3;
  const zRange = game.level.halfDepth + 3;
  const cool = new THREE.Color().setRGB(0.86, 1, 0.92);
  const warm = new THREE.Color().setRGB(1.08, 0.98, 0.74);
  const tufts: Instance[] = [];
  for (let attempt = 0; tufts.length < TUFT_COUNT && attempt < TUFT_COUNT * 6; attempt++) {
    const x = (random() * 2 - 1) * xRange;
    const z = (random() * 2 - 1) * zRange;
    const yaw = random() * Math.PI * 2;
    const scale = 0.8 + random() * 0.6;
    const warmth = THREE.MathUtils.clamp(0.5 - meadowPatch(x, z) * 0.8 + (random() - 0.5) * 0.4, 0, 1);
    if (noise(x * 0.5, z * 0.5) <= -0.15 || !isOpen(x, z)) continue;
    tufts.push({ matrix: placement(x, heightAt(x, z), z, yaw, scale), color: cool.clone().lerp(warm, warmth) });
  }
  return tufts;
}

function scatterFlowers(game: Game, heightAt: HeightField, isOpen: (x: number, z: number) => boolean): Instance[] {
  const random = seededRandom(game.level.decorSeed + 11);
  const xRange = game.level.halfWidth + 1;
  const zRange = game.level.halfDepth + 1;
  const flowers: Instance[] = [];
  for (let clumps = 0, attempt = 0; clumps < FLOWER_CLUMPS && attempt < FLOWER_CLUMPS * 10; attempt++) {
    const cx = (random() * 2 - 1) * xRange;
    const cz = (random() * 2 - 1) * zRange;
    if (!isOpen(cx, cz)) continue;
    clumps++;
    const hue = FLOWER_COLORS[Math.floor(random() * FLOWER_COLORS.length)];
    const size = 6 + Math.floor(random() * 7);
    for (let k = 0; k < size; k++) {
      const angle = random() * Math.PI * 2;
      const r = random() * 0.5;
      const x = cx + Math.cos(angle) * r;
      const z = cz + Math.sin(angle) * r;
      const y = heightAt(x, z) + 0.08 + random() * 0.04;
      const color = new THREE.Color(hue).offsetHSL(0, 0, (random() - 0.5) * 0.08);
      if (isOpen(x, z)) flowers.push({ matrix: placement(x, y, z, random() * Math.PI, 0.8 + random() * 0.4), color });
    }
  }
  return flowers;
}

function buildPebbles(game: Game, heightAt: HeightField): THREE.InstancedMesh {
  const random = seededRandom(game.level.decorSeed + 13);
  const w = game.level.roadWidth / 2;
  const base = new THREE.Color(PEBBLE);
  const pebbles: Instance[] = [];
  game.routes.forEach((route, i) => {
    const earlier = game.routes.slice(0, i);
    const count = Math.round(route.length * PEBBLES_PER_UNIT);
    for (let k = 0; k < count; k++) {
      const p = route.offsetPointAt(random() * route.length, (random() * 2 - 1) * 0.9 * w);
      const scale = 0.6 + random() * 0.8;
      const yaw = random() * Math.PI * 2;
      const shade = (random() * 2 - 1) * 0.1;
      if (riversOf(game).some((r) => distanceToRiver(r, p) < r.width / 2 + 0.6)) continue;
      if (earlier.some((r) => r.distanceTo(p) < w)) continue;
      pebbles.push({ matrix: placement(p.x, heightAt(p.x, p.z) + 0.014, p.z, yaw, scale, 0.5), color: base.clone().offsetHSL(0, 0, shade) });
    }
  });
  return instanced(new THREE.DodecahedronGeometry(0.035, 0), new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), pebbles);
}

function buildRiver(river: River, heightAt: HeightField, groundColorAt: ColorAt): THREE.Group {
  const group = new THREE.Group();
  const points = densify(smooth(river.points), 0.3);
  const half = river.width / 2;
  const bank = [
    { offset: -half - BANK_OUTER, shade: 1, color: groundColorAt },
    { offset: -half - BANK_INNER, shade: 1, color: SAND },
    { offset: half + BANK_INNER, shade: 1, color: SAND },
    { offset: half + BANK_OUTER, shade: 1, color: groundColorAt },
  ];
  group.add(ribbon(points, bank, 0.003, heightAt, (x, z) => noise(x * 1.7, z * 1.7) * 0.08));
  const surface = [
    { offset: -half, shade: 1, color: 0xffffff },
    { offset: half, shade: 1, color: 0xffffff },
  ];
  group.add(ribbon(points, surface, 0.007, heightAt, noJitter, waterMaterial(0.007)));
  return group;
}

const drawnRivers = new WeakMap<Game, River[]>();

function riversOf(game: Game): River[] {
  let rivers = drawnRivers.get(game);
  if (!rivers) {
    rivers = game.rivers.map((r) => ({ ...r, points: extendEnds(r.points, RIVER_RUNOFF) }));
    drawnRivers.set(game, rivers);
  }
  return rivers;
}

function extendEnds(points: readonly Vec2[], length: number): Vec2[] {
  const beyond = (from: Vec2, to: Vec2): Vec2 => {
    const d = Math.hypot(to.x - from.x, to.z - from.z) || 1;
    return { x: to.x + ((to.x - from.x) / d) * length, z: to.z + ((to.z - from.z) / d) * length };
  };
  const n = points.length;
  return [beyond(points[1], points[0]), ...points, beyond(points[n - 2], points[n - 1])];
}

function smooth(points: Vec2[]): Vec2[] {
  if (points.length < 3) return points;
  const out: Vec2[] = [points[0]];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    out.push({ x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 });
  }
  out.push(points[points.length - 1]);
  return out;
}

interface Crossing extends Vec2 {
  heading: number;
}

function crossings(route: Route, river: River): Crossing[] {
  const found: Crossing[] = [];
  for (let i = 0; i < route.points.length - 1; i++) {
    const a = route.points[i];
    const b = route.points[i + 1];
    for (let j = 0; j < river.points.length - 1; j++) {
      const hit = segmentIntersection(a, b, river.points[j], river.points[j + 1]);
      if (hit) found.push({ ...hit, heading: Math.atan2(b.x - a.x, b.z - a.z) });
    }
  }
  return found;
}

function segmentIntersection(a: Vec2, b: Vec2, c: Vec2, d: Vec2): Vec2 | null {
  const r = { x: b.x - a.x, z: b.z - a.z };
  const s = { x: d.x - c.x, z: d.z - c.z };
  const denom = r.x * s.z - r.z * s.x;
  if (Math.abs(denom) < 1e-9) return null;
  const t = ((c.x - a.x) * s.z - (c.z - a.z) * s.x) / denom;
  const u = ((c.x - a.x) * r.z - (c.z - a.z) * r.x) / denom;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: a.x + r.x * t, z: a.z + r.z * t };
}

function buildBridge(crossing: Crossing, roadWidth: number, riverWidth: number): THREE.Group {
  const group = new THREE.Group();
  const timber = new THREE.MeshStandardMaterial({ color: C.TIMBER, roughness: 0.9, flatShading: true });
  const dark = new THREE.MeshStandardMaterial({ color: C.TIMBER_DARK, roughness: 0.9, flatShading: true });
  const length = riverWidth + 1.1;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(roadWidth + 0.2, 0.08, length), timber);
  deck.position.y = 0.06;
  group.add(deck);
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, length), dark);
    rail.position.set(side * (roadWidth / 2 + 0.12), 0.32, 0);
    group.add(rail);
    for (const z of [-length / 2 + 0.1, 0, length / 2 - 0.1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.08), dark);
      post.position.set(side * (roadWidth / 2 + 0.12), 0.17, z);
      group.add(post);
    }
  }
  group.traverse((o) => {
    o.castShadow = true;
    o.receiveShadow = true;
  });
  group.position.set(crossing.x, 0, crossing.z);
  group.rotation.y = crossing.heading;
  return group;
}

interface Animated {
  group: THREE.Group;
  animate(t: number): void;
}

function buildGate(route: Route, roadWidth: number): Animated {
  const start = route.pointAt(GATE_AT);
  const heading = route.headingAt(GATE_AT);
  const group = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: C.STONE_DARK, roughness: 0.9, flatShading: true });
  const timber = new THREE.MeshStandardMaterial({ color: C.TIMBER_DARK, roughness: 0.9 });
  const span = gateSpan(roadWidth);
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.7, 0.45), stone);
    pillar.position.set(side * span, 0.85, 0);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.4, 4), stone);
    cap.position.set(side * span, 1.9, 0);
    cap.rotation.y = Math.PI / 4;
    group.add(pillar, cap);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(span * 2 + 0.5, 0.28, 0.35), timber);
  lintel.position.y = 1.62;
  const banners = [-1, 1].map((side) => buildGateBanner(side * span));
  group.add(lintel, buildSkull(), ...banners);
  const flames = buildBraziers(group, roadWidth);
  group.traverse((o) => (o.castShadow = true));
  for (const flame of flames) flame.castShadow = false;
  group.position.set(start.x, 0, start.z);
  group.rotation.y = heading;
  const normalX = Math.sin(heading);
  const normalZ = Math.cos(heading);
  return {
    group,
    animate(t) {
      const lean = -(windState.x * normalX + windState.z * normalZ) * windState.strength * BANNER_LEAN;
      banners.forEach((banner, i) => (banner.rotation.x = lean + Math.sin(t * 1.3 + i * 1.7) * 0.06));
      flames.forEach((flame, i) => flicker(flame, t, i, 1));
    },
  };
}

const BANNER_LEAN = 0.3;

function buildSkull(): THREE.Group {
  const skull = new THREE.Group();
  skull.position.set(0, 1.62, 0.22);
  const bone = new THREE.MeshStandardMaterial({ color: 0xd9cfb6, roughness: 0.8, flatShading: true });
  const socket = new THREE.MeshStandardMaterial({ color: 0x1b1410, roughness: 1 });
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), bone);
  cranium.scale.set(1, 0.85, 0.9);
  skull.add(cranium);
  const hornGeometry = new THREE.ConeGeometry(0.035, 0.14, 5).translate(0, 0.07, 0);
  const eyeGeometry = new THREE.BoxGeometry(0.03, 0.03, 0.03);
  for (const side of [-1, 1]) {
    const horn = new THREE.Mesh(hornGeometry, bone);
    horn.position.set(side * 0.1, 0.05, 0);
    horn.rotation.z = -side * 0.9;
    const eye = new THREE.Mesh(eyeGeometry, socket);
    eye.position.set(side * 0.04, 0, 0.1);
    skull.add(horn, eye);
  }
  return skull;
}

function buildGateBanner(x: number): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(0.34, 0.7, 4, 4).translate(0, -0.35, 0);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const ragged = seededRandom(613);
  for (let i = 0; i < position.count; i++) if (position.getY(i) < -0.69) position.setY(i, position.getY(i) + (ragged() * 2 - 1) * 0.06);
  geometry.computeVertexNormals();
  const banner = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x2b2a2e, roughness: 0.95, side: THREE.DoubleSide }));
  banner.position.set(x, 1.48, 0.24);
  return banner;
}

function buildBraziers(group: THREE.Group, roadWidth: number): THREE.Mesh[] {
  const iron = brazierIron();
  const tongues = flameTongues();
  const flames: THREE.Mesh[] = [];
  const ironwork: THREE.BufferGeometry[] = [];
  for (const [x, y, z] of brazierSpots(roadWidth)) {
    ironwork.push(
      new THREE.CylinderGeometry(0.03, 0.04, 0.35, 5).translate(x, 0.175, z),
      new THREE.CylinderGeometry(0.14, 0.09, 0.22, 6).translate(x, 0.46, z),
    );
    for (const tongue of tongues) {
      const flame = new THREE.Mesh(tongue.geometry, tongue.material);
      flame.position.set(x, y, z);
      flames.push(flame);
      group.add(flame);
    }
  }
  group.add(new THREE.Mesh(mergeGeometries(ironwork), iron));
  for (const part of ironwork) part.dispose();
  return flames;
}

function noise(x: number, z: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi);
  const b = hash(xi + 1, zi);
  const c = hash(xi, zi + 1);
  const d = hash(xi + 1, zi + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}

function hash(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
