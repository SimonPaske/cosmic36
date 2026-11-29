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

export function createBreathFeedback() {
  let ctx = null;
  let master = null;

  function audio() {
    if (ctx) return ctx;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    ctx = new Ctx();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
    return ctx;
  }

  function glide(from, to, seconds, peak = 0.06) {
    const c = audio();
    if (!c) return;
    const t0 = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(from, t0);
    osc.frequency.linearRampToValueAtTime(to, t0 + seconds);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + 0.6);
    gain.gain.setValueAtTime(peak, t0 + seconds - 0.8);
    gain.gain.linearRampToValueAtTime(0.0001, t0 + seconds);
    osc.connect(gain).connect(master);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.05);
  }

  function bell(freq, peak = 0.05, seconds = 1.6) {
    const c = audio();
    if (!c) return;
    const t0 = c.currentTime;
    [1, 2.01].forEach((mult, i) => {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "sine";
      osc.frequency.value = freq * mult;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(peak / (i + 1), t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
      osc.connect(gain).connect(master);
      osc.start(t0);
      osc.stop(t0 + seconds + 0.05);
    });
  }

  const SOUNDS = {
    in: () => glide(220, 330, 3.9),
    hold: () => bell(660),
    out: () => glide(330, 220, 3.9),
    rest: () => bell(440, 0.04),
    done: () => {
      bell(523);
      setTimeout(() => bell(784), 350);
    }
  };

  return {
    /** Call from the click that opens the pause (browsers need a gesture to start audio). */
    unlock() {
      const c = audio();
      if (c?.state === "suspended") c.resume();
    },
    cue(phase, { haptics, sound }) {
      if (haptics && hapticsSupported() && HAPTICS[phase]) navigator.vibrate(HAPTICS[phase]());
      if (sound && SOUNDS[phase]) SOUNDS[phase]();
    },
    stop() {
      if (hapticsSupported()) navigator.vibrate(0);
      if (ctx) {
        ctx.close().catch(() => {});
        ctx = null;
        master = null;
      }
    }
  };
}
