import fs from "node:fs";
import path from "node:path";
import script from "../content/script.json";
import { describe, expect, test } from "vitest";
import { letterReviewQuestion, lessonQuestions, unitItems, unitLessons, type MCQ } from "@/lib/lessons";

type Row = { low: string | null; mid: string | null; high: string | null };
const CHART = script.tone_chart as unknown as Record<string, Row>;
const predict = (chart: Record<string, Row>, e: { class: string; mark: string | null; kind: string }) =>
  chart[e.mark ?? e.kind]?.[e.class as "low" | "mid" | "high"];

describe("tone units", () => {
  test("tone marks: all four", () => {
    expect(unitItems("u7").map((i) => i.key)).toEqual(["m:\u0e48", "m:\u0e49", "m:\u0e4a", "m:\u0e4b"]);
  });

  test("live/dead: six of each", () => {
    const items = unitItems("u8").map((i) => (i as { e: { kind: string } }).e.kind);
    expect(items.filter((k) => k === "live")).toHaveLength(6);
    expect(items.filter((k) => k !== "live")).toHaveLength(6);
  });

  test("tone rules cover every chart cell that has a verified example (17 of them)", () => {
    const cells = new Set(unitItems("u9").map((i) => { const e = (i as { e: { class: string; mark: string | null; kind: string } }).e; return `${e.mark ?? e.kind}/${e.class}`; }));
    expect(cells.size).toBe(17); // 3 classes × (live, dead short, dead long, ่, ้) + mid × (๊, ๋)
  });

  test("every rule-drill answer is what the verified chart predicts", () => {
    for (const it of unitItems("u9")) {
      const e = (it as { e: { class: string; mark: string | null; kind: string; actual: string } }).e;
      expect(predict(CHART, e)).toBe(e.actual);
    }
  });

  test("control: a flipped chart cell contradicts the drills", () => {
    const flipped = JSON.parse(JSON.stringify(CHART));
    flipped.live.high = "mid";
    const wrong = unitItems("u9").filter((it) => { const e = (it as never as { e: { class: string; mark: string | null; kind: string; actual: string } }).e; return predict(flipped, e) !== e.actual; });
    expect(wrong.length).toBeGreaterThan(0);
  });

  test("irregular and spoken-tone words are never used to drill the rules", () => {
    const words = unitItems("u9").map((i) => (i as { e: { thai: string } }).e.thai);
    for (const w of ["ก็", "เขา", "ฉัน", "ไหม"]) expect(words).not.toContain(w);
  });

  test("listening items all have their recording, and span at least four tones", () => {
    const items = unitItems("u10") as { e: { actual: string }; audio: string }[];
    expect(items.length).toBeGreaterThan(8);
    for (const it of items) expect(fs.existsSync(path.join(process.cwd(), "public", "audio", it.audio))).toBe(true);
    expect(new Set(items.map((i) => i.e.actual)).size).toBeGreaterThanOrEqual(4);
  });

  test("hints in the early rule lessons only; never in the last lesson or the check", () => {
    const ls = unitLessons("u9");
    const hinted = (id: string) => lessonQuestions(id, 0).filter((q) => q.kind === "mc" && (q as MCQ).prompt.hint).length;
    expect(hinted(ls[1].id)).toBeGreaterThan(0);
    expect(hinted(ls[ls.length - 1].id)).toBe(0);
    expect(hinted(ls[0].id)).toBe(0); // the check
  });

  test("every tone item has a daily-review question", () => {
    for (const u of ["u7", "u8", "u9", "u10"]) for (const it of unitItems(u)) expect(letterReviewQuestion(it.key, 1)).not.toBeNull();
  });
});
