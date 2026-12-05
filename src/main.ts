import '@fontsource/alegreya/500.css';
import '@fontsource/alegreya/400-italic.css';
import '@fontsource/alegreya/700.css';
import '@fontsource/alegreya/700-italic.css';
import '@fontsource/alegreya-sans/400.css';
import '@fontsource/alegreya-sans/500.css';
import '@fontsource/alegreya-sans/700.css';
import './styles.css';

import * as THREE from 'three';
import { Audio } from './audio';
import { ABILITY_ORDER } from './data/abilities';
import { ENEMIES, PLATE_ARMOR } from './data/enemies';
import { LEVELS } from './data/levels';
import { TOWER_ORDER, TOWERS } from './data/towers';
import { MARKSMAN_MULTIPLIER } from './data/honours';
import type { AbilityKind, EnemyKind, HonourKind, TargetMode, TowerKind } from './data/types';
import { type Arms, armsOf, liveryOf } from './heraldry/arms';
import {
  buy,
  canBuy,
  canReroll,
  describeReward,
  enlistVeteran,
  finishBattle,
  isRunOver,
  levelFor,
  loadoutFor,
  marchOn,
  newRun,
  notesFrom,
  OPENING_PICKS,
  reroll,
  rerollCost,
  RUN_LIVES,
  type RunState,
  swearVow,
  takeFree,
  takeOpening,
} from './run';
import { lastWin, RunStore } from './runStore';
import { runSummary } from './runSummary';
import { dailySeed, randomSeed, seedFromQuery } from './seedWords';
import type { GameEvent } from './sim/entities';
import { Game, LEVY_CROWNS, MUSTER_CROWNS, PLACEMENT_MESSAGES } from './sim/game';
import { honoursOf } from './sim/loadout';
import { VOWS, type VowId } from './vows';
import { CameraRig, CLICK_SLOP, isTyping, TOUCH_SLOP } from './render/cameraRig';
import { Effects } from './render/effects';
import { FlightPath } from './render/flyover';
import { PlacementGhost } from './render/ghost';
import { towerLivery } from './render/models';
import { buildPrewarm } from './render/prewarm';
import {
  canonicalTier,
  CPU_CAP_FPS,
  dueForFrame,
  frameBudget,
  FrameGovernor,
  type GraphicsMode,
  guessTier,
  lighterTier,
  LOW_TIER,
  readSavedTier,
  stepTier,
  TOP_TIER,
  VsyncEstimate,
  vsyncsPerFrame,
} from './render/quality';
import { createStage, deviceLimits, isTouchDevice } from './render/stage';
import { EntityViews, FLY_HEIGHT } from './render/views';
import { buildWorld, type World } from './render/world';
import * as C from './render/palette';
import { createDebugPanel } from './ui/debug';
import { ABILITY_KEYS, Hud, type HudState, MARK_KEY, MARK_NAME, SPEEDS, UPGRADE_KEYS } from './ui/hud';

const ENEMY_DEBRIS: Record<EnemyKind, number> = {
  goblin: 0x8fbf4a,
  wolf: 0x8a8478,
  orc: 0x5d7a3a,
  shaman: 0x5b3f73,
  harpy: 0x8c5a7a,
  knight: 0xc3cad3,
};
const REWARD_KEY_DELAY_MS = 600;
const RESTOCK_SETTLE_MS = 450;
const REVEAL_MARGIN_PX = 24;
const MAX_LEAK_TRAUMA = 0.5;
const MAX_FRAME_DT = 0.1;
const HALF_WIDTH = Math.max(...LEVELS.map((l) => l.halfWidth));
const HALF_DEPTH = Math.max(...LEVELS.map((l) => l.halfDepth));
const PICK_DISTANCE = 0.6;
const TOUCH_PICK_DISTANCE = 1;
const TOUCH_CONFIRM_DISTANCE = 0.6;
const LONG_PRESS_MS = 550;
const MARK_PICK_PX = 36;
const TOUCH_MARK_PICK_PX = 52;
const AUTO_START_DELAY = 4;
const MAX_GLANCE_FLOATS = 4;
const MAX_HONOUR_FLOATS = 6;
const TARRED_BURST = 0xe0782a;
const TARRED_SPARKS = 0xffa64a;
const ARMOR_LESSON_KEY = 'kus.lesson.armor';
const MAX_SHOWN_SEED_CHARS = 40;
const AUTO_START_STORAGE_KEY = 'kus-autostart';
const LEAK_HAPTIC_MS = 25;
const BUILD_HAPTIC_MS = 12;
const GRAPHICS_STORAGE_KEY = 'kus-graphics';
const QUALITY_STORAGE_KEY = 'kus.quality.v1';
const GRAPHICS_MODES: readonly GraphicsMode[] = ['auto', 'high', 'low'];
const FIRST_FRAME_HOLD_MS = 2000;
const OVERLAY_SETTLE_MS = 1500;
const FINALE_SECONDS = 1.2;
const FINALE_TIME_SCALE = 0.3;
const FINALE_ZOOM = 0.85;
const FINALE_LEAN = 0.5;
const FINALE_LEAN_MAX_DISTANCE = 8;
const HIT_STOP_SECONDS = 0.04;
const HIT_STOP_GAP_SECONDS = 0.5;
const HEAVY_SHELL = { branch: 0, tier: 2 };
const LANDING_TOLERANCE = 1e-3;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const WARM_UP_TIMEOUT_MS = 4000;

const sceneHost = document.getElementById('scene')!;
const floatLayer = document.getElementById('float-layer')!;

const store = new RunStore();
const audio = new Audio();
let run: RunState | null = store.load();
let game = new Game(run ? levelFor(run) : LEVELS[0], run ? loadoutFor(run) : undefined);
const stage = createStage(sceneHost, Math.max(HALF_WIDTH, HALF_DEPTH) + 4);
let world = buildWorld(game);
stage.scene.add(world.group);
const worlds = new Map<string, World>([[world.levelId, world]]);
const freshWorlds = new WeakSet<World>();
const prewarm = buildPrewarm();
const rig = new CameraRig(stage.camera, stage.renderer.domElement, HALF_WIDTH, HALF_DEPTH);
const views = new EntityViews(stage.scene, stage.camera, game);
const effects = new Effects(stage.scene, stage.camera, floatLayer);
const ghost = new PlacementGhost(stage.scene);

type Preferences = 'muted' | 'shake' | 'graphics' | 'graphicsLowered' | 'autoStart';
const battleDefaults = (): Omit<HudState, Preferences> => ({
  buildKind: null,
  abilityKind: null,
  marking: false,
  selectedTowerId: null,
  paused: false,
  speed: 1,
  autoStartLeft: null,
  veteranArmed: false,
});
const SHAKE_STORAGE_KEY = 'kus-shake';
const state: HudState = {
  ...battleDefaults(),
  muted: audio.muted,
  shake: localStorage.getItem(SHAKE_STORAGE_KEY) !== 'off',
  graphics: readGraphicsMode(),
  graphicsLowered: false,
  autoStart: localStorage.getItem(AUTO_START_STORAGE_KEY) === 'on',
};
rig.shakeEnabled = state.shake;
const vsync = new VsyncEstimate();
let warming = true;
let governor = startGovernor();
let lastFrameAt = -1;
let lastWorkMs = 0;
let coveredSince: number | null = null;
let resting = false;
let restingRevision = -1;
let elapsed = 0;
let hover: THREE.Vector3 | null = null;
let pointerDown: { id: number; x: number; y: number; touch: boolean; longPressed: boolean } | null = null;
let longPressTimer = 0;
let usingTouch = isTouchDevice();
let revealPending = false;
const inspectorPanel = document.getElementById('inspector')!;
let touchPreview: { x: number; z: number; kind: TowerKind | AbilityKind } | null = null;
let touchHint: string | null = null;
let pausedWhileHidden = false;
let castleShake = 0;
let smokeTimer = 0;
let pausedForMenu = false;
let pendingEnding: { won: boolean; timer: number } | null = null;
let rewardKeysArmedAt = 0;
let restockSettlesAt = 0;
let castleTime = 0;
let castleFall = 0;
let pointer: { x: number; y: number } | null = null;
let pickDirty = false;
let hoverTowerId: number | null = null;
let frameCount = 0;
let glanceFloats = 0;
let honourFloats = 0;
let surveyedPaces: number | null = null;
let armorTaught = localStorage.getItem(ARMOR_LESSON_KEY) !== null;
let linkedSeed = seedFromQuery(location.search);
let unknownSeed = linkedSeed === null ? new URLSearchParams(location.search).get('seed')?.trim().slice(0, MAX_SHOWN_SEED_CHARS) || null : null;
if (unknownSeed !== null) stripSeedParam();
let flightSkipPointer: number | null = null;
let lastKill: { x: number; z: number } | null = null;
let finaleLeft = 0;
let hitStopLeft = 0;
let sinceHitStop = HIT_STOP_GAP_SECONDS;
const heavyLandings: { x: number; z: number }[] = [];
const muzzle = new THREE.Vector3();
const projected = new THREE.Vector3();

function panAt(x: number, z: number): number {
  projected.set(x, 0.5, z).project(stage.camera);
  return THREE.MathUtils.clamp(projected.x * 0.6, -0.6, 0.6);
}

const hud = new Hud({
  selectBuild: (kind) => toggleBuild(kind),
  selectAbility: (kind) => selectAbility(kind),
  selectMark: () => selectMark(),
  startWave: () => startWave(),
  togglePause: () => (state.paused = !state.paused),
  setSpeed: (speed) => (state.speed = speed),
  upgrade: (branch) => upgradeSelected(branch),
  sell: () => sellSelected(),
  setTargetMode: (mode: TargetMode) => state.selectedTowerId !== null && game.setTargetMode(state.selectedTowerId, mode),
  deselect: () => (state.selectedTowerId = null),
  toggleSound: () => (state.muted = audio.toggleMute()),
  toggleShake: () => toggleShake(),
  toggleAutoStart: () => toggleAutoStart(),
  setGraphics: (mode) => setGraphics(mode),
  newRun: () => beginRun(),
  dailyMuster: () => beginRun(dailySeed()),
  startLinked: () => startLinkedRun(),
  continueRun: () => continueRun(),
  takeFree: (index) => choose(index),
  buy: (index) => buyItem(index),
  reroll: () => restock(),
  marchOn: () => marchOut(),
  quitToTitle: () => showTitle(),
  abandonRun: () => abandonRun(),
  openMenu: () => openMenu(),
  closeMenu: () => closeMenu(),
  cancel: () => cancel(),
  levy: () => levy(),
  musterReserves: () => musterReserves(),
  toggleVeteran: () => toggleVeteran(),
  swearVow: (id) => swearVowChoice(id),
  enlistVeteran: (on) => enlistVeteranChoice(on),
});

function loadBattle(current: RunState, firstVisit = false): void {
  const level = levelFor(current);
  game = new Game(level, loadoutFor(current));
  swapWorld();
  const arms = armsFor(game.loadout.boons);
  world.setArms(arms);
  world.setClearings(game.towers);
  stage.setLighting(level.lighting);
  views.reset(game);
  effects.clear();
  ghost.setLivery(towerLivery(arms && liveryOf(arms)));
  ghost.hide();
  rig.reset();
  if (firstVisit) rig.flyOver(new FlightPath(game.routes));
  Object.assign(state, battleDefaults());
  pausedForMenu = false;
  castleShake = 0;
  pendingEnding = null;
  finaleLeft = hitStopLeft = 0;
  castleFall = 0;
  castleTime = 0;
  hoverTowerId = null;
  glanceFloats = 0;
  honourFloats = 0;
  hud.setFallen(false);
  hud.setCursorHint(null);
  showTouchHint(null);
  hud.setBattle(game, current);
  hud.hideEnding();
  hud.hideMenu();
  hud.hideTitle();
  governor.hold(performance.now());
  coveredSince = null;
  resting = false;
}

function worldFor(g: Game): World {
  let found = worlds.get(g.level.id);
  if (!found) {
    found = buildWorld(g);
    worlds.set(g.level.id, found);
    freshWorlds.add(found);
  }
  return found;
}

function swapWorld(): void {
  const next = worldFor(game);
  if (next !== world) {
    world.group.removeFromParent();
    stage.scene.add(next.group);
    world = next;
  }
  world.reset();
  if (freshWorlds.delete(world)) stage.renderer.compile(world.group, stage.camera, stage.scene);
}

function armsFor(boons: readonly string[] | undefined): Arms | null {
  return boons?.length ? armsOf(boons) : null;
}

function beginRun(seed = randomSeed()): void {
  const next = newRun(seed);
  store.begin(next, run);
  forgetLinkedSeed();
  run = next;
  enterRun(run);
}

function startLinkedRun(): void {
  if (linkedSeed === null) return;
  beginRun(linkedSeed);
}

function forgetLinkedSeed(): void {
  unknownSeed = null;
  if (linkedSeed === null) return;
  linkedSeed = null;
  stripSeedParam();
}

function stripSeedParam(): void {
  const url = new URL(location.href);
  url.searchParams.delete('seed');
  history.replaceState(history.state, '', url);
}

function continueRun(): void {
  forgetLinkedSeed();
  run = store.load();
  if (!run) return beginRun();
  enterRun(run);
}

function enterRun(current: RunState): void {
  loadBattle(current);
  if (current.status === 'battle') return;
  state.paused = true;
  if (current.status === 'opening') showOpening(current);
  else showEnding(current);
}

function showOpening(current: RunState): void {
  rewardKeysArmedAt = performance.now() + REWARD_KEY_DELAY_MS;
  hud.showOpening(current, current.seed === dailySeed());
}

function openingReady(): boolean {
  return hud.openingOpen && performance.now() >= rewardKeysArmedAt;
}

function choose(index: number): void {
  if (hud.openingOpen) takeOpeningBoon(index);
  else takeFreeReward(index);
}

function marchOut(): void {
  if (hud.openingOpen) marchToFirstBattle();
  else march();
}

function takeOpeningBoon(index: number): void {
  if (!openingReady() || !run) return;
  if (run.status !== 'opening') {
    audio.play('deny');
    hud.denyPurchase(null, OPENING_PICKS === 1 ? 'You already chose your boon.' : 'You already chose your boons.');
    return;
  }
  const next = takeOpening(run, index);
  if (next === run) return;
  const gained = honoursGained(run, next);
  const name = describeReward(run.offer[index]).name;
  run = next;
  store.save(run);
  audio.play('upgrade');
  hud.updateOpening(run, `Took ${name}.`);
  announceHonour(gained);
}

function marchToFirstBattle(): void {
  if (!openingReady() || !run) return;
  if (run.status !== 'battle') {
    audio.play('deny');
    hud.denyMarch();
    return;
  }
  loadBattle(run, true);
}

function rewardScreenReady(): boolean {
  return !!run && run.status === 'reward' && performance.now() >= rewardKeysArmedAt;
}

function takeFreeReward(index: number): void {
  if (!rewardScreenReady() || !run) return;
  if (run.freeTaken) {
    audio.play('deny');
    hud.denyPurchase(null, 'You already took your free reward.');
    return;
  }
  const next = takeFree(run, index);
  if (next === run) return;
  const gained = honoursGained(run, next);
  run = next;
  store.save(run);
  audio.play('upgrade');
  hud.updateReward(run, `Took ${describeReward(run.offer[index]).name}.`);
  announceHonour(gained);
}

function honoursGained(before: RunState, after: RunState): HonourKind[] {
  const held = honoursOf(before.boons);
  return honoursOf(after.boons).filter((h) => !held.includes(h));
}

function announceHonour(gained: HonourKind[]): void {
  if (!gained.length) return;
  hud.honourGained(gained[0]);
  audio.play('honour');
}

function buyItem(index: number): void {
  if (!rewardScreenReady() || !run) return;
  const item = run.shop[index];
  if (!item) return;
  const name = describeReward(item.reward).name;
  if (item.sold) {
    audio.play('deny');
    hud.denyPurchase(null, `${name} is already yours.`);
    return;
  }
  if (!canBuy(run, index)) {
    audio.play('deny');
    hud.denyPurchase(index, `${name} costs ${countCrowns(item.price)}. You have ${run.crowns}.`);
    return;
  }
  const next = buy(run, index);
  const gained = honoursGained(run, next);
  run = next;
  store.save(run);
  audio.play('coin');
  hud.updateReward(run, `Bought ${name} for ${countCrowns(item.price)}.`);
  announceHonour(gained);
}

function swearVowChoice(id: VowId | null): void {
  if (!rewardScreenReady() || !run) return;
  const next = swearVow(run, id);
  if (next === run) return;
  run = next;
  store.save(run);
  audio.play(run.vow ? 'upgrade' : 'sell');
  hud.updateReward(run, run.vow ? `Sworn: ${VOWS[run.vow].name}.` : 'You march without a vow.');
}

function enlistVeteranChoice(on: boolean): void {
  if (!rewardScreenReady() || !run) return;
  const next = enlistVeteran(run, on);
  if (next === run) return;
  run = next;
  store.save(run);
  audio.play(on ? 'upgrade' : 'sell');
  hud.updateReward(run, on ? 'Your Veteran marches with you.' : 'Your Veteran stays behind.');
}

function restock(): void {
  if (!rewardScreenReady() || !run || performance.now() < restockSettlesAt) return;
  const cost = rerollCost(run);
  if (!canReroll(run)) {
    audio.play('deny');
    hud.denyRestock(`Restocking costs ${countCrowns(cost)}. You have ${run.crowns}.`);
    return;
  }
  run = reroll(run);
  restockSettlesAt = performance.now() + RESTOCK_SETTLE_MS;
  store.save(run);
  audio.play('coin');
  hud.updateReward(run, `Restocked the market for ${countCrowns(cost)}.`);
}

function march(): void {
  if (!rewardScreenReady() || !run) return;
  const next = marchOn(run);
  if (next === run) {
    audio.play('deny');
    hud.denyMarch();
    return;
  }
  run = next;
  store.save(run);
  loadBattle(run, true);
}

function countCrowns(n: number): string {
  return `${n} ${n === 1 ? 'Crown' : 'Crowns'}`;
}

function abandonRun(): void {
  if (run) store.abandon(run);
  run = null;
  showTitle();
}

function disarm(): void {
  state.buildKind = state.abilityKind = null;
  state.marking = false;
  state.veteranArmed = false;
}

function showTitle(): void {
  if (run && isRunOver(run)) run = null;
  disarm();
  state.selectedTowerId = null;
  state.paused = true;
  pausedForMenu = false;
  hud.hideMenu();
  hud.hideEnding();
  const saved = store.load();
  prepareTitleScene(saved);
  hud.showTitle(saved, store.records, { daily: dailySeed(), linked: linkedSeed, unknown: unknownSeed });
}

function prepareTitleScene(saved: RunState | null): void {
  const level = saved ? levelFor(saved) : LEVELS[0];
  if (game.level !== level || game.wavesStarted > 0 || game.towers.length > 0) {
    game = new Game(level, saved ? loadoutFor(saved) : undefined);
    swapWorld();
    views.reset(game);
  }
  world.setArms(armsFor(saved?.boons) ?? armsFor(lastWin(store.records)?.boons));
  stage.setLighting(level.lighting);
  world.setClearings(game.towers);
  views.sync(0, 0, null, null);
  effects.clear();
  ghost.hide();
  rig.reset();
  pendingEnding = null;
  castleFall = 0;
  hud.setFallen(false);
  hud.setCursorHint(null);
  showTouchHint(null);
  governor.hold(performance.now());
}

function showEnding(current: RunState): void {
  rewardKeysArmedAt = performance.now() + REWARD_KEY_DELAY_MS;
  hud.showEnding(game, current, runSummary(current, { stats: game.stats, wave: game.wavesStarted }), current.seed === dailySeed());
}

function endBattle(won: boolean): boolean {
  disarm();
  state.autoStartLeft = null;
  state.selectedTowerId = null;
  if (!run || run.status !== 'battle' || hud.openingOpen) return false;
  run = finishBattle(run, won, game.lives, game.stats.earlyCalls, notesFrom(game));
  if (isRunOver(run)) store.end(run);
  else store.save(run);
  pendingEnding = { won, timer: won ? 1.8 : 2.2 };
  return true;
}

function pauseForMenu(): void {
  if (state.paused) return;
  state.paused = true;
  pausedForMenu = true;
}

function resumeFromMenu(): void {
  if (pausedForMenu) state.paused = false;
  pausedForMenu = false;
}

function openMenu(): void {
  if (game.over || !run) return;
  disarm();
  pauseForMenu();
  hud.showMenu(game, run);
}

function closeMenu(): void {
  hud.hideMenu();
  resumeFromMenu();
}

function toggleShake(): void {
  state.shake = !state.shake;
  rig.shakeEnabled = state.shake;
  localStorage.setItem(SHAKE_STORAGE_KEY, state.shake ? 'on' : 'off');
}

function toggleAutoStart(): void {
  state.autoStart = !state.autoStart;
  localStorage.setItem(AUTO_START_STORAGE_KEY, state.autoStart ? 'on' : 'off');
  if (!state.autoStart) state.autoStartLeft = null;
}

function readGraphicsMode(): GraphicsMode {
  const saved = localStorage.getItem(GRAPHICS_STORAGE_KEY);
  return GRAPHICS_MODES.find((mode) => mode === saved) ?? 'auto';
}

function startGovernor(): FrameGovernor {
  const start =
    state.graphics === 'high'
      ? TOP_TIER
      : state.graphics === 'low'
        ? LOW_TIER
        : (readSavedTier(localStorage.getItem(QUALITY_STORAGE_KEY), stage.gpu) ?? guessTier(stage.gpu));
  const tier = state.graphics === 'auto' ? canonicalTier(start, deviceLimits()) : start;
  applyTier(tier);
  state.graphicsLowered = state.graphics === 'auto' && tier < TOP_TIER;
  return new FrameGovernor(
    tier,
    TOP_TIER,
    (t, dir) => stepTier(t, dir, deviceLimits()),
    (t) => lighterTier(t, deviceLimits()),
  );
}

function applyTier(tier: number): void {
  stage.setTier(tier);
  views.setEnemyShadows(stage.settings.enemyShadows);
}

function setGraphics(mode: GraphicsMode): void {
  if (mode === state.graphics) return;
  state.graphics = mode;
  localStorage.setItem(GRAPHICS_STORAGE_KEY, mode);
  governor = startGovernor();
  governor.hold(performance.now());
}

function frameCapFps(): number {
  return governor.capped ? CPU_CAP_FPS : stage.settings.frameCapFps;
}

function feedGovernor(interval: number, previousWorkMs: number, k: number, now: number): void {
  if (state.graphics !== 'auto' || interval <= 0) return;
  if (hud.menuOpen || hud.endingOpen) {
    governor.hold(now);
    return;
  }
  const calm = hud.titleOpen || state.paused || game.phase === 'planning';
  const next = governor.sample(interval, frameBudget(vsync.ms, k), now, calm, previousWorkMs);
  if (next !== null) applyTier(next);
  state.graphicsLowered = governor.tier < TOP_TIER || governor.capped;
  const save = governor.tierToSave(now, vsync.ms);
  if (save !== null) localStorage.setItem(QUALITY_STORAGE_KEY, JSON.stringify({ tier: save, gpu: stage.gpu }));
}

function toggleBuild(kind: TowerKind): void {
  state.abilityKind = null;
  state.marking = false;
  if (state.buildKind === kind && !state.veteranArmed) {
    state.buildKind = null;
    return;
  }
  if (game.gold < game.costOf(kind)) {
    audio.play('deny');
    hud.toast(`${TOWERS[kind].name} costs ${game.costOf(kind)} gold.`, 'warning');
    return;
  }
  state.buildKind = kind;
  state.veteranArmed = false;
  state.selectedTowerId = null;
}

function toggleVeteran(): void {
  if (game.over || !game.veteran) return;
  if (armedVeteran()) {
    state.buildKind = null;
    state.veteranArmed = false;
    return;
  }
  state.buildKind = game.veteran.kind;
  state.veteranArmed = true;
  state.abilityKind = null;
  state.marking = false;
  state.selectedTowerId = null;
}

function armedVeteran(): boolean {
  return state.veteranArmed && !!game.veteran && state.buildKind === game.veteran.kind;
}

function levy(): void {
  if (game.over) return;
  if (game.levy()) {
    hud.closeTreasury();
    return;
  }
  audio.play('deny');
  hud.toast(game.crownsLeft < LEVY_CROWNS ? 'The treasury is empty.' : 'Every levy is raised this battle.', 'warning');
}

function levyToast(gold: number, leviesLeft: number): void {
  const affordable = Math.min(leviesLeft, Math.floor(game.crownsLeft / LEVY_CROWNS));
  hud.toast(`The levy answers: +${gold} gold.${affordable > 0 ? ` ${affordable} more this battle.` : ''}`);
}

function musterReserves(): void {
  if (game.over) return;
  if (game.musterReserves()) {
    hud.closeTreasury();
    return;
  }
  audio.play('deny');
  const reason = !game.loadout.abilities.length
    ? 'You have no abilities to muster.'
    : game.crownsLeft < MUSTER_CROWNS
      ? `Muster needs ${MUSTER_CROWNS} Crowns.`
      : 'Every ability is already ready.';
  hud.toast(reason, 'warning');
}

function selectAbility(kind: AbilityKind): void {
  if (!game.hasAbility(kind)) return;
  if (!game.abilityReady(kind)) {
    audio.play('deny');
    hud.toast(`${game.abilitySpec(kind).name} is still recovering.`, 'warning');
    return;
  }
  state.buildKind = null;
  state.veteranArmed = false;
  state.marking = false;
  if (kind === 'freeze') {
    state.abilityKind = null;
    if (!game.enemies.length) {
      hud.toast('There is nothing on the field to freeze.', 'warning');
      return;
    }
    game.useAbility('freeze');
    return;
  }
  state.abilityKind = state.abilityKind === kind ? null : kind;
  state.selectedTowerId = null;
}

function selectMark(): void {
  if (game.over) return;
  const hovered = !usingTouch && pointer ? enemyAt(pointer.x, pointer.y, MARK_PICK_PX) : null;
  if (state.marking) {
    state.marking = false;
    if (hovered !== null) game.markEnemy(hovered);
    return;
  }
  if (!game.markReady) {
    audio.play('deny');
    hud.toast(`The ${MARK_NAME} is ready again in ${Math.ceil(game.markCooldownLeft)}s.`, 'warning');
    return;
  }
  if (!game.enemies.some((e) => game.canMark(e.id))) {
    const onlyMarked = game.enemies.some((e) => e.alive && e.id === game.markedId);
    hud.toast(onlyMarked ? 'The only enemy on the field already bears the Mark.' : 'There is no enemy on the field to mark.', 'warning');
    return;
  }
  if (hovered !== null && game.markEnemy(hovered)) return;
  state.buildKind = state.abilityKind = null;
  state.veteranArmed = false;
  state.selectedTowerId = null;
  state.marking = true;
}

function markAt(clientX: number, clientY: number, maxPx: number): void {
  const id = enemyAt(clientX, clientY, maxPx);
  if (id === null) {
    hud.toast(`${usingTouch ? 'Tap' : 'Click'} an enemy to mark it.`);
    return;
  }
  if (id === game.markedId) {
    hud.toast('That enemy already bears the Mark.');
    return;
  }
  if (game.markEnemy(id)) state.marking = false;
}

function enemyAt(clientX: number, clientY: number, maxPx: number): number | null {
  const view = canvas.getBoundingClientRect();
  let best: number | null = null;
  let bestDistance = maxPx;
  for (const enemy of game.enemies) {
    if (!enemy.alive) continue;
    projected.set(enemy.x, enemy.spec.flying ? FLY_HEIGHT : enemy.spec.radius * 1.2, enemy.z).project(stage.camera);
    const x = view.left + ((projected.x + 1) / 2) * view.width;
    const y = view.top + ((1 - projected.y) / 2) * view.height;
    const d = Math.hypot(x - clientX, y - clientY);
    if (d < bestDistance) {
      bestDistance = d;
      best = enemy.id;
    }
  }
  return best;
}

function startWave(): void {
  state.autoStartLeft = null;
  if (!game.startWave() && !game.over) hud.toast('That was the last wave.', 'warning');
}

function upgradeByKey(branch: number): void {
  const tower = state.selectedTowerId === null ? undefined : game.findTower(state.selectedTowerId);
  if (!tower) {
    hud.toast(`Select a tower, then press ${UPGRADE_KEYS.join(' or ')} to upgrade it.`);
    return;
  }
  const open = [0, 1].filter((b) => game.nextUpgrade(tower, b) !== null);
  if (!open.length) {
    hud.toast('This tower has reached its final rank.');
    return;
  }
  if (tower.branch !== null && branch !== tower.branch) {
    const branches = TOWERS[tower.kind].branches;
    hud.toast(`${branches[branch].name} is closed on this tower. ${UPGRADE_KEYS[tower.branch]} upgrades its ${branches[tower.branch].name}.`);
    return;
  }
  upgradeSelected(open.includes(branch) ? branch : open[0]);
}

function haptic(ms: number): void {
  if (usingTouch) navigator.vibrate?.(ms);
}

function upgradeSelected(branch: number): void {
  if (state.selectedTowerId === null) return;
  if (!game.upgrade(state.selectedTowerId, branch)) {
    audio.play('deny');
    hud.toast('Not enough gold for that upgrade.', 'warning');
  }
}

function sellSelected(): void {
  if (state.selectedTowerId === null) return;
  game.sell(state.selectedTowerId);
  state.selectedTowerId = null;
}

function cancel(): void {
  if (state.marking) state.marking = false;
  else if (state.abilityKind) state.abilityKind = null;
  else if (state.buildKind) {
    state.buildKind = null;
    state.veteranArmed = false;
  } else state.selectedTowerId = null;
}

function onLeftClick(clientX: number, clientY: number, keepBuilding: boolean): void {
  if (game.over) return;
  if (state.marking) {
    markAt(clientX, clientY, MARK_PICK_PX);
    return;
  }
  const ground = rig.groundPointAt(clientX, clientY);
  if (state.abilityKind) {
    if (ground) fireAbility(state.abilityKind, ground.x, ground.z);
    return;
  }
  if (state.buildKind) {
    if (ground) placeTower(state.buildKind, ground.x, ground.z, keepBuilding);
    return;
  }
  state.selectedTowerId = towerAt(clientX, clientY, ground, PICK_DISTANCE);
}

function onTap(clientX: number, clientY: number, keepBuilding: boolean): void {
  if (game.over) return;
  if (state.marking) {
    markAt(clientX, clientY, TOUCH_MARK_PICK_PX);
    return;
  }
  const ground = rig.groundPointAt(clientX, clientY);
  const armed = state.abilityKind ?? state.buildKind;
  if (!armed) {
    state.selectedTowerId = towerAt(clientX, clientY, ground, TOUCH_PICK_DISTANCE);
    revealPending = state.selectedTowerId !== null;
    return;
  }
  if (!ground) return;
  const previewed = touchPreview?.kind === armed ? touchPreview : null;
  if (state.abilityKind) {
    const radius = game.abilitySpec(state.abilityKind).radius ?? 1;
    if (previewed && Math.hypot(ground.x - previewed.x, ground.z - previewed.z) <= radius) fireAbility(state.abilityKind, previewed.x, previewed.z);
    else touchPreview = { x: ground.x, z: ground.z, kind: armed };
    return;
  }
  if (!state.buildKind) return;
  if (previewed && Math.hypot(ground.x - previewed.x, ground.z - previewed.z) <= TOUCH_CONFIRM_DISTANCE) {
    if (placeTower(state.buildKind, previewed.x, previewed.z, keepBuilding)) touchPreview = null;
    return;
  }
  touchPreview = { ...game.snap(ground.x, ground.z), kind: armed };
}

function fireAbility(kind: AbilityKind, x: number, z: number): void {
  if (!game.useAbility(kind, x, z)) return;
  state.abilityKind = null;
  touchPreview = null;
}

function placeTower(kind: TowerKind, x: number, z: number, keepBuilding: boolean): boolean {
  if (armedVeteran()) return placeVeteran(x, z);
  const result = game.build(kind, x, z);
  if (typeof result === 'string') {
    audio.play('deny');
    hud.toast(PLACEMENT_MESSAGES[result], 'warning');
    return false;
  }
  haptic(BUILD_HAPTIC_MS);
  if (!keepBuilding || game.gold < game.costOf(kind)) {
    state.buildKind = null;
    state.selectedTowerId = result.id;
  }
  return true;
}

function placeVeteran(x: number, z: number): boolean {
  const result = game.placeVeteran(x, z);
  if (typeof result === 'string') {
    audio.play('deny');
    hud.toast(PLACEMENT_MESSAGES[result], 'warning');
    return false;
  }
  state.buildKind = null;
  state.veteranArmed = false;
  if (!result) return false;
  haptic(BUILD_HAPTIC_MS);
  state.selectedTowerId = result.id;
  hud.refreshArmory(game);
  return true;
}

function towerAt(clientX: number, clientY: number, ground: THREE.Vector3 | null, maxDistance: number): number | null {
  return views.pickTower(rig.rayAt(clientX, clientY)) ?? (ground ? nearestTower(ground.x, ground.z, maxDistance) : null);
}

function nearestTower(x: number, z: number, maxDistance = PICK_DISTANCE): number | null {
  let best: number | null = null;
  let bestDistance = maxDistance;
  for (const t of game.towers) {
    const d = Math.hypot(t.x - x, t.z - z);
    if (d < bestDistance) {
      bestDistance = d;
      best = t.id;
    }
  }
  return best;
}

function setInputMode(touch: boolean): void {
  if (touch === usingTouch) return;
  usingTouch = touch;
  hover = null;
  pointer = null;
  hoverTowerId = null;
  touchPreview = null;
}

function showTouchHint(text: string | null): void {
  if (text === touchHint) return;
  touchHint = text;
  hud.setTouchHint(text);
}

function armLongPress(): void {
  window.clearTimeout(longPressTimer);
  longPressTimer = window.setTimeout(() => {
    if (!pointerDown?.touch || rig.touchGesture || !(state.buildKind || state.abilityKind || state.marking)) return;
    pointerDown.longPressed = true;
    cancel();
    navigator.vibrate?.(20);
  }, LONG_PRESS_MS);
}

function releasePress(): void {
  window.clearTimeout(longPressTimer);
  pointerDown = null;
}

const canvas = stage.renderer.domElement;
rig.onRightClick = cancel;
document.addEventListener('pointerdown', (e) => setInputMode(e.pointerType === 'touch'), true);
window.addEventListener(
  'pointerdown',
  (e) => {
    if (!rig.flying || hud.titleOpen) return;
    rig.skipFlight();
    if (e.target === canvas) flightSkipPointer = e.pointerId;
  },
  true,
);
for (const type of ['pointerup', 'pointercancel'] as const) {
  window.addEventListener(type, (e) => {
    if (e.pointerId === flightSkipPointer) flightSkipPointer = null;
  });
}
document.addEventListener(
  'pointermove',
  (e) => {
    if (e.pointerType !== 'touch') setInputMode(false);
  },
  true,
);
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  hover = rig.groundPointAt(e.clientX, e.clientY);
  pointer = { x: e.clientX, y: e.clientY };
  pickDirty = true;
});
canvas.addEventListener('pointerleave', (e) => {
  if (e.pointerType === 'touch') return;
  hover = null;
  pointer = null;
  hoverTowerId = null;
});
views.onTrail = (kind, x, y, z) => effects.puff(x, y, z, kind === 'shell' ? 'shell' : 'frost');
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || e.pointerId === flightSkipPointer) return;
  const touch = e.pointerType === 'touch';
  if (touch && !e.isPrimary) return releasePress();
  pointerDown = { id: e.pointerId, x: e.clientX, y: e.clientY, touch, longPressed: false };
  if (touch) armLongPress();
});
canvas.addEventListener('pointerup', (e) => {
  const down = pointerDown;
  if (e.button !== 0 || !down || e.pointerId !== down.id) return;
  releasePress();
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
  if (!down.touch) {
    if (moved < CLICK_SLOP) onLeftClick(e.clientX, e.clientY, e.shiftKey);
    return;
  }
  if (!rig.touchGesture && !down.longPressed && moved <= TOUCH_SLOP) onTap(e.clientX, e.clientY, e.shiftKey);
});
canvas.addEventListener('pointercancel', (e) => {
  if (e.pointerId === pointerDown?.id) releasePress();
});

window.addEventListener('resize', () => governor.hold(performance.now()));
document.addEventListener('visibilitychange', () => {
  governor.hold(performance.now());
  if (!document.hidden) {
    if (pausedWhileHidden && state.paused) hud.toast('Paused while you were away.');
    pausedWhileHidden = false;
    return;
  }
  if (hud.titleOpen || game.over || state.paused) return;
  state.paused = true;
  pausedWhileHidden = true;
});

document.addEventListener('mousedown', (e) => {
  if ((e.target as HTMLElement).closest('button')) e.preventDefault();
});

window.addEventListener('keydown', (e) => {
  if (warming || isTyping(e) || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (rig.flying && !hud.titleOpen) {
    rig.skipFlight();
    return;
  }
  if (e.code === 'KeyM') {
    state.muted = audio.toggleMute();
    return;
  }
  if (e.code === 'Escape') {
    onEscape();
    return;
  }
  if (hud.openingOpen || (hud.endingOpen && run?.status === 'reward')) {
    const choice = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
    const onControl = isControl(document.activeElement);
    if (choice >= 0) choose(choice);
    else if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !onControl) marchOut();
    else if (e.code === 'Space' && !onControl) e.preventDefault();
    return;
  }
  if (hud.titleOpen || hud.menuOpen || hud.endingOpen || game.over) return;
  const towerIndex = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
  const ability = ABILITY_ORDER.find((k) => `Key${ABILITY_KEYS[k]}` === e.code);
  const tower = game.loadout.towers[towerIndex];
  if (towerIndex >= 0 && tower) {
    toggleBuild(tower);
  } else if (ability) {
    selectAbility(ability);
  } else if (e.code === `Key${MARK_KEY}`) {
    selectMark();
  } else if (UPGRADE_KEYS.some((k) => e.code === `Key${k}`)) {
    upgradeByKey(UPGRADE_KEYS.findIndex((k) => e.code === `Key${k}`));
  } else if (e.code === 'Space') {
    e.preventDefault();
    startWave();
  } else if (e.code === 'KeyP') {
    state.paused = !state.paused;
  } else if (e.code === 'KeyF') {
    state.speed = SPEEDS[(SPEEDS.indexOf(state.speed) + 1) % SPEEDS.length];
  } else if (e.code === 'KeyG') {
    levy();
  } else if (e.code === 'KeyT') {
    musterReserves();
  } else if (e.code === 'KeyV') {
    toggleVeteran();
  }
});

function isControl(el: Element | null): boolean {
  return !!el?.closest('button, summary, a, input, select, textarea') && !el.matches('[data-reward][aria-disabled="true"]');
}

function onEscape(): void {
  if (hud.titleOpen || hud.endingOpen) return;
  if (hud.treasuryOpen) {
    hud.closeTreasury();
  } else if (hud.menuOpen) {
    closeMenu();
  } else if (!game.over) {
    if (state.buildKind || state.abilityKind || state.marking || state.selectedTowerId !== null) cancel();
    else openMenu();
  }
}

function handleEvent(event: GameEvent): void {
  switch (event.type) {
    case 'waveStarted': {
      audio.play('horn');
      const final = event.wave === game.totalWaves;
      if (event.early) hud.banner(`Wave ${event.wave} called early`, `+${event.bonus} gold`, 'early');
      else hud.banner(final ? 'Final wave' : `Wave ${event.wave}`, event.wave === 1 ? 'The horde marches' : '', final ? 'final' : 'wave');
      for (const i of game.routesUsedBy(game.waves[event.wave - 1])) {
        const gate = game.routes[i].pointAt(0);
        effects.shockwave(gate.x, gate.z, 1.8, C.GULES, 0.7);
      }
      break;
    }
    case 'waveCleared':
      audio.play('cleared');
      hud.banner(`Wave ${event.wave} beaten`, `+${event.bonus} gold`, 'clear');
      if (state.autoStart && game.phase === 'planning' && game.canStartWave) state.autoStartLeft = AUTO_START_DELAY;
      break;
    case 'marked':
      hud.markUsed();
      audio.play('mark', panAt(event.x, event.z));
      effects.shockwave(event.x, event.z, 1, C.OR, 0.5);
      break;
    case 'enemyHit': {
      views.flashEnemy(event.enemyId);
      const height = views.enemyHeight(event.enemyId);
      const pan = panAt(event.x, event.z);
      const tarred = event.boost === 'tarred';
      if (event.glanced && event.projectile === 'arrow') noteGlance(event.enemyId, event.x, height, event.z);
      if (event.honour === 'marksman') noteMarksman(event.x, height, event.z);
      const physical = event.projectile === 'arrow' || event.projectile === 'volley';
      if (physical && (game.findEnemy(event.enemyId)?.spec.armor ?? 0) >= PLATE_ARMOR) {
        effects.sparks(event.x, height, event.z, tarred ? TARRED_SPARKS : 0xfff1c4, 3);
        audio.play('clink', pan);
        break;
      }
      audio.play('hit', pan);
      if (event.projectile === 'frost') effects.burst(event.x, height, event.z, C.FROST_GLOW, 4, 1.2);
      if (event.projectile === 'arrow') effects.burst(event.x, height, event.z, tarred ? TARRED_BURST : 0xd9c6a0, tarred ? 4 : 2, 1);
      break;
    }
    case 'shattered': {
      const height = views.enemyHeight(event.enemyId);
      audio.play('shatter', panAt(event.x, event.z));
      effects.burst(event.x, height, event.z, C.FROST_GLOW, 10, 2.6);
      effects.shockwave(event.x, event.z, 0.6, C.FROST_GLOW, 0.3);
      break;
    }
    case 'frozenSolid':
      audio.play('frozen', panAt(event.x, event.z));
      effects.burst(event.x, views.enemyHeight(event.enemyId), event.z, C.FROST_GLOW, 8, 1.4);
      break;
    case 'craterFormed':
      effects.crater(event.x, event.z, event.radius, event.duration);
      break;
    case 'bellsRung':
      if (!event.fresh) break;
      audio.play('bells');
      effects.shockwave(game.castle.x, game.castle.z, 3, C.OR, 0.6);
      break;
    case 'levied':
      audio.play('coin');
      effects.floatText(game.castle.x, 2.4, game.castle.z, `+${event.gold}`, 'gold');
      levyToast(event.gold, event.leviesLeft);
      break;
    case 'reservesMustered':
      audio.play('horn');
      hud.toast('The reserves muster. Every ability is ready.');
      break;
    case 'veteranPlaced':
      audio.play('upgrade');
      break;
    case 'enemyKilled': {
      const { flying } = event;
      lastKill = { x: event.x, z: event.z };
      const small = event.kind === 'goblin' || event.kind === 'wolf';
      views.markKilled(event.enemyId);
      audio.play('kill', panAt(event.x, event.z));
      audio.play('coin');
      effects.kill(event.x, flying ? FLY_HEIGHT : 0.4, event.z, ENEMY_DEBRIS[event.kind], small ? 8 : 14, flying);
      effects.floatText(event.x, (flying ? FLY_HEIGHT : 0) + 1.1, event.z, `+${event.reward}`, 'gold');
      break;
    }
    case 'enemyLeaked':
      if (!event.livesLost) break;
      audio.play('leak');
      haptic(LEAK_HAPTIC_MS);
      hud.livesLost();
      hud.damageFlash(event.livesLost);
      rig.addTrauma(Math.min(MAX_LEAK_TRAUMA, 0.25 + 0.08 * event.livesLost));
      castleShake = Math.min(1.5, castleShake + 0.6 + 0.2 * event.livesLost);
      effects.burst(game.castle.x - 1.45, 0.7, game.castle.z, C.STONE, 5 + 3 * event.livesLost, 2);
      effects.floatText(game.castle.x, 2.6, game.castle.z, `−${event.livesLost}`, 'loss');
      break;
    case 'enemyHealed':
      audio.play('heal');
      effects.shockwave(event.x, event.z, event.radius, 0x8dff6a, 0.6);
      break;
    case 'impact':
      if (event.projectile === 'shell') {
        if (isHeavyLanding(event.x, event.z)) hitStop();
        audio.play('boom', panAt(event.x, event.z));
        effects.explosion(event.x, event.z, event.radius);
      } else {
        effects.shockwave(event.x, event.z, event.radius, C.FROST_GLOW, 0.6, { hold: true });
      }
      break;
    case 'shotFired': {
      views.recoil(event.towerId);
      const tower = game.findTower(event.towerId);
      audio.play(event.projectile, tower ? panAt(tower.x, tower.z) : 0);
      if (event.projectile === 'shell' && tower && views.muzzlePoint(event.towerId, muzzle)) {
        effects.muzzle(muzzle.x, muzzle.y, muzzle.z, tower.aimHeading);
      }
      break;
    }
    case 'towerBuilt':
      audio.play('build');
      world.setClearings(game.towers);
      effects.burst(event.x, 0.1, event.z, 0xa58a62, 12, 1.8);
      break;
    case 'towerUpgraded':
      audio.play('upgrade');
      effects.burst(event.x, 1.2, event.z, C.OR, 16, 2);
      effects.shockwave(event.x, event.z, 0.9, C.OR, 0.4);
      break;
    case 'towerSold':
      audio.play('sell');
      world.setClearings(game.towers);
      effects.burst(event.x, 0.3, event.z, 0xa58a62, 14, 2);
      effects.floatText(event.x, 1.2, event.z, `+${event.refund}`, 'gold');
      break;
    case 'income':
      audio.play('coin');
      effects.floatText(event.x, 2.4, event.z, `+${event.amount}`, 'gold');
      break;
    case 'abilityUsed':
      if (event.ability === 'volley') {
        audio.play('volley');
        effects.arrowRain(event.x!, event.z!, game.abilitySpec('volley').radius!, game.abilitySpec('volley').delay!);
      } else {
        audio.play('freeze');
        hud.frostFlash();
        rig.addTrauma(0.2);
        effects.frostWave(rig.focus.x, rig.focus.z, game.enemies.map((e) => ({ x: e.x, y: views.enemyHeight(e.id), z: e.z })));
      }
      break;
    case 'volleyLanded':
      audio.play('thud', panAt(event.x, event.z));
      rig.addTrauma(0.35);
      effects.shockwave(event.x, event.z, event.radius, 0xd9c6a0, 0.4);
      effects.burst(event.x, 0.1, event.z, 0x8a7350, 6, 2);
      break;
    case 'victory':
      if (!endBattle(true)) break;
      if (lastKill && !reducedMotion.matches) startFinale(lastKill);
      else celebrate();
      break;
    case 'defeat':
      audio.play('defeat');
      endBattle(false);
      hud.banner(`${game.level.name} has fallen`, '', 'defeat');
      rig.addTrauma(1);
      effects.castleFall(game.castle.x, game.castle.z);
      hud.setFallen(true);
      break;
  }
}

function celebrate(): void {
  audio.play('victory');
  hud.banner('Victory', game.level.name, 'victory');
  effects.fireworks(game.castle.x, game.castle.z);
  rig.focusOn(game.castle.x * 0.6, game.castle.z * 0.6, 0.75);
}

function startFinale(at: { x: number; z: number }): void {
  finaleLeft = FINALE_SECONDS;
  if (pendingEnding) pendingEnding.timer += FINALE_SECONDS;
  const toward = Math.hypot(at.x - game.castle.x, at.z - game.castle.z) > FINALE_LEAN_MAX_DISTANCE ? game.castle : at;
  const from = rig.focus;
  rig.focusOn(from.x + (toward.x - from.x) * FINALE_LEAN, from.z + (toward.z - from.z) * FINALE_LEAN, FINALE_ZOOM, 1.6);
}

function hitStop(): void {
  if (sinceHitStop < HIT_STOP_GAP_SECONDS) return;
  hitStopLeft = HIT_STOP_SECONDS;
  sinceHitStop = 0;
}

function collectHeavyLandings(): void {
  heavyLandings.length = 0;
  if (reducedMotion.matches) return;
  for (const p of game.projectiles) {
    if (p.kind !== 'shell') continue;
    const tower = game.findTower(p.towerId);
    if (tower?.kind === 'bombard' && tower.branch === HEAVY_SHELL.branch && tower.tier === HEAVY_SHELL.tier) heavyLandings.push({ x: p.toX, z: p.toZ });
  }
}

function isHeavyLanding(x: number, z: number): boolean {
  return heavyLandings.some((p) => Math.abs(p.x - x) < LANDING_TOLERANCE && Math.abs(p.z - z) < LANDING_TOLERANCE);
}

function presentedScale(dt: number): number {
  sinceHitStop += dt;
  if (finaleLeft > 0) {
    finaleLeft -= dt;
    if (finaleLeft <= 0) celebrate();
    return FINALE_TIME_SCALE;
  }
  if (hitStopLeft > 0) {
    hitStopLeft -= dt;
    return 0;
  }
  return 1;
}

function noteGlance(enemyId: number, x: number, height: number, z: number): void {
  if (glanceFloats < MAX_GLANCE_FLOATS) {
    glanceFloats++;
    effects.floatText(x, height + 0.55, z, 'glanced', 'glance');
  }
  if (armorTaught) return;
  armorTaught = true;
  localStorage.setItem(ARMOR_LESSON_KEY, 'seen');
  const bombard = game.loadout.towers.includes('bombard') ? ', or build a Bombard' : '';
  hud.lesson(game.findEnemy(enemyId)?.kind ?? 'knight', 'Plate turns light arrows.', `Upgrade a Watchtower to Longbow${bombard}.`);
}

function noteMarksman(x: number, height: number, z: number): void {
  if (honourFloats >= MAX_HONOUR_FLOATS) return;
  honourFloats++;
  effects.floatText(x, height + 0.55, z, `×${MARKSMAN_MULTIPLIER}`, 'honour');
  effects.sparks(x, height, z, C.OR, 4);
}

function updateMarking(): void {
  if (state.marking && (game.over || !game.markReady)) state.marking = false;
  const aim = state.marking && !usingTouch && pointer ? enemyAt(pointer.x, pointer.y, MARK_PICK_PX) : null;
  views.setMarkAim(aim);
  if (!state.marking) return;
  canvas.style.cursor = 'crosshair';
  if (usingTouch || !pointer) return hud.setCursorHint(null);
  const enemy = aim === null ? undefined : game.findEnemy(aim);
  hud.setCursorHint(enemy ? `Mark this ${ENEMIES[enemy.kind].name}` : 'Click an enemy', pointer.x, pointer.y);
}

function coverage(paces: number | null): string {
  if (paces === null) return '';
  return paces === 0 ? 'reaches no road' : `covers ${paces} ${paces === 1 ? 'pace' : 'paces'} of road`;
}

function updateGhost(): void {
  if (!state.marking) views.setMarkAim(null);
  if (touchPreview && touchPreview.kind !== (state.abilityKind ?? state.buildKind)) touchPreview = null;
  const aim = usingTouch ? touchPreview : hover;
  showTouchHint(usingTouch && !game.over ? touchHintText() : null);
  if (state.abilityKind && aim) {
    const radius = game.abilitySpec(state.abilityKind).radius ?? 1;
    ghost.showArea(aim.x, aim.z, radius, 0xff7a45, 'ability');
    views.setTargeted({ x: aim.x, z: aim.z, radius });
    hud.setCursorHint(null);
    canvas.style.cursor = 'crosshair';
    return;
  }
  views.setTargeted(null);
  if (!state.buildKind || !aim) {
    ghost.hide();
    surveyedPaces = null;
    hud.setCursorHint(null);
    canvas.style.cursor = hoverTowerId !== null ? 'pointer' : '';
    updateMarking();
    return;
  }
  const p = game.snap(aim.x, aim.z);
  const veteran = armedVeteran();
  const problem = game.placementProblem(state.buildKind, p.x, p.z, veteran);
  const spec = TOWERS[state.buildKind];
  const stats = (veteran && game.veteranStats()) || game.statsFor(state.buildKind, spec.stats);
  const range = game.rangeAt(state.buildKind, p.x, p.z, stats);
  const survey = spec.projectile ? { routes: game.routes, roadWidth: game.level.roadWidth } : null;
  surveyedPaces = ghost.show(state.buildKind, p.x, p.z, problem === null, range, survey);
  const price = veteran ? 'Free · Veteran' : `${game.costOf(state.buildKind)}g`;
  const alone = range > stats.range ? `alone, +${Math.round(game.rules.loneRange * 100)}% reach` : '';
  if (usingTouch) hud.setCursorHint(null);
  else hud.setCursorHint(problem ? PLACEMENT_MESSAGES[problem] : [price, alone, coverage(surveyedPaces)].filter(Boolean).join(' · '), pointer?.x ?? 0, pointer?.y ?? 0, problem !== null);
  canvas.style.cursor = problem === null ? 'pointer' : 'not-allowed';
}

function touchHintText(): string | null {
  if (state.marking) return 'Tap an enemy to mark it';
  if (state.abilityKind) return touchPreview ? 'Tap inside the circle to fire' : 'Tap the field to aim';
  if (!state.buildKind) return null;
  const veteran = armedVeteran();
  if (!touchPreview) return veteran ? 'Tap the field twice to place your Veteran' : 'Tap the field to place it';
  const problem = game.placementProblem(state.buildKind, touchPreview.x, touchPreview.z, veteran);
  if (problem) return PLACEMENT_MESSAGES[problem];
  const covers = coverage(surveyedPaces);
  const again = veteran ? 'Tap again to place your Veteran' : 'Tap again to build';
  return covers ? `${covers[0].toUpperCase()}${covers.slice(1)}. ${again}.` : `${again} here`;
}

function updateHover(): void {
  if (state.buildKind || state.abilityKind || state.marking || !pointer || game.over) {
    hoverTowerId = null;
    return;
  }
  if (!pickDirty && frameCount % 6 !== 0) return;
  pickDirty = false;
  hoverTowerId = views.pickTower(rig.rayAt(pointer.x, pointer.y)) ?? (hover ? nearestTower(hover.x, hover.z) : null);
}

function updateCastle(dt: number): void {
  const castle = world.castle;
  castleTime += dt;
  castleShake = Math.max(0, castleShake - dt * 2.5);
  castle.position.x = game.castle.x + Math.sin(castleTime * 60) * Math.min(1.2, castleShake) * 0.07;
  world.setCastleHit(castleShake);
  if (game.phase === 'lost') {
    castleFall = Math.min(1, castleFall + dt / 1.5);
    const eased = 1 - (1 - castleFall) ** 3;
    castle.rotation.z = 0.06 * eased;
    castle.position.y = -0.25 * eased;
  }
  const damage = 1 - game.lives / RUN_LIVES;
  if (damage < 0.3) return;
  smokeTimer -= dt;
  if (smokeTimer > 0) return;
  smokeTimer = 0.6 / damage;
  const spots = [
    [-0.8, 1.8, -0.8],
    [0.6, 2.3, 0.2],
    [0.8, 1.8, 0.9],
  ];
  const spot = spots[Math.floor(Math.random() * Math.min(spots.length, 1 + Math.floor(damage * 3)))];
  effects.smoke(game.castle.x + spot[0], spot[1], game.castle.z + spot[2]);
}

function updateAutoStart(dt: number): void {
  if (state.autoStartLeft === null) return;
  if (state.paused || !state.autoStart || game.phase !== 'planning' || !game.canStartWave) {
    state.autoStartLeft = null;
    return;
  }
  state.autoStartLeft -= dt;
  if (state.autoStartLeft <= 0) startWave();
}

function updatePendingEnding(dt: number): void {
  if (!pendingEnding) return;
  pendingEnding.timer -= dt;
  if (pendingEnding.timer > 0) return;
  pendingEnding = null;
  if (run) showEnding(run);
}

function frame(now: number): void {
  requestAnimationFrame(frame);
  vsync.add(now);
  if (document.hidden || restBehindOverlay(now)) return;
  const k = vsyncsPerFrame(vsync.ms, frameCapFps(), hud.titleOpen && stage.settings.titleHalfRate);
  if (lastFrameAt >= 0 && k > 1 && !dueForFrame(now - lastFrameAt, vsync.ms, k)) return;
  const workStart = performance.now();
  if (lastFrameAt < 0) governor.hold(now, FIRST_FRAME_HOLD_MS);
  const interval = lastFrameAt < 0 ? 0 : now - lastFrameAt;
  const dt = Math.min(interval / 1000, MAX_FRAME_DT);
  lastFrameAt = now;
  frameCount++;
  if (hud.titleOpen) drawTitle(dt);
  else drawBattle(dt);
  feedGovernor(interval, lastWorkMs, k, now);
  lastWorkMs = performance.now() - workStart;
}

function restBehindOverlay(now: number): boolean {
  const battleStill = state.paused && !game.over;
  if (hud.titleOpen || !battleStill || !(hud.menuOpen || hud.endingOpen)) {
    coveredSince = null;
    resting = false;
    return false;
  }
  coveredSince ??= now;
  if (now - coveredSince < OVERLAY_SETTLE_MS) return false;
  if (!resting) {
    resting = true;
    restingRevision = stage.revision;
  } else if (stage.revision !== restingRevision) {
    restingRevision = stage.revision;
    drawBattle(0);
  }
  hud.syncSettings(state);
  lastFrameAt = -1;
  return true;
}

function drawTitle(dt: number): void {
  elapsed += dt;
  world.update(elapsed, dt);
  rig.drift(dt);
  stage.followView(rig.zoomDistance);
  hud.syncSettings(state);
  stage.render();
}

function drawBattle(dt: number): void {
  const worldDt = dt * presentedScale(dt);
  elapsed += worldDt;
  world.update(elapsed, worldDt);
  const simDt = state.paused ? 0 : worldDt * state.speed;
  if (simDt > 0) collectHeavyLandings();
  game.update(simDt);
  lastKill = null;
  for (const event of game.drainEvents()) handleEvent(event);
  if (state.selectedTowerId !== null && !game.findTower(state.selectedTowerId)) state.selectedTowerId = null;

  rig.update(dt);
  stage.followView(rig.zoomDistance);
  updateHover();
  views.sync(game.phase === 'lost' ? 0 : simDt, dt, state.selectedTowerId, hoverTowerId);
  effects.update(game.over ? worldDt : simDt, dt);
  updateCastle(state.paused ? 0 : worldDt);
  updatePendingEnding(dt);
  updateAutoStart(dt);
  updateGhost();
  hud.update(game, state);
  revealSelectedTower();
  stage.render();
}

function revealSelectedTower(): void {
  if (!revealPending || inspectorPanel.hidden) return;
  revealPending = false;
  const tower = state.selectedTowerId === null ? undefined : game.findTower(state.selectedTowerId);
  if (!tower) return;
  const sheet = inspectorPanel.getBoundingClientRect();
  const view = canvas.getBoundingClientRect();
  projected.set(tower.x, 0.6, tower.z).project(stage.camera);
  const x = view.left + ((projected.x + 1) / 2) * view.width;
  const y = view.top + ((1 - projected.y) / 2) * view.height;
  const margin = REVEAL_MARGIN_PX;
  const covered = x > sheet.left - margin && x < sheet.right + margin && y > sheet.top - margin && y < sheet.bottom + margin;
  if (!covered) return;
  const sheetAtBottom = sheet.width > view.width * 0.6;
  if (sheetAtBottom) rig.reveal(tower.x, tower.z, view.left + view.width / 2, view.top + (sheet.top - view.top) * 0.55);
  else if (sheet.left > view.left + view.width / 2) rig.reveal(tower.x, tower.z, view.left + (sheet.left - view.left) / 2, view.top + view.height * 0.5);
  else rig.reveal(tower.x, tower.z, sheet.right + (view.right - sheet.right) / 2, view.top + view.height * 0.5);
}

async function warmUp(): Promise<void> {
  prepareTitleScene(store.load());
  stage.followView(rig.zoomDistance);
  for (const level of LEVELS) if (!worlds.has(level.id)) worlds.set(level.id, buildWorld(new Game(level)));
  const offstage = [...worlds.values()].filter((w) => w !== world);
  const compiled = Promise.all([
    stage.renderer.compileAsync(stage.scene, stage.camera),
    stage.renderer.compileAsync(prewarm, stage.camera, stage.scene),
    ...offstage.map((w) => stage.renderer.compileAsync(w.group, stage.camera, stage.scene)),
  ]);
  await Promise.race([compiled, new Promise((resolve) => setTimeout(resolve, WARM_UP_TIMEOUT_MS))]);
  // compileAsync skips the shadow pass; its depth programs only compile in a real render.
  stage.render();
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

function reveal(): void {
  warming = false;
  document.documentElement.classList.remove('is-warming');
  showTitle();
  requestAnimationFrame(frame);
}

warmUp().then(reveal, reveal);

if (import.meta.env.DEV) {
  createDebugPanel({
    game: () => game,
    unlockAll: () => {
      if (!run || run.status !== 'battle' || hud.openingOpen) return;
      run = { ...run, towers: [...TOWER_ORDER], abilities: [...ABILITY_ORDER] };
      store.save(run);
      loadBattle(run);
    },
    grantBoons: (ids) => {
      if (!run || run.status !== 'battle' || hud.openingOpen) return;
      run = { ...run, boons: [...run.boons, ...ids] };
      store.save(run);
      loadBattle(run);
    },
    addCrowns: (crowns) => {
      if (!run || run.status !== 'battle' || hud.openingOpen) return;
      run = { ...run, crowns: run.crowns + crowns };
      store.save(run);
      loadBattle(run);
    },
    winBattle: () => {
      if (run?.status === 'battle' && !hud.openingOpen) game.debugWin();
    },
    setSpeed: (speed) => (state.speed = speed),
    stage: () => stage,
  });
  Object.assign(window, {
    kus: {
      get game() {
        return game;
      },
      stage,
      rig,
      state,
      get quality() {
        return { mode: state.graphics, tier: governor.tier, capped: governor.capped, vsyncMs: vsync.ms, settings: stage.settings };
      },
      get run() {
        return run;
      },
      store,
    },
  });
}
