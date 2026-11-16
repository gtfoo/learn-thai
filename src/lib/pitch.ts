// Pitch for the tone drill (build plan Phase 5: "pitch contour comparison for
// single-word tone drills"). Pure functions, no imports: the page runs them on
// your recording, the server re-runs the scoring, and the tests run them on
// synthetic signals and on Praat-tracked fixtures.
//
// The reference contours are tracked by Praat (Parselmouth) on the laptop
// (pipeline/pitch.py) and shipped as raw Hz frames in content/pitch.json. Your
// voice is tracked here by YIN. Both then go through the SAME normaliser
// (contourFrom), so the comparison never depends on two pieces of code
// agreeing about what a contour is.

export const TONES = ["mid", "low", "falling", "high", "rising"] as const;
export type Tone = (typeof TONES)[number];
export type Strictness = "relaxed" | "normal" | "strict";

const RATE = 16000; // everything is tracked at 16 kHz: Thai pitch is 75-500 Hz
const HOP = 160; // 10 ms
const WIN = 400; // 25 ms integration window
const FMIN = 75;
const FMAX = 500;
const TAU_MIN = Math.floor(RATE / FMAX);
const TAU_MAX = Math.ceil(RATE / FMIN);
const THRESHOLD = 0.15;
const FALLBACK = 0.45;
export const POINTS = 20;
export const FRAME_SECONDS = HOP / RATE;

/** Box-filter decimation to 16 kHz. Enough for pitch; never used for listening. */
export function resample(pcm: Float32Array, rate: number): Float32Array {
  if (rate === RATE) return pcm;
  const ratio = rate / RATE;
  const out = new Float32Array(Math.floor(pcm.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const a = Math.floor(i * ratio);
    const b = Math.max(a + 1, Math.floor((i + 1) * ratio));
    let s = 0;
    for (let j = a; j < b && j < pcm.length; j++) s += pcm[j];
    out[i] = s / (b - a);
  }
  return out;
}

/** YIN (de Cheveigné & Kawahara 2002): Hz per 10 ms frame, 0 where unvoiced. */
export function track(pcm: Float32Array, rate: number): number[] {
  const x = resample(pcm, rate);
  const frames: number[] = [];
  const need = WIN + TAU_MAX + 2;
  let peak = 0;
  const rms: number[] = [];
  for (let start = 0; start + need <= x.length; start += HOP) {
    let e = 0;
    for (let j = 0; j < WIN; j++) e += x[start + j] ** 2;
    const r = Math.sqrt(e / WIN);
    rms.push(r);
    if (r > peak) peak = r;
  }
  const d = new Float64Array(TAU_MAX + 2);
  for (let f = 0, start = 0; start + need <= x.length; f++, start += HOP) {
    if (rms[f] < peak * 0.05 || rms[f] < 1e-4) {
      frames.push(0);
      continue;
    }
    for (let tau = 1; tau <= TAU_MAX + 1; tau++) {
      let s = 0;
      for (let j = 0; j < WIN; j++) {
        const v = x[start + j] - x[start + j + tau];
        s += v * v;
      }
      d[tau] = s;
    }
    // Cumulative mean normalised difference.
    let run = 0;
    const cm = new Float64Array(TAU_MAX + 2);
    cm[0] = 1;
    for (let tau = 1; tau <= TAU_MAX + 1; tau++) {
      run += d[tau];
      cm[tau] = run === 0 ? 1 : (d[tau] * tau) / run;
    }
    let tau = -1;
    for (let t = TAU_MIN; t <= TAU_MAX; t++) {
      if (cm[t] < THRESHOLD) {
        while (t + 1 <= TAU_MAX && cm[t + 1] < cm[t]) t++;
        tau = t;
        break;
      }
    }
    if (tau < 0) {
      // No dip under the threshold: breathy or creaky voice (a falling ค่ะ
      // ends near 85 Hz). Take the best dip if it is still clearly periodic;
      // white noise stays far above this (the tests' control).
      let best = TAU_MIN;
      for (let t = TAU_MIN + 1; t <= TAU_MAX; t++) if (cm[t] < cm[best]) best = t;
      if (cm[best] < FALLBACK) tau = best;
    }
    if (tau < 0) {
      frames.push(0);
      continue;
    }
    // Parabolic interpolation around the minimum.
    const a = cm[tau - 1], b = cm[tau], c = cm[tau + 1];
    const den = a + c - 2 * b;
    const shift = den === 0 ? 0 : (a - c) / (2 * den);
    frames.push(RATE / (tau + Math.max(-1, Math.min(1, shift))));
  }
  return frames;
}

const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export type Contour = { points: number[]; seconds: number };

/**
 * Hz frames -> POINTS semitone values, mean removed. The longest voiced run
 * (gaps up to 60 ms bridged: a fast tone movement can blank a few frames) is the syllable; octave jumps (> 7 st from the
 * local median) are dropped; a 5-frame median smooths. Null when there is not
 * 120 ms of voice: silence is "didn't hear you", never a score.
 */
export function contourFrom(hz: number[]): Contour | null {
  const runs: [number, number][] = [];
  let s = -1, gap = 0;
  for (let i = 0; i <= hz.length; i++) {
    const v = i < hz.length && hz[i] > 0;
    if (v) {
      if (s < 0) s = i;
      gap = 0;
    } else if (s >= 0 && (++gap > 6 || i === hz.length)) {
      runs.push([s, i - gap + 1]);
      s = -1;
      gap = 0;
    }
  }
  if (!runs.length) return null;
  const [a, b] = runs.reduce((m, r) => (r[1] - r[0] > m[1] - m[0] ? r : m));
  const seg = hz.slice(a, b).map((v) => (v > 0 ? 12 * Math.log2(v) : NaN));
  // Octave errors: compare each frame with the median of its neighbourhood.
  const voiced = seg.map((v, i) => {
    if (Number.isNaN(v)) return NaN;
    const near = seg.slice(Math.max(0, i - 5), i + 6).filter((x) => !Number.isNaN(x));
    return Math.abs(v - median(near)) > 7 ? NaN : v;
  });
  const idx = voiced.map((v, i) => (Number.isNaN(v) ? -1 : i)).filter((i) => i >= 0);
  if (idx.length < 12) return null;
  // Fill gaps linearly, then median-smooth.
  const filled = voiced.slice(idx[0], idx[idx.length - 1] + 1);
  for (let i = 0; i < filled.length; i++) {
    if (!Number.isNaN(filled[i])) continue;
    let j = i;
    while (Number.isNaN(filled[j])) j++;
    const l = filled[i - 1], r = filled[j];
    for (let k = i; k < j; k++) filled[k] = l + ((r - l) * (k - i + 1)) / (j - i + 1);
    i = j;
  }
  const smooth = filled.map((_, i) => median(filled.slice(Math.max(0, i - 2), i + 3)));
  const points = Array.from({ length: POINTS }, (_, k) => {
    const pos = (k * (smooth.length - 1)) / (POINTS - 1);
    const lo = Math.floor(pos), hi = Math.min(smooth.length - 1, lo + 1);
    return smooth[lo] + (smooth[hi] - smooth[lo]) * (pos - lo);
  });
  const mean = points.reduce((x, y) => x + y, 0) / POINTS;
  return { points: points.map((p) => +(p - mean).toFixed(3)), seconds: smooth.length * FRAME_SECONDS };
}

/** Root-mean-square distance in semitones between two mean-removed contours. */
export function distance(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < POINTS; i++) s += (a[i] - b[i]) ** 2;
  return Math.sqrt(s / POINTS);
}

export type Centroids = Record<Tone, number[]>;

/** The average contour of each tone over the reference recordings. */
export function centroids(refs: { tone: Tone; points: number[] }[]): Centroids {
  return Object.fromEntries(
    TONES.map((t) => {
      const of = refs.filter((r) => r.tone === t);
      return [t, Array.from({ length: POINTS }, (_, i) => of.reduce((s, r) => s + r.points[i], 0) / Math.max(1, of.length))];
    }),
  ) as Centroids;
}

/** Which tone a contour is closest to, and by how much. */
export function closestTone(points: number[], c: Centroids): { tone: Tone; distance: number } {
  return TONES.map((tone) => ({ tone, distance: distance(points, c[tone]) })).reduce((m, x) => (x.distance < m.distance ? x : m));
}

// Strictness (build plan: "a strictness setting you raise as you improve").
// Relaxed: your tone is closest to the right one, OR your curve is near the
// voice's. Normal: closest to the right one. Strict: closest AND near.
const NEAR: Record<Strictness, number> = { relaxed: 2.5, normal: Infinity, strict: 1.6 };

export type ToneScore = { closest: Tone; distance: number; passed: boolean; score: number };

export function scoreTone(user: number[], ref: number[], target: Tone, c: Centroids, strictness: Strictness): ToneScore {
  // The right tone is represented by THIS word's recording, the others by
  // their averages. With level removed (so your register cannot matter), mid,
  // low and falling overlap: 28 of 79 recordings sit nearer another tone's
  // average than their own (measured 2026-11-16). Against the averages alone,
  // a perfect copy of the voice's ได้ would be told it sounded mid.
  const { tone } = closestTone(user, { ...c, [target]: ref });
  const dist = distance(user, ref);
  const right = tone === target;
  const near = dist <= (strictness === "strict" ? NEAR.strict : NEAR.relaxed);
  const passed = strictness === "relaxed" ? right || near : strictness === "normal" ? right : right && near;
  return { closest: tone, distance: +dist.toFixed(2), passed, score: Math.round(Math.max(0, 1 - dist / 5) * 100) };
}
