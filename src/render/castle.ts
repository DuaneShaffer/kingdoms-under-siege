import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SHIELD_SLOTS, WALL_SHIELDS, WOUNDS, type WoundKind } from '../data/keep';
import { type Arms, liveryOf, TINCTURE_HEX } from '../heraldry/arms';
import { INK } from '../heraldry/art';
import { blazonOf } from '../heraldry/blazon';
import { rehung, shieldsAt, woundsAt } from '../keep';
import { seededRandom } from '../sim/math';
import type { Game } from '../sim/game';
import { bannerOfArmsTexture } from './armsTexture';
import { YAW } from './cameraAngles';
import { PRESETS } from './daylight';
import { easeInOutSine, easeOutBack, easeOutCubic } from './easing';
import { CASTLE, HEATER, heaterOutline, SALLY_PORT, SHIELD_LAYOUT, type ShieldSlot, WOUND_SPOTS } from './keepLayout';
import * as C from './palette';
import { flagHeading, windState } from './wind';

const CHIMNEY_TOP = new THREE.Vector3(0.3, 2.55, -0.25);
const PUFF_INTERVAL = 0.6;
const PUFF_LIFE = 3.5;
const PUFF_DRIFT = 0.1;
const MERLON_SPACING = 0.32;
const FLAG_WIDTH = 0.6;
const FLAG_HEIGHT = 0.36;
const FLAG_COLUMNS = 10;
const FLAG_ROWS = 4;
const FLAG_TURN_RATE = 5;
const PENNANT_SWING = 0.25;
const TORN = { amplitude: 0.5, speed: 0.6, droop: -0.3, pennantSwing: 0.4 } as const;
const SNAP = { seconds: 1.2, amplitude: 1.3, speed: 1.8 } as const;
const DOOR = { open: -1.3, opening: 0.2, hold: 0.8, closing: 0.4, hingeZ: -0.225 } as const;
const RIM_SCALE = 1.12;
const GHOST_SCALE = 0.94;
const GHOST_STONE = 0x9a958b;
const GHOST_Z = CASTLE.half + CASTLE.wallThickness / 2 + 0.002;
const PEG_SIZE = 0.022;
const BURNT_ROOF = 0x3b302b;
const BURNT_SHARE = 0.65;
const EMBER = 0xff5a1f;
const EMBER_GLOW = 0.08;
const HIT_GLOW = 0.35;
const ROOF_FLAME_SIZE = 1.8;
const CRACK_Z = CASTLE.keepHalf + 0.004;
const CRACK_WIDTH = 0.022;
const CRACK_PATH: readonly (readonly [number, number])[] = [
  [0.18, 1.72],
  [0.24, 1.5],
  [0.15, 1.32],
  [0.1, 1.05],
  [0.2, 0.78],
  [0.12, 0.52],
];
const CRACK_BRANCH: readonly (readonly [number, number])[] = [
  [0.15, 1.32],
  [0, 1.2],
];
const RUBBLE_AT = { x: -0.88, y: 0.06, z: 0.15 } as const;
const REHANG_LIFT_Z = 0.1;
const REHANG_SWING = { rate: 14, angle: 0.25 } as const;
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const UNIT = new THREE.Vector3(1, 1, 1);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

export const REHANG = { drop: 0.3, seconds: 0.45, stagger: 0.14, minDelay: 1.2 } as const;

export interface ShieldDrop {
  x: number;
  y: number;
  z: number;
  yaw: number;
  tilt: number;
  field: number;
  charge: number;
}

export interface WoundOpening {
  kind: WoundKind;
  x: number;
  y: number;
  z: number;
}

export interface KeepView {
  show(lives: number): void;
  fall(livesLeft: number): ShieldDrop[];
  rehang(from: number, to: number, instant: boolean): number;
  wound(lives: number): WoundOpening[];
  sally(): void;
}

export interface CastleView {
  group: THREE.Group;
  keep: KeepView;
  animate(t: number, dt: number): void;
  setHit(amount: number): void;
  setArms(arms: Arms | null): void;
  setWindowGlow(glow: number): void;
}

let plainGules: THREE.CanvasTexture | null = null;

export function isPlainGules(map: THREE.Texture): boolean {
  return map === plainGules;
}

function plainGulesTexture(): THREE.CanvasTexture {
  if (!plainGules) {
    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 4;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = `#${C.GULES.toString(16).padStart(6, '0')}`;
    ctx.fillRect(0, 0, 4, 4);
    plainGules = new THREE.CanvasTexture(canvas);
    plainGules.colorSpace = THREE.SRGBColorSpace;
  }
  return plainGules;
}

export function armsFlagMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0xffffff, map: plainGulesTexture(), roughness: 0.8, side: THREE.DoubleSide });
}

export function brazierIron(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: C.IRON, roughness: 0.6, metalness: 0.4, flatShading: true });
}

export function flameTongues(): { geometry: THREE.BufferGeometry; material: THREE.MeshBasicMaterial }[] {
  return [
    { geometry: new THREE.ConeGeometry(0.08, 0.26, 5).translate(0, 0.13, 0), material: new THREE.MeshBasicMaterial({ color: 0xff9a3a }) },
    { geometry: new THREE.ConeGeometry(0.05, 0.18, 5).translate(0, 0.09, 0), material: new THREE.MeshBasicMaterial({ color: 0xffd36b }) },
  ];
}

export function flicker(flame: THREE.Object3D, t: number, i: number, size: number): void {
  const girth = size * (1 - 0.08 * Math.sin(t * 11 + i));
  flame.scale.set(girth, size * (1 + 0.18 * Math.sin(t * 13 + i) + 0.1 * Math.sin(t * 7.3 + 2 * i)), girth);
}

const SHIELD_PARTS = {
  rim: { depth: 0.012, back: HEATER.depth - 0.006 - 0.012, scale: RIM_SCALE },
  face: { depth: HEATER.depth, back: 0, scale: 1 },
  half: { depth: 0.004, back: HEATER.depth + 0.002 - 0.004, scale: 1 },
} as const;

export function heaterGeometry(part: keyof typeof SHIELD_PARTS): THREE.ExtrudeGeometry {
  const outline = heaterOutline();
  const { depth, back, scale } = SHIELD_PARTS[part];
  const points = part === 'half' ? dexterHalf(outline) : outline;
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x * scale, y * scale)));
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, 0, back);
}

function dexterHalf(outline: [number, number][]): [number, number][] {
  const [first] = outline;
  const point = outline.findIndex(([x, y]) => x === 0 && y < 0);
  return [first, [0, first[1]], ...outline.slice(point)];
}

export function buildCastle(game: Game): CastleView {
  const castle = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: C.STONE, roughness: 0.85, flatShading: true });
  const stoneDark = new THREE.MeshStandardMaterial({ color: C.STONE_DARK, roughness: 0.9, flatShading: true });
  const roof = new THREE.MeshStandardMaterial({ color: C.SLATE, roughness: 0.7, flatShading: true });
  const gules = new THREE.MeshStandardMaterial({ color: C.GULES, roughness: 0.8, side: THREE.DoubleSide });
  const orCloth = new THREE.MeshStandardMaterial({ color: C.OR, roughness: 0.8, side: THREE.DoubleSide });
  const flagCloth = armsFlagMaterial();
  const or = new THREE.MeshStandardMaterial({ color: C.OR, roughness: 0.5, metalness: 0.3 });
  const doorWood = new THREE.MeshStandardMaterial({ color: 0x2a1d14 });

  const keep = new THREE.Mesh(new THREE.BoxGeometry(CASTLE.keepHalf * 2, 1.8, CASTLE.keepHalf * 2), stone);
  keep.position.y = 0.9;
  const keepRoof = new THREE.Mesh(new THREE.ConeGeometry(1.05, 0.9, 4), roof);
  keepRoof.position.y = 2.25;
  keepRoof.rotation.y = Math.PI / 4;
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.35, 0.16), stoneDark);
  chimney.position.set(CHIMNEY_TOP.x, 2.35, CHIMNEY_TOP.z);
  castle.add(keep, keepRoof, chimney);

  const { half, wallHeight, wallThickness, gatehouseHeight } = CASTLE;
  for (const [x, z, w, d] of [
    [0, -half, half * 2, wallThickness],
    [0, half, half * 2, wallThickness],
    [half, 0, wallThickness, half * 2],
  ] as const) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, wallHeight, d), stoneDark);
    wall.position.set(x, wallHeight / 2, z);
    castle.add(wall);
  }
  for (const z of [-half, half]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(wallThickness, wallHeight, half - 0.45), stoneDark);
    wall.position.set(-half, wallHeight / 2, z * 0.62);
    castle.add(wall);
  }
  const gatehouse = new THREE.Mesh(new THREE.BoxGeometry(0.4, gatehouseHeight, 0.95), stone);
  gatehouse.position.set(-half, gatehouseHeight / 2, 0);
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.6, 0.45), doorWood);
  door.position.set(0, SALLY_PORT.y, -DOOR.hingeZ);
  const hinge = new THREE.Group();
  hinge.position.set(SALLY_PORT.x, 0, SALLY_PORT.z + DOOR.hingeZ);
  hinge.add(door);
  castle.add(gatehouse, hinge, new THREE.Mesh(buildMerlons(half, wallHeight, gatehouseHeight), stoneDark));
  const glass = addWindows(castle, PRESETS[game.level.lighting].windowGlow);

  for (const [x, z] of [
    [-half, -half],
    [half, -half],
    [-half, half],
    [half, half],
  ]) {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 1.6, 8), stone);
    tower.position.set(x, 0.8, z);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.7, 8), roof);
    cap.position.set(x, 1.95, z);
    castle.add(tower, cap);
  }
  const pennants = [buildPennant(-half, half, gules, or), buildPennant(half, half, orCloth, or)];
  castle.add(...pennants);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 5), or);
  pole.position.y = 3.1;
  const flagGeometry = new THREE.PlaneGeometry(FLAG_WIDTH, FLAG_HEIGHT, FLAG_COLUMNS, FLAG_ROWS).translate(FLAG_WIDTH / 2, 0, 0);
  const flag = new THREE.Mesh(flagGeometry, flagCloth);
  flag.position.set(0.02, 3.4, 0);
  const whole = flagShape(flagGeometry, null);
  const torn = flagShape(flagGeometry, tearLine());
  castle.add(pole, flag);

  const rubble = new THREE.Mesh(buildRubble(), stoneDark);
  castle.add(rubble);

  castle.traverse((o) => {
    o.castShadow = true;
    o.receiveShadow = true;
  });
  const puffs = buildChimneySmoke();
  castle.add(...puffs);

  const crack = new THREE.Mesh(buildCrack(), doorWood);
  const burningRoof = roof.clone();
  burningRoof.color.lerp(new THREE.Color(BURNT_ROOF), BURNT_SHARE);
  const ember = new THREE.Color(EMBER).multiplyScalar(EMBER_GLOW);
  burningRoof.emissive.copy(ember);
  const tongues = flameTongues();
  const roofFlames = WOUND_SPOTS.burning.map(([x, y, z]) => {
    const cluster = new THREE.Group();
    cluster.position.set(x, y, z);
    cluster.add(...tongues.map((tongue) => new THREE.Mesh(tongue.geometry, tongue.material)));
    return cluster;
  });
  const ghosts = new THREE.Mesh(buildGhosts(), new THREE.MeshStandardMaterial({ color: GHOST_STONE, roughness: 0.9, flatShading: true }));
  const pegs = new THREE.Mesh(buildPegs(), brazierIron());
  const shieldMaterial = new THREE.MeshStandardMaterial({ roughness: 0.75, flatShading: true });
  const [rims, faces, halves] = (['rim', 'face', 'half'] as const).map((part) => {
    const mesh = new THREE.InstancedMesh(heaterGeometry(part), shieldMaterial, SHIELD_SLOTS);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    return mesh;
  });
  const inkColor = new THREE.Color(INK);
  for (let i = 0; i < SHIELD_SLOTS; i++) rims.setColorAt(i, inkColor);
  castle.add(crack, ...roofFlames, ghosts, pegs, rims, faces, halves);
  for (const o of [crack, ghosts, pegs, rims, faces, halves]) {
    o.castShadow = false;
    o.receiveShadow = true;
  }
  for (const cluster of roofFlames) cluster.traverse((o) => (o.castShadow = false));
  castle.position.set(game.castle.x, 0, game.castle.z);

  const hitMaterials = [stone, stoneDark, roof];
  const hit = new THREE.Color();
  const slotMatrices = SHIELD_LAYOUT.map(slotMatrix);
  const shown = new Uint8Array(SHIELD_SLOTS);
  const tinctures = { colour: C.GULES, metal: C.OR };
  const queue: { slot: number; age: number }[] = [];
  const scratch = { matrix: new THREE.Matrix4(), position: new THREE.Vector3(), swing: new THREE.Quaternion(), rotation: new THREE.Quaternion() };
  let shieldsDirty = false;
  let healTo: number | null = null;
  let popIn = false;
  let woundLevel = 0;
  let isTorn = false;
  let sallyAge = Infinity;
  let snapLeft = 0;
  let flagYaw = 0;
  let snapFlag = true;
  let flagPhase = 0;
  let shownBlazon = '';

  const writeSlot = (slot: number, matrix: THREE.Matrix4) => {
    rims.setMatrixAt(slot, matrix);
    faces.setMatrixAt(slot, matrix);
    halves.setMatrixAt(slot, matrix);
    shieldsDirty = true;
  };
  const setShown = (slot: number, on: boolean) => {
    shown[slot] = on ? 1 : 0;
    writeSlot(slot, on ? slotMatrices[slot] : HIDDEN);
  };
  const flushShields = () => {
    if (!shieldsDirty) return;
    shieldsDirty = false;
    for (const mesh of [rims, faces, halves]) mesh.instanceMatrix.needsUpdate = true;
  };
  const paintShields = () => {
    const colour = new THREE.Color(tinctures.colour);
    const metal = new THREE.Color(tinctures.metal);
    for (let i = 0; i < SHIELD_SLOTS; i++) {
      faces.setColorAt(i, i % 2 ? metal : colour);
      halves.setColorAt(i, i % 2 ? colour : metal);
    }
    faces.instanceColor!.needsUpdate = true;
    halves.instanceColor!.needsUpdate = true;
  };
  const setTorn = (on: boolean) => {
    if (on === isTorn) return;
    isTorn = on;
    const shape = on ? torn : whole;
    const position = flagGeometry.attributes.position as THREE.BufferAttribute;
    const uv = flagGeometry.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < position.count; i++) {
      position.setXY(i, shape.rest[i * 3], shape.rest[i * 3 + 1]);
      uv.setX(i, shape.uv[i * 2]);
    }
    position.needsUpdate = true;
    uv.needsUpdate = true;
    flag.rotation.z = on ? TORN.droop : 0;
  };
  const applyWounds = (level: number) => {
    woundLevel = level;
    crack.visible = rubble.visible = level >= 1;
    keepRoof.material = level >= 2 ? burningRoof : roof;
    for (const cluster of roofFlames) cluster.visible = level >= 2;
    setTorn(level >= 3);
  };
  const toWorld = (x: number, y: number, z: number) => ({ x: castle.position.x + x, y, z: castle.position.z + z });

  const keepView: KeepView = {
    show(lives) {
      const count = shieldsAt(lives);
      queue.length = 0;
      healTo = null;
      for (let slot = 0; slot < SHIELD_SLOTS; slot++) setShown(slot, slot < count);
      flushShields();
      applyWounds(woundsAt(lives));
      sallyAge = Infinity;
      snapLeft = 0;
      hinge.rotation.y = 0;
      snapFlag = true;
    },
    fall(livesLeft) {
      const drops: ShieldDrop[] = [];
      for (let q = queue.length - 1; q >= 0; q--) if (queue[q].slot >= livesLeft) queue.splice(q, 1);
      for (let slot = SHIELD_SLOTS - 1; slot >= Math.max(0, livesLeft); slot--) {
        if (!shown[slot]) continue;
        const s = SHIELD_LAYOUT[slot];
        const face = slot % 2 ? tinctures.metal : tinctures.colour;
        const charge = slot % 2 ? tinctures.colour : tinctures.metal;
        drops.push({ ...toWorld(s.x, s.y, s.z), yaw: s.yaw, tilt: s.tilt, field: face, charge });
        setShown(slot, false);
      }
      flushShields();
      return drops;
    },
    rehang(from, to, instant) {
      const slots = rehung(from, to);
      queue.length = 0;
      slots.forEach((slot, k) => {
        queue.push({ slot, age: -k * REHANG.stagger });
        setShown(slot, false);
      });
      flushShields();
      popIn = instant;
      healTo = woundsAt(to);
      if (!slots.length) {
        applyWounds(Math.min(woundLevel, healTo));
        healTo = null;
      }
      return slots.length;
    },
    wound(lives) {
      const level = woundsAt(lives);
      if (healTo !== null) healTo = Math.max(healTo, level);
      if (level <= woundLevel) return [];
      const opened = WOUNDS.slice(woundLevel, level).map(({ kind }) => {
        const [x, y, z] = WOUND_SPOTS[kind][0];
        return { kind, ...toWorld(x, y, z) };
      });
      applyWounds(level);
      return opened;
    },
    sally() {
      sallyAge = 0;
      snapLeft = SNAP.seconds;
    },
  };

  const animateRehang = (dt: number) => {
    if (!queue.length) return;
    for (let q = 0; q < queue.length; ) {
      const item = queue[q];
      item.age += dt;
      if (item.age < 0) {
        q++;
        continue;
      }
      shown[item.slot] = 1;
      if (popIn || item.age >= REHANG.seconds) {
        writeSlot(item.slot, slotMatrices[item.slot]);
        queue.splice(q, 1);
        continue;
      }
      const away = 1 - easeOutBack(item.age / REHANG.seconds);
      const s = SHIELD_LAYOUT[item.slot];
      scratch.position.set(s.x, s.y + REHANG.drop * away, s.z + REHANG_LIFT_Z * away);
      scratch.swing.setFromAxisAngle(Z_AXIS, Math.sin(item.age * REHANG_SWING.rate) * REHANG_SWING.angle * away);
      scratch.rotation.setFromEuler(slotEuler(s)).multiply(scratch.swing);
      writeSlot(item.slot, scratch.matrix.compose(scratch.position, scratch.rotation, UNIT));
      q++;
    }
    if (!queue.length && healTo !== null) {
      applyWounds(Math.min(woundLevel, healTo));
      healTo = null;
    }
  };

  const animateSally = (dt: number) => {
    snapLeft = Math.max(0, snapLeft - dt);
    if (sallyAge === Infinity) return;
    sallyAge += dt;
    const closingAt = DOOR.opening + DOOR.hold;
    let open = 0;
    if (sallyAge < DOOR.opening) open = easeOutCubic(sallyAge / DOOR.opening);
    else if (sallyAge < closingAt) open = 1;
    else if (sallyAge < closingAt + DOOR.closing) open = 1 - easeInOutSine((sallyAge - closingAt) / DOOR.closing);
    else sallyAge = Infinity;
    hinge.rotation.y = DOOR.open * open;
  };

  const animateFlag = (t: number, dt: number) => {
    const target = flagHeading(windState.x, windState.z, YAW);
    flagYaw = snapFlag ? target : flagYaw + wrapAngle(target - flagYaw) * (1 - Math.exp(-dt * FLAG_TURN_RATE));
    if (dt > 0) snapFlag = false;
    flag.rotation.y = flagYaw;
    const snapping = snapLeft > 0;
    const speed = snapping ? SNAP.speed : isTorn ? TORN.speed : 1;
    flagPhase += dt * (speed - 1);
    waveFlag(flag, (isTorn ? torn : whole).rest, t + flagPhase, snapping ? SNAP.amplitude : isTorn ? TORN.amplitude : 1);
  };

  keepView.show(WALL_SHIELDS);
  paintShields();

  return {
    group: castle,
    keep: keepView,
    animate(t, dt) {
      animateFlag(t, dt);
      const downwind = Math.atan2(-windState.z, windState.x);
      const swing = PENNANT_SWING * (isTorn ? TORN.pennantSwing : 1);
      pennants.forEach((pennant, i) => (pennant.rotation.y = downwind + Math.sin(t * 2.3 + i) * swing));
      driftSmoke(puffs, t);
      if (woundLevel >= 2) roofFlames.forEach((cluster, k) => cluster.children.forEach((flame, i) => flicker(flame, t, k * 2 + i, ROOF_FLAME_SIZE)));
      animateRehang(dt);
      animateSally(dt);
      flushShields();
    },
    setHit(amount) {
      hit.setHex(C.GULES).multiplyScalar(HIT_GLOW * Math.min(1, amount));
      for (const m of hitMaterials) m.emissive.copy(hit);
      burningRoof.emissive.copy(ember).add(hit);
    },
    setArms(arms) {
      const blazon = arms ? blazonOf(arms) : '';
      if (blazon === shownBlazon) return;
      shownBlazon = blazon;
      const livery = arms && liveryOf(arms);
      gules.color.setHex(arms?.chief ? TINCTURE_HEX[arms.chief.tincture] : C.GULES);
      orCloth.color.setHex(livery ? TINCTURE_HEX[livery.metal] : C.OR);
      tinctures.colour = livery ? TINCTURE_HEX[livery.colour] : C.GULES;
      tinctures.metal = livery ? TINCTURE_HEX[livery.metal] : C.OR;
      paintShields();
      const previous = flagCloth.map;
      flagCloth.map = livery ? bannerOfArmsTexture(arms) : plainGulesTexture();
      if (previous && previous !== plainGules) previous.dispose();
    },
    setWindowGlow(glow) {
      glass.emissiveIntensity = glow;
    },
  };
}

function wrapAngle(angle: number): number {
  return angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI));
}

const slotEulerScratch = new THREE.Euler();

function slotEuler(slot: ShieldSlot): THREE.Euler {
  return slotEulerScratch.set(-slot.tilt, slot.yaw, 0, 'YXZ');
}

function slotMatrix(slot: ShieldSlot): THREE.Matrix4 {
  return new THREE.Matrix4().compose(new THREE.Vector3(slot.x, slot.y, slot.z), new THREE.Quaternion().setFromEuler(slotEuler(slot)), UNIT);
}

function mergedSlots(make: () => THREE.BufferGeometry, place: (slot: ShieldSlot) => [number, number, number]): THREE.BufferGeometry {
  const parts = SHIELD_LAYOUT.filter((slot) => slot.row !== 'reserve').map((slot) => make().translate(...place(slot)));
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}

function buildGhosts(): THREE.BufferGeometry {
  const shape = new THREE.Shape(heaterOutline().map(([x, y]) => new THREE.Vector2(x * GHOST_SCALE, y * GHOST_SCALE)));
  return mergedSlots(
    () => new THREE.ShapeGeometry(shape),
    (slot) => [slot.x, slot.y, GHOST_Z],
  );
}

function buildPegs(): THREE.BufferGeometry {
  return mergedSlots(
    () => new THREE.BoxGeometry(PEG_SIZE, PEG_SIZE, PEG_SIZE),
    (slot) => [slot.x, slot.y + HEATER.height / 2, GHOST_Z + PEG_SIZE / 2],
  );
}

function buildCrack(): THREE.BufferGeometry {
  const segments: THREE.BufferGeometry[] = [];
  for (const path of [CRACK_PATH, CRACK_BRANCH]) {
    for (let i = 1; i < path.length; i++) {
      const [x0, y0] = path[i - 1];
      const [x1, y1] = path[i];
      const length = Math.hypot(x1 - x0, y1 - y0) + CRACK_WIDTH;
      segments.push(
        new THREE.BoxGeometry(length, CRACK_WIDTH, 0.006)
          .rotateZ(Math.atan2(y1 - y0, x1 - x0))
          .translate((x0 + x1) / 2, (y0 + y1) / 2, CRACK_Z),
      );
    }
  }
  const merged = mergeGeometries(segments);
  for (const segment of segments) segment.dispose();
  return merged;
}

function buildRubble(): THREE.BufferGeometry {
  const random = seededRandom(1414);
  const blocks = Array.from({ length: 4 }, () => {
    const size = 0.12 + random() * 0.06;
    return new THREE.BoxGeometry(size, size * 0.75, size)
      .rotateX((random() - 0.5) * 0.6)
      .rotateY(random() * Math.PI)
      .rotateZ((random() - 0.5) * 0.6)
      .translate(RUBBLE_AT.x + (random() - 0.5) * 0.32, RUBBLE_AT.y + random() * 0.03, RUBBLE_AT.z + (random() - 0.5) * 0.28);
  });
  const merged = mergeGeometries(blocks);
  for (const block of blocks) block.dispose();
  return merged;
}

interface FlagShape {
  rest: Float32Array;
  uv: Float32Array;
}

function tearLine(): number[] {
  const random = seededRandom(3301);
  return Array.from({ length: FLAG_ROWS + 1 }, (_, row) => {
    if (row === FLAG_ROWS) return 0.3 + random() * 0.03;
    return row % 2 ? 0.38 + random() * 0.04 : 0.46 + random() * 0.04;
  });
}

function flagShape(geometry: THREE.BufferGeometry, tear: number[] | null): FlagShape {
  const rest = Float32Array.from(geometry.attributes.position.array);
  const uv = Float32Array.from(geometry.attributes.uv.array);
  if (!tear) return { rest, uv };
  const columns = FLAG_COLUMNS + 1;
  for (let i = 0; i < rest.length / 3; i++) {
    const x = Math.min(rest[i * 3], tear[Math.floor(i / columns)]);
    rest[i * 3] = x;
    uv[i * 2] = x / FLAG_WIDTH;
  }
  return { rest, uv };
}

function buildMerlons(half: number, wallHeight: number, gatehouseHeight: number): THREE.BufferGeometry {
  const boxes: THREE.BufferGeometry[] = [];
  const corners = [
    [-half, -half],
    [half, -half],
    [-half, half],
    [half, half],
  ];
  const row = (x0: number, z0: number, x1: number, z1: number, top: number, thickness: number) => {
    const length = Math.hypot(x1 - x0, z1 - z0);
    const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const count = Math.max(1, Math.round(length / MERLON_SPACING));
    for (let k = 0; k < count; k++) {
      const t = 0.5 + ((k - (count - 1) / 2) * MERLON_SPACING) / length;
      const x = x0 + (x1 - x0) * t;
      const z = z0 + (z1 - z0) * t;
      if (corners.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < 0.38)) continue;
      const box = alongX ? new THREE.BoxGeometry(0.14, 0.16, thickness) : new THREE.BoxGeometry(thickness, 0.16, 0.14);
      boxes.push(box.translate(x, top + 0.08, z));
    }
  };
  row(-half, -half, half, -half, wallHeight, CASTLE.wallThickness);
  row(-half, half, half, half, wallHeight, CASTLE.wallThickness);
  row(half, -half, half, half, wallHeight, CASTLE.wallThickness);
  for (const side of [-1, 1]) row(-half, side * 0.375, -half, side * 1.175, wallHeight, CASTLE.wallThickness);
  for (const dx of [-0.15, 0.15]) row(-half + dx, -0.475, -half + dx, 0.475, gatehouseHeight, 0.1);
  const merged = mergeGeometries(boxes);
  for (const box of boxes) box.dispose();
  return merged;
}

const WINDOWS: readonly [x: number, y: number, z: number, facesX: boolean][] = [
  [-0.25, 1.3, 0.655, false],
  [0.25, 1.3, 0.655, false],
  [-0.655, 1.3, -0.25, true],
  [-0.655, 1.3, 0.25, true],
  [0.655, 1.3, 0, true],
  [-1.455, 0.85, 0, true],
];

function addWindows(castle: THREE.Group, glow: number): THREE.MeshStandardMaterial {
  const glass = new THREE.MeshStandardMaterial({ color: 0x2a1d14, emissive: 0xffb45a, emissiveIntensity: glow });
  const panes = WINDOWS.map(([x, y, z, facesX]) => new THREE.BoxGeometry(facesX ? 0.02 : 0.1, 0.2, facesX ? 0.1 : 0.02).translate(x, y, z));
  castle.add(new THREE.Mesh(mergeGeometries(panes), glass));
  for (const pane of panes) pane.dispose();
  return glass;
}

function buildPennant(x: number, z: number, cloth: THREE.Material, poleMaterial: THREE.Material): THREE.Group {
  const capApex = 1.95 + 0.35;
  const mount = new THREE.Group();
  mount.position.set(x, capApex, z);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.25, 4), poleMaterial);
  pole.position.y = 0.1;
  const pennant = new THREE.Mesh(
    new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, 0.06), new THREE.Vector2(0, -0.06), new THREE.Vector2(0.22, 0)])),
    cloth,
  );
  pennant.position.y = 0.16;
  mount.add(pole, pennant);
  return mount;
}

function waveFlag(flag: THREE.Mesh, rest: Float32Array, t: number, amplitude: number): void {
  const position = flag.geometry.attributes.position as THREE.BufferAttribute;
  const normal = flag.geometry.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const x = rest[i * 3];
    const ripple = (Math.sin(x * 9 - t * 6) * 0.045 + Math.sin(x * 5 - t * 3.1) * 0.02) * amplitude;
    const rippleSlope = (Math.cos(x * 9 - t * 6) * 0.405 + Math.cos(x * 5 - t * 3.1) * 0.1) * amplitude;
    position.setZ(i, ripple * (x / FLAG_WIDTH));
    const slope = (ripple + x * rippleSlope) / FLAG_WIDTH;
    const length = Math.hypot(slope, 1);
    normal.setXYZ(i, -slope / length, 0, 1 / length);
  }
  position.needsUpdate = true;
  normal.needsUpdate = true;
}

type Puff = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

function buildChimneySmoke(): Puff[] {
  const geometry = new THREE.IcosahedronGeometry(0.12, 0);
  return Array.from(
    { length: 6 },
    () =>
      new THREE.Mesh(
        geometry,
        new THREE.MeshStandardMaterial({ color: 0xdedad2, transparent: true, opacity: 0, depthWrite: false, flatShading: true }),
      ),
  );
}

function driftSmoke(puffs: Puff[], t: number): void {
  const cycle = PUFF_INTERVAL * puffs.length;
  puffs.forEach((puff, i) => {
    const age = (t + i * PUFF_INTERVAL) % cycle;
    const life = age / PUFF_LIFE;
    puff.visible = life < 1;
    if (!puff.visible) return;
    const drift = age * PUFF_DRIFT;
    puff.position.set(CHIMNEY_TOP.x + drift * windState.x + Math.sin(age * 1.7 + i) * 0.03, CHIMNEY_TOP.y + age * 0.35, CHIMNEY_TOP.z + drift * windState.z);
    puff.scale.setScalar(1 + 1.2 * life);
    puff.rotation.set(age * 0.4, age * 0.6 + i, 0);
    puff.material.opacity = 0.35 * Math.min(1, age / 0.3) * (1 - life);
  });
}
