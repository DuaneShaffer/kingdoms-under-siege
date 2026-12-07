import * as THREE from 'three';
import { NIGHT } from '../data/day';
import type { Game } from '../sim/game';
import { NIGHT_CAP, nightnessAt } from './daylight';
import { SALLY_PORT } from './keepLayout';
import { ENEMY_DISPLAY_SCALE, radialGlowTexture } from './models';
import type { GlowBudget } from './quality';
import { brazierPoints } from './world';

export interface NightSync {
  nightness: number;
  placing: 'shooter' | 'banner' | null;
  ringsAlways: boolean;
  budget: GlowBudget;
  time: number;
  still: boolean;
  camera: THREE.Camera;
}

const SPARK_CAPACITY = 200;
const POOL_CAPACITY = 48;
const RING_CAPACITY = 24;
const TORCH = { core: 0.22, coreColor: 0xffd27a, halo: 1, haloColor: 0xff8a3a, haloGain: 2, washForward: 1.2, side: 0.16, height: 0.9, flicker: 0.18, rate: 11 } as const;
const BRAZIER = { size: 0.9, color: 0xffa040 } as const;
const LANTERN = { size: 0.7, color: 0xffb860, height: 1.95, perTier: 0.08 } as const;
const CASTLE_GLOW = { size: 1.6, color: 0xffb45a, height: 0.9 } as const;
const POOL = { color: 0xffa850, strength: 0.18, height: 0.05, fade: 0.8 } as const;
const RING = { color: 0xffc979, opacity: 0.85, height: 0.06 } as const;
const FIRES_FROM = 0.2;
const TORCHES_ALL = 0.5;
const TORCHES_FEW = 0.3;
const FEW_STRIDE = 4;
const SHARED_BRAZIER = 0.1;
const TORCHES_FULL = nightnessAt(NIGHT_CAP.touch);

let glow: THREE.MeshBasicMaterial | null = null;
let ring: THREE.MeshBasicMaterial | null = null;

export function glowMaterial(): THREE.MeshBasicMaterial {
  glow ??= new THREE.MeshBasicMaterial({
    map: radialGlowTexture(),
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  return glow;
}

export function lightRingMaterial(): THREE.MeshBasicMaterial {
  ring ??= new THREE.MeshBasicMaterial({ transparent: true, opacity: RING.opacity, depthWrite: false, toneMapped: false, fog: false });
  return ring;
}

const position = new THREE.Vector3();
const scale = new THREE.Vector3();
const matrix = new THREE.Matrix4();
const color = new THREE.Color();
const IDENTITY = new THREE.Quaternion();
const toCamera = new THREE.Vector3();

class Batch {
  readonly mesh: THREE.InstancedMesh;
  private count = 0;

  constructor(scene: THREE.Scene, geometry: THREE.BufferGeometry, material: THREE.Material, private readonly capacity: number) {
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  get full(): boolean {
    return this.count >= this.capacity;
  }

  begin(): void {
    this.count = 0;
  }

  add(x: number, y: number, z: number, size: number, hex: number, brightness: number, rotation: THREE.Quaternion = IDENTITY): void {
    if (this.full || brightness <= 0) return;
    matrix.compose(position.set(x, y, z), rotation, scale.set(size, size, size));
    this.mesh.setMatrixAt(this.count, matrix);
    this.mesh.setColorAt(this.count, color.setHex(hex).multiplyScalar(brightness));
    this.count++;
  }

  end(): void {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    if (!this.count) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}

export class NightLights {
  private readonly sparks: Batch;
  private readonly pools: Batch;
  private readonly rings: Batch;
  private braziers: { x: number; y: number; z: number }[] = [];
  private brazierGame: Game | null = null;
  private poolsLeft = 0;

  constructor(scene: THREE.Scene) {
    this.sparks = new Batch(scene, new THREE.PlaneGeometry(1, 1), glowMaterial(), SPARK_CAPACITY);
    this.pools = new Batch(scene, new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), glowMaterial(), POOL_CAPACITY);
    this.pools.mesh.renderOrder = 1;
    this.rings = new Batch(scene, new THREE.RingGeometry(0.97, 1, 96).rotateX(-Math.PI / 2), lightRingMaterial(), RING_CAPACITY);
  }

  sync(game: Game, opts: NightSync): void {
    const { nightness } = opts;
    this.sparks.begin();
    this.pools.begin();
    this.rings.begin();
    if (nightness > 0) {
      const fires = FIRES_FROM + (1 - FIRES_FROM) * nightness;
      this.syncFixed(game, opts.camera.quaternion, nightness, fires);
      this.syncTorches(game, opts);
      this.syncPools(game, opts.budget, nightness);
    }
    if (game.night && (opts.placing !== null || opts.ringsAlways)) this.syncRings(game);
    this.sparks.end();
    this.pools.end();
    this.rings.end();
  }

  clear(): void {
    for (const batch of [this.sparks, this.pools, this.rings]) {
      batch.begin();
      batch.end();
    }
  }

  private syncTorches(game: Game, { nightness, budget, time, still, camera }: NightSync): void {
    if (nightness <= TORCHES_FEW) return;
    let ground = 0;
    for (const enemy of game.enemies) if (!enemy.spec.flying) ground++;
    if (!ground) return;
    const stride = Math.ceil(ground / budget.torches) * (nightness > TORCHES_ALL ? 1 : FEW_STRIDE);
    const side = TORCH.side * ENEMY_DISPLAY_SCALE;
    toCamera.set(0, 0, 1).applyQuaternion(camera.quaternion);
    for (const enemy of game.enemies) {
      if (enemy.spec.flying || enemy.id % stride !== 0 || this.sparks.full) continue;
      const heading = game.routeFor(enemy).headingAt(enemy.distance);
      const sideX = Math.cos(heading) * side;
      const sideZ = -Math.sin(heading) * side;
      const y = TORCH.height * enemy.spec.radius * 2;
      const body = enemy.spec.radius * ENEMY_DISPLAY_SCALE;
      const flame = Math.min(1, nightness / TORCHES_FULL) * (still ? 1 : 1 - TORCH.flicker * (0.5 + 0.5 * Math.sin(time * TORCH.rate + enemy.id)));
      const wash = body * TORCH.washForward;
      this.sparks.add(enemy.x + sideX / 2 + toCamera.x * wash, y + toCamera.y * wash, enemy.z + sideZ / 2 + toCamera.z * wash, TORCH.halo, TORCH.haloColor, flame * TORCH.haloGain, camera.quaternion);
      this.sparks.add(enemy.x + sideX + toCamera.x * body, y + toCamera.y * body, enemy.z + sideZ + toCamera.z * body, TORCH.core, TORCH.coreColor, flame, camera.quaternion);
    }
  }

  private syncFixed(game: Game, facing: THREE.Quaternion, nightness: number, fires: number): void {
    const castle = game.castle;
    this.sparks.add(castle.x + SALLY_PORT.x, CASTLE_GLOW.height, castle.z + SALLY_PORT.z, CASTLE_GLOW.size, CASTLE_GLOW.color, fires, facing);
    for (const p of this.brazierPointsOf(game)) this.sparks.add(p.x, p.y, p.z, BRAZIER.size, BRAZIER.color, fires, facing);
    for (const tower of game.towers) {
      if (!tower.stats.aura) continue;
      this.sparks.add(tower.x, LANTERN.height * (1 + LANTERN.perTier * tower.tier), tower.z, LANTERN.size, LANTERN.color, nightness, facing);
    }
  }

  private syncPools(game: Game, budget: GlowBudget, nightness: number): void {
    const strength = POOL.strength * nightness;
    const lights = game.lights;
    this.poolsLeft = budget.pools;
    for (const light of lights) if (light.timeLeft === Infinity) this.addPool(light.x, light.z, light.reach, strength);
    for (const tower of game.towers) if (tower.stats.aura) this.addPool(tower.x, tower.z, NIGHT.lightReach, strength);
    for (let i = lights.length - 1; i >= 0; i--) {
      const light = lights[i];
      if (light.timeLeft !== Infinity) this.addPool(light.x, light.z, light.reach, strength * Math.min(1, light.timeLeft / POOL.fade));
    }
  }

  private addPool(x: number, z: number, reach: number, brightness: number): void {
    if (this.poolsLeft <= 0) return;
    this.poolsLeft--;
    this.pools.add(x, POOL.height, z, reach, POOL.color, brightness);
  }

  private syncRings(game: Game): void {
    for (const light of game.lights) if (light.timeLeft === Infinity) this.rings.add(light.x, RING.height, light.z, light.reach, RING.color, 1);
    for (const tower of game.towers) if (tower.stats.aura) this.rings.add(tower.x, RING.height, tower.z, NIGHT.lightReach, RING.color, 1);
  }

  private brazierPointsOf(game: Game): readonly { x: number; y: number; z: number }[] {
    if (game !== this.brazierGame) {
      this.brazierGame = game;
      this.braziers = [];
      for (const route of game.routes) {
        for (const p of brazierPoints(route, game.level.roadWidth)) {
          if (!this.braziers.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < SHARED_BRAZIER)) this.braziers.push(p);
        }
      }
    }
    return this.braziers;
  }
}
