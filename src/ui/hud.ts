import { ABILITIES } from '../data/abilities';
import { BOONS } from '../data/boons';
import { ENEMIES, ENEMY_NOTES, PLATE_ARMOR } from '../data/enemies';
import { HONOURS } from '../data/honours';
import { LAST_STAND } from '../data/keep';
import { LEVELS } from '../data/levels';
import { rankName, TOWERS } from '../data/towers';
import type { AbilityKind, BoonScope, EnemyKind, HonourKind, Lighting, TargetMode, TowerCategory, TowerKind, TowerStats, UpgradeTier, WaveGroup } from '../data/types';
import { DAY_WORDS, darkLine, litLine, nightNearNote, nightReport, nightTally, skyLine, windNearNote, windReachLine, windShort } from '../daySpeech';
import { type Arms, armsOf, liveryOf, TINCTURE_HEX } from '../heraldry/arms';
import { blazonOf } from '../heraldry/blazon';
import { lastStandRule, lastStandShort, standSpent } from '../keepSpeech';
import {
  canBuy,
  canReroll,
  describeReward,
  type Earnings,
  earningsFor,
  OPENING_PICKS,
  openingPicksLeft,
  openingTaken,
  type Reward,
  RUN_LENGTH,
  rerollCost,
  type RunState,
  type ShopItem,
  type Veteran,
} from '../run';
import { previewReward, type OwnedTower } from '../rewardPreview';
import { dayKey, lastWin, type RollEntry, type RunRecords } from '../runStore';
import { seedName } from '../seedWords';
import type { Buff, LightKind, Tower } from '../sim/entities';
import type { VeteranOrder } from '../sim/loadout';
import { baseReachOf, type Game, LEVY_CROWNS, LEVY_GOLD, MUSTER_CROWNS, type Phase, reachOf } from '../sim/game';
import type { GraphicsMode } from '../render/quality';
import { isTouchDevice } from '../render/stage';
import type { AmbienceLevel } from '../soundscape';
import { THIRD_BELL_CALLS, VOW_ORDER, type VowId, vowProgress, VOWS, type VowState } from '../vows';
import { icon, ICON_SPRITE, type IconName } from './icons';
import { type NoteFrame, type NoteSide, noteSide, type ScreenPoint } from './notePlacement';
import { ARMS_SPRITE, chargeGlyph, medalsSvg, panelArms, rovingTarget, shieldSvg } from './shield';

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
  levy(): void;
  musterReserves(): void;
  toggleVeteran(): void;
  swearVow(id: VowId | null): void;
  enlistVeteran(on: boolean): void;
  setAmbience?(level: AmbienceLevel): void;
  toggleBrightNights?(): void;
  readSky?(): void;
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
  veteranArmed: boolean;
  ambience?: AmbienceLevel;
  brightNights?: boolean;
}

const DOUBLE_PRESS_MS = 350;
const DOUBLE_PRESS_PX = 24;
const SELL_CONFIRM_DELAY_MS = 500;
const SELL_CONFIRM_WINDOW_MS = 3000;
const GOLD_PULSE_GAP_MS = 150;
const GOLD_BONUS_GLOW = 25;
const LOW_LIVES = LAST_STAND.lives;
const PREVIEW_LINES = 3;
const COPIED_MS = 2400;
const HONOUR_TOAST_MS = 5500;
const ARMS_POP_MS = 1200;
const ROLL_SHOWN = 8;
const ROLL_SHOWN_COMPACT = 5;
const NO_VOW = 'none';
const STALE = 'stale';

export interface TitleSeeds {
  daily: number;
  linked: number | null;
  unknown: string | null;
}

export type BannerTone = 'wave' | 'early' | 'clear' | 'final' | 'victory' | 'defeat' | 'stand' | 'night' | 'wind';

const BANNER_MS = 1900;

interface QueuedBanner {
  title: string;
  sub: string;
  tone: BannerTone;
}

const SKY_MARKS: Record<Lighting, string> = { morning: 'morning', noon: 'noon', dusk: 'dusk', night: 'night falls' };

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
  count: HTMLElement;
  charge: number;
  charges: number;
  status: string;
  ready: boolean | null;
  pressed: boolean | null;
}

interface VeteranForge {
  button: HTMLButtonElement;
  pressed: boolean | null;
  disabled: boolean | null;
}

interface Treasury {
  root: HTMLElement;
  toggle: HTMLButtonElement;
  badge: HTMLElement;
  purse: HTMLElement;
  levy: HTMLButtonElement;
  muster: HTMLButtonElement | null;
  shown: string;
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
  refund: number;
  night: boolean;
  windy: boolean;
}

export class Hud {
  private readonly actions: HudActions;
  private readonly levelName = byId('level-name');
  private readonly runProgress = byId('run-progress');
  private readonly boons = byId('boons');
  private readonly boonArms = byId('boon-arms');
  private readonly boonMedals = byId('boon-medals');
  private readonly boonCaption = byId('boon-caption');
  private readonly boonReadout = byId('boon-readout');
  private readonly gold = byId('gold');
  private readonly lives = byId('lives');
  private readonly livesStat = byId('lives-stat');
  private readonly bells = byId('bells');
  private readonly bellsLeft = byId('bells-left');
  private readonly wave = byId('wave');
  private readonly skyStat = byId('sky-stat');
  private readonly sky = byId<HTMLButtonElement>('sky');
  private readonly skyPart = this.sky.querySelector('.sky__part use')!;
  private readonly skyVane = this.sky.querySelector<HTMLElement>('.sky__vane')!;
  private readonly skyWords = this.sky.querySelector<HTMLElement>('.sky__words')!;
  private readonly waveTotal = byId('wave-total');
  private readonly waveLeft = byId('wave-left');
  private readonly pennant = document.querySelector<HTMLElement>('.pennant')!;
  private readonly waveCall = byId('wave-call');
  private readonly speedCycle = byId<HTMLButtonElement>('speed-cycle');
  private readonly pauseToggle = byId<HTMLButtonElement>('pause-toggle');
  private readonly waveHeading = byId('wave-heading');
  private readonly vowStatus = byId('vow-status');
  private readonly nightStatus = byId('night-status');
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
  private readonly endingHead = document.querySelector<HTMLElement>('.ending__head')!;
  private readonly endingMiniArms = byId('ending-mini-arms');
  private readonly endingTitle = byId('ending-title');
  private readonly endingDetail = byId('ending-detail');
  private readonly armsCard = byId('ending-arms');
  private readonly armsCardShield = byId('arms-card-shield');
  private readonly armsCardText = document.querySelector<HTMLElement>('.arms-card__text')!;
  private readonly armsCardHeading = byId('arms-card-heading');
  private readonly armsCardBlazon = byId('arms-card-blazon');
  private readonly armsCardHonours = byId('arms-card-honours');
  private readonly armsCardReserve = byId('arms-card-reserve');
  private readonly endingPledge = byId('ending-pledge');
  private readonly pledgeBody = byId('pledge-body');
  private readonly endingSummary = byId('ending-summary');
  private readonly endingTrack = byId('ending-track');
  private readonly endingRewards = byId('ending-rewards');
  private readonly endingReport = byId<HTMLDetailsElement>('ending-report');
  private readonly endingActions = byId('ending-actions');
  private readonly endingEarnings = byId('ending-earnings');
  private readonly endingFree = byId('ending-free');
  private readonly freeHeading = byId('free-heading');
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
  private readonly seedLine = document.querySelector<HTMLElement>('.seed')!;
  private readonly seedLabel = byId('seed-label');
  private readonly seedWords = byId('seed-words');
  private readonly copyButton = byId<HTMLButtonElement>('copy-summary');
  private readonly summaryFallback = byId('summary-fallback');
  private readonly startLinked = byId<HTMLButtonElement>('start-linked');
  private readonly daily = byId('daily');
  private readonly dailyMuster = byId<HTMLButtonElement>('daily-muster');
  private readonly musterNote = byId('muster-note');
  private readonly titleStatus = byId('title-status');
  private readonly titleCrest = byId('title-crest');
  private readonly kingsCrest = this.titleCrest.innerHTML;
  private readonly roll = byId('roll');
  private readonly rollList = byId('roll-list');
  private readonly rollCaption = byId('roll-caption');
  private rollEntries: RollEntry[] = [];
  private rollIdle = '';
  private summaryText = '';
  private copiedTimer = 0;
  private built: OwnedTower[] = [];
  private titleRun: RunState | null = null;
  private rewardRun: RunState | null = null;
  private openingOffer: Reward[] = [];
  private openingPreviews: string[][] = [];
  private readonly honourToast = byId('honour-toast');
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
  private readonly menuAmbience = byId('menu-ambience');
  private readonly ambienceChoices = [...this.menuAmbience.querySelectorAll<HTMLButtonElement>('[data-ambience]')];
  private readonly menuAmbienceNote = byId('menu-ambience-note');
  private readonly menuNights = byId<HTMLButtonElement>('menu-nights');
  private readonly menuNightsNote = byId('menu-nights-note');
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
  private veteranForge: VeteranForge | null = null;
  private treasury: Treasury | null = null;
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
  private shownAmbience: string | null = null;
  private shownSky = '';
  private shownBearing = NaN;
  private shownNight = '';
  private nightHtml = '';
  private shownStand: boolean | null = null;
  private timingSizers: string[] = [];
  private bannerQueue: QueuedBanner[] = [];
  private bannerTimer = 0;
  private bannerShownAt = -Infinity;
  private shownNoteSide: NoteSide = 'left';
  private noteFrame: NoteFrame | null = null;
  private inspected: InspectedTower | null = null;
  private reachNotes: HTMLElement | null = null;
  private shownReach = STALE;
  private actionKind: TowerKind | AbilitySlot | null | undefined = undefined;
  private actionCost = NaN;
  private actionVeteran = false;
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
  private vow: VowId | null = null;
  private shownVow = '';
  private vowState: VowState | null = null;
  private shownBells = 0;
  private shownVeteranKills = NaN;
  private honourToastTimer = 0;
  private honourPopTimer = 0;
  private chargePopTimer = 0;

  constructor(actions: HudActions) {
    this.actions = actions;
    document.body.insertAdjacentHTML('afterbegin', ICON_SPRITE + ARMS_SPRITE);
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
        if (this.treasuryOpen && !this.treasury!.root.contains(e.target as Node)) this.closeTreasury();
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
    this.menuGraphics.addEventListener('keydown', (e) => this.onChoiceKey(e, this.graphicsChoices, (c) => actions.setGraphics(c.dataset.graphics as GraphicsMode)));
    const setAmbience = actions.setAmbience?.bind(actions);
    this.menuAmbience.hidden = !setAmbience;
    if (setAmbience) {
      for (const choice of this.ambienceChoices) choice.addEventListener('click', () => setAmbience(choice.dataset.ambience as AmbienceLevel));
      this.menuAmbience.addEventListener('keydown', (e) => this.onChoiceKey(e, this.ambienceChoices, (c) => setAmbience(c.dataset.ambience as AmbienceLevel)));
    }
    this.menuNights.hidden = this.menuNightsNote.hidden = !actions.toggleBrightNights;
    this.menuNights.addEventListener('click', () => actions.toggleBrightNights?.());
    this.sky.addEventListener('click', () => actions.readSky?.());
    this.endingReport.addEventListener('toggle', () => {
      if (this.endingReport.open && this.ending.classList.contains('is-reward')) this.revealInCard(this.endingReport);
    });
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
    this.pledgeBody.addEventListener('click', (e) => {
      const target = (e.target as HTMLElement).closest<HTMLElement>('[data-vow], [data-veteran]');
      if (!target) return;
      if (target.dataset.veteran !== undefined) actions.enlistVeteran(target.getAttribute('aria-pressed') !== 'true');
      else if (target.getAttribute('aria-checked') !== 'true') actions.swearVow(vowOf(target));
    });
    this.pledgeBody.addEventListener('keydown', (e) => this.onVowKey(e));
    const readHeraldry = (e: Event) => this.readHeraldry(e.target as Element);
    this.boons.addEventListener('pointerover', readHeraldry);
    this.boons.addEventListener('focusin', readHeraldry);
    this.boons.addEventListener('focusin', (e) => this.roveTo(e.target as Element));
    this.boons.addEventListener('keydown', (e) => this.onArmsKey(e));
    this.boons.addEventListener('pointerleave', () => this.hideReadout());
    this.boons.addEventListener('focusout', () => this.hideReadout());
    const captionRoll = (e: Event) => this.captionRoll(e.target as Element);
    this.rollList.addEventListener('pointerover', captionRoll);
    this.rollList.addEventListener('focusin', captionRoll);
    this.rollList.addEventListener('click', captionRoll);
    this.rollList.addEventListener('pointerleave', () => (this.rollCaption.textContent = this.rollIdle));
    this.rollList.addEventListener('focusout', (e) => {
      if (!this.rollList.contains(e.relatedTarget as Node | null)) this.rollCaption.textContent = this.rollIdle;
    });
  }

  get titleOpen(): boolean {
    return !this.title.hidden;
  }

  get endingOpen(): boolean {
    return !this.ending.hidden;
  }

  get openingOpen(): boolean {
    return this.endingOpen && this.ending.classList.contains('is-opening');
  }

  get menuOpen(): boolean {
    return !this.menu.hidden;
  }

  get treasuryOpen(): boolean {
    return !!this.treasury?.root.classList.contains('is-open');
  }

  closeTreasury(): void {
    if (!this.treasury) return;
    this.treasury.root.classList.remove('is-open');
    this.treasury.toggle.setAttribute('aria-expanded', 'false');
  }

  private toggleTreasury(): void {
    if (!this.treasury) return;
    const open = !this.treasuryOpen;
    this.treasury.root.classList.toggle('is-open', open);
    this.treasury.toggle.setAttribute('aria-expanded', String(open));
  }

  refreshArmory(game: Game): void {
    this.buildArmory(game);
  }

  showMenu(game: Game, run: RunState): void {
    this.menuExits.before(this.settings);
    this.menu.hidden = false;
    this.syncBackdrop();
    const wave = game.wavesStarted ? `wave ${game.wavesStarted} of ${game.totalWaves}` : 'before the first wave';
    const crowns = run.status === 'battle' ? run.crowns - game.crownsSpent : run.crowns;
    const purse = crowns ? ` ${countCrowns(crowns)} in the purse.` : '';
    const stand = game.lastStandReady ? ` ${lastStandShort()}` : '';
    this.menuDetail.textContent = `Battle ${run.battle + 1} of ${run.battles.length}: ${game.level.name}, ${wave}. ${countLives(game.lives)} left.${purse}${stand}`;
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
    this.vow = run.status === 'battle' ? run.vow : null;
    this.resetCaches(game);
    this.buildArmory(game);
    this.buildAbilities(game);
    this.renderHeraldry(run.boons);
    this.help.classList.toggle('is-retired', run.battle !== 0);
    const marching = run.status === 'battle';
    this.startCoaching(run.battle === 0 && marching);
    if (marching) this.playIntro(game, run);
  }

  private renderHeraldry(boons: readonly string[]): void {
    const held = boons.length > 0;
    this.boons.hidden = this.menuBoons.hidden = !held;
    if (!held) {
      this.boonArms.innerHTML = this.boonMedals.innerHTML = this.menuBoons.innerHTML = '';
      return;
    }
    const arms = armsOf(boons);
    const medals = medalsSvg(arms.honours, liveryOf(arms));
    const panel = panelArms(arms, medals);
    this.boonArms.innerHTML = panel.shield;
    this.boonMedals.innerHTML = panel.medals;
    const reserve = arms.hidden.length;
    const readAll = isTouchUi() ? 'the menu lists them all' : 'Esc to read them all';
    this.boonCaption.innerHTML = `${countBoons(boons.length)}${reserve ? ` · ${boons.length - reserve} on the shield <span class="boons__hint">(${readAll})</span>` : ''}`;
    this.hideReadout();
    this.menuBoons.innerHTML = renderMenuArms(boons, arms, medals);
  }

  private readHeraldry(target: Element): void {
    const el = target.closest<SVGElement>('[data-boon], [data-honour]');
    const boon = el?.dataset.boon ? BOONS[el.dataset.boon] : undefined;
    const honour = el?.dataset.honour ? HONOURS[el.dataset.honour as HonourKind] : undefined;
    if (!boon && !honour) return this.hideReadout();
    this.boonReadout.innerHTML = boon ? `<strong>${boon.name}.</strong> ${boon.description}` : `<strong>${honour!.name}.</strong> ${honour!.rule}`;
    this.boonReadout.hidden = false;
  }

  private hideReadout(): void {
    this.boonReadout.hidden = true;
  }

  private armsStops(): Element[] {
    return [...this.boons.querySelectorAll('[aria-describedby="boon-keys"]')];
  }

  private roveTo(target: Element): void {
    const stops = this.armsStops();
    if (!stops.includes(target)) return;
    for (const stop of stops) stop.setAttribute('tabindex', stop === target ? '0' : '-1');
  }

  private onArmsKey(e: KeyboardEvent): void {
    const stops = this.armsStops();
    const index = stops.indexOf(e.target as Element);
    const target = index < 0 ? null : rovingTarget(e.key, index, stops.length);
    if (target === null) return;
    e.preventDefault();
    e.stopPropagation();
    this.roveTo(stops[target]);
    (stops[target] as SVGElement).focus();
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
    this.actionVeteran = false;
    this.notedWave = -1;
    this.shownVow = '';
    this.vowState = null;
    this.shownBells = -1;
    this.shownVeteranKills = NaN;
    this.shownSky = this.shownNight = STALE;
    this.nightHtml = '';
    this.shownStand = null;
    this.skyVane.classList.add('is-snapped');
    this.timingSizers = game.waves.map((wave) => renderTiming(game, wave));
    this.clearBanners();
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
    this.showEnemyNote();
  }

  private showEnemyNote(): void {
    this.noteFrame = null;
    this.enemyNote.hidden = false;
    window.clearTimeout(this.noteTimer);
    this.noteTimer = window.setTimeout(() => this.hideEnemyNote(), NOTE_MS);
  }

  private hideEnemyNote(): void {
    window.clearTimeout(this.noteTimer);
    this.enemyNote.hidden = true;
    this.noteFrame = null;
    this.setNoteSide('left');
  }

  get enemyNoteShown(): boolean {
    return !this.enemyNote.hidden;
  }

  placeEnemyNote(points: readonly ScreenPoint[]): void {
    if (this.enemyNote.hidden) return;
    this.noteFrame ??= this.measureNote();
    this.setNoteSide(noteSide(points, this.noteFrame, this.shownNoteSide));
  }

  private measureNote(): NoteFrame {
    const rect = this.enemyNote.getBoundingClientRect();
    const viewportWidth = document.documentElement.clientWidth;
    const inset = this.shownNoteSide === 'left' ? rect.left : viewportWidth - rect.right;
    return { top: rect.top, height: rect.height, width: rect.width, inset, viewportWidth };
  }

  private setNoteSide(side: NoteSide): void {
    if (side === this.shownNoteSide) return;
    this.shownNoteSide = side;
    this.enemyNote.classList.toggle('enemy-note--right', side === 'right');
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
    this.showEnemyNote();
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
    this.introCount.textContent = game.day ? `${count} · ${DAY_WORDS[game.daylight]}` : count;
    this.introName.textContent = game.level.name;
    this.replay(this.curtain, 'is-playing');
    this.replay(this.battleIntro, 'is-playing');
    this.announce(`${count}: ${game.level.name}`);
  }

  private replay(el: HTMLElement, cls: string): void {
    const alternate = `${cls}--b`;
    if (el.classList.contains(cls)) el.classList.replace(cls, alternate);
    else if (!el.classList.replace(alternate, cls)) el.classList.add(cls);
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
    if (game.lastStandReady !== this.shownStand) {
      this.shownStand = game.lastStandReady;
      this.livesStat.title = `Lives. ${game.lastStandReady ? lastStandRule() : standSpent()}`;
    }
    this.app.classList.toggle('is-paused', state.paused && this.menu.hidden && this.ending.hidden && this.title.hidden && !game.over);
    if (game.wavesStarted >= 2 && !this.help.classList.contains('is-retired')) this.help.classList.add('is-retired');
    if (this.coaching && game.towers.length) this.endCoaching();
    if (game.wavesStarted !== this.shownWave) {
      this.shownWave = game.wavesStarted;
      this.wave.textContent = String(game.wavesStarted);
    }
    if (game.totalWaves !== this.shownTotalWaves) {
      this.shownTotalWaves = game.totalWaves;
      this.waveTotal.innerHTML = `<span class="wave-of">of </span><span class="wave-slash">/</span>${game.totalWaves}`;
    }
    this.updateBells(game);
    this.updateSky(game);
    this.updateVow(game);
    this.updateCouncil(game, state);
    this.updateNight(game);
    this.updateArmory(game, state);
    this.updateAbilities(game, state);
    this.updateTreasury(game, state);
    this.updateInspector(game, state);
    this.updateActionBar(game, state);
  }

  private updateBells(game: Game): void {
    const left = game.alarmLeft > 0 ? Math.ceil(game.alarmLeft) : 0;
    if (left === this.shownBells) return;
    if (left && !(this.shownBells > 0)) this.bells.title = `Bell-Ringers: every tower shoots ${percent(game.rules.alarmRate)} faster`;
    this.shownBells = left;
    this.bells.hidden = left === 0;
    this.bellsLeft.textContent = `${left}s`;
  }

  private updateSky(game: Game): void {
    const key = game.day ? `${game.daylight}|${game.windFrom}|${game.windTurnsAt}` : '';
    if (key === this.shownSky) return;
    this.shownSky = key;
    this.skyStat.hidden = !game.day;
    if (!game.day) return;
    const line = skyLine(game);
    this.sky.title = line;
    this.sky.setAttribute('aria-label', line);
    this.sky.dataset.part = game.daylight;
    this.skyPart.setAttribute('href', `#i-${game.daylight}`);
    this.skyVane.hidden = game.windFrom === null;
    const wind = game.windFrom === null ? '' : `<span class="sky__wind">${windShort(game.windFrom)}</span>`;
    this.skyWords.innerHTML = `<span class="sky__name">${DAY_WORDS[game.daylight]}</span>${wind}`;
  }

  setWindBearing(deg: number): void {
    const shown = Number.isNaN(this.shownBearing) ? deg : this.shownBearing + ((((deg - this.shownBearing) % 360) + 540) % 360) - 180;
    this.shownBearing = shown;
    this.skyVane.classList.remove('is-snapped');
    this.skyVane.style.setProperty('--bearing', `${shown}deg`);
  }

  private updateNight(game: Game): void {
    let shooters = 0;
    let dark = 0;
    if (game.night) {
      for (const tower of game.towers) {
        if (!TOWERS[tower.kind].projectile) continue;
        shooters++;
        if (tower.dark) dark++;
      }
    }
    const key = game.night ? `${dark}/${shooters}` : '';
    if (key === this.shownNight) return;
    this.shownNight = key;
    this.app.classList.toggle('has-night', game.night);
    this.nightStatus.hidden = !game.night;
    this.nightHtml = game.night
      ? `${icon('night', 'night__icon')}<span class="night__name">Night</span> <span class="night__sep" aria-hidden="true">·</span> <span class="night__count">${nightTally(dark, shooters)}</span>`
      : '';
    this.nightStatus.innerHTML = this.nightHtml;
    this.renderNotes(game);
  }

  private renderNotes(game: Game): void {
    const night = this.nightHtml ? `<p class="night-note">${this.nightHtml}</p>` : '';
    const ahead = game.nextWave ? dayNotes(game) + this.renderNewEnemyNotes(game) : '';
    this.setHtml('wave-notes', this.waveNotes, this.lessonHtml + night + ahead);
  }

  private updateVow(game: Game): void {
    const id = this.vow;
    if (!id) {
      if (this.shownVow === NO_VOW) return;
      this.shownVow = NO_VOW;
      this.vowStatus.hidden = true;
      this.app.classList.remove('has-vow');
      return;
    }
    const leaks = Math.max(0, (game.loadout.lives ?? game.level.lives) - game.lives);
    const progress = vowProgress(id, { leaks, earlyCalls: game.stats.earlyCalls, towers: game.towers.length });
    const key = `${progress.state}|${progress.label}`;
    if (key === this.shownVow) return;
    this.shownVow = key;
    const spec = VOWS[id];
    this.vowStatus.hidden = false;
    this.app.classList.add('has-vow');
    this.vowStatus.className = `vow is-${progress.state}`;
    this.vowStatus.title = `${spec.name}: ${spec.terms}`;
    this.vowStatus.innerHTML = `${icon('banner', 'vow__icon')}<span class="vow__name">${spec.name}</span><span class="vow__sep" aria-hidden="true">·</span><span class="vow__progress">${progress.label}</span>`;
    const was = this.vowState;
    this.vowState = progress.state;
    if (was === null || was === progress.state) return;
    if (progress.state === 'broken') {
      const cost = spec.penalty ? ` Winning now costs ${countCrowns(spec.penalty)}.` : '';
      this.toast(`Vow broken: a foe reached the walls.${cost}`, 'warning');
      this.announce(`Vow broken: a foe reached the walls.${cost}`);
    } else if (progress.state === 'kept') {
      this.toast(`${spec.name}: kept. +${countCrowns(spec.reward)} if you win.`, 'success');
      this.announce(`${spec.name}: kept. +${countCrowns(spec.reward)} if you win.`);
    }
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
    if (tone === 'victory' || tone === 'defeat') this.clearBanners();
    if (!this.bannerQueue.length) {
      this.showBanner({ title, sub, tone });
      return;
    }
    this.bannerQueue.push({ title, sub, tone });
    this.bannerShownAt = -Infinity;
    this.drainBanners();
  }

  bannerNext(title: string, sub: string, tone: BannerTone): void {
    this.bannerQueue.push({ title, sub, tone });
    this.drainBanners();
  }

  private drainBanners(): void {
    window.clearTimeout(this.bannerTimer);
    const next = this.bannerQueue[0];
    if (!next) return;
    const wait = this.bannerShownAt + BANNER_MS - performance.now();
    if (wait > 0) {
      this.bannerTimer = window.setTimeout(() => this.drainBanners(), wait);
      return;
    }
    this.bannerQueue.shift();
    this.showBanner(next);
    this.drainBanners();
  }

  private clearBanners(): void {
    window.clearTimeout(this.bannerTimer);
    this.bannerQueue = [];
  }

  private showBanner({ title, sub, tone }: QueuedBanner): void {
    this.bannerShownAt = performance.now();
    this.waveBannerTitle.textContent = title;
    this.waveBannerSub.textContent = sub;
    this.waveBanner.className = `wave-banner wave-banner--${tone}`;
    this.battleIntro.classList.remove('is-playing', 'is-playing--b');
    this.restartAnimation(this.waveBanner, 'is-playing');
    this.announce(sub ? `${title}. ${sub}` : title);
  }

  announce(message: string): void {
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
    if (this.bannerSays(message)) return;
    this.toastEl.textContent = message;
    this.toastEl.classList.toggle('toast--warning', tone === 'warning');
    this.toastEl.classList.toggle('toast--success', tone === 'success');
    this.toastEl.classList.add('is-visible');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('is-visible'), 2400);
  }

  private bannerSays(message: string): boolean {
    const showing = performance.now() - this.bannerShownAt < BANNER_MS && this.waveBannerSub.textContent === message;
    return showing || this.bannerQueue.some((queued) => queued.sub === message);
  }

  livesLost(): void {
    this.restartAnimation(this.livesStat, 'is-hit');
  }

  lastStand(): void {
    this.restartAnimation(this.lives, 'is-sallied');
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
    this.ending.classList.remove('is-opening');
    this.freeHeading.textContent = 'Free pick';
    this.copyButton.hidden = false;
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
    this.showArmsCard(run);
    this.endingTrack.innerHTML = renderTrack(run);
    this.endingEarnings.hidden = !reward || !run.earned;
    this.endingEarnings.innerHTML = reward && run.earned ? renderEarnings(run.earned, run.carried) : '';
    this.endingFree.hidden = this.endingMarket.hidden = this.endingMarch.hidden = this.endingPledge.hidden = !reward;
    this.endingMiniArms.hidden = true;
    this.endingStatus.textContent = '';
    this.hideHonourToast();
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

  showOpening(run: RunState, daily: boolean): void {
    this.ending.hidden = false;
    this.built = [];
    this.openingOffer = run.offer;
    this.openingPreviews = run.offer.map((reward) => previewReward(reward, run, this.built, PREVIEW_LINES));
    this.showSeed(run.seed, '', daily);
    this.copyButton.hidden = true;
    this.syncBackdrop();
    this.ending.classList.remove('is-defeat', 'is-victory', 'is-reward');
    this.ending.classList.add('is-opening');
    const first = levelName(run.battles[0]);
    this.endingTitle.textContent = `Before ${first}`;
    this.freeHeading.textContent = OPENING_PICKS === 1 ? 'A boon for the road' : 'Boons for the road';
    this.marchLabel.textContent = `March to ${first}`;
    this.armsCard.hidden = true;
    this.endingHead.append(this.seedLine);
    this.endingTrack.innerHTML = renderTrack(run);
    this.endingEarnings.hidden = this.endingMarket.hidden = this.endingPledge.hidden = this.endingReport.hidden = this.endingActions.hidden = true;
    this.endingFree.hidden = this.endingMarch.hidden = false;
    this.endingEarnings.innerHTML = this.endingShop.innerHTML = this.endingSummary.innerHTML = '';
    this.endingStatus.textContent = '';
    this.hideHonourToast();
    this.endingRewards.classList.add('is-arriving');
    this.renderOpening(run);
    this.endingCard.scrollTop = 0;
    this.endingCard.tabIndex = -1;
    this.endingCard.focus({ preventScroll: true });
  }

  updateOpening(run: RunState, message: string): void {
    const key = focusKey(document.activeElement as HTMLElement | null);
    const { lives } = this.shownReward;
    this.endingRewards.classList.remove('is-arriving');
    this.renderOpening(run, true);
    this.restartAnimation(this.endingMiniArms, 'is-charged');
    window.clearTimeout(this.chargePopTimer);
    this.chargePopTimer = window.setTimeout(() => this.endingMiniArms.classList.remove('is-charged'), ARMS_POP_MS);
    const livesShown = this.endingDetail.querySelector<HTMLElement>('.ending__lives');
    if (livesShown && run.lives > lives) this.restartAnimation(livesShown, 'is-gained');
    const target = key ? this.endingCard.querySelector<HTMLElement>(key) : null;
    if (target) target.focus({ preventScroll: true });
    this.endingStatus.textContent = message;
  }

  private renderOpening(run: RunState, glint = false): void {
    this.rewardRun = run;
    this.renderMiniArms(run, glint, true);
    const left = openingPicksLeft(run);
    const offer = this.openingOffer;
    this.endingRewards.classList.toggle('is-taken', left === 0);
    this.endingRewards.innerHTML = offer
      .map((reward, i) => {
        const taken = openingTaken(run, reward);
        const closed = taken || left === 0;
        const preview = closed ? this.openingPreviews[i] : previewReward(reward, run, this.built, PREVIEW_LINES);
        return renderReward(reward, i, closed, taken, preview, openingKind(reward));
      })
      .join('');
    this.shownReward = { lives: run.lives, freeTaken: left === 0 };
    this.endingDetail.innerHTML = `The castle has <span class="ending__lives">${countLives(run.lives)}</span> to last all ${countWord(run.battles.length)} battles.`;
    this.freeNote.textContent = left ? `Choose ${countWord(left)}${left < OPENING_PICKS ? ' more' : ''}` : '';
    const chosen = offer.filter((reward) => openingTaken(run, reward)).map((reward) => describeReward(reward).name);
    this.marchButton.disabled = left > 0;
    this.marchNote.textContent = left ? `Choose ${boonsToChoose(left)} first.` : `You march with ${chosen.join(' and ')}.`;
  }

  updateReward(run: RunState, message: string): void {
    const key = focusKey(document.activeElement as HTMLElement | null);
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

  honourGained(h: HonourKind): void {
    const run = this.rewardRun;
    if (!run || this.ending.hidden) return;
    const spec = HONOURS[h];
    this.renderMiniArms(run, true);
    this.endingMiniArms.querySelector(`[data-honour="${h}"]`)?.classList.add('is-fresh');
    this.restartAnimation(this.endingMiniArms, 'is-honoured');
    window.clearTimeout(this.honourPopTimer);
    this.honourPopTimer = window.setTimeout(() => this.endingMiniArms.classList.remove('is-honoured'), ARMS_POP_MS);
    const livery = liveryOf(armsOf(run.boons));
    const toast = this.honourToast;
    toast.style.setProperty('--ribbon', tinctureCss(livery?.colour ?? 'azure'));
    toast.style.setProperty('--ribbon-ink', tinctureCss(livery?.metal ?? 'or'));
    toast.style.setProperty('--toast-top', `${Math.max(this.endingHead.offsetTop + this.endingHead.offsetHeight, this.endingCard.scrollTop + 12)}px`);
    toast.style.setProperty('--toast-left', `${this.endingHead.offsetLeft}px`);
    toast.innerHTML = `${medalsSvg([h], livery).replace('class="medal"', 'class="medal is-new"')}<strong>${spec.name}</strong><span>${spec.rule}</span>`;
    toast.hidden = false;
    this.endingCard.classList.add('is-proclaiming');
    this.restartAnimation(this.honourToast, 'is-showing');
    window.clearTimeout(this.honourToastTimer);
    this.honourToastTimer = window.setTimeout(() => this.hideHonourToast(), HONOUR_TOAST_MS);
    this.endingStatus.textContent = `${this.endingStatus.textContent} ${spec.name}: ${spec.rule}`.trim();
  }

  private hideHonourToast(): void {
    window.clearTimeout(this.honourToastTimer);
    this.honourToast.hidden = true;
    this.honourToast.classList.remove('is-showing');
    this.endingCard.classList.remove('is-proclaiming');
  }

  private renderMiniArms(run: RunState, glint = false, bare = false): void {
    this.endingMiniArms.hidden = run.boons.length === 0 && !bare;
    if (this.endingMiniArms.hidden) {
      this.endingMiniArms.innerHTML = '';
      return;
    }
    const arms = armsOf(run.boons);
    const medals = arms.honours.length ? `<span class="ending__medals">${medalsSvg(arms.honours, liveryOf(arms))}</span>` : '';
    this.endingMiniArms.innerHTML = shieldSvg(arms, { size: 'mini', glint }) + medals;
  }

  private showArmsCard(run: RunState): void {
    const shown = run.status !== 'reward' && run.boons.length > 0;
    this.armsCard.hidden = !shown;
    (shown ? this.armsCardText : this.endingHead).append(this.seedLine);
    if (!shown) return;
    const arms = armsOf(run.boons);
    const livery = liveryOf(arms);
    this.armsCardShield.innerHTML = shieldSvg(arms, { size: 'large' });
    this.armsCardHeading.textContent = run.status === 'lost' ? 'The arms you bore' : 'Your arms';
    this.armsCardBlazon.textContent = blazonOf(arms);
    this.armsCardHonours.hidden = arms.honours.length === 0;
    this.armsCardHonours.innerHTML = arms.honours.map((h) => `<li>${medalsSvg([h], livery)}<span>${HONOURS[h].name}</span></li>`).join('');
    const reserve = arms.hidden.length;
    this.armsCardReserve.hidden = reserve === 0;
    this.armsCardReserve.textContent = `Plus ${reserve} more ${reserve === 1 ? 'boon' : 'boons'} the shield has no room for.`;
  }

  private renderPledge(run: RunState): void {
    const veteran = run.veteran
      ? `<button type="button" class="pledge__veteran" data-veteran aria-pressed="${run.veteran.enlisted}"><span class="pledge__icon" aria-hidden="true">${icon(run.veteran.kind)}${icon('laurel', 'pledge__laurel')}</span><span class="pledge__who"><span class="visually-hidden">Enlist </span>${veteranLabel(run.veteran)}</span><span class="pledge__state" aria-hidden="true">${run.veteran.enlisted ? 'Enlisted' : 'Left behind'}</span></button>`
      : '';
    const vows = [null, ...VOW_ORDER]
      .map((id) => {
        const checked = id === run.vow;
        const label = id ? `${VOWS[id].name}<span class="pledge__stakes">${icon('crown', 'pledge__crown')}${stakesOf(id)}</span>` : 'No vow';
        return `<button type="button" role="radio" class="pledge__vow" data-vow="${id ?? ''}" aria-checked="${checked}" tabindex="${checked ? 0 : -1}">${label}</button>`;
      })
      .join('');
    this.pledgeBody.innerHTML = `${veteran}<div class="pledge__vows" role="radiogroup" aria-label="Vow for the next battle">${vows}</div><p class="pledge__terms">${vowTerms(run.vow)}</p>`;
  }

  private onVowKey(e: KeyboardEvent): void {
    const step = CHOICE_KEY_STEPS[e.key];
    const current = (e.target as HTMLElement).closest<HTMLElement>('[data-vow]');
    if (step === undefined || !current) return;
    e.preventDefault();
    const chips = [...this.pledgeBody.querySelectorAll<HTMLElement>('[data-vow]')];
    const target = chips[(chips.indexOf(current) + step + chips.length) % chips.length];
    target.focus();
    this.actions.swearVow(vowOf(target));
  }

  denyMarch(): void {
    this.restartAnimation(this.marchNote, 'is-denied');
  }

  denyPurchase(index: number | null, message: string): void {
    const price = index === null ? null : this.endingShop.querySelector<HTMLElement>(`[data-shop="${index}"] .ware__price`);
    if (price) this.restartAnimation(price, 'is-denied');
    this.endingStatus.textContent = message;
  }

  private revealMarket(): void {
    this.revealInCard(this.endingMarket);
  }

  private revealInCard(el: HTMLElement): void {
    const card = this.endingCard.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    const visibleBottom = card.bottom - this.endingMarch.offsetHeight;
    if (box.bottom <= visibleBottom) return;
    const top = this.endingCard.scrollTop + box.top - card.top - 8;
    this.endingCard.scrollTo({ top, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  }

  denyRestock(message: string): void {
    this.restartAnimation(this.restock, 'is-denied');
    this.endingStatus.textContent = message;
  }

  private renderMarket(run: RunState): void {
    this.rewardRun = run;
    this.renderMiniArms(run);
    this.renderPledge(run);
    const taken = run.freeChoice;
    this.endingRewards.classList.toggle('is-taken', run.freeTaken);
    const preview = (reward: Reward) => previewReward(reward, run, this.built, PREVIEW_LINES);
    this.endingRewards.innerHTML = run.offer.map((reward, i) => renderReward(reward, i, run.freeTaken, i === taken, run.freeTaken ? [] : preview(reward))).join('');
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
    const spend = run.crowns ? ` Spend ${run.crowns === 1 ? 'it' : 'them'} in battle on ${spendHint(run, isTouchUi())}.` : '';
    const travel = run.crowns ? `Your ${countCrowns(run.crowns)} ${run.crowns === 1 ? 'travels' : 'travel'} with you.${spend}` : 'Ready when you are.';
    const sworn = run.vow ? ` Sworn: ${VOWS[run.vow].name}.` : '';
    this.marchNote.textContent = (run.freeTaken ? travel : 'Take your free reward first.') + sworn;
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
    this.rewardRun = null;
    this.hideHonourToast();
    this.syncBackdrop();
  }

  showTitle(run: RunState | null, records: RunRecords, seeds: TitleSeeds): void {
    this.clearBanners();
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
    this.showCrest(records);
    this.showRoll(records);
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

  private showCrest(records: RunRecords): void {
    const win = lastWin(records);
    if (!win) {
      this.titleCrest.innerHTML = this.kingsCrest;
      return;
    }
    const arms = armsOf(win.boons);
    this.titleCrest.innerHTML = shieldSvg(arms, { size: 'large', titles: false, label: `Your arms from ${seedName(win.seed)}: ${blazonOf(arms)}` });
  }

  private showRoll(records: RunRecords): void {
    const shown = document.documentElement.classList.contains(COMPACT_UI_CLASS) ? ROLL_SHOWN_COMPACT : ROLL_SHOWN;
    const entries = (records.roll ?? []).slice(0, shown);
    const line = describeRecords(records);
    this.rollEntries = entries;
    byId('records').textContent = line;
    this.roll.hidden = !line && entries.length === 0;
    this.roll.classList.toggle('has-arms', entries.length > 0);
    this.rollList.innerHTML = entries
      .map((entry, i) => {
        const crown = entry.won ? icon('crown', 'roll__crown') : '';
        const shield = shieldSvg(armsOf(entry.boons), { size: 'tiny', label: describeRollEntry(entry) });
        return `<li><button type="button" class="roll__entry ${entry.won ? 'is-won' : 'is-fallen'}" data-roll="${i}">${shield}${crown}</button></li>`;
      })
      .join('');
    const win = lastWin(records);
    this.rollIdle = win ? `Your crest bears the arms you won with on ${seedName(win.seed)}.` : '';
    this.rollCaption.textContent = this.rollIdle;
  }

  private captionRoll(target: Element): void {
    const entry = this.rollEntries[Number(target.closest<HTMLElement>('[data-roll]')?.dataset.roll)];
    this.rollCaption.textContent = entry ? describeRollEntry(entry) : this.rollIdle;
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
    const level = state.ambience ?? 'full';
    const ambience = `${level}:${state.muted}:${!!state.brightNights}`;
    if (ambience !== this.shownAmbience) {
      this.shownAmbience = ambience;
      for (const choice of this.ambienceChoices) {
        const checked = choice.dataset.ambience === level;
        choice.setAttribute('aria-checked', String(checked));
        choice.tabIndex = checked ? 0 : -1;
      }
      const silenced = state.muted && !this.menuAmbience.hidden;
      this.menuAmbienceNote.hidden = !silenced;
      this.menuAmbience.classList.toggle('is-inert', silenced);
      if (silenced) this.menuAmbience.setAttribute('aria-describedby', this.menuAmbienceNote.id);
      else this.menuAmbience.removeAttribute('aria-describedby');
      showSetting(this.menuNights, !!state.brightNights);
    }
  }

  private onChoiceKey(e: KeyboardEvent, choices: readonly HTMLButtonElement[], apply: (choice: HTMLButtonElement) => void): void {
    const step = CHOICE_KEY_STEPS[e.key];
    if (step === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    const focused = choices.indexOf(e.target as HTMLButtonElement);
    const from = focused >= 0 ? focused : choices.findIndex((c) => c.getAttribute('aria-checked') === 'true');
    const target = choices[(from + step + choices.length) % choices.length];
    target.focus();
    apply(target);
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
    this.renderNotes(game);
    this.setHtml('herald', this.herald, renderHerald(game, this.timingSizers));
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
    const veteran = game.veteran;
    this.app.style.setProperty('--tiles', String(game.loadout.towers.length + (veteran ? 1 : 0)));
    this.armory.replaceChildren();
    this.forgeButtons.clear();
    this.veteranForge = null;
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
    if (veteran) this.addVeteranForge(veteran);
  }

  private addVeteranForge(order: VeteranOrder): void {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'forge forge--veteran';
    button.setAttribute('aria-pressed', 'false');
    button.innerHTML = `<kbd>V</kbd><span class="forge__icon forge__icon--veteran">${icon(order.kind)}${icon('laurel', 'forge__laurel')}</span><span class="forge__name">Veteran ${veteranRank(order)}</span><span class="forge__cost">Free</span><span class="forge__desc">${veteranRecord(order)}</span>`;
    button.addEventListener('click', () => this.actions.toggleVeteran());
    this.armory.appendChild(button);
    this.veteranForge = { button, pressed: null, disabled: null };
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
    this.buildTreasury(game);
    this.app.style.setProperty('--ability-rows', String(game.loadout.abilities.length + 1));
    this.app.style.setProperty('--treasury', this.treasury ? '1' : '0');
  }

  private buildTreasury(game: Game): void {
    this.treasury = null;
    if (!game.loadout.crowns) return;
    const root = document.createElement('div');
    root.className = 'treasury';
    const muster = game.loadout.abilities.length
      ? `<button type="button" class="treasury__action" data-treasury="muster"><kbd>T</kbd><span class="treasury__name">Muster</span><span class="treasury__terms"></span></button>`
      : '';
    root.innerHTML = `<button type="button" class="treasury__toggle" aria-expanded="false" aria-controls="treasury-menu">${icon('crown', 'treasury__crown')}<span class="treasury__badge" aria-hidden="true"></span></button>
      <div id="treasury-menu" class="treasury__menu" role="group" aria-label="Treasury">
        <p class="treasury__purse">${icon('crown', 'treasury__icon')}<span></span></p>
        <button type="button" class="treasury__action" data-treasury="levy"><kbd>G</kbd><span class="treasury__name">Levy</span><span class="treasury__terms"></span></button>
        ${muster}
      </div>`;
    const toggle = root.querySelector<HTMLButtonElement>('.treasury__toggle')!;
    toggle.addEventListener('click', () => this.toggleTreasury());
    root.querySelector('.treasury__menu')!.addEventListener('click', (e) => {
      const action = (e.target as HTMLElement).closest<HTMLElement>('[data-treasury]')?.dataset.treasury;
      if (!action) return;
      this.closeTreasury();
      if (action === 'levy') this.actions.levy();
      else this.actions.musterReserves();
    });
    this.abilityBar.appendChild(root);
    this.treasury = {
      root,
      toggle,
      badge: root.querySelector('.treasury__badge')!,
      purse: root.querySelector('.treasury__purse span')!,
      levy: root.querySelector('[data-treasury="levy"]')!,
      muster: root.querySelector('[data-treasury="muster"]'),
      shown: '',
    };
  }

  private updateTreasury(game: Game, state: HudState): void {
    const t = this.treasury;
    if (!t) return;
    if ((state.buildKind || state.abilityKind || state.marking || state.veteranArmed) && this.treasuryOpen) this.closeTreasury();
    const canLevy = game.canLevy();
    const canMuster = game.canMusterReserves();
    const key = `${game.crownsLeft}|${game.leviesLeft}|${canLevy}|${canMuster}|${game.over}`;
    if (key === t.shown) return;
    t.shown = key;
    t.badge.textContent = String(game.crownsLeft);
    t.toggle.setAttribute('aria-label', `Treasury: ${countCrowns(game.crownsLeft)}`);
    t.purse.textContent = `${countCrowns(game.crownsLeft)} in the purse`;
    offer(t.levy, canLevy, `${countCrowns(LEVY_CROWNS)} → ${LEVY_GOLD} gold · ${game.leviesLeft} left`, levyRefusal(game));
    if (t.muster) offer(t.muster, canMuster, `${countCrowns(MUSTER_CROWNS)} · ready every ability`, musterRefusal(game));
  }

  private addAbilityButton(slot: AbilitySlot, key: string, glyph: IconName, name: string, description: string, onClick: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ability';
    button.title = description;
    button.setAttribute('aria-pressed', 'false');
    button.innerHTML = `<span class="ability__fill"></span><kbd>${key}</kbd><span class="ability__name">${icon(glyph)}<span class="ability__label">${name}</span></span><span class="ability__count" role="img" hidden></span><span class="ability__time"></span>`;
    button.addEventListener('click', onClick);
    this.abilityBar.appendChild(button);
    this.abilityButtons.set(slot, {
      button,
      fill: button.querySelector('.ability__fill')!,
      time: button.querySelector('.ability__time')!,
      count: button.querySelector('.ability__count')!,
      charge: NaN,
      charges: NaN,
      status: '',
      ready: null,
      pressed: null,
    });
    return button;
  }

  private updateArmory(game: Game, state: HudState): void {
    if (!!game.veteran !== !!this.veteranForge) this.buildArmory(game);
    const vf = this.veteranForge;
    if (vf) {
      if (state.veteranArmed !== vf.pressed) {
        vf.pressed = state.veteranArmed;
        vf.button.setAttribute('aria-pressed', String(state.veteranArmed));
      }
      if (game.over !== vf.disabled) {
        vf.disabled = game.over;
        vf.button.disabled = game.over;
      }
    }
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
      const pressed = state.buildKind === kind && !state.veteranArmed;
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
      const charges = mark ? Number(ready) : game.abilityCharges[slot];
      if (ready !== ability.ready) {
        ability.ready = ready;
        ability.button.disabled = !ready;
        ability.button.classList.toggle('is-ready', ready);
      }
      if (charges !== ability.charges) {
        if (charges > ability.charges) this.restartAnimation(ability.button, 'just-ready');
        ability.charges = charges;
        const max = mark ? 1 : game.maxCharges(slot);
        ability.count.hidden = max <= 1;
        if (max > 1) {
          ability.count.innerHTML = '<i></i>'.repeat(charges) + '<i class="is-spent"></i>'.repeat(max - charges);
          ability.count.setAttribute('aria-label', `${charges} of ${max} charges`);
        }
      }
      const pressed = mark ? state.marking : state.abilityKind === slot;
      if (pressed !== ability.pressed) {
        ability.pressed = pressed;
        ability.button.setAttribute('aria-pressed', String(pressed));
      }
      const charge = left > 0 ? Math.floor((1 - left / cooldown) * 1000) : 1000;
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
      this.reachNotes = null;
      this.costButtons = [];
      this.rendered.delete('inspector');
      return;
    }
    const refund = game.sellValue(tower);
    const windy = game.windFrom !== null;
    if (!isUnchanged(this.inspected, tower, refund, game.night, windy)) {
      if (this.inspected?.tower !== tower) this.rendered.delete('inspector');
      this.inspected = { tower, stats: tower.stats, buff: tower.buff, tier: tower.tier, branch: tower.branch, mode: tower.targetMode, invested: tower.invested, refund, night: game.night, windy };
      if (this.setHtml('inspector', this.inspector, renderInspector(game, tower))) {
        this.inspectorChangedAt = performance.now();
        this.sellArmedAt = 0;
        this.shownVeteranKills = NaN;
        this.reachNotes = this.inspector.querySelector<HTMLElement>('.reach-notes');
        this.shownReach = STALE;
        this.costButtons = [...this.inspector.querySelectorAll<HTMLButtonElement>('[data-cost]')].map((button) => ({
          button,
          cost: Number(button.dataset.cost),
          afford: NaN,
          shortfall: NaN,
        }));
      }
    }
    this.updateReachNotes(game, tower);
    this.updateVeteranKills(game, tower);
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

  private updateReachNotes(game: Game, tower: Tower): void {
    if (!this.reachNotes) return;
    const lit = game.night && !tower.dark && TOWERS[tower.kind].projectile ? game.litBy(tower.x, tower.z) : null;
    const key = `${tower.dark}|${lit}|${game.windFrom}`;
    if (key === this.shownReach) return;
    this.shownReach = key;
    this.reachNotes.innerHTML = renderReachNotes(game, tower, lit);
  }

  private updateVeteranKills(game: Game, tower: Tower): void {
    const record = game.stats.towers.get(tower.id);
    if (!record?.veteranOf) return;
    const kills = record.kills + (record.carriedKills ?? 0);
    if (kills === this.shownVeteranKills) return;
    this.shownVeteranKills = kills;
    const shown = this.inspector.querySelector('.veteran-line__kills');
    if (shown) shown.textContent = countKills(kills);
  }

  private updateActionBar(game: Game, state: HudState): void {
    const kind = state.buildKind ?? state.abilityKind ?? (state.marking ? 'mark' : null);
    const veteran = state.veteranArmed && game.veteran?.kind === state.buildKind ? game.veteran : null;
    const cost = state.buildKind ? game.costOf(state.buildKind) : NaN;
    if (kind === this.actionKind && Object.is(cost, this.actionCost) && !!veteran === this.actionVeteran) return;
    this.actionKind = kind;
    this.actionCost = cost;
    this.actionVeteran = !!veteran;
    this.actionBar.hidden = kind === null;
    this.dock.classList.toggle('is-acting', kind !== null);
    this.app.classList.toggle('is-acting', kind !== null);
    if (veteran) {
      this.setHtml('action-info', this.actionInfo, renderActionInfo(veteran.kind, `Veteran ${veteranRank(veteran)}`, veteranRecord(veteran), 0));
    } else if (state.buildKind) {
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

function isUnchanged(seen: InspectedTower | null, tower: Tower, refund: number, night: boolean, windy: boolean): boolean {
  return (
    !!seen &&
    seen.tower === tower &&
    seen.stats === tower.stats &&
    seen.buff === tower.buff &&
    seen.tier === tower.tier &&
    seen.branch === tower.branch &&
    seen.mode === tower.targetMode &&
    seen.invested === tower.invested &&
    seen.refund === refund &&
    seen.night === night &&
    seen.windy === windy
  );
}

function affordFraction(gold: number, cost: number): number {
  return cost ? Math.min(100, Math.floor((gold * 100) / cost)) : 100;
}

const CHOICE_KEY_STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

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

function renderRewardBody(reward: Reward, preview: string[], kind = rewardKind(reward)): string {
  const info = describeReward(reward);
  const lines = preview.length ? `<span class="reward__preview">${preview.map((line) => `<span>${line}</span>`).join('')}</span>` : '';
  return `${rewardGlyph(reward)}
    <span class="reward__head"><span class="reward__name">${info.name}</span> <span class="reward__kind">${kind}</span></span>
    <span class="reward__desc">${emphasize(info.description)}</span>
    ${lines}`;
}

function renderReward(reward: Reward, i: number, closed: boolean, taken: boolean, preview: string[], kind?: string): string {
  const state = taken ? ' is-chosen' : closed ? ' is-passed' : '';
  const marker = taken ? '<span class="reward__mark">Taken</span>' : closed ? '' : `<kbd>${i + 1}</kbd>`;
  return `<button type="button" class="reward reward--${reward.type}${state}" data-reward="${i}"${closed ? ' aria-disabled="true"' : ''}>
    ${renderRewardBody(reward, preview, kind)}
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

function openingKind(reward: Reward): string | undefined {
  return reward.type === 'boon' ? `For ${boonTarget(BOONS[reward.id].scope)}` : undefined;
}


function renderEarnings(earned: Earnings, carried: number): string {
  const perfect = earningsFor(1, 1, 0).livesKept;
  const gain = (text: string) => `<span>${text}</span>`;
  const loss = (text: string) => `<span class="earnings__loss">${text}</span>`;
  const parts = [gain(`+${earned.win}&nbsp;victory`)];
  if (earned.livesKept >= perfect) parts.push(gain(`+${earned.livesKept}&nbsp;no lives lost`));
  else if (earned.livesKept) parts.push(gain(`+${earned.livesKept}&nbsp;only ${earned.leaks ? countLives(earned.leaks) : 'a few lives'} lost`));
  if (earned.early) parts.push(gain(`+${earned.early}&nbsp;for calling waves early`));
  const vow = earned.vow;
  if (vow?.kept) parts.push(gain(`+${vow.crowns}&nbsp;kept ${VOWS[vow.id].name}`));
  else if (vow && vow.crowns < 0) parts.push(loss(`−${-vow.crowns}&nbsp;broke ${VOWS[vow.id].name}`));
  if (earned.spent) parts.push(loss(`−${earned.spent}&nbsp;spent in battle`));
  const before = carried + earned.spent;
  if (before) parts.push(gain(`+${before}&nbsp;saved from before`));
  const tips: string[] = [];
  if (vow && !vow.kept && vow.crowns === 0) tips.push(vow.id === 'third-bell' ? `${VOWS[vow.id].name} needs ${THIRD_BELL_CALLS} early calls` : `${VOWS[vow.id].name} was not kept`);
  if (earned.livesKept < perfect) tips.push(`a flawless defense pays&nbsp;+${perfect}`);
  const callsPerCrown = [...Array(12).keys()].find((n) => earningsFor(1, 1, n).early > 0);
  if (!earned.early && callsPerCrown) tips.push(`every ${callsPerCrown} waves you call early adds&nbsp;+1`);
  const tip = tips.length ? `<span class="earnings__tip">Next time: ${tips.join('; ')}.</span>` : '';
  const headline = before ? `${countCrowns(earned.total + carried)} to spend` : `${countCrowns(earned.total)} earned`;
  return `<p>${icon('crown', 'earnings__icon')}<span><strong>${headline}</strong> <span class="earnings__parts">${parts.join('<span aria-hidden="true"> · </span>')}</span></span></p>${tip}`;
}

function rewardDetail(run: RunState): string {
  const lives = `The castle has <span class="ending__lives">${countLives(run.lives)}</span> left.`;
  if (!run.freeTaken) return `${lives} Take one reward for free, then spend your Crowns at the market.`;
  if (run.crowns) return `${lives} Spend your Crowns, or march on and keep them.`;
  return `${lives} Nothing left to spend. March on when ready.`;
}

function rewardGlyph(reward: Reward): string {
  if (reward.type === 'boon') return `<span class="reward__glyph reward__glyph--arms">${chargeGlyph(reward.id)}</span>`;
  return icon(reward.kind, 'reward__glyph');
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
  return text.replace(/(\d+%|\d+ (?:more )?gold|\d+ lives?|twice|double|two charges|[\d.]+ paces|\d+ seconds)/g, '<strong>$1</strong>');
}

function describeRecords(records: RunRecords): string {
  if (!records.finished) return '';
  const fought = `${records.finished} ${records.finished === 1 ? 'run' : 'runs'} fought`;
  if (records.won) return `${fought}, ${records.won} won.`;
  return `${fought}, none won yet. Furthest: battle ${records.bestBattle} of ${RUN_LENGTH}.`;
}

function describeSavedRun(run: RunState): string {
  if (run.status === 'opening') return `Your run has not marched yet. Continue to choose ${boonsToChoose(openingPicksLeft(run))} before ${levelName(run.battles[0])}.`;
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

function timingStack(now: string, sizers: readonly string[]): string {
  return `<div class="herald__timing"><div class="herald__timing-now">${now}</div>${sizers.map((sizer) => `<div class="herald__timing-sizer" aria-hidden="true">${sizer}</div>`).join('')}</div>`;
}

function dayMarks(game: Game, number: number): string {
  const day = game.day;
  if (!day) return '';
  const part = game.partOf(number);
  const turns = number === 1 || part !== game.partOf(number - 1);
  const sky = turns ? `<span class="herald__sky" title="${part === 'night' ? 'Night falls' : DAY_WORDS[part]}">${icon(part)}<span class="visually-hidden">, ${SKY_MARKS[part]}</span></span>` : '';
  const wind = number === day.turnAt ? `<span class="herald__wind" title="The wind turns">${icon('vane')}<span class="visually-hidden">, the wind turns</span></span>` : '';
  return sky || wind ? `<span class="herald__day">${sky}${wind}</span>` : '';
}

function dayNotes(game: Game): string {
  if (!game.day) return '';
  const number = game.wavesStarted + 1;
  const notes: string[] = [];
  if (game.windTurnsAt === number) notes.push(`<p class="day-note">${icon('vane', 'day-note__icon')}<span>${windNearNote()}</span></p>`);
  if (number < game.totalWaves && game.partOf(number) !== 'night' && game.partOf(number + 1) === 'night') {
    notes.push(`<p class="day-note">${icon('night', 'day-note__icon')}<span>${nightNearNote()}</span></p>`);
  }
  return notes.join('');
}

function renderHerald(game: Game, sizers: readonly string[]): string {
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
    const timing = state === 'next' ? timingStack(sizers[i] ?? renderTiming(game, wave), sizers) : '';
    return `<li class="herald__wave is-${state}"><span class="herald__number">${number}${status}</span><span class="herald__marks">${marks}${dayMarks(game, number)}</span>${timing}</li>`;
  });
  if (!game.nextWave && rows.length) rows.push(`<li class="herald__wave herald__wave--spacer" aria-hidden="true">${timingStack('', sizers)}</li>`);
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

  const base = baseReachOf(tower);
  const alone = tower.buff.range > 0 ? `<p class="boost">Standing alone: range ${tower.stats.range.toFixed(1)} → ${base.toFixed(1)}.</p>` : '';
  const record = game.stats.towers.get(tower.id);
  const veteran = record?.veteranOf
    ? `<p class="veteran-line">${icon('laurel', 'veteran-line__icon')}<span>Veteran of ${levelName(record.veteranOf)} · <span class="veteran-line__kills">${countKills(record.kills + (record.carriedKills ?? 0))}</span></span></p>`
    : '';

  return `
    <header${rank ? ' class="is-ranked"' : ''}>
      <h2>${spec.name}</h2>
      ${rank ? `<p class="rank">${rank}</p>` : ''}
      <button type="button" class="close" data-action="close" aria-label="Close">×</button>
    </header>
    <dl class="stats">${statRows(tower.stats)}</dl>
    ${veteran}
    <div class="brief"><p class="brief__stats">${statLine(tower.stats)}</p>${targetCycle}</div>
    ${boostLine(game, tower)}
    ${alone}
    <div class="reach-notes"></div>
    ${targeting}
    ${upgradeSection}
    ${renderSellButton(game.sellValue(tower), tower.invested)}`;
}

function renderReachNotes(game: Game, tower: Tower, lit: LightKind | null): string {
  const spec = TOWERS[tower.kind];
  const base = baseReachOf(tower);
  const night = game.night && spec.projectile ? renderNightReach(tower, base, lit) : '';
  const wind = game.windFrom !== null && spec.projectile === 'arrow' ? `<p class="boost boost--wind">${windReachLine(game.windFrom, reachOf(tower))}</p>` : '';
  return wind + night;
}

function renderNightReach(tower: Tower, base: number, lit: LightKind | null): string {
  const shown = (on: boolean) => (on ? '' : ' aria-hidden="true"');
  const darkReach = reachOf(tower.dark ? tower : { ...tower, dark: true });
  return `<div class="reach-night"><p class="boost boost--dark"${shown(tower.dark)}>${darkLine(base, darkReach)}</p><p class="boost boost--lit"${shown(lit !== null)}>${litLine(lit ?? 'castle')}</p></div>`;
}

function boostLine(game: Game, tower: Tower): string {
  const { damage, rate, banners, relayed } = tower.buff;
  if (!damage && !rate) return '';
  const gains = [damage ? `+${percent(damage)} damage` : '', rate ? `+${percent(rate)} fire rate` : ''].filter(Boolean).join(', ');
  const stacked = game.honours.has('steward') ? ' (Steward’s Honour stacks them)' : '';
  const source = relayed ? 'Inspired down the Chain of Beacons' : banners > 1 ? `Inspired by ${banners} War Banners${stacked}` : 'Inspired by a War Banner';
  return `<p class="boost">${source}: ${gains}.</p>`;
}

function renderSellButton(refund: number, invested: number): string {
  const full = refund > 0 && refund === invested ? '<span class="sell__note">full refund</span>' : '';
  const label = refund
    ? `<span>Sell<span class="sell__for"> for</span> ${refund}g</span>${full}`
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
  const sally = game.stats.lastStand;
  const totalDamage = records.reduce((sum, r) => sum + r.damage, 0) + game.stats.abilityDamage + (sally?.damage ?? 0);
  const rows = records.slice(0, 6).map((r, i) => {
    const spec = TOWERS[r.kind];
    const name = r.branch === null ? spec.name : `${spec.branches[r.branch].name} ${roman(r.tier)}`;
    const share = totalDamage ? Math.round((r.damage / totalDamage) * 100) : 0;
    const mvp = i === 0 && r.damage > 0;
    const veteran = r.veteranOf ? `${icon('laurel', 'veteran__icon')}<span class="visually-hidden">Veteran </span>` : '';
    return `<tr${mvp ? ' class="is-mvp"' : ''}><td>${mvp ? icon('swords', 'mvp__icon') : ''}${veteran}${name}${r.sold ? ' <span class="muted">(sold)</span>' : ''}</td><td>${r.damage.toLocaleString()}</td><td>${r.kills}</td><td><span class="share" style="--share:${share}%;--i:${i}"></span></td></tr>`;
  });
  if (game.stats.abilityDamage) {
    const share = Math.round((game.stats.abilityDamage / totalDamage) * 100);
    rows.push(`<tr><td>Volleys</td><td>${game.stats.abilityDamage.toLocaleString()}</td><td>${game.stats.abilityKills}</td><td><span class="share" style="--share:${share}%;--i:${rows.length}"></span></td></tr>`);
  }
  if (sally) {
    const share = totalDamage ? Math.round((sally.damage / totalDamage) * 100) : 0;
    rows.push(`<tr class="is-sally"><td>The garrison’s sally</td><td>${sally.damage.toLocaleString()}</td><td>${sally.kills}</td><td><span class="share" style="--share:${share}%;--i:${rows.length}"></span></td></tr>`);
  }
  const towersHidden = Math.max(0, records.length - 6);

  const leaks = Array.from({ length: game.wavesStarted }, (_, i) => game.stats.leaksByWave[i] ?? 0);
  const maxLeak = Math.max(1, ...leaks);
  const leakBars = leaks
    .map((lost, i) => `<li title="Wave ${i + 1}: ${countLives(lost)} lost"><span style="--h:${(lost / maxLeak) * 100}%;--i:${i}"></span><small>${i + 1}</small></li>`)
    .join('');
  const totalLeaked = leaks.reduce((a, b) => a + b, 0);
  const nightLeaks = game.day ? leaks.reduce((sum, lost, i) => sum + (game.partOf(i + 1) === 'night' ? lost : 0), 0) : 0;
  const report = nightReport(game.stats, nightLeaks);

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
        ${report ? `<p class="summary__night">${icon('night', 'summary__night-icon')}<span>${report}</span></p>` : ''}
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
    const state = done ? 'done' : i === run.battle ? (run.status === 'lost' ? 'lost' : run.status === 'opening' ? 'next' : 'current') : i === revealedThrough ? 'next' : 'ahead';
    const label = i > revealedThrough ? 'Unknown road' : name;
    const status = TRACK_STATUS[state] ? `<span class="visually-hidden">, ${TRACK_STATUS[state]}</span>` : '';
    return `<li class="track__step track__step--${state}"><span class="track__mark" aria-hidden="true">${roman(i + 1)}</span><span class="track__name">${label}${status}</span></li>`;
  });
  return `<ol class="track" aria-label="Battles in this run">${steps.join('')}</ol>`;
}

function renderMenuArms(boons: readonly string[], arms: Arms, medals: string): string {
  const livery = liveryOf(arms);
  const honours = arms.honours
    .map((h) => `<li class="menu__honour"><span class="menu__medal" aria-hidden="true">${medalsSvg([h], livery)}</span><strong>${HONOURS[h].name}</strong><span>${HONOURS[h].rule}</span></li>`)
    .join('');
  const rows = summarizeBoons(boons)
    .map(({ id, count }) => `<li>${chargeGlyph(id)}<strong>${BOONS[id].name}</strong>${count > 1 ? ` ×${count}` : ''}<span>${BOONS[id].description}</span></li>`)
    .join('');
  return `<h3>Your arms</h3><div class="menu__arms">${shieldSvg(arms, { size: 'menu' })}${medals ? `<span class="medals">${medals}</span>` : ''}</div><ul>${honours}${rows}</ul>`;
}

function focusKey(focused: HTMLElement | null): string | null {
  const data = focused?.dataset;
  if (!data) return null;
  if (data.shop !== undefined) return `[data-shop="${data.shop}"]`;
  if (data.reward !== undefined) return `[data-reward="${data.reward}"]`;
  if (data.vow !== undefined) return `[data-vow="${data.vow}"]`;
  if (data.veteran !== undefined) return '[data-veteran]';
  return null;
}

function vowOf(chip: HTMLElement): VowId | null {
  return (chip.dataset.vow || null) as VowId | null;
}

function tinctureCss(t: keyof typeof TINCTURE_HEX): string {
  return `#${TINCTURE_HEX[t].toString(16).padStart(6, '0')}`;
}

function stakesOf(id: VowId): string {
  const { reward, penalty } = VOWS[id];
  return penalty ? `+${reward} / −${penalty}` : `+${reward}`;
}

function vowTerms(id: VowId | null): string {
  if (!id) return 'Swear a vow for the next battle and win Crowns by keeping it.';
  const { terms, reward, penalty } = VOWS[id];
  return `${terms} Keep it and win: +${countCrowns(reward)}.${penalty ? ` Break it: −${countCrowns(penalty)}.` : ''}`;
}

function veteranLabel(v: Veteran): string {
  return `Veteran ${veteranRank(v)} · ${countKills(v.kills)} at ${levelName(v.from)}`;
}

function spendHint(run: RunState, touch: boolean): string {
  const levy = touch ? 'a Levy' : 'a Levy (G)';
  if (!run.abilities.length) return levy;
  return `${levy} or Muster${touch ? '' : ' (T)'}`;
}

function offer(button: HTMLButtonElement, open: boolean, terms: string, refusal: string): void {
  button.setAttribute('aria-disabled', String(!open));
  const shown = button.querySelector('.treasury__terms')!;
  shown.textContent = open ? terms : refusal;
  shown.classList.toggle('is-refused', !open);
}

function levyRefusal(game: Game): string {
  if (game.over) return 'The battle is over.';
  if (game.crownsLeft < LEVY_CROWNS) return game.crownsLeft ? `A levy needs ${countCrowns(LEVY_CROWNS)}.` : 'The treasury is empty.';
  return 'Every levy is raised this battle.';
}

function musterRefusal(game: Game): string {
  if (game.over) return 'The battle is over.';
  if (game.crownsLeft < MUSTER_CROWNS) return `Muster needs ${countCrowns(MUSTER_CROWNS)}.`;
  return 'Every ability is already ready.';
}

function describeRollEntry(entry: RollEntry): string {
  const outcome = entry.won ? `held all ${RUN_LENGTH} battles, ${countLives(entry.lives)} left` : `${entry.abandoned ? 'laid down' : 'fell'} at battle ${entry.reached}`;
  const day = new Date(`${entry.day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return [seedName(entry.seed), outcome, day, blazonOf(armsOf(entry.boons))].join(' · ');
}

function veteranRank(v: Pick<VeteranOrder, 'kind' | 'branch' | 'tier'>): string {
  return rankName(v.kind, v.tier ? v.branch : null, v.tier);
}

function veteranRecord(order: VeteranOrder): string {
  const arrival = order.tier ? ` Arrives at rank ${roman(order.tier)}.` : '';
  return `${countKills(order.kills)} at ${levelName(order.from)}.${arrival}`;
}

function levelName(id: string): string {
  return LEVELS.find((l) => l.id === id)?.name ?? id;
}

function boonsToChoose(left: number): string {
  const more = left < OPENING_PICKS ? ' more' : '';
  return left === 1 && !more ? 'a boon' : `${countWord(left)}${more} ${left === 1 ? 'boon' : 'boons'}`;
}

function countWord(n: number): string {
  return ['no', 'one', 'two', 'three', 'four', 'five'][n] ?? String(n);
}

function countBoons(n: number): string {
  return `${n} ${n === 1 ? 'boon' : 'boons'}`;
}

function countKills(n: number): string {
  return `${n} ${n === 1 ? 'kill' : 'kills'}`;
}

function percent(n: number): string {
  return `${Math.round(n * 100)}%`;
}

function summarizeBoons(ids: readonly string[]): { id: string; count: number }[] {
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
