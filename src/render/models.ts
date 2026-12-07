import * as THREE from 'three';
import type { EnemyKind, ProjectileKind, TowerKind } from '../data/types';
import { type Livery, TINCTURE_HEX } from '../heraldry/arms';
import * as C from './palette';

export const ENEMY_DISPLAY_SCALE = 1.35;
export const BARREL_REST = Math.PI / 2 - 0.35;

export interface EnemyModel {
  root: THREE.Group;
  body: THREE.Group;
  materials: THREE.MeshStandardMaterial[];
  height: number;
  legs: THREE.Object3D[];
  weapon: THREE.Object3D | null;
  weaponRest: number;
  tail: THREE.Object3D | null;
  wings?: [THREE.Object3D, THREE.Object3D];
  wingTips?: [THREE.Object3D, THREE.Object3D];
  staff: THREE.Object3D | null;
  orb: THREE.Object3D | null;
  glow: THREE.MeshStandardMaterial | null;
}

export interface ClothRig {
  mesh: THREE.Mesh;
  base: Float32Array;
  kind: 'pennant' | 'banner';
}

export interface TowerModel {
  root: THREE.Group;
  turret: THREE.Object3D | null;
  spinner: THREE.Object3D | null;
  muzzleHeight: number;
  barrels: THREE.Object3D[];
  archers: THREE.Object3D[];
  glow: THREE.MeshStandardMaterial | null;
  glowBase: number;
  cloth: ClothRig[];
  drums: THREE.Object3D[];
}

export interface TowerLivery {
  colour: number;
  metal: number;
}

export function towerLivery(livery: Livery | null): TowerLivery | null {
  return livery && { colour: TINCTURE_HEX[livery.colour], metal: TINCTURE_HEX[livery.metal] };
}

export interface ProjectileModel {
  object: THREE.Object3D;
  fuse: THREE.Object3D | null;
}

const geometryCache = new Map<string, THREE.BufferGeometry>();
const sharedGeometries = new Set<THREE.BufferGeometry>();
const materialCache = new Map<string, THREE.Material>();
const sharedMaterials = new WeakSet<THREE.Material>();

function cached<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let geometry = geometryCache.get(key);
  if (!geometry) {
    geometry = make();
    geometryCache.set(key, geometry);
    sharedGeometries.add(geometry);
  }
  return geometry as T;
}

function sharedMaterial<T extends THREE.Material>(key: string, make: () => T): T {
  let material = materialCache.get(key);
  if (!material) {
    material = make();
    materialCache.set(key, material);
    sharedMaterials.add(material);
  }
  return material as T;
}

function standard(color: number, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.8, flatShading: true, ...extra });
}

const sharedStandard = (key: string, color: number, extra: THREE.MeshStandardMaterialParameters = {}) =>
  sharedMaterial(key, () => standard(color, extra));

const MIN_SHADOW_RADIUS = 0.07 / ENEMY_DISPLAY_SCALE;

function boundingRadius(geometry: THREE.BufferGeometry): number {
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  return geometry.boundingSphere!.radius;
}

function part(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, castShadow = true): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow && boundingRadius(geometry) >= MIN_SHADOW_RADIUS;
  return mesh;
}

function pivot(x: number, y: number, z: number, ...children: THREE.Object3D[]): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.add(...children);
  return group;
}

const box = (w: number, h: number, d: number) => cached(`box${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const sphere = (r: number, w = 10, h = 8) => cached(`sph${r},${w},${h}`, () => new THREE.SphereGeometry(r, w, h));
const cone = (r: number, h: number, s = 6) => cached(`cone${r},${h},${s}`, () => new THREE.ConeGeometry(r, h, s));
const cylinder = (rt: number, rb: number, h: number, s = 8) =>
  cached(`cyl${rt},${rb},${h},${s}`, () => new THREE.CylinderGeometry(rt, rb, h, s));
const capsule = (r: number, l: number) => cached(`cap${r},${l}`, () => new THREE.CapsuleGeometry(r, l, 3, 8));

let glowTexture: THREE.CanvasTexture | null = null;

export function radialGlowTexture(): THREE.CanvasTexture {
  if (glowTexture) return glowTexture;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [stop, alpha] of [
    [0, 1],
    [0.2, 0.85],
    [0.45, 0.4],
    [0.7, 0.12],
    [1, 0],
  ]) {
    gradient.addColorStop(stop, `rgba(255,255,255,${alpha})`);
  }
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  glowTexture = new THREE.CanvasTexture(canvas);
  glowTexture.colorSpace = THREE.SRGBColorSpace;
  return glowTexture;
}

function glowSprite(color: number, scale: number): THREE.Sprite {
  const material = sharedMaterial(
    `glow${color}`,
    () =>
      new THREE.SpriteMaterial({
        map: radialGlowTexture(),
        color,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        toneMapped: false,
        fog: false,
      }),
  );
  const sprite = new THREE.Sprite(material);
  sprite.scale.setScalar(scale);
  sprite.name = 'glow';
  sprite.raycast = () => {};
  return sprite;
}

export function createEnemyModel(kind: EnemyKind): EnemyModel {
  const builders: Record<EnemyKind, () => EnemyModel> = { goblin, wolf, orc, shaman, harpy, knight };
  const model = builders[kind]();
  model.body.scale.setScalar(ENEMY_DISPLAY_SCALE);
  model.height *= ENEMY_DISPLAY_SCALE;
  return model;
}

function enemyBase(): { root: THREE.Group; body: THREE.Group } {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  return { root, body };
}

const unrigged = (): Omit<EnemyModel, 'root' | 'body' | 'materials' | 'height'> => ({
  legs: [],
  weapon: null,
  weaponRest: 0,
  tail: null,
  staff: null,
  orb: null,
  glow: null,
});

function hips(material: THREE.Material, leg: THREE.BufferGeometry, hipY: number, positions: number[][]): THREE.Group[] {
  return positions.map(([x, z]) => pivot(x, hipY, z, part(leg, material, 0, -hipY / 2, 0)));
}

function goblin(): EnemyModel {
  const skin = standard(0x8fbf4a);
  const cloth = standard(0x7a4e2c);
  const metal = sharedStandard('goblin-metal', 0xc9ccd1, { metalness: 0.4, roughness: 0.5 });
  const eyes = sharedStandard('goblin-eyes', 0xffe14d, { emissive: 0x6b5200 });
  const { root, body } = enemyBase();
  const legs = hips(cloth, box(0.08, 0.16, 0.08), 0.16, [
    [-0.07, 0],
    [0.07, 0],
  ]);
  body.add(...legs, part(capsule(0.13, 0.12), cloth, 0, 0.3, 0));
  const earL = part(cone(0.06, 0.27, 4), skin, -0.17, 0.56, 0, false);
  const earR = part(cone(0.06, 0.27, 4), skin, 0.17, 0.56, 0, false);
  earL.rotation.z = Math.PI / 2.2;
  earR.rotation.z = -Math.PI / 2.2;
  body.add(part(sphere(0.14), skin, 0, 0.52, 0.02), earL, earR, part(cone(0.12, 0.16, 5), cloth, 0, 0.6, -0.04));
  body.add(part(sphere(0.025, 6, 4), eyes, -0.05, 0.55, 0.13, false), part(sphere(0.025, 6, 4), eyes, 0.05, 0.55, 0.13, false));
  const weapon = pivot(0.17, 0.3, 0, part(box(0.03, 0.03, 0.22), metal, 0, 0, 0.1, false));
  body.add(weapon);
  return { ...unrigged(), root, body, materials: [skin, cloth], height: 0.7, legs, weapon };
}

function wolf(): EnemyModel {
  const fur = standard(0x8a8478);
  const dark = standard(0x55504a);
  const eyes = sharedStandard('wolf-eyes', 0xffd36b, { emissive: 0x7a5200 });
  const { root, body } = enemyBase();
  const torso = part(capsule(0.12, 0.34), fur, 0, 0.28, 0);
  torso.rotation.x = Math.PI / 2;
  const legs = hips(dark, box(0.06, 0.2, 0.06), 0.2, [
    [-0.08, 0.16],
    [0.08, 0.16],
    [-0.08, -0.16],
    [0.08, -0.16],
  ]);
  body.add(torso, ...legs);
  body.add(part(box(0.16, 0.15, 0.25), fur, 0, 0.36, 0.33), part(box(0.09, 0.08, 0.15), dark, 0, 0.32, 0.46));
  body.add(part(cone(0.04, 0.1, 4), dark, -0.05, 0.47, 0.3, false), part(cone(0.04, 0.1, 4), dark, 0.05, 0.47, 0.3, false));
  body.add(part(sphere(0.02, 6, 4), eyes, -0.05, 0.39, 0.455, false), part(sphere(0.02, 6, 4), eyes, 0.05, 0.39, 0.455, false));
  const tailMesh = part(cone(0.05, 0.3, 5), fur, 0, 0, -0.12);
  tailMesh.rotation.x = -Math.PI / 2.6;
  const tail = pivot(0, 0.32, -0.2, tailMesh);
  body.add(tail);
  return { ...unrigged(), root, body, materials: [fur, dark], height: 0.55, legs, tail };
}

function shaman(): EnemyModel {
  const skin = standard(0x7da35a);
  const robe = standard(0x5b3f73);
  const bone = sharedStandard('shaman-bone', 0xece3cc);
  const timber = sharedStandard('shaman-staff', C.TIMBER_DARK);
  const glow = new THREE.MeshStandardMaterial({ color: 0xb8ff9a, emissive: 0x6cff4a, emissiveIntensity: 1.2 });
  const { root, body } = enemyBase();
  body.add(part(cone(0.24, 0.6, 7), robe, 0, 0.3, 0));
  body.add(part(capsule(0.13, 0.12), robe, 0, 0.62, 0));
  body.add(part(sphere(0.13), skin, 0, 0.84, 0.02));
  body.add(part(cone(0.12, 0.18, 5), bone, 0, 1.0, 0));
  const orb = part(sphere(0.06, 8, 6), glow, 0, 0.48, 0);
  orb.add(glowSprite(0x6cff4a, 0.35));
  const staff = pivot(0.22, 0.5, 0.06, part(cylinder(0.02, 0.025, 0.95, 5), timber, 0, -0.02, 0), orb);
  body.add(staff);
  return { ...unrigged(), root, body, materials: [skin, robe], height: 1.1, staff, orb, glow };
}

const WING_SPLIT = 0.3;
const wingLead = (x: number) => 0.08 - 0.12 * x;
const wingTrail = (x: number) => -0.16 + 0.2 * x;

function wingOutline(from: number, to: number, notchAt: number): [number, number][] {
  const notch = 0.03;
  return [
    [from, wingLead(from)],
    [to, wingLead(to)],
    [to, wingTrail(to)],
    [notchAt + notch, wingTrail(notchAt + notch)],
    [notchAt, wingTrail(notchAt) + 0.035],
    [notchAt - notch, wingTrail(notchAt - notch)],
    [from, wingTrail(from)],
  ];
}

function wingGeometry(side: number, piece: 'inner' | 'outer'): THREE.BufferGeometry {
  return cached(`wing${side}${piece}`, () => {
    const [from, to, notchAt] = piece === 'inner' ? [0, WING_SPLIT, 0.2] : [WING_SPLIT, 0.5, 0.4];
    const points = wingOutline(from, to, notchAt).map(([x, z]) => new THREE.Vector2((x - from) * side, -z));
    return new THREE.ShapeGeometry(new THREE.Shape(points)).rotateX(-Math.PI / 2);
  });
}

function harpy(): EnemyModel {
  const feathers = standard(0x8c5a7a, { side: THREE.DoubleSide });
  const skin = standard(0xd9a98c);
  const talon = sharedStandard('harpy-talon', 0xe8d48a);
  const { root, body } = enemyBase();
  const torso = part(capsule(0.12, 0.16), feathers, 0, 0, 0, false);
  torso.rotation.x = 0.5;
  body.add(torso, part(sphere(0.1), skin, 0, 0.17, 0.1, false));
  body.add(part(cone(0.03, 0.12, 4), talon, -0.06, -0.2, 0, false), part(cone(0.03, 0.12, 4), talon, 0.06, -0.2, 0, false));
  const makeWing = (side: number): [THREE.Object3D, THREE.Object3D] => {
    const tip = pivot(side * WING_SPLIT, 0, 0, part(wingGeometry(side, 'outer'), feathers, 0, 0, 0, false));
    const wing = pivot(side * 0.08, 0.05, 0, part(wingGeometry(side, 'inner'), feathers, 0, 0, 0, false), tip);
    body.add(wing);
    return [wing, tip];
  };
  const [left, leftTip] = makeWing(-1);
  const [right, rightTip] = makeWing(1);
  return {
    ...unrigged(),
    root,
    body,
    materials: [feathers, skin],
    height: 0.45,
    wings: [left, right],
    wingTips: [leftTip, rightTip],
  };
}

function orc(): EnemyModel {
  const skin = standard(0x5d7a3a);
  const leather = standard(0x5b3a22);
  const bone = sharedStandard('orc-bone', 0xece3cc);
  const iron = sharedStandard('orc-iron', C.IRON, { metalness: 0.5, roughness: 0.5 });
  const { root, body } = enemyBase();
  const legs = hips(leather, box(0.13, 0.24, 0.13), 0.24, [
    [-0.1, 0],
    [0.1, 0],
  ]);
  body.add(...legs, part(capsule(0.21, 0.2), skin, 0, 0.5, 0));
  body.add(part(box(0.46, 0.12, 0.3), leather, 0, 0.36, 0));
  body.add(part(sphere(0.12, 8, 6), leather, -0.24, 0.66, 0), part(sphere(0.12, 8, 6), leather, 0.24, 0.66, 0));
  body.add(part(sphere(0.16, 10, 8), skin, 0, 0.86, 0.04));
  body.add(part(cone(0.025, 0.09, 4), bone, -0.06, 0.8, 0.17, false), part(cone(0.025, 0.09, 4), bone, 0.06, 0.8, 0.17, false));
  body.add(part(cylinder(0.15, 0.17, 0.12, 8), iron, 0, 0.95, 0.02));
  for (const side of [-1, 1]) {
    const horn = part(cone(0.04, 0.18, 5), bone, side * 0.15, 1.0, 0, false);
    horn.rotation.z = -side * 0.9;
    body.add(horn);
  }
  const club = part(cylinder(0.06, 0.035, 0.5, 6), iron, 0, -0.1, 0.07);
  club.rotation.x = Math.PI / 3;
  const weapon = pivot(0.3, 0.55, 0.05, club);
  body.add(weapon);
  return { ...unrigged(), root, body, materials: [skin, leather], height: 1.1, legs, weapon };
}

function knight(): EnemyModel {
  const steel = standard(0xc3cad3, { metalness: 0.55, roughness: 0.35 });
  const dark = standard(0x6d7480, { metalness: 0.5, roughness: 0.45 });
  const plume = sharedStandard('knight-plume', C.GULES);
  const field = sharedStandard('knight-field', C.GULES);
  const charge = sharedStandard('knight-charge', C.OR, { metalness: 0.3, roughness: 0.5 });
  const { root, body } = enemyBase();
  const legs = hips(dark, box(0.13, 0.26, 0.14), 0.26, [
    [-0.1, 0],
    [0.1, 0],
  ]);
  body.add(...legs, part(capsule(0.2, 0.24), steel, 0, 0.52, 0));
  body.add(part(sphere(0.11, 8, 6), steel, -0.24, 0.7, 0), part(sphere(0.11, 8, 6), steel, 0.24, 0.7, 0));
  body.add(part(cylinder(0.14, 0.15, 0.24, 8), steel, 0, 0.92, 0));
  body.add(part(box(0.2, 0.025, 0.02), dark, 0, 0.94, 0.145, false));
  body.add(part(cone(0.06, 0.26, 5), plume, 0, 1.12, -0.04));
  const shield = part(box(0.05, 0.36, 0.28), field, -0.26, 0.5, 0.08);
  shield.add(part(box(0.06, 0.08, 0.08), charge, 0, 0, 0, false));
  body.add(shield);
  const weapon = pivot(0.27, 0.48, 0, part(box(0.03, 0.03, 0.48), steel, 0, 0, 0.18));
  body.add(weapon);
  return { ...unrigged(), root, body, materials: [steel, dark], height: 1.2, legs, weapon };
}

type TowerBuilder = (branch: number | null, tier: number, livery: TowerLivery | null) => TowerModel;

export function createTowerModel(kind: TowerKind, branch: number | null, tier: number, livery: TowerLivery | null = null): TowerModel {
  const builders: Record<TowerKind, TowerBuilder> = {
    watchtower,
    bombard,
    frost: frostTower,
    banner: warBanner,
  };
  const model = builders[kind](branch, tier, livery);
  model.root.traverse((o) => {
    if (o instanceof THREE.Mesh) o.receiveShadow = true;
  });
  return model;
}

const unadorned = (): Omit<TowerModel, 'root' | 'muzzleHeight'> => ({
  turret: null,
  spinner: null,
  barrels: [],
  archers: [],
  glow: null,
  glowBase: 0,
  cloth: [],
  drums: [],
});

function bannerColor(branch: number | null): number {
  return branch === null ? C.CANVAS : C.BRANCH_COLORS[branch];
}

function orMaterial(color: number = C.OR): THREE.MeshStandardMaterial {
  return standard(color, { metalness: 0.4, roughness: 0.4 });
}

function tierBand(material: THREE.Material, radius: number, y: number): THREE.Mesh {
  const r = radius * 1.02;
  return part(cylinder(r, r, 0.06, 8), material, 0, y, 0, false);
}

function crown(material: THREE.Material, y: number): THREE.Group {
  const group = pivot(0, y, 0, part(sphere(0.09, 8, 6), material));
  const axis = new THREE.Vector3();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const spike = part(cone(0.035, 0.1, 4), material, Math.cos(a) * 0.08, 0.07, Math.sin(a) * 0.08, false);
    spike.quaternion.setFromAxisAngle(axis.set(Math.sin(a), 0, -Math.cos(a)), 0.3);
    group.add(spike);
  }
  return group;
}

function clothMaterial(color: number): THREE.MeshStandardMaterial {
  return standard(color, { side: THREE.DoubleSide, flatShading: false });
}

function clothRig(geometry: THREE.BufferGeometry, material: THREE.Material, kind: ClothRig['kind']): ClothRig {
  geometry.computeVertexNormals();
  const mesh = part(geometry, material);
  return { mesh, base: Float32Array.from(geometry.attributes.position.array), kind };
}

const PENNANT_HOIST = 0.14;

function pennantCloth(fly: number, hoist: number): ClothRig {
  const length = 0.42;
  const plane = new THREE.PlaneGeometry(length, 0.26, 6, 2).translate(length / 2, 0, 0);
  const position = plane.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const t = x / length;
    position.setY(i, y * (1 - 0.55 * t));
    if (y === 0) position.setX(i, x - 0.12 * t ** 3);
  }
  const geometry = plane.toNonIndexed();
  plane.dispose();
  const corners = geometry.attributes.position;
  const colors = new Float32Array(corners.count * 3);
  const flyColor = new THREE.Color(fly);
  const hoistColor = new THREE.Color(hoist);
  for (let i = 0; i < corners.count; i += 3) {
    const centroid = (corners.getX(i) + corners.getX(i + 1) + corners.getX(i + 2)) / 3;
    const color = centroid < PENNANT_HOIST ? hoistColor : flyColor;
    for (let k = i; k < i + 3; k++) color.toArray(colors, k * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return clothRig(geometry, standard(0xffffff, { side: THREE.DoubleSide, flatShading: false, vertexColors: true }), 'pennant');
}

function bannerCloth(material: THREE.Material): ClothRig {
  const geometry = new THREE.PlaneGeometry(0.64, 0.85, 2, 6).translate(0, -0.425, 0);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    if (position.getX(i) === 0 && position.getY(i) < -0.84) position.setY(i, -1.05);
  }
  return clothRig(geometry, material, 'banner');
}

function pennant(fly: number, hoist: number, height: number, tier: number, or: THREE.Material, finial: THREE.Material): { group: THREE.Group; cloth: ClothRig } {
  const group = new THREE.Group();
  group.add(part(cylinder(0.018, 0.018, 0.6, 5), or, 0, height + 0.3, 0));
  const cloth = pennantCloth(fly, hoist);
  cloth.mesh.position.set(0.02, height + 0.58 - 0.13, 0);
  if (tier >= 2) {
    cloth.mesh.scale.setScalar(1.35);
    cloth.mesh.position.y = height + 0.58 - 0.13 * 1.35;
  }
  group.add(cloth.mesh);
  if (tier >= 2) group.add(part(sphere(0.05, 8, 6), finial, 0, height + 0.63, 0));
  return { group, cloth };
}

function watchtowerRoof(branch: number | null): number {
  if (branch === 0) return 0x3a4f86;
  if (branch === 1) return 0x8c3a30;
  return C.SLATE;
}

const greatBow = () =>
  cached('great-bow', () =>
    new THREE.TorusGeometry(0.26, 0.022, 4, 10, Math.PI * 0.9)
      .rotateZ(Math.PI * 0.55)
      .rotateY(Math.PI / 2)
      .translate(0, 0, -0.26 * Math.cos(Math.PI * 0.45)),
  );

function watchtower(branch: number | null, tier: number, livery: TowerLivery | null): TowerModel {
  const stone = standard(C.STONE);
  const timber = standard(C.TIMBER);
  const timberDark = standard(C.TIMBER_DARK);
  const roof = standard(watchtowerRoof(branch));
  const or = orMaterial();
  const root = new THREE.Group();
  const scale = 1 + tier * 0.08;
  const tall = branch === 0 ? 0.25 * tier : 0;

  root.add(part(cylinder(0.38, 0.44, 0.3, 6), stone, 0, 0.15, 0));
  const shaft = part(cylinder(0.22, 0.3, 1 + tall, 4), timber, 0, 0.8 + tall / 2, 0);
  shaft.rotation.y = Math.PI / 4;
  root.add(shaft);
  const deckY = 1.3 + tall;
  root.add(part(box(0.72, 0.1, 0.72), timberDark, 0, deckY, 0));
  if (tier >= 1) root.add(tierBand(or, 0.27, deckY - 0.35));
  for (const [x, z] of [
    [-0.32, -0.32],
    [0.32, -0.32],
    [-0.32, 0.32],
    [0.32, 0.32],
  ]) {
    root.add(part(box(0.06, 0.7, 0.06), timberDark, x, deckY + 0.4, z));
  }
  const roofMesh = part(cone(0.58, 0.45, 4), roof, 0, deckY + 0.95, 0);
  roofMesh.rotation.y = Math.PI / 4;
  root.add(roofMesh);
  if (tier >= 2) root.add(crown(or, deckY + 1.2));
  const fly = branch === null ? (livery?.colour ?? C.CANVAS) : bannerColor(branch);
  const finial = livery ? orMaterial(livery.metal) : or;
  const flag = pennant(fly, livery?.metal ?? fly, deckY + 1.15, tier, or, finial);
  root.add(flag.group);

  const turret = new THREE.Group();
  turret.position.y = deckY + 0.05;
  const tunic = standard(bannerColor(branch));
  const skin = standard(0xe0b48a);
  const archerCount = branch === 1 ? Math.min(1 + tier, 3) : 1;
  const archers: THREE.Object3D[] = [];
  for (let i = 0; i < archerCount; i++) {
    const archer = new THREE.Group();
    archer.position.x = (i - (archerCount - 1) / 2) * 0.22;
    archer.add(part(capsule(0.085, 0.14), tunic, 0, 0.17, 0));
    archer.add(part(sphere(0.075, 8, 6), skin, 0, 0.4, 0));
    const bow = part(cylinder(0.012, 0.012, 0.38, 4), timberDark, 0, 0.25, 0.12, false);
    bow.rotation.x = 0.2;
    archer.add(bow);
    turret.add(archer);
    archers.push(archer);
  }
  if (branch === 0 && tier >= 2) turret.add(part(greatBow(), timber, 0, 0.2, 0.2, false));
  root.add(turret);
  root.scale.setScalar(scale);
  return { ...unadorned(), root, turret, muzzleHeight: (deckY + 0.3) * scale, archers, cloth: [flag.cloth] };
}

function bombard(branch: number | null, tier: number): TowerModel {
  const stone = standard(C.STONE_DARK);
  const stoneLight = standard(C.STONE);
  const iron = standard(C.IRON, { metalness: 0.6, roughness: 0.4 });
  const brass = standard(C.OR, { metalness: 0.5, roughness: 0.4 });
  const root = new THREE.Group();
  const scale = 1 + tier * 0.07;

  root.add(part(cylinder(0.46, 0.52, 0.55, 8), stone, 0, 0.275, 0));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    root.add(part(box(0.16, 0.16, 0.12), stoneLight, Math.cos(a) * 0.44, 0.63, Math.sin(a) * 0.44));
  }
  root.add(part(cylinder(0.53, 0.53, 0.08, 8), standard(bannerColor(branch)), 0, 0.3, 0));
  if (tier >= 1) root.add(tierBand(brass, 0.5, 0.6));

  const turret = new THREE.Group();
  turret.position.y = 0.6;
  turret.add(part(box(0.34, 0.16, 0.42), standard(C.TIMBER_DARK), 0, 0.02, 0));
  const barrelRadius = branch === 0 ? 0.11 + tier * 0.025 : 0.1;
  const barrelLength = branch === 1 ? 0.55 : 0.7;
  const ringRadius = barrelRadius * 1.05;
  const ringOffsets = tier < 1 ? [] : branch === 0 && tier >= 2 ? [barrelLength / 2 - 0.07, -0.05] : [barrelLength / 2 - 0.07];
  const barrels: THREE.Object3D[] = [];
  for (const x of branch === 1 && tier >= 2 ? [-0.1, 0.1] : [0]) {
    const barrel = part(cylinder(barrelRadius * 0.85, barrelRadius, barrelLength, 10), iron, x, 0.16, 0.12);
    barrel.rotation.x = BARREL_REST;
    for (const y of ringOffsets) barrel.add(part(cylinder(ringRadius, ringRadius, 0.05, 10), brass, 0, y, 0, false));
    turret.add(barrel);
    barrels.push(barrel);
  }
  root.add(turret);
  root.scale.setScalar(scale);
  return { ...unadorned(), root, turret, muzzleHeight: 0.85 * scale, barrels };
}

function frostTower(branch: number | null, tier: number): TowerModel {
  const stone = standard(0xc9d3dc);
  const trim = standard(bannerColor(branch));
  const or = orMaterial();
  const glowBase = 0.55 + tier * 0.2;
  const crystal = new THREE.MeshStandardMaterial({
    color: 0xbff1ff,
    emissive: C.FROST_GLOW,
    emissiveIntensity: glowBase,
    roughness: 0.15,
    metalness: 0.1,
    flatShading: true,
    transparent: true,
    opacity: 0.92,
  });
  const root = new THREE.Group();
  const scale = 1 + tier * 0.06;

  root.add(part(cylinder(0.36, 0.42, 0.22, 6), stone, 0, 0.11, 0));
  root.add(part(cylinder(0.37, 0.37, 0.06, 6), trim, 0, 0.25, 0));
  if (tier >= 1) root.add(tierBand(or, 0.25, 0.32));
  root.add(part(cylinder(0.14, 0.22, 0.9, 6), stone, 0, 0.72, 0));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const fin = part(box(0.06, 0.6, 0.18), stone, Math.cos(a) * 0.2, 0.6, Math.sin(a) * 0.2);
    fin.rotation.y = -a;
    root.add(fin);
  }
  if (tier >= 2) root.add(crown(or, 1.22));

  const spinner = new THREE.Group();
  spinner.position.y = 1.5;
  const core = part(cached('octa', () => new THREE.OctahedronGeometry(0.22, 0)), crystal);
  core.scale.set(1, 1.7, 1);
  spinner.add(core, glowSprite(C.FROST_GLOW, 0.9 + 0.15 * tier));
  const shardCount = tier === 0 ? 0 : branch === 1 ? 3 + tier * 2 : 2 + tier;
  for (let i = 0; i < shardCount; i++) {
    const a = (i / shardCount) * Math.PI * 2;
    const shard = part(cached('octa-s', () => new THREE.OctahedronGeometry(0.07, 0)), crystal, Math.cos(a) * 0.38, 0, Math.sin(a) * 0.38);
    shard.scale.set(1, branch === 1 ? 2.2 : 1.4, 1);
    spinner.add(shard);
  }
  root.add(spinner);
  root.scale.setScalar(scale);
  return { ...unadorned(), root, spinner, muzzleHeight: 1.5 * scale, glow: crystal, glowBase };
}

const TITHE_STACKS: [number, number][] = [
  [-0.2, 0.12],
  [0.2, 0.12],
  [-0.13, -0.2],
  [0.13, -0.2],
];

function warDrums(tier: number): THREE.Mesh[] {
  const skin = standard(C.GULES);
  const drums: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    drums.push(part(cylinder(0.14, 0.14, 0.18, 10), skin, side * 0.42, 0.29, 0.1));
    if (tier >= 2) drums.push(part(cylinder(0.14, 0.14, 0.18, 10), skin, side * 0.4, 0.57, 0.06));
  }
  for (const drum of drums) drum.rotation.z = Math.PI / 2;
  return drums;
}

function titheHall(tier: number, or: THREE.Material): THREE.Object3D[] {
  const stacks = TITHE_STACKS.slice(0, tier >= 2 ? 4 : 1 + tier).map(([x, z], i) => {
    const height = 0.06 + 0.03 * (i % 2);
    return part(cylinder(0.07, 0.07, height, 10), or, x, 0.2 + height / 2, z);
  });
  if (tier < 2) return stacks;
  const chest = part(box(0.18, 0.12, 0.12), standard(C.TIMBER_DARK), 0, 0.26, 0.2);
  chest.add(part(box(0.19, 0.025, 0.13), or, 0, 0.05, 0, false));
  return [...stacks, chest];
}

function warBanner(branch: number | null, tier: number, livery: TowerLivery | null): TowerModel {
  const stone = standard(C.STONE);
  const timber = standard(C.TIMBER_DARK);
  const or = orMaterial();
  const root = new THREE.Group();
  const scale = 1 + tier * 0.08;

  root.add(part(cylinder(0.32, 0.38, 0.2, 8), stone, 0, 0.1, 0));
  root.add(part(cylinder(0.035, 0.045, 2, 6), timber, 0, 1.1, 0));
  root.add(part(box(0.7, 0.04, 0.04), timber, 0, 1.95, 0));
  root.add(part(sphere(tier >= 2 ? 0.1 : 0.06, 8, 6), or, 0, 2.12, 0));
  if (tier >= 2) root.add(crown(or, 2.22));

  const flag = new THREE.Group();
  flag.position.y = 1.93;
  const base = branch === null;
  const cloth = bannerCloth(clothMaterial(base ? (livery?.colour ?? C.CANVAS) : bannerColor(branch)));
  const charge = part(cached('octa-charge', () => new THREE.OctahedronGeometry(0.12, 0)), base ? standard(livery?.metal ?? C.WOAD) : or, 0, -0.45, 0.01);
  charge.scale.z = 0.2;
  flag.add(cloth.mesh, charge);
  root.add(flag);

  const drums = branch === 0 ? warDrums(tier) : [];
  if (branch === 0) root.add(...drums);
  if (branch === 1) root.add(...titheHall(tier, or));
  root.scale.setScalar(scale);
  return { ...unadorned(), root, muzzleHeight: 1.5 * scale, cloth: [cloth], drums };
}

function arrowGeometry(): THREE.BufferGeometry {
  return cached('arrow', () =>
    mergeColored([
      [new THREE.CylinderGeometry(0.012, 0.012, 0.4, 4).rotateX(Math.PI / 2), C.TIMBER],
      [new THREE.ConeGeometry(0.03, 0.08, 4).rotateX(Math.PI / 2).translate(0, 0, 0.22), 0xcfd3d8],
      [new THREE.BoxGeometry(0.06, 0.005, 0.08).translate(0, 0, -0.17), 0xf2ece0],
    ]),
  );
}

function mergeColored(parts: [THREE.BufferGeometry, number][]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const color = new THREE.Color();
  for (const [source, hex] of parts) {
    const geometry = source.toNonIndexed();
    color.setHex(hex);
    positions.push(...geometry.attributes.position.array);
    normals.push(...geometry.attributes.normal.array);
    for (let i = 0; i < geometry.attributes.position.count; i++) colors.push(color.r, color.g, color.b);
    geometry.dispose();
    source.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return merged;
}

function arrowModel(): ProjectileModel {
  const material = sharedMaterial('arrow', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, flatShading: true }));
  const streakMaterial = sharedMaterial(
    'arrow-streak',
    () =>
      new THREE.MeshBasicMaterial({
        color: 0xfff4d6,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
      }),
  );
  const arrow = part(arrowGeometry(), material, 0, 0, 0, false);
  const streak = part(cached('arrow-streak', () => new THREE.PlaneGeometry(0.06, 0.55)), streakMaterial, 0, 0, -0.35, false);
  streak.rotation.x = -Math.PI / 2;
  arrow.add(streak);
  return { object: arrow, fuse: null };
}

function shellModel(): ProjectileModel {
  const body = sharedStandard('shell', 0x2b2e33, { metalness: 0.6, roughness: 0.35 });
  const fuseMaterial = sharedMaterial('shell-fuse', () => new THREE.MeshBasicMaterial({ color: 0xffb347 }));
  const shell = part(sphere(0.11, 10, 8), body);
  const fuse = part(sphere(0.035, 6, 4), fuseMaterial, 0, 0.1, 0, false);
  fuse.add(glowSprite(0xffb347, 0.25));
  shell.add(fuse);
  return { object: shell, fuse };
}

function frostBoltModel(): ProjectileModel {
  const material = sharedMaterial(
    'frost-bolt',
    () => new THREE.MeshStandardMaterial({ color: 0xdff8ff, emissive: C.FROST_GLOW, emissiveIntensity: 1.2, flatShading: true }),
  );
  const bolt = part(
    cached('octa-bolt', () => new THREE.OctahedronGeometry(0.1, 0)),
    material,
    0,
    0,
    0,
    false,
  );
  bolt.add(glowSprite(C.FROST_GLOW, 0.45));
  return { object: bolt, fuse: null };
}

export function createProjectileModel(kind: ProjectileKind): ProjectileModel {
  switch (kind) {
    case 'arrow':
      return arrowModel();
    case 'shell':
      return shellModel();
    case 'frost':
      return frostBoltModel();
  }
}

export function disposeMaterials(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      const materials = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of materials) if (!sharedMaterials.has(m)) m.dispose();
      if (!sharedGeometries.has(o.geometry)) o.geometry.dispose();
    }
  });
}
