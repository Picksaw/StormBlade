/** Shared WebAudio core — context, buses, mixing, ducking, voice budget.
 *  Everything is created lazily so the module is safe in non-browser
 *  contexts (verify scripts bundle the engine under Node). */

export type Levels = { master: number; music: number; sfx: number; muted: boolean };

export const levels: Levels = { master: 1, music: 1, sfx: 1, muted: false };

export type Bus = {
  ctx: AudioContext;
  /** post-everything output (pre-destination) */
  master: GainNode;
  comp: DynamicsCompressorNode;
  /** sound effects bus */
  sfxBus: GainNode;
  /** music bus (rides the duck gain) */
  musicBus: GainNode;
  /** ambience bus (rides the duck gain) */
  ambBus: GainNode;
  /** shared duck point for music + ambience */
  duck: GainNode;
};

let bus: Bus | null = null;

/** Base output trim — keeps the compressor working in its sweet spot. */
const MASTER_TRIM = 0.9;
/** SFX headroom over the unity bus — keeps transients above the music bed. */
export const SFX_BOOST = 2.4;
/** Music sits under the SFX so combat is never masked. */
const MUSIC_TRIM = 0.5;

/** Build the full bus graph on ANY context (realtime or offline). */
export function buildBuses(ctx: AudioContext): Bus {
  const master = ctx.createGain();
  master.gain.value = MASTER_TRIM;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.knee.value = 18;
  comp.ratio.value = 5;
  comp.attack.value = 0.004;
  comp.release.value = 0.22;
  master.connect(comp);
  comp.connect(ctx.destination);

  const sfxBus = ctx.createGain();
  const duck = ctx.createGain();
  const musicBus = ctx.createGain();
  const ambBus = ctx.createGain();
  sfxBus.connect(master);
  musicBus.connect(duck);
  ambBus.connect(duck);
  duck.connect(master);

  const built: Bus = { ctx, master, comp, sfxBus, musicBus, ambBus, duck };
  applyLevels(built);
  return built;
}

export function ensureBus(): Bus | null {
  if (bus) {
    if (bus.ctx.state === 'suspended') void bus.ctx.resume();
    return bus;
  }
  if (typeof window === 'undefined') return null;
  const AC: typeof AudioContext | undefined =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  bus = buildBuses(new AC());
  applyLevels();
  return bus;
}

export function activeBus(): Bus | null {
  return bus;
}

export function applyLevels(target?: Bus) {
  const b = target ?? bus;
  if (!b) return;
  const t = b.ctx.currentTime;
  // drop any in-flight duck/pause ramps so the new levels win immediately
  b.master.gain.cancelScheduledValues(t);
  b.sfxBus.gain.cancelScheduledValues(t);
  b.duck.gain.cancelScheduledValues(t);
  b.master.gain.setTargetAtTime(levels.muted ? 0 : MASTER_TRIM * levels.master, t, 0.03);
  b.sfxBus.gain.setTargetAtTime(levels.sfx * SFX_BOOST, t, 0.03);
  b.duck.gain.setTargetAtTime(levels.music * MUSIC_TRIM, t, 0.03);
}

/** Momentary music/ambience duck for important events (boss, game over…). */
export function duckMusic(amount = 0.32, hold = 0.5, release = 1.1) {
  if (!bus) return;
  const g = bus.duck.gain;
  const t = bus.ctx.currentTime;
  const base = levels.music * MUSIC_TRIM;
  const target = levels.muted ? 0 : base * amount;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(target, t + 0.07);
  g.setValueAtTime(target, t + 0.07 + hold);
  g.linearRampToValueAtTime(levels.muted ? 0 : base, t + 0.07 + hold + release);
}

/** Full pause: music+ambience fall to a whisper, resume restores. */
export function setPauseDuck(on: boolean) {
  if (!bus) return;
  const g = bus.duck.gain;
  const t = bus.ctx.currentTime;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(on ? levels.music * MUSIC_TRIM * 0.05 : levels.muted ? 0 : levels.music * MUSIC_TRIM, t + 0.35);
}

/* ------------------------------------------------------------------ noise */

const whiteCache = new WeakMap<AudioContext, AudioBuffer>();
const brownCache = new WeakMap<AudioContext, AudioBuffer>();

export function whiteNoise(ctx: AudioContext): AudioBuffer {
  const hit = whiteCache.get(ctx);
  if (hit) return hit;
  const len = Math.floor(ctx.sampleRate * 0.6);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  whiteCache.set(ctx, buf);
  return buf;
}

export function brownNoise(ctx: AudioContext): AudioBuffer {
  const hit = brownCache.get(ctx);
  if (hit) return hit;
  const len = Math.floor(ctx.sampleRate * 2.4);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    last = (last + 0.02 * w) / 1.02;
    d[i] = last * 3.2;
  }
  brownCache.set(ctx, buf);
  return buf;
}

/* -------------------------------------------------------------- voice cap */

let liveVoices = 0;

/** Reserve a mixed-voice slot so dense combat can never stack into mud. */
export function grabVoice(cap = 26): boolean {
  if (liveVoices >= cap) return false;
  liveVoices++;
  return true;
}

export function releaseVoice(afterMs: number) {
  const ms = Math.max(10, afterMs);
  setTimeout(() => {
    liveVoices = Math.max(0, liveVoices - 1);
  }, ms);
}

export function voiceCount(): number {
  return liveVoices;
}

/* ------------------------------------------------------------------ utils */

export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const randInt = (a: number, b: number) => Math.floor(rand(a, b + 1));
export const pick = <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
export const clampNum = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const midiHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/** Shared feedback delay used by leads/bells — one per context. */
const delayCache = new WeakMap<AudioContext, { in: GainNode; out: GainNode }>();
export function echoSend(ctx: AudioContext, dest: AudioNode, time = 0.3, fb = 0.34) {
  const hit = delayCache.get(ctx);
  if (hit) return hit.in;
  const input = ctx.createGain();
  const delay = ctx.createDelay(1.5);
  delay.delayTime.value = time;
  const fbGain = ctx.createGain();
  fbGain.gain.value = fb;
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 4200;
  input.connect(delay);
  delay.connect(tone);
  tone.connect(fbGain);
  fbGain.connect(delay);
  const out = ctx.createGain();
  out.gain.value = 0.85;
  tone.connect(out);
  out.connect(dest);
  delayCache.set(ctx, { in: input, out });
  input.connect(dest); // dry path
  return input;
}
