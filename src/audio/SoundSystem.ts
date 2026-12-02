import type { ISoundSystem } from '../contracts';
import type { SoundCueId, VehicleStateSnapshot } from '../types';

type BgmMode = 'title' | 'drive' | 'miracle' | 'stop';

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class SoundSystem implements ISoundSystem {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private uiGain: GainNode | null = null;
  private vehicleGain: GainNode | null = null;

  private whiteNoiseBuffer: AudioBuffer | null = null;
  private brownNoiseBuffer: AudioBuffer | null = null;

  // Persistent vehicle synth nodes
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private skidNoiseSrc: AudioBufferSourceNode | null = null;
  private skidFilter: BiquadFilterNode | null = null;
  private skidNoiseGain: GainNode | null = null;
  private skidSquealOsc: OscillatorNode | null = null;
  private skidSquealGain: GainNode | null = null;

  private muted = false;
  private bgmMuted = false;

  // BGM lookahead scheduler state
  private bgmMode: BgmMode = 'stop';
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private bgmNextNoteTime = 0;

  private readonly lastCueTimes = new Map<SoundCueId, number>();
  private readonly handleVisibilityChange: () => void;
  private readonly handleFirstGesture: () => void;

  constructor(initialMuted = false, initialBgmMuted = false) {
    this.muted = initialMuted;
    this.bgmMuted = initialBgmMuted;

    this.handleVisibilityChange = () => {
      if (!this.ctx) return;
      if (document.hidden) {
        this.silenceVehicleImmediate();
        if (this.ctx.state === 'running') {
          void this.ctx.suspend().catch(() => {});
        }
      } else if (!this.muted && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
    };

    this.handleFirstGesture = () => {
      void this.unlock();
    };

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
      window.addEventListener('pointerdown', this.handleFirstGesture, { passive: true });
      window.addEventListener('keydown', this.handleFirstGesture, { passive: true });
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.14;
      compressor.connect(ctx.destination);

      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.85;
      this.masterGain.connect(compressor);

      this.bgmGain = ctx.createGain();
      this.bgmGain.gain.value = this.bgmMuted ? 0 : 0.24;
      this.bgmGain.connect(this.masterGain);

      this.sfxGain = ctx.createGain();
      this.sfxGain.gain.value = 0.88;
      this.sfxGain.connect(this.masterGain);

      this.uiGain = ctx.createGain();
      this.uiGain.gain.value = 0.65;
      this.uiGain.connect(this.masterGain);

      this.vehicleGain = ctx.createGain();
      this.vehicleGain.gain.value = 0.72;
      this.vehicleGain.connect(this.masterGain);

      this.buildNoiseBuffers(ctx);
      this.initVehicleGraph(ctx);

      return ctx;
    } catch {
      return null;
    }
  }

  private buildNoiseBuffers(ctx: AudioContext): void {
    const length = ctx.sampleRate * 2;
    const white = ctx.createBuffer(1, length, ctx.sampleRate);
    const whiteData = white.getChannelData(0);
    for (let i = 0; i < length; i++) {
      whiteData[i] = Math.random() * 2 - 1;
    }
    this.whiteNoiseBuffer = white;

    const brown = ctx.createBuffer(1, length, ctx.sampleRate);
    const brownData = brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.035 * w) / 1.035;
      brownData[i] = Math.max(-1, Math.min(1, last * 3.2));
    }
    this.brownNoiseBuffer = brown;
  }

  private initVehicleGraph(ctx: AudioContext): void {
    if (!this.vehicleGain || !this.whiteNoiseBuffer) return;

    // V8 Dual-oscillator Engine Synth
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 260;
    this.engineFilter.Q.value = 2.8;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.0001;

    this.engineOsc1 = ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 54;

    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'triangle';
    this.engineOsc2.frequency.value = 81;

    const subMix = ctx.createGain();
    subMix.gain.value = 0.55;

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(subMix);
    subMix.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.vehicleGain);

    this.engineOsc1.start();
    this.engineOsc2.start();

    // Tire Skid Bandpass Noise + Resonant Squeal
    this.skidFilter = ctx.createBiquadFilter();
    this.skidFilter.type = 'bandpass';
    this.skidFilter.frequency.value = 1350;
    this.skidFilter.Q.value = 4.2;

    this.skidNoiseGain = ctx.createGain();
    this.skidNoiseGain.gain.value = 0.0001;

    this.skidNoiseSrc = ctx.createBufferSource();
    this.skidNoiseSrc.buffer = this.whiteNoiseBuffer;
    this.skidNoiseSrc.loop = true;
    this.skidNoiseSrc.connect(this.skidFilter);
    this.skidFilter.connect(this.skidNoiseGain);
    this.skidNoiseGain.connect(this.vehicleGain);
    this.skidNoiseSrc.start();

    this.skidSquealOsc = ctx.createOscillator();
    this.skidSquealOsc.type = 'triangle';
    this.skidSquealOsc.frequency.value = 1480;

    this.skidSquealGain = ctx.createGain();
    this.skidSquealGain.gain.value = 0.0001;

    this.skidSquealOsc.connect(this.skidSquealGain);
    this.skidSquealGain.connect(this.vehicleGain);
    this.skidSquealOsc.start();
  }

  public async unlock(): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Ignore until next user gesture
      }
    }
    if (this.bgmMode !== 'stop' && this.bgmTimer === null) {
      this.startBgmScheduler();
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    const ctx = this.ctx;
    if (ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.85, ctx.currentTime, 0.02);
    }
    if (muted) {
      this.silenceVehicleImmediate();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setBgmMuted(muted: boolean): void {
    this.bgmMuted = muted;
    const ctx = this.ctx;
    if (ctx && this.bgmGain) {
      const target = muted || this.bgmMode === 'stop' ? 0 : 0.24;
      this.bgmGain.gain.setTargetAtTime(target, ctx.currentTime, 0.025);
    }
  }

  public isBgmMuted(): boolean {
    return this.bgmMuted;
  }

  private silenceVehicleImmediate(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.engineGain?.gain.setTargetAtTime(0.0001, now, 0.025);
    this.skidNoiseGain?.gain.setTargetAtTime(0.0001, now, 0.02);
    this.skidSquealGain?.gain.setTargetAtTime(0.0001, now, 0.02);
  }

  public updateVehicleAudio(snapshot: VehicleStateSnapshot | null, active: boolean): void {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) {
      return;
    }
    if (
      !this.engineOsc1 ||
      !this.engineOsc2 ||
      !this.engineFilter ||
      !this.engineGain ||
      !this.skidFilter ||
      !this.skidNoiseGain ||
      !this.skidSquealOsc ||
      !this.skidSquealGain
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    if (!active || !snapshot) {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.04);
      this.skidNoiseGain.gain.setTargetAtTime(0.0001, now, 0.03);
      this.skidSquealGain.gain.setTargetAtTime(0.0001, now, 0.03);
      return;
    }

    const rpm = Math.max(0, Math.min(1, snapshot.rpmNormalized));
    const gearFactor = 1 + (Math.max(1, Math.min(5, snapshot.gear)) - 1) * 0.08;
    const baseFreq = (48 + rpm * 132) * gearFactor;

    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.035);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.498, now, 0.035);
    this.engineFilter.frequency.setTargetAtTime(240 + rpm * 1250, now, 0.04);

    const speedRatio = Math.min(1, Math.abs(snapshot.speedKmh) / 150);
    const targetEngineAmp = 0.09 + rpm * 0.14 + speedRatio * 0.07;
    this.engineGain.gain.setTargetAtTime(targetEngineAmp, now, 0.04);

    // Braking & tire heat / lockup squeal
    const movingEnough = snapshot.grounded && Math.abs(snapshot.speedKmh) > 6;
    if (movingEnough && (snapshot.isBraking || snapshot.isLockedUp)) {
      const heat = Math.max(0, Math.min(1, snapshot.tireHeat));
      const lockBoost = snapshot.isLockedUp ? 1.0 : 0.45;
      const skidIntensity = Math.min(1, (0.35 + heat * 0.65) * lockBoost * (0.4 + speedRatio * 0.6));

      this.skidFilter.frequency.setTargetAtTime(1050 + heat * 950, now, 0.03);
      this.skidNoiseGain.gain.setTargetAtTime(0.04 + skidIntensity * 0.16, now, 0.025);

      const jitter = Math.sin(now * 34) * 38;
      this.skidSquealOsc.frequency.setTargetAtTime(1320 + heat * 680 + jitter, now, 0.02);
      this.skidSquealGain.gain.setTargetAtTime(
        snapshot.isLockedUp ? 0.035 + skidIntensity * 0.085 : skidIntensity * 0.03,
        now,
        0.025
      );
    } else {
      this.skidNoiseGain.gain.setTargetAtTime(0.0001, now, 0.03);
      this.skidSquealGain.gain.setTargetAtTime(0.0001, now, 0.03);
    }
  }

  public startBgm(mode: BgmMode): void {
    if (mode === 'stop') {
      this.stopBgm();
      return;
    }

    const modeChanged = this.bgmMode !== mode;
    this.bgmMode = mode;

    const ctx = this.ensureContext();
    if (!ctx) return;

    if (this.bgmGain) {
      const target = this.bgmMuted ? 0 : mode === 'miracle' ? 0.28 : 0.23;
      this.bgmGain.gain.cancelScheduledValues(ctx.currentTime);
      this.bgmGain.gain.setTargetAtTime(target, ctx.currentTime, 0.03);
    }

    if (modeChanged) {
      this.bgmStep = 0;
      this.bgmNextNoteTime = ctx.currentTime + 0.03;
    }

    if (this.bgmTimer === null && ctx.state === 'running') {
      this.startBgmScheduler();
    }
  }

  public stopBgm(): void {
    this.bgmMode = 'stop';
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    if (this.ctx && this.bgmGain) {
      const now = this.ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(now);
      // Instant comedic silence ("間") cut!
      this.bgmGain.gain.setTargetAtTime(0.0001, now, 0.008);
    }
  }

  private startBgmScheduler(): void {
    if (this.bgmTimer !== null || !this.ctx) return;
    this.bgmNextNoteTime = Math.max(this.bgmNextNoteTime, this.ctx.currentTime + 0.02);

    this.bgmTimer = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running' || this.bgmMode === 'stop') {
        return;
      }
      const lookaheadSec = 0.14;
      while (this.bgmNextNoteTime < this.ctx.currentTime + lookaheadSec) {
        this.scheduleBgmStep(this.bgmStep, this.bgmNextNoteTime, this.bgmMode);
        const bpm =
          this.bgmMode === 'drive' ? 166 : this.bgmMode === 'miracle' ? 138 : 132;
        const sixteenthSec = 60 / bpm / 4;
        this.bgmNextNoteTime += sixteenthSec;
        this.bgmStep = (this.bgmStep + 1) % 32;
      }
    }, 45);
  }

  private scheduleBgmStep(step: number, time: number, mode: BgmMode): void {
    if (!this.ctx || !this.bgmGain || this.bgmMuted || this.muted) return;

    if (mode === 'title' || mode === 'drive') {
      const isDrive = mode === 'drive';
      // 12-bar / Surf-rock E minor / blues walking riff over 32 16th-steps
      const bassPattern = [
        40, 0, 40, 43, 45, 0, 47, 0,
        40, 0, 40, 43, 48, 0, 47, 45,
        45, 0, 45, 48, 50, 0, 52, 0,
        47, 0, 47, 45, 43, 42, 40, 0,
      ];
      const leadPattern = [
        64, 0, 67, 0, 69, 0, 71, 0,
        72, 71, 69, 0, 67, 0, 64, 0,
        69, 0, 72, 0, 74, 0, 76, 0,
        75, 0, 74, 71, 69, 67, 64, 0,
      ];

      // Kick on 0, 8, 16, 24 (+ extra syncopation in drive)
      if (step % 8 === 0 || (isDrive && step % 8 === 6)) {
        this.schedDrumKick(time, isDrive ? 0.36 : 0.28);
      }
      // Snare on 4, 12, 20, 28
      if (step % 8 === 4) {
        this.schedDrumSnare(time, isDrive ? 0.24 : 0.18);
      }
      // Crisp hi-hat on 8ths (or 16ths in drive)
      if (isDrive || step % 2 === 0) {
        this.schedHiHat(time, step % 4 === 2 ? 0.09 : 0.045);
      }

      const bassMidi = bassPattern[step];
      if (bassMidi > 0) {
        this.schedBgmTone(
          midiToHz(bassMidi),
          time,
          isDrive ? 0.11 : 0.14,
          'sawtooth',
          0.22,
          550
        );
      }

      const leadMidi = leadPattern[step];
      if (leadMidi > 0 && (isDrive || step % 2 === 0 || step === 9)) {
        this.schedBgmTone(
          midiToHz(leadMidi),
          time,
          0.13,
          'triangle',
          isDrive ? 0.17 : 0.14,
          2400
        );
      }
    } else if (mode === 'miracle') {
      // Triumphant C-Major -> G -> Am -> F -> G celebration groove!
      const chords: number[][] = [
        [60, 64, 67, 72],
        [67, 71, 74, 79],
        [65, 69, 72, 77],
        [67, 71, 74, 79],
      ];
      const barIdx = Math.floor(step / 8) % 4;
      const chord = chords[barIdx];

      if (step % 8 === 0) {
        this.schedDrumKick(time, 0.32);
        for (const m of chord) {
          this.schedBgmTone(midiToHz(m), time, 0.34, 'sawtooth', 0.09, 2800);
        }
      }
      if (step % 8 === 4) {
        this.schedDrumSnare(time, 0.2);
      }
      if (step % 2 === 0) {
        const arpNote = chord[(step / 2) % chord.length] + 12;
        this.schedBgmTone(midiToHz(arpNote), time, 0.11, 'triangle', 0.11, 3600);
      }
    }
  }

  private schedBgmTone(
    freq: number,
    time: number,
    dur: number,
    type: OscillatorType,
    amp: number,
    cutoff: number
  ): void {
    if (!this.ctx || !this.bgmGain) return;
    const osc = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);

    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(cutoff, time);

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(amp, time + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(filt);
    filt.connect(g);
    g.connect(this.bgmGain);

    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private schedDrumKick(time: number, amp: number): void {
    if (!this.ctx || !this.bgmGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.09);

    g.gain.setValueAtTime(amp, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);

    osc.connect(g);
    g.connect(this.bgmGain);
    osc.start(time);
    osc.stop(time + 0.12);
  }

  private schedDrumSnare(time: number, amp: number): void {
    if (!this.ctx || !this.bgmGain || !this.whiteNoiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'highpass';
    filt.frequency.setValueAtTime(950, time);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(amp, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);

    src.connect(filt);
    filt.connect(g);
    g.connect(this.bgmGain);
    src.start(time);
    src.stop(time + 0.1);
  }

  private schedHiHat(time: number, amp: number): void {
    if (!this.ctx || !this.bgmGain || !this.whiteNoiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'highpass';
    filt.frequency.setValueAtTime(6200, time);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(amp, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.035);

    src.connect(filt);
    filt.connect(g);
    g.connect(this.bgmGain);
    src.start(time);
    src.stop(time + 0.04);
  }

  // ==================== PROCEDURAL SFX HELPERS ====================

  private tone(
    dest: AudioNode,
    opts: {
      type?: OscillatorType;
      freq: number;
      endFreq?: number;
      dur: number;
      delay?: number;
      vol?: number;
      attack?: number;
    }
  ): void {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + (opts.delay ?? 0);
    const attack = opts.attack ?? 0.006;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();

    osc.type = opts.type ?? 'triangle';
    osc.frequency.setValueAtTime(Math.max(20, opts.freq), t0);
    if (opts.endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), t0 + opts.dur);
    }

    const peak = Math.max(0.001, opts.vol ?? 0.3);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.dur);

    osc.connect(g);
    g.connect(dest);
    osc.start(t0);
    osc.stop(t0 + opts.dur + 0.02);
  }

  private noise(
    dest: AudioNode,
    opts: {
      brown?: boolean;
      filterType?: BiquadFilterType;
      freq?: number;
      endFreq?: number;
      q?: number;
      dur: number;
      delay?: number;
      vol?: number;
      attack?: number;
    }
  ): void {
    if (!this.ctx) return;
    const buf = opts.brown ? this.brownNoiseBuffer : this.whiteNoiseBuffer;
    if (!buf) return;

    const t0 = this.ctx.currentTime + (opts.delay ?? 0);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filt = this.ctx.createBiquadFilter();
    filt.type = opts.filterType ?? 'bandpass';
    filt.frequency.setValueAtTime(opts.freq ?? 1000, t0);
    if (opts.endFreq !== undefined) {
      filt.frequency.exponentialRampToValueAtTime(Math.max(40, opts.endFreq), t0 + opts.dur);
    }
    filt.Q.value = opts.q ?? 1.5;

    const g = this.ctx.createGain();
    const attack = opts.attack ?? 0.005;
    const peak = Math.max(0.001, opts.vol ?? 0.3);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.dur);

    src.connect(filt);
    filt.connect(g);
    g.connect(dest);
    src.start(t0);
    src.stop(t0 + opts.dur + 0.02);
  }

  public playCue(cue: SoundCueId, pitchScale = 1, volume = 1): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.uiGain) return;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const nowMs = performance.now();
    const prevMs = this.lastCueTimes.get(cue) ?? -9999;
    if (nowMs - prevMs < 24) return;
    this.lastCueTimes.set(cue, nowMs);

    const p = Math.max(0.35, Math.min(2.8, pitchScale));
    const v = Math.max(0.05, Math.min(1.6, volume));
    const sfx = this.sfxGain;
    const ui = this.uiGain;

    switch (cue) {
      case 'ui_click':
        this.tone(ui, { type: 'triangle', freq: 680 * p, endFreq: 980 * p, dur: 0.065, vol: 0.28 * v });
        break;

      case 'ui_open':
        this.tone(ui, { type: 'triangle', freq: 440 * p, endFreq: 660 * p, dur: 0.09, vol: 0.26 * v });
        this.tone(ui, { type: 'triangle', freq: 660 * p, endFreq: 880 * p, dur: 0.11, delay: 0.05, vol: 0.26 * v });
        break;

      case 'ui_back':
        this.tone(ui, { type: 'triangle', freq: 620 * p, endFreq: 360 * p, dur: 0.1, vol: 0.26 * v });
        break;

      case 'countdown_beep':
        this.tone(sfx, { type: 'square', freq: 523.25 * p, dur: 0.14, vol: 0.25 * v });
        this.tone(sfx, { type: 'triangle', freq: 1046.5 * p, dur: 0.12, vol: 0.18 * v });
        break;

      case 'countdown_go':
        this.tone(sfx, { type: 'sawtooth', freq: 784 * p, endFreq: 1046.5 * p, dur: 0.34, vol: 0.32 * v });
        this.tone(sfx, { type: 'square', freq: 1046.5 * p, dur: 0.34, vol: 0.24 * v });
        this.noise(sfx, { filterType: 'highpass', freq: 2500, dur: 0.18, vol: 0.16 * v });
        break;

      case 'horn_honk':
        // Classic dual-tone car horn (F4 + A4)
        this.tone(sfx, { type: 'sawtooth', freq: 349.23 * p, dur: 0.28, vol: 0.28 * v, attack: 0.01 });
        this.tone(sfx, { type: 'sawtooth', freq: 440.0 * p, dur: 0.28, vol: 0.28 * v, attack: 0.01 });
        break;

      case 'brake_squeal_hit':
        this.noise(sfx, { filterType: 'bandpass', freq: 1800 * p, endFreq: 1250 * p, q: 6, dur: 0.22, vol: 0.28 * v });
        this.tone(sfx, { type: 'triangle', freq: 1750 * p, endFreq: 1420 * p, dur: 0.18, vol: 0.14 * v });
        break;

      case 'stop_safe_chime':
        this.tone(sfx, { type: 'triangle', freq: 587.33 * p, dur: 0.14, vol: 0.26 * v });
        this.tone(sfx, { type: 'triangle', freq: 880 * p, dur: 0.26, delay: 0.08, vol: 0.3 * v });
        break;

      case 'suspense_heartbeat':
        this.tone(sfx, { type: 'sine', freq: 82 * p, endFreq: 42 * p, dur: 0.14, vol: 0.45 * v });
        this.tone(sfx, { type: 'sine', freq: 74 * p, endFreq: 38 * p, dur: 0.16, delay: 0.16, vol: 0.36 * v });
        break;

      case 'car_crash_heavy':
        this.noise(sfx, { brown: true, filterType: 'lowpass', freq: 620, endFreq: 110, dur: 0.48, vol: 0.6 * v });
        this.noise(sfx, { filterType: 'bandpass', freq: 1600 * p, q: 2, dur: 0.26, vol: 0.38 * v });
        this.tone(sfx, { type: 'sawtooth', freq: 135 * p, endFreq: 36, dur: 0.35, vol: 0.42 * v });
        break;

      case 'car_crash_light':
        this.noise(sfx, { filterType: 'bandpass', freq: 1200 * p, q: 2.2, dur: 0.18, vol: 0.34 * v });
        this.tone(sfx, { type: 'square', freq: 210 * p, endFreq: 75, dur: 0.14, vol: 0.25 * v });
        break;

      case 'metal_clang':
        this.tone(sfx, { type: 'square', freq: 820 * p, endFreq: 540 * p, dur: 0.26, vol: 0.26 * v });
        this.tone(sfx, { type: 'triangle', freq: 1290 * p, endFreq: 980 * p, dur: 0.22, vol: 0.22 * v });
        break;

      case 'bird_screech':
        this.tone(sfx, { type: 'sawtooth', freq: 1950 * p, endFreq: 920 * p, dur: 0.38, vol: 0.3 * v });
        this.tone(sfx, { type: 'square', freq: 2350 * p, endFreq: 1100 * p, dur: 0.28, delay: 0.05, vol: 0.18 * v });
        break;

      case 'wing_flap':
        this.noise(sfx, { brown: true, filterType: 'bandpass', freq: 280 * p, endFreq: 120, q: 1.2, dur: 0.18, vol: 0.4 * v, attack: 0.03 });
        break;

      case 'conveyor_buzzer':
        this.tone(sfx, { type: 'sawtooth', freq: 165 * p, dur: 0.22, vol: 0.32 * v });
        this.tone(sfx, { type: 'sawtooth', freq: 165 * p, dur: 0.26, delay: 0.26, vol: 0.32 * v });
        break;

      case 'mole_dig':
        for (let i = 0; i < 4; i++) {
          this.noise(sfx, { brown: true, filterType: 'bandpass', freq: (260 + i * 70) * p, dur: 0.08, delay: i * 0.065, vol: 0.35 * v });
        }
        break;

      case 'spring_boing': {
        // Cartoon boing pitch wobble!
        if (this.ctx) {
          const t0 = this.ctx.currentTime;
          const osc = this.ctx.createOscillator();
          const lfo = this.ctx.createOscillator();
          const lfoGain = this.ctx.createGain();
          const g = this.ctx.createGain();

          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(160 * p, t0);
          osc.frequency.exponentialRampToValueAtTime(620 * p, t0 + 0.48);

          lfo.frequency.setValueAtTime(26, t0);
          lfoGain.gain.setValueAtTime(55, t0);
          lfo.connect(lfoGain);
          lfoGain.connect(osc.frequency);

          g.gain.setValueAtTime(0.36 * v, t0);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.52);

          osc.connect(g);
          g.connect(sfx);
          osc.start(t0);
          lfo.start(t0);
          osc.stop(t0 + 0.54);
          lfo.stop(t0 + 0.54);
        }
        break;
      }

      case 'meteor_whistle':
        this.tone(sfx, { type: 'sine', freq: 1850 * p, endFreq: 240 * p, dur: 0.65, vol: 0.32 * v, attack: 0.04 });
        this.noise(sfx, { filterType: 'bandpass', freq: 1200, endFreq: 300, dur: 0.65, vol: 0.2 * v });
        break;

      case 'explosion_boom':
        this.noise(sfx, { brown: true, filterType: 'lowpass', freq: 480, endFreq: 55, dur: 0.85, vol: 0.72 * v });
        this.tone(sfx, { type: 'sine', freq: 110 * p, endFreq: 28, dur: 0.6, vol: 0.55 * v });
        break;

      case 'heli_rotor':
        for (let i = 0; i < 6; i++) {
          this.noise(sfx, { brown: true, filterType: 'lowpass', freq: 260 * p, dur: 0.055, delay: i * 0.08, vol: 0.34 * v });
        }
        break;

      case 'magnet_hum':
        this.tone(sfx, { type: 'sawtooth', freq: 110 * p, endFreq: 220 * p, dur: 0.45, vol: 0.24 * v, attack: 0.05 });
        this.tone(sfx, { type: 'sine', freq: 223 * p, endFreq: 446 * p, dur: 0.45, vol: 0.2 * v, attack: 0.05 });
        break;

      case 'power_down':
        this.tone(sfx, { type: 'sawtooth', freq: 620 * p, endFreq: 55 * p, dur: 0.55, vol: 0.34 * v });
        break;

      case 'train_bell':
        for (let i = 0; i < 4; i++) {
          this.tone(sfx, { type: 'triangle', freq: 1180 * p, dur: 0.16, delay: i * 0.18, vol: 0.3 * v });
          this.tone(sfx, { type: 'sine', freq: 1770 * p, dur: 0.12, delay: i * 0.18, vol: 0.2 * v });
        }
        break;

      case 'train_whistle':
        this.tone(sfx, { type: 'sawtooth', freq: 587.33 * p, dur: 0.55, vol: 0.28 * v, attack: 0.04 });
        this.tone(sfx, { type: 'sawtooth', freq: 739.99 * p, dur: 0.55, vol: 0.26 * v, attack: 0.04 });
        this.tone(sfx, { type: 'triangle', freq: 880 * p, dur: 0.55, vol: 0.22 * v, attack: 0.04 });
        break;

      case 'wood_creak':
        for (let i = 0; i < 5; i++) {
          this.tone(sfx, { type: 'sawtooth', freq: (180 - i * 16) * p, endFreq: (130 - i * 12) * p, dur: 0.09, delay: i * 0.08, vol: 0.24 * v });
        }
        break;

      case 'sheep_baa':
        this.tone(sfx, { type: 'sawtooth', freq: 370 * p, endFreq: 330 * p, dur: 0.36, vol: 0.26 * v, attack: 0.02 });
        this.tone(sfx, { type: 'square', freq: 740 * p, endFreq: 660 * p, dur: 0.32, vol: 0.12 * v, attack: 0.02 });
        break;

      case 'geyser_eruption':
        this.noise(sfx, { filterType: 'bandpass', freq: 650 * p, endFreq: 2200 * p, q: 1.1, dur: 0.75, vol: 0.48 * v, attack: 0.04 });
        this.noise(sfx, { brown: true, filterType: 'lowpass', freq: 380, dur: 0.7, vol: 0.42 * v });
        break;

      case 'whistle_blow':
        this.tone(sfx, { type: 'sine', freq: 2650 * p, endFreq: 2820 * p, dur: 0.28, vol: 0.3 * v });
        this.tone(sfx, { type: 'triangle', freq: 2710 * p, dur: 0.28, vol: 0.2 * v });
        break;

      case 'tongue_slurp':
        this.tone(sfx, { type: 'sine', freq: 190 * p, endFreq: 780 * p, dur: 0.22, vol: 0.36 * v });
        this.noise(sfx, { filterType: 'bandpass', freq: 900 * p, endFreq: 2100 * p, q: 4, dur: 0.16, delay: 0.06, vol: 0.24 * v });
        break;

      case 'bowling_strike':
        this.tone(sfx, { type: 'sine', freq: 150 * p, endFreq: 65, dur: 0.2, vol: 0.42 * v });
        for (let i = 0; i < 6; i++) {
          this.tone(sfx, {
            type: 'triangle',
            freq: (680 + (i % 3) * 190) * p,
            endFreq: 340 * p,
            dur: 0.14,
            delay: i * 0.035,
            vol: 0.26 * v,
          });
        }
        break;

      case 'wind_howl':
        this.noise(sfx, { filterType: 'bandpass', freq: 420 * p, endFreq: 880 * p, q: 5.5, dur: 0.9, vol: 0.32 * v, attack: 0.15 });
        break;

      case 'ufo_beam':
        for (let i = 0; i < 6; i++) {
          this.tone(sfx, {
            type: 'sine',
            freq: (520 + (i % 2) * 240) * p,
            endFreq: (760 - (i % 2) * 240) * p,
            dur: 0.12,
            delay: i * 0.09,
            vol: 0.24 * v,
          });
        }
        break;

      case 'golf_swing_ping':
        this.noise(sfx, { filterType: 'bandpass', freq: 900, endFreq: 2400, dur: 0.12, vol: 0.28 * v });
        this.tone(sfx, { type: 'sine', freq: 1960 * p, endFreq: 1880 * p, dur: 0.48, delay: 0.09, vol: 0.42 * v });
        this.tone(sfx, { type: 'triangle', freq: 3920 * p, dur: 0.3, delay: 0.09, vol: 0.22 * v });
        break;

      case 'balloon_inflate':
        this.noise(sfx, { filterType: 'bandpass', freq: 500 * p, endFreq: 1400 * p, q: 2.5, dur: 0.42, vol: 0.26 * v, attack: 0.05 });
        this.tone(sfx, { type: 'sine', freq: 240 * p, endFreq: 520 * p, dur: 0.42, vol: 0.2 * v, attack: 0.05 });
        break;

      case 'balloon_pop':
        this.noise(sfx, { filterType: 'bandpass', freq: 1400 * p, endFreq: 280, q: 1, dur: 0.11, vol: 0.55 * v });
        this.tone(sfx, { type: 'sine', freq: 420 * p, endFreq: 75, dur: 0.09, vol: 0.45 * v });
        break;

      case 'croc_roar':
        this.noise(sfx, { brown: true, filterType: 'lowpass', freq: 360 * p, endFreq: 140, dur: 0.58, vol: 0.5 * v, attack: 0.04 });
        this.tone(sfx, { type: 'sawtooth', freq: 98 * p, endFreq: 58 * p, dur: 0.55, vol: 0.36 * v, attack: 0.03 });
        break;

      case 'domino_clack':
        this.tone(sfx, { type: 'triangle', freq: 520 * p, endFreq: 210 * p, dur: 0.09, vol: 0.36 * v });
        this.noise(sfx, { filterType: 'bandpass', freq: 1500 * p, q: 3, dur: 0.06, vol: 0.24 * v });
        break;

      case 'ice_freeze':
        for (let i = 0; i < 5; i++) {
          this.tone(sfx, { type: 'sine', freq: (1600 + i * 380) * p, dur: 0.16, delay: i * 0.045, vol: 0.2 * v });
        }
        break;

      case 'sweep_brush':
        this.noise(sfx, { filterType: 'highpass', freq: 2400 * p, dur: 0.11, vol: 0.24 * v });
        this.noise(sfx, { filterType: 'highpass', freq: 2900 * p, dur: 0.11, delay: 0.13, vol: 0.24 * v });
        break;

      case 'crowd_wasshoi':
        this.tone(sfx, { type: 'sawtooth', freq: 290 * p, endFreq: 420 * p, dur: 0.2, vol: 0.24 * v, attack: 0.02 });
        this.tone(sfx, { type: 'sawtooth', freq: 365 * p, endFreq: 520 * p, dur: 0.2, vol: 0.2 * v, attack: 0.02 });
        this.noise(sfx, { filterType: 'bandpass', freq: 1100, q: 1.8, dur: 0.22, vol: 0.2 * v, attack: 0.03 });
        break;

      case 'banana_slip':
        this.tone(sfx, { type: 'sine', freq: 380 * p, endFreq: 1650 * p, dur: 0.14, vol: 0.36 * v });
        this.tone(sfx, { type: 'sine', freq: 1650 * p, endFreq: 480 * p, dur: 0.14, delay: 0.13, vol: 0.32 * v });
        break;

      case 'camera_shutter':
        this.noise(sfx, { filterType: 'highpass', freq: 3200, dur: 0.045, vol: 0.34 * v });
        this.tone(sfx, { type: 'square', freq: 1400 * p, endFreq: 700, dur: 0.04, delay: 0.05, vol: 0.24 * v });
        break;

      case 'rock_crack':
        this.noise(sfx, { filterType: 'bandpass', freq: 950 * p, endFreq: 220, q: 2, dur: 0.28, vol: 0.44 * v });
        this.tone(sfx, { type: 'sawtooth', freq: 160 * p, endFreq: 48, dur: 0.26, vol: 0.35 * v });
        break;

      case 'seat_recline':
        this.tone(sfx, { type: 'sawtooth', freq: 280 * p, endFreq: 175 * p, dur: 0.28, vol: 0.22 * v, attack: 0.03 });
        this.tone(sfx, { type: 'triangle', freq: 420 * p, endFreq: 260 * p, dur: 0.09, delay: 0.28, vol: 0.26 * v });
        break;

      case 'butterfly_sparkle':
        [1046.5, 1318.5, 1568, 2093].forEach((f, idx) => {
          this.tone(sfx, { type: 'sine', freq: f * p, dur: 0.22, delay: idx * 0.055, vol: 0.18 * v });
        });
        break;

      case 'reverse_beep':
        this.tone(sfx, { type: 'square', freq: 1020 * p, dur: 0.14, vol: 0.26 * v });
        break;

      case 'slot_jackpot':
        [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, idx) => {
          this.tone(sfx, { type: 'square', freq: f * p, dur: 0.12, delay: idx * 0.075, vol: 0.24 * v });
        });
        break;

      case 'coin_shower':
        for (let i = 0; i < 5; i++) {
          this.tone(sfx, {
            type: 'sine',
            freq: (1760 + (i % 3) * 440) * p,
            dur: 0.11,
            delay: i * 0.04,
            vol: 0.22 * v,
          });
        }
        break;

      case 'rocket_ignite':
        this.noise(sfx, { brown: true, filterType: 'bandpass', freq: 420 * p, endFreq: 1200 * p, q: 0.9, dur: 0.65, vol: 0.52 * v });
        this.tone(sfx, { type: 'sawtooth', freq: 110 * p, endFreq: 320 * p, dur: 0.55, vol: 0.3 * v });
        break;

      case 'fall_whistle':
        // Classic cartoon cliff-plunge slide whistle!
        this.tone(sfx, { type: 'sine', freq: 1320 * p, endFreq: 210 * p, dur: 0.95, vol: 0.34 * v, attack: 0.03 });
        break;

      case 'canyon_distant_boom':
        this.noise(sfx, { brown: true, filterType: 'lowpass', freq: 340, endFreq: 65, dur: 0.72, vol: 0.52 * v, attack: 0.02 });
        this.tone(sfx, { type: 'sine', freq: 88 * p, endFreq: 32, dur: 0.55, vol: 0.42 * v });
        break;

      case 'new_discovery_fanfare':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
          this.tone(ui, { type: 'triangle', freq: f * p, dur: 0.22, delay: idx * 0.07, vol: 0.3 * v });
        });
        break;

      case 'result_fail_stinger':
        // Comedic "wah-wah-waaah" brass trombone stinger!
        this.tone(ui, { type: 'sawtooth', freq: 311.13 * p, endFreq: 293.66 * p, dur: 0.2, vol: 0.24 * v });
        this.tone(ui, { type: 'sawtooth', freq: 293.66 * p, endFreq: 277.18 * p, dur: 0.2, delay: 0.21, vol: 0.24 * v });
        this.tone(ui, { type: 'sawtooth', freq: 277.18 * p, endFreq: 196.0 * p, dur: 0.48, delay: 0.42, vol: 0.28 * v });
        break;

      case 'true_clear_fanfare':
        [
          { f: 523.25, d: 0.0, l: 0.14 },
          { f: 659.25, d: 0.11, l: 0.14 },
          { f: 783.99, d: 0.22, l: 0.14 },
          { f: 1046.5, d: 0.34, l: 0.52 },
          { f: 1318.5, d: 0.52, l: 0.55 },
        ].forEach((n) => {
          this.tone(ui, { type: 'sawtooth', freq: n.f * p, dur: n.l, delay: n.d, vol: 0.26 * v });
          this.tone(ui, { type: 'triangle', freq: n.f * 0.5 * p, dur: n.l, delay: n.d, vol: 0.22 * v });
        });
        break;

      case 'confetti_pop':
        this.noise(sfx, { filterType: 'bandpass', freq: 1800 * p, q: 1.4, dur: 0.12, vol: 0.36 * v });
        this.tone(sfx, { type: 'sine', freq: 580 * p, endFreq: 1240 * p, dur: 0.1, vol: 0.26 * v });
        break;

      default: {
        const _exhaustive: never = cue;
        void _exhaustive;
      }
    }
  }

  public dispose(): void {
    this.stopBgm();
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
      window.removeEventListener('pointerdown', this.handleFirstGesture);
      window.removeEventListener('keydown', this.handleFirstGesture);
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
