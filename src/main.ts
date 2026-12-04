import '@fontsource/alegreya/500.css';
import '@fontsource/alegreya/700.css';
import '@fontsource/alegreya/700-italic.css';
import '@fontsource/alegreya-sans/400.css';
import '@fontsource/alegreya-sans/500.css';
import '@fontsource/alegreya-sans/700.css';
import './styles.css';

import * as THREE from 'three';
import { Audio } from './audio';
import { ABILITY_ORDER } from './data/abilities';
import { LEVELS } from './data/levels';
import { TOWER_ORDER, TOWERS } from './data/towers';
import type { AbilityKind, EnemyKind, TargetMode, TowerKind } from './data/types';
import { buy, canBuy, canReroll, describeReward, finishBattle, isRunOver, levelFor, loadoutFor, marchOn, newRun, reroll, rerollCost, RUN_LIVES, type RunState, takeFree } from './run';
import { RunStore } from './runStore';
import type { GameEvent } from './sim/entities';
import { Game, PLACEMENT_MESSAGES } from './sim/game';
import { CameraRig, CLICK_SLOP, isTyping, TOUCH_SLOP } from './render/cameraRig';
import { Effects } from './render/effects';
import { PlacementGhost } from './render/ghost';
import { buildPrewarm } from './render/prewarm';
import {
  canonicalTier,
  CPU_CAP_FPS,
  dueForFrame,
  frameBudget,
  FrameGovernor,
  type GraphicsMode,
  guessTier,
  LOW_TIER,
  readSavedTier,
  stepTier,
  TOP_TIER,
  VsyncEstimate,
  vsyncsPerFrame,
} from './render/quality';
import { createStage, deviceLimits, isTouchDevice } from './render/stage';
import { EntityViews, FLY_HEIGHT } from './render/views';
import { buildWorld, disposeWorld } from './render/world';
import * as C from './render/palette';
import { createDebugPanel } from './ui/debug';
import { ABILITY_KEYS, Hud, type HudState } from './ui/hud';

const ENEMY_DEBRIS: Record<EnemyKind, number> = {
  goblin: 0x8fbf4a,
  wolf: 0x8a8478,
  orc: 0x5d7a3a,
  shaman: 0x5b3f73,
  harpy: 0x8c5a7a,
  knight: 0xc3cad3,
};
const SPEEDS = [1, 2, 3];
const REWARD_KEY_DELAY_MS = 600;
const RESTOCK_SETTLE_MS = 450;
const REVEAL_MARGIN_PX = 24;
const ARMOR_SPARK_THRESHOLD = 3;
const MAX_LEAK_TRAUMA = 0.5;
const MAX_FRAME_DT = 0.1;
const HALF_WIDTH = Math.max(...LEVELS.map((l) => l.halfWidth));
const HALF_DEPTH = Math.max(...LEVELS.map((l) => l.halfDepth));
const PICK_DISTANCE = 0.6;
const TOUCH_PICK_DISTANCE = 1;
const TOUCH_CONFIRM_DISTANCE = 0.6;
const LONG_PRESS_MS = 550;
const GRAPHICS_STORAGE_KEY = 'kus-graphics';
const QUALITY_STORAGE_KEY = 'kus.quality.v1';
const GRAPHICS_MODES: readonly GraphicsMode[] = ['auto', 'high', 'low'];
const FIRST_FRAME_HOLD_MS = 2000;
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
const prewarm = buildPrewarm();
const rig = new CameraRig(stage.camera, stage.renderer.domElement, HALF_WIDTH, HALF_DEPTH);
const views = new EntityViews(stage.scene, stage.camera, game);
const effects = new Effects(stage.scene, stage.camera, floatLayer);
const ghost = new PlacementGhost(stage.scene);

type Preferences = 'muted' | 'shake' | 'graphics' | 'graphicsLowered';
const battleDefaults = (): Omit<HudState, Preferences> => ({ buildKind: null, abilityKind: null, selectedTowerId: null, paused: false, speed: 1 });
const SHAKE_STORAGE_KEY = 'kus-shake';
const state: HudState = {
  ...battleDefaults(),
  muted: audio.muted,
  shake: localStorage.getItem(SHAKE_STORAGE_KEY) !== 'off',
  graphics: readGraphicsMode(),
  graphicsLowered: false,
};
rig.shakeEnabled = state.shake;
const vsync = new VsyncEstimate();
let warming = true;
let governor = startGovernor();
let lastFrameAt = -1;
let lastWorkMs = 0;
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
const muzzle = new THREE.Vector3();
const projected = new THREE.Vector3();

function panAt(x: number, z: number): number {
  projected.set(x, 0.5, z).project(stage.camera);
  return THREE.MathUtils.clamp(projected.x * 0.6, -0.6, 0.6);
}

const hud = new Hud({
  selectBuild: (kind) => toggleBuild(kind),
  selectAbility: (kind) => selectAbility(kind),
  startWave: () => startWave(),
  togglePause: () => (state.paused = !state.paused),
  setSpeed: (speed) => (state.speed = speed),
  upgrade: (branch) => upgradeSelected(branch),
  sell: () => sellSelected(),
  setTargetMode: (mode: TargetMode) => state.selectedTowerId !== null && game.setTargetMode(state.selectedTowerId, mode),
  deselect: () => (state.selectedTowerId = null),
  toggleSound: () => (state.muted = audio.toggleMute()),
  toggleShake: () => toggleShake(),
  setGraphics: (mode) => setGraphics(mode),
  newRun: () => beginRun(),
  continueRun: () => continueRun(),
  takeFree: (index) => takeFreeReward(index),
  buy: (index) => buyItem(index),
  reroll: () => restock(),
  marchOn: () => march(),
  quitToTitle: () => showTitle(),
  abandonRun: () => abandonRun(),
  openMenu: () => openMenu(),
  closeMenu: () => closeMenu(),
  cancel: () => cancel(),
});

function loadBattle(current: RunState): void {
  const level = levelFor(current);
  game = new Game(level, loadoutFor(current));
  swapWorld();
  world.setClearings(game.towers);
  stage.setLighting(level.lighting);
  views.reset(game);
  effects.clear();
  ghost.hide();
  rig.reset();
  Object.assign(state, battleDefaults());
  pausedForMenu = false;
  castleShake = 0;
  pendingEnding = null;
  castleFall = 0;
  castleTime = 0;
  hoverTowerId = null;
  hud.setFallen(false);
  hud.setCursorHint(null);
  showTouchHint(null);
  hud.setBattle(game, current);
  hud.hideEnding();
  hud.hideMenu();
  hud.hideTitle();
  governor.hold(performance.now());
}

function swapWorld(): void {
  const old = world;
  world = buildWorld(game);
  stage.scene.add(world.group);
  stage.renderer.compile(world.group, stage.camera, stage.scene);
  disposeWorld(old);
}

function beginRun(): void {
  if (run) store.end({ ...run, status: 'lost' });
  run = newRun(Math.floor(Math.random() * 2 ** 31));
  store.save(run);
  loadBattle(run);
}

function continueRun(): void {
  run = store.load();
  if (!run) return beginRun();
  loadBattle(run);
  if (run.status === 'reward') {
    state.paused = true;
    showEnding(run);
  }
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
  run = next;
  store.save(run);
  audio.play('upgrade');
  hud.updateReward(run, `Took ${describeReward(run.offer[index]).name}.`);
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
  run = buy(run, index);
  store.save(run);
  audio.play('coin');
  hud.updateReward(run, `Bought ${name} for ${countCrowns(item.price)}.`);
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
    return;
  }
  run = next;
  store.save(run);
  loadBattle(run);
}

function countCrowns(n: number): string {
  return `${n} ${n === 1 ? 'Crown' : 'Crowns'}`;
}

function abandonRun(): void {
  if (run) store.end({ ...run, status: 'lost' });
  run = null;
  showTitle();
}

function showTitle(): void {
  if (run && isRunOver(run)) run = null;
  state.buildKind = state.abilityKind = null;
  state.selectedTowerId = null;
  state.paused = true;
  pausedForMenu = false;
  hud.hideMenu();
  hud.hideEnding();
  const saved = store.load();
  prepareTitleScene(saved);
  hud.showTitle(saved, store.records);
}

function prepareTitleScene(saved: RunState | null): void {
  const level = saved ? levelFor(saved) : LEVELS[0];
  if (game.level !== level || game.wavesStarted > 0 || game.towers.length > 0) {
    game = new Game(level, saved ? loadoutFor(saved) : undefined);
    swapWorld();
    views.reset(game);
  }
  stage.setLighting(level.lighting);
  world.setClearings(game.towers);
  views.sync(0, 0, null, null);
  effects.clear();
  ghost.hide();
  rig.reset();
  pendingEnding = null;
  castleFall = 0;
  world.castle.rotation.z = 0;
  world.castle.position.y = 0;
  hud.setFallen(false);
  hud.setCursorHint(null);
  showTouchHint(null);
  governor.hold(performance.now());
}

function showEnding(current: RunState): void {
  rewardKeysArmedAt = performance.now() + REWARD_KEY_DELAY_MS;
  hud.showEnding(game, current);
}

function endBattle(won: boolean): void {
  state.buildKind = state.abilityKind = null;
  state.selectedTowerId = null;
  if (!run) return;
  run = finishBattle(run, won, game.lives, game.stats.earlyCalls);
  if (isRunOver(run)) store.end(run);
  else store.save(run);
  pendingEnding = { won, timer: won ? 1.8 : 2.2 };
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
  state.buildKind = state.abilityKind = null;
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
  stage.setTier(tier);
  state.graphicsLowered = state.graphics === 'auto' && tier < TOP_TIER;
  return new FrameGovernor(tier, TOP_TIER, (t, dir) => stepTier(t, dir, deviceLimits()));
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
  if (next !== null) stage.setTier(next);
  state.graphicsLowered = governor.tier < TOP_TIER || governor.capped;
  const save = governor.tierToSave(now, vsync.ms);
  if (save !== null) localStorage.setItem(QUALITY_STORAGE_KEY, JSON.stringify({ tier: save, gpu: stage.gpu }));
}

function toggleBuild(kind: TowerKind): void {
  state.abilityKind = null;
  if (state.buildKind === kind) {
    state.buildKind = null;
    return;
  }
  if (game.gold < game.costOf(kind)) {
    audio.play('deny');
    hud.toast(`${TOWERS[kind].name} costs ${game.costOf(kind)} gold.`, 'warning');
    return;
  }
  state.buildKind = kind;
  state.selectedTowerId = null;
}

function selectAbility(kind: AbilityKind): void {
  if (!game.hasAbility(kind)) return;
  if (!game.abilityReady(kind)) {
    audio.play('deny');
    hud.toast(`${game.abilitySpec(kind).name} is still recovering.`, 'warning');
    return;
  }
  state.buildKind = null;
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

function startWave(): void {
  if (!game.startWave() && !game.over) hud.toast('That was the last wave.', 'warning');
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
  if (state.abilityKind) state.abilityKind = null;
  else if (state.buildKind) state.buildKind = null;
  else state.selectedTowerId = null;
}

function onLeftClick(clientX: number, clientY: number, keepBuilding: boolean): void {
  if (game.over) return;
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
  const result = game.build(kind, x, z);
  if (typeof result === 'string') {
    audio.play('deny');
    hud.toast(PLACEMENT_MESSAGES[result], 'warning');
    return false;
  }
  if (!keepBuilding || game.gold < game.costOf(kind)) {
    state.buildKind = null;
    state.selectedTowerId = result.id;
  }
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
    if (!pointerDown?.touch || rig.touchGesture || !(state.buildKind || state.abilityKind)) return;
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
  if (e.button !== 0) return;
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
  if (warming || isTyping(e) || e.repeat) return;
  if (e.code === 'KeyM') {
    state.muted = audio.toggleMute();
    return;
  }
  if (e.code === 'Escape') {
    onEscape();
    return;
  }
  if (hud.endingOpen && run?.status === 'reward') {
    const choice = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
    const onControl = isControl(document.activeElement);
    if (choice >= 0) takeFreeReward(choice);
    else if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !onControl) march();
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
  } else if (e.code === 'Space') {
    e.preventDefault();
    startWave();
  } else if (e.code === 'KeyP') {
    state.paused = !state.paused;
  } else if (e.code === 'KeyF') {
    state.speed = SPEEDS[(SPEEDS.indexOf(state.speed) + 1) % SPEEDS.length];
  }
});

function isControl(el: Element | null): boolean {
  return !!el?.closest('button, summary, a, input, select, textarea') && !el.matches('[data-reward][aria-disabled="true"]');
}

function onEscape(): void {
  if (hud.titleOpen || hud.endingOpen) return;
  if (hud.menuOpen) {
    closeMenu();
  } else if (!game.over) {
    if (state.buildKind || state.abilityKind || state.selectedTowerId !== null) cancel();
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
      break;
    case 'enemyHit': {
      views.flashEnemy(event.enemyId);
      const height = views.enemyHeight(event.enemyId);
      const pan = panAt(event.x, event.z);
      const physical = event.projectile === 'arrow' || event.projectile === 'volley';
      if (physical && (game.findEnemy(event.enemyId)?.spec.armor ?? 0) >= ARMOR_SPARK_THRESHOLD) {
        effects.sparks(event.x, height, event.z, 0xfff1c4, 3);
        audio.play('clink', pan);
        break;
      }
      audio.play('hit', pan);
      if (event.projectile === 'frost') effects.burst(event.x, height, event.z, C.FROST_GLOW, 4, 1.2);
      if (event.projectile === 'arrow') effects.burst(event.x, height, event.z, 0xd9c6a0, 2, 1);
      break;
    }
    case 'enemyKilled': {
      const { flying } = event;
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
      audio.play('victory');
      endBattle(true);
      hud.banner('Victory', game.level.name, 'victory');
      effects.fireworks(game.castle.x, game.castle.z);
      rig.focusOn(game.castle.x * 0.6, game.castle.z * 0.6, 0.75);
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

function updateGhost(): void {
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
    hud.setCursorHint(null);
    canvas.style.cursor = hoverTowerId !== null ? 'pointer' : '';
    return;
  }
  const p = game.snap(aim.x, aim.z);
  const problem = game.placementProblem(state.buildKind, p.x, p.z);
  ghost.show(state.buildKind, p.x, p.z, problem === null, game.statsFor(state.buildKind, TOWERS[state.buildKind].stats).range);
  if (usingTouch) hud.setCursorHint(null);
  else hud.setCursorHint(problem ? PLACEMENT_MESSAGES[problem] : `${game.costOf(state.buildKind)}g`, pointer?.x ?? 0, pointer?.y ?? 0, problem !== null);
  canvas.style.cursor = problem === null ? 'pointer' : 'not-allowed';
}

function touchHintText(): string | null {
  if (state.abilityKind) return touchPreview ? 'Tap inside the circle to fire' : 'Tap the field to aim';
  if (!state.buildKind) return null;
  if (!touchPreview) return 'Tap the field to place it';
  const problem = game.placementProblem(state.buildKind, touchPreview.x, touchPreview.z);
  return problem ? PLACEMENT_MESSAGES[problem] : 'Tap again to build here';
}

function updateHover(): void {
  if (state.buildKind || state.abilityKind || !pointer || game.over) {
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
  if (document.hidden) return;
  const k = vsyncsPerFrame(vsync.ms, frameCapFps(), hud.titleOpen && stage.settings.titleHalfRate);
  if (lastFrameAt >= 0 && k > 1 && !dueForFrame(now - lastFrameAt, vsync.ms, k)) return;
  const workStart = performance.now();
  if (lastFrameAt < 0) governor.hold(now, FIRST_FRAME_HOLD_MS);
  const interval = lastFrameAt < 0 ? 0 : now - lastFrameAt;
  const dt = Math.min(interval / 1000, MAX_FRAME_DT);
  lastFrameAt = now;
  elapsed += dt;
  frameCount++;
  if (hud.titleOpen) drawTitle(dt);
  else drawBattle(dt);
  feedGovernor(interval, lastWorkMs, k, now);
  lastWorkMs = performance.now() - workStart;
}

function drawTitle(dt: number): void {
  world.update(elapsed, dt);
  rig.drift(dt);
  stage.followView(rig.zoomDistance);
  hud.syncSettings(state);
  stage.render();
}

function drawBattle(dt: number): void {
  world.update(elapsed, dt);
  const simDt = state.paused ? 0 : dt * state.speed;
  game.update(simDt);
  for (const event of game.drainEvents()) handleEvent(event);
  if (state.selectedTowerId !== null && !game.findTower(state.selectedTowerId)) state.selectedTowerId = null;

  rig.update(dt);
  stage.followView(rig.zoomDistance);
  updateHover();
  views.sync(game.phase === 'lost' ? 0 : simDt, dt, state.selectedTowerId, hoverTowerId);
  effects.update(game.over ? dt : simDt, dt);
  updateCastle(state.paused ? 0 : dt);
  updatePendingEnding(dt);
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
  const compiled = Promise.all([stage.renderer.compileAsync(stage.scene, stage.camera), stage.renderer.compileAsync(prewarm, stage.camera, stage.scene)]);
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
      if (!run || run.status !== 'battle') return;
      run = { ...run, towers: [...TOWER_ORDER], abilities: [...ABILITY_ORDER] };
      store.save(run);
      loadBattle(run);
    },
    winBattle: () => game.debugWin(),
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
