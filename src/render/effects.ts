import * as THREE from 'three';
import { seededRandom } from '../sim/math';
import { heaterGeometry, type ShieldDrop } from './castle';
import { shieldNormal } from './keepLayout';
import { FROST_GLOW, STONE, TIMBER } from './palette';
import { isTouchDevice } from './stage';

const GRAVITY = 9;
const GROUND = 0.04;

const SHOCKWAVE_POOL = 24;
const FLASH_POOL = 8;
const FLASH_GROW = 0.06;
const FLASH_LIFE = 0.18;
const SCORCH_CAP = 24;
const SCORCH_LIFE = 2.5;
const CRATER_CAP = 16;
const CRATER_FADE = 0.6;
const CRATER_POP = 0.15;
const CRATER_PIT_SCALE = 0.8;
const ARROW_CAP = 96;
const ARROW_FLIGHT = 0.35;
const ARROW_STICK = 1.4;
const ARROW_SINK = 0.3;
const FROST_WAVE_TIME = 0.9;
const FROST_WAVE_RADIUS = 32;
const FROST_WAVE_TARGETS = 80;
const FLOAT_POOL = 24;
const FLOAT_LIFE = 0.9;
const FLOAT_MERGE_AGE = 0.3;
const FLOAT_MERGE_DISTANCE = 0.9;
const FIREWORK_COLORS = [0xe2b33c, 0xf4efe2, 0x6f8fe0] as const;
const PARTICLE_DENSITY = isTouchDevice() ? 0.6 : 1;
const WIND_SMOKE_DRIFT = 0.25;
const WOUND_SMOKE = { color: 0x77787e, size: 0.6, rise: 0.9, life: 1.8, grow: 0.9, spread: 0.4, sway: 0.2 } as const;
const SHIELD_POOL = 6;
const SHIELD_FALL = { outward: 0.7, upward: 0.9, spin: 7, landAt: 0.06 } as const;
const EMBER = { gravity: -1.4, life: 1.1, colors: [0xffa040, 0xff6a2a] } as const;
const CHARGE_DUST = { color: 0xb59a6c, size: 0.5, life: 0.5, gap: 0.08, puffs: 3 } as const;
const FIRE_ARROW = new THREE.Color(0xff7a30).multiplyScalar(1.2);
const SPLINTERS = 0xfff1c4;

export type FloatVariant = 'gold' | 'loss' | 'glance' | 'honour';

const particles = (count: number) => (count > 0 ? Math.max(1, Math.round(count * PARTICLE_DENSITY)) : 0);

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const easeOutQuad = (t: number) => 1 - (1 - t) * (1 - t);

const dummy = new THREE.Object3D();
const scratchColor = new THREE.Color();
const scratchEuler = new THREE.Euler();
const scratchQuaternion = new THREE.Quaternion();
const projected = new THREE.Vector3();
const arrowPosition = new THREE.Vector3();
const UNIT_SCALE = new THREE.Vector3(1, 1, 1);
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const WHITE = new THREE.Color(0xffffff);
const SCORCH_DARK = new THREE.Color(0x3a2c20);
const CRATER_DUST = new THREE.Color(0xc99d5e);
const CRATER_PIT = new THREE.Color(0x4a3829);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const debrisGeometry = new THREE.BoxGeometry(0.07, 0.07, 0.07);
const smokeGeometry = new THREE.IcosahedronGeometry(0.18, 0);
const glowGeometry = new THREE.IcosahedronGeometry(0.06, 0);
const flashGeometry = new THREE.IcosahedronGeometry(1, 1);
const arrowGeometry = new THREE.BoxGeometry(0.025, 0.025, 0.45);
const ringGeometry = new THREE.RingGeometry(0.85, 1, 48);
const explosionRingGeometry = new THREE.RingGeometry(0.8, 1, 48);
const frostWaveGeometry = new THREE.RingGeometry(0.9, 1, 96);
const scorchGeometry = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2);

type ScaleRule = (remaining: number, grow: number, size: number) => number;

class ParticleLayer {
  readonly mesh: THREE.InstancedMesh;
  readonly px: Float32Array;
  readonly py: Float32Array;
  readonly pz: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly vz: Float32Array;
  readonly age: Float32Array;
  readonly life: Float32Array;
  readonly delay: Float32Array;
  readonly rx: Float32Array;
  readonly ry: Float32Array;
  readonly spinX: Float32Array;
  readonly spinY: Float32Array;
  readonly gravity: Float32Array;
  readonly grow: Float32Array;
  readonly size: Float32Array;
  readonly r: Float32Array;
  readonly g: Float32Array;
  readonly b: Float32Array;
  driftX = 0;
  driftZ = 0;
  private readonly fields: Float32Array[];
  private readonly colors: Float32Array;
  private readonly capacity: number;
  private readonly scaleOf: ScaleRule;
  private readonly fadeColor: boolean;
  private live = 0;
  private cursor = 0;

  constructor(scene: THREE.Scene, geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number, scaleOf: ScaleRule, fadeColor: boolean) {
    this.capacity = capacity;
    this.scaleOf = scaleOf;
    this.fadeColor = fadeColor;
    this.fields = Array.from({ length: 19 }, () => new Float32Array(capacity));
    [this.px, this.py, this.pz, this.vx, this.vy, this.vz, this.age, this.life, this.delay, this.rx, this.ry, this.spinX, this.spinY, this.gravity, this.grow, this.size, this.r, this.g, this.b] =
      this.fields;
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.colors = new Float32Array(capacity * 3);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, color: number): number {
    const i = this.live < this.capacity ? this.live++ : this.cursor++ % this.capacity;
    this.px[i] = x;
    this.py[i] = y;
    this.pz[i] = z;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.age[i] = 0;
    this.life[i] = life;
    this.delay[i] = 0;
    this.rx[i] = Math.random() * Math.PI;
    this.ry[i] = Math.random() * Math.PI;
    this.spinX[i] = Math.random() * 10;
    this.spinY[i] = Math.random() * 10;
    this.gravity[i] = GRAVITY;
    this.grow[i] = 0;
    this.size[i] = 1;
    scratchColor.setHex(color);
    this.r[i] = scratchColor.r;
    this.g[i] = scratchColor.g;
    this.b[i] = scratchColor.b;
    return i;
  }

  update(dt: number): void {
    let i = 0;
    while (i < this.live) {
      if (this.delay[i] > 0) {
        this.delay[i] -= dt;
        if (this.delay[i] > 0) {
          this.mesh.setMatrixAt(i, HIDDEN);
          i++;
          continue;
        }
      }
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) {
        this.removeAt(i);
        continue;
      }
      this.integrate(i, dt);
      this.write(i);
      i++;
    }
    this.mesh.count = this.live;
    if (this.live === 0) return;
    this.mesh.instanceMatrix.clearUpdateRanges();
    this.mesh.instanceMatrix.addUpdateRange(0, this.live * 16);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.clearUpdateRanges();
    this.mesh.instanceColor!.addUpdateRange(0, this.live * 3);
    this.mesh.instanceColor!.needsUpdate = true;
  }

  clear(): void {
    this.live = 0;
    this.cursor = 0;
    this.mesh.count = 0;
  }

  private integrate(i: number, dt: number): void {
    this.vy[i] -= this.gravity[i] * dt;
    this.px[i] += (this.vx[i] + this.driftX) * dt;
    this.py[i] += this.vy[i] * dt;
    this.pz[i] += (this.vz[i] + this.driftZ) * dt;
    if (this.gravity[i] > 0 && this.py[i] < GROUND) {
      this.py[i] = GROUND;
      this.vx[i] *= 0.4;
      this.vz[i] *= 0.4;
      this.vy[i] = Math.abs(this.vy[i]) * 0.4 * 0.3;
    }
    this.rx[i] += this.spinX[i] * dt;
    this.ry[i] += this.spinY[i] * dt;
  }

  private write(i: number): void {
    const remaining = 1 - this.age[i] / this.life[i];
    dummy.position.set(this.px[i], this.py[i], this.pz[i]);
    dummy.rotation.set(this.rx[i], this.ry[i], 0);
    dummy.scale.setScalar(this.scaleOf(remaining, this.grow[i], this.size[i]));
    dummy.updateMatrix();
    this.mesh.setMatrixAt(i, dummy.matrix);
    const fade = this.fadeColor ? remaining : 1;
    this.colors[i * 3] = this.r[i] * fade;
    this.colors[i * 3 + 1] = this.g[i] * fade;
    this.colors[i * 3 + 2] = this.b[i] * fade;
  }

  private removeAt(i: number): void {
    const last = --this.live;
    if (i === last) return;
    for (const field of this.fields) field[i] = field[last];
  }
}

interface Ring {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  radius: number;
  age: number;
  duration: number;
  opacity: number;
  hold: boolean;
}

interface Flash {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  radius: number;
  age: number;
}

interface FallingArrow {
  active: boolean;
  landed: boolean;
  from: THREE.Vector3;
  to: THREE.Vector3;
  flightQuaternion: THREE.Quaternion;
  stuckQuaternion: THREE.Quaternion;
  delay: number;
  age: number;
}

interface Scorch {
  age: number;
}

interface FallingShield {
  active: boolean;
  drop: ShieldDrop;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  rest: THREE.Quaternion;
  axis: THREE.Vector3;
  age: number;
  onLand: (x: number, z: number) => void;
}

interface CraterMark {
  x: number;
  z: number;
  radius: number;
  spin: number;
  age: number;
  duration: number;
}

export type CraterLayer = 'dust' | 'pit';

interface FloatLabel {
  el: HTMLDivElement;
  active: boolean;
  wx: number;
  wy: number;
  wz: number;
  age: number;
  value: number;
  variant: FloatVariant;
}

export class Effects {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.Camera;
  private overlayWidth: number;
  private overlayHeight: number;
  private readonly debris: ParticleLayer;
  private readonly smokeLayer: ParticleLayer;
  private readonly glow: ParticleLayer;
  private readonly rings: Ring[] = [];
  private readonly flashes: Flash[] = [];
  private readonly scorchMesh: THREE.InstancedMesh;
  private readonly scorches: Scorch[] = [];
  private scorchCursor = 0;
  private readonly craterDust: THREE.InstancedMesh;
  private readonly craterPit: THREE.InstancedMesh;
  private readonly craters: CraterMark[] = [];
  private craterCursor = 0;
  private readonly arrowMesh: THREE.InstancedMesh;
  private readonly arrows: FallingArrow[] = [];
  private arrowCursor = 0;
  private readonly arrowMaterial: THREE.MeshStandardMaterial;
  private readonly frostWaveMesh: THREE.Mesh;
  private readonly frostWaveMaterial: THREE.MeshBasicMaterial;
  private frostWaveAge = FROST_WAVE_TIME;
  private readonly floats: FloatLabel[] = [];
  private readonly shieldMesh: THREE.InstancedMesh;
  private readonly shields: FallingShield[] = [];

  constructor(scene: THREE.Scene, camera: THREE.Camera, overlay: HTMLElement) {
    this.scene = scene;
    this.camera = camera;
    this.overlayWidth = overlay.clientWidth;
    this.overlayHeight = overlay.clientHeight;
    new ResizeObserver(() => {
      this.overlayWidth = overlay.clientWidth;
      this.overlayHeight = overlay.clientHeight;
    }).observe(overlay);

    this.debris = new ParticleLayer(
      scene,
      debrisGeometry,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, flatShading: true }),
      768,
      (remaining, _grow, size) => size * Math.min(1, remaining * 2),
      false,
    );
    this.smokeLayer = new ParticleLayer(
      scene,
      smokeGeometry,
      new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, flatShading: true, depthWrite: false }),
      160,
      (remaining, grow, size) => size * (0.6 + (1 - remaining) * grow * 2) * Math.min(1, remaining * 5),
      false,
    );
    this.glow = new ParticleLayer(
      scene,
      glowGeometry,
      new THREE.MeshBasicMaterial({ color: 0xffffff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, fog: false }),
      384,
      (remaining, _grow, size) => size * (0.6 + 0.4 * remaining),
      true,
    );

    for (let i = 0; i < SHOCKWAVE_POOL; i++) {
      const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
      const mesh = this.flatMesh(ringGeometry, material);
      this.rings.push({ mesh, material, radius: 1, age: 0, duration: 1, opacity: 0, hold: false });
    }

    for (let i = 0; i < FLASH_POOL; i++) {
      const material = new THREE.MeshBasicMaterial({ color: 0xffd27a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, fog: false });
      const mesh = new THREE.Mesh(flashGeometry, material);
      mesh.visible = false;
      scene.add(mesh);
      this.flashes.push({ mesh, material, radius: 1, age: 0 });
    }

    this.scorchMesh = new THREE.InstancedMesh(scorchGeometry, decalMaterial(scorchTexture()), SCORCH_CAP);
    this.initInstances(this.scorchMesh, true);
    this.scorchMesh.renderOrder = 1;
    for (let i = 0; i < SCORCH_CAP; i++) this.scorches.push({ age: SCORCH_LIFE });

    this.craterDust = new THREE.InstancedMesh(scorchGeometry, decalMaterial(craterTexture('dust')), CRATER_CAP);
    this.craterPit = new THREE.InstancedMesh(scorchGeometry, decalMaterial(craterTexture('pit')), CRATER_CAP);
    this.initInstances(this.craterDust, true);
    this.initInstances(this.craterPit, true);
    this.craterDust.renderOrder = 1;
    this.craterPit.renderOrder = 2;
    for (let i = 0; i < CRATER_CAP; i++) this.craters.push({ x: 0, z: 0, radius: 0, spin: 0, age: 0, duration: 0 });

    this.arrowMaterial = new THREE.MeshStandardMaterial({ color: 0x5a3d27 });
    this.arrowMesh = new THREE.InstancedMesh(arrowGeometry, this.arrowMaterial, ARROW_CAP);
    this.initInstances(this.arrowMesh, false);
    for (let i = 0; i < ARROW_CAP; i++) {
      this.arrows.push({
        active: false,
        landed: false,
        from: new THREE.Vector3(),
        to: new THREE.Vector3(),
        flightQuaternion: new THREE.Quaternion(),
        stuckQuaternion: new THREE.Quaternion(),
        delay: 0,
        age: 0,
      });
    }

    this.frostWaveMaterial = new THREE.MeshBasicMaterial({ color: FROST_GLOW, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    this.frostWaveMesh = this.flatMesh(frostWaveGeometry, this.frostWaveMaterial);

    this.shieldMesh = new THREE.InstancedMesh(heaterGeometry('face'), new THREE.MeshStandardMaterial({ roughness: 0.75, flatShading: true }), SHIELD_POOL);
    this.initInstances(this.shieldMesh, true);
    for (let i = 0; i < SHIELD_POOL; i++) {
      this.shields.push({
        active: false,
        drop: { x: 0, y: 0, z: 0, yaw: 0, tilt: 0, field: 0, charge: 0 },
        position: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        rest: new THREE.Quaternion(),
        axis: new THREE.Vector3(),
        age: 0,
        onLand: () => {},
      });
    }

    for (let i = 0; i < FLOAT_POOL; i++) {
      const el = document.createElement('div');
      el.className = 'float-text';
      el.style.display = 'none';
      overlay.appendChild(el);
      this.floats.push({ el, active: false, wx: 0, wy: 0, wz: 0, age: 0, value: 0, variant: 'gold' });
    }
  }

  burst(x: number, y: number, z: number, color: number, count: number, power = 2.2): void {
    for (let i = 0, n = particles(count); i < n; i++) this.debrisPiece(x, y, z, color, power);
  }

  smoke(x: number, y: number, z: number): void {
    const jitter = () => (Math.random() - 0.5) * WOUND_SMOKE.spread;
    const drift = () => (Math.random() - 0.5) * WOUND_SMOKE.sway;
    const size = WOUND_SMOKE.size * (1 + Math.random() * 0.4);
    const rise = WOUND_SMOKE.rise * (1 + Math.random() * 0.45);
    this.smokePuff(x + jitter(), y, z + jitter(), drift(), rise, drift(), WOUND_SMOKE.color, size, WOUND_SMOKE.life + Math.random(), WOUND_SMOKE.grow);
  }

  sparks(x: number, y: number, z: number, color: number, count: number, power = 1.6): void {
    for (let n = 0, total = particles(count); n < total; n++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = power * (0.5 + Math.random() * 0.5);
      const i = this.glow.spawn(x, y, z, Math.cos(angle) * speed, speed * (0.2 + Math.random() * 0.7), Math.sin(angle) * speed, 0.25, color);
      this.glow.gravity[i] = 6;
    }
  }

  puff(x: number, y: number, z: number, kind: 'shell' | 'frost'): void {
    if (kind === 'shell') {
      this.smokePuff(x, y, z, 0, 0.2, 0, 0x9a9aa0, 0.35, 0.45, 0.5);
      return;
    }
    const i = this.glow.spawn(x, y, z, (Math.random() * 2 - 1) * 0.3, (Math.random() * 2 - 1) * 0.3, (Math.random() * 2 - 1) * 0.3, 0.3, FROST_GLOW);
    this.glow.gravity[i] = 0;
  }

  muzzle(x: number, y: number, z: number, heading: number): void {
    const dx = Math.sin(heading) * 0.8;
    const dz = Math.cos(heading) * 0.8;
    for (let n = 0, total = particles(2); n < total; n++) {
      const spread = 0.75 + Math.random() * 0.5;
      this.smokePuff(x, y, z, dx * spread, 0.3, dz * spread, 0xb8b4ac, 0.4, 0.6, 0.8);
    }
    const i = this.glow.spawn(x, y, z, 0, 0, 0, 0.08, 0xffc070);
    this.glow.gravity[i] = 0;
    this.glow.size[i] = 3;
  }

  kill(x: number, y: number, z: number, color: number, count: number, flying: boolean): void {
    const pieces = particles(count);
    const dark = Math.round(pieces * 0.3);
    for (let i = 0; i < pieces; i++) this.debrisPiece(x, y, z, i < dark ? 0x3a2a1e : color, 2.4);
    if (!flying) this.shockwave(x, z, 0.7, 0x8a7350, 0.35, { opacity: 0.5 });
  }

  explosion(x: number, z: number, radius: number): void {
    this.flash(x, z, radius);
    this.spawnRing(explosionRingGeometry, x, z, radius, 0xffb347, 0.55, 0.75, true);
    this.scorch(x, z, radius);
    for (let n = 0, total = particles(3); n < total; n++) {
      const angle = Math.random() * Math.PI * 2;
      this.smokePuff(x, 0.25, z, Math.cos(angle) * 0.6, 0.3, Math.sin(angle) * 0.6, 0x8a7350, 1, 0.7 + Math.random() * 0.2, 0.6);
    }
    this.burst(x, 0.15, z, 0x5b4a35, 8, 2.6);
    for (let n = 0, total = particles(4); n < total; n++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1 + Math.random() * 1.5;
      this.glow.spawn(x, 0.3, z, Math.cos(angle) * speed, 1.5 + Math.random() * 2, Math.sin(angle) * speed, 0.35, 0xffa040);
    }
  }

  shockwave(x: number, z: number, radius: number, color: number, duration = 0.45, opts?: { opacity?: number; hold?: boolean }): void {
    const hold = opts?.hold ?? false;
    this.spawnRing(ringGeometry, x, z, radius, color, duration, opts?.opacity ?? (hold ? 0.75 : 0.85), hold);
  }

  setWind(x: number, z: number): void {
    this.smokeLayer.driftX = x * WIND_SMOKE_DRIFT;
    this.smokeLayer.driftZ = z * WIND_SMOKE_DRIFT;
  }

  shieldFall(drop: ShieldDrop, onLand: (x: number, z: number) => void): void {
    let shield = this.shields.find((s) => !s.active);
    if (!shield) {
      shield = this.shields.reduce((oldest, s) => (s.age > oldest.age ? s : oldest));
      this.landShield(shield);
    }
    const [nx, ny, nz] = shieldNormal(drop.yaw, drop.tilt);
    Object.assign(shield.drop, drop);
    shield.active = true;
    shield.age = 0;
    shield.onLand = onLand;
    shield.position.set(drop.x, drop.y, drop.z);
    shield.velocity.set(nx * SHIELD_FALL.outward, ny * SHIELD_FALL.outward + SHIELD_FALL.upward, nz * SHIELD_FALL.outward);
    shield.rest.setFromEuler(scratchEuler.set(-drop.tilt, drop.yaw, 0, 'YXZ'));
    shield.axis.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize();
    this.shieldMesh.setColorAt(this.shields.indexOf(shield), scratchColor.setHex(drop.field));
    this.shieldMesh.instanceColor!.needsUpdate = true;
    this.shieldMesh.visible = true;
  }

  embers(x: number, y: number, z: number, count: number): void {
    for (let n = 0, total = particles(count); n < total; n++) {
      const i = this.glow.spawn(
        x + (Math.random() - 0.5) * 0.2,
        y,
        z + (Math.random() - 0.5) * 0.2,
        (Math.random() - 0.5) * 0.5,
        0.2 + Math.random() * 0.4,
        (Math.random() - 0.5) * 0.5,
        EMBER.life,
        EMBER.colors[n % EMBER.colors.length],
      );
      this.glow.gravity[i] = EMBER.gravity;
    }
  }

  charge(fromX: number, fromZ: number, toX: number, toZ: number): void {
    for (let k = 0, total = particles(CHARGE_DUST.puffs); k < total; k++) {
      const t = (k + 1) / (total + 1);
      const i = this.smokePuff(fromX + (toX - fromX) * t, 0.15, fromZ + (toZ - fromZ) * t, 0, 0.25, 0, CHARGE_DUST.color, CHARGE_DUST.size, CHARGE_DUST.life, 0.6);
      this.smokeLayer.delay[i] = k * CHARGE_DUST.gap;
    }
  }

  arrowRain(x: number, z: number, radius: number, landIn: number, fire = false): void {
    if (fire) this.arrowMaterial.emissive.copy(FIRE_ARROW);
    else this.arrowMaterial.emissive.setRGB(0, 0, 0);
    const start = Math.max(0, landIn - ARROW_FLIGHT);
    for (let n = 0; n < 36; n++) {
      const arrow = this.arrows[this.arrowCursor];
      this.arrowCursor = (this.arrowCursor + 1) % ARROW_CAP;
      const angle = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * radius;
      arrow.to.set(x + Math.cos(angle) * r, 0.1, z + Math.sin(angle) * r);
      arrow.from.set(arrow.to.x - 2.5 + (Math.random() * 2 - 1) * 0.6, arrow.to.y + 7, arrow.to.z + 1.5 + (Math.random() * 2 - 1) * 0.6);
      dummy.position.copy(arrow.from);
      dummy.lookAt(arrow.to);
      arrow.flightQuaternion.copy(dummy.quaternion);
      dummy.rotateX((Math.random() * 2 - 1) * 0.25);
      dummy.rotateY((Math.random() * 2 - 1) * 0.25);
      arrow.stuckQuaternion.copy(dummy.quaternion);
      arrow.delay = start + Math.random() * 0.25;
      arrow.age = 0;
      arrow.active = true;
      arrow.landed = false;
    }
    this.arrowMesh.visible = true;
  }

  frostWave(cx: number, cz: number, targets: readonly { x: number; y: number; z: number }[]): void {
    this.frostWaveAge = 0;
    this.frostWaveMesh.position.set(cx, 0.08, cz);
    this.frostWaveMesh.scale.setScalar(1);
    this.frostWaveMaterial.opacity = 0.6;
    this.frostWaveMesh.visible = true;
    const count = Math.min(FROST_WAVE_TARGETS, targets.length);
    for (let t = 0; t < count; t++) {
      const target = targets[t];
      const delay = frostFrontTime(Math.hypot(target.x - cx, target.z - cz));
      for (let n = 0, total = particles(2); n < total; n++) {
        const i = this.glow.spawn(
          target.x + (Math.random() - 0.5) * 0.4,
          target.y,
          target.z + (Math.random() - 0.5) * 0.4,
          (Math.random() - 0.5) * 0.6,
          0.4 + Math.random() * 0.6,
          (Math.random() - 0.5) * 0.6,
          0.5,
          FROST_GLOW,
        );
        this.glow.gravity[i] = 0;
        this.glow.delay[i] = delay;
        this.glow.size[i] = 1.4;
      }
    }
  }

  fireworks(x: number, z: number): void {
    for (let k = 0; k < 5; k++) {
      const bx = x + (Math.random() * 2 - 1) * 1.5;
      const by = 3.5 + Math.random() * 1.5;
      const bz = z + (Math.random() * 2 - 1) * 1.5;
      for (let n = 0, total = particles(22); n < total; n++) {
        const theta = Math.random() * Math.PI * 2;
        const cosPhi = Math.random() * 2 - 1;
        const sinPhi = Math.sqrt(1 - cosPhi * cosPhi);
        const speed = 2.2 * (0.8 + Math.random() * 0.2);
        const color = FIREWORK_COLORS[(k + (n % 4 === 0 ? 1 : 0)) % FIREWORK_COLORS.length];
        const i = this.glow.spawn(bx, by, bz, sinPhi * Math.cos(theta) * speed, cosPhi * speed, sinPhi * Math.sin(theta) * speed, 0.9, color);
        this.glow.gravity[i] = 3;
        this.glow.delay[i] = k * 0.22;
        this.glow.size[i] = 1.8;
      }
    }
  }

  castleFall(x: number, z: number): void {
    for (let n = 0, total = particles(12); n < total; n++) {
      const angle = Math.random() * Math.PI * 2;
      const r = Math.random() * 1.2;
      this.smokePuff(
        x + Math.cos(angle) * r,
        1 + Math.random() * 1.5,
        z + Math.sin(angle) * r,
        (Math.random() - 0.5) * 0.4,
        0.5 + Math.random() * 0.4,
        (Math.random() - 0.5) * 0.4,
        0x45474d,
        1.4,
        1.6 + Math.random(),
        1,
      );
    }
    this.burst(x, 1.2, z, 0xa9a49a, 20, 2);
  }

  crater(x: number, z: number, radius: number, duration: number): void {
    const mark = this.craters[this.craterCursor];
    this.craterCursor = (this.craterCursor + 1) % CRATER_CAP;
    Object.assign(mark, { x, z, radius, duration, age: 0, spin: Math.random() * Math.PI * 2 });
    this.craterDust.visible = true;
    this.craterPit.visible = true;
  }

  floatText(x: number, y: number, z: number, text: string, variant: FloatVariant): void {
    const value = Number(text.replace(/[^0-9]/g, ''));
    if (variant === 'gold') {
      const near = this.mergeableGold(x, z);
      if (near) {
        near.value += value;
        near.el.textContent = `+${near.value}`;
        if (!reducedMotion.matches) near.el.animate([{ scale: '1.25' }, { scale: '1' }], { duration: 150 });
        return;
      }
    }
    const label = this.freeFloat();
    label.active = true;
    label.wx = x;
    label.wy = y;
    label.wz = z;
    label.age = 0;
    label.value = value;
    label.variant = variant;
    label.el.className = `float-text float-text--${variant}`;
    label.el.textContent = text;
    label.el.style.display = '';
    this.placeFloat(label);
  }

  update(simDt: number, realDt: number): void {
    this.debris.update(simDt);
    this.smokeLayer.update(simDt);
    this.glow.update(simDt);
    this.updateRings(simDt);
    this.updateFlashes(simDt);
    this.updateScorches(simDt);
    this.updateCraters(simDt);
    this.updateArrows(simDt);
    this.updateFrostWave(simDt);
    this.updateShields(simDt);
    this.updateFloats(realDt);
  }

  clear(): void {
    this.debris.clear();
    this.smokeLayer.clear();
    this.glow.clear();
    for (const ring of this.rings) ring.mesh.visible = false;
    for (const flash of this.flashes) flash.mesh.visible = false;
    for (const scorch of this.scorches) scorch.age = SCORCH_LIFE;
    for (let i = 0; i < SCORCH_CAP; i++) this.scorchMesh.setMatrixAt(i, HIDDEN);
    this.scorchMesh.instanceMatrix.needsUpdate = true;
    this.scorchCursor = 0;
    this.scorchMesh.visible = false;
    for (const mark of this.craters) mark.age = mark.duration;
    for (const layer of [this.craterDust, this.craterPit]) {
      for (let i = 0; i < CRATER_CAP; i++) layer.setMatrixAt(i, HIDDEN);
      layer.instanceMatrix.needsUpdate = true;
      layer.visible = false;
    }
    this.craterCursor = 0;
    for (const arrow of this.arrows) arrow.active = false;
    this.arrowMesh.visible = false;
    this.frostWaveAge = FROST_WAVE_TIME;
    this.frostWaveMesh.visible = false;
    for (const shield of this.shields) shield.active = false;
    for (let i = 0; i < SHIELD_POOL; i++) this.shieldMesh.setMatrixAt(i, HIDDEN);
    this.shieldMesh.instanceMatrix.needsUpdate = true;
    this.shieldMesh.visible = false;
    for (const label of this.floats) this.releaseFloat(label);
  }

  private debrisPiece(x: number, y: number, z: number, color: number, power: number): void {
    const angle = Math.random() * Math.PI * 2;
    const lift = 0.6 + Math.random() * 0.8;
    const speed = power * (0.4 + Math.random() * 0.6);
    this.debris.spawn(x, y, z, Math.cos(angle) * speed, lift * power, Math.sin(angle) * speed, 0.45 + Math.random() * 0.35, color);
  }

  private smokePuff(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: number, size: number, life: number, grow: number): number {
    const layer = this.smokeLayer;
    const i = layer.spawn(x, y, z, vx, vy, vz, life, color);
    layer.gravity[i] = 0;
    layer.grow[i] = grow;
    layer.size[i] = size;
    layer.spinX[i] = 0.5;
    layer.spinY[i] = 0.8;
    return i;
  }

  private updateShields(dt: number): void {
    if (!this.shieldMesh.visible || dt <= 0) return;
    let active = 0;
    this.shields.forEach((shield, i) => {
      if (!shield.active) return;
      shield.age += dt;
      shield.velocity.y -= GRAVITY * dt;
      shield.position.addScaledVector(shield.velocity, dt);
      if (shield.position.y <= SHIELD_FALL.landAt) {
        this.landShield(shield);
        this.shieldMesh.setMatrixAt(i, HIDDEN);
        return;
      }
      active++;
      scratchQuaternion.setFromAxisAngle(shield.axis, shield.age * SHIELD_FALL.spin).multiply(shield.rest);
      this.shieldMesh.setMatrixAt(i, dummy.matrix.compose(shield.position, scratchQuaternion, UNIT_SCALE));
    });
    this.shieldMesh.instanceMatrix.needsUpdate = true;
    this.shieldMesh.visible = active > 0;
  }

  private landShield(shield: FallingShield): void {
    shield.active = false;
    const { x, z } = shield.position;
    const { field, charge } = shield.drop;
    this.burst(x, SHIELD_FALL.landAt, z, field, 7, 1.5);
    this.burst(x, SHIELD_FALL.landAt, z, charge, 4, 1.3);
    this.burst(x, SHIELD_FALL.landAt, z, TIMBER, 3, 1.1);
    this.sparks(x, SHIELD_FALL.landAt, z, SPLINTERS, 2);
    this.shockwave(x, z, 0.3, STONE, 0.3, { opacity: 0.5 });
    shield.onLand(x, z);
  }

  private flatMesh(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    this.scene.add(mesh);
    return mesh;
  }

  private initInstances(mesh: THREE.InstancedMesh, colored: boolean): void {
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < mesh.count; i++) mesh.setMatrixAt(i, HIDDEN);
    if (colored) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(mesh.count * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage);
    this.scene.add(mesh);
  }

  private spawnRing(geometry: THREE.BufferGeometry, x: number, z: number, radius: number, color: number, duration: number, opacity: number, hold: boolean): void {
    const ring = this.claimRing();
    ring.mesh.geometry = geometry;
    ring.mesh.position.set(x, 0.06, z);
    ring.mesh.scale.setScalar(radius * 0.25);
    ring.mesh.visible = true;
    ring.material.color.setHex(color);
    ring.material.opacity = opacity;
    ring.radius = radius;
    ring.age = 0;
    ring.duration = duration;
    ring.opacity = opacity;
    ring.hold = hold;
  }

  private claimRing(): Ring {
    let oldest = this.rings[0];
    for (const ring of this.rings) {
      if (!ring.mesh.visible) return ring;
      if (ring.age / ring.duration > oldest.age / oldest.duration) oldest = ring;
    }
    return oldest;
  }

  private updateRings(dt: number): void {
    for (const ring of this.rings) {
      if (!ring.mesh.visible) continue;
      ring.age += dt;
      if (ring.age >= ring.duration) {
        ring.mesh.visible = false;
        continue;
      }
      const t = ring.age / ring.duration;
      if (ring.hold) {
        const growTime = Math.min(0.3, ring.duration * 0.55);
        ring.mesh.scale.setScalar(ring.radius * (0.25 + 0.75 * easeOutCubic(Math.min(1, ring.age / growTime))));
        ring.material.opacity = ring.age < growTime ? ring.opacity : ring.opacity * (1 - (ring.age - growTime) / (ring.duration - growTime));
      } else {
        ring.mesh.scale.setScalar(ring.radius * (0.25 + 0.75 * Math.sqrt(t)));
        ring.material.opacity = ring.opacity * (1 - t);
      }
    }
  }

  private flash(x: number, z: number, radius: number): void {
    let flash = this.flashes[0];
    for (const candidate of this.flashes) {
      if (!candidate.mesh.visible) {
        flash = candidate;
        break;
      }
      if (candidate.age > flash.age) flash = candidate;
    }
    flash.mesh.position.set(x, 0.25, z);
    flash.mesh.scale.setScalar(0.001);
    flash.mesh.visible = true;
    flash.material.opacity = 1;
    flash.radius = radius;
    flash.age = 0;
  }

  private updateFlashes(dt: number): void {
    for (const flash of this.flashes) {
      if (!flash.mesh.visible) continue;
      flash.age += dt;
      if (flash.age >= FLASH_LIFE) {
        flash.mesh.visible = false;
        continue;
      }
      flash.mesh.scale.setScalar(Math.max(0.001, flash.radius * 0.6 * Math.min(1, flash.age / FLASH_GROW)));
      flash.material.opacity = flash.age < FLASH_GROW ? 1 : 1 - (flash.age - FLASH_GROW) / (FLASH_LIFE - FLASH_GROW);
    }
  }

  private scorch(x: number, z: number, radius: number): void {
    const i = this.scorchCursor;
    this.scorchCursor = (i + 1) % SCORCH_CAP;
    this.scorches[i].age = 0;
    dummy.position.set(x, 0.022, z);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    dummy.scale.setScalar(radius);
    dummy.updateMatrix();
    this.scorchMesh.setMatrixAt(i, dummy.matrix);
    this.scorchMesh.instanceMatrix.needsUpdate = true;
    this.scorchMesh.visible = true;
  }

  private updateScorches(dt: number): void {
    if (!this.scorchMesh.visible) return;
    let active = 0;
    for (let i = 0; i < SCORCH_CAP; i++) {
      const scorch = this.scorches[i];
      if (scorch.age >= SCORCH_LIFE) continue;
      scorch.age += dt;
      if (scorch.age >= SCORCH_LIFE) {
        this.scorchMesh.setMatrixAt(i, HIDDEN);
        this.scorchMesh.instanceMatrix.needsUpdate = true;
        continue;
      }
      active++;
      scratchColor.copy(WHITE).lerp(SCORCH_DARK, 0.55 * (1 - scorch.age / SCORCH_LIFE));
      this.scorchMesh.setColorAt(i, scratchColor);
    }
    this.scorchMesh.instanceColor!.needsUpdate = true;
    this.scorchMesh.visible = active > 0;
  }

  private updateCraters(dt: number): void {
    if (!this.craterDust.visible) return;
    let active = 0;
    for (let i = 0; i < CRATER_CAP; i++) {
      const mark = this.craters[i];
      if (mark.age >= mark.duration) continue;
      mark.age += dt;
      if (mark.age >= mark.duration) {
        this.craterDust.setMatrixAt(i, HIDDEN);
        this.craterPit.setMatrixAt(i, HIDDEN);
        continue;
      }
      active++;
      const size = mark.radius * (0.8 + 0.2 * easeOutCubic(Math.min(1, mark.age / CRATER_POP)));
      const strength = Math.min(1, (mark.duration - mark.age) / CRATER_FADE);
      dummy.rotation.set(0, mark.spin, 0);
      dummy.position.set(mark.x, 0.023, mark.z);
      dummy.scale.setScalar(size);
      dummy.updateMatrix();
      this.craterDust.setMatrixAt(i, dummy.matrix);
      this.craterDust.setColorAt(i, scratchColor.copy(WHITE).lerp(CRATER_DUST, strength));
      dummy.position.y = 0.025;
      dummy.scale.setScalar(size * CRATER_PIT_SCALE);
      dummy.updateMatrix();
      this.craterPit.setMatrixAt(i, dummy.matrix);
      this.craterPit.setColorAt(i, scratchColor.copy(WHITE).lerp(CRATER_PIT, strength));
    }
    for (const layer of [this.craterDust, this.craterPit]) {
      layer.instanceMatrix.needsUpdate = true;
      layer.instanceColor!.needsUpdate = true;
      layer.visible = active > 0;
    }
  }

  private updateArrows(dt: number): void {
    if (!this.arrowMesh.visible) return;
    let active = 0;
    for (let i = 0; i < ARROW_CAP; i++) {
      const arrow = this.arrows[i];
      if (!arrow.active) {
        this.arrowMesh.setMatrixAt(i, HIDDEN);
        continue;
      }
      arrow.age += dt;
      const flown = arrow.age - arrow.delay;
      if (flown >= ARROW_FLIGHT + ARROW_STICK) {
        arrow.active = false;
        this.arrowMesh.setMatrixAt(i, HIDDEN);
        continue;
      }
      active++;
      if (flown < 0) {
        this.arrowMesh.setMatrixAt(i, HIDDEN);
        continue;
      }
      if (flown < ARROW_FLIGHT) {
        const t = flown / ARROW_FLIGHT;
        arrowPosition.lerpVectors(arrow.from, arrow.to, t * t);
        dummy.matrix.compose(arrowPosition, arrow.flightQuaternion, UNIT_SCALE);
      } else {
        if (!arrow.landed) {
          arrow.landed = true;
          this.burst(arrow.to.x, 0.06, arrow.to.z, 0xd9c6a0, 2, 0.8);
        }
        const stuck = flown - ARROW_FLIGHT;
        const sink = Math.max(0, (stuck - (ARROW_STICK - ARROW_SINK)) / ARROW_SINK);
        arrowPosition.copy(arrow.to);
        arrowPosition.y -= 0.12 * sink;
        dummy.matrix.compose(arrowPosition, arrow.stuckQuaternion, UNIT_SCALE);
      }
      this.arrowMesh.setMatrixAt(i, dummy.matrix);
    }
    this.arrowMesh.instanceMatrix.needsUpdate = true;
    this.arrowMesh.visible = active > 0;
  }

  private updateFrostWave(dt: number): void {
    if (!this.frostWaveMesh.visible) return;
    this.frostWaveAge += dt;
    const t = this.frostWaveAge / FROST_WAVE_TIME;
    if (t >= 1) {
      this.frostWaveMesh.visible = false;
      return;
    }
    this.frostWaveMesh.scale.setScalar(1 + (FROST_WAVE_RADIUS - 1) * easeOutQuad(t));
    this.frostWaveMaterial.opacity = 0.6 * (1 - t);
  }

  private mergeableGold(x: number, z: number): FloatLabel | null {
    for (const label of this.floats) {
      if (!label.active || label.variant !== 'gold' || label.age >= FLOAT_MERGE_AGE) continue;
      if (Math.hypot(label.wx - x, label.wz - z) < FLOAT_MERGE_DISTANCE) return label;
    }
    return null;
  }

  private freeFloat(): FloatLabel {
    let oldest = this.floats[0];
    for (const label of this.floats) {
      if (!label.active) return label;
      if (label.age > oldest.age) oldest = label;
    }
    return oldest;
  }

  private updateFloats(dt: number): void {
    for (const label of this.floats) {
      if (!label.active) continue;
      label.age += dt;
      if (label.age >= FLOAT_LIFE) this.releaseFloat(label);
      else this.placeFloat(label);
    }
  }

  private placeFloat(label: FloatLabel): void {
    projected.set(label.wx, label.wy, label.wz).project(this.camera);
    const style = label.el.style;
    if (projected.z > 1) {
      style.opacity = '0';
      return;
    }
    const t = label.age / FLOAT_LIFE;
    const rise = reducedMotion.matches ? 0 : 36 * easeOutCubic(t);
    const px = ((projected.x + 1) / 2) * this.overlayWidth;
    const py = ((1 - projected.y) / 2) * this.overlayHeight - rise;
    style.transform = `translate3d(${px}px, ${py}px, 0) translate(-50%, -50%)`;
    style.opacity = String(1 - Math.max(0, (t - 0.4) / 0.6));
  }

  private releaseFloat(label: FloatLabel): void {
    label.active = false;
    label.el.style.display = 'none';
  }
}

function frostFrontTime(distance: number): number {
  const reach = Math.min(1, Math.max(0, (distance - 1) / (FROST_WAVE_RADIUS - 1)));
  return FROST_WAVE_TIME * (1 - Math.sqrt(1 - reach));
}

export function decalMaterial(map: THREE.Texture): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    premultipliedAlpha: true,
    blending: THREE.MultiplyBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    fog: false,
    toneMapped: false,
  });
}

const craterTextures = new Map<CraterLayer, THREE.CanvasTexture>();

export function craterTexture(layer: CraterLayer): THREE.CanvasTexture {
  let texture = craterTextures.get(layer);
  if (!texture) {
    texture = new THREE.CanvasTexture(layer === 'dust' ? paintCraterDust() : paintCraterPit());
    craterTextures.set(layer, texture);
  }
  return texture;
}

const white = (alpha: number) => `rgba(255,255,255,${alpha})`;

function decalCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return [canvas, canvas.getContext('2d')!];
}

function paintCraterDust(): HTMLCanvasElement {
  const size = 128;
  const c = size / 2;
  const [canvas, ctx] = decalCanvas(size);
  const rng = seededRandom(7);
  const haze = ctx.createRadialGradient(c, c, 0, c, c, c);
  haze.addColorStop(0, white(0.75));
  haze.addColorStop(0.55, white(0.5));
  haze.addColorStop(1, white(0));
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 26; i++) {
    const angle = rng() * Math.PI * 2;
    const reach = c * (0.35 + rng() * 0.5);
    const r = 5 + rng() * 9;
    ctx.fillStyle = white(0.12 + rng() * 0.16);
    ctx.beginPath();
    ctx.ellipse(c + Math.cos(angle) * reach, c + Math.sin(angle) * reach, r * 1.6, r, angle, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

function paintCraterPit(): HTMLCanvasElement {
  const size = 128;
  const c = size / 2;
  const [canvas, ctx] = decalCanvas(size);
  const rng = seededRandom(19);
  const bowl = ctx.createRadialGradient(c, c, 0, c, c, c);
  bowl.addColorStop(0, white(0.55));
  bowl.addColorStop(0.42, white(0.4));
  bowl.addColorStop(0.56, white(0.95));
  bowl.addColorStop(0.68, white(0.8));
  bowl.addColorStop(0.8, white(0));
  ctx.fillStyle = bowl;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 30; i++) {
    const angle = rng() * Math.PI * 2;
    const reach = c * (0.62 + rng() * 0.34);
    const r = 1.2 + rng() * 2.8;
    ctx.fillStyle = white(0.65 + rng() * 0.35);
    ctx.beginPath();
    ctx.arc(c + Math.cos(angle) * reach, c + Math.sin(angle) * reach, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

function scorchTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,0.9)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}
