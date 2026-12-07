import type { EnemyKind, Lighting } from './data/types';
import {
  AMBIENCE,
  AMBIENCE_LEVELS,
  type AmbienceLevel,
  type BirdNote,
  BirdSinger,
  callLength,
  DAYPARTS,
  FIFTH,
  OwlKeeper,
  readAmbienceLevel,
  scheduleTolls,
  TOLL,
  TOLL_PARTIALS,
  tollPitch,
  tollStrikes,
  WAVE_CALL_GAP,
  WAVE_CALLS,
  type Wind,
  windTargets,
} from './soundscape';

export type Sound =
  | 'arrow'
  | 'shell'
  | 'frost'
  | 'boom'
  | 'hit'
  | 'kill'
  | 'build'
  | 'upgrade'
  | 'sell'
  | 'coin'
  | 'horn'
  | 'cleared'
  | 'heal'
  | 'volley'
  | 'freeze'
  | 'deny'
  | 'victory'
  | 'defeat'
  | 'clink'
  | 'thud'
  | 'mark'
  | 'bells'
  | 'shatter'
  | 'honour'
  | 'frozen'
  | 'toll'
  | 'splinter'
  | 'sally'
  | 'wound'
  | 'rehang'
  | 'nightfall'
  | 'gust'
  | 'owl';

export interface AmbienceScene {
  active: boolean;
  singing: boolean;
  wave: boolean;
  daypart: Lighting;
  gust: number;
  wind: Wind;
  windPan: number;
  river: number;
  lite: boolean;
}

export interface TollTiming {
  first: number;
  last: number;
}

export const NO_TOLL: TollTiming = { first: 0, last: 0 };

const MIN_GAP: Partial<Record<Sound, number>> = {
  arrow: 0.05,
  hit: 0.04,
  kill: 0.05,
  frost: 0.06,
  coin: 0.06,
  boom: 0.08,
  shell: 0.08,
  heal: 0.2,
  clink: 0.06,
  bells: 0.8,
  shatter: 0.05,
  frozen: 0.1,
  splinter: 0.06,
  sally: 0.5,
  wound: 0.5,
  rehang: 0.05,
  nightfall: 2,
  gust: 2,
  owl: 6,
};
const NO_JITTER: ReadonlySet<Sound> = new Set<Sound>([
  'mark',
  'upgrade',
  'sell',
  'cleared',
  'victory',
  'defeat',
  'horn',
  'coin',
  'bells',
  'honour',
  'toll',
  'sally',
  'nightfall',
  'gust',
]);
const DETUNE_RANGE = 0.06;
const STORAGE_KEY = 'kus.audio';
const AMBIENCE_KEY = 'kus.ambience';
const MASTER_GAIN = 0.5;
const NOISE_SECONDS = 2;
const STOP_RAMP = 0.1;
const HUSH_SECONDS = 0.15;
const BUS_TIME_CONSTANT = 0.5;
const BIRDS_TIME_CONSTANT = 0.3;
const CRICKET_TIME_CONSTANT = 2;
const CRICKET_LINGER = 3;
const CRICKET_PAN = 0.4;
const BREATH = { share: 0.6, volume: 0.04 } as const;

class NodeGroup {
  readonly nodes: AudioNode[] = [];
  readonly sources: AudioScheduledSourceNode[] = [];

  node<T extends AudioNode>(node: T): T {
    this.nodes.push(node);
    return node;
  }

  source<T extends AudioScheduledSourceNode>(source: T): T {
    this.sources.push(source);
    return this.node(source);
  }

  retire(at: number, now: boolean): void {
    for (const source of this.sources) source.stop(at);
    const disconnect = () => {
      for (const node of this.nodes) node.disconnect();
    };
    if (now || this.sources.length === 0) disconnect();
    else this.sources[0].onended = disconnect;
  }
}

function fadeOut(param: AudioParam, now: number, seconds = STOP_RAMP): void {
  param.cancelScheduledValues(now);
  param.setValueAtTime(param.value, now);
  param.linearRampToValueAtTime(0, now + seconds);
}

interface River {
  group: NodeGroup;
  gain: GainNode;
  depth: GainNode;
}

interface Crickets {
  group: NodeGroup;
  gain: GainNode;
}

interface Bed {
  group: NodeGroup;
  fade: GainNode;
  bus: GainNode;
  windFilter: BiquadFilterNode;
  windGain: GainNode;
  windSwell: GainNode;
  windPanner: StereoPannerNode | null;
  birds: GainNode;
  night: GainNode;
  river: River | null;
  crickets: Crickets | null;
  cricketsOffAt: number | null;
}

export class Audio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private voiceOut: AudioNode | null = null;
  private detune = 1;
  private gainJitter = 1;
  private readonly lastPlayed = new Map<Sound, number>();
  private hidden = document.hidden;
  private bed: Bed | null = null;
  private lastTick = Number.NEGATIVE_INFINITY;
  private lastCallAt = Number.NEGATIVE_INFINITY;
  private tollFreeAt = 0;
  private readonly singer = new BirdSinger(Math.random);
  private readonly owl = new OwlKeeper(Math.random);
  private readonly windOut = { gain: 0, cutoff: 0 };
  muted: boolean;
  ambience: AmbienceLevel;

  constructor() {
    this.muted = localStorage.getItem(STORAGE_KEY) === 'muted';
    this.ambience = readAmbienceLevel(localStorage.getItem(AMBIENCE_KEY));
    const onGesture = () => this.sync(true);
    window.addEventListener('pointerdown', onGesture);
    window.addEventListener('keydown', onGesture);
    document.addEventListener('visibilitychange', () => this.setHidden(document.hidden));
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    localStorage.setItem(STORAGE_KEY, this.muted ? 'muted' : 'on');
    if (this.master) this.master.gain.value = this.muted ? 0 : MASTER_GAIN;
    this.sync(true);
    return this.muted;
  }

  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    this.sync(false);
  }

  setAmbience(level: AmbienceLevel): void {
    this.ambience = level;
    localStorage.setItem(AMBIENCE_KEY, level);
    if (level === 'off') this.stopBed();
  }

  play(sound: Sound, pan = 0, delay = 0): void {
    const ctx = this.context;
    if (this.muted || !ctx || ctx.state !== 'running') return;
    const start = ctx.currentTime + delay;
    if (start - (this.lastPlayed.get(sound) ?? Number.NEGATIVE_INFINITY) < (MIN_GAP[sound] ?? 0)) return;
    this.lastPlayed.set(sound, start);
    this.voice(!NO_JITTER.has(sound), this.output(ctx, pan, sound === 'owl' ? this.bed?.night : undefined));
    RECIPES[sound](this, start);
  }

  toll(livesAfter: number, livesLost: number): TollTiming {
    const ctx = this.context;
    if (this.muted || !ctx || ctx.state !== 'running') return NO_TOLL;
    const now = ctx.currentTime;
    const strikes = scheduleTolls(now, this.tollFreeAt, tollStrikes(livesAfter, livesLost));
    if (strikes.length === 0) return NO_TOLL;
    this.voice(false, this.master!);
    for (const { at, lives } of strikes) strike(this, at, tollPitch(lives));
    const last = strikes[strikes.length - 1].at;
    this.tollFreeAt = last + TOLL.gap;
    return { first: strikes[0].at - now, last: last - now };
  }

  waveCall(kind: EnemyKind, pan: number): void {
    const ctx = this.context;
    if (this.muted || !ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    if (t - this.lastCallAt < WAVE_CALL_GAP) return;
    this.lastCallAt = t;
    const call = WAVE_CALLS[kind];
    this.voice(false, this.output(ctx, pan));
    for (const blast of call.blasts) {
      const glide = blast.glide ?? 1;
      this.tone(call.timbre, blast.freq, blast.freq * glide, t + blast.at, blast.length, call.volume, call.attack);
      if (!call.fifth) continue;
      const fifth = blast.freq * FIFTH.ratio;
      this.tone(call.timbre, fifth, fifth * glide, t + blast.at + FIFTH.offset, blast.length, call.volume * FIFTH.volume, call.attack);
    }
    this.hiss('lowpass', call.breath, t, BREATH.share * callLength(call), BREATH.volume);
  }

  updateAmbience(scene: AmbienceScene): void {
    const ctx = this.context;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastTick < AMBIENCE.tickSeconds) return;
    this.lastTick = now;
    const level = AMBIENCE_LEVELS[this.ambience];
    if (this.muted || level === 0 || !scene.active || ctx.state !== 'running') {
      this.stopBed();
      return;
    }
    const bed = (this.bed ??= this.buildBed(ctx, now, level));
    const mood = DAYPARTS[scene.daypart];
    const { timeConstant } = AMBIENCE.wind;
    const wind = windTargets(scene.gust, scene.wind.strength, this.windOut);
    bed.windGain.gain.setTargetAtTime(wind.gain, now, timeConstant);
    bed.windFilter.frequency.setTargetAtTime(wind.cutoff, now, timeConstant);
    bed.windPanner?.pan.setTargetAtTime(scene.windPan, now, timeConstant);
    bed.bus.gain.setTargetAtTime(level * (scene.wave ? AMBIENCE.waveDuck : 1), now, BUS_TIME_CONSTANT);
    bed.birds.gain.setTargetAtTime(scene.singing ? 1 : 0, now, BIRDS_TIME_CONSTANT);
    this.tendRiver(ctx, bed, scene.river, now);
    this.tendCrickets(ctx, bed, scene.lite ? 0 : mood.crickets, now);
    const call = this.singer.tick(now, scene.singing, mood, scene.lite);
    if (call) this.chirp(ctx, bed, call.phrase, call.pan, now);
    const owlPan = this.owl.tick(now, mood);
    if (owlPan !== null) this.play('owl', owlPan);
  }

  resetAmbience(): void {
    const ctx = this.context;
    if (!ctx) return;
    const now = ctx.currentTime;
    this.singer.silence(now);
    const bed = this.bed;
    if (!bed) return;
    const fade = bed.fade.gain;
    fadeOut(fade, now);
    fade.linearRampToValueAtTime(1, now + STOP_RAMP + AMBIENCE.fadeIn);
    bed.river?.group.retire(now + STOP_RAMP, false);
    bed.river = null;
  }

  hushBirds(): void {
    const ctx = this.context;
    if (!ctx) return;
    const now = ctx.currentTime;
    this.singer.silence(now);
    if (this.bed) fadeOut(this.bed.birds.gain, now, HUSH_SECONDS);
  }

  windTurn(): void {
    const ctx = this.context;
    if (!ctx || !this.bed) return;
    const now = ctx.currentTime;
    const { swell, rise, fall } = AMBIENCE.turn;
    const gain = this.bed.windSwell.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(swell, now + rise);
    gain.linearRampToValueAtTime(1, now + rise + fall);
  }

  tone(type: OscillatorType, from: number, to: number, start: number, duration: number, volume: number, attack = 0.01): void {
    const ctx = this.context!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from * this.detune, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, to * this.detune), start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume * this.gainJitter, start + Math.min(attack, duration * 0.5));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain).connect(this.voiceOut!);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  hiss(filter: BiquadFilterType, frequency: number, start: number, duration: number, volume: number, q = 1): void {
    const ctx = this.context!;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    source.playbackRate.value = this.detune;
    const band = ctx.createBiquadFilter();
    band.type = filter;
    band.frequency.value = frequency * this.detune;
    band.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume * this.gainJitter, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(band).connect(gain).connect(this.voiceOut!);
    source.start(start, Math.random() * Math.max(0, NOISE_SECONDS - (duration + 0.05) * this.detune));
    source.stop(start + duration + 0.05);
  }

  private voice(jitter: boolean, out: AudioNode): void {
    this.detune = jitter ? 1 + (Math.random() * 2 - 1) * DETUNE_RANGE : 1;
    this.gainJitter = jitter ? 0.85 + Math.random() * 0.3 : 1;
    this.voiceOut = out;
  }

  private output(ctx: AudioContext, pan: number, dest: AudioNode = this.master!): AudioNode {
    if (pan === 0 || typeof ctx.createStereoPanner !== 'function') return dest;
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.min(1, Math.max(-1, pan));
    panner.connect(dest);
    return panner;
  }

  private chirp(ctx: AudioContext, bed: Bed, phrase: readonly BirdNote[], pan: number, now: number): void {
    this.voice(false, this.output(ctx, pan, bed.birds));
    for (const n of phrase) this.tone('sine', n.from, n.to, now + n.at, n.length, n.volume);
  }

  private loop(ctx: AudioContext, rate: number): AudioBufferSourceNode {
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    source.playbackRate.value = rate;
    return source;
  }

  private buildBed(ctx: AudioContext, now: number, level: number): Bed {
    const group = new NodeGroup();
    const gain = (value: number) => {
      const node = group.node(ctx.createGain());
      node.gain.value = value;
      return node;
    };
    const fade = gain(0);
    fade.gain.setValueAtTime(0, now);
    fade.gain.linearRampToValueAtTime(1, now + AMBIENCE.fadeIn);
    fade.connect(this.master!);
    const bus = gain(level);
    bus.connect(fade);

    const W = AMBIENCE.wind;
    const windSource = group.source(this.loop(ctx, W.rate));
    const windFilter = group.node(ctx.createBiquadFilter());
    windFilter.type = 'bandpass';
    windFilter.Q.value = W.q;
    windFilter.frequency.value = W.cutoffMin;
    const windGain = gain(0);
    const windSwell = gain(1);
    const windPanner = typeof ctx.createStereoPanner === 'function' ? group.node(ctx.createStereoPanner()) : null;
    windSource.connect(windFilter).connect(windGain).connect(windSwell);
    (windPanner ? windSwell.connect(windPanner) : windSwell).connect(bus);
    windSource.start(now, Math.random() * NOISE_SECONDS);

    const birds = gain(1);
    birds.connect(bus);
    const night = gain(1);
    night.connect(bus);
    return { group, fade, bus, windFilter, windGain, windSwell, windPanner, birds, night, river: null, crickets: null, cricketsOffAt: null };
  }

  private tendRiver(ctx: AudioContext, bed: Bed, river: number, now: number): void {
    if (river <= 0 && !bed.river) return;
    const R = AMBIENCE.river;
    const { gain, depth } = (bed.river ??= this.buildRiver(ctx, bed.bus, now));
    const target = R.gain * Math.max(0, river);
    gain.gain.setTargetAtTime(target, now, AMBIENCE.wind.timeConstant);
    depth.gain.setTargetAtTime(R.lfoDepth * target, now, AMBIENCE.wind.timeConstant);
  }

  private buildRiver(ctx: AudioContext, out: AudioNode, now: number): River {
    const R = AMBIENCE.river;
    const group = new NodeGroup();
    const source = group.source(this.loop(ctx, R.rate));
    const filter = group.node(ctx.createBiquadFilter());
    filter.type = 'lowpass';
    filter.frequency.value = R.cutoff;
    filter.Q.value = R.q;
    const gain = group.node(ctx.createGain());
    gain.gain.value = 0;
    const lfo = group.source(ctx.createOscillator());
    lfo.frequency.value = R.lfoHz;
    const depth = group.node(ctx.createGain());
    depth.gain.value = 0;
    source.connect(filter).connect(gain).connect(out);
    lfo.connect(depth).connect(gain.gain);
    source.start(now, Math.random() * NOISE_SECONDS);
    lfo.start(now);
    return { group, gain, depth };
  }

  private tendCrickets(ctx: AudioContext, bed: Bed, level: number, now: number): void {
    if (level > 0) {
      bed.cricketsOffAt = null;
      const crickets = (bed.crickets ??= this.buildCrickets(ctx, bed.night, now));
      crickets.gain.gain.setTargetAtTime(level * AMBIENCE.crickets.gain, now, CRICKET_TIME_CONSTANT);
      return;
    }
    const crickets = bed.crickets;
    if (!crickets) return;
    bed.cricketsOffAt ??= now + CRICKET_LINGER;
    if (now < bed.cricketsOffAt) {
      crickets.gain.gain.setTargetAtTime(0, now, CRICKET_TIME_CONSTANT);
      return;
    }
    fadeOut(crickets.gain.gain, now);
    crickets.group.retire(now + STOP_RAMP, false);
    bed.crickets = null;
    bed.cricketsOffAt = null;
  }

  private buildCrickets(ctx: AudioContext, out: AudioNode, now: number): Crickets {
    const C = AMBIENCE.crickets;
    const group = new NodeGroup();
    const gain = group.node(ctx.createGain());
    gain.gain.value = 0;
    gain.connect(out);
    const gate = (input: AudioNode, hz: number): GainNode => {
      const gated = group.node(ctx.createGain());
      gated.gain.value = 0.5;
      const lfo = group.source(ctx.createOscillator());
      lfo.type = 'square';
      lfo.frequency.value = hz;
      const depth = group.node(ctx.createGain());
      depth.gain.value = 0.5;
      lfo.connect(depth).connect(gated.gain);
      input.connect(gated);
      lfo.start(now);
      return gated;
    };
    const voice = (carrierHz: number, chirpHz: number, pan: number) => {
      const carrier = group.source(ctx.createOscillator());
      carrier.frequency.value = carrierHz;
      const chirping = gate(gate(carrier, C.pulseHz), chirpHz);
      const panner = typeof ctx.createStereoPanner === 'function' ? group.node(ctx.createStereoPanner()) : null;
      if (panner) panner.pan.value = pan;
      (panner ? chirping.connect(panner) : chirping).connect(gain);
      carrier.start(now);
    };
    voice(C.carrier, C.chirpHz, CRICKET_PAN);
    voice(C.carrier2, C.chirpHz2, -CRICKET_PAN);
    return { group, gain };
  }

  private stopBed(now = false): void {
    const bed = this.bed;
    if (!bed) return;
    this.bed = null;
    const t = this.context!.currentTime;
    if (!now) fadeOut(bed.fade.gain, t);
    const end = now ? t : t + STOP_RAMP;
    bed.crickets?.group.retire(end, now);
    bed.river?.group.retire(end, now);
    bed.group.retire(end, now);
  }

  private get wanted(): boolean {
    return !this.muted && !this.hidden;
  }

  private sync(gesture: boolean): void {
    const ctx = this.context;
    if (!this.wanted) {
      this.stopBed(true);
      if (ctx?.state === 'running') void ctx.suspend().catch(() => {});
    } else if (ctx) {
      if (ctx.state !== 'running') void ctx.resume().catch(() => {});
    } else if (gesture) {
      // Creating the context is slow, so it runs after the input task; Safari may refuse that start, and the next gesture resumes it.
      window.setTimeout(() => this.start(), 0);
    }
  }

  private start(): void {
    if (this.wanted) void this.ensure()?.resume().catch(() => {});
  }

  private ensure(): AudioContext | null {
    if (this.context) return this.context;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    this.context = new Ctor();
    this.master = this.context.createGain();
    this.master.gain.value = this.muted ? 0 : MASTER_GAIN;
    const compressor = this.context.createDynamicsCompressor();
    this.master.connect(compressor).connect(this.context.destination);
    // Two seconds, so the looped bed doesn't flutter at the buffer's length.
    this.noise = this.context.createBuffer(1, NOISE_SECONDS * this.context.sampleRate, this.context.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return this.context;
  }
}

function strike(a: Audio, t: number, pitch: number): void {
  for (const { ratio, volume, decay } of TOLL_PARTIALS) a.tone('sine', pitch * ratio, pitch * ratio, t, decay, volume, 0.005);
  a.hiss('bandpass', 2400, t, 0.04, 0.05, 3);
}

const RECIPES: Record<Sound, (a: Audio, t: number) => void> = {
  arrow: (a, t) => {
    a.hiss('bandpass', 2600, t, 0.09, 0.12, 2);
    a.tone('triangle', 520, 300, t, 0.06, 0.05);
  },
  shell: (a, t) => {
    a.tone('sine', 140, 50, t, 0.25, 0.4);
    a.hiss('lowpass', 900, t, 0.18, 0.25);
  },
  frost: (a, t) => {
    a.tone('sine', 1800, 2400, t, 0.18, 0.05);
    a.tone('sine', 2700, 3200, t + 0.02, 0.15, 0.03);
  },
  boom: (a, t) => {
    a.tone('sine', 90, 35, t, 0.45, 0.45);
    a.hiss('lowpass', 600, t, 0.4, 0.35);
  },
  hit: (a, t) => a.hiss('bandpass', 700, t, 0.05, 0.08, 3),
  kill: (a, t) => {
    a.tone('square', 420, 140, t, 0.12, 0.04);
    a.hiss('bandpass', 400, t, 0.1, 0.08, 2);
  },
  build: (a, t) => {
    a.hiss('bandpass', 300, t, 0.07, 0.4, 4);
    a.hiss('bandpass', 260, t + 0.11, 0.07, 0.35, 4);
  },
  upgrade: (a, t) => {
    [523, 659, 784].forEach((f, i) => a.tone('triangle', f, f, t + i * 0.07, 0.18, 0.12));
  },
  sell: (a, t) => {
    [784, 523].forEach((f, i) => a.tone('triangle', f, f, t + i * 0.08, 0.15, 0.1));
  },
  coin: (a, t) => {
    a.tone('square', 1320, 1320, t, 0.05, 0.03);
    a.tone('square', 1760, 1760, t + 0.05, 0.08, 0.03);
  },
  horn: (a, t) => {
    a.tone('sawtooth', 147, 147, t, 0.9, 0.1);
    a.tone('sawtooth', 220, 220, t + 0.05, 0.85, 0.07);
    a.hiss('lowpass', 400, t, 0.6, 0.04);
  },
  cleared: (a, t) => {
    [392, 523, 659].forEach((f, i) => a.tone('triangle', f, f, t + i * 0.09, 0.3, 0.1));
  },
  heal: (a, t) => a.tone('sine', 660, 990, t, 0.3, 0.04),
  volley: (a, t) => {
    for (let i = 0; i < 6; i++) a.hiss('bandpass', 2000 + i * 200, t + i * 0.05, 0.25, 0.08, 2);
  },
  freeze: (a, t) => {
    a.hiss('highpass', 3000, t, 1.2, 0.12);
    [1568, 2093, 2637].forEach((f, i) => a.tone('sine', f, f * 0.98, t + i * 0.08, 1, 0.04));
  },
  deny: (a, t) => a.tone('square', 220, 180, t, 0.12, 0.05),
  victory: (a, t) => {
    [523, 659, 784, 1047].forEach((f, i) => a.tone('triangle', f, f, t + i * 0.15, 0.5, 0.12));
  },
  defeat: (a, t) => {
    [392, 330, 262, 196].forEach((f, i) => a.tone('triangle', f, f * 0.97, t + i * 0.22, 0.6, 0.12));
  },
  clink: (a, t) => {
    a.tone('square', 2600, 2300, t, 0.04, 0.025);
    a.hiss('bandpass', 5200, t, 0.035, 0.05, 6);
  },
  mark: (a, t) => {
    a.tone('triangle', 988, 988, t, 0.16, 0.09);
    a.tone('triangle', 1480, 1480, t + 0.07, 0.32, 0.08);
    a.tone('sine', 2960, 2900, t + 0.07, 0.25, 0.02);
  },
  thud: (a, t) => {
    for (let i = 0; i < 5; i++) a.hiss('bandpass', 900 - i * 60, t + i * 0.035 + Math.random() * 0.02, 0.05, 0.12, 3);
  },
  bells: (a, t) => {
    [880, 740, 880].forEach((f, i) => {
      a.tone('triangle', f, f, t + i * 0.22, 0.7, 0.09);
      a.tone('sine', f * 2.76, f * 2.7, t + i * 0.22, 0.35, 0.025);
    });
  },
  shatter: (a, t) => {
    a.hiss('highpass', 4200, t, 0.16, 0.14);
    a.tone('triangle', 2600, 1400, t, 0.12, 0.05);
  },
  honour: (a, t) => {
    [659, 880, 1175].forEach((f, i) => a.tone('triangle', f, f, t + i * 0.11, 0.35, 0.1));
    a.tone('sine', 2349, 2349, t + 0.33, 0.6, 0.025);
  },
  frozen: (a, t) => {
    a.tone('sine', 2400, 1800, t, 0.08, 0.05);
    a.tone('square', 3100, 3100, t, 0.03, 0.02);
  },
  toll: (a, t) => strike(a, t, tollPitch(TOLL.topLives)),
  splinter: (a, t) => {
    a.hiss('bandpass', 1800, t, 0.12, 0.18, 2);
    a.tone('square', 900, 500, t, 0.05, 0.03);
    a.hiss('lowpass', 500, t, 0.1, 0.12);
  },
  sally: (a, t) => {
    a.tone('sawtooth', 196, 196, t, 0.35, 0.09);
    a.tone('sawtooth', 294, 294, t + 0.38, 0.6, 0.1);
    for (let i = 0; i < 4; i++) a.hiss('lowpass', 180, t + 0.1 + 0.16 * i, 0.12, 0.35);
    a.hiss('highpass', 3800, t + 0.75, 0.25, 0.12);
    a.tone('square', 2200, 1900, t + 0.75, 0.06, 0.03);
  },
  wound: (a, t) => {
    a.tone('sine', 70, 38, t, 0.5, 0.3);
    a.hiss('lowpass', 700, t, 0.45, 0.3);
    a.hiss('bandpass', 2600, t + 0.05, 0.2, 0.08, 4);
  },
  rehang: (a, t) => a.hiss('bandpass', 420, t, 0.06, 0.3, 5),
  nightfall: (a, t) => {
    a.tone('sine', 220, 196, t, 0.9, 0.08);
    a.tone('triangle', 330, 294, t + 0.25, 0.9, 0.05);
  },
  gust: (a, t) => a.hiss('bandpass', 700, t, 1.1, 0.06, 0.7),
  owl: (a, t) => {
    a.tone('sine', 380, 360, t, 0.32, 0.03);
    a.tone('sine', 400, 370, t + 0.55, 0.5, 0.03);
    a.tone('triangle', 190, 185, t + 0.55, 0.5, 0.008);
  },
};
