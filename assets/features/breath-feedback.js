// Watch-style feedback for the breathing pause: haptic pulses (where the
// browser allows vibration — not on iPhone) and soft Web Audio tones.

const PHASE_MS = 4000;

/** Pulses that grow longer and closer together over one phase (in-breath). */
export function buildingPattern(total = PHASE_MS, steps = 10) {
  const pattern = [];
  for (let i = 0; i < steps; i++) {
    const on = 12 + Math.round((i / (steps - 1)) * 48); // 12 → 60 ms
    pattern.push(on, 0);
  }
  const onTotal = pattern.reduce((a, v, i) => (i % 2 === 0 ? a + v : a), 0);
  // Gaps shrink as the breath fills (weights steps..1), filling the phase.
  const weights = Array.from({ length: steps }, (_, i) => steps - i);
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const gapTotal = Math.max(0, total - onTotal);
  weights.forEach((w, i) => (pattern[i * 2 + 1] = Math.round((w / weightSum) * gapTotal)));
  pattern.pop(); // no trailing gap
  return pattern;
}

/** The out-breath: the same pulses, fading. */
export function fadingPattern(total = PHASE_MS, steps = 10) {
  const build = buildingPattern(total, steps);
  const ons = build.filter((_, i) => i % 2 === 0).reverse();
  const gaps = build.filter((_, i) => i % 2 === 1).reverse();
  return ons.flatMap((on, i) => (i < gaps.length ? [on, gaps[i]] : [on]));
}

export const HAPTICS = {
  in: () => buildingPattern(),
  hold: () => [35],
  out: () => fadingPattern(),
  rest: () => [18, 140, 18],
  done: () => [60, 120, 60, 120, 220]
};

export function hapticsSupported() {
  return typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
}

// ---- Sound: Tibetan gong + singing bowls (Web Audio synthesis) ---------------

/** A soft hall reverb from generated noise (no audio files needed). */
function makeReverb(ctx, seconds = 4.5) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3.2);
  }
  const convolver = ctx.createConvolver();
  convolver.buffer = impulse;
  return convolver;
}

/**
 * Instruments wired to `out`. Each returns immediately and schedules its own
 * envelopes at `when` (seconds, ctx time). Kept separate from playback so it
 * can also be rendered offline.
 */
export function makeSounds(ctx, out) {
  function partial(freq, amp, { when, attack, decay, beat = 0 }) {
    // Two slightly detuned sines per partial give the slow shimmer ("wah") of metal.
    [[0, 1], [beat, beat ? 0.6 : 0]].forEach(([detune, level]) => {
      if (!level) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq + detune;
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.exponentialRampToValueAtTime(amp * level, when + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + attack + decay);
      osc.connect(gain).connect(out);
      osc.start(when);
      osc.stop(when + attack + decay + 0.1);
    });
  }

  function mallet(when, { cutoff = 380, level = 0.22, length = 0.14 } = {}) {
    const frames = Math.floor(ctx.sampleRate * length);
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / frames, 2);
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    src.buffer = buffer;
    filter.type = "lowpass";
    filter.frequency.value = cutoff;
    gain.gain.value = level;
    src.connect(filter).connect(gain).connect(out);
    src.start(when);
  }

  /** Deep gong: inharmonic partials, a slight bloom after the strike, long tail. */
  function gong(when, { fundamental = 73.4, level = 0.11, length = 9 } = {}) {
    const ratios = [1, 1.5, 2.0, 2.68, 3.37, 4.12, 5.21, 6.6];
    const amps = [1, 0.55, 0.45, 0.35, 0.28, 0.2, 0.14, 0.09];
    ratios.forEach((r, i) => {
      partial(fundamental * r, level * amps[i], {
        when,
        attack: i < 3 ? 0.35 : 0.03, // low partials swell in ("bloom")
        decay: length * (1 - i * 0.09),
        beat: 0.35 + i * 0.18
      });
    });
    mallet(when, { cutoff: 300, level: level * 2 });
  }

  /** Singing bowl: bowl overtone ratios, ~1 Hz beating; struck or rubbed (slow swell). */
  function bowl(when, { fundamental = 432, level = 0.06, length = 6, rubbed = false } = {}) {
    const ratios = [1, 2.71, 5.15, 8.17];
    const amps = [1, 0.5, 0.22, 0.1];
    ratios.forEach((r, i) => {
      partial(fundamental * r, level * amps[i], {
        when,
        attack: rubbed ? 2.2 - i * 0.3 : 0.006,
        decay: length * (1 - i * 0.18),
        beat: 0.9 + i * 0.6
      });
    });
    if (!rubbed) mallet(when, { cutoff: 1800, level: level * 0.35, length: 0.05 });
  }

  return {
    in: (when) => gong(when),
    hold: (when) => bowl(when, { fundamental: 432, level: 0.05, length: 5 }),
    out: (when) => bowl(when, { fundamental: 216, level: 0.07, length: 6.5, rubbed: true }),
    rest: (when) => bowl(when, { fundamental: 324, level: 0.03, length: 4 }),
    done: (when) => {
      gong(when, { fundamental: 55, level: 0.13, length: 12 });
      bowl(when + 0.7, { fundamental: 432, level: 0.05, length: 8 });
      bowl(when + 1.5, { fundamental: 648, level: 0.035, length: 7 });
    }
  };
}

/** Dry + reverb mix into a gentle limiter. Returns the input node and master gain. */
export function makeOutput(ctx) {
  const input = ctx.createGain();
  const master = ctx.createGain();
  const reverb = makeReverb(ctx);
  const wet = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  wet.gain.value = 0.55;
  limiter.threshold.value = -14;
  limiter.ratio.value = 6;
  input.connect(master);
  input.connect(reverb).connect(wet).connect(master);
  master.connect(limiter).connect(ctx.destination);
  return { input, master };
}

// ---- Recorded singing bowl (assets/sounds/tibetan-bowl.mp3) -----------------
// One recording, played at different pitches so each phase is distinct.
// If the file is missing or can't be decoded, the synthesized sounds are used.

export const BOWL_SAMPLE_URL = "./assets/sounds/tibetan-bowl.mp3";

let sampleBytes = null; // cached ArrayBuffer (decoded per AudioContext)

/** Fetch the recording in the background (call at start-up; harmless if missing). */
export function preloadBowlSample() {
  loadSampleBytes().catch(() => {});
}

async function loadSampleBytes() {
  if (sampleBytes) return sampleBytes.slice(0);
  const res = await fetch(BOWL_SAMPLE_URL);
  if (!res.ok) throw new Error(`bowl sample ${res.status}`);
  sampleBytes = await res.arrayBuffer();
  return sampleBytes.slice(0);
}

/**
 * Phase sounds from the recorded bowl (Pixabay "Tibetan Bowl", 54.8 s). The
 * recording has three parts, each used where it fits:
 *   1.7–9.8 s   soft rubbed hum      → out-breath
 *   12.95–23 s  one clean strike     → in-breath
 *   25.5–54.5 s singing passage      → the finish
 * Levels (after removing the metallic overtones) bring the strike to about −7 dBFS,
 * the hum softer underneath.
 */
export const BOWL_SEGMENTS = {
  hum: { from: 1.7, to: 9.8 },
  strike: { from: 12.95, to: 23.0 },
  finale: { from: 25.5, to: 54.5 }
};

export function makeSampleSounds(ctx, out, buffer) {
  // Remove the bowl's metallic ring. The recording's deep note is 202 Hz (kept);
  // above it ring overtones at ~585 Hz (split 583/588 Hz → a fast metallic
  // shimmer), ~1105 Hz and ~1745 Hz. Narrow cuts take those out, then a gentle
  // low-pass rounds off what is left.
  const METALLIC_PARTIALS_HZ = [585, 1105, 1745];
  const cuts = METALLIC_PARTIALS_HZ.map((frequency) => {
    const f = ctx.createBiquadFilter();
    f.type = "peaking";
    f.frequency.value = frequency;
    f.Q.value = 5;
    f.gain.value = -28;
    return f;
  });
  const warm = ctx.createBiquadFilter();
  warm.type = "lowpass";
  warm.frequency.value = 1400;
  warm.Q.value = 0.5;
  const warm1 = cuts[0];
  cuts.reduce((prev, next) => prev.connect(next)).connect(warm).connect(out);

  function play(when, segment, { rate = 1, level = 1, fadeIn = 0.02, fadeOut = 1.5, length } = {}) {
    const from = Math.min(segment.from, buffer.duration);
    const span = Math.max(0.1, Math.min(length ?? segment.to - segment.from, buffer.duration - from));
    const seconds = span / rate; // real time
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(level, when + fadeIn);
    gain.gain.setValueAtTime(level, when + Math.max(fadeIn, seconds - fadeOut));
    gain.gain.linearRampToValueAtTime(0.0001, when + seconds);
    src.connect(gain).connect(warm1);
    src.start(when, from, span);
    src.stop(when + seconds + 0.05);
  }
  const { hum, strike, finale } = BOWL_SEGMENTS;
  return {
    // Only the recording at its natural pitch — pitched-up copies sounded metallic.
    // The holds are silent: the in-breath strike keeps ringing through them
    // (vibration, when on, still marks each hold).
    in: (when) => play(when, strike, { level: 3.8, fadeOut: 2.5 }),
    hold: () => {},
    out: (when) => play(when, hum, { level: 7.6, fadeIn: 0.4, fadeOut: 2.0 }),
    rest: () => {},
    done: (when) => play(when, finale, { level: 1.7, fadeIn: 0.3, fadeOut: 4 })
  };
}

// ---- Healing tones (solfeggio): 285 Hz in-breath, 528 Hz out-breath, 963 Hz finish

export const HEALING_TONES_HZ = { in: 285, out: 528, done: 963 };

/**
 * Pure, soft tones layered over the bowl. Each is a sine with a faint twin
 * 0.3 Hz apart (a slow, living pulse) and no overtones, so nothing metallic.
 * Higher tones sound louder to the ear, so they are set progressively softer.
 */
export function makeHealingTones(ctx, out) {
  function tone(when, frequency, { level, length, fadeIn = 1.2, fadeOut = 1.6 }) {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(level, when + fadeIn);
    gain.gain.setValueAtTime(level, when + Math.max(fadeIn, length - fadeOut));
    gain.gain.linearRampToValueAtTime(0.0001, when + length);
    gain.connect(out);
    [[frequency, 1], [frequency + 0.3, 0.45]].forEach(([f, share]) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = f;
      g.gain.value = share;
      osc.connect(g).connect(gain);
      osc.start(when);
      osc.stop(when + length + 0.05);
    });
  }
  return {
    in: (when) => tone(when, HEALING_TONES_HZ.in, { level: 0.11, length: 4.6 }),
    out: (when) => tone(when, HEALING_TONES_HZ.out, { level: 0.075, length: 4.6 }),
    done: (when) => tone(when, HEALING_TONES_HZ.done, { level: 0.045, length: 12, fadeIn: 2, fadeOut: 5 })
  };
}

export function createBreathFeedback() {
  let ctx = null;
  let output = null;
  let sounds = null;
  let tones = null;
  let ready = Promise.resolve();

  function audio() {
    if (ctx) return ctx;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    ctx = new Ctx();
    output = makeOutput(ctx);
    sounds = makeSounds(ctx, output.input); // synthesized until the recording is ready
    tones = makeHealingTones(ctx, output.master);
    const forCtx = ctx;
    const forOutput = output;
    // Cues wait for this (only the first time), so the first strike is the recording too.
    ready = Promise.race([
      loadSampleBytes()
        .then((bytes) => forCtx.decodeAudioData(bytes))
        .then((buffer) => {
          // The recording already has its own room sound: skip the reverb.
          if (ctx === forCtx) sounds = makeSampleSounds(forCtx, forOutput.master, buffer);
        })
        .catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 1500))
    ]);
    return ctx;
  }

  return {
    /** Call from the click that opens the pause (browsers need a gesture to start audio). */
    unlock() {
      const c = audio();
      if (c?.state === "suspended") c.resume();
    },
    cue(phase, { haptics, sound }) {
      if (haptics && hapticsSupported() && HAPTICS[phase]) navigator.vibrate(HAPTICS[phase]());
      if (sound && audio()) {
        const forCtx = ctx;
        ready.then(() => {
          if (ctx !== forCtx) return;
          const when = forCtx.currentTime + 0.02;
          sounds?.[phase]?.(when);
          tones?.[phase]?.(when);
        });
      }
    },
    stop() {
      if (hapticsSupported()) navigator.vibrate(0);
      if (!ctx) return;
      // Let the sound fade instead of cutting it off.
      const closing = ctx;
      const now = closing.currentTime;
      output.master.gain.cancelScheduledValues(now);
      output.master.gain.setValueAtTime(output.master.gain.value, now);
      output.master.gain.linearRampToValueAtTime(0.0001, now + 1.5);
      setTimeout(() => closing.close().catch(() => {}), 1700);
      ctx = null;
      output = null;
      sounds = null;
      tones = null;
    }
  };
}
