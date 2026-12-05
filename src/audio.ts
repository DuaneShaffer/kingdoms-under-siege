export type Sound =
  | 'arrow'
  | 'shell'
  | 'frost'
  | 'boom'
  | 'hit'
  | 'kill'
  | 'leak'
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
  | 'frozen';

const MIN_GAP: Partial<Record<Sound, number>> = { arrow: 0.05, hit: 0.04, kill: 0.05, frost: 0.06, coin: 0.06, boom: 0.08, shell: 0.08, heal: 0.2, clink: 0.06, bells: 0.8, shatter: 0.05, frozen: 0.1 };
const NO_JITTER: ReadonlySet<Sound> = new Set<Sound>(['mark', 'upgrade', 'sell', 'cleared', 'victory', 'defeat', 'horn', 'coin', 'bells', 'honour']);
const DETUNE_RANGE = 0.06;
const STORAGE_KEY = 'kus.audio';

export class Audio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private voiceOut: AudioNode | null = null;
  private detune = 1;
  private gainJitter = 1;
  private readonly lastPlayed = new Map<Sound, number>();
  muted: boolean;

  constructor() {
    this.muted = localStorage.getItem(STORAGE_KEY) === 'muted';
    const onGesture = () => this.sync(true);
    window.addEventListener('pointerdown', onGesture);
    window.addEventListener('keydown', onGesture);
    document.addEventListener('visibilitychange', () => this.sync(false));
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    localStorage.setItem(STORAGE_KEY, this.muted ? 'muted' : 'on');
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    this.sync(true);
    return this.muted;
  }

  play(sound: Sound, pan = 0): void {
    const ctx = this.context;
    if (this.muted || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const gap = MIN_GAP[sound] ?? 0;
    if (now - (this.lastPlayed.get(sound) ?? -1) < gap) return;
    this.lastPlayed.set(sound, now);
    const jitter = !NO_JITTER.has(sound);
    this.detune = jitter ? 1 + (Math.random() * 2 - 1) * DETUNE_RANGE : 1;
    this.gainJitter = jitter ? 0.85 + Math.random() * 0.3 : 1;
    this.voiceOut = this.output(ctx, pan);
    RECIPES[sound](this, now);
  }

  tone(type: OscillatorType, from: number, to: number, start: number, duration: number, volume: number): void {
    const ctx = this.context!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from * this.detune, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, to * this.detune), start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume * this.gainJitter, start + 0.01);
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
    source.start(start, Math.random() * 0.5);
    source.stop(start + duration + 0.05);
  }

  private output(ctx: AudioContext, pan: number): AudioNode {
    if (pan === 0 || typeof ctx.createStereoPanner !== 'function') return this.master!;
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.min(1, Math.max(-1, pan));
    panner.connect(this.master!);
    return panner;
  }

  private get wanted(): boolean {
    return !this.muted && !document.hidden;
  }

  private sync(gesture: boolean): void {
    const ctx = this.context;
    if (!this.wanted) {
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
    this.master.gain.value = this.muted ? 0 : 0.5;
    const compressor = this.context.createDynamicsCompressor();
    this.master.connect(compressor).connect(this.context.destination);
    this.noise = this.context.createBuffer(1, this.context.sampleRate, this.context.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return this.context;
  }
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
  leak: (a, t) => {
    a.tone('sine', 110, 104, t, 0.9, 0.35);
    a.tone('sine', 165, 158, t, 0.9, 0.18);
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
};
