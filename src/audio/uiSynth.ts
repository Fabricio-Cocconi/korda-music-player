// Pure Web Audio API tactile feedback synthesizer — zero external sound asset dependencies.

let sharedCtx: AudioContext | null = null;
let bootPlayedOnce = false;
let lastTickAt = 0;

function triggerAndroidHaptic(): void {
  try {
    if (typeof window !== 'undefined') {
      (window as unknown as { __KORDA_ANDROID__?: { hapticTick?: () => void } }).__KORDA_ANDROID__?.hapticTick?.();
    }
  } catch {
    // non-fatal
  }
}

function ensureCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx || sharedCtx.state === 'closed') sharedCtx = new Ctor();
  if (sharedCtx.state === 'suspended') void sharedCtx.resume().catch(() => {});
  return sharedCtx;
}

export function playKnobTick(enabled: boolean): void {
  if (!enabled) return;
  const nowMs = performance.now();
  if (nowMs - lastTickAt < 26) return;
  lastTickAt = nowMs;
  triggerAndroidHaptic();

  const ctx = ensureCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1450, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.018);
    g.gain.setValueAtTime(0.06, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.024);
  } catch {
    // non-fatal
  }
}

export function playKeyClick(enabled: boolean): void {
  if (!enabled) return;
  triggerAndroidHaptic();
  const ctx = ensureCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.exponentialRampToValueAtTime(320, t + 0.028);
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.032);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.036);
  } catch {
    // non-fatal
  }
}

export function playStartupChord(enabled: boolean): boolean {
  if (!enabled || bootPlayedOnce) return false;
  bootPlayedOnce = true;

  const ctx = ensureCtx();
  if (!ctx) return true;
  try {
    const now = ctx.currentTime + 0.02;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.22, now + 0.05);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);
    master.connect(ctx.destination);

    const voicing = [261.63, 392.0, 587.33, 659.25];
    voicing.forEach((freq, idx) => {
      const t0 = now + idx * 0.045;
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      const vg = ctx.createGain();
      vg.gain.setValueAtTime(0.0001, t0);
      vg.gain.linearRampToValueAtTime(0.22 - idx * 0.03, t0 + 0.03);
      vg.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.35);
      osc.connect(vg);
      vg.connect(master);
      osc.start(t0);
      osc.stop(t0 + 1.4);
    });
  } catch {
    // non-fatal
  }
  return true;
}

export function resetUiSynthForTest(): void {
  bootPlayedOnce = false;
  lastTickAt = 0;
  sharedCtx = null;
}

export function playCassetteInsertSound(enabled: boolean): void {
  if (!enabled) return;
  triggerAndroidHaptic();
  const ctx = ensureCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;

    // 1. Tape carriage slide
    const slideOsc = ctx.createOscillator();
    const slideFilter = ctx.createBiquadFilter();
    const slideGain = ctx.createGain();
    slideOsc.type = 'sawtooth';
    slideOsc.frequency.setValueAtTime(210, t);
    slideOsc.frequency.exponentialRampToValueAtTime(92, t + 0.14);
    slideFilter.type = 'lowpass';
    slideFilter.frequency.setValueAtTime(680, t);
    slideGain.gain.setValueAtTime(0.001, t);
    slideGain.gain.linearRampToValueAtTime(0.075, t + 0.03);
    slideGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    slideOsc.connect(slideFilter);
    slideFilter.connect(slideGain);
    slideGain.connect(ctx.destination);
    slideOsc.start(t);
    slideOsc.stop(t + 0.16);

    // 2. Cradle mechanical thump
    const thumpOsc = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thumpOsc.type = 'triangle';
    thumpOsc.frequency.setValueAtTime(145, t + 0.19);
    thumpOsc.frequency.exponentialRampToValueAtTime(52, t + 0.29);
    thumpGain.gain.setValueAtTime(0.001, t + 0.19);
    thumpGain.gain.linearRampToValueAtTime(0.14, t + 0.205);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.31);
    thumpOsc.connect(thumpGain);
    thumpGain.connect(ctx.destination);
    thumpOsc.start(t + 0.19);
    thumpOsc.stop(t + 0.32);

    // 3. Smoked glass door metallic latch snap
    const latchOsc = ctx.createOscillator();
    const latchGain = ctx.createGain();
    latchOsc.type = 'sine';
    latchOsc.frequency.setValueAtTime(1180, t + 0.42);
    latchOsc.frequency.exponentialRampToValueAtTime(360, t + 0.465);
    latchGain.gain.setValueAtTime(0.001, t + 0.42);
    latchGain.gain.linearRampToValueAtTime(0.11, t + 0.428);
    latchGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.475);
    latchOsc.connect(latchGain);
    latchGain.connect(ctx.destination);
    latchOsc.start(t + 0.42);
    latchOsc.stop(t + 0.48);
  } catch {
    // non-fatal
  }
}
