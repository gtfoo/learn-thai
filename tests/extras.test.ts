import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import {
  ALL_ITEMS, type Answer, gradeLesson, isRareLetter, lessonQuestions, lookalikesOf, type MCQ, unitItems, unitLessons, UNITS,
} from "@/lib/lessons";
import { findKey } from "@/components/exercise/keyboard-map";
import { toneDrill, DRILL_SIZE } from "@/lib/tone-drill";
import script from "../content/script.json";
import words from "../content/words.enriched.json";
import sentences from "../content/sentences.json";
import characters from "../content/characters.json";
import lookalikes from "../content/lookalikes.json";

// Owner, 2026-12-12: "what else can we optimise for the learners"; chose all
// four from their own data: rare letters and lookalikes, a particles unit,
// keyboard hints after a typing miss, and steering into the tone units.

const perfect = (id: string, a = 0): Answer[] => lessonQuestions(id, a).flatMap((q): Answer[] =>
  q.kind === "mc" ? [{ qid: q.id, chosen: q.answerId }] : q.kind === "match" ? [{ qid: q.id, wrongKeys: [] }]
  : q.kind === "type" ? [{ qid: q.id, chosen: q.answer }] : q.kind === "tiles" ? [{ qid: q.id, order: q.answer }] : []);
const everyday = script.consonants.filter((c) => !c.obsolete);
const used = (l: string) => words.some((w) => w.thai.includes(l)) || sentences.some((s) => s.thai.includes(l));

describe("rare letters: measured from the content, asked less", () => {
  test("rare means in none of the words or sentences; a common letter is not rare", () => {
    for (const c of everyday) expect(isRareLetter(c.letter)).toBe(!used(c.letter));
    expect(isRareLetter("ก")).toBe(false); // control
    expect(everyday.filter((c) => isRareLetter(c.letter)).length).toBeGreaterThan(0);
  });

  test("never in a test-out, a typing question, or as a wrong option for an everyday letter", () => {
    for (const u of ["u1", "u2", "u3", "u4", "t1"]) for (const l of unitLessons(u)) for (let a = 0; a < 3; a++)
      for (const q of lessonQuestions(l.id, a)) {
        if (q.kind === "type") expect(isRareLetter(q.answer)).toBe(false);
        if (l.kind === "check" && q.kind === "mc") expect(isRareLetter(q.itemKey)).toBe(false);
        if (q.kind === "mc" && (q.id.endsWith(".name") || q.id.endsWith(".hear")) && !isRareLetter(q.itemKey))
          for (const o of q.options) expect(isRareLetter(o.id)).toBe(false);
      }
  });

  test("a rare letter still has its lesson question, and only that one", () => {
    const rareInU1 = unitItems("u1").find((i) => i.kind === "consonant" && isRareLetter(i.c.letter))!;
    const l = unitLessons("u1").find((x) => x.kind === "lesson" && x.itemKeys.includes(rareInU1.key))!;
    const asked = lessonQuestions(l.id, 0).filter((q) => q.kind === "mc" && q.itemKey === rareInU1.key && !q.id.endsWith(".hear"));
    expect(asked.map((q) => q.id.split(".").pop())).toEqual(["name"]);
  });
});

describe("lookalikes: measured, then asked against each other", () => {
  test("every committed pair is at or above the threshold, between everyday letters", () => {
    const letters = new Set(everyday.map((c) => c.letter));
    for (const p of lookalikes.pairs) {
      expect(p.overlap).toBeGreaterThanOrEqual(lookalikes.threshold);
      expect(letters.has(p.a) && letters.has(p.b)).toBe(true);
    }
    expect(lookalikesOf("ข")).toContain("ช"); // a pair every learner meets
  });

  test("an everyday letter with an everyday lookalike gets it among its wrong options", () => {
    for (const l of ["u1", "u2", "u3", "u4"].flatMap((u) => unitLessons(u).filter((x) => x.kind === "lesson")))
      for (const q of lessonQuestions(l.id, 0)) if (q.kind === "mc" && q.id.endsWith(".name") && !isRareLetter(q.itemKey)) {
        const look = lookalikesOf(q.itemKey).filter((x) => !isRareLetter(x));
        if (look.length) expect(q.options.some((o) => look.includes(o.id))).toBe(true);
      }
  });

  test("the lookalike unit is optional, holds every pair, and never reaches the letters table", () => {
    const u = UNITS.find((x) => x.id === "u12")!;
    expect(u.optional).toBe(true);
    expect(unitItems("u12").length).toBe(lookalikes.pairs.length);
    expect(ALL_ITEMS().some((i) => i.kind === "lookalike")).toBe(false);
  });

  test("its questions are among the pair and its lookalikes, and perfect answers pass", () => {
    for (const l of unitLessons("u12")) for (let a = 0; a < 3; a++) {
      const qs = lessonQuestions(l.id, a);
      for (const q of qs) if (q.kind === "mc") {
        expect(q.options.map((o) => o.id)).toContain(q.answerId);
        expect(q.options.length).toBeGreaterThanOrEqual(3);
        expect(q.options.some((o) => o.id !== q.answerId && lookalikesOf(q.answerId).includes(o.id))).toBe(true);
      }
      if (l.kind === "lesson") expect(qs.filter((q) => q.kind === "pair").length).toBe(l.itemKeys.length);
      expect(gradeLesson(l.id, a, perfect(l.id, a)).passed).toBe(true);
    }
  });
});

describe("polite particles", () => {
  const gender = Object.fromEntries(characters.characters.map((c) => [c.id, c.gender]));
  const fills = () => unitLessons("w9").flatMap((l) => [0, 1, 2].flatMap((a) => lessonQuestions(l.id, a)))
    .filter((q): q is MCQ => q.kind === "mc" && q.id.endsWith(".fill"));

  test("the unit is optional and holds the words glossed as particles", () => {
    expect(UNITS.find((x) => x.id === "w9")?.optional).toBe(true);
    const items = unitItems("w9").map((i) => (i.kind === "word" ? i.w.english : ""));
    expect(items.length).toBeGreaterThanOrEqual(3);
    for (const e of items) expect(e).toMatch(/particle/);
  });

  test("every blank is the verified sentence's own last word, and men's sentences end with the male particle", () => {
    const male = words.find((w) => /male speaker$/.test(w.english) && !/female/.test(w.english))!.thai;
    const qs = fills();
    expect(qs.length).toBeGreaterThan(0);
    for (const q of qs) {
      const s = sentences.find((x) => q.id.endsWith(`.${x.thai}.fill`))!;
      expect(s.tokens.at(-1)).toBe(q.answerId);
      if (gender[s.speaker] === "male") expect(q.answerId).toBe(male); // the data agrees with the card
      else expect(q.answerId).not.toBe(male);
    }
    // Balanced: each polite particle is an answer somewhere.
    const polite = words.filter((w) => /^polite particle/.test(w.english)).map((w) => w.thai);
    for (const p of polite) expect(qs.some((q) => q.answerId === p)).toBe(true);
  });

  test("the card's examples are recorded, and perfect answers pass", () => {
    for (const l of unitLessons("w9")) {
      const card = lessonQuestions(l.id, 0).find((q) => q.kind === "concept" && q.topic === "particles");
      expect(card).toBeTruthy();
      if (card?.kind === "concept" && card.topic === "particles") for (const e of card.examples) expect(e.audio).toBeTruthy();
      expect(gradeLesson(l.id, 0, perfect(l.id)).passed).toBe(true);
    }
  });
});

describe("the keyboard map", () => {
  test("every Thai character in the content is on the layout; a Latin letter is not", () => {
    const chars = new Set([...words.map((w) => w.thai), ...sentences.map((s) => s.thai), ...script.consonants.map((c) => c.letter)].join("").replace(/\s/g, ""));
    const missing = [...chars].filter((ch) => !findKey(ch));
    expect(missing).toEqual([]);
    expect(findKey("x")).toBeNull(); // control
    expect(findKey("ก")).toEqual({ row: 2, col: 2, shift: false });
    expect(findKey("ฎ")?.shift).toBe(true);
  });
});

describe("the daily tone drill", () => {
  test("five recorded syllables, each asking its tone; the same for a day and round, new for the next round", () => {
    const now = new Date("2026-12-12T03:00:00Z");
    const a = toneDrill(now, 0);
    expect(a.length).toBe(DRILL_SIZE);
    for (const q of a) {
      expect(q.prompt.audio).toBeTruthy();
      expect(q.options.map((o) => o.id).sort()).toEqual(["falling", "high", "low", "mid", "rising"]);
    }
    expect(toneDrill(now, 0).map((q) => q.id)).toEqual(a.map((q) => q.id));
    expect(toneDrill(now, 1).map((q) => q.id)).not.toEqual(a.map((q) => q.id));
  });
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "learn-thai-extras-"));
let P: typeof import("@/lib/path");
let srs: typeof import("@/lib/srs");
let raw: typeof import("@/lib/db").rawDb;
beforeAll(async () => {
  process.env.DATA_DIR = dir;
  (await import("@/lib/migrate")).runMigrations();
  (await import("@/lib/content")).importWords(undefined, new Date("2026-11-01T00:00:00Z"), {});
  P = await import("@/lib/path");
  P.importLetters();
  srs = await import("@/lib/srs");
  raw = (await import("@/lib/db")).rawDb;
});

describe("on the server", () => {
  test("the extras are open from the start and hold up nothing", () => {
    const s = P.pathState();
    expect(s.find((u) => u.id === "u12")?.available).toBe(true);
    expect(s.find((u) => u.id === "w9")?.available).toBe(true);
    expect(s.find((u) => u.id === "u2")?.available).toBe(false); // the order runs past them, not through them
  });

  test("a missed rare letter is logged but gets no card; a missed everyday letter gets one (control)", () => {
    const l = unitLessons("u12").find((x) => x.kind === "lesson" && lessonQuestions(x.id, 0).some((q) => q.kind === "mc" && isRareLetter(q.itemKey)))!;
    const qs = lessonQuestions(l.id, 0).filter((q): q is MCQ => q.kind === "mc");
    const rareQ = qs.find((q) => isRareLetter(q.itemKey))!;
    const commonQ = qs.find((q) => !isRareLetter(q.itemKey))!;
    const wrong = (q: MCQ) => q.options.find((o) => o.id !== q.answerId)!.id;
    const ans = perfect(l.id).map((a) => (a.qid === rareQ.id ? { ...a, chosen: wrong(rareQ) } : a.qid === commonQ.id ? { ...a, chosen: wrong(commonQ) } : a));
    P.submitLesson(l.id, 0, ans, new Date("2026-12-12T03:00:00Z"));
    const keys = (raw().prepare("select l.key k from cards c join letters l on l.id = c.item_id where c.item_type = 'letter'").all() as { k: string }[]).map((r) => r.k);
    expect(keys).toContain(commonQ.itemKey);
    expect(keys).not.toContain(rareQ.itemKey);
    const logged = (raw().prepare("select item_key k from mistakes").all() as { k: string }[]).map((r) => r.k);
    expect(logged).toContain(rareQ.itemKey);
  });

  test("an existing rare letter card waits out of the review queue", () => {
    const rare = everyday.find((c) => isRareLetter(c.letter))!.letter;
    const id = (raw().prepare("select id from letters where key = ?").get(rare) as { id: number }).id;
    raw().prepare("insert into cards (item_type, item_id, direction, due, stability, difficulty, scheduled_days, learning_steps, reps, lapses, state) values ('letter', ?, 'recognise', 0, 0, 0, 0, 0, 0, 0, 0)").run(id);
    const seen: string[] = [];
    for (let i = 0; i < 40; i++) {
      const n = srs.session(new Date("2026-12-12T04:00:00Z")).next;
      if (!n || n.kind !== "letter") break;
      seen.push(n.letter.key);
      raw().prepare("update cards set due = ? where id = ?").run(new Date("2027-01-01").getTime(), n.card.id);
    }
    expect(seen.length).toBeGreaterThan(0); // control: the everyday card from the last test came up
    expect(seen).not.toContain(rare);
  });
});
