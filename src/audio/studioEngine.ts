import Hls from 'hls.js';
import { DEFAULT_KORDA_REMIX, type KordaEqConfig, type KordaRemixConfig } from '../../shared/kordaTypes';

export interface RemixDspParams {
  playbackRate: number;
  preservePitch: boolean;
  lofiCutoffHz: number;
  lofiQ: number;
  remixWet: number;
  remixDry: number;
}

export function computeRemixDspParams(remix: KordaRemixConfig): RemixDspParams {
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
  const playbackRate = Math.round(clamp(remix.speed, 0.5, 1.75) * 10000) / 10000;
  const lofiNorm = clamp(remix.lofi, 0, 100) / 100;
  const lofiCutoffHz = Math.round(20000 * Math.pow(1350 / 20000, lofiNorm));
  const lofiQ = Math.round((0.7 + lofiNorm * 1.1) * 1000) / 1000;
  const revNorm = clamp(remix.reverb, 0, 100) / 100;
  const remixWet = Math.round(revNorm * 0.62 * 1000) / 1000;
  const remixDry = Math.round((1 - revNorm * 0.28) * 1000) / 1000;
  return {
    playbackRate,
    preservePitch: Boolean(remix.preservePitch),
    lofiCutoffHz,
    lofiQ,
    remixWet,
    remixDry,
  };
}

export interface MeterFrame {
  left: number;
  right: number;
  low: number;
  mid: number;
  high: number;
  bins: number[]; // 24 normalized bars 0..1
}

export function computeEqHeadroomGain(bands: number[], enabled: boolean): number {
  if (!enabled) return 1;
  const maxBoost = Math.max(0, ...bands);
  return maxBoost > 0 ? Math.pow(10, -maxBoost / 20) : 1;
}

export interface SensoryDspParams {
  subBassDb: number;
  clarityMidDb: number;
  clarityAirDb: number;
  sideGain: number;
  makeupGain: number;
}

export function computeSensoryDspParams(eq: KordaEqConfig): SensoryDspParams {
  if (!eq.enabled) {
    return { subBassDb: 0, clarityMidDb: 0, clarityAirDb: 0, sideGain: 1, makeupGain: 1 };
  }
  const clampPct = (v?: number) => Math.max(0, Math.min(100, v ?? 0)) / 100;
  const bass = clampPct(eq.bassBoost);
  const clarity = clampPct(eq.clarity);
  const surround = clampPct(eq.surround);

  const subBassDb = bass * 9;
  const clarityMidDb = clarity * 4.5;
  const clarityAirDb = clarity * 6;
  const sideGain = 1 + surround * 0.85;

  const avgPositiveBoost = Math.max(0, ...eq.bands.map((b) => Math.max(0, b))) * 0.25 + bass * 2.2 + clarity * 1.1;
  const makeupGain = Math.min(1.65, Math.max(1, 1 + avgPositiveBoost * 0.08));

  return { subBassDb, clarityMidDb, clarityAirDb, sideGain, makeupGain };
}

const BAND_FREQS = [60, 230, 910, 3600, 14000];

export class KordaStudioEngine {
  private ctx: AudioContext | null = null;
  private decks: Array<{ audio: HTMLAudioElement; gain: GainNode; hls: Hls | null }> | null = null;
  private activeDeck = 0;
  private eqInput: GainNode | null = null;
  private subBassFilter: BiquadFilterNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private clarityMidFilter: BiquadFilterNode | null = null;
  private clarityAirFilter: BiquadFilterNode | null = null;
  private lofiFilter: BiquadFilterNode | null = null;
  private sideLGain: GainNode | null = null;
  private sideRGain: GainNode | null = null;
  private makeupGainNode: GainNode | null = null;
  private currentEq: KordaEqConfig | null = null;
  private currentRemix: KordaRemixConfig = { ...DEFAULT_KORDA_REMIX };
  private splitter: ChannelSplitterNode | null = null;
  private analyserMain: AnalyserNode | null = null;
  private analyserL: AnalyserNode | null = null;
  private analyserR: AnalyserNode | null = null;
  private masterGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private panner: StereoPannerNode | null = null;
  private orbitTimer: number | null = null;
  private orbitPhase = 0;
  private volumeValue = 0.85;
  private fadeFactor = 1;
  private freqData = new Uint8Array(64);
  private waveL = new Float32Array(256);
  private waveR = new Float32Array(256);

  private onEndedCb?: () => void;
  private onTimeCb?: (posMs: number, durMs: number) => void;
  private onPlayStateCb?: (playing: boolean) => void;
  private onErrorCb?: (reason: string) => void;
  private endedFired = false;
  private switching = false;
  private directMode = false;
  private directAudio: HTMLAudioElement | null = null;
  private directHls: Hls | null = null;
  private lastMediaError = '';

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }

  private captureMediaError(el: HTMLAudioElement | null, fallback?: unknown): string {
    const code = el?.error?.code;
    const msg = el?.error?.message;
    if (code) {
      this.lastMediaError = `MEDIA_${code}${msg ? `:${msg}` : ''}`;
      return this.lastMediaError;
    }
    if (fallback instanceof Error) {
      this.lastMediaError = `${fallback.name}${fallback.message ? `:${fallback.message}` : ''}`;
      return this.lastMediaError;
    }
    this.lastMediaError = 'PLAY_FAILED';
    return this.lastMediaError;
  }

  getLastMediaErrorDetail(): string {
    return this.lastMediaError;
  }

  isDirectFallbackMode(): boolean {
    return this.directMode;
  }

  unlockFromGesture(eq?: KordaEqConfig): void {
    if (this.directMode) return;
    try {
      if (eq && !this.ctx) {
        this.ensureGraph(eq);
      }
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
    } catch {
      this.directMode = true;
    }
  }

  private ensureDirectAudio(): HTMLAudioElement {
    if (this.directAudio) return this.directAudio;
    const audio = new Audio();
    audio.preload = 'auto';
    audio.volume = this.volumeValue;

    audio.addEventListener('timeupdate', () => {
      if (!this.directMode) return;
      this.onTimeCb?.((audio.currentTime || 0) * 1000, Number.isFinite(audio.duration) ? audio.duration * 1000 : 0);
      if (audio.ended && !this.endedFired) {
        this.endedFired = true;
        this.onEndedCb?.();
      }
    });
    audio.addEventListener('ended', () => {
      if (this.directMode && !this.endedFired) {
        this.endedFired = true;
        this.onEndedCb?.();
      }
    });
    audio.addEventListener('play', () => {
      if (this.directMode) {
        this.endedFired = false;
        this.onPlayStateCb?.(true);
      }
    });
    audio.addEventListener('pause', () => {
      if (this.directMode && !audio.ended && !this.switching) {
        this.onPlayStateCb?.(false);
      }
    });
    audio.addEventListener('error', () => {
      if (this.directMode && !this.switching && audio.getAttribute('src')) {
        this.onErrorCb?.(this.captureMediaError(audio));
      }
    });

    this.directAudio = audio;
    return audio;
  }

  private async playDirectUrl(url: string, isLive: boolean): Promise<void> {
    const wasDirect = this.directMode;
    this.directMode = true;
    const audio = this.ensureDirectAudio();
    audio.volume = this.volumeValue;
    if (this.directHls) {
      this.directHls.destroy();
      this.directHls = null;
    }
    if (isLive && Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true });
      this.directHls = hls;
      hls.loadSource(url);
      hls.attachMedia(audio);
    } else {
      audio.src = url;
      audio.load();
    }
    this.applyPlaybackRateToElement(audio);
    try {
      await audio.play();
      this.lastMediaError = '';
    } catch (err) {
      this.captureMediaError(audio, err);
      if (!wasDirect) {
        this.directMode = false;
        try {
          if (this.directHls) {
            this.directHls.destroy();
            this.directHls = null;
          }
          audio.pause();
          audio.removeAttribute('src');
        } catch {
          // ignore cleanup error
        }
      }
      throw err;
    }
  }

  setCallbacks(cbs: {
    onEnded?: () => void;
    onTime?: (posMs: number, durMs: number) => void;
    onPlayState?: (playing: boolean) => void;
    onError?: (reason: string) => void;
  }): void {
    this.onEndedCb = cbs.onEnded;
    this.onTimeCb = cbs.onTime;
    this.onPlayStateCb = cbs.onPlayState;
    this.onErrorCb = cbs.onError;
  }

  private ensureGraph(eq: KordaEqConfig): void {
    if (this.ctx) return;
    const ctx = new AudioContext();
    this.ctx = ctx;

    const eqInput = ctx.createGain();
    this.eqInput = eqInput;

    const subBassFilter = ctx.createBiquadFilter();
    subBassFilter.type = 'lowshelf';
    subBassFilter.frequency.value = 45;
    subBassFilter.Q.value = 0.85;
    this.subBassFilter = subBassFilter;

    const filters = BAND_FREQS.map((freq, idx) => {
      const f = ctx.createBiquadFilter();
      f.type = idx === 0 ? 'lowshelf' : idx === BAND_FREQS.length - 1 ? 'highshelf' : 'peaking';
      f.frequency.value = freq;
      f.Q.value = 1.0;
      return f;
    });
    this.filters = filters;

    const clarityMidFilter = ctx.createBiquadFilter();
    clarityMidFilter.type = 'peaking';
    clarityMidFilter.frequency.value = 3200;
    clarityMidFilter.Q.value = 1.1;
    this.clarityMidFilter = clarityMidFilter;

    const clarityAirFilter = ctx.createBiquadFilter();
    clarityAirFilter.type = 'highshelf';
    clarityAirFilter.frequency.value = 11000;
    this.clarityAirFilter = clarityAirFilter;

    const lofiFilter = ctx.createBiquadFilter();
    lofiFilter.type = 'lowpass';
    lofiFilter.frequency.value = 20000;
    lofiFilter.Q.value = 0.7;
    this.lofiFilter = lofiFilter;

    eqInput.connect(subBassFilter);
    subBassFilter.connect(filters[0]);
    for (let i = 1; i < filters.length; i++) {
      filters[i - 1].connect(filters[i]);
    }
    filters[filters.length - 1].connect(clarityMidFilter);
    clarityMidFilter.connect(clarityAirFilter);
    clarityAirFilter.connect(lofiFilter);

    // Mid-Side Stereo Widener: M = (L+R)*0.5, S = (L-R)*0.5*g -> L' = M+S, R' = M-S
    const msSplitter = ctx.createChannelSplitter(2);
    const midGain = ctx.createGain();
    midGain.gain.value = 0.5;
    const sideLGain = ctx.createGain();
    sideLGain.gain.value = 0.5;
    const sideRGain = ctx.createGain();
    sideRGain.gain.value = -0.5;
    const sideSum = ctx.createGain();
    const sideInvert = ctx.createGain();
    sideInvert.gain.value = -1;
    const msMerger = ctx.createChannelMerger(2);

    lofiFilter.connect(msSplitter);
    msSplitter.connect(midGain, 0);
    msSplitter.connect(midGain, 1);
    msSplitter.connect(sideLGain, 0);
    msSplitter.connect(sideRGain, 1);
    sideLGain.connect(sideSum);
    sideRGain.connect(sideSum);
    sideSum.connect(sideInvert);
    midGain.connect(msMerger, 0, 0);
    midGain.connect(msMerger, 0, 1);
    sideSum.connect(msMerger, 0, 0);
    sideInvert.connect(msMerger, 0, 1);

    this.sideLGain = sideLGain;
    this.sideRGain = sideRGain;

    const postEq = msMerger;

    const dryGain = ctx.createGain();
    const wetGain = ctx.createGain();
    const convolver = ctx.createConvolver();
    convolver.buffer = this.buildHallImpulse(ctx);
    const panner = ctx.createStereoPanner();
    const makeupGainNode = ctx.createGain();
    makeupGainNode.gain.value = 1;
    const masterGain = ctx.createGain();
    masterGain.gain.value = this.volumeValue;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -2.0;
    limiter.knee.value = 6;
    limiter.ratio.value = 10;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.14;

    const analyserMain = ctx.createAnalyser();
    analyserMain.fftSize = 128;
    analyserMain.smoothingTimeConstant = 0.72;
    this.freqData = new Uint8Array(analyserMain.frequencyBinCount);

    const splitter = ctx.createChannelSplitter(2);
    const analyserL = ctx.createAnalyser();
    const analyserR = ctx.createAnalyser();
    analyserL.fftSize = 256;
    analyserR.fftSize = 256;

    postEq.connect(dryGain);
    postEq.connect(convolver);
    convolver.connect(wetGain);
    dryGain.connect(panner);
    wetGain.connect(panner);
    panner.connect(makeupGainNode);
    makeupGainNode.connect(masterGain);
    masterGain.connect(limiter);
    limiter.connect(analyserMain);
    limiter.connect(splitter);
    splitter.connect(analyserL, 0);
    splitter.connect(analyserR, 1);
    analyserMain.connect(ctx.destination);

    this.makeupGainNode = makeupGainNode;

    this.dryGain = dryGain;
    this.wetGain = wetGain;
    this.panner = panner;
    this.masterGain = masterGain;
    this.analyserMain = analyserMain;
    this.splitter = splitter;
    this.analyserL = analyserL;
    this.analyserR = analyserR;

    const makeDeck = (idx: number) => {
      const audio = new Audio();
      audio.crossOrigin = 'anonymous';
      audio.preload = 'auto';
      const src = ctx.createMediaElementSource(audio);
      const gain = ctx.createGain();
      src.connect(gain);
      gain.connect(eqInput);

      audio.addEventListener('timeupdate', () => {
        if (this.activeDeck === idx) {
          this.onTimeCb?.((audio.currentTime || 0) * 1000, Number.isFinite(audio.duration) ? audio.duration * 1000 : 0);
          if (audio.ended && !this.endedFired) {
            this.endedFired = true;
            this.onEndedCb?.();
          }
        }
      });
      audio.addEventListener('ended', () => {
        if (this.activeDeck === idx && !this.endedFired) {
          this.endedFired = true;
          this.onEndedCb?.();
        }
      });
      audio.addEventListener('play', () => {
        if (this.activeDeck === idx) {
          this.endedFired = false;
          this.onPlayStateCb?.(true);
        }
      });
      audio.addEventListener('pause', () => {
        if (this.activeDeck === idx && !audio.ended && !this.switching) {
          this.onPlayStateCb?.(false);
        }
      });
      audio.addEventListener('error', () => {
        if (this.activeDeck === idx && !this.switching && audio.getAttribute('src')) {
          this.onErrorCb?.(this.captureMediaError(audio));
        }
      });
      return { audio, gain, hls: null };
    };

    this.decks = [makeDeck(0), makeDeck(1)];
    this.applyEq(eq);
    this.applyRemix(this.currentRemix);
  }

  private applyPlaybackRateToElement(audio: HTMLAudioElement | null): void {
    if (!audio) return;
    const p = computeRemixDspParams(this.currentRemix);
    try {
      audio.defaultPlaybackRate = p.playbackRate;
      audio.playbackRate = p.playbackRate;
      const el = audio as HTMLAudioElement & { preservesPitch?: boolean; webkitPreservesPitch?: boolean; mozPreservesPitch?: boolean };
      el.preservesPitch = p.preservePitch;
      el.webkitPreservesPitch = p.preservePitch;
      el.mozPreservesPitch = p.preservePitch;
    } catch {
      // ignore unsupported rate properties
    }
  }

  private syncSpatialAndReverb(): void {
    if (!this.ctx || !this.dryGain || !this.wetGain || !this.panner) return;
    const now = this.ctx.currentTime;
    const remixParams = computeRemixDspParams(this.currentRemix);
    const spatial = this.currentEq?.spatial ?? 'OFF';

    if (this.orbitTimer !== null) {
      window.clearInterval(this.orbitTimer);
      this.orbitTimer = null;
    }
    this.panner.pan.setTargetAtTime(0, now, 0.02);

    let spatialDry = 1;
    let spatialWet = 0;
    if (spatial === 'STUDIO') {
      spatialDry = 0.92;
      spatialWet = 0.14;
    } else if (spatial === 'HALL') {
      spatialDry = 0.82;
      spatialWet = 0.32;
    } else if (spatial === 'ORBIT_8D') {
      spatialDry = 0.88;
      spatialWet = 0.22;
      this.orbitTimer = window.setInterval(() => {
        this.orbitPhase += 0.055;
        if (this.panner) this.panner.pan.value = Math.sin(this.orbitPhase) * 0.72;
      }, 60);
    }

    const dry = Math.min(spatialDry, remixParams.remixDry);
    const wet = Math.max(spatialWet, remixParams.remixWet);
    this.dryGain.gain.setTargetAtTime(dry, now, 0.02);
    this.wetGain.gain.setTargetAtTime(wet, now, 0.02);
  }

  applyRemix(remix: KordaRemixConfig): void {
    this.currentRemix = { ...remix };
    const p = computeRemixDspParams(this.currentRemix);
    if (this.decks) {
      this.applyPlaybackRateToElement(this.decks[0].audio);
      this.applyPlaybackRateToElement(this.decks[1].audio);
    }
    this.applyPlaybackRateToElement(this.directAudio);
    if (this.ctx && this.lofiFilter) {
      const now = this.ctx.currentTime;
      this.lofiFilter.frequency.setTargetAtTime(p.lofiCutoffHz, now, 0.025);
      this.lofiFilter.Q.setTargetAtTime(p.lofiQ, now, 0.025);
    }
    this.syncSpatialAndReverb();
  }

  private buildHallImpulse(ctx: AudioContext): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * 1.15);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.24)) * 0.14;
      }
    }
    return buf;
  }

  applyEq(eq: KordaEqConfig): void {
    this.currentEq = eq;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const feel = computeSensoryDspParams(eq);
    if (this.eqInput) {
      this.eqInput.gain.setTargetAtTime(computeEqHeadroomGain(eq.bands, eq.enabled), now, 0.015);
    }
    this.subBassFilter?.gain.setTargetAtTime(feel.subBassDb, now, 0.018);
    this.filters.forEach((f, i) => {
      f.gain.setTargetAtTime(eq.enabled ? eq.bands[i] ?? 0 : 0, now, 0.015);
    });
    this.clarityMidFilter?.gain.setTargetAtTime(feel.clarityMidDb, now, 0.018);
    this.clarityAirFilter?.gain.setTargetAtTime(feel.clarityAirDb, now, 0.018);
    this.sideLGain?.gain.setTargetAtTime(0.5 * feel.sideGain, now, 0.02);
    this.sideRGain?.gain.setTargetAtTime(-0.5 * feel.sideGain, now, 0.02);
    this.makeupGainNode?.gain.setTargetAtTime(feel.makeupGain, now, 0.02);
    this.syncSpatialAndReverb();
  }

  setVolume(level: number): void {
    this.volumeValue = Math.max(0, Math.min(1, level));
    const effective = Math.max(0, Math.min(1, this.volumeValue * this.fadeFactor));
    if (this.directAudio) {
      this.directAudio.volume = effective;
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(effective, this.ctx.currentTime, 0.015);
    }
  }

  setFadeFactor(factor: number): void {
    this.fadeFactor = Math.max(0, Math.min(1, factor));
    const effective = Math.max(0, Math.min(1, this.volumeValue * this.fadeFactor));
    if (this.directAudio) {
      this.directAudio.volume = effective;
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(effective, this.ctx.currentTime, 0.05);
    }
  }

  async playUrl(url: string, eq: KordaEqConfig, isLive = false, crossfadeSec = 0): Promise<void> {
    this.lastMediaError = '';
    this.switching = true;
    this.endedFired = false;

    try {
      if (this.directMode) {
        await this.playDirectUrl(url, isLive);
        return;
      }

      try {
        this.ensureGraph(eq);
      } catch {
        await this.playDirectUrl(url, isLive);
        return;
      }

      if (this.ctx?.state === 'suspended') {
        await Promise.race([this.ctx.resume().catch(() => {}), this.delay(450)]);
      }

      const decks = this.decks!;
      const prevIdx = this.activeDeck;
      const nextIdx = crossfadeSec > 0 ? 1 - prevIdx : prevIdx;
      const prev = decks[prevIdx];
      const next = decks[nextIdx];

      if (next.hls) {
        next.hls.destroy();
        next.hls = null;
      }

      if (crossfadeSec > 0 && nextIdx !== prevIdx && !prev.audio.paused) {
        const now = this.ctx!.currentTime;
        prev.gain.gain.setValueAtTime(prev.gain.gain.value, now);
        prev.gain.gain.linearRampToValueAtTime(0, now + crossfadeSec);
        const old = prev.audio;
        window.setTimeout(() => {
          if (this.activeDeck !== prevIdx) {
            old.pause();
            old.removeAttribute('src');
          }
        }, crossfadeSec * 1000 + 100);
        next.gain.gain.setValueAtTime(0.01, now);
        next.gain.gain.linearRampToValueAtTime(1, now + crossfadeSec);
      } else {
        prev.audio.pause();
        next.gain.gain.value = 1;
      }

      this.activeDeck = nextIdx;
      if (isLive && Hls.isSupported()) {
        const hls = new Hls({ enableWorker: true });
        next.hls = hls;
        hls.loadSource(url);
        hls.attachMedia(next.audio);
      } else {
        next.audio.src = url;
        next.audio.load();
      }
      this.applyPlaybackRateToElement(next.audio);

      try {
        await next.audio.play();
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          throw err;
        }
        this.captureMediaError(next.audio, err);
        try {
          if (next.hls) {
            next.hls.destroy();
            next.hls = null;
          }
          next.audio.pause();
          next.audio.removeAttribute('src');
        } catch {
          // ignore cleanup error
        }
        await this.playDirectUrl(url, isLive);
      }
    } finally {
      this.switching = false;
    }
  }

  getPlaybackClockMs(): number {
    const audio = this.directMode ? this.directAudio : this.decks?.[this.activeDeck]?.audio;
    if (!audio || !Number.isFinite(audio.currentTime)) return 0;
    return audio.currentTime * 1000;
  }

  async play(eq: KordaEqConfig): Promise<void> {
    if (this.directMode) {
      const audio = this.ensureDirectAudio();
      await audio.play();
      return;
    }
    try {
      this.ensureGraph(eq);
      if (this.ctx?.state === 'suspended') {
        await Promise.race([this.ctx.resume().catch(() => {}), this.delay(450)]);
      }
      await this.decks![this.activeDeck].audio.play();
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
      const webAudioSrc = this.decks?.[this.activeDeck]?.audio.getAttribute('src');
      if (webAudioSrc) {
        await this.playDirectUrl(webAudioSrc, false);
      } else {
        this.captureMediaError(this.decks?.[this.activeDeck]?.audio ?? null, err);
        throw err;
      }
    }
  }

  pause(): void {
    if (this.directMode) {
      this.directAudio?.pause();
      return;
    }
    this.decks?.[this.activeDeck].audio.pause();
  }

  seekTo(ms: number): void {
    const audio = this.directMode ? this.directAudio : this.decks?.[this.activeDeck].audio;
    if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
      audio.currentTime = Math.max(0, Math.min(audio.duration, ms / 1000));
    }
  }

  getMeterFrame(): MeterFrame {
    const emptyBins = Array.from({ length: 24 }, () => 0);
    if (this.directMode) {
      if (!this.directAudio || this.directAudio.paused) {
        return { left: 0, right: 0, low: 0, mid: 0, high: 0, bins: emptyBins };
      }
      const t = (this.directAudio.currentTime || 0) * 3.8;
      const bins = Array.from({ length: 24 }, (_, idx) => {
        const wave = 0.32 + 0.28 * Math.sin(t * (1.2 + idx * 0.17) + idx * 0.85);
        const tilt = idx < 8 ? 1.15 : idx < 16 ? 0.92 : 0.72;
        return Math.max(0.08, Math.min(0.88, wave * tilt * Math.max(0.25, this.volumeValue)));
      });
      const avg = (a: number, b: number) => bins.slice(a, b).reduce((s, v) => s + v, 0) / Math.max(1, b - a);
      const low = avg(0, 6);
      const mid = avg(6, 15);
      const high = avg(15, 24);
      const level = Math.min(0.85, (low * 0.5 + mid * 0.35 + high * 0.15) * 1.15);
      return { left: level, right: Math.max(0.05, level * 0.94), low, mid, high, bins };
    }
    if (!this.analyserMain || !this.analyserL || !this.analyserR || !this.decks || this.decks[this.activeDeck].audio.paused) {
      return { left: 0, right: 0, low: 0, mid: 0, high: 0, bins: emptyBins };
    }

    this.analyserMain.getByteFrequencyData(this.freqData);
    this.analyserL.getFloatTimeDomainData(this.waveL);
    this.analyserR.getFloatTimeDomainData(this.waveR);

    const rms = (arr: Float32Array) => {
      let sum = 0;
      for (let i = 0; i < arr.length; i++) sum += arr[i] * arr[i];
      return Math.min(1, Math.sqrt(sum / Math.max(1, arr.length)) * 3.1);
    };

    const left = rms(this.waveL);
    const right = rms(this.waveR);
    const bins = Array.from({ length: 24 }, (_, idx) => {
      const start = Math.floor((idx / 24) * 32);
      const end = Math.max(start + 1, Math.floor(((idx + 1) / 24) * 32));
      let s = 0;
      for (let k = start; k < end; k++) s += this.freqData[k] ?? 0;
      return Math.min(1, s / Math.max(1, end - start) / 235);
    });

    const avg = (a: number, b: number) => {
      let s = 0;
      for (let i = a; i < b; i++) s += bins[i] ?? 0;
      return s / Math.max(1, b - a);
    };
    return { left, right, low: avg(0, 6), mid: avg(6, 15), high: avg(15, 24), bins };
  }
}

export const studioEngine = new KordaStudioEngine();
