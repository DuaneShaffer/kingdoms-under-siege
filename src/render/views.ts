import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TOWERS } from '../data/towers';
import type { EnemyKind, ProjectileKind } from '../data/types';
import type { Enemy, Projectile, Tower } from '../sim/entities';
import { armsOf, liveryOf } from '../heraldry/arms';
import { baseReachOf, reachOf, type Game } from '../sim/game';
import {
  clamp01,
  easeInBack,
  easeInCubic,
  easeInOutSine,
  easeInQuad,
  easeOutBack,
  easeOutCubic,
  easeOutQuad,
  smoothstep,
} from './easing';
import {
  BARREL_REST,
  ENEMY_DISPLAY_SCALE,
  createEnemyModel,
  createProjectileModel,
  createTowerModel,
  disposeMaterials,
  towerLivery,
  type ClothRig,
  type EnemyModel,
  type ProjectileModel,
  type TowerModel,
  type TowerLivery,
} from './models';
import { DASHED_OPACITY, dashedRing } from './ghost';
import { EnemyOverlays } from './overlays';
import * as C from './palette';

interface EnemyView {
  model: EnemyModel;
  shadow: THREE.Mesh | null;
  casters: THREE.Mesh[];
  kind: EnemyKind;
  radius: number;
  flying: boolean;
  rootScale: number;
  baseColors: THREE.Color[];
  barWidth: number;
  heading: number;
  turnLean: number;
  walkPhase: number;
  flash: number;
  squash: number;
  heal: number;
  cast: number;
  lastHealth: number;
  lastHealTimer: number;
  lastFraction: number;
  chip: number;
  chipHold: number;
}

interface DyingView {
  model: EnemyModel;
  shadow: THREE.Mesh | null;
  kind: EnemyKind;
  flying: boolean;
  radius: number;
  rootScale: number;
  startY: number;
  side: number;
  age: number;
}

interface LeakingView {
  model: EnemyModel;
  shadow: THREE.Mesh | null;
  rootScale: number;
  shadowScale: number;
  age: number;
}

interface Spawn {
  kind: 'build' | 'upgrade';
  age: number;
}

interface AuraPulse {
  rings: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[];
  lastEmit: number;
  drumKick: number;
}

interface TowerView {
  model: TowerModel;
  key: string;
  baseScale: number;
  spawn: Spawn | null;
  recoil: number;
  archerRecoil: number[];
  shots: number;
  idle: number;
  spin: number;
  charge: THREE.Object3D | null;
  boostRing: THREE.Mesh | null;
  aura: AuraPulse | null;
  top: number;
  tint: number;
  lift: number;
}

interface RetiringView {
  model: TowerModel;
  baseScale: number;
  age: number;
}

interface ProjectileView {
  kind: ProjectileKind;
  model: ProjectileModel;
  startHeight: number;
  endHeight: number;
  arc: number;
  last: THREE.Vector3;
  trailTimer: number;
}

interface TargetArea {
  x: number;
  z: number;
  radius: number;
}

interface LightSpot {
  x: number;
  z: number;
  reach: number;
}

interface Gait {
  bob: number;
  roll: number;
  lean: number;
  leg: number;
  arm: number;
}

export const FLY_HEIGHT = 1.8;
const B = ENEMY_DISPLAY_SCALE;
const SLOW_TINT = new THREE.Color(0x7fd8ff);
const ICE = new THREE.Color(0xd8f3ff);
const FROZEN_GLOW = 0.35;
const HEAL_GLOW = new THREE.Color(0x6cff4a);
const AIM_TINT = new THREE.Color(0xffb38a);
const WHITE = new THREE.Color(0xffffff);
const SELECTED_LIFT = 0x2a2418;
const LIT_TINT = 0x3a2410;
const MOON_TINT = 0x0c1a22;
const MOON_LIFT = 0x1a2a36;
const MOON_REVEAL = 0x284a64;
const LIT = new THREE.Color(LIT_TINT);
const REVEAL = new THREE.Color(MOON_REVEAL);
const LIT_FROM = 0.3;
const PREVIEW_PULSE = 5;
const REVEAL_SECONDS = (4 * Math.PI) / PREVIEW_PULSE;
const NIGHT_RIM = 0x1a2034;
const NIGHT_RIM_STRENGTH = 0.6;
const MOON_GREY = 0xaab5cd;
const CREAM = 0xfff3d0;
const VOLLEY_COLOR = 0xff7a45;
const MARK_TINT = new THREE.Color(C.OR);
const MARK_PX = 28;
const MARK_LIFT = 0.16;
const MARK_POP = 0.28;
const PIP_CAPACITY = 64;
const PIP_LIFT = 0.28;
const PIP_HEIGHT = 0.32;
const PIP_MIN_PX = 11;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const DEATH_DURATION = 0.85;
const LEAK_DURATION = 0.3;
const BUILD_DURATION = 0.42;
const UPGRADE_DURATION = 0.6;
const SELL_DURATION = 0.3;
const AURA_LIFETIME = 1.2;
const BAR_GAP = 0.14;
const MOTE_CAPACITY = 192;
const MOTE_PERIOD = 1.6;

const GAITS: Partial<Record<EnemyKind, Gait>> = {
  goblin: { bob: 0.06, roll: 0.08, lean: 0.12, leg: 0.7, arm: 0.35 },
  orc: { bob: 0.05, roll: 0.1, lean: 0.08, leg: 0.5, arm: 0.25 },
  knight: { bob: 0.03, roll: 0.04, lean: 0.04, leg: 0.4, arm: 0.15 },
  shaman: { bob: 0.02, roll: 0.06, lean: 0.06, leg: 0, arm: 0 },
};
const WOLF_LEG_PHASES = [0, 0.3, Math.PI, Math.PI + 0.3];
const TRAIL_INTERVAL: Record<ProjectileKind, number> = { arrow: 0, shell: 0.05, frost: 0.04 };

const shadowGeometry = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
const BLOB_LIFT = 0.03;
const BLOB_OPACITY = 0.25;
const auraGeometry = new THREE.RingGeometry(0.96, 1, 64).rotateX(-Math.PI / 2);
const boostGeometry = mergeGeometries(
  Array.from({ length: 6 }, (_, k) => new THREE.RingGeometry(0.62, 0.68, 4, 1, (k * Math.PI) / 3, Math.PI / 5)),
).rotateX(-Math.PI / 2);
const scratch = new THREE.Vector3();
const moteMatrix = new THREE.Matrix4();
const IDENTITY_QUATERNION = new THREE.Quaternion();
const moteRotation = new THREE.Quaternion();
const moteScale = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class EntityViews {
  private readonly pickRoots: THREE.Object3D[] = [];
  private readonly pickIds = new Map<THREE.Object3D, number>();
  private readonly pickHits: THREE.Intersection[] = [];
  onTrail: ((kind: ProjectileKind, x: number, y: number, z: number) => void) | null = null;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.Camera;
  private game: Game;
  private livery: TowerLivery | null;
  private readonly enemies = new Map<number, EnemyView>();
  private readonly towers = new Map<number, TowerView>();
  private readonly projectiles = new Map<number, ProjectileView>();
  private readonly projectilePool = new Map<ProjectileKind, ProjectileView[]>();
  private readonly killed = new Set<number>();
  private readonly seen = new Set<number>();
  private dying: DyingView[] = [];
  private leaking: LeakingView[] = [];
  private retiring: RetiringView[] = [];
  private readonly overlays: EnemyOverlays;
  private readonly selection = new SelectionMarker();
  private readonly hover = new HoverMarker();
  private readonly gates: GateMarkers;
  private readonly volleys: VolleyMarkers;
  private readonly boostMaterial = new THREE.MeshBasicMaterial({ color: C.OR, transparent: true, depthWrite: false });
  private readonly motes: THREE.InstancedMesh;
  private readonly mark: MarkBadge;
  private readonly pips: THREE.InstancedMesh;
  private markAim: number | null = null;
  private markShown = false;
  private targeted: TargetArea | null = null;
  private lifted: TowerView | null = null;
  private time = 0;
  private enemyShadows = true;
  private nightness = 0;
  private rimGain = 1;
  private readonly rim = new THREE.Color(0, 0, 0);
  private lightPreview: LightSpot | null = null;
  private revealFrom = -Infinity;
  private readonly tintColor = new THREE.Color();

  constructor(scene: THREE.Scene, camera: THREE.Camera, game: Game) {
    this.scene = scene;
    this.camera = camera;
    this.game = game;
    this.livery = liveryFor(game);
    this.overlays = new EnemyOverlays(scene, camera);
    this.gates = new GateMarkers(scene);
    this.gates.setRoutes(game);
    this.volleys = new VolleyMarkers(scene);
    this.motes = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.04), new THREE.MeshBasicMaterial({ color: C.OR }), MOTE_CAPACITY);
    this.motes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.motes.frustumCulled = false;
    this.motes.count = 0;
    this.mark = new MarkBadge(scene);
    this.pips = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.1, 0).scale(1, 1.6, 1), new THREE.MeshBasicMaterial({ color: C.OR }), PIP_CAPACITY);
    this.pips.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pips.frustumCulled = false;
    this.pips.count = 0;
    scene.add(this.selection.root, this.hover.root, this.motes, this.pips);
  }

  reset(game: Game): void {
    this.killed.clear();
    for (const view of this.enemies.values()) this.disposeEnemyModel(view.model, view.shadow);
    for (const d of [...this.dying, ...this.leaking]) this.disposeEnemyModel(d.model, d.shadow);
    this.enemies.clear();
    this.dying = [];
    this.leaking = [];
    for (const view of this.towers.values()) {
      this.removeTowerExtras(view);
      this.disposeTowerModel(view.model);
    }
    for (const r of this.retiring) this.disposeTowerModel(r.model);
    this.towers.clear();
    this.retiring = [];
    this.lifted = null;
    for (const id of [...this.projectiles.keys()]) this.removeProjectile(id);
    this.targeted = null;
    this.markAim = null;
    this.mark.hide();
    this.game = game;
    this.livery = liveryFor(game);
    this.gates.setRoutes(game);
  }

  setEnemyShadows(cast: boolean): void {
    if (cast === this.enemyShadows) return;
    this.enemyShadows = cast;
    for (const view of this.enemies.values()) this.applyEnemyShadow(view);
  }

  markKilled(id: number): void {
    this.killed.add(id);
  }

  enemyHeight(id: number): number {
    const enemy = this.game.findEnemy(id);
    if (!enemy) return 0.5;
    return enemy.spec.flying ? FLY_HEIGHT : enemy.spec.radius * 2;
  }

  flashEnemy(id: number): void {
    const view = this.enemies.get(id);
    if (!view) return;
    view.flash = 1;
    if (view.squash < 0.5) view.squash = 1;
  }

  recoil(towerId: number): void {
    const view = this.towers.get(towerId);
    if (!view) return;
    view.recoil = 1;
    const archers = view.archerRecoil.length;
    if (archers) view.archerRecoil[view.shots++ % archers] = 1;
  }

  muzzlePoint(towerId: number, out: THREE.Vector3): boolean {
    const view = this.towers.get(towerId);
    if (!view) return false;
    const { root, turret, muzzleHeight } = view.model;
    const heading = turret?.rotation.y ?? 0;
    const reach = turret ? 0.3 : 0;
    out.set(root.position.x + Math.sin(heading) * reach, root.position.y + muzzleHeight, root.position.z + Math.cos(heading) * reach);
    return true;
  }

  setTargeted(area: TargetArea | null): void {
    this.targeted = area;
  }

  setNight(nightness: number, rimGain = 1): void {
    if (nightness === this.nightness && rimGain === this.rimGain) return;
    this.nightness = nightness;
    this.rimGain = rimGain;
    this.rim.setHex(NIGHT_RIM).multiplyScalar(NIGHT_RIM_STRENGTH * Math.min(1, nightness * rimGain));
  }

  setLightPreview(spot: LightSpot | null): void {
    this.lightPreview = spot;
  }

  revealDark(): void {
    this.revealFrom = this.time;
  }

  setMarkAim(enemyId: number | null): void {
    this.markAim = enemyId;
  }

  pickTower(raycaster: THREE.Raycaster): number | null {
    this.pickRoots.length = 0;
    this.pickIds.clear();
    for (const [id, view] of this.towers) {
      this.pickRoots.push(view.model.root);
      this.pickIds.set(view.model.root, id);
    }
    this.pickHits.length = 0;
    raycaster.intersectObjects(this.pickRoots, true, this.pickHits);
    let object: THREE.Object3D | null = this.pickHits[0]?.object ?? null;
    while (object) {
      const id = this.pickIds.get(object);
      if (id !== undefined) return id;
      object = object.parent;
    }
    return null;
  }

  sync(simDt: number, realDt: number, selectedTowerId: number | null, hoverTowerId: number | null): void {
    this.time += realDt;
    this.overlays.begin();
    const aftermathDt = this.game.phase === 'lost' ? realDt : simDt;
    this.markShown = false;
    this.syncEnemies(simDt, aftermathDt);
    if (!this.markShown) this.mark.hide();
    this.mark.animate(realDt, this.camera);
    this.overlays.end();
    this.animateDying(aftermathDt);
    this.animateLeaking(aftermathDt);
    this.syncTowers(simDt, realDt);
    this.animateRetiring(realDt);
    this.updateMotes();
    this.syncProjectiles(simDt);

    const selected = selectedTowerId === null ? undefined : this.game.findTower(selectedTowerId);
    this.selection.show(selected ?? null, this.time, this.game);
    const hovered = hoverTowerId === null || hoverTowerId === selectedTowerId ? undefined : this.game.findTower(hoverTowerId);
    this.hover.show(hovered ?? null, this.game);
    this.setLift(selectedTowerId === null ? null : (this.towers.get(selectedTowerId) ?? null));
    this.updatePips(selectedTowerId);

    const next = this.game.nextWave;
    this.gates.update(this.time, next ? this.game.routesUsedBy(next) : [], this.game.canStartWave, this.game.phase === 'planning');
    this.volleys.update(this.game);
  }

  private syncEnemies(dt: number, flashDt: number): void {
    this.seen.clear();
    for (const enemy of this.game.enemies) {
      this.seen.add(enemy.id);
      const view = this.enemies.get(enemy.id) ?? this.addEnemy(enemy);
      this.updateEnemy(view, enemy, dt, flashDt);
    }
    for (const id of this.enemies.keys()) if (!this.seen.has(id)) this.removeEnemy(id);
  }

  private addEnemy(enemy: Enemy): EnemyView {
    const model = createEnemyModel(enemy.kind);
    const flying = !!enemy.spec.flying;
    const rootScale = 0.93 + Math.random() * 0.14;
    model.root.scale.setScalar(rootScale);
    model.materials[0]?.color.offsetHSL(0, 0, (Math.random() * 2 - 1) * 0.03);
    const heading = this.game.routeFor(enemy).headingAt(enemy.distance);
    model.root.rotation.y = heading;
    this.scene.add(model.root);
    const casters: THREE.Mesh[] = [];
    model.root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.castShadow) casters.push(o);
    });
    const fraction = enemy.health / enemy.maxHealth;
    const view: EnemyView = {
      model,
      shadow: null,
      casters,
      kind: enemy.kind,
      radius: enemy.spec.radius,
      flying,
      rootScale,
      baseColors: model.materials.map((m) => m.color.clone()),
      barWidth: THREE.MathUtils.clamp(0.4 + 0.12 * Math.log2(enemy.spec.health / 40), 0.4, 0.74),
      heading,
      turnLean: 0,
      walkPhase: Math.random() * Math.PI * 2,
      flash: 0,
      squash: 0,
      heal: 0,
      cast: 0,
      lastHealth: enemy.health,
      lastHealTimer: enemy.healTimer,
      lastFraction: fraction,
      chip: fraction,
      chipHold: 0,
    };
    this.applyEnemyShadow(view);
    this.enemies.set(enemy.id, view);
    return view;
  }

  private applyEnemyShadow(view: EnemyView): void {
    for (const mesh of view.casters) mesh.castShadow = this.enemyShadows;
    const blob = view.flying || !this.enemyShadows;
    if (blob && !view.shadow) {
      view.shadow = new THREE.Mesh(shadowGeometry, new THREE.MeshBasicMaterial({ color: 0x1b2238, transparent: true, opacity: BLOB_OPACITY, depthWrite: false }));
      view.shadow.scale.setScalar(view.radius * (view.flying ? 1.4 : 1));
      view.shadow.position.copy(view.model.root.position).setY(BLOB_LIFT);
      this.scene.add(view.shadow);
    } else if (!blob && view.shadow) {
      this.scene.remove(view.shadow);
      (view.shadow.material as THREE.Material).dispose();
      view.shadow = null;
    }
  }

  private updateEnemy(view: EnemyView, enemy: Enemy, dt: number, flashDt: number): void {
    const { root, body } = view.model;
    root.position.set(enemy.x, 0, enemy.z);
    if (view.shadow && !view.flying) view.shadow.position.set(enemy.x, BLOB_LIFT, enemy.z);

    const previous = view.heading;
    view.heading = lerpAngle(view.heading, this.game.routeFor(enemy).headingAt(enemy.distance), 1 - Math.exp(-dt * 12));
    root.rotation.y = view.heading;
    if (dt > 0) {
      const omega = wrapAngle(view.heading - previous) / dt;
      view.turnLean += (THREE.MathUtils.clamp(-omega * 0.04, -0.25, 0.25) - view.turnLean) * (1 - Math.exp(-dt * 8));
    }

    view.walkPhase += dt * enemy.spec.speed * enemy.speedFactor * 9;
    if (view.flying) flap(view, enemy);
    else if (enemy.kind === 'wolf') gallop(view);
    else walk(view, GAITS[enemy.kind] ?? GAITS.goblin!);

    view.flash = Math.max(0, view.flash - flashDt * 8);
    view.squash = Math.max(0, view.squash - flashDt * 9);
    const s = view.squash * view.squash;
    body.scale.set(B * (1 + 0.12 * s), B * (1 - 0.14 * s), B * (1 + 0.12 * s));
    body.rotation.x -= 0.18 * s;

    this.animateShaman(view, enemy, dt);
    const frozen = enemy.frozenTimeLeft > 0;
    const slow = frozen ? 1 : enemy.slowTimeLeft > 0 ? THREE.MathUtils.clamp((1 - enemy.slowFactor) / 0.65, 0.3, 1) : 0;
    this.tint(view, enemy, slow, frozen, dt);
    this.drawOverlays(view, enemy, slow, dt);
  }

  private animateShaman(view: EnemyView, enemy: Enemy, dt: number): void {
    const heal = enemy.spec.heal;
    const { glow, orb, staff, body } = view.model;
    if (!heal) return;
    const charge = clamp01(1 - enemy.healTimer / heal.interval);
    if (glow) glow.emissiveIntensity = 0.8 + 1.8 * charge * charge;
    orb?.scale.setScalar(1 + 0.5 * charge ** 3);
    if (enemy.healTimer > view.lastHealTimer + 0.5) view.cast = 1;
    view.lastHealTimer = enemy.healTimer;
    view.cast = Math.max(0, view.cast - dt * 3);
    const lift = view.cast > 0 ? Math.sin(Math.PI * (1 - view.cast)) : 0;
    if (staff) staff.rotation.x = 0.6 * lift;
    body.position.y += 0.08 * lift;
  }

  private tint(view: EnemyView, enemy: Enemy, slow: number, frozen: boolean, dt: number): void {
    if (enemy.health > view.lastHealth + 0.5) view.heal = 1;
    view.lastHealth = enemy.health;
    view.heal = Math.max(0, view.heal - dt * 2.5);
    const area = this.targeted;
    const aimed = !!area && Math.hypot(enemy.x - area.x, enemy.z - area.z) <= area.radius + enemy.spec.radius;
    const flash = view.flash * view.flash;
    view.model.materials.forEach((m, i) => {
      m.color.copy(view.baseColors[i]);
      m.emissive.copy(this.rim);
      if (slow > 0) {
        m.color.lerp(ICE, 0.35 * slow);
        m.emissive.copy(SLOW_TINT).multiplyScalar(0.12 + 0.25 * slow).add(this.rim);
      }
      if (frozen) m.emissive.lerp(WHITE, FROZEN_GLOW);
      if (view.heal > 0) m.emissive.lerp(HEAL_GLOW, 0.45 * view.heal);
      if (aimed) m.emissive.lerp(AIM_TINT, 0.25);
      if (enemy.id === this.markAim) m.emissive.lerp(MARK_TINT, 0.4);
      if (flash > 0) m.emissive.lerp(WHITE, 0.75 * flash);
    });
  }

  private drawOverlays(view: EnemyView, enemy: Enemy, slow: number, dt: number): void {
    const fraction = clamp01(enemy.health / enemy.maxHealth);
    if (fraction > view.chip) view.chip = fraction;
    else if (fraction < view.lastFraction && view.chip <= view.lastFraction + 1e-6) view.chipHold = 0.18;
    if (view.chipHold > 0) view.chipHold -= dt;
    else view.chip = Math.max(fraction, view.chip - dt * 0.9);
    view.lastFraction = fraction;

    const { root, body, height } = view.model;
    const top = root.scale.y * (body.position.y + height) + BAR_GAP;
    if (fraction < 0.999) {
      scratch.set(enemy.x, top, enemy.z);
      this.overlays.bar(scratch, view.barWidth, fraction, view.chip, enemy.spec.armor);
    }
    if (enemy.id === this.game.markedId && !this.game.over) {
      this.mark.place(enemy.id, enemy.x, enemy.z, top + MARK_LIFT, enemy.spec.radius);
      this.markShown = true;
    }
    if (slow > 0) {
      const radius = enemy.spec.radius * 1.7 * (0.75 + 0.25 * slow);
      const alpha = enemy.frozenTimeLeft > 0 ? 1 : slow * Math.min(1, enemy.slowTimeLeft / 0.4);
      this.overlays.frost(enemy.x, enemy.z, radius, alpha, this.time * 0.8 + enemy.id);
    }
  }

  private removeEnemy(id: number): void {
    const view = this.enemies.get(id);
    if (!view) return;
    this.enemies.delete(id);
    const { model, shadow } = view;
    if (this.killed.delete(id)) {
      for (const m of model.materials) m.emissive.copy(WHITE).multiplyScalar(0.8);
      this.dying.push({
        model,
        shadow,
        kind: view.kind,
        flying: view.flying,
        radius: view.radius,
        rootScale: view.rootScale,
        startY: model.body.position.y,
        side: Math.random() < 0.5 ? -1 : 1,
        age: 0,
      });
      return;
    }
    this.leaking.push({ model, shadow, rootScale: view.rootScale, shadowScale: shadow?.scale.x ?? 0, age: 0 });
  }

  private animateDying(dt: number): void {
    this.dying = this.dying.filter((d) => {
      d.age += dt;
      if (d.age >= DEATH_DURATION) {
        this.disposeEnemyModel(d.model, d.shadow);
        return false;
      }
      const { root, body, materials } = d.model;
      const killGlow = 0.8 * (1 - clamp01(d.age / 0.15));
      for (const m of materials) m.emissive.copy(WHITE).multiplyScalar(killGlow);
      body.scale.setScalar(B * (1 + 0.12 * (1 - clamp01(d.age / 0.08))));
      const sinkT = clamp01((d.age - 0.53) / 0.32);
      root.scale.setScalar(d.rootScale * (1 - 0.25 * sinkT));
      if (d.flying) fallFromSky(d, dt, sinkT);
      else topple(d, sinkT);
      if (d.shadow && !d.flying) (d.shadow.material as THREE.MeshBasicMaterial).opacity = BLOB_OPACITY * (1 - sinkT);
      return true;
    });
  }

  private animateLeaking(dt: number): void {
    const castle = this.game.castle;
    this.leaking = this.leaking.filter((l) => {
      l.age += dt;
      const t = clamp01(l.age / LEAK_DURATION);
      if (t >= 1) {
        this.disposeEnemyModel(l.model, l.shadow);
        return false;
      }
      const root = l.model.root;
      root.scale.setScalar(l.rootScale * Math.max(0.001, 1 - easeInBack(t, 1.2)));
      const dx = castle.x - root.position.x;
      const dz = castle.z - root.position.z;
      const distance = Math.hypot(dx, dz);
      if (distance > 1e-4) {
        const step = Math.min(distance, (0.4 * dt) / LEAK_DURATION) / distance;
        root.position.x += dx * step;
        root.position.z += dz * step;
      }
      if (l.shadow) {
        l.shadow.scale.setScalar(Math.max(0.001, l.shadowScale * (1 - t)));
        l.shadow.position.set(root.position.x, BLOB_LIFT, root.position.z);
      }
      return true;
    });
  }

  private disposeEnemyModel(model: EnemyModel, shadow: THREE.Mesh | null): void {
    this.scene.remove(model.root);
    disposeMaterials(model.root);
    if (shadow) {
      this.scene.remove(shadow);
      (shadow.material as THREE.Material).dispose();
    }
  }

  private syncTowers(simDt: number, realDt: number): void {
    this.boostMaterial.opacity = 0.55 + 0.15 * Math.sin(this.time * 3);
    this.seen.clear();
    for (const tower of this.game.towers) {
      this.seen.add(tower.id);
      const key = `${tower.branch}:${tower.tier}`;
      let view = this.towers.get(tower.id);
      if (!view) view = this.addTower(tower, key, 'build');
      else if (view.key !== key) {
        this.removeTowerExtras(view);
        this.disposeTowerModel(view.model);
        view = this.addTower(tower, key, 'upgrade');
      }
      this.updateTower(view, tower, simDt, realDt);
    }
    for (const [id, view] of this.towers) {
      if (this.seen.has(id)) continue;
      this.towers.delete(id);
      this.removeTowerExtras(view);
      this.retiring.push({ model: view.model, baseScale: view.baseScale, age: 0 });
    }
  }

  private addTower(tower: Tower, key: string, spawn: Spawn['kind']): TowerView {
    const model = createTowerModel(tower.kind, tower.branch, tower.tier, this.livery);
    model.root.position.set(tower.x, 0, tower.z);
    const top = new THREE.Box3().setFromObject(model.root).max.y;
    if (model.turret) model.turret.rotation.y = tower.aimHeading;
    this.scene.add(model.root);
    const view: TowerView = {
      model,
      key,
      baseScale: model.root.scale.x,
      spawn: { kind: spawn, age: 0 },
      recoil: 0,
      archerRecoil: model.archers.map(() => 0),
      shots: 0,
      idle: 0,
      spin: 0.6,
      charge: bannerCharge(model.cloth),
      boostRing: null,
      aura: tower.kind === 'banner' && tower.stats.aura ? this.createAura() : null,
      top,
      tint: 0,
      lift: SELECTED_LIFT,
    };
    this.towers.set(tower.id, view);
    return view;
  }

  private createAura(): AuraPulse {
    const rings = [0, 1].map(() => {
      const ring = new THREE.Mesh(auraGeometry, new THREE.MeshBasicMaterial({ color: C.OR, transparent: true, depthWrite: false }));
      ring.visible = false;
      this.scene.add(ring);
      return ring;
    });
    return { rings, lastEmit: -1, drumKick: 0 };
  }

  private updateTower(view: TowerView, tower: Tower, simDt: number, realDt: number): void {
    this.aimTurret(view, tower, simDt);
    const fireSquash = this.animateFiring(view, tower, simDt, realDt);
    for (const rig of view.model.cloth) waveCloth(rig, this.time, tower.id);
    if (view.charge) view.charge.position.z = 0.01 + bannerWave(view.charge.position.y, this.time, tower.id);
    if (view.aura) this.pulseAura(view, view.aura, tower, realDt);
    this.updateBoost(view, tower);
    this.updateTint(view, tower);

    let sx = 1;
    let sy = 1;
    if (view.spawn) {
      view.spawn.age += realDt;
      if (view.spawn.kind === 'build') {
        const t = clamp01(view.spawn.age / BUILD_DURATION);
        sy = easeOutBack(t, 2);
        sx = 0.55 + 0.45 * easeOutCubic(t);
        if (t >= 1) view.spawn = null;
      } else if (view.spawn.age >= UPGRADE_DURATION) {
        view.spawn = null;
      } else {
        sx = sy = 1 - 0.25 * Math.exp(-8 * view.spawn.age) * Math.cos(18 * view.spawn.age);
      }
    }
    const base = view.baseScale;
    view.model.root.scale.set(base * sx, base * Math.max(0.001, sy * fireSquash), base * sx);
  }

  private aimTurret(view: TowerView, tower: Tower, dt: number): void {
    const turret = view.model.turret;
    if (!turret) return;
    view.idle = tower.targetId === null ? view.idle + dt : 0;
    const sweeping = view.idle > 1.5;
    const heading = sweeping ? tower.aimHeading + 0.5 * Math.sin(this.time * 0.6 + tower.id) : tower.aimHeading;
    turret.rotation.y = lerpAngle(turret.rotation.y, heading, 1 - Math.exp(-dt * (sweeping ? 2 : 14)));
  }

  private animateFiring(view: TowerView, tower: Tower, simDt: number, realDt: number): number {
    const { turret, barrels, archers, spinner, glow, glowBase } = view.model;
    switch (tower.kind) {
      case 'bombard': {
        view.recoil = Math.max(0, view.recoil - simDt * 3.5);
        const k = view.recoil * view.recoil;
        if (turret) {
          turret.position.x = -Math.sin(turret.rotation.y) * 0.14 * k;
          turret.position.z = -Math.cos(turret.rotation.y) * 0.14 * k;
        }
        for (const barrel of barrels) barrel.rotation.x = BARREL_REST - 0.3 * k;
        return 1 - 0.06 * k;
      }
      case 'watchtower':
        archers.forEach((archer, i) => {
          const r = (view.archerRecoil[i] = Math.max(0, view.archerRecoil[i] - simDt * 6));
          archer.rotation.x = -0.4 * r * r;
        });
        return 1;
      case 'frost': {
        view.recoil = Math.max(0, view.recoil - simDt * 4);
        const k = view.recoil * view.recoil;
        const targetSpin = tower.targetId === null ? 0.6 : 2.4;
        view.spin += (targetSpin - view.spin) * (1 - Math.exp(-realDt * 4));
        if (spinner) {
          spinner.rotation.y += realDt * view.spin;
          spinner.position.y = 1.5 + Math.sin(this.time * 2 + tower.id) * 0.06;
          spinner.scale.setScalar(1 + 0.18 * k);
        }
        if (glow) glow.emissiveIntensity = glowBase + 1.4 * k;
        return 1;
      }
      default:
        return 1;
    }
  }

  private pulseAura(view: TowerView, aura: AuraPulse, tower: Tower, realDt: number): void {
    const period = tower.branch === 0 ? 1 : 2;
    const clock = this.time + tower.id * 0.37;
    const emit = Math.floor(clock / period);
    if (emit !== aura.lastEmit) {
      if (aura.lastEmit >= 0) aura.drumKick = 1;
      aura.lastEmit = emit;
    }
    const range = tower.stats.range;
    aura.rings.forEach((ring, parity) => {
      const latest = emit - (((emit - parity) % 2) + 2) % 2;
      const t = (clock - latest * period) / AURA_LIFETIME;
      ring.visible = t >= 0 && t < 1;
      if (!ring.visible) return;
      ring.position.set(tower.x, 0.06, tower.z);
      ring.scale.setScalar(0.4 + (range - 0.4) * easeOutQuad(t));
      ring.material.opacity = 0.35 * (1 - t);
    });
    aura.drumKick = Math.max(0, aura.drumKick - realDt * 6);
    for (const drum of view.model.drums) drum.scale.y = 1 + 0.15 * aura.drumKick;
  }

  private updateBoost(view: TowerView, tower: Tower): void {
    const boosted = tower.buff.damage > 0 || tower.buff.rate > 0;
    if (boosted && !view.boostRing) {
      view.boostRing = new THREE.Mesh(boostGeometry, this.boostMaterial);
      view.boostRing.position.set(tower.x, 0.035, tower.z);
      this.scene.add(view.boostRing);
    }
    if (!view.boostRing) return;
    view.boostRing.visible = boosted;
    view.boostRing.rotation.y = this.time * 0.4;
  }

  private updatePips(selectedTowerId: number | null): void {
    let count = 0;
    if (!this.game.over) {
      const pixelsPerUnitAtOne = (window.innerHeight * this.camera.projectionMatrix.elements[5]) / 2;
      for (const tower of this.game.towers) {
        if (count >= PIP_CAPACITY) break;
        const view = this.towers.get(tower.id);
        if (!view || tower.id === selectedTowerId || !this.canAffordUpgrade(tower)) continue;
        scratch.set(tower.x, view.top, tower.z);
        const shownPx = (PIP_HEIGHT * pixelsPerUnitAtOne) / Math.max(0.001, scratch.distanceTo(this.camera.position));
        const grow = Math.max(1, PIP_MIN_PX / shownPx);
        scratch.y += (PIP_LIFT + PIP_HEIGHT / 2) * grow;
        moteMatrix.compose(scratch, IDENTITY_QUATERNION, moteScale.setScalar(grow));
        this.pips.setMatrixAt(count++, moteMatrix);
      }
    }
    this.pips.count = count;
    this.pips.instanceMatrix.needsUpdate = true;
  }

  private canAffordUpgrade(tower: Tower): boolean {
    for (const branch of [0, 1]) {
      const tier = this.game.nextUpgrade(tower, branch);
      if (tier && this.game.gold >= this.game.upgradeCostOf(tower.kind, tier)) return true;
    }
    return false;
  }

  private updateMotes(): void {
    let count = 0;
    for (const [id, view] of this.towers) {
      if (!view.boostRing?.visible) continue;
      const { x, z } = view.model.root.position;
      for (let j = 0; j < 3 && count < MOTE_CAPACITY; j++) {
        const phase = (this.time / MOTE_PERIOD + j / 3) % 1;
        const angle = (j * Math.PI * 2) / 3 + this.time * 0.4 + id;
        scratch.set(x + Math.cos(angle) * 0.45, 0.2 + 1.2 * phase, z + Math.sin(angle) * 0.45);
        moteRotation.setFromAxisAngle(UP, this.time * 2 + j);
        moteMatrix.compose(scratch, moteRotation, moteScale.setScalar(Math.max(0.001, Math.sin(Math.PI * phase))));
        this.motes.setMatrixAt(count++, moteMatrix);
      }
    }
    this.motes.count = count;
    this.motes.instanceMatrix.needsUpdate = true;
  }

  private animateRetiring(realDt: number): void {
    this.retiring = this.retiring.filter((r) => {
      r.age += realDt;
      const t = clamp01(r.age / SELL_DURATION);
      if (t >= 1) {
        this.disposeTowerModel(r.model);
        return false;
      }
      const sy = Math.max(0.001, 1 - easeInBack(t, 1.7));
      const sx = 1 + 0.15 * t;
      r.model.root.scale.set(r.baseScale * sx, r.baseScale * sy, r.baseScale * sx);
      return true;
    });
  }

  private setLift(view: TowerView | null): void {
    if (view === this.lifted) return;
    if (this.lifted) setEmissive(this.lifted.model, this.lifted.tint);
    if (view) setEmissive(view.model, view.lift);
    this.lifted = view;
  }

  private updateTint(view: TowerView, tower: Tower): void {
    const moonlit = this.isMoonlit(tower);
    const lift = moonlit ? MOON_LIFT : SELECTED_LIFT;
    if (lift !== view.lift) {
      view.lift = lift;
      if (view === this.lifted) setEmissive(view.model, lift);
    }
    const tint = moonlit ? this.moonTintOf(tower) : this.nightness > LIT_FROM && TOWERS[tower.kind].projectile ? LIT_TINT : 0;
    if (tint === view.tint) return;
    view.tint = tint;
    if (view !== this.lifted) setEmissive(view.model, tint);
  }

  private isMoonlit(tower: Tower): boolean {
    return this.nightness > LIT_FROM && !!TOWERS[tower.kind].projectile && tower.dark;
  }

  private moonTintOf(tower: Tower): number {
    const spot = this.lightPreview;
    if (spot && Math.hypot(tower.x - spot.x, tower.z - spot.z) <= spot.reach) return this.pulse(LIT, LIT_TINT, this.time);
    const revealed = this.time - this.revealFrom;
    if (revealed < REVEAL_SECONDS) return this.pulse(REVEAL, MOON_REVEAL, revealed);
    return MOON_TINT;
  }

  private pulse(peak: THREE.Color, steady: number, phase: number): number {
    if (reducedMotion.matches) return steady;
    const amount = 0.5 - 0.5 * Math.cos(phase * PREVIEW_PULSE);
    return this.tintColor.setHex(MOON_TINT).lerp(peak, amount).getHex();
  }

  private removeTowerExtras(view: TowerView): void {
    if (view.boostRing) {
      this.scene.remove(view.boostRing);
      view.boostRing = null;
    }
    if (view.aura) {
      for (const ring of view.aura.rings) {
        this.scene.remove(ring);
        ring.material.dispose();
      }
      view.aura = null;
    }
  }

  private disposeTowerModel(model: TowerModel): void {
    if (model === this.lifted?.model) this.lifted = null;
    this.scene.remove(model.root);
    disposeMaterials(model.root);
  }

  private syncProjectiles(dt: number): void {
    this.seen.clear();
    for (const p of this.game.projectiles) {
      this.seen.add(p.id);
      const view = this.projectiles.get(p.id) ?? this.addProjectile(p);
      this.updateProjectile(view, p, dt);
    }
    for (const id of this.projectiles.keys()) if (!this.seen.has(id)) this.removeProjectile(id);
  }

  private addProjectile(p: Projectile): ProjectileView {
    const view = this.poolFor(p.kind).pop() ?? this.createProjectileView(p.kind);
    const muzzle = this.towers.get(p.towerId)?.model.muzzleHeight ?? 1;
    const span = Math.hypot(p.toX - p.fromX, p.toZ - p.fromZ);
    view.startHeight = muzzle;
    view.endHeight = p.homing && p.targetId !== null ? this.enemyHeight(p.targetId) : 0.05;
    view.arc = p.kind === 'shell' ? Math.max(1, span * 0.4) : p.kind === 'arrow' ? span * 0.08 : 0.05;
    view.last.set(p.fromX, muzzle, p.fromZ);
    view.trailTimer = 0;
    view.model.object.visible = true;
    this.projectiles.set(p.id, view);
    return view;
  }

  private createProjectileView(kind: ProjectileKind): ProjectileView {
    const model = createProjectileModel(kind);
    this.scene.add(model.object);
    return { kind, model, startHeight: 0, endHeight: 0, arc: 0, last: new THREE.Vector3(), trailTimer: 0 };
  }

  private poolFor(kind: ProjectileKind): ProjectileView[] {
    let pool = this.projectilePool.get(kind);
    if (!pool) {
      pool = [];
      this.projectilePool.set(kind, pool);
    }
    return pool;
  }

  private updateProjectile(view: ProjectileView, p: Projectile, dt: number): void {
    const { object, fuse } = view.model;
    const t = p.progress;
    const y = view.startHeight + (view.endHeight - view.startHeight) * t + view.arc * 4 * t * (1 - t);
    object.position.set(p.x, y, p.z);
    if (p.kind === 'arrow') {
      if (object.position.distanceToSquared(view.last) > 1e-6) object.lookAt(scratch.copy(object.position).multiplyScalar(2).sub(view.last));
    } else {
      object.rotation.y += dt * 12;
      object.rotation.x += dt * 8;
    }
    view.last.copy(object.position);
    if (dt <= 0) return;
    fuse?.scale.setScalar(0.8 + 0.5 * Math.random());
    const interval = TRAIL_INTERVAL[p.kind];
    if (!interval) return;
    view.trailTimer += dt;
    if (view.trailTimer < interval) return;
    view.trailTimer %= interval;
    this.onTrail?.(p.kind, p.x, y, p.z);
  }

  private removeProjectile(id: number): void {
    const view = this.projectiles.get(id);
    if (!view) return;
    view.model.object.visible = false;
    this.poolFor(view.kind).push(view);
    this.projectiles.delete(id);
  }
}

function walk(view: EnemyView, gait: Gait): void {
  const { body, legs, weapon, weaponRest } = view.model;
  const s = Math.sin(view.walkPhase);
  if (legs.length === 2) {
    legs[0].rotation.x = -s * gait.leg;
    legs[1].rotation.x = s * gait.leg;
  }
  if (weapon) weapon.rotation.x = weaponRest - s * gait.arm;
  body.position.y = Math.abs(s) * gait.bob;
  body.rotation.z = s * gait.roll + view.turnLean;
  body.rotation.x = gait.lean;
}

function gallop(view: EnemyView): void {
  const { body, legs, tail } = view.model;
  const p = view.walkPhase;
  legs.forEach((leg, i) => (leg.rotation.x = Math.sin(p + WOLF_LEG_PHASES[i]) * 0.8));
  body.position.y = (0.5 + 0.5 * Math.sin(p)) * 0.07;
  body.rotation.x = Math.sin(p + Math.PI / 2) * 0.12;
  body.rotation.z = view.turnLean;
  if (tail) tail.rotation.y = Math.sin(p) * 0.35;
}

function wingAngle(u: number): number {
  const w = ((u % 1) + 1) % 1;
  return w < 0.4
    ? THREE.MathUtils.lerp(0.75, -0.45, easeInOutSine(w / 0.4))
    : THREE.MathUtils.lerp(-0.45, 0.75, easeInOutSine((w - 0.4) / 0.6));
}

function flap(view: EnemyView, enemy: Enemy): void {
  const { body, wings, wingTips } = view.model;
  const u = (view.walkPhase * 1.6) / (Math.PI * 2);
  const angle = wingAngle(u);
  if (wings) {
    wings[0].rotation.z = -angle;
    wings[1].rotation.z = angle;
  }
  if (wingTips) {
    const tip = 0.5 * wingAngle(u - 0.06);
    wingTips[0].rotation.z = -tip;
    wingTips[1].rotation.z = tip;
  }
  body.position.y = FLY_HEIGHT * smoothstep(0, 1, enemy.distance / 2) + 0.07 * Math.sin(Math.PI * 2 * u - 0.6);
  body.rotation.x = 0.08 * angle;
  body.rotation.z = view.turnLean;
  if (view.shadow) {
    view.shadow.position.set(enemy.x, BLOB_LIFT, enemy.z);
    view.shadow.scale.setScalar(enemy.spec.radius * 1.4 * (1 + 0.08 * angle));
  }
}

function topple(d: DyingView, sinkT: number): void {
  const body = d.model.body;
  const knight = d.kind === 'knight';
  const start = knight ? 0.12 : 0.08;
  const bounce = clamp01((d.age - start - 0.3) / 0.15);
  const angle = (Math.PI / 2) * easeInQuad(clamp01((d.age - start) / 0.3)) - 0.12 * Math.sin(Math.PI * bounce) * (1 - bounce);
  const kneel = knight ? 0.2 * easeOutCubic(Math.min(1, d.age / 0.12)) : 0;
  body.position.y = d.startY * (1 - clamp01(d.age / 0.08)) - kneel - 0.6 * easeInCubic(sinkT);
  if (d.kind === 'wolf') body.rotation.set(0, 0, d.side * angle);
  else body.rotation.set(angle, 0, 0);
}

function fallFromSky(d: DyingView, dt: number, sinkT: number): void {
  const { body, wings } = d.model;
  if (wings) {
    const fold = 1 - Math.exp(-dt * 30);
    wings[0].rotation.z += (-1.2 - wings[0].rotation.z) * fold;
    wings[1].rotation.z += (1.2 - wings[1].rotation.z) * fold;
  }
  const u = clamp01(d.age / 0.45);
  const altitude = d.startY * (1 - u * u);
  body.position.y = altitude - 0.6 * easeInCubic(sinkT);
  body.rotation.y += 9 * dt;
  if (!d.shadow) return;
  const landed = d.startY > 0.01 ? 1 - altitude / d.startY : 1;
  d.shadow.scale.setScalar(d.radius * 1.4 * (1 + 0.3 * landed));
  (d.shadow.material as THREE.MeshBasicMaterial).opacity = BLOB_OPACITY * (1 - sinkT);
}

const bannerWave = (y: number, t: number, seed: number) => Math.sin(t * 2.6 + y * 3.5 + seed) * 0.07 * (-y / 1.05);

function waveCloth(rig: ClothRig, t: number, seed: number): void {
  const position = rig.mesh.geometry.attributes.position as THREE.BufferAttribute;
  const normal = rig.mesh.geometry.attributes.normal as THREE.BufferAttribute;
  const array = position.array as Float32Array;
  const normals = normal.array as Float32Array;
  const base = rig.base;
  for (let i = 0; i < array.length; i += 3) {
    const x = base[i];
    const y = base[i + 1];
    let slopeX = 0;
    let slopeY = 0;
    array[i] = x;
    if (rig.kind === 'banner') {
      array[i + 1] = y;
      array[i + 2] = base[i + 2] + bannerWave(y, t, seed);
      const phase = t * 2.6 + y * 3.5 + seed;
      slopeY = (-0.07 / 1.05) * (Math.sin(phase) + y * 3.5 * Math.cos(phase));
    } else {
      const phase = t * 6 - x * 9 + seed;
      array[i + 1] = y + 0.01 * Math.sin(t * 9 + x * 12);
      array[i + 2] = base[i + 2] + Math.sin(phase) * 0.05 * (x / 0.42);
      slopeX = (0.05 / 0.42) * (Math.sin(phase) - 9 * x * Math.cos(phase));
    }
    const length = Math.hypot(slopeX, slopeY, 1);
    normals[i] = -slopeX / length;
    normals[i + 1] = -slopeY / length;
    normals[i + 2] = 1 / length;
  }
  position.needsUpdate = true;
  normal.needsUpdate = true;
}

function bannerCharge(cloth: ClothRig[]): THREE.Object3D | null {
  const banner = cloth.find((rig) => rig.kind === 'banner');
  return banner?.mesh.parent?.children.find((c) => c !== banner.mesh) ?? null;
}

function setEmissive(model: TowerModel, hex: number): void {
  model.root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const material = o.material;
    if (material instanceof THREE.MeshStandardMaterial && material !== model.glow) material.emissive.setHex(hex);
  });
}

function rangeAlphaTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [stop, alpha] of [
    [0, 0.04],
    [0.6, 0.07],
    [1, 0.16],
  ]) {
    const v = Math.round(alpha * 255);
    gradient.addColorStop(stop, `rgb(${v},${v},${v})`);
  }
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

function flatMesh(geometry: THREE.BufferGeometry, color: number, opacity: number): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

class RangeRing {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly width: number;
  private readonly dashed: boolean;
  private readonly cache = new Map<number, THREE.BufferGeometry>();

  constructor(width: number, color: number, opacity: number, dashed = false) {
    this.width = width;
    this.dashed = dashed;
    this.mesh = flatMesh(new THREE.RingGeometry(0.9, 1, 8), color, opacity);
  }

  setRange(range: number): void {
    let geometry = this.cache.get(range);
    if (!geometry) {
      geometry = this.dashed ? dashedRing(range - this.width, range) : new THREE.RingGeometry(range - this.width, range, 128);
      this.cache.set(range, geometry);
      if (this.cache.size > RANGE_CACHE) this.evictExcept(geometry);
    }
    this.mesh.geometry = geometry;
  }

  private evictExcept(keep: THREE.BufferGeometry): void {
    for (const [range, geometry] of this.cache) {
      if (geometry === keep || geometry === this.mesh.geometry) continue;
      geometry.dispose();
      this.cache.delete(range);
      return;
    }
  }
}

const RANGE_CACHE = 4;

class ReachRings {
  readonly edge: RangeRing;
  readonly lost: RangeRing;

  constructor(width: number, opacity: number, lostOpacity: number) {
    this.edge = new RangeRing(width, CREAM, opacity);
    this.lost = new RangeRing(width * 0.6, MOON_GREY, lostOpacity, true);
  }

  place(tower: Tower, game: Game, color: number): number {
    const range = reachOf(tower);
    const centre = game.reachCentre(tower);
    this.edge.setRange(range);
    this.edge.mesh.position.set(centre.x - tower.x, this.edge.mesh.position.y, centre.z - tower.z);
    this.edge.mesh.material.color.setHex(tower.dark ? MOON_GREY : color);
    this.lost.mesh.visible = tower.dark;
    if (tower.dark) {
      const full = baseReachOf(tower);
      const drift = game.driftAt(tower.kind, full);
      this.lost.setRange(full);
      this.lost.mesh.position.set(drift.x, this.lost.mesh.position.y, drift.z);
    }
    return range;
  }
}

class SelectionMarker {
  readonly root = new THREE.Group();
  private readonly disc: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly rings = new ReachRings(0.07, 0.9, DASHED_OPACITY);
  private readonly brackets: THREE.Mesh;

  constructor() {
    this.disc = flatMesh(new THREE.CircleGeometry(1, 64), CREAM, 1);
    this.disc.material.alphaMap = rangeAlphaTexture();
    const base = flatMesh(new THREE.RingGeometry(0.72, 0.8, 48), CREAM, 0.95);
    const arcs = [0, 1, 2, 3].map((k) => new THREE.RingGeometry(0.84, 0.9, 6, 1, (k * Math.PI) / 2 - Math.PI / 12, Math.PI / 6));
    this.brackets = flatMesh(mergeGeometries(arcs), CREAM, 0.95);
    this.rings.edge.mesh.position.y = 0.004;
    this.rings.lost.mesh.position.y = 0.004;
    base.position.y = 0.008;
    this.brackets.position.y = 0.008;
    this.root.add(this.disc, this.rings.edge.mesh, this.rings.lost.mesh, base, this.brackets);
    this.root.position.y = 0.03;
    this.root.visible = false;
  }

  show(tower: Tower | null, time: number, game: Game): void {
    this.root.visible = !!tower;
    if (!tower) return;
    this.root.position.x = tower.x;
    this.root.position.z = tower.z;
    const color = tower.kind === 'banner' ? C.OR : CREAM;
    const range = this.rings.place(tower, game, color);
    this.disc.scale.setScalar(range);
    this.disc.position.x = this.rings.edge.mesh.position.x;
    this.disc.position.z = this.rings.edge.mesh.position.z;
    this.disc.material.color.setHex(tower.dark ? MOON_GREY : color);
    this.brackets.rotation.z = time * 0.6;
  }
}

class HoverMarker {
  readonly root = new THREE.Group();
  private readonly rings = new ReachRings(0.05, 0.4, DASHED_OPACITY * 0.6);

  constructor() {
    const base = flatMesh(new THREE.RingGeometry(0.72, 0.78, 48), CREAM, 0.5);
    base.position.y = 0.004;
    this.root.add(this.rings.edge.mesh, this.rings.lost.mesh, base);
    this.root.position.y = 0.028;
    this.root.visible = false;
  }

  show(tower: Tower | null, game: Game): void {
    this.root.visible = !!tower;
    if (!tower) return;
    this.root.position.x = tower.x;
    this.root.position.z = tower.z;
    this.rings.place(tower, game, CREAM);
  }
}

function markTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 104;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(5.5, 5.5);
  ctx.translate(-2.55, -0.36);
  const shield = new Path2D('M4 2h16v9.5c0 5-3.4 8.6-8 10.5-4.6-1.9-8-5.5-8-10.5z');
  ctx.fillStyle = '#e2b33c';
  ctx.fill(shield);
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = '#151e38';
  ctx.stroke(shield);
  ctx.fillStyle = '#151e38';
  ctx.fill(new Path2D('M7.9 7.6l2.1 2 2-3 2 3 2.1-2-.9 5.6H8.8z'));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

class MarkBadge {
  private readonly badge: THREE.Sprite;
  private readonly ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private enemyId: number | null = null;
  private age = 0;

  constructor(scene: THREE.Scene) {
    this.badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: markTexture(), sizeAttenuation: false, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
    this.badge.center.set(0.5, 0);
    this.badge.renderOrder = 14;
    this.ring = flatMesh(new THREE.RingGeometry(0.84, 1, 48), C.OR, 0.9);
    Object.assign(this.ring.material, { polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 });
    this.hide();
    scene.add(this.badge, this.ring);
  }

  place(enemyId: number, x: number, z: number, y: number, radius: number): void {
    if (enemyId !== this.enemyId) {
      this.enemyId = enemyId;
      this.age = reducedMotion.matches ? MARK_POP : 0;
    }
    this.badge.visible = this.ring.visible = true;
    this.badge.position.set(x, y, z);
    this.ring.position.set(x, 0.05, z);
    this.ring.scale.setScalar(radius * 2.3);
  }

  animate(dt: number, camera: THREE.Camera): void {
    if (!this.badge.visible) return;
    this.age += dt;
    const pop = easeOutBack(clamp01(this.age / MARK_POP), 2);
    const height = ((2 * MARK_PX) / (window.innerHeight * camera.projectionMatrix.elements[5])) * pop;
    this.badge.scale.set(height * 0.8, height, 1);
  }

  hide(): void {
    this.enemyId = null;
    this.badge.visible = this.ring.visible = false;
  }
}

const CHEVRONS_PER_GATE = 4;

function chevronGeometry(): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.35, 0);
  shape.lineTo(0, -0.3);
  shape.lineTo(0.35, 0);
  shape.lineTo(0.35, 0.14);
  shape.lineTo(0, -0.16);
  shape.lineTo(-0.35, 0.14);
  return new THREE.ShapeGeometry(shape).scale(1.3, 1.3, 1);
}

class GateMarkers {
  private readonly scene: THREE.Scene;
  private readonly geometry = chevronGeometry();
  private markers: { root: THREE.Group; chevrons: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] }[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  setRoutes(game: Game): void {
    for (const m of this.markers) {
      this.scene.remove(m.root);
      for (const c of m.chevrons) c.material.dispose();
    }
    this.markers = game.routes.map((route) => {
      const root = new THREE.Group();
      const chevrons = Array.from({ length: CHEVRONS_PER_GATE }, () => {
        const material = new THREE.MeshBasicMaterial({ color: C.GULES, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
        const chevron = new THREE.Mesh(this.geometry, material);
        chevron.rotation.x = -Math.PI / 2;
        chevron.position.y = 0.05;
        root.add(chevron);
        return chevron;
      });
      const start = route.pointAt(0);
      root.position.set(start.x, 0, start.z);
      root.rotation.y = route.headingAt(0);
      root.visible = false;
      this.scene.add(root);
      return { root, chevrons };
    });
  }

  update(time: number, routes: number[], canStart: boolean, planning: boolean): void {
    const base = planning ? 0.55 : 0.32;
    this.markers.forEach((m, i) => {
      m.root.visible = canStart && routes.includes(i);
      if (!m.root.visible) return;
      m.chevrons.forEach((chevron, j) => {
        const phase = (time * 0.9 + j / CHEVRONS_PER_GATE) % 1;
        chevron.position.z = 1.2 + phase * 2.6;
        chevron.material.opacity = base * Math.sin(Math.PI * phase);
      });
    });
  }
}

const VOLLEY_MARKERS = 3;

class VolleyMarkers {
  private readonly markers: { ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; disc: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> }[];

  constructor(scene: THREE.Scene) {
    const ringGeometry = new THREE.RingGeometry(0.94, 1, 64);
    const discGeometry = new THREE.CircleGeometry(1, 48);
    this.markers = Array.from({ length: VOLLEY_MARKERS }, () => {
      const ring = flatMesh(ringGeometry, VOLLEY_COLOR, 0.8);
      const disc = flatMesh(discGeometry, VOLLEY_COLOR, 0.15);
      ring.visible = disc.visible = false;
      scene.add(ring, disc);
      return { ring, disc };
    });
  }

  update(game: Game): void {
    const volleys = game.volleys;
    const spec = volleys.length ? game.abilitySpec('volley') : null;
    const radius = spec?.radius ?? 1;
    const delay = spec?.delay ?? 0;
    this.markers.forEach(({ ring, disc }, i) => {
      const volley = volleys[i];
      ring.visible = disc.visible = !!volley;
      if (!volley) return;
      const fill = delay > 0 ? clamp01(1 - volley.timeLeft / delay) : 1;
      ring.position.set(volley.x, 0.05, volley.z);
      ring.scale.setScalar(radius);
      disc.position.set(volley.x, 0.048, volley.z);
      disc.scale.setScalar(Math.max(0.001, radius * fill));
      disc.material.opacity = 0.15 + 0.2 * fill;
    });
  }
}

function wrapAngle(angle: number): number {
  let delta = angle % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

function lerpAngle(from: number, to: number, t: number): number {
  return from + wrapAngle(to - from) * t;
}

function liveryFor(game: Game): TowerLivery | null {
  return game.loadout.boons.length ? towerLivery(liveryOf(armsOf(game.loadout.boons))) : null;
}
