import { describe, expect, test } from "vitest";
import { closestTone, contourFrom, distance, POINTS, scoreTone, track, type Centroids } from "@/lib/pitch";
import { normalise, scoreSay, similarity } from "@/lib/speech-match";

const RATE = 48000;
/** A tone whose frequency follows f(t), optionally with harmonics (a voice is not a sine). */
function synth(seconds: number, f: (t: number) => number, harmonics = 1, rate = RATE): Float32Array {
  const out = new Float32Array(Math.floor(seconds * rate));
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    phase += (2 * Math.PI * f(i / rate)) / rate;
    let s = 0;
    for (let h = 1; h <= harmonics; h++) s += Math.sin(h * phase) / h;
    out[i] = 0.3 * s;
  }
  return out;
}
const voicedHz = (hz: number[]) => hz.filter((h) => h > 0);
const med = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];

describe("the tracker reads known pitches", () => {
  test("a steady 200 Hz tone reads 200 Hz within 1%", () => {
    const hz = voicedHz(track(synth(0.6, () => 200), RATE));
    expect(hz.length).toBeGreaterThan(40);
    expect(Math.abs(med(hz) - 200)).toBeLessThan(2);
  });

  test("a buzzy 110 Hz voice (8 harmonics) reads 110, not an octave up", () => {
    const hz = voicedHz(track(synth(0.6, () => 110, 8), RATE));
    expect(Math.abs(med(hz) - 110)).toBeLessThan(2);
  });

  test("44.1 kHz input reads the same as 48 kHz", () => {
    const hz = voicedHz(track(synth(0.6, () => 230, 4, 44100), 44100));
    expect(Math.abs(med(hz) - 230)).toBeLessThan(3);
  });

  test("silence and white noise are unvoiced: no contour, never a score", () => {
    expect(contourFrom(track(new Float32Array(RATE), RATE))).toBeNull();
    let seed = 1;
    const noise = Float32Array.from({ length: RATE }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.6);
    expect(contourFrom(track(noise, RATE))).toBeNull();
  });
});

describe("contours", () => {
  const glide = (a: number, b: number) => contourFrom(track(synth(0.5, (t) => a + ((b - a) * t) / 0.5, 4), RATE))!;

  test("a glide from 150 to 250 Hz rises by its true size, about 8.8 semitones", () => {
    const c = glide(150, 250);
    expect(c.points).toHaveLength(POINTS);
    const span = c.points[POINTS - 1] - c.points[0];
    expect(span).toBeGreaterThan(7.5);
    expect(span).toBeLessThan(9.5);
    expect(Math.abs(c.points.reduce((a, b) => a + b, 0))).toBeLessThan(0.01); // mean removed
  });

  test("register does not matter, shape does: the same glide an octave down is the same contour", () => {
    expect(distance(glide(150, 250).points, glide(75, 125).points)).toBeLessThan(0.5);
    // Control: a fall is far from a rise.
    expect(distance(glide(150, 250).points, glide(250, 150).points)).toBeGreaterThan(4);
  });

  test("one octave-jump frame is dropped, not believed", () => {
    const hz = Array.from({ length: 40 }, () => 200);
    hz[20] = 400;
    const c = contourFrom(hz)!;
    expect(Math.max(...c.points) - Math.min(...c.points)).toBeLessThan(0.01);
  });
});

describe("tone scoring and strictness", () => {
  const line = (a: number, b: number) => Array.from({ length: POINTS }, (_, i) => a + ((b - a) * i) / (POINTS - 1));
  const C: Centroids = { mid: line(0, 0), low: line(1.5, -1.5), falling: line(3, -3), high: line(-1.5, 1.5), rising: line(-3, 3) };

  test("closest tone is the nearest centroid", () => {
    expect(closestTone(line(-2.8, 2.9), C).tone).toBe("rising");
    expect(closestTone(line(0.1, -0.1), C).tone).toBe("mid");
  });

  test("a perfect copy of the word's own recording always passes, even where that recording sits nearer another tone's average", () => {
    const odd = line(0.4, -0.4); // a "falling" word the voice said almost flat: nearest the mid average
    expect(closestTone(odd, C).tone).toBe("mid");
    for (const level of ["relaxed", "normal", "strict"] as const) expect(scoreTone(odd, odd, "falling", C, level).passed).toBe(true);
    // Control: the same flat curve, scored against a properly falling word, fails at normal.
    expect(scoreTone(odd, line(3, -3), "falling", C, "normal").passed).toBe(false);
  });

  test("normal passes the right tone only; strict also wants the curve near; relaxed takes either", () => {
    const ref = line(-3, 3);
    const roughRising = line(-2.2, 2.2); // closest to rising... let us check, and it is off by about 0.5 st
    expect(scoreTone(roughRising, ref, "rising", C, "normal").passed).toBe(closestTone(roughRising, C).tone === "rising");
    const high = line(-1.6, 1.6); // sounds like high
    expect(scoreTone(high, ref, "rising", C, "normal").passed).toBe(false);
    expect(scoreTone(high, ref, "rising", C, "relaxed").passed).toBe(true); // near enough the voice
    const wobbly = line(-3, 3).map((v, i) => v + (i % 2 ? 2 : -2)); // right shape on average, noisy
    expect(scoreTone(wobbly, ref, "rising", C, "normal").passed).toBe(true);
    expect(scoreTone(wobbly, ref, "rising", C, "strict").passed).toBe(false);
  });
});

describe("say it", () => {
  test("spaces, punctuation and the polite particle are not the learner's mistake", () => {
    expect(normalise("ขอโทษ ครับ")).toBe(normalise("ขอโทษค่ะ"));
    expect(similarity("ขอโทษครับ", "ขอโทษค่ะ")).toBe(1);
  });

  test("digits from the recogniser count as the number word", () => {
    expect(similarity("3", "สาม")).toBe(1);
    expect(similarity("๓", "สาม")).toBe(1);
  });

  test("the best alternative is the one scored; thresholds follow strictness", () => {
    const r = scoreSay(["ไก่", "ไข่"], "ไข่", "normal");
    expect(r).toMatchObject({ heard: "ไข่", similarity: 1, passed: true });
    // ไก่ for ไข่: one letter of three wrong.
    const one = scoreSay(["ไก่"], "ไข่", "relaxed");
    expect(one.similarity).toBeCloseTo(0.67, 2);
    expect(one.passed).toBe(true);
    expect(scoreSay(["ไก่"], "ไข่", "normal").passed).toBe(false);
    // Control: nothing heard is never a pass, at any strictness.
    expect(scoreSay([], "ไข่", "relaxed").passed).toBe(false);
    expect(scoreSay([""], "ไข่", "relaxed").passed).toBe(false);
  });
});
