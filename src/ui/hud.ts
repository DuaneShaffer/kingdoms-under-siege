import { ABILITIES } from '../data/abilities';
import { BOONS } from '../data/boons';
import { ENEMIES, ENEMY_NOTES, PLATE_ARMOR } from '../data/enemies';
import { LEVELS } from '../data/levels';
import { TOWERS } from '../data/towers';
import type { AbilityKind, BoonScope, BoonSpec, EnemyKind, TargetMode, TowerCategory, TowerKind, TowerStats, UpgradeTier, WaveGroup } from '../data/types';
import { canBuy, canReroll, describeReward, type Earnings, earningsFor, type Reward, RUN_LENGTH, rerollCost, type RunState, type ShopItem } from '../run';
import { previewReward, type OwnedTower } from '../rewardPreview';
import { dayKey, type RunRecords } from '../runStore';
import { seedName } from '../seedWords';
import type { Buff, Tower } from '../sim/entities';
import type { Game, Phase } from '../sim/game';
import type { GraphicsMode } from '../render/quality';
import { isTouchDevice } from '../render/stage';
import { icon, ICON_SPRITE, type IconName } from './icons';

export interface HudActions {
  selectBuild(kind: TowerKind): void;
  selectAbility(kind: AbilityKind): void;
  selectMark(): void;
  startWave(): void;
  togglePause(): void;
  setSpeed(speed: number): void;
  upgrade(branch: number): void;
  sell(): void;
  setTargetMode(mode: TargetMode): void;
  deselect(): void;
  toggleSound(): void;
  toggleShake(): void;
  toggleAutoStart(): void;
  setGraphics(mode: GraphicsMode): void;
  newRun(): void;
  dailyMuster(): void;
  startLinked(): void;
  continueRun(): void;
  takeFree(index: number): void;
  buy(index: number): void;
  reroll(): void;
  marchOn(): void;
  quitToTitle(): void;
  abandonRun(): void;
  openMenu(): void;
  closeMenu(): void;
  cancel(): void;
}

export interface HudState {
  buildKind: TowerKind | null;
  abilityKind: AbilityKind | null;
  marking: boolean;
  selectedTowerId: number | null;
  paused: boolean;
  speed: number;
  muted: boolean;
  shake: boolean;
  graphics: GraphicsMode;
  graphicsLowered: boolean;
  autoStart: boolean;
  autoStartLeft: number | null;
}

const DOUBLE_PRESS_MS = 350;
const DOUBLE_PRESS_PX = 24;
const SELL_CONFIRM_DELAY_MS = 500;
const SELL_CONFIRM_WINDOW_MS = 3000;
const GOLD_PULSE_GAP_MS = 150;
const GOLD_BONUS_GLOW = 25;
const LOW_LIVES = 5;
const PREVIEW_LINES = 2;
const COPIED_MS = 2400;

export interface TitleSeeds {
  daily: number;
  linked: number | null;
  unknown: string | null;
}

export type BannerTone = 'wave' | 'early' | 'clear' | 'final' | 'victory' | 'defeat';

export const ABILITY_KEYS: Record<AbilityKind, string> = { volley: 'Q', freeze: 'E' };
export const MARK_KEY = 'R';
export const UPGRADE_KEYS = ['Z', 'X'] as const;
export const MARK_NAME = 'King’s Mark';
const MARK_DESCRIPTION = 'Every tower that can reach the marked enemy shoots it first.';

const TARGET_LABELS: Record<TargetMode, string> = {
  first: 'First',
  last: 'Last',
  strongest: 'Strong',
  closest: 'Close',
};

const TARGET_HINTS: Record<TargetMode, string> = {
  first: 'Shoot whoever is closest to the castle',
  last: 'Shoot whoever just arrived',
  strongest: 'Shoot whoever has the most health',
  closest: 'Shoot whoever is nearest this tower',
};

const CATEGORY_ICON: Record<TowerCategory, IconName> = { arrow: 'watchtower', siege: 'bombard', frost: 'frost', support: 'banner' };

const CATEGORY_NAME: Record<TowerCategory, string> = { arrow: 'arrow towers', siege: 'siege towers', frost: 'frost towers', support: 'banners' };

const TRACK_STATUS: Record<string, string> = { done: 'held', lost: 'fallen', current: 'this battle', next: 'next' };

const TARGET_ORDER = Object.keys(TARGET_LABELS) as TargetMode[];

export const SPEEDS = [0.5, 1, 2, 3];

export function speedLabel(speed: number): string {
  return speed === 0.5 ? '½×' : `${speed}×`;
}

const TOUCH_UI_CLASS = 'touch';
const COMPACT_UI_CLASS = 'compact';
const COACH_MS = 8400;
const NOTE_MS = 7000;
const LESSON_MS = 14000;
const MARK_LESSON_KEY = 'kus.lesson.mark';
const INTRO_MS = 2400;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const phoneScreen = window.matchMedia('(max-width: 720px), (max-height: 540px)');
const tabletScreen = window.matchMedia('(max-width: 1180px)');

function syncCompactUi(): void {
  const root = document.documentElement;
  root.classList.toggle(COMPACT_UI_CLASS, phoneScreen.matches || (tabletScreen.matches && root.classList.contains(TOUCH_UI_CLASS)));
}

function setTouchUi(on: boolean): void {
  document.documentElement.classList.toggle(TOUCH_UI_CLASS, on);
  syncCompactUi();
}

function isTouchUi(): boolean {
  return document.documentElement.classList.contains(TOUCH_UI_CLASS);
}

function tapOrClick(): string {
  return isTouchUi() ? 'Tap' : 'Click';
}

function focusEntry(control: HTMLElement, dialog: HTMLElement): void {
  if (!isTouchUi()) {
    control.focus({ preventScroll: true });
    return;
  }
  dialog.tabIndex = -1;
  dialog.focus({ preventScroll: true });
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

interface ForgeButton {
  button: HTMLButtonElement;
  cost: HTMLElement;
  shownCost: number;
  afford: number;
  shortfall: number;
  pressed: boolean | null;
  disabled: boolean | null;
  affordable: boolean | null;
}

interface AbilityButton {
  button: HTMLButtonElement;
  fill: HTMLElement;
  time: HTMLElement;
  charge: number;
  status: string;
  ready: boolean | null;
  pressed: boolean | null;
}

type AbilitySlot = AbilityKind | 'mark';

interface Press {
  at: number;
  x: number;
  y: number;
}

interface CostButton {
  button: HTMLButtonElement;
  cost: number;
  afford: number;
  shortfall: number;
}

interface InspectedTower {
  tower: Tower;
  stats: TowerStats;
  buff: Buff;
  tier: number;
  branch: number | null;
  mode: TargetMode;
  invested: number;
}

export class Hud {
  private readonly actions: HudActions;
  private readonly levelName = byId('level-name');
  private readonly runProgress = byId('run-progress');
  private readonly boons = byId('boons');
  private readonly boonList = byId('boon-list');
  private readonly gold = byId('gold');
  private readonly lives = byId('lives');
  private readonly livesStat = byId('lives-stat');
  private readonly wave = byId('wave');
  private readonly waveTotal = byId('wave-total');
  private readonly waveLeft = byId('wave-left');
  private readonly pennant = document.querySelector<HTMLElement>('.pennant')!;
  private readonly waveCall = byId('wave-call');
  private readonly speedCycle = byId<HTMLButtonElement>('speed-cycle');
  private readonly pauseToggle = byId<HTMLButtonElement>('pause-toggle');
  private readonly waveHeading = byId('wave-heading');
  private readonly wavePreview = byId('wave-preview');
  private readonly waveNotes = byId('wave-notes');
  private readonly startWave = byId<HTMLButtonElement>('start-wave');
  private readonly startWaveLabel = byId('start-wave-label');
  private readonly pause = byId<HTMLButtonElement>('pause');
  private readonly pauseLabel = byId('pause-label');
  private readonly sound = byId<HTMLButtonElement>('sound');
  private readonly speedButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-speed]')];
  private readonly inspector = byId('inspector');
  private readonly armory = byId('armory');
  private readonly abilityBar = byId('abilities');
  private readonly toastEl = byId('toast');
  private readonly announcer = byId('announcer');
  private readonly ending = byId('ending');
  private readonly endingCard = byId('ending-card');
  private readonly endingTitle = byId('ending-title');
  private readonly endingDetail = byId('ending-detail');
  private readonly endingSummary = byId('ending-summary');
  private readonly endingTrack = byId('ending-track');
  private readonly endingRewards = byId('ending-rewards');
  private readonly endingReport = byId<HTMLDetailsElement>('ending-report');
  private readonly endingActions = byId('ending-actions');
  private readonly endingEarnings = byId('ending-earnings');
  private readonly endingFree = byId('ending-free');
  private readonly freeNote = byId('free-note');
  private readonly endingMarket = byId('ending-market');
  private readonly endingShop = byId('ending-shop');
  private readonly purseCount = byId('purse-count');
  private readonly purseUnit = byId('purse-unit');
  private readonly receipt = byId('market-receipt');
  private readonly restock = byId<HTMLButtonElement>('restock');
  private readonly endingMarch = byId('ending-march');
  private readonly marchNote = byId('march-note');
  private readonly marchButton = byId<HTMLButtonElement>('march');
  private readonly marchLabel = byId('march-label');
  private readonly endingStatus = byId('ending-status');
  private readonly seedLabel = byId('seed-label');
  private readonly seedWords = byId('seed-words');
  private readonly copyButton = byId<HTMLButtonElement>('copy-summary');
  private readonly summaryFallback = byId('summary-fallback');
  private readonly startLinked = byId<HTMLButtonElement>('start-linked');
  private readonly daily = byId('daily');
  private readonly dailyMuster = byId<HTMLButtonElement>('daily-muster');
  private readonly musterNote = byId('muster-note');
  private readonly titleStatus = byId('title-status');
  private summaryText = '';
  private copiedTimer = 0;
  private built: OwnedTower[] = [];
  private titleRun: RunState | null = null;
  private shownReward = { lives: 0, freeTaken: false };
  private readonly menu = byId('menu');
  private readonly menuCard = byId('menu-card');
  private readonly menuDetail = byId('menu-detail');
  private readonly menuSound = byId<HTMLButtonElement>('menu-sound');
  private readonly menuShake = byId<HTMLButtonElement>('menu-shake');
  private readonly menuShakeNote = byId('menu-shake-note');
  private readonly menuAutoStart = byId<HTMLButtonElement>('menu-autostart');
  private readonly herald = byId('herald');
  private readonly menuGraphics = byId('menu-graphics');
  private readonly graphicsChoices = [...this.menuGraphics.querySelectorAll<HTMLButtonElement>('[data-graphics]')];
  private readonly menuGraphicsNote = byId('menu-graphics-note');
  private readonly settings = document.querySelector<HTMLElement>('.menu__settings')!;
  private readonly menuExits = document.querySelector<HTMLElement>('.menu__exits')!;
  private readonly titleSettings = byId('title-settings');
  private readonly title = byId('title');
  private readonly app = byId('app');
  private readonly help = byId('help');
  private readonly frostOverlay = byId('frost-overlay');
  private readonly damageOverlay = byId('damage-overlay');
  private readonly curtain = byId('curtain');
  private readonly battleIntro = byId('battle-intro');
  private readonly introCount = byId('intro-eyebrow');
  private readonly introName = byId('intro-name');
  private readonly waveBanner = byId('wave-banner');
  private readonly waveBannerTitle = byId('wave-banner-title');
  private readonly waveBannerSub = byId('wave-banner-sub');
  private readonly cursorHint = byId('cursor-hint');
  private readonly touchHint = byId('touch-hint');
  private readonly dock = byId('dock');
  private readonly actionBar = byId('action-bar');
  private readonly actionInfo = byId('action-info');
  private readonly menuBoons = byId('menu-boons');
  private readonly menuNotes = byId('menu-notes');
  private readonly enemyNote = byId('enemy-note');
  private readonly backdrop = [this.pennant, document.querySelector<HTMLElement>('.sidebar')!, this.boons, this.dock];
  private readonly forgeButtons = new Map<TowerKind, ForgeButton>();
  private readonly abilityButtons = new Map<AbilitySlot, AbilityButton>();
  private costButtons: CostButton[] = [];
  private rendered = new Map<string, string>();
  private lastGame: Game | null = null;
  private lastGold: number | null = null;
  private lastGoldPulse = 0;
  private shownGold = NaN;
  private shownLives = NaN;
  private shownWave = NaN;
  private shownTotalWaves = NaN;
  private councilPhase: Phase | null = null;
  private councilWaves = -1;
  private councilEnemies = -1;
  private shownPaused: boolean | null = null;
  private shownSpeed = NaN;
  private shownMuted: boolean | null = null;
  private shownShake: 'on' | 'off' | 'reduced' | null = null;
  private shownAutoStart: boolean | null = null;
  private shownCountdown: number | null = null;
  private shownGraphics: string | null = null;
  private inspected: InspectedTower | null = null;
  private actionKind: TowerKind | AbilitySlot | null | undefined = undefined;
  private actionCost = NaN;
  private cursorText: string | null = null;
  private cursorInvalid = false;
  private cursorX = NaN;
  private cursorY = NaN;
  private touchHintText: string | null = null;
  private toastTimer = 0;
  private inspectorChangedAt = 0;
  private press: Press | null = null;
  private releaseBeforePress: Press | null = null;
  private lastRelease: Press | null = null;
  private lessonHtml = '';
  private markTaught = localStorage.getItem(MARK_LESSON_KEY) !== null;
  private lessonTimer = 0;
  private sellArmedAt = 0;
  private sellDisarmTimer = 0;
  private coaching = false;
  private coachTimer = 0;
  private coachStartedAt = 0;
  private notedWave = -1;
  private noteTimer = 0;

  constructor(actions: HudActions) {
    this.actions = actions;
    document.body.insertAdjacentHTML('afterbegin', ICON_SPRITE);
    setTouchUi(isTouchDevice() && !matchMedia('(hover: hover)').matches);
    phoneScreen.addEventListener('change', syncCompactUi);
    tabletScreen.addEventListener('change', syncCompactUi);
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'touch' || e.pointerType === 'mouse') setTouchUi(e.pointerType === 'touch');
        if (this.coaching && performance.now() - this.coachStartedAt > INTRO_MS) this.endCoaching();
      },
      { capture: true, passive: true },
    );
    window.addEventListener(
      'pointerdown',
      (e) => {
        this.releaseBeforePress = this.lastRelease;
        this.press = { at: performance.now(), x: e.clientX, y: e.clientY };
      },
      { capture: true, passive: true },
    );
    window.addEventListener('pointerup', (e) => (this.lastRelease = { at: performance.now(), x: e.clientX, y: e.clientY }), { capture: true, passive: true });
    this.speedCycle.addEventListener('click', () => actions.setSpeed(SPEEDS[(SPEEDS.indexOf(this.shownSpeed) + 1) % SPEEDS.length]));
    this.pauseToggle.addEventListener('click', () => actions.togglePause());
    byId('menu-toggle').addEventListener('click', () => actions.openMenu());
    byId('cancel-action').addEventListener('click', () => actions.cancel());
    this.startWave.addEventListener('click', () => actions.startWave());
    this.pause.addEventListener('click', () => actions.togglePause());
    this.sound.addEventListener('click', () => actions.toggleSound());
    for (const b of this.speedButtons) b.addEventListener('click', () => actions.setSpeed(Number(b.dataset.speed)));
    byId('ending-new-run').addEventListener('click', () => actions.newRun());
    byId('ending-to-title').addEventListener('click', () => actions.quitToTitle());
    byId('open-menu').addEventListener('click', () => actions.openMenu());
    byId('menu-resume').addEventListener('click', () => actions.closeMenu());
    byId('menu-quit').addEventListener('click', () => actions.quitToTitle());
    byId('menu-abandon').addEventListener('click', () => this.confirmAbandon());
    this.menuSound.addEventListener('click', () => actions.toggleSound());
    this.menuShake.addEventListener('click', () => {
      if (!reducedMotion.matches) actions.toggleShake();
    });
    this.menuAutoStart.addEventListener('click', () => actions.toggleAutoStart());
    for (const choice of this.graphicsChoices) choice.addEventListener('click', () => actions.setGraphics(choice.dataset.graphics as GraphicsMode));
    this.menuGraphics.addEventListener('keydown', (e) => this.onGraphicsKey(e));
    byId('continue-run').addEventListener('click', () => actions.continueRun());
    byId('new-run').addEventListener('click', () => actions.newRun());
    this.startLinked.addEventListener('click', () => this.confirmOverSaved(this.startLinked, () => actions.startLinked()));
    this.dailyMuster.addEventListener('click', () => this.confirmOverSaved(this.dailyMuster, () => actions.dailyMuster()));
    this.copyButton.addEventListener('click', () => void this.copySummary());
    this.inspector.addEventListener('click', (e) => this.onInspectorClick(e));
    this.endingRewards.addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-reward]');
      if (card) actions.takeFree(Number(card.dataset.reward));
    });
    this.endingShop.addEventListener('click', (e) => {
      const ware = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-shop]');
      if (ware) actions.buy(Number(ware.dataset.shop));
    });
    this.restock.addEventListener('click', () => actions.reroll());
    this.marchButton.addEventListener('click', () => actions.marchOn());
  }

  get titleOpen(): boolean {
    return !this.title.hidden;
  }

  get endingOpen(): boolean {
    return !this.ending.hidden;
  }

  get menuOpen(): boolean {
    return !this.menu.hidden;
  }

  showMenu(game: Game, run: RunState): void {
    this.menuExits.before(this.settings);
    this.menu.hidden = false;
    this.syncBackdrop();
    const wave = game.wavesStarted ? `wave ${game.wavesStarted} of ${game.totalWaves}` : 'before the first wave';
    const purse = run.crowns ? ` ${countCrowns(run.crowns)} saved for the market.` : '';
    this.menuDetail.textContent = `Battle ${run.battle + 1} of ${run.battles.length}: ${game.level.name}, ${wave}. ${countLives(game.lives)} left.${purse}`;
    const abandon = byId('menu-abandon');
    abandon.textContent = 'Abandon this run';
    delete abandon.dataset.armed;
    const notes = [...new Set([...(game.phase === 'wave' ? freshEnemies(game, game.wavesStarted - 1) : []), ...freshEnemies(game, game.wavesStarted)])];
    this.menuNotes.hidden = notes.length === 0;
    this.menuNotes.innerHTML = notes.length ? `<h3>New enemies</h3>${notes.map((k) => `<p>${token(k)}<span><strong>${ENEMIES[k].name}.</strong> ${this.enemyNoteText(k)}</span></p>`).join('')}` : '';
    this.menuCard.scrollTop = 0;
    focusEntry(byId('menu-resume'), this.menuCard);
  }

  private confirmAbandon(): void {
    const abandon = byId('menu-abandon');
    if (abandon.dataset.armed) {
      this.actions.abandonRun();
      return;
    }
    abandon.dataset.armed = 'true';
    abandon.textContent = `${tapOrClick()} again to give up this run`;
  }

  hideMenu(): void {
    if (this.menu.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    this.menu.hidden = true;
    this.syncBackdrop();
  }

  setBattle(game: Game, run: RunState): void {
    this.levelName.textContent = game.level.name;
    this.runProgress.textContent = `Battle ${run.battle + 1} of ${run.battles.length}`;
    this.resetCaches(game);
    this.buildArmory(game);
    this.buildAbilities(game);
    this.boons.hidden = this.menuBoons.hidden = run.boons.length === 0;
    const boonItems = summarizeBoons(run.boons)
      .map(
        ({ id, count }) =>
          `<li title="${BOONS[id].description}">${icon(boonIcon(BOONS[id]), 'boon__icon')}<strong>${BOONS[id].name}</strong>${count > 1 ? ` ×${count}` : ''}<span>${BOONS[id].description}</span></li>`,
      )
      .join('');
    this.boonList.innerHTML = boonItems;
    this.menuBoons.innerHTML = `<h3>Boons</h3><ul>${boonItems}</ul>`;
    this.help.classList.toggle('is-retired', run.battle !== 0);
    this.startCoaching(run.battle === 0 && run.status !== 'reward');
    if (run.status !== 'reward') this.playIntro(game, run);
  }

  private startCoaching(on: boolean): void {
    window.clearTimeout(this.coachTimer);
    this.coaching = on;
    this.coachStartedAt = performance.now();
    this.help.classList.toggle('is-coaching', on);
    if (on) this.coachTimer = window.setTimeout(() => this.endCoaching(), COACH_MS);
  }

  private endCoaching(): void {
    window.clearTimeout(this.coachTimer);
    this.coaching = false;
    this.help.classList.remove('is-coaching');
  }

  private resetCaches(game: Game): void {
    this.lastGame = game;
    this.rendered.clear();
    this.lastGold = null;
    this.shownGold = this.shownLives = this.shownWave = this.shownTotalWaves = NaN;
    this.councilPhase = null;
    this.inspected = null;
    this.costButtons = [];
    this.actionKind = undefined;
    this.actionCost = NaN;
    this.notedWave = -1;
    this.hideEnemyNote();
    this.clearLesson();
  }

  private syncEnemyNote(game: Game): void {
    const index = game.phase === 'planning' ? game.wavesStarted : game.phase === 'wave' ? game.wavesStarted - 1 : -1;
    if (index <= this.notedWave) return;
    let kind: EnemyKind | undefined;
    while (this.notedWave < index) {
      this.notedWave++;
      kind ??= freshEnemies(game, this.notedWave)[0];
    }
    if (!kind) return;
    this.enemyNote.innerHTML = `${token(kind)}<span><strong>New: ${ENEMIES[kind].name}.</strong> ${this.enemyNoteText(kind)}</span>`;
    this.enemyNote.classList.remove('is-lesson');
    this.enemyNote.hidden = false;
    window.clearTimeout(this.noteTimer);
    this.noteTimer = window.setTimeout(() => this.hideEnemyNote(), NOTE_MS);
  }

  private hideEnemyNote(): void {
    window.clearTimeout(this.noteTimer);
    this.enemyNote.hidden = true;
  }

  markUsed(): void {
    if (this.markTaught) return;
    this.markTaught = true;
    localStorage.setItem(MARK_LESSON_KEY, 'seen');
  }

  private enemyNoteText(kind: EnemyKind): string {
    if (kind !== 'knight' || this.markTaught) return ENEMY_NOTES[kind] ?? '';
    const how = isTouchUi() ? 'tap the crown shield, then the knight' : `press ${MARK_KEY}, then click it`;
    return `${ENEMY_NOTES[kind]} Mark it: ${how}. Every tower in reach shoots it first.`;
  }

  private renderNewEnemyNotes(game: Game): string {
    return freshEnemies(game, game.wavesStarted).map((k) => `<p>${token(k)}<span><strong>New: ${ENEMIES[k].name}.</strong> ${this.enemyNoteText(k)}</span></p>`).join('');
  }

  lesson(kind: EnemyKind, title: string, text: string): void {
    const body = `${token(kind)}<span><strong>${title}</strong> ${text}</span>`;
    this.lessonHtml = `<p class="lesson">${body}</p>`;
    this.councilPhase = null;
    this.enemyNote.innerHTML = body;
    this.enemyNote.classList.add('is-lesson');
    this.enemyNote.hidden = false;
    window.clearTimeout(this.noteTimer);
    this.noteTimer = window.setTimeout(() => this.hideEnemyNote(), NOTE_MS);
    window.clearTimeout(this.lessonTimer);
    this.lessonTimer = window.setTimeout(() => this.clearLesson(), LESSON_MS);
    this.announce(`${title} ${text}`);
  }

  private clearLesson(): void {
    window.clearTimeout(this.lessonTimer);
    if (!this.lessonHtml) return;
    this.lessonHtml = '';
    this.councilPhase = null;
  }

  private playIntro(game: Game, run: RunState): void {
    const count = `Battle ${run.battle + 1} of ${run.battles.length}`;
    this.introCount.textContent = count;
    this.introName.textContent = game.level.name;
    this.restartAnimation(this.curtain, 'is-playing');
    this.restartAnimation(this.battleIntro, 'is-playing');
    this.announce(`${count}: ${game.level.name}`);
  }

  update(game: Game, state: HudState): void {
    if (game !== this.lastGame) this.resetCaches(game);
    this.pulseGold(game.gold);
    if (game.gold !== this.shownGold) {
      this.shownGold = game.gold;
      this.gold.textContent = String(game.gold);
    }
    if (game.lives !== this.shownLives) {
      this.shownLives = game.lives;
      this.lives.textContent = String(game.lives);
      this.livesStat.classList.toggle('is-low', game.lives <= LOW_LIVES);
    }
    this.app.classList.toggle('is-paused', state.paused && this.menu.hidden && this.ending.hidden && this.title.hidden && !game.over);
    if (game.wavesStarted >= 2) this.help.classList.add('is-retired');
    if (this.coaching && game.towers.length) this.endCoaching();
    if (game.wavesStarted !== this.shownWave) {
      this.shownWave = game.wavesStarted;
      this.wave.textContent = String(game.wavesStarted);
    }
    if (game.totalWaves !== this.shownTotalWaves) {
      this.shownTotalWaves = game.totalWaves;
      this.waveTotal.innerHTML = `<span class="wave-of">of </span><span class="wave-slash">/</span>${game.totalWaves}`;
    }
    this.updateCouncil(game, state);
    this.updateArmory(game, state);
    this.updateAbilities(game, state);
    this.updateInspector(game, state);
    this.updateActionBar(game, state);
  }

  private pulseGold(gold: number): void {
    const last = this.lastGold;
    this.lastGold = gold;
    if (last === null || gold === last) return;
    if (gold < last) {
      this.gold.animate([{ color: '#aab5cd' }, { color: '#e2b33c' }], { duration: 220, easing: 'ease-out' });
      return;
    }
    const now = performance.now();
    if (now - this.lastGoldPulse < GOLD_PULSE_GAP_MS) return;
    this.lastGoldPulse = now;
    if (reducedMotion.matches) {
      this.gold.animate([{ color: '#fbe7b0' }, { color: '#e2b33c' }], { duration: 300, easing: 'ease-out' });
      return;
    }
    const peak: Keyframe = { transform: 'scale(1.12)' };
    if (gold - last >= GOLD_BONUS_GLOW) peak.textShadow = '0 0 14px rgba(226, 179, 60, 0.85)';
    this.gold.animate([peak, { transform: 'none' }], { duration: 240, easing: 'ease-out' });
  }

  banner(title: string, sub: string, tone: BannerTone): void {
    this.waveBannerTitle.textContent = title;
    this.waveBannerSub.textContent = sub;
    this.waveBanner.className = `wave-banner wave-banner--${tone}`;
    this.battleIntro.classList.remove('is-playing');
    this.restartAnimation(this.waveBanner, 'is-playing');
    this.announce(sub ? `${title}. ${sub}` : title);
  }

  private announce(message: string): void {
    this.announcer.textContent = message;
  }

  damageFlash(livesLost: number): void {
    this.damageOverlay.style.setProperty('--hit', Math.min(1, 0.35 + 0.15 * livesLost).toFixed(2));
    this.restartAnimation(this.damageOverlay, 'is-active');
  }

  setFallen(fallen: boolean): void {
    this.app.classList.toggle('is-fallen', fallen);
  }

  setCursorHint(text: string | null, clientX = 0, clientY = 0, invalid = false): void {
    if (text !== this.cursorText) {
      this.cursorText = text;
      this.cursorHint.hidden = text === null;
      this.cursorHint.textContent = text ?? '';
    }
    if (invalid !== this.cursorInvalid) {
      this.cursorInvalid = invalid;
      this.cursorHint.classList.toggle('is-invalid', invalid);
    }
    if (text === null || (clientX === this.cursorX && clientY === this.cursorY)) return;
    this.cursorX = clientX;
    this.cursorY = clientY;
    this.cursorHint.style.transform = `translate(${clientX + 16}px, ${clientY + 18}px)`;
  }

  setTouchHint(text: string | null): void {
    if (text === this.touchHintText) return;
    this.touchHintText = text;
    this.touchHint.hidden = text === null;
    this.actionBar.classList.toggle('has-hint', text !== null);
    if (text === null) return;
    this.touchHint.textContent = text;
    this.restartAnimation(this.touchHint, 'is-new');
  }

  toast(message: string, tone: 'info' | 'warning' | 'success' = 'info'): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.toggle('toast--warning', tone === 'warning');
    this.toastEl.classList.toggle('toast--success', tone === 'success');
    this.toastEl.classList.add('is-visible');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('is-visible'), 2400);
  }

  livesLost(): void {
    this.restartAnimation(this.livesStat, 'is-hit');
  }

  frostFlash(): void {
    this.restartAnimation(this.frostOverlay, 'is-active');
  }

  showEnding(game: Game, run: RunState, summary: string, daily: boolean): void {
    this.ending.hidden = false;
    this.built = game.towers.map(({ kind, branch, tier }) => ({ kind, branch, tier }));
    this.showSeed(run.seed, summary, daily);
    this.syncBackdrop();
    const place = game.level.name;
    const lost = run.status === 'lost';
    const reward = run.status === 'reward';
    this.ending.classList.toggle('is-defeat', lost);
    this.ending.classList.toggle('is-victory', run.status === 'won');
    this.ending.classList.toggle('is-reward', reward);
    let title: string;
    let detail: string;
    if (reward) {
      title = `${place} stands`;
      detail = '';
    } else if (run.status === 'won') {
      title = 'The kingdom stands';
      detail = `You held all ${run.battles.length} battles with ${countLives(run.lives)} to spare.`;
    } else {
      title = `${place} has fallen`;
      detail = `The run ends at battle ${run.battle + 1} of ${run.battles.length}, during wave ${game.wavesStarted} of ${game.totalWaves}. ${describeLosses(game)}`.trim();
    }
    this.endingTitle.textContent = title;
    this.endingDetail.textContent = detail;
    this.endingTrack.innerHTML = renderTrack(run);
    this.endingEarnings.hidden = !reward || !run.earned;
    this.endingEarnings.innerHTML = reward && run.earned ? renderEarnings(run.earned, run.carried) : '';
    this.endingFree.hidden = this.endingMarket.hidden = this.endingMarch.hidden = !reward;
    this.endingStatus.textContent = '';
    this.endingRewards.classList.add('is-arriving');
    this.endingShop.classList.add('is-arriving');
    if (reward) this.renderMarket(run);
    else this.endingRewards.innerHTML = this.endingShop.innerHTML = '';
    this.endingSummary.innerHTML = renderSummary(game);
    this.endingReport.open = !reward;
    this.endingReport.hidden = game.wavesStarted === 0;
    this.endingActions.hidden = reward;
    this.endingCard.scrollTop = 0;
    if (!reward) {
      byId('ending-new-run').focus({ preventScroll: true });
      return;
    }
    this.endingCard.tabIndex = -1;
    this.endingCard.focus({ preventScroll: true });
  }

  updateReward(run: RunState, message: string): void {
    const focused = document.activeElement as HTMLElement | null;
    const key = focused?.dataset.shop !== undefined ? `[data-shop="${focused.dataset.shop}"]` : focused?.dataset.reward !== undefined ? `[data-reward="${focused.dataset.reward}"]` : null;
    const before = Number(this.purseCount.textContent);
    this.endingRewards.classList.remove('is-arriving');
    this.endingShop.classList.toggle('is-arriving', message.startsWith('Restocked'));
    const { lives, freeTaken } = this.shownReward;
    this.renderMarket(run);
    if (run.crowns !== before) this.pulsePurse();
    const livesShown = this.endingDetail.querySelector<HTMLElement>('.ending__lives');
    if (livesShown && run.lives > lives) this.restartAnimation(livesShown, 'is-gained');
    const target = key ? this.endingCard.querySelector<HTMLElement>(key) : null;
    if (target) target.focus({ preventScroll: true });
    if (!freeTaken && run.freeTaken) this.revealMarket();
    this.endingStatus.textContent = `${message} ${countCrowns(run.crowns)} left.`;
  }

  denyPurchase(index: number | null, message: string): void {
    const price = index === null ? null : this.endingShop.querySelector<HTMLElement>(`[data-shop="${index}"] .ware__price`);
    if (price) this.restartAnimation(price, 'is-denied');
    this.endingStatus.textContent = message;
  }

  private revealMarket(): void {
    const card = this.endingCard.getBoundingClientRect();
    const market = this.endingMarket.getBoundingClientRect();
    const visibleBottom = card.bottom - this.endingMarch.offsetHeight;
    if (market.bottom <= visibleBottom) return;
    const top = this.endingCard.scrollTop + market.top - card.top - 8;
    this.endingCard.scrollTo({ top, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  }

  denyRestock(message: string): void {
    this.restartAnimation(this.restock, 'is-denied');
    this.endingStatus.textContent = message;
  }

  private renderMarket(run: RunState): void {
    const taken = run.freeChoice;
    this.endingRewards.classList.toggle('is-taken', run.freeTaken);
    const preview = (reward: Reward) => previewReward(reward, run, this.built, PREVIEW_LINES);
    this.endingRewards.innerHTML = run.offer.map((reward, i) => renderReward(reward, i, run.freeTaken, i === taken, preview(reward))).join('');
    this.shownReward = { lives: run.lives, freeTaken: run.freeTaken };
    this.endingDetail.innerHTML = rewardDetail(run);
    this.freeNote.textContent = run.freeTaken ? '' : 'Choose one';
    this.receipt.hidden = run.bought.length === 0;
    this.receipt.textContent = `Bought here: ${run.bought.map((r) => describeReward(r).name).join(', ')}`;
    this.endingShop.innerHTML = run.shop.map((item, i) => renderWare(item, i, run, item.sold ? [] : preview(item.reward))).join('');
    this.purseCount.textContent = String(run.crowns);
    this.purseUnit.textContent = run.crowns === 1 ? 'Crown' : 'Crowns';
    const cost = rerollCost(run);
    const affordable = canReroll(run);
    this.restock.innerHTML = `Restock market <span class="restock__cost">${icon('crown', 'restock__icon')}${cost}<span class="visually-hidden"> ${cost === 1 ? 'Crown' : 'Crowns'}</span></span>`;
    this.restock.setAttribute('aria-disabled', String(!affordable));
    this.restock.title = affordable ? 'Replace every ware in the market' : `You need ${cost - run.crowns} more`;
    const next = LEVELS.find((l) => l.id === run.battles[run.battle + 1])?.name ?? 'the next battle';
    this.marchLabel.textContent = `March to ${next}`;
    this.marchButton.disabled = !run.freeTaken;
    this.marchNote.textContent = run.freeTaken ? (run.crowns ? `Your ${countCrowns(run.crowns)} ${run.crowns === 1 ? 'travels' : 'travel'} with you.` : 'Ready when you are.') : 'Take your free reward first.';
  }

  private pulsePurse(): void {
    if (reducedMotion.matches) {
      this.purseCount.animate([{ color: '#fbe7b0' }, { color: '#e2b33c' }], { duration: 300, easing: 'ease-out' });
      return;
    }
    this.purseCount.animate([{ transform: 'scale(1.18)' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
  }

  hideEnding(): void {
    this.ending.hidden = true;
    this.syncBackdrop();
  }

  showTitle(run: RunState | null, records: RunRecords, seeds: TitleSeeds): void {
    this.titleSettings.append(this.settings);
    this.title.hidden = false;
    this.app.classList.add('is-title');
    this.app.classList.remove('is-paused');
    this.titleRun = run;
    const linked = seeds.linked;
    const continueRun = byId('continue-run');
    continueRun.hidden = !run;
    continueRun.className = `button ${linked === null ? 'button--primary' : 'button--quiet'}`;
    continueRun.textContent = linked === null ? 'Continue run' : 'Continue your saved run';
    const newRun = byId('new-run');
    newRun.hidden = linked !== null;
    newRun.textContent = run ? 'Abandon it and start a new run' : 'Start a new run';
    newRun.className = `button ${run ? 'button--quiet' : 'button--primary'}`;
    this.startLinked.hidden = linked === null;
    this.startLinked.textContent = 'Start this run';
    delete this.startLinked.dataset.armed;
    const shared = linked === null ? '' : `<div class="run-card run-card--shared"><p>${describeLinkedRun(linked, seeds.daily)}${run ? ' Starting it ends your saved run.' : ''}</p></div>`;
    const unknown =
      seeds.unknown === null
        ? ''
        : `<div class="run-card"><p>That run link (<span class="seed__words">${escapeHtml(seeds.unknown)}</span>) isn’t a seed we know. Start a new run, or play today’s muster.</p></div>`;
    const saved = !run ? '' : linked === null ? `<div class="run-card"><p>${describeSavedRun(run)}</p>${renderTrack(run)}</div>` : `<div class="run-card"><p>${describeSavedRunBriefly(run)}</p></div>`;
    byId('run-summary').innerHTML = unknown + shared + saved;
    this.daily.hidden = linked !== null;
    this.showMuster(run, records, seeds.daily);
    byId('records').textContent = describeRecords(records);
    (linked !== null ? this.startLinked : run ? continueRun : newRun).focus({ preventScroll: true });
  }

  private showMuster(run: RunState | null, records: RunRecords, daily: number): void {
    const marching = run?.seed === daily;
    this.dailyMuster.hidden = marching;
    this.dailyMuster.innerHTML = `Play today’s muster: <span class="seed__words">${seedName(daily)}</span>`;
    delete this.dailyMuster.dataset.armed;
    const today = records.daily?.day === dayKey() ? records.daily : undefined;
    const result = today ? (today.won ? ' You held it today.' : ` Today you reached battle ${today.reached} of ${RUN_LENGTH}.`) : '';
    this.musterNote.textContent = marching ? `Your saved run is today’s muster, ${seedName(daily)}.` : `The same five battles for everyone; a new muster at ${nextMusterTime()}.${result}`;
  }

  private confirmOverSaved(button: HTMLButtonElement, start: () => void): void {
    if (!this.titleRun || button.dataset.armed) {
      start();
      return;
    }
    button.dataset.armed = 'true';
    button.textContent = `${tapOrClick()} again to abandon your saved run`;
    this.titleStatus.textContent = `${tapOrClick()} again to abandon your saved run.`;
  }

  private showSeed(seed: number, summary: string, daily: boolean): void {
    this.summaryText = summary;
    this.seedLabel.textContent = daily ? 'Daily muster' : 'Seed';
    this.seedWords.textContent = seedName(seed);
    this.summaryFallback.hidden = true;
    window.clearTimeout(this.copiedTimer);
    this.copyButton.textContent = 'Copy summary';
  }

  private async copySummary(): Promise<void> {
    const text = this.summaryText;
    const copied = await copyText(text);
    this.copyButton.focus({ preventScroll: true });
    if (!copied) {
      this.summaryFallback.textContent = text;
      this.summaryFallback.hidden = false;
      this.summaryFallback.focus({ preventScroll: true });
      const range = document.createRange();
      range.selectNodeContents(this.summaryFallback);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
      this.endingStatus.textContent = 'This browser blocked copying. The summary is shown and selected so you can copy it.';
      return;
    }
    this.copyButton.textContent = 'Copied';
    this.endingStatus.textContent = `Summary copied: ${text}`;
    window.clearTimeout(this.copiedTimer);
    this.copiedTimer = window.setTimeout(() => (this.copyButton.textContent = 'Copy summary'), COPIED_MS);
  }

  hideTitle(): void {
    this.title.hidden = true;
    this.app.classList.remove('is-title');
  }

  private syncBackdrop(): void {
    const covered = !this.menu.hidden || !this.ending.hidden;
    for (const el of this.backdrop) el.inert = covered;
  }

  private restartAnimation(el: HTMLElement, className: string): void {
    el.classList.remove(className);
    void el.offsetWidth;
    el.classList.add(className);
  }

  private setHtml(key: string, el: HTMLElement, html: string): boolean {
    if (this.rendered.get(key) === html) return false;
    this.rendered.set(key, html);
    el.innerHTML = html;
    return true;
  }

  private updateCouncil(game: Game, state: HudState): void {
    const countdown = state.autoStartLeft === null ? null : Math.max(1, Math.ceil(state.autoStartLeft));
    if (game.phase !== this.councilPhase || game.wavesStarted !== this.councilWaves || game.outstandingEnemies !== this.councilEnemies || countdown !== this.shownCountdown) {
      this.councilPhase = game.phase;
      this.councilWaves = game.wavesStarted;
      this.councilEnemies = game.outstandingEnemies;
      this.shownCountdown = countdown;
      this.renderCouncil(game, countdown);
    }
    if (state.paused !== this.shownPaused) {
      this.shownPaused = state.paused;
      this.pauseLabel.textContent = state.paused ? 'Resume' : 'Pause';
      this.pause.setAttribute('aria-pressed', String(state.paused));
      this.pauseToggle.setAttribute('aria-pressed', String(state.paused));
      this.pauseToggle.setAttribute('aria-label', state.paused ? 'Resume' : 'Pause');
      this.pauseToggle.innerHTML = icon(state.paused ? 'play' : 'pause');
    }
    if (state.speed !== this.shownSpeed) {
      this.shownSpeed = state.speed;
      for (const b of this.speedButtons) b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === state.speed));
      this.speedCycle.textContent = speedLabel(state.speed);
      this.speedCycle.setAttribute('aria-label', `Game speed ${state.speed}×`);
      this.speedCycle.classList.toggle('is-fast', state.speed !== 1);
    }
    this.syncSettings(state);
  }

  syncSettings(state: HudState): void {
    if (state.muted !== this.shownMuted) {
      this.shownMuted = state.muted;
      this.sound.innerHTML = `${state.muted ? 'Sound off' : 'Sound on'} <kbd>M</kbd>`;
      this.sound.setAttribute('aria-pressed', String(!state.muted));
      showSetting(this.menuSound, !state.muted);
    }
    const shake = reducedMotion.matches ? 'reduced' : state.shake ? 'on' : 'off';
    if (shake !== this.shownShake) {
      this.shownShake = shake;
      showSetting(this.menuShake, shake === 'on');
      this.menuShakeNote.hidden = shake !== 'reduced';
      if (shake === 'reduced') {
        this.menuShake.setAttribute('aria-disabled', 'true');
        this.menuShake.setAttribute('aria-describedby', this.menuShakeNote.id);
      } else {
        this.menuShake.removeAttribute('aria-disabled');
        this.menuShake.removeAttribute('aria-describedby');
      }
    }
    if (state.autoStart !== this.shownAutoStart) {
      this.shownAutoStart = state.autoStart;
      showSetting(this.menuAutoStart, state.autoStart);
    }
    const graphics = `${state.graphics}:${state.graphicsLowered}`;
    if (graphics !== this.shownGraphics) {
      this.shownGraphics = graphics;
      for (const choice of this.graphicsChoices) {
        const checked = choice.dataset.graphics === state.graphics;
        choice.setAttribute('aria-checked', String(checked));
        choice.tabIndex = checked ? 0 : -1;
      }
      const lowered = state.graphics === 'auto' && state.graphicsLowered;
      this.menuGraphicsNote.hidden = !lowered;
      if (lowered) this.menuGraphics.setAttribute('aria-describedby', this.menuGraphicsNote.id);
      else this.menuGraphics.removeAttribute('aria-describedby');
    }
  }

  private onGraphicsKey(e: KeyboardEvent): void {
    const step = GRAPHICS_KEY_STEPS[e.key];
    if (step === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    const choices = this.graphicsChoices;
    const from = choices.findIndex((c) => c.getAttribute('aria-checked') === 'true');
    const target = choices[(from + step + choices.length) % choices.length];
    target.focus();
    this.actions.setGraphics(target.dataset.graphics as GraphicsMode);
  }

  private renderCouncil(game: Game, countdown: number | null): void {
    const next = game.nextWave;
    const nextNumber = game.wavesStarted + 1;
    const active = game.activeWaves;
    let heading: string;
    const fighting = game.phase === 'wave' && active.length > 0;
    this.waveLeft.textContent = fighting ? `${game.outstandingEnemies} left` : '';
    if (fighting) {
      const label = active.length === 1 ? `Wave ${active[0]}` : `Waves ${active[0]} to ${active[active.length - 1]}`;
      heading = `${label}: ${game.outstandingEnemies} ${game.outstandingEnemies === 1 ? 'enemy' : 'enemies'} left`;
    } else if (game.wavesStarted === 0) {
      heading = 'The first wave gathers';
    } else if (next) {
      heading = `Wave ${nextNumber} gathers`;
    } else {
      heading = 'No more waves';
    }
    this.waveHeading.textContent = heading;

    const preview = next
      ? summarizeWave(next.map((g) => ({ kind: g.enemy, count: g.count })))
          .map(({ kind, count }) => {
            const name = ENEMIES[kind].name;
            return `<li>${token(kind)}<span><strong>${count}</strong><span class="muster__name"> ${count === 1 ? name : plural(name)}</span></span></li>`;
          })
          .join('')
      : '';
    const previewLabel = game.phase === 'wave' && next ? `<li class="muster__next"><span>Next<span class="muster__up"> up:</span></span></li>` : '';
    this.setHtml('wave-preview', this.wavePreview, previewLabel + preview);
    this.setHtml('wave-notes', this.waveNotes, this.lessonHtml + (next ? this.renderNewEnemyNotes(game) : ''));
    this.setHtml('herald', this.herald, renderHerald(game));
    this.syncEnemyNote(game);

    this.startWave.disabled = !game.canStartWave;
    this.waveCall.classList.toggle('is-idle', !game.canStartWave);
    this.startWave.classList.toggle('button--early', game.phase === 'wave' && !!next);
    let label: string;
    if (!next) label = game.over ? 'Battle over' : 'Last wave on the road';
    else if (game.phase === 'wave')
      label = `<span class="call__long">Call wave ${nextNumber} early, +${game.earlyCallBonus}g<span class="call__stack">${game.outstandingEnemies} left in ${active.length > 1 ? `waves ${active[0]} to ${active[active.length - 1]}` : `wave ${active[0] ?? game.wavesStarted}`}</span></span><span class="call__short">Wave ${nextNumber} early <span class="call__bonus">+${game.earlyCallBonus}g</span></span>`;
    else if (countdown !== null)
      label = `<span class="call__long">Wave ${nextNumber} marches in ${countdown}s<span class="call__stack">Pause to hold it, or start it now</span></span><span class="call__short">Wave ${nextNumber} in ${countdown}s</span>`;
    else label = `Start wave ${nextNumber}`;
    this.startWaveLabel.innerHTML = label;
  }

  private buildArmory(game: Game): void {
    this.app.style.setProperty('--tiles', String(game.loadout.towers.length));
    this.armory.replaceChildren();
    this.forgeButtons.clear();
    game.loadout.towers.forEach((kind, i) => {
      const spec = TOWERS[kind];
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'forge';
      button.setAttribute('aria-pressed', 'false');
      button.innerHTML = `<kbd>${i + 1}</kbd>${icon(kind, 'forge__icon')}<span class="forge__name">${spec.name}</span><span class="forge__cost">${game.costOf(kind)}g</span><span class="forge__desc">${spec.description}</span>`;
      button.addEventListener('click', () => this.actions.selectBuild(kind));
      this.armory.appendChild(button);
      this.forgeButtons.set(kind, {
        button,
        cost: button.querySelector('.forge__cost')!,
        shownCost: NaN,
        afford: NaN,
        shortfall: NaN,
        pressed: null,
        disabled: null,
        affordable: null,
      });
    });
  }

  private buildAbilities(game: Game): void {
    this.abilityBar.replaceChildren();
    this.abilityButtons.clear();
    for (const kind of game.loadout.abilities) {
      const spec = game.abilitySpec(kind);
      this.addAbilityButton(kind, ABILITY_KEYS[kind], kind, spec.name, spec.description, () => this.actions.selectAbility(kind));
    }
    const mark = this.addAbilityButton('mark', MARK_KEY, 'mark', MARK_NAME, `${MARK_DESCRIPTION} Recovers in ${game.markCooldown} seconds.`, () => this.actions.selectMark());
    mark.classList.add('ability--mark');
  }

  private addAbilityButton(slot: AbilitySlot, key: string, glyph: IconName, name: string, description: string, onClick: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ability';
    button.title = description;
    button.setAttribute('aria-pressed', 'false');
    button.innerHTML = `<span class="ability__fill"></span><kbd>${key}</kbd><span class="ability__name">${icon(glyph)}<span class="ability__label">${name}</span></span><span class="ability__time"></span>`;
    button.addEventListener('click', onClick);
    this.abilityBar.appendChild(button);
    this.abilityButtons.set(slot, {
      button,
      fill: button.querySelector('.ability__fill')!,
      time: button.querySelector('.ability__time')!,
      charge: NaN,
      status: '',
      ready: null,
      pressed: null,
    });
    return button;
  }

  private updateArmory(game: Game, state: HudState): void {
    for (const [kind, forge] of this.forgeButtons) {
      const cost = game.costOf(kind);
      const affordable = game.gold >= cost;
      if (cost !== forge.shownCost) {
        forge.shownCost = cost;
        forge.cost.textContent = cost === 0 ? 'Free' : `${cost}g`;
      }
      const disabled = !affordable || game.over;
      if (disabled !== forge.disabled) {
        forge.disabled = disabled;
        forge.button.disabled = disabled;
      }
      const pressed = state.buildKind === kind;
      if (pressed !== forge.pressed) {
        forge.pressed = pressed;
        forge.button.setAttribute('aria-pressed', String(pressed));
      }
      const shortfall = Math.max(0, cost - game.gold);
      if (shortfall !== forge.shortfall) {
        forge.shortfall = shortfall;
        forge.button.title = shortfall ? `You need ${shortfall} more gold` : '';
      }
      const afford = affordFraction(game.gold, cost);
      if (afford !== forge.afford) {
        forge.afford = afford;
        forge.button.style.setProperty('--afford', String(afford / 100));
      }
      if (forge.affordable === false && affordable) this.restartAnimation(forge.button, 'is-fresh');
      forge.affordable = affordable;
    }
  }

  private updateAbilities(game: Game, state: HudState): void {
    for (const [slot, ability] of this.abilityButtons) {
      const mark = slot === 'mark';
      const left = mark ? game.markCooldownLeft : game.abilityCooldowns[slot];
      const ready = mark ? game.markReady : game.abilityReady(slot);
      const cooldown = mark ? game.markCooldown : game.abilitySpec(slot).cooldown;
      if (ready !== ability.ready) {
        if (ability.ready === false && ready) this.restartAnimation(ability.button, 'just-ready');
        ability.ready = ready;
        ability.button.disabled = !ready;
        ability.button.classList.toggle('is-ready', ready);
      }
      const pressed = mark ? state.marking : state.abilityKind === slot;
      if (pressed !== ability.pressed) {
        ability.pressed = pressed;
        ability.button.setAttribute('aria-pressed', String(pressed));
      }
      const charge = ready ? 1000 : Math.floor((1 - left / cooldown) * 1000);
      if (charge !== ability.charge) {
        ability.charge = charge;
        const value = String(charge / 1000);
        ability.fill.style.transform = `scaleX(${value})`;
        ability.button.style.setProperty('--charge', value);
      }
      const seconds = Math.ceil(left);
      const status = ready ? (pressed ? (isTouchUi() ? 'Choosing' : 'Esc to cancel') : 'Ready') : seconds > 0 ? `${seconds}s` : '';
      if (status !== ability.status) {
        ability.status = status;
        ability.time.textContent = status;
      }
    }
  }

  private updateInspector(game: Game, state: HudState): void {
    const tower = state.selectedTowerId === null ? undefined : game.findTower(state.selectedTowerId);
    if (this.inspector.hidden !== !tower) {
      this.inspector.hidden = !tower;
      this.dock.classList.toggle('is-inspecting', !!tower);
      this.app.classList.toggle('is-inspecting', !!tower);
    }
    if (!tower) {
      this.inspected = null;
      this.costButtons = [];
      this.rendered.delete('inspector');
      return;
    }
    if (!isUnchanged(this.inspected, tower)) {
      if (this.inspected?.tower !== tower) this.rendered.delete('inspector');
      this.inspected = { tower, stats: tower.stats, buff: tower.buff, tier: tower.tier, branch: tower.branch, mode: tower.targetMode, invested: tower.invested };
      if (this.setHtml('inspector', this.inspector, renderInspector(game, tower))) {
        this.inspectorChangedAt = performance.now();
        this.sellArmedAt = 0;
        this.costButtons = [...this.inspector.querySelectorAll<HTMLButtonElement>('[data-cost]')].map((button) => ({
          button,
          cost: Number(button.dataset.cost),
          afford: NaN,
          shortfall: NaN,
        }));
      }
    }
    for (const entry of this.costButtons) {
      const shortfall = Math.max(0, entry.cost - game.gold);
      if (shortfall !== entry.shortfall) {
        entry.shortfall = shortfall;
        entry.button.disabled = shortfall > 0;
        entry.button.title = shortfall ? `You need ${shortfall} more gold` : '';
      }
      const afford = affordFraction(game.gold, entry.cost);
      if (afford !== entry.afford) {
        entry.afford = afford;
        entry.button.style.setProperty('--afford', String(afford / 100));
      }
    }
  }

  private updateActionBar(game: Game, state: HudState): void {
    const kind = state.buildKind ?? state.abilityKind ?? (state.marking ? 'mark' : null);
    const cost = state.buildKind ? game.costOf(state.buildKind) : NaN;
    if (kind === this.actionKind && Object.is(cost, this.actionCost)) return;
    this.actionKind = kind;
    this.actionCost = cost;
    this.actionBar.hidden = kind === null;
    this.dock.classList.toggle('is-acting', kind !== null);
    this.app.classList.toggle('is-acting', kind !== null);
    if (state.buildKind) {
      const spec = TOWERS[state.buildKind];
      this.setHtml('action-info', this.actionInfo, renderActionInfo(state.buildKind, spec.name, spec.description, cost));
    } else if (state.abilityKind) {
      const spec = game.abilitySpec(state.abilityKind);
      this.setHtml('action-info', this.actionInfo, renderActionInfo(state.abilityKind, spec.name, spec.description));
    } else if (state.marking) {
      this.setHtml('action-info', this.actionInfo, renderActionInfo('mark', MARK_NAME, MARK_DESCRIPTION));
    }
  }

  private onSellClick(button: HTMLElement): void {
    const now = performance.now();
    if (!this.sellArmedAt) {
      this.sellArmedAt = now;
      const label = button.innerHTML;
      button.innerHTML = `<span class="sell__long">${tapOrClick()} again to ${button.dataset.confirm}</span><span class="sell__short">${tapOrClick()} to confirm</span>`;
      button.classList.add('is-armed');
      window.clearTimeout(this.sellDisarmTimer);
      this.sellDisarmTimer = window.setTimeout(() => {
        this.sellArmedAt = 0;
        button.innerHTML = label;
        button.classList.remove('is-armed');
      }, SELL_CONFIRM_WINDOW_MS);
      return;
    }
    if (now - this.sellArmedAt < SELL_CONFIRM_DELAY_MS) return;
    window.clearTimeout(this.sellDisarmTimer);
    this.sellArmedAt = 0;
    this.actions.sell();
  }

  private pressMeantForOldLayout(e: MouseEvent): boolean {
    const press = this.press;
    if (e.detail === 0 || !press) return false;
    if (press.at < this.inspectorChangedAt) return true;
    const release = this.releaseBeforePress;
    if (!release || this.inspectorChangedAt < release.at) return false;
    return press.at - release.at < DOUBLE_PRESS_MS && Math.hypot(press.x - release.x, press.y - release.y) < DOUBLE_PRESS_PX;
  }

  private onInspectorClick(e: MouseEvent): void {
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (!target || (target as HTMLButtonElement).disabled) return;
    const keepsPlace = target.dataset.action === 'close' || target.classList.contains('target-cycle');
    if (!keepsPlace && this.pressMeantForOldLayout(e)) return;
    switch (target.dataset.action) {
      case 'upgrade':
        this.actions.upgrade(Number(target.dataset.branch));
        break;
      case 'target':
        this.actions.setTargetMode(target.dataset.mode as TargetMode);
        break;
      case 'sell':
        this.onSellClick(target);
        break;
      case 'close':
        this.actions.deselect();
        break;
    }
  }
}

function isUnchanged(seen: InspectedTower | null, tower: Tower): boolean {
  return (
    !!seen &&
    seen.tower === tower &&
    seen.stats === tower.stats &&
    seen.buff === tower.buff &&
    seen.tier === tower.tier &&
    seen.branch === tower.branch &&
    seen.mode === tower.targetMode &&
    seen.invested === tower.invested
  );
}

function affordFraction(gold: number, cost: number): number {
  return cost ? Math.min(100, Math.floor((gold * 100) / cost)) : 100;
}

const GRAPHICS_KEY_STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

function showSetting(button: HTMLElement, on: boolean): void {
  button.setAttribute('aria-pressed', String(on));
  button.querySelector('.setting__state')!.textContent = on ? 'On' : 'Off';
}

function countCrowns(n: number): string {
  return `${n} ${n === 1 ? 'Crown' : 'Crowns'}`;
}

function countLives(n: number): string {
  return `${n} ${n === 1 ? 'life' : 'lives'}`;
}

function token(kind: EnemyKind): string {
  return `<span class="token token--${kind}">${icon(kind)}</span>`;
}

function renderActionInfo(iconName: IconName, name: string, description: string, cost?: number): string {
  const price = cost === undefined ? '' : `<span class="action-bar__cost">${cost === 0 ? 'Free' : `${cost}g`}</span>`;
  return `${icon(iconName, 'action-bar__icon')}<span class="action-bar__name">${name}${price}</span><span class="action-bar__desc">${description}</span>`;
}

function renderRewardBody(reward: Reward, preview: string[]): string {
  const info = describeReward(reward);
  const lines = preview.length ? `<span class="reward__preview">${preview.map((line) => `<span>${line}</span>`).join('')}</span>` : '';
  return `${icon(rewardIcon(reward), 'reward__glyph')}
    <span class="reward__head"><span class="reward__name">${info.name}</span> <span class="reward__kind">${rewardKind(reward)}</span></span>
    <span class="reward__desc">${emphasize(info.description)}</span>
    ${lines}`;
}

function renderReward(reward: Reward, i: number, closed: boolean, taken: boolean, preview: string[]): string {
  const state = taken ? ' is-chosen' : closed ? ' is-passed' : '';
  const marker = taken ? '<span class="reward__mark">Taken</span>' : closed ? '' : `<kbd>${i + 1}</kbd>`;
  return `<button type="button" class="reward reward--${reward.type}${state}" data-reward="${i}"${closed ? ' aria-disabled="true"' : ''}>
    ${renderRewardBody(reward, closed ? [] : preview)}
    ${marker}
  </button>`;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.readOnly = true;
    area.className = 'visually-hidden';
    document.body.append(area);
    area.select();
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
    area.remove();
    return copied;
  }
}

function renderWare(item: ShopItem, i: number, run: RunState, preview: string[]): string {
  const affordable = canBuy(run, i);
  const short = item.price - run.crowns;
  const state = item.sold ? 'is-sold' : affordable ? '' : 'is-short';
  const note = item.sold ? 'Bought' : affordable ? 'Buy' : `Need ${short} more`;
  return `<button type="button" class="reward ware reward--${item.reward.type} ${state}" data-shop="${i}"${affordable ? '' : ' aria-disabled="true"'}>
    ${renderRewardBody(item.reward, preview)}
    <span class="ware__deal"><span class="ware__price">${icon('crown', 'ware__icon')}${item.price}<span class="visually-hidden"> ${item.price === 1 ? 'Crown' : 'Crowns'},</span></span><span class="ware__note">${note}</span></span>
  </button>`;
}

function rewardKind(reward: Reward): string {
  return reward.type === 'boon' ? `Boon for ${boonTarget(BOONS[reward.id].scope)}` : describeReward(reward).label;
}


function renderEarnings(earned: Earnings, carried: number): string {
  const perfect = earningsFor(1, 1, 0).livesKept;
  const parts = [`+${earned.win}&nbsp;victory`];
  if (earned.livesKept >= perfect) parts.push(`+${earned.livesKept}&nbsp;no lives lost`);
  else if (earned.livesKept) parts.push(`+${earned.livesKept}&nbsp;only ${earned.leaks ? countLives(earned.leaks) : 'a few lives'} lost`);
  if (earned.early) parts.push(`+${earned.early}&nbsp;for calling waves early`);
  if (carried) parts.push(`+${carried}&nbsp;saved from before`);
  const tips: string[] = [];
  if (earned.livesKept < perfect) tips.push(`a flawless defense pays&nbsp;+${perfect}`);
  const callsPerCrown = [...Array(12).keys()].find((n) => earningsFor(1, 1, n).early > 0);
  if (!earned.early && callsPerCrown) tips.push(`every ${callsPerCrown} waves you call early adds&nbsp;+1`);
  const tip = tips.length ? `<span class="earnings__tip">Next time: ${tips.join('; ')}.</span>` : '';
  const headline = carried ? `${countCrowns(earned.total + carried)} to spend` : `${countCrowns(earned.total)} earned`;
  return `<p>${icon('crown', 'earnings__icon')}<span><strong>${headline}</strong> <span class="earnings__parts">${parts.map((p) => `<span>${p}</span>`).join('<span aria-hidden="true"> · </span>')}</span></span></p>${tip}`;
}

function rewardDetail(run: RunState): string {
  const lives = `The castle has <span class="ending__lives">${countLives(run.lives)}</span> left.`;
  if (!run.freeTaken) return `${lives} Take one reward for free, then spend your Crowns at the market.`;
  if (run.crowns) return `${lives} Spend your Crowns, or march on and keep them.`;
  return `${lives} Nothing left to spend. March on when ready.`;
}

function rewardIcon(reward: Reward): IconName {
  if (reward.type === 'boon') return boonIcon(BOONS[reward.id]);
  return reward.kind;
}

function boonIcon(boon: BoonSpec): IconName {
  const scope = boon.scope;
  if ('category' in scope) return CATEGORY_ICON[scope.category];
  if ('tower' in scope) return scope.tower;
  if ('allTowers' in scope) return 'hammer';
  if ('ability' in scope) return scope.ability;
  if ('anyAbility' in scope) return 'hourglass';
  return boon.kingdom?.lives ? 'shield' : 'coin';
}

function boonTarget(scope: BoonScope): string {
  if ('category' in scope) return CATEGORY_NAME[scope.category];
  if ('tower' in scope) return plural(TOWERS[scope.tower].name);
  if ('allTowers' in scope) return 'every tower';
  if ('ability' in scope) return ABILITIES[scope.ability].name;
  if ('anyAbility' in scope) return 'every ability';
  return 'the kingdom';
}

function emphasize(text: string): string {
  return text.replace(/(\d+%|\d+ (?:more )?gold|\d+ lives?|twice)/g, '<strong>$1</strong>');
}

function describeRecords(records: RunRecords): string {
  if (!records.finished) return '';
  const fought = `${records.finished} ${records.finished === 1 ? 'run' : 'runs'} fought`;
  if (records.won) return `${fought}, ${records.won} won.`;
  return `${fought}, none won yet. Furthest: battle ${records.bestBattle} of ${RUN_LENGTH}.`;
}

function describeSavedRun(run: RunState): string {
  const battle = `battle ${run.battle + 1} of ${run.battles.length}`;
  const purse = run.crowns ? ` and ${countCrowns(run.crowns)}` : '';
  if (run.status === 'reward') return `You held ${battle} with ${countLives(run.lives)} left${purse}. ${savedRewardNext(run)}`;
  return `Your run is at ${battle} with ${countLives(run.lives)}${purse}. Continuing restarts that battle from its first wave.`;
}

function describeLinkedRun(linked: number, daily: number): string {
  const words = `<span class="seed__words">${seedName(linked)}</span>`;
  if (linked === daily) return `Today’s muster: ${words}. The same five battles for everyone today.`;
  return `A shared run: ${words}. The same five battles and the same rewards on offer as whoever sent it.`;
}

function describeSavedRunBriefly(run: RunState): string {
  return `Your saved run: battle ${run.battle + 1} of ${run.battles.length}, ${countLives(run.lives)} left.`;
}

function nextMusterTime(now = new Date()): string {
  const reset = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  return reset.toLocaleTimeString([], reset.getMinutes() ? { hour: 'numeric', minute: '2-digit' } : { hour: 'numeric' });
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function savedRewardNext(run: RunState): string {
  if (!run.freeTaken) return 'Continue to choose your reward and visit the market.';
  if (run.crowns) return `Continue to spend your ${countCrowns(run.crowns)} and march on.`;
  return 'Continue to march on.';
}

function freshEnemies(game: Game, index: number): EnemyKind[] {
  const wave = game.waves[index];
  if (!wave) return [];
  const seen = new Set<EnemyKind>(game.waves.slice(0, index).flatMap((w) => w.map((g) => g.enemy)));
  return [...new Set(wave.map((g) => g.enemy))].filter((k) => !seen.has(k) && ENEMY_NOTES[k]);
}

function describeLosses(game: Game): string {
  const worst = (Object.entries(game.stats.leaksByKind) as [EnemyKind, number][]).sort((a, b) => b[1] - a[1])[0];
  if (!worst) return '';
  const [kind, lives] = worst;
  const line = `${countLives(lives)} lost to ${plural(ENEMIES[kind].name)}`;
  const arrows = game.stats.arrowArmorByKind[kind];
  const absorbed = arrows?.raw ? Math.round((100 * arrows.absorbed) / arrows.raw) : 0;
  return ENEMIES[kind].armor >= PLATE_ARMOR && absorbed >= 10 ? `${line}; their plate stopped ${absorbed}% of your arrow damage.` : `${line}.`;
}

function gateNames(game: Game): string[] {
  const starts = game.routes.map((r) => r.start);
  if (starts.length < 2) return starts.map(() => '');
  const spreadX = Math.max(...starts.map((p) => p.x)) - Math.min(...starts.map((p) => p.x));
  const spreadZ = Math.max(...starts.map((p) => p.z)) - Math.min(...starts.map((p) => p.z));
  const byZ = spreadZ >= spreadX;
  const order = starts.map((p, i) => ({ i, v: byZ ? p.z : p.x })).sort((a, b) => a.v - b.v);
  const words = byZ ? ['North', 'Middle', 'South'] : ['West', 'Middle', 'East'];
  const names: string[] = [];
  order.forEach(({ i }, rank) => (names[i] = `${rank === 0 ? words[0] : rank === order.length - 1 ? words[2] : words[1]} gate`));
  return names;
}

function seconds(n: number): string {
  return `${Number.isInteger(n) ? n : n.toFixed(1)}s`;
}

function renderTiming(game: Game, wave: WaveGroup[]): string {
  const names = gateNames(game);
  const byGate = new Map<string, string[]>();
  for (const g of [...wave].sort((a, b) => (a.startAt ?? 0) - (b.startAt ?? 0))) {
    const gate = g.route === undefined ? (names.length > 1 ? 'Both gates' : '') : names[g.route];
    const name = g.count === 1 ? ENEMIES[g.enemy].name : plural(ENEMIES[g.enemy].name);
    const when = [g.startAt ? `after ${seconds(g.startAt)}` : '', g.count > 1 ? `one every ${seconds(g.interval)}` : ''].filter(Boolean).join(', ');
    const parts = byGate.get(gate) ?? [];
    parts.push(`<span class="herald__group">${g.count} ${name}${when ? `, ${when}` : ''}</span>`);
    byGate.set(gate, parts);
  }
  return [...byGate]
    .map(([gate, parts]) => `<p>${gate ? `<strong>${gate}</strong> ` : ''}${parts.join('; ')}</p>`)
    .join('');
}

function renderHerald(game: Game): string {
  const active = new Set(game.activeWaves);
  const seen = new Set<EnemyKind>();
  const rows = game.waves.map((wave, i) => {
    const number = i + 1;
    const kinds = summarizeWave(wave.map((g) => ({ kind: g.enemy, count: g.count })));
    const fresh = new Set(i === 0 ? [] : kinds.filter(({ kind }) => !seen.has(kind)).map(({ kind }) => kind));
    for (const { kind } of kinds) seen.add(kind);
    const state = number <= game.wavesStarted ? (active.has(number) ? 'active' : 'done') : number === game.wavesStarted + 1 ? 'next' : 'ahead';
    const marks = kinds
      .map(
        ({ kind, count }) =>
          `<span class="herald__mark" title="${count} ${count === 1 ? ENEMIES[kind].name : plural(ENEMIES[kind].name)}">${token(kind)}${count}<span class="visually-hidden"> ${count === 1 ? ENEMIES[kind].name : plural(ENEMIES[kind].name)}</span>${fresh.has(kind) ? '<em class="herald__new">new</em>' : ''}</span>`,
      )
      .join('');
    const status = state === 'active' ? '<span class="visually-hidden">, on the road</span>' : state === 'done' ? '<span class="visually-hidden">, beaten</span>' : '';
    const timing = state === 'next' ? `<div class="herald__timing">${renderTiming(game, wave)}</div>` : '';
    return `<li class="herald__wave is-${state}"><span class="herald__number">${number}${status}</span><span class="herald__marks">${marks}</span>${timing}</li>`;
  });
  return rows.join('');
}

function renderInspector(game: Game, tower: Tower): string {
  const spec = TOWERS[tower.kind];
  const branch = tower.branch === null ? null : spec.branches[tower.branch];
  const rank = branch ? `${branch.name} ${roman(tower.tier)}` : '';
  const isSupport = !spec.projectile;

  const upgrades = [0, 1]
    .map((b) => ({ b, tier: game.nextUpgrade(tower, b) }))
    .filter((u): u is { b: number; tier: UpgradeTier } => u.tier !== null)
    .map(({ b, tier }) => {
      const name = spec.branches[b].name + (tower.tier > 0 ? ` ${roman(tower.tier + 1)}` : '');
      const cost = game.upgradeCostOf(tower.kind, tier);
      const next = game.statsFor(tower.kind, tier.stats);
      return `<button type="button" class="upgrade" data-action="upgrade" data-branch="${b}" data-cost="${cost}">
        <span class="upgrade__name">${name}</span><span class="upgrade__cost">${cost}g<kbd>${UPGRADE_KEYS[b]}</kbd></span>
        <span class="upgrade__desc">${tier.description}</span>
        <span class="upgrade__delta">${describeChange(tower.stats, next)}</span>
        <span class="upgrade__short">${briefChange(tower.stats, next)}</span>
        ${tower.branch === null ? '<span class="upgrade__note">The other path closes for good.</span>' : ''}
      </button>`;
    });

  const choosing = tower.branch === null && upgrades.length === 2;
  const upgradeSection = upgrades.length
    ? `<p class="section-label">${tower.branch === null ? 'Choose a specialty. The other path closes for good.' : 'Next rank'}</p><div class="upgrades${choosing ? ' upgrades--choice' : ''}">${upgrades.join(choosing ? '<span class="upgrades__or" aria-hidden="true">or</span>' : '')}</div>`
    : `<p class="mastered">This tower has reached its final rank.</p>`;

  const targeting = isSupport
    ? ''
    : `<p class="section-label">Targets</p><div class="targeting" role="group" aria-label="Targeting">${TARGET_ORDER.map(
        (mode) =>
          `<button type="button" data-action="target" data-mode="${mode}" aria-pressed="${tower.targetMode === mode}" title="${TARGET_HINTS[mode]}">${TARGET_LABELS[mode]}</button>`,
      ).join('')}</div><p class="target-hint">${TARGET_HINTS[tower.targetMode]}.</p>`;

  const nextMode = TARGET_ORDER[(TARGET_ORDER.indexOf(tower.targetMode) + 1) % TARGET_ORDER.length];
  const targetCycle = isSupport
    ? ''
    : `<button type="button" class="target-cycle" data-action="target" data-mode="${nextMode}" aria-label="Targets ${TARGET_LABELS[tower.targetMode]}: ${TARGET_HINTS[tower.targetMode].toLowerCase()}. Switch to ${TARGET_LABELS[nextMode]}">Target <strong>${TARGET_LABELS[tower.targetMode]}</strong></button>`;

  const boost =
    tower.buff.damage || tower.buff.rate
      ? `<p class="boost">Inspired by a War Banner: ${[
          tower.buff.damage ? `+${Math.round(tower.buff.damage * 100)}% damage` : '',
          tower.buff.rate ? `+${Math.round(tower.buff.rate * 100)}% fire rate` : '',
        ]
          .filter(Boolean)
          .join(', ')}.</p>`
      : '';

  return `
    <header${rank ? ' class="is-ranked"' : ''}>
      <h2>${spec.name}</h2>
      ${rank ? `<p class="rank">${rank}</p>` : ''}
      <button type="button" class="close" data-action="close" aria-label="Close">×</button>
    </header>
    <dl class="stats">${statRows(tower.stats)}</dl>
    <div class="brief"><p class="brief__stats">${statLine(tower.stats)}</p>${targetCycle}</div>
    ${boost}
    ${targeting}
    ${upgradeSection}
    ${renderSellButton(game.sellValue(tower))}`;
}

function renderSellButton(refund: number): string {
  const label = refund
    ? `<span>Sell<span class="sell__for"> for</span> ${refund}g</span>`
    : `<span class="sell__long">Sell for 0g</span><span class="sell__short">Remove</span>`;
  return `<button type="button" class="button button--danger inspector__sell" data-action="sell" data-confirm="sell for ${refund}g">${label}</button>`;
}

function statLine(stats: TowerStats): string {
  const parts: string[] = [];
  if (stats.aura) {
    parts.push(`+${Math.round(stats.aura.damage * 100)}% damage`);
    if (stats.aura.rate) parts.push(`+${Math.round(stats.aura.rate * 100)}% rate`);
    parts.push(`${stats.range.toFixed(1)} radius`);
    if (stats.income) parts.push(`${stats.income}g a wave`);
    return joinUnbroken(parts);
  }
  parts.push(`${stats.damage} dmg`, `${(1 / stats.cooldown).toFixed(1)} shots/s`, `${stats.range.toFixed(1)} range`);
  if (stats.splashRadius) parts.push(`${stats.splashRadius.toFixed(1)} blast`);
  if (stats.slow) parts.push(`slows ${Math.round((1 - stats.slow.factor) * 100)}%`);
  parts.push(stats.groundOnly ? 'ground only' : 'hits flyers');
  return joinUnbroken(parts);
}

function briefChange(from: TowerStats, to: TowerStats): string {
  const parts: string[] = [];
  const signed = (n: number, digits = 0) => `${n > 0 ? '+' : '−'}${Math.abs(n).toFixed(digits)}`;
  if (from.aura && to.aura) {
    if (to.aura.damage !== from.aura.damage) parts.push(`${signed(Math.round((to.aura.damage - from.aura.damage) * 100))}% dmg`);
    if (to.aura.rate !== from.aura.rate) parts.push(`${signed(Math.round((to.aura.rate - from.aura.rate) * 100))}% rate`);
    if ((to.income ?? 0) !== (from.income ?? 0)) parts.push(`${to.income}g a wave`);
    if (!parts.length && to.range !== from.range) parts.push(`${signed(to.range - from.range, 1)} radius`);
    return joinUnbroken(parts);
  }
  if (Math.abs(to.damage - from.damage) > 1) parts.push(`${signed(to.damage - from.damage)} dmg`);
  const rate = 1 / to.cooldown - 1 / from.cooldown;
  if (Math.abs(rate) > 0.05) parts.push(`${signed(rate, 1)} shots/s`);
  if (to.slow && from.slow && to.slow.factor !== from.slow.factor) parts.push(`${signed(Math.round((from.slow.factor - to.slow.factor) * 100))}% slow`);
  if ((to.splashRadius ?? 0) !== (from.splashRadius ?? 0)) parts.push(from.splashRadius ? 'wider blast' : 'adds blast');
  if (to.range !== from.range) parts.push(`${signed(to.range - from.range, 1)} range`);
  return joinUnbroken(parts.slice(0, 3));
}

function statRows(stats: TowerStats): string {
  const rows: [string, string][] = [];
  if (stats.aura) {
    rows.push(['Aura radius', stats.range.toFixed(1)]);
    rows.push(['Damage bonus', `+${Math.round(stats.aura.damage * 100)}%`]);
    if (stats.aura.rate) rows.push(['Fire rate bonus', `+${Math.round(stats.aura.rate * 100)}%`]);
    if (stats.income) rows.push(['Gold per wave', `${stats.income}g`]);
    return rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  }
  rows.push(['Damage', String(stats.damage)], ['Range', stats.range.toFixed(1)], ['Shots per second', (1 / stats.cooldown).toFixed(1)]);
  if (stats.splashRadius) rows.push(['Blast radius', stats.splashRadius.toFixed(1)]);
  if (stats.slow) rows.push(['Slow', `${Math.round((1 - stats.slow.factor) * 100)}% for ${stats.slow.duration}s`]);
  rows.push(['Hits flyers', stats.groundOnly ? 'No' : 'Yes']);
  return rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
}

function describeChange(from: TowerStats, to: TowerStats): string {
  const parts: string[] = [];
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  if (from.aura && to.aura) {
    if (to.aura.damage !== from.aura.damage) parts.push(`Damage bonus ${pct(from.aura.damage)} to ${pct(to.aura.damage)}`);
    if (to.aura.rate !== from.aura.rate) parts.push(`Fire rate bonus ${pct(from.aura.rate)} to ${pct(to.aura.rate)}`);
    if (to.range !== from.range) parts.push(`Radius ${from.range.toFixed(1)} to ${to.range.toFixed(1)}`);
    if ((to.income ?? 0) !== (from.income ?? 0)) parts.push(`${to.income}g per wave`);
    return parts.join(', ');
  }
  if (to.damage !== from.damage) parts.push(`Damage ${from.damage} to ${to.damage}`);
  if (to.range !== from.range) parts.push(`Range ${from.range.toFixed(1)} to ${to.range.toFixed(1)}`);
  const rateFrom = 1 / from.cooldown;
  const rateTo = 1 / to.cooldown;
  if (Math.abs(rateTo - rateFrom) > 0.05) parts.push(`${rateFrom.toFixed(1)} to ${rateTo.toFixed(1)} shots/s`);
  if ((to.splashRadius ?? 0) !== (from.splashRadius ?? 0)) {
    parts.push(from.splashRadius ? `Blast ${from.splashRadius.toFixed(1)} to ${to.splashRadius!.toFixed(1)}` : `Adds a ${to.splashRadius!.toFixed(1)} blast`);
  }
  if (to.slow && from.slow && to.slow.factor !== from.slow.factor) {
    parts.push(`Slow ${pct(1 - from.slow.factor)} to ${pct(1 - to.slow.factor)}`);
  }
  return parts.join(', ');
}

function renderSummary(game: Game): string {
  const records = [...game.stats.towers.values()].filter((r) => r.damage > 0 || !r.sold).sort((a, b) => b.damage - a.damage);
  const totalDamage = records.reduce((sum, r) => sum + r.damage, 0) + game.stats.abilityDamage;
  const rows = records.slice(0, 6).map((r, i) => {
    const spec = TOWERS[r.kind];
    const name = r.branch === null ? spec.name : `${spec.branches[r.branch].name} ${roman(r.tier)}`;
    const share = totalDamage ? Math.round((r.damage / totalDamage) * 100) : 0;
    const mvp = i === 0 && r.damage > 0;
    return `<tr${mvp ? ' class="is-mvp"' : ''}><td>${mvp ? icon('swords', 'mvp__icon') : ''}${name}${r.sold ? ' <span class="muted">(sold)</span>' : ''}</td><td>${r.damage.toLocaleString()}</td><td>${r.kills}</td><td><span class="share" style="--share:${share}%;--i:${i}"></span></td></tr>`;
  });
  if (game.stats.abilityDamage) {
    const share = Math.round((game.stats.abilityDamage / totalDamage) * 100);
    rows.push(`<tr><td>Volleys</td><td>${game.stats.abilityDamage.toLocaleString()}</td><td>${game.stats.abilityKills}</td><td><span class="share" style="--share:${share}%;--i:${rows.length}"></span></td></tr>`);
  }
  const towersHidden = Math.max(0, records.length - 6);

  const leaks = Array.from({ length: game.wavesStarted }, (_, i) => game.stats.leaksByWave[i] ?? 0);
  const maxLeak = Math.max(1, ...leaks);
  const leakBars = leaks
    .map((lost, i) => `<li title="Wave ${i + 1}: ${countLives(lost)} lost"><span style="--h:${(lost / maxLeak) * 100}%;--i:${i}"></span><small>${i + 1}</small></li>`)
    .join('');
  const totalLeaked = leaks.reduce((a, b) => a + b, 0);

  return `
    <div class="summary__block">
      <h3>Who did the work</h3>
      ${rows.length ? `<table><thead><tr><th>Tower</th><th>Damage</th><th>Kills</th><th><span class="visually-hidden">Share</span></th></tr></thead><tbody>${rows.join('')}</tbody></table>` : '<p class="muted">No towers dealt damage.</p>'}
      ${towersHidden ? `<p class="muted">And ${towersHidden} more.</p>` : ''}
    </div>
    <div class="summary__row">
      <div class="summary__block">
        <h3>Lives lost by wave</h3>
        ${totalLeaked ? `<ol class="leaks">${leakBars}</ol>` : '<p class="muted">Nothing got through.</p>'}
      </div>
      <div class="summary__block">
        <h3>Treasury</h3>
        <dl class="ledger">
          <dt>Earned</dt><dd>${game.stats.goldEarned}g</dd>
          <dt>Spent</dt><dd>${game.stats.goldSpent}g</dd>
          <dt>Left unspent</dt><dd>${game.gold}g</dd>
          <dt>Waves called early</dt><dd>${game.stats.earlyCalls}</dd>
        </dl>
      </div>
    </div>`;
}

function renderTrack(run: RunState): string {
  const revealedThrough = run.status === 'won' ? run.battles.length : run.battle + (run.status === 'reward' ? 1 : 0);
  const steps = run.battles.map((id, i) => {
    const name = LEVELS.find((l) => l.id === id)?.name ?? id;
    const done = i < run.battle || run.status === 'won' || (i === run.battle && run.status === 'reward');
    const state = done ? 'done' : i === run.battle ? (run.status === 'lost' ? 'lost' : 'current') : i === revealedThrough ? 'next' : 'ahead';
    const label = i > revealedThrough ? 'Unknown road' : name;
    const status = TRACK_STATUS[state] ? `<span class="visually-hidden">, ${TRACK_STATUS[state]}</span>` : '';
    return `<li class="track__step track__step--${state}"><span class="track__mark" aria-hidden="true">${roman(i + 1)}</span><span class="track__name">${label}${status}</span></li>`;
  });
  return `<ol class="track" aria-label="Battles in this run">${steps.join('')}</ol>`;
}

function summarizeBoons(ids: string[]): { id: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts].map(([id, count]) => ({ id, count }));
}

function summarizeWave(groups: { kind: EnemyKind; count: number }[]) {
  const totals = new Map<EnemyKind, number>();
  for (const g of groups) totals.set(g.kind, (totals.get(g.kind) ?? 0) + g.count);
  return [...totals].map(([kind, count]) => ({ kind, count }));
}

function plural(name: string): string {
  if (name.endsWith('s')) return name;
  if (name.endsWith('f')) return `${name.slice(0, -1)}ves`;
  if (/[^aeiou]y$/.test(name)) return `${name.slice(0, -1)}ies`;
  return `${name}s`;
}

function roman(n: number): string {
  return ['', 'I', 'II', 'III', 'IV', 'V'][n] ?? String(n);
}

function joinUnbroken(parts: string[]): string {
  return parts.map((part) => part.replaceAll(' ', ' ')).join(' · ');
}
