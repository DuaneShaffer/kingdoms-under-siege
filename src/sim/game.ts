import { ABILITY_ORDER } from '../data/abilities';
import { ALARM_SECONDS, BEACON_HOPS, BEACON_REACH, LONE_RADIUS } from '../data/boons';
import { CASTLE_REACH, DOWNWIND, NIGHT, WIND } from '../data/day';
import { ENEMIES, MIN_DAMAGE_FRACTION } from '../data/enemies';
import { CRATER, MARKSMAN_MULTIPLIER, STEWARD_CAP, WINTER } from '../data/honours';
import { LAST_STAND } from '../data/keep';
import { SELL_REFUND_RATE, TOWER_ORDER, TOWERS } from '../data/towers';
import type {
  AbilityKind,
  AbilitySpec,
  DaySpec,
  EnemyKind,
  HonourKind,
  KingdomEffect,
  RuleEffect,
  TowerEffect,
  TowerStats,
  LevelSpec,
  Lighting,
  ProjectileKind,
  Slow,
  TargetMode,
  TowerKind,
  UpgradeTier,
  WaveGroup,
} from '../data/types';
import type {
  ArmorTally,
  Buff,
  Crater,
  DamageSource,
  DamageVia,
  Enemy,
  GameEvent,
  GameStats,
  Light,
  LightKind,
  MarkClearReason,
  PendingVolley,
  Projectile,
  Tower,
  TowerRecord,
} from './entities';
import {
  abilitySpecFor,
  applyTowerEffect,
  discounted,
  FULL_LOADOUT,
  honoursOf,
  kingdomEffectOf,
  round2,
  ruleEffectOf,
  towerEffectFor,
  type Loadout,
  type VeteranOrder,
} from './loadout';
import { distance, headingOf, seededRandom, toVec2, type Vec2, within } from './math';
import { Route } from './route';
import { distanceToRiver, generateObstacles, riversOf, type Obstacle, type River } from './terrain';

export type Phase = 'planning' | 'wave' | 'won' | 'lost';

export type PlacementProblem = 'bounds' | 'road' | 'water' | 'tower' | 'obstacle' | 'castle' | 'gold' | 'locked' | 'vow';

export const PLACEMENT_MESSAGES: Record<PlacementProblem, string> = {
  bounds: 'Build inside the battlefield.',
  road: 'Too close to the road.',
  water: 'You can’t build in the river.',
  tower: 'Too close to another tower.',
  obstacle: 'Something is in the way.',
  castle: 'Too close to the castle.',
  gold: 'Not enough gold.',
  locked: 'You haven’t unlocked that tower in this run.',
  vow: 'Your vow of Bare Walls allows no more towers.',
};

const THREAT_HEALTH = 0.15;
const THREAT_COUNT = 0.1;

const STEP = 1 / 60;
const MAX_STEPS_PER_UPDATE = 30;
const TOWER_SPACING = 1;
const TOWER_FOOTPRINT = 0.45;
const ROAD_MARGIN = 0.4;
const WATER_MARGIN = 0.3;
const CASTLE_CLEARANCE = 2;
const GRID = 0.5;
const HOMING_HIT_DISTANCE = 0.12;
const FLYER_LANE = 0.6;
const MIN_FLIGHT_TIME = 0.35;
const SHARED_GATE = 0.5;
export const GATE_AT = 0.6;
export const NO_DRIFT: Vec2 = Object.freeze({ x: 0, z: 0 });
export const MARK_COOLDOWN = 8;
export const GLANCE_FRACTION = 1 / 3;
export const NO_BUFF: Buff = Object.freeze({ damage: 0, rate: 0, range: 0, banners: 0 });
export const LEVY_GOLD = 60;
export const LEVY_CROWNS = 1;
export const LEVY_MAX = 2;
export const MUSTER_CROWNS = 2;

export function chilled(e: Enemy): boolean {
  return e.slowTimeLeft > 0 || e.frozenTimeLeft > 0;
}

export function baseReachOf(t: Tower): number {
  return round2(t.stats.range * (1 + t.buff.range));
}

export function reachOf(t: Tower): number {
  const base = baseReachOf(t);
  return t.dark ? round2(base * (1 - NIGHT.rangeLoss)) : base;
}

export interface Inspiration {
  damage: number;
  rate: number;
  banners: number;
}

export function relayInspiration(shooters: readonly Vec2[], direct: readonly Inspiration[], hops = BEACON_HOPS): Inspiration[] {
  const links = shooters.map((a, i) => shooters.flatMap((b, j) => (j !== i && distance(a, b) <= BEACON_REACH ? [j] : [])));
  return direct.map((own, i) => {
    let { damage, rate } = own;
    const seen = new Set([i]);
    let frontier = [i];
    for (let hop = 0; hop < hops && frontier.length; hop++) {
      const next: number[] = [];
      for (const j of frontier) {
        for (const k of links[j]) {
          if (seen.has(k)) continue;
          seen.add(k);
          next.push(k);
          damage = Math.max(damage, direct[k].damage);
          rate = Math.max(rate, direct[k].rate);
        }
      }
      frontier = next;
    }
    return { damage, rate, banners: own.banners };
  });
}

type Boost = 'tarred' | 'shatter';

interface HitTags {
  boost?: Boost;
  honour?: HonourKind;
}

interface ScheduledSpawn {
  time: number;
  kind: EnemyKind;
  wave: number;
  route: number;
}

export class Game {
  readonly level: LevelSpec;
  readonly routes: Route[];
  readonly flightRoutes: Route[];
  readonly rivers: River[];
  readonly obstacles: Obstacle[];
  readonly castle: Vec2;
  readonly loadout: Loadout;
  readonly waves: WaveGroup[][];
  readonly kingdom: Required<KingdomEffect>;
  readonly rules: Required<RuleEffect>;
  readonly honours: ReadonlySet<HonourKind>;
  readonly day: DaySpec | null;
  readonly lights: Light[];
  private readonly fixedLightCount: number;
  private readonly towerEffects = new Map<TowerKind, Required<TowerEffect>>();
  private readonly abilitySpecs = new Map<AbilityKind, AbilitySpec>();
  private readonly freeBuilds: Set<TowerKind>;

  phase: Phase = 'planning';
  gold: number;
  lives: number;
  wavesStarted = 0;
  enemies: Enemy[] = [];
  towers: Tower[] = [];
  projectiles: Projectile[] = [];
  volleys: PendingVolley[] = [];
  abilityCooldowns = Object.fromEntries(ABILITY_ORDER.map((k) => [k, 0])) as Record<AbilityKind, number>;
  abilityCharges: Record<AbilityKind, number>;
  craters: Crater[] = [];
  alarmLeft = 0;
  crownsLeft: number;
  leviesLeft = LEVY_MAX;
  veteran: VeteranOrder | null;
  markedId: number | null = null;
  markCooldownLeft = 0;
  readonly markCooldown = MARK_COOLDOWN;
  readonly cheats = { invulnerable: false };
  daylight: Lighting;
  wind: Vec2 | null = null;
  windFrom: number | null = null;
  lastStandReady: boolean;
  readonly stats: GameStats = {
    towers: new Map(),
    abilityDamage: 0,
    abilityKills: 0,
    leaksByWave: [],
    leaksByKind: {},
    armor: { arrow: emptyTally(), shell: emptyTally(), frost: emptyTally(), volley: emptyTally(), sally: emptyTally() },
    arrowArmorByKind: {},
    goldEarned: 0,
    goldSpent: 0,
    earlyCalls: 0,
    boonGains: {},
    honours: { marksman: 0, sapper: 0, winter: 0, steward: 0 },
    peakTowers: 0,
    lastStand: null,
    night: { towerSeconds: 0, darkSeconds: 0 },
  };

  private pendingEvents: GameEvent[] = [];
  private schedule: ScheduledSpawn[] = [];
  private readonly waveRemaining = new Map<number, number>();
  private waveClock = 0;
  private accumulator = 0;
  private nextId = 1;
  private aurasDirty = false;
  private lightsDirty = true;
  private spawnCount = 0;
  private readonly random: () => number;

  constructor(level: LevelSpec, loadout: Loadout = FULL_LOADOUT) {
    this.level = level;
    this.loadout = loadout;
    this.kingdom = kingdomEffectOf(loadout.boons);
    this.rules = ruleEffectOf(loadout.boons);
    this.honours = new Set(honoursOf(loadout.boons));
    this.freeBuilds = new Set(loadout.freeTowers ?? []);
    for (const kind of TOWER_ORDER) this.towerEffects.set(kind, towerEffectFor(loadout.boons, kind));
    for (const kind of ABILITY_ORDER) this.abilitySpecs.set(kind, abilitySpecFor(kind, this.kingdom, this.rules));
    this.abilityCharges = Object.fromEntries(ABILITY_ORDER.map((k) => [k, this.maxCharges(k)])) as Record<AbilityKind, number>;
    this.crownsLeft = loadout.crowns ?? 0;
    this.veteran = loadout.veteran ?? null;
    const countScale = 1 + THREAT_COUNT * loadout.threat;
    this.waves = level.waves.map((wave) => wave.map((g) => ({ ...g, count: Math.max(1, Math.round(g.count * countScale)) })));
    this.routes = level.routes.map((r) => new Route(r.map(toVec2), level.cornerRadius));
    this.castle = toVec2(level.castle);
    this.flightRoutes = this.routes.map((r) => new Route([r.start, r.end], 0));
    this.rivers = riversOf(level);
    this.obstacles = generateObstacles(level, this.routes, this.rivers);
    this.gold = level.startingGold + this.kingdom.startingGold;
    this.lives = loadout.lives ?? level.lives;
    this.random = seededRandom(level.decorSeed + 1);
    this.day = loadout.day ?? null;
    this.daylight = level.lighting;
    this.lights = this.day ? this.fixedLights() : [];
    this.fixedLightCount = this.lights.length;
    this.lastStandReady = !loadout.lastStandSpent;
    this.turnDay(true);
  }

  get totalWaves(): number {
    return this.waves.length;
  }

  get nextWave(): WaveGroup[] | undefined {
    return this.waves[this.wavesStarted];
  }

  get activeWaves(): number[] {
    return [...this.waveRemaining.keys()];
  }

  get outstandingEnemies(): number {
    return this.schedule.length + this.enemies.length;
  }

  get earlyCallBonus(): number {
    return this.phase === 'wave' ? Math.round(10 + 1.5 * this.outstandingEnemies) : 0;
  }

  get canStartWave(): boolean {
    return !this.over && !!this.nextWave;
  }

  get over(): boolean {
    return this.phase === 'won' || this.phase === 'lost';
  }

  get alarmRateNow(): number {
    return this.alarmLeft > 0 ? this.rules.alarmRate : 0;
  }

  get crownsSpent(): number {
    return (this.loadout.crowns ?? 0) - this.crownsLeft;
  }

  get atTowerCap(): boolean {
    return this.loadout.maxTowers !== undefined && this.towers.length >= this.loadout.maxTowers;
  }

  get night(): boolean {
    return this.day !== null && this.daylight === 'night';
  }

  get dayWave(): number {
    return Math.max(1, this.phase === 'planning' ? Math.min(this.totalWaves, this.wavesStarted + 1) : this.wavesStarted);
  }

  partOf(wave: number): Lighting {
    if (!this.day) return this.level.lighting;
    const { parts } = this.day;
    return parts[Math.max(0, Math.min(parts.length - 1, wave - 1))];
  }

  get windTurnsAt(): number | null {
    const turnAt = this.day?.turnAt;
    return turnAt !== undefined && this.dayWave < turnAt && turnAt <= this.totalWaves ? turnAt : null;
  }

  litBy(x: number, z: number, lasting = false): LightKind | null {
    const p = { x, z };
    const count = lasting ? this.fixedLightCount : this.lights.length;
    for (let i = 0; i < count; i++) {
      const light = this.lights[i];
      if (within(light, p, light.reach)) return light.kind;
    }
    return this.towers.some((t) => t.stats.aura && within(t, p, NIGHT.lightReach)) ? 'banner' : null;
  }

  reaches(tower: Tower, enemy: Enemy): boolean {
    return this.reachTest(tower)(enemy);
  }

  reachCentre(t: Tower): Vec2 {
    const drift = this.driftAt(t.kind, reachOf(t));
    return { x: t.x + drift.x, z: t.z + drift.z };
  }

  driftAt(kind: TowerKind, reach: number): Vec2 {
    const wind = this.wind;
    if (!wind || TOWERS[kind].projectile !== 'arrow') return NO_DRIFT;
    const push = WIND.reach * reach;
    return { x: push * wind.x, z: push * wind.z };
  }

  kindle(kind: 'shell' | 'volley', x: number, z: number, seconds: number): void {
    if (!this.night) return;
    const p = { x, z };
    for (let i = this.fixedLightCount; i < this.lights.length; i++) {
      const light = this.lights[i];
      if (light.kind !== kind || !within(light, p, NIGHT.mergeRadius)) continue;
      light.timeLeft = Math.max(light.timeLeft, seconds);
      return;
    }
    if (this.lights.length - this.fixedLightCount >= NIGHT.cap) this.lights.splice(this.fixedLightCount, 1);
    this.lights.push({ kind, x, z, reach: NIGHT.lightReach, timeLeft: seconds });
    this.lightsDirty = true;
  }

  healthMultiplier(wave: number): number {
    return (1 + this.level.healthGrowthPerWave * Math.max(0, wave - 1)) * (1 + THREAT_HEALTH * this.loadout.threat);
  }

  sallyDamage(): number {
    return Math.round(LAST_STAND.damage * this.healthMultiplier(Math.max(1, this.wavesStarted)));
  }

  routeFor(enemy: Enemy): Route {
    return enemy.spec.flying ? this.flightRoutes[enemy.route] : this.routes[enemy.route];
  }

  routesUsedBy(wave: WaveGroup[]): number[] {
    const used = new Set<number>();
    for (const g of wave) {
      if (g.route !== undefined) used.add(g.route);
      else this.routes.forEach((_, i) => used.add(i));
    }
    return [...used].sort();
  }

  drainEvents(): GameEvent[] {
    const events = this.pendingEvents;
    this.pendingEvents = [];
    return events;
  }

  update(dt: number): void {
    if (this.over) return;
    this.accumulator = Math.min(this.accumulator + dt, STEP * MAX_STEPS_PER_UPDATE);
    while (this.accumulator >= STEP && !this.over) {
      this.step(STEP);
      this.accumulator -= STEP;
    }
  }

  startWave(): boolean {
    const wave = this.nextWave;
    if (!wave || !this.canStartWave) return false;
    const early = this.phase === 'wave';
    const bonus = this.earlyCallBonus;
    if (early) {
      this.earn(bonus);
      this.stats.earlyCalls++;
    }
    this.wavesStarted++;
    const number = this.wavesStarted;
    const spawns = wave.flatMap((group) =>
      Array.from({ length: group.count }, (_, i) => ({
        time: this.waveClock + (group.startAt ?? 0) + i * group.interval,
        kind: group.enemy,
        wave: number,
        route: group.route ?? this.spawnCount++ % this.routes.length,
      })),
    );
    this.schedule = [...this.schedule, ...spawns].sort((a, b) => a.time - b.time);
    this.waveRemaining.set(number, spawns.length);
    this.phase = 'wave';
    this.emit({ type: 'waveStarted', wave: number, early, bonus });
    this.turnDay();
    return true;
  }

  snap(x: number, z: number): Vec2 {
    return { x: Math.round(x / GRID) * GRID, z: Math.round(z / GRID) * GRID };
  }

  placementProblem(kind: TowerKind, x: number, z: number, free = false): PlacementProblem | null {
    const { halfWidth, halfDepth, roadWidth } = this.level;
    const p = { x, z };
    if (Math.abs(x) > halfWidth - TOWER_FOOTPRINT || Math.abs(z) > halfDepth - TOWER_FOOTPRINT) return 'bounds';
    if (this.routes.some((r) => r.distanceTo(p) < roadWidth / 2 + ROAD_MARGIN)) return 'road';
    if (this.rivers.some((r) => distanceToRiver(r, p) < r.width / 2 + WATER_MARGIN)) return 'water';
    if (distance(p, this.castle) < CASTLE_CLEARANCE) return 'castle';
    if (this.obstacles.some((o) => distance(o, p) < o.radius + TOWER_FOOTPRINT)) return 'obstacle';
    if (this.towers.some((t) => distance(t, p) < TOWER_SPACING)) return 'tower';
    if (this.atTowerCap) return 'vow';
    if (!this.owns(kind)) return 'locked';
    if (!free && this.gold < this.costOf(kind)) return 'gold';
    return null;
  }

  unlitRangeAt(kind: TowerKind, x: number, z: number, stats: TowerStats = this.statsFor(kind, TOWERS[kind].stats)): number {
    return this.standsAlone(kind, { x, z }) ? round2(stats.range * (1 + this.rules.loneRange)) : stats.range;
  }

  rangeAt(kind: TowerKind, x: number, z: number, stats: TowerStats = this.statsFor(kind, TOWERS[kind].stats)): number {
    const range = this.unlitRangeAt(kind, x, z, stats);
    return this.night && TOWERS[kind].projectile && this.litBy(x, z, true) === null ? round2(range * (1 - NIGHT.rangeLoss)) : range;
  }

  owns(kind: TowerKind): boolean {
    return this.loadout.towers.includes(kind);
  }

  hasAbility(kind: AbilityKind): boolean {
    return this.loadout.abilities.includes(kind);
  }

  costOf(kind: TowerKind): number {
    if (this.freeBuilds.has(kind)) return 0;
    return discounted(TOWERS[kind].cost, this.towerEffects.get(kind)!);
  }

  upgradeCostOf(kind: TowerKind, tier: UpgradeTier): number {
    return discounted(tier.cost, this.towerEffects.get(kind)!);
  }

  statsFor(kind: TowerKind, base: TowerStats): TowerStats {
    return applyTowerEffect(base, this.towerEffects.get(kind)!);
  }

  abilitySpec(kind: AbilityKind): AbilitySpec {
    return this.abilitySpecs.get(kind)!;
  }

  maxCharges(kind: AbilityKind): number {
    return this.abilitySpec(kind).charges ?? 1;
  }

  build(kind: TowerKind, x: number, z: number): Tower | PlacementProblem {
    if (this.over) return 'bounds';
    const p = this.snap(x, z);
    const problem = this.placementProblem(kind, p.x, p.z);
    if (problem) return problem;

    const cost = this.costOf(kind);
    this.spend(cost);
    this.freeBuilds.delete(kind);
    return this.addTower({ kind, x: p.x, z: p.z, branch: null, tier: 0, stats: this.statsFor(kind, TOWERS[kind].stats), invested: cost });
  }

  veteranStats(): TowerStats | null {
    if (!this.veteran) return null;
    const { kind, branch, tier } = this.veteran;
    return this.statsFor(kind, tier ? TOWERS[kind].branches[branch].tiers[tier - 1].stats : TOWERS[kind].stats);
  }

  placeVeteran(x: number, z: number): Tower | PlacementProblem | null {
    const order = this.veteran;
    if (!order) return null;
    if (this.over) return 'bounds';
    const p = this.snap(x, z);
    const problem = this.placementProblem(order.kind, p.x, p.z, true);
    if (problem) return problem;
    const branch = order.tier ? order.branch : null;
    const tower = this.addTower(
      { kind: order.kind, x: p.x, z: p.z, branch, tier: order.tier, stats: this.veteranStats()!, invested: 0, veteran: true },
      { veteranOf: order.from, carriedKills: order.kills },
    );
    this.veteran = null;
    this.emit({ type: 'veteranPlaced', towerId: tower.id, x: tower.x, z: tower.z });
    return tower;
  }

  nextUpgrade(tower: Tower, branchIndex: number): UpgradeTier | null {
    if (tower.branch !== null && tower.branch !== branchIndex) return null;
    const branch = TOWERS[tower.kind].branches[branchIndex];
    return branch?.tiers[tower.tier] ?? null;
  }

  upgrade(towerId: number, branchIndex: number): boolean {
    const tower = this.findTower(towerId);
    if (!tower || this.over) return false;
    const upgrade = this.nextUpgrade(tower, branchIndex);
    const cost = upgrade ? this.upgradeCostOf(tower.kind, upgrade) : 0;
    if (!upgrade || this.gold < cost) return false;

    this.spend(cost);
    tower.branch = branchIndex;
    tower.tier++;
    tower.stats = this.statsFor(tower.kind, upgrade.stats);
    tower.invested += cost;
    this.aurasDirty = true;
    Object.assign(this.stats.towers.get(towerId)!, { branch: tower.branch, tier: tower.tier });
    this.emit({ type: 'towerUpgraded', x: tower.x, z: tower.z });
    return true;
  }

  sellValue(tower: Tower): number {
    const rate = this.phase === 'planning' ? Math.min(1, round2(SELL_REFUND_RATE + this.rules.sellRefund)) : SELL_REFUND_RATE;
    return Math.floor(tower.invested * rate);
  }

  sell(towerId: number): boolean {
    const tower = this.findTower(towerId);
    if (!tower || this.over) return false;
    const refund = this.sellValue(tower);
    this.gold += refund;
    this.stats.goldSpent -= refund;
    this.gain('engineers', refund - Math.floor(tower.invested * SELL_REFUND_RATE));
    this.towers = this.towers.filter((t) => t !== tower);
    this.aurasDirty = true;
    this.lightsDirty = true;
    this.stats.towers.get(towerId)!.sold = true;
    this.emit({ type: 'towerSold', x: tower.x, z: tower.z, refund });
    return true;
  }

  setTargetMode(towerId: number, mode: TargetMode): void {
    const tower = this.findTower(towerId);
    if (tower) tower.targetMode = mode;
  }

  effectiveDamage(tower: Tower): number {
    return Math.round(tower.stats.damage * (1 + tower.buff.damage));
  }

  effectiveCooldown(tower: Tower): number {
    return tower.stats.cooldown / (1 + tower.buff.rate + this.alarmRateNow);
  }

  abilityReady(kind: AbilityKind): boolean {
    return !this.over && this.hasAbility(kind) && this.abilityCharges[kind] > 0;
  }

  useAbility(kind: AbilityKind, x = 0, z = 0): boolean {
    if (!this.abilityReady(kind)) return false;
    const spec = this.abilitySpec(kind);
    this.abilityCharges[kind]--;
    if (this.abilityCooldowns[kind] <= 0) this.abilityCooldowns[kind] = spec.cooldown;
    if (kind === 'volley') {
      this.volleys.push({ x, z, timeLeft: spec.delay ?? 0 });
      this.emit({ type: 'abilityUsed', ability: kind, x, z });
    } else {
      for (const enemy of this.enemies) if (spec.slow) applySlow(enemy, spec.slow);
      this.emit({ type: 'abilityUsed', ability: kind });
    }
    return true;
  }

  canLevy(): boolean {
    return !this.over && this.leviesLeft > 0 && this.crownsLeft >= LEVY_CROWNS;
  }

  levy(): boolean {
    if (!this.canLevy()) return false;
    this.crownsLeft -= LEVY_CROWNS;
    this.leviesLeft--;
    this.earn(LEVY_GOLD);
    this.emit({ type: 'levied', gold: LEVY_GOLD, leviesLeft: this.leviesLeft });
    return true;
  }

  canMusterReserves(): boolean {
    return !this.over && this.crownsLeft >= MUSTER_CROWNS && this.loadout.abilities.some((k) => this.abilityCharges[k] < this.maxCharges(k));
  }

  musterReserves(): boolean {
    if (!this.canMusterReserves()) return false;
    this.crownsLeft -= MUSTER_CROWNS;
    this.refillAbilities();
    this.emit({ type: 'reservesMustered', abilities: [...this.loadout.abilities] });
    return true;
  }

  get markReady(): boolean {
    return !this.over && this.markCooldownLeft <= 0;
  }

  canMark(enemyId: number): boolean {
    return this.markReady && enemyId !== this.markedId && !!this.findEnemy(enemyId)?.alive;
  }

  markEnemy(enemyId: number): boolean {
    if (!this.canMark(enemyId)) return false;
    const enemy = this.findEnemy(enemyId)!;
    if (this.markedId !== null) this.clearMark('replaced');
    this.markedId = enemyId;
    this.markCooldownLeft = MARK_COOLDOWN;
    this.emit({ type: 'marked', enemyId, kind: enemy.kind, x: enemy.x, z: enemy.z });
    return true;
  }

  findTower(id: number): Tower | undefined {
    return this.towers.find((t) => t.id === id);
  }

  findEnemy(id: number): Enemy | undefined {
    return this.enemies.find((e) => e.id === id);
  }

  debugSkipTo(wave: number): void {
    if (this.phase !== 'planning') return;
    this.wavesStarted = Math.max(0, Math.min(this.totalWaves - 1, wave - 1));
    this.turnDay();
  }

  debugSetDaylight(part: Lighting): void {
    this.changeDaylight(part, this.dayWave);
  }

  debugTurnWind(): void {
    if (this.windFrom !== null) this.changeWind((this.windFrom + 4) % DOWNWIND.length, this.dayWave);
  }

  debugLoseLives(n: number): void {
    if (!this.over) this.loseLives(n, 'goblin', Math.max(1, this.wavesStarted));
  }

  debugReadyLastStand(): void {
    this.lastStandReady = true;
  }

  debugWin(): void {
    if (this.over) return;
    if (this.markedId !== null) this.clearMark('killed');
    this.enemies = [];
    this.schedule = [];
    this.waveRemaining.clear();
    this.wavesStarted = this.totalWaves;
    this.phase = 'won';
    this.emit({ type: 'victory' });
  }

  debugAddGold(amount: number): void {
    this.gold += amount;
  }

  debugClearEnemies(): void {
    for (const e of this.enemies) this.damage(e, e.health + 1000, null, 'volley');
  }

  debugResetCooldowns(): void {
    this.refillAbilities();
    if (this.markCooldownLeft > 0) this.tickMark(this.markCooldownLeft);
  }

  private refillAbilities(): void {
    for (const kind of ABILITY_ORDER) {
      this.abilityCooldowns[kind] = 0;
      this.abilityCharges[kind] = this.maxCharges(kind);
    }
  }

  private addTower(fields: Pick<Tower, 'kind' | 'x' | 'z' | 'branch' | 'tier' | 'stats' | 'invested' | 'veteran'>, record: Partial<TowerRecord> = {}): Tower {
    const tower: Tower = {
      id: this.nextId++,
      buff: NO_BUFF,
      cooldownLeft: 0,
      targetMode: 'first',
      targetId: null,
      aimHeading: headingOf(this.castle.x - fields.x, this.castle.z - fields.z),
      dark: false,
      ...fields,
    };
    this.towers.push(tower);
    this.aurasDirty = true;
    this.lightsDirty = true;
    this.stats.peakTowers = Math.max(this.stats.peakTowers, this.towers.length);
    this.stats.towers.set(tower.id, { kind: tower.kind, branch: tower.branch, tier: tower.tier, damage: 0, kills: 0, sold: false, ...record });
    this.emit({ type: 'towerBuilt', x: tower.x, z: tower.z });
    return tower;
  }

  private standsAlone(kind: TowerKind, p: Vec2, self?: Tower): boolean {
    return this.rules.loneRange > 0 && TOWERS[kind].projectile !== null && !this.towers.some((o) => o !== self && distance(o, p) <= LONE_RADIUS);
  }

  private fixedLights(): Light[] {
    const lights: Light[] = [{ kind: 'castle', x: this.castle.x, z: this.castle.z, reach: CASTLE_REACH, timeLeft: Infinity }];
    for (const route of this.routes) {
      const gate = route.pointAt(GATE_AT);
      if (lights.some((l) => l.kind === 'gate' && within(l, gate, SHARED_GATE))) continue;
      lights.push({ kind: 'gate', x: gate.x, z: gate.z, reach: NIGHT.lightReach, timeLeft: Infinity });
    }
    return lights;
  }

  private turnDay(silent = false): void {
    const day = this.day;
    if (!day) return;
    const wave = this.dayWave;
    const part = this.partOf(wave);
    if (part !== this.daylight) this.changeDaylight(part, wave, silent);
    const from = day.winds[wave >= day.turnAt ? 1 : 0];
    if (from !== this.windFrom) this.changeWind(from, wave, silent);
  }

  private changeDaylight(part: Lighting, wave: number, silent = false): void {
    this.daylight = part;
    this.lightsDirty = true;
    if (part !== 'night') for (const tower of this.towers) tower.dark = false;
    if (!silent) this.emit({ type: 'dayTurned', part, wave });
  }

  private changeWind(from: number, wave: number, silent = false): void {
    const [x, z] = DOWNWIND[from];
    this.windFrom = from;
    this.wind = { x, z };
    if (!silent) this.emit({ type: 'windTurned', from, wave });
  }

  private step(dt: number): void {
    this.tickAbilities(dt);
    this.tickMark(dt);
    this.alarmLeft = Math.max(0, this.alarmLeft - dt);
    if (this.phase === 'wave') this.spawnDue(dt);
    if (this.craters.length) this.tickCraters(dt);
    if (this.day) this.tickLights(dt);
    for (const enemy of this.enemies) this.moveEnemy(enemy, dt);
    for (const enemy of this.enemies) this.healAround(enemy, dt);
    if (this.aurasDirty) this.applyAuras();
    for (const tower of this.towers) this.operateTower(tower, dt);
    this.moveProjectiles(dt);
    this.resolveVolleys(dt);
    this.removeFallen();
  }

  private tickAbilities(dt: number): void {
    for (const kind of ABILITY_ORDER) {
      if (this.abilityCooldowns[kind] <= 0) continue;
      this.abilityCooldowns[kind] = Math.max(0, this.abilityCooldowns[kind] - dt);
      if (this.abilityCooldowns[kind] > 0) continue;
      const max = this.maxCharges(kind);
      this.abilityCharges[kind] = Math.min(max, this.abilityCharges[kind] + 1);
      if (this.abilityCharges[kind] < max) this.abilityCooldowns[kind] = this.abilitySpec(kind).cooldown;
    }
  }

  private tickMark(dt: number): void {
    if (this.markCooldownLeft <= 0) return;
    this.markCooldownLeft = Math.max(0, this.markCooldownLeft - dt);
    if (this.markCooldownLeft === 0) this.emit({ type: 'markReady' });
  }

  private clearMark(reason: MarkClearReason): void {
    const enemyId = this.markedId!;
    this.markedId = null;
    this.emit({ type: 'markCleared', enemyId, reason });
  }

  private spawnDue(dt: number): void {
    this.waveClock += dt;
    while (this.schedule.length && this.schedule[0].time <= this.waveClock) {
      const { kind, wave, route } = this.schedule.shift()!;
      const spec = ENEMIES[kind];
      const health = Math.round(spec.health * this.healthMultiplier(wave));
      const maxLane = spec.flying ? FLYER_LANE : Math.max(0, this.level.roadWidth / 2 - spec.radius - 0.05);
      const enemy: Enemy = {
        id: this.nextId++,
        kind,
        spec,
        wave,
        route,
        lane: (this.random() * 2 - 1) * maxLane,
        health,
        maxHealth: health,
        distance: 0,
        x: 0,
        z: 0,
        slowFactor: 1,
        slowTimeLeft: 0,
        speedFactor: 1,
        miredTimeLeft: 0,
        chilledFor: 0,
        frozenTimeLeft: 0,
        shotBy: [],
        healTimer: spec.heal?.interval ?? 0,
        alive: true,
      };
      this.place(enemy);
      this.enemies.push(enemy);
    }
  }

  private place(enemy: Enemy): void {
    const route = this.routeFor(enemy);
    const p = route.offsetPointAt(enemy.distance, enemy.lane * Math.min(1, enemy.distance / 1.5));
    enemy.x = p.x;
    enemy.z = p.z;
  }

  private moveEnemy(enemy: Enemy, dt: number): void {
    if (!enemy.alive) return;
    if (enemy.slowTimeLeft > 0) {
      enemy.slowTimeLeft -= dt;
      if (enemy.slowTimeLeft <= 0) enemy.slowFactor = 1;
    }
    if (enemy.miredTimeLeft > 0) enemy.miredTimeLeft = Math.max(0, enemy.miredTimeLeft - dt);
    if (enemy.frozenTimeLeft > 0) {
      enemy.frozenTimeLeft = Math.max(0, enemy.frozenTimeLeft - dt);
      enemy.speedFactor = 0;
      return;
    }
    enemy.chilledFor = enemy.slowTimeLeft > 0 ? enemy.chilledFor + dt : 0;
    if (this.honours.has('winter') && enemy.chilledFor >= WINTER.chilledSeconds) {
      enemy.chilledFor = 0;
      enemy.frozenTimeLeft = WINTER.frozenSeconds;
      enemy.speedFactor = 0;
      this.stats.honours.winter++;
      this.emit({ type: 'frozenSolid', enemyId: enemy.id, x: enemy.x, z: enemy.z });
      return;
    }
    enemy.speedFactor = Math.min(enemy.slowFactor, enemy.miredTimeLeft > 0 ? CRATER.slowFactor : 1);
    enemy.distance += enemy.spec.speed * enemy.speedFactor * dt;
    if (enemy.distance >= this.routeFor(enemy).length) {
      this.leak(enemy);
      return;
    }
    this.place(enemy);
  }

  private tickLights(dt: number): void {
    let kept = this.fixedLightCount;
    for (let i = this.fixedLightCount; i < this.lights.length; i++) {
      const light = this.lights[i];
      light.timeLeft -= dt;
      if (light.timeLeft > 0) this.lights[kept++] = light;
    }
    if (kept < this.lights.length) {
      this.lights.length = kept;
      this.lightsDirty = true;
    }
    if (!this.night) return;
    if (this.lightsDirty) {
      this.lightsDirty = false;
      for (const tower of this.towers) tower.dark = TOWERS[tower.kind].projectile !== null && this.litBy(tower.x, tower.z) === null;
    }
    if (this.phase !== 'wave') return;
    for (const tower of this.towers) {
      if (!TOWERS[tower.kind].projectile) continue;
      this.stats.night.towerSeconds += dt;
      if (tower.dark) this.stats.night.darkSeconds += dt;
    }
  }

  private tickCraters(dt: number): void {
    this.craters = this.craters.filter((c) => (c.timeLeft -= dt) > 0);
    for (const crater of this.craters) {
      for (const enemy of this.enemies) {
        if (enemy.alive && !enemy.spec.flying && within(enemy, crater, crater.radius + enemy.spec.radius)) enemy.miredTimeLeft = CRATER.linger;
      }
    }
  }

  private formCrater(x: number, z: number, radius: number): void {
    if (this.craters.length >= CRATER.cap) this.craters.shift();
    this.craters.push({ x, z, radius, timeLeft: CRATER.duration });
    this.stats.honours.sapper++;
    this.emit({ type: 'craterFormed', x, z, radius, duration: CRATER.duration });
  }

  private leak(enemy: Enemy): void {
    enemy.alive = false;
    if (enemy.id === this.markedId) this.clearMark('leaked');
    this.loseLives(this.cheats.invulnerable ? 0 : enemy.spec.livesCost, enemy.kind, enemy.wave);
  }

  private loseLives(lost: number, kind: EnemyKind, wave: number): void {
    this.lives = Math.max(0, this.lives - lost);
    this.stats.leaksByWave[wave - 1] = (this.stats.leaksByWave[wave - 1] ?? 0) + lost;
    this.stats.leaksByKind[kind] = (this.stats.leaksByKind[kind] ?? 0) + lost;
    this.emit({ type: 'enemyLeaked', livesLost: lost, kind, livesLeft: this.lives });
    if (this.lives === 0 && this.phase !== 'lost') {
      this.phase = 'lost';
      this.emit({ type: 'defeat' });
    }
    if (lost > 0 && !this.over && this.lastStandReady && this.lives <= LAST_STAND.lives) this.sally();
    if (this.rules.alarmRate && !this.over) this.ringBells();
  }

  // Runs inside the moveEnemy loop: safe only while damage() never splices this.enemies.
  private sally(): void {
    this.lastStandReady = false;
    const struck = this.enemiesWithin(this.castle, LAST_STAND.radius, true);
    const damage = this.sallyDamage();
    this.stats.lastStand = { wave: Math.max(1, this.wavesStarted), struck: struck.length, damage: 0, kills: 0 };
    this.emit({ type: 'lastStand', x: this.castle.x, z: this.castle.z, radius: LAST_STAND.radius, struck: struck.length });
    for (const enemy of struck) this.damage(enemy, damage, { sally: true }, 'sally');
  }

  private ringBells(): void {
    const fresh = this.alarmLeft <= 0;
    if (fresh) for (const tower of this.towers) tower.cooldownLeft /= 1 + this.rules.alarmRate;
    this.alarmLeft = ALARM_SECONDS;
    this.emit({ type: 'bellsRung', fresh });
  }

  private healAround(healer: Enemy, dt: number): void {
    const heal = healer.spec.heal;
    if (!heal || !healer.alive) return;
    healer.healTimer -= dt;
    if (healer.healTimer > 0) return;
    healer.healTimer = heal.interval;
    for (const ally of this.enemiesWithin(healer, heal.radius, false)) ally.health = Math.min(ally.maxHealth, ally.health + heal.amount);
    this.emit({ type: 'enemyHealed', x: healer.x, z: healer.z, radius: heal.radius });
  }

  private enemiesWithin(center: Vec2, radius: number, includeBodies: boolean): Enemy[] {
    return this.enemies.filter((e) => e.alive && within(e, center, radius + (includeBodies ? e.spec.radius : 0)));
  }

  private flightTime(tower: Tower, aim: Vec2): number {
    return Math.max(MIN_FLIGHT_TIME, distance(aim, tower) / tower.stats.projectileSpeed);
  }

  private applyAuras(): void {
    this.aurasDirty = false;
    const banners = this.towers.filter((t) => t.stats.aura);
    const shooters = this.towers.filter((t) => !t.stats.aura);
    const stack = this.honours.has('steward');
    const direct = shooters.map((t) => inspiration(t, banners, stack));
    const shared = this.rules.beaconChain ? relayInspiration(shooters, direct) : direct;
    let stacked = 0;
    shooters.forEach((tower, i) => {
      const { damage, rate } = shared[i];
      const range = this.standsAlone(tower.kind, tower, tower) ? this.rules.loneRange : 0;
      const relayed = damage > direct[i].damage || rate > direct[i].rate;
      if (stack && direct[i].banners > 1) stacked++;
      tower.buff = damage || rate || range ? { damage, rate, range, banners: direct[i].banners, ...(relayed && { relayed }) } : NO_BUFF;
    });
    if (stack) this.stats.honours.steward = Math.max(this.stats.honours.steward, stacked);
  }

  private operateTower(tower: Tower, dt: number): void {
    const projectile = TOWERS[tower.kind].projectile;
    if (!projectile) return;
    tower.cooldownLeft = Math.max(0, tower.cooldownLeft - dt);
    const target = this.pickTarget(tower);
    tower.targetId = target?.id ?? null;
    if (!target) return;
    tower.aimHeading = headingOf(target.x - tower.x, target.z - tower.z);
    if (tower.cooldownLeft > 0) return;
    tower.cooldownLeft = this.effectiveCooldown(tower);
    this.fire(tower, target, projectile);
  }

  private reachTest(tower: Tower): (enemy: Enemy) => boolean {
    const reach = reachOf(tower);
    const drift = this.driftAt(tower.kind, reach);
    const centre = drift === NO_DRIFT ? tower : { x: tower.x + drift.x, z: tower.z + drift.z };
    const groundOnly = !!tower.stats.groundOnly;
    return (enemy) => enemy.alive && !(groundOnly && enemy.spec.flying) && within(enemy, centre, reach);
  }

  private pickTarget(tower: Tower): Enemy | undefined {
    const reaches = this.reachTest(tower);
    const marked = this.markedId === null ? undefined : this.findEnemy(this.markedId);
    if (marked && reaches(marked)) return marked;
    let best: Enemy | undefined;
    let bestScore = -Infinity;
    for (const enemy of this.enemies) {
      if (!reaches(enemy)) continue;
      const score = targetScore(tower.targetMode, enemy, tower, this.routeFor(enemy).length);
      if (score > bestScore) {
        bestScore = score;
        best = enemy;
      }
    }
    return best;
  }

  private fire(tower: Tower, target: Enemy, kind: ProjectileKind): void {
    let damage = this.effectiveDamage(tower);
    let honour: HonourKind | undefined;
    if (this.honours.has('marksman') && TOWERS[tower.kind].category === 'arrow' && !target.shotBy.includes(tower.id)) {
      target.shotBy.push(tower.id);
      damage = Math.round(damage * MARKSMAN_MULTIPLIER);
      honour = 'marksman';
    }
    const homing = kind !== 'shell';
    const aim = homing ? { x: target.x, z: target.z } : this.predictPosition(tower, target);
    const projectile: Projectile = {
      id: this.nextId++,
      kind,
      towerId: tower.id,
      targetId: homing ? target.id : null,
      homing,
      fromX: tower.x,
      fromZ: tower.z,
      x: tower.x,
      z: tower.z,
      toX: aim.x,
      toZ: aim.z,
      speed: tower.stats.projectileSpeed,
      progress: 0,
      flightTime: this.flightTime(tower, aim),
      elapsed: 0,
      damage,
      splashRadius: tower.stats.splashRadius ?? 0,
      groundOnly: !!tower.stats.groundOnly,
      slow: tower.stats.slow,
      ...(honour && { honour }),
    };
    this.projectiles.push(projectile);
    this.emit({ type: 'shotFired', towerId: tower.id, projectile: kind });
  }

  private predictPosition(tower: Tower, target: Enemy): Vec2 {
    const speed = target.spec.speed * target.speedFactor;
    const route = this.routeFor(target);
    let aim: Vec2 = { x: target.x, z: target.z };
    for (let i = 0; i < 3; i++) {
      aim = route.offsetPointAt(target.distance + speed * this.flightTime(tower, aim), target.lane);
    }
    return aim;
  }

  private moveProjectiles(dt: number): void {
    const remaining: Projectile[] = [];
    for (const p of this.projectiles) {
      const landed = p.homing ? this.advanceHoming(p, dt) : this.advanceBallistic(p, dt);
      if (!landed) remaining.push(p);
    }
    this.projectiles = remaining;
  }

  private advanceHoming(p: Projectile, dt: number): boolean {
    const target = p.targetId === null ? undefined : this.findEnemy(p.targetId);
    if (target?.alive) {
      p.toX = target.x;
      p.toZ = target.z;
    } else {
      p.targetId = null;
    }
    const dx = p.toX - p.x;
    const dz = p.toZ - p.z;
    const gap = Math.hypot(dx, dz);
    const move = p.speed * dt;
    if (gap <= move + HOMING_HIT_DISTANCE) {
      p.x = p.toX;
      p.z = p.toZ;
      p.progress = 1;
      if (target?.alive) this.resolveImpact(p, target);
      return true;
    }
    p.x += (dx / gap) * move;
    p.z += (dz / gap) * move;
    const travelled = Math.hypot(p.x - p.fromX, p.z - p.fromZ);
    p.progress = travelled / (travelled + gap - move);
    return false;
  }

  private advanceBallistic(p: Projectile, dt: number): boolean {
    p.elapsed += dt;
    p.progress = Math.min(1, p.elapsed / p.flightTime);
    p.x = p.fromX + (p.toX - p.fromX) * p.progress;
    p.z = p.fromZ + (p.toZ - p.fromZ) * p.progress;
    if (p.progress < 1) return false;
    this.resolveImpact(p);
    return true;
  }

  private resolveImpact(p: Projectile, direct?: Enemy): void {
    if (p.kind === 'shell') this.kindle('shell', p.x, p.z, NIGHT.shellSeconds);
    if (p.kind === 'shell' && this.honours.has('sapper')) this.formCrater(p.x, p.z, round2(p.splashRadius * CRATER.radiusScale));
    if (p.splashRadius > 0) {
      this.emit({ type: 'impact', projectile: p.kind, x: p.x, z: p.z, radius: p.splashRadius });
      for (const enemy of this.enemiesWithin(p, p.splashRadius, true)) {
        if (!(p.groundOnly && enemy.spec.flying)) this.strike(enemy, p);
      }
    } else if (direct) {
      this.strike(direct, p);
    }
  }

  private strike(enemy: Enemy, p: Projectile): void {
    let raw = p.damage;
    let boost: Boost | undefined;
    if (chilled(enemy)) {
      if (p.kind === 'arrow' && this.rules.chilledArrowDamage) {
        raw = Math.round(raw * (1 + this.rules.chilledArrowDamage));
        boost = 'tarred';
      } else if (p.kind === 'shell' && this.rules.chilledShellDamage) {
        raw = Math.round(raw * (1 + this.rules.chilledShellDamage));
        boost = 'shatter';
        endChill(enemy);
        this.emit({ type: 'shattered', enemyId: enemy.id, x: enemy.x, z: enemy.z });
      }
    }
    if (boost) this.gain(boost === 'tarred' ? 'tarred-arrows' : 'shatter', afterArmor(enemy, raw) - afterArmor(enemy, p.damage));
    if (p.slow) applySlow(enemy, p.slow);
    this.damage(enemy, raw, { tower: p.towerId }, p.kind, { boost, honour: p.honour });
  }

  private resolveVolleys(dt: number): void {
    if (!this.volleys.length) return;
    const spec = this.abilitySpec('volley');
    this.volleys = this.volleys.filter((v) => {
      v.timeLeft -= dt;
      if (v.timeLeft > 0) return true;
      this.emit({ type: 'volleyLanded', x: v.x, z: v.z, radius: spec.radius! });
      this.kindle('volley', v.x, v.z, NIGHT.volleySeconds);
      for (const enemy of this.enemiesWithin(v, spec.radius!, true)) this.damage(enemy, spec.damage!, { ability: 'volley' }, 'volley');
      return false;
    });
  }

  private damage(enemy: Enemy, raw: number, source: DamageSource | null, via: DamageVia, tags: HitTags = {}): void {
    const amount = afterArmor(enemy, raw);
    const absorbed = Math.max(0, raw - amount);
    const dealt = Math.min(amount, enemy.health);
    enemy.health -= amount;
    if (source) {
      this.credit(source, dealt, enemy.health <= 0);
      tallyArmor(this.stats.armor[via], raw, absorbed, enemy.spec.armor > 0);
      if (via === 'arrow') tallyArmor((this.stats.arrowArmorByKind[enemy.kind] ??= emptyTally()), raw, absorbed, enemy.spec.armor > 0);
      if (tags.honour === 'marksman') this.stats.honours.marksman++;
    }
    const flying = !!enemy.spec.flying;
    const glanced = absorbed > 0 && absorbed >= raw * GLANCE_FRACTION;
    const { boost, honour } = tags;
    this.emit({ type: 'enemyHit', enemyId: enemy.id, x: enemy.x, z: enemy.z, amount, flying, projectile: via, glanced, ...(boost && { boost }), ...(honour && { honour }) });
    if (enemy.health <= 0) {
      enemy.alive = false;
      if (enemy.id === this.markedId) this.clearMark('killed');
      const { reward, gleaned } = this.killReward(enemy);
      this.earn(reward);
      this.emit({ type: 'enemyKilled', enemyId: enemy.id, kind: enemy.kind, x: enemy.x, z: enemy.z, flying, reward, ...(gleaned && { gleaned }) });
    }
  }

  private killReward(enemy: Enemy): { reward: number; gleaned: boolean } {
    const ransom = enemy.kind === 'knight' ? this.rules.knightRansom : 0;
    const base = enemy.spec.reward + this.kingdom.bounty + ransom;
    const gleaned = this.rules.bannerBounty > 0 && this.towers.some((t) => !!t.stats.aura && distance(t, enemy) <= t.stats.range);
    const reward = gleaned ? Math.round(base * (1 + this.rules.bannerBounty)) : base;
    this.gain('ransom', ransom);
    this.gain('gleaners', reward - base);
    return { reward, gleaned };
  }

  private gain(boonId: string, amount: number): void {
    if (amount) this.stats.boonGains[boonId] = (this.stats.boonGains[boonId] ?? 0) + amount;
  }

  private credit(source: DamageSource, dealt: number, killed: boolean): void {
    if ('tower' in source) {
      const record = this.stats.towers.get(source.tower)!;
      record.damage += dealt;
      if (killed) record.kills++;
    } else if ('ability' in source) {
      this.stats.abilityDamage += dealt;
      if (killed) this.stats.abilityKills++;
    } else if (this.stats.lastStand) {
      this.stats.lastStand.damage += dealt;
      if (killed) this.stats.lastStand.kills++;
    }
  }

  private removeFallen(): void {
    if (this.enemies.every((e) => e.alive)) return;
    const fallen = this.enemies.filter((e) => !e.alive);
    this.enemies = this.enemies.filter((e) => e.alive);
    if (this.phase === 'lost') return;
    for (const enemy of fallen) {
      const left = (this.waveRemaining.get(enemy.wave) ?? 1) - 1;
      if (left > 0) {
        this.waveRemaining.set(enemy.wave, left);
        continue;
      }
      this.waveRemaining.delete(enemy.wave);
      this.clearWave(enemy.wave);
    }
  }

  private clearWave(wave: number): void {
    if (this.waveRemaining.size === 0 && this.wavesStarted >= this.totalWaves) {
      this.phase = 'won';
      this.emit({ type: 'victory' });
      return;
    }
    const bonus = this.level.waveClearBonus + this.kingdom.waveBonus;
    this.earn(bonus);
    this.emit({ type: 'waveCleared', wave, bonus });
    for (const tower of this.towers) {
      if (!tower.stats.income) continue;
      this.earn(tower.stats.income);
      this.emit({ type: 'income', x: tower.x, z: tower.z, amount: tower.stats.income });
    }
    if (this.waveRemaining.size === 0) {
      this.phase = 'planning';
      this.turnDay();
    }
  }

  private earn(amount: number): void {
    this.gold += amount;
    this.stats.goldEarned += amount;
  }

  private spend(amount: number): void {
    this.gold -= amount;
    this.stats.goldSpent += amount;
  }

  private emit(event: GameEvent): void {
    this.pendingEvents.push(event);
  }
}

function emptyTally(): ArmorTally {
  return { raw: 0, rawIntoArmor: 0, absorbed: 0 };
}

function tallyArmor(tally: ArmorTally, raw: number, absorbed: number, armored: boolean): void {
  tally.raw += raw;
  if (armored) tally.rawIntoArmor += raw;
  tally.absorbed += absorbed;
}

function afterArmor(enemy: Enemy, raw: number): number {
  return Math.max(Math.ceil(raw * MIN_DAMAGE_FRACTION), raw - enemy.spec.armor);
}

function endChill(enemy: Enemy): void {
  enemy.slowFactor = 1;
  enemy.slowTimeLeft = 0;
  enemy.frozenTimeLeft = 0;
  enemy.chilledFor = 0;
}

function inspiration(tower: Tower, banners: readonly Tower[], stack: boolean): Inspiration {
  let damage = 0;
  let rate = 0;
  let count = 0;
  for (const banner of banners) {
    if (distance(banner, tower) > banner.stats.range) continue;
    const aura = banner.stats.aura!;
    damage = stack ? damage + aura.damage : Math.max(damage, aura.damage);
    rate = stack ? rate + aura.rate : Math.max(rate, aura.rate);
    count++;
  }
  if (stack) {
    damage = Math.min(STEWARD_CAP.damage, round2(damage));
    rate = Math.min(STEWARD_CAP.rate, round2(rate));
  }
  return { damage, rate, banners: count };
}

function applySlow(enemy: Enemy, slow: Slow): void {
  enemy.slowFactor = Math.min(enemy.slowFactor, slow.factor);
  enemy.slowTimeLeft = Math.max(enemy.slowTimeLeft, slow.duration);
}

function targetScore(mode: TargetMode, enemy: Enemy, tower: Tower, routeLength: number): number {
  const remaining = routeLength - enemy.distance;
  switch (mode) {
    case 'first':
      return -remaining;
    case 'last':
      return remaining;
    case 'strongest':
      return enemy.health * 1000 - remaining;
    case 'closest':
      return -distance(enemy, tower);
  }
}
