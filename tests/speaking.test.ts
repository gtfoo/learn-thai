import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import pitchJson from "../content/pitch.json";
import fixture from "./fixtures/pitch-crosscheck.json";
import { centroids, closestTone, contourFrom, distance, track, type Tone } from "@/lib/pitch";

// Phase 5: the tracker against Praat on real Thai speech, the reference tones
// against their labels, and the server's speaking rules.

type Fx = Record<string, { tone: Tone; rate: number; pcm16: string; praat: number[] }>;
const FX = fixture as Fx;
const pcmOf = (b64: string) => {
  const buf = Buffer.from(b64, "base64");
  const i16 = new Int16Array(buf.buffer, buf.byteOffset, buf.length / 2);
  return Float32Array.from(i16, (v) => v / 32767);
};

describe("the browser's tracker agrees with Praat on the recordings", () => {
  const entries = Object.entries(FX);
  test("the fixture has one word per tone (positive control: there is something to compare)", () => {
    expect(new Set(entries.map(([, f]) => f.tone)).size).toBe(5);
  });

  test.each(entries)("%s: same pitch level (within 5%) and same contour (within 1 semitone)", (_thai, f) => {
    const yin = track(pcmOf(f.pcm16), f.rate);
    // Frame by frame where both hear voice; the two trackers' frame centres
    // may sit up to 2 frames apart, so the best alignment is used.
    const err = (shift: number) => {
      const r = yin.map((y, i) => [y, f.praat[i + shift]]).filter(([y, p]) => y > 0 && p > 0).map(([y, p]) => Math.abs(y / p - 1)).sort((a, b) => a - b);
      return r.length >= 8 ? r[r.length >> 1] : Infinity;
    };
    expect(Math.min(...[-2, -1, 0, 1, 2].map(err))).toBeLessThan(0.03);
    // And YIN must hear most of what Praat hears: missing a tone's movement misjudges it.
    expect(yin.filter((v) => v > 0).length / f.praat.filter((v) => v > 0).length).toBeGreaterThan(0.7);
    const a = contourFrom(yin)!, b = contourFrom(f.praat)!;
    expect(a).not.toBeNull();
    expect(distance(a.points, b.points)).toBeLessThan(1);
  });

  test("control: the same check tells two different tones apart", () => {
    const byTone = Object.fromEntries(entries.map(([, f]) => [f.tone, contourFrom(f.praat)!.points]));
    expect(distance(byTone.rising, byTone.falling)).toBeGreaterThan(1.5);
  });
});

describe("the reference recordings carry their tones", () => {
  const P = pitchJson as { words: Record<string, { hz: number[] }> };
  const words = JSON.parse(fs.readFileSync(path.join(__dirname, "../content/words.enriched.json"), "utf8")) as { thai: string; syllables: { tone: Tone }[] }[];
  const refs = words.filter((w) => P.words[w.thai]).map((w) => ({ thai: w.thai, tone: w.syllables[0].tone, points: contourFrom(P.words[w.thai].hz)!.points }));
  const looAccuracy = (rs: typeof refs) =>
    rs.filter((r, i) => closestTone(r.points, centroids(rs.filter((_, j) => j !== i))).tone === r.tone).length / rs.length;

  test("leave-one-out: a word's curve is closest to its own tone far above chance", () => {
    expect(refs.length).toBeGreaterThan(60);
    expect(looAccuracy(refs)).toBeGreaterThan(0.6);
  });

  test("control: with the tone labels shuffled, the same measure falls to chance", () => {
    let seed = 7;
    const shuffled = refs.map((r) => r.tone).sort(() => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5);
    expect(looAccuracy(refs.map((r, i) => ({ ...r, tone: shuffled[i] })))).toBeLessThan(0.4);
  });
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "learn-thai-speak-"));
let S: typeof import("@/lib/speaking");
let raw: typeof import("@/lib/db").rawDb;
beforeAll(async () => {
  process.env.DATA_DIR = dir;
  (await import("@/lib/migrate")).runMigrations();
  const C = await import("@/lib/content");
  C.importWords(undefined, new Date("2026-11-01T00:00:00Z"));
  C.importSentences(undefined, new Date("2026-11-01T00:00:00Z"));
  S = await import("@/lib/speaking");
  raw = (await import("@/lib/db")).rawDb;
});
const n = (q: string, ...a: unknown[]) => (raw().prepare(q).get(...a) as { n: number }).n;
const T = new Date("2026-11-16T03:00:00Z");

describe("speaking on the server", () => {
  test("strictness starts relaxed and persists", () => {
    expect(S.getStrictness()).toBe("relaxed");
    S.setStrictness("normal");
    expect(S.getStrictness()).toBe("normal");
    expect(() => S.setStrictness("lenient" as never)).toThrow();
  });

  test("a word's own Praat frames pass its tone; another tone's frames do not (at normal)", () => {
    const [[thaiA, a], [, b]] = Object.entries(FX).filter(([, f]) => f.tone === "rising" || f.tone === "falling");
    const own = S.saveTone(thaiA, a.praat, T);
    expect(own).toMatchObject({ heard: true, passed: true, closest: a.tone });
    const other = S.saveTone(thaiA, b.praat, T);
    expect(other).toMatchObject({ heard: true, passed: false });
    expect(n("select count(*) n from speaking_attempts where mode = 'tone'")).toBe(2);
  });

  test("silence is not an attempt: nothing is saved and nothing is scored", () => {
    const thai = Object.keys(FX)[0];
    const before = n("select count(*) n from speaking_attempts");
    expect(S.saveTone(thai, Array(200).fill(0), T)).toEqual({ heard: false });
    expect(n("select count(*) n from speaking_attempts")).toBe(before);
  });

  test("say it is scored from the transcript on the server; speaking never moves FSRS, and counts the day", () => {
    const cardsBefore = raw().prepare("select * from cards order by id").all();
    const r = S.saveSay("word", "ข้าว", ["ข่าว", "ข้าว"], T);
    expect(r).toMatchObject({ heard: "ข้าว", similarity: 1, passed: true });
    expect(S.saveSay("word", "ข้าว", ["น้ำ"], T).passed).toBe(false);
    expect(() => S.saveSay("word", "ไม่มีคำนี้", ["x"], T)).toThrow();
    expect(raw().prepare("select * from cards order by id").all()).toEqual(cardsBefore);
    expect(n("select count(*) n from activity where day = '2026-11-16' and lessons > 0")).toBe(1);
  });

  test("17 of the last 20 at this strictness suggests the next level; 16 does not", () => {
    raw().prepare("delete from speaking_attempts").run();
    const add = (passed: boolean) => raw().prepare("insert into speaking_attempts (at, mode, item_type, item_key, strictness, target, score, passed) values (?, 'say', 'word', 'x', 'normal', 'x', 1, ?)").run(T.getTime(), passed ? 1 : 0);
    for (let k = 0; k < 20; k++) add(k >= 4); // 16 passed
    expect(S.speakingStats(T).suggest).toBeNull();
    raw().prepare("update speaking_attempts set passed = 1 where id = (select min(id) from speaking_attempts where passed = 0)").run();
    expect(S.speakingStats(T).suggest).toBe("strict");
  });

  test("a reference whose MP3 is not the word's current recording is ignored", () => {
    const thai = Object.keys(FX)[0];
    expect(S.references().refs.has(thai)).toBe(true);
    raw().prepare("update words set audio_file = 'regenerated.mp3' where thai = ?").run(thai);
    S.resetReferences();
    expect(S.references().refs.has(thai)).toBe(false);
  });

  test("tone and say items come with audio; tone items only where a reference exists", () => {
    S.resetReferences();
    const tones = S.toneItems(T);
    expect(tones.length).toBe(S.SPEAK_SIZE);
    expect(tones.every((t) => t.audio && t.ref.length === 20)).toBe(true);
    const say = S.sayItems(T);
    expect(say.length).toBe(S.SPEAK_SIZE);
    expect(say.every((s) => s.audio)).toBe(true);
  });
});
