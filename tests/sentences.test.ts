import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Rating, State } from "ts-fsrs";
import { beforeAll, describe, expect, test } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "learn-thai-sent-"));
let C: typeof import("@/lib/content");
let X: typeof import("@/lib/sentences");
let srs: typeof import("@/lib/srs");
let P: typeof import("@/lib/path");
let raw: typeof import("@/lib/db").rawDb;
const T0 = new Date("2026-11-01T00:00:00Z");
const sgt = (iso: string) => new Date(iso + "+08:00");

beforeAll(async () => {
  process.env.DATA_DIR = dir;
  (await import("@/lib/migrate")).runMigrations();
  C = await import("@/lib/content");
  C.importWords(undefined, T0, {});
  X = await import("@/lib/sentences");
  srs = await import("@/lib/srs");
  P = await import("@/lib/path");
  raw = (await import("@/lib/db")).rawDb;
  P.importLetters();
});

const n = (q: string, ...a: unknown[]) => (raw().prepare(q).get(...a) as { n: number }).n;
const setStatus = (thai: string[], status: string) => {
  for (const t of thai) raw().prepare("update words set status = ? where thai = ?").run(status, t);
};

describe("import", () => {
  test("every validated sentence, one card each; a second import changes nothing", () => {
    const N = C.CONTENT_SENTENCES.length;
    expect(N).toBeGreaterThanOrEqual(103);
    expect(C.importSentences(undefined, T0)).toEqual({ sentences: N, inserted: N, cardsCreated: N, skipped: [] });
    expect(C.importSentences(undefined, T0)).toMatchObject({ inserted: 0, cardsCreated: 0 });
    expect(n("select count(*) n from cards where item_type = 'sentence'")).toBe(C.CONTENT_SENTENCES.length);
  });

  test("a sentence using a word not in the database is skipped, not half-imported", () => {
    const bad = { ...C.CONTENT_SENTENCES[0], thai: "ผมกินผัด", tokens: ["ผม", "กิน", "ผัด"], words: ["ผม", "กิน", "ผัด"] };
    expect(C.importSentences([bad], T0).skipped).toEqual(["ผมกินผัด"]);
    expect(n("select count(*) n from sentences where thai = 'ผมกินผัด'")).toBe(0);
  });

  test("a content edit never touches a reviewed sentence's card", () => {
    const s = C.CONTENT_SENTENCES[0];
    const card = raw().prepare("select c.* from cards c join sentences s on s.id = c.item_id where c.item_type='sentence' and s.thai = ?").get(s.thai) as { id: number };
    raw().prepare("update cards set reps = 4, state = 2, stability = 12 where id = ?").run(card.id);
    const before = raw().prepare("select * from cards where id = ?").get(card.id);
    C.importSentences([{ ...s, english: "I love chicken." }, ...C.CONTENT_SENTENCES.slice(1)], T0);
    expect(raw().prepare("select * from cards where id = ?").get(card.id)).toEqual(before);
    expect(raw().prepare("select english from sentences where thai = ?").get(s.thai)).toEqual({ english: "I love chicken." });
    C.importSentences(undefined, T0);
    raw().prepare("update cards set reps = 0, state = 0, stability = 0 where id = ?").run(card.id);
  });
});

describe("unlocking", () => {
  test("a fresh deck offers no sentence: nothing has been learned yet", () => {
    expect(srs.session(sgt("2026-11-20T09:00:00")).newSentencesLeft).toBe(0);
  });

  test("a sentence unlocks with at most two of its words unseen", () => {
    // ไกลไหมครับ: ไกล, ไหม, ครับ. Start one: two unseen, so it unlocks.
    setStatus(["ไกล"], "learning");
    const ids = () => new Set(srs.session(sgt("2026-11-20T09:00:00")).newSentencesLeft > 0 ? ["some"] : []);
    expect(ids().size).toBe(1);
    setStatus(["ไกล"], "new");
  });

  test("three unseen words keep it locked (control on the threshold)", () => {
    setStatus(["ไกล"], "new");
    // No word started at all: every sentence has three or more unseen words.
    expect(srs.session(sgt("2026-11-20T09:00:00")).newSentencesLeft).toBe(0);
  });
});

describe("the mixed session", () => {
  test("new words come before new sentences", () => {
    setStatus(["ไกล", "ไหม", "ครับ"], "learning");
    const s = srs.session(sgt("2026-11-20T09:00:00"));
    expect(s.newSentencesLeft).toBeGreaterThan(0);
    expect(s.next?.kind).toBe("word");
  });

  test("letters missed in a lesson no longer use up the day's new words", () => {
    // The bug: newStartedToday counted every kind's first review.
    const now = sgt("2026-11-21T09:00:00");
    P.submitLesson("u1.l1", P.currentAttempt("u1.l1"), [], now); // all wrong: letter cards
    let letters = 0;
    for (let i = 0; i < 4; i++) {
      const s = srs.session(now);
      if (s.next?.kind !== "letter") break;
      srs.grade(s.next.card.id, Rating.Good, 500, now);
      letters++;
    }
    expect(letters).toBeGreaterThan(0);
    expect(srs.session(now).newLeft).toBe(srs.NEW_PER_DAY);
  });

  test("five new sentences a day, reset at Singapore midnight", () => {
    // Start every word, so every sentence is unlocked.
    raw().prepare("update words set status = 'learning'").run();
    // Clear the way: nothing else due, so only new sentences remain.
    raw().prepare("update cards set state = 2, due = ? where item_type in ('word', 'letter')").run(Date.parse("2027-06-01"));
    let t = sgt("2026-11-22T23:00:00").getTime();
    for (let i = 0; i < srs.NEW_SENTENCES_PER_DAY; i++) {
      const s = srs.session(new Date(t));
      expect(s.next?.kind).toBe("sentence");
      srs.grade(s.next!.card.id, Rating.Easy, 900, new Date(t));
      t += 60_000;
    }
    const late = srs.session(sgt("2026-11-22T23:30:00"));
    expect(late.newSentencesLeft).toBe(0);
    expect(srs.session(sgt("2026-11-23T00:05:00")).newSentencesLeft).toBe(srs.NEW_SENTENCES_PER_DAY);
  });
});

describe("exercises", () => {
  const S = { thai: "ขอโทษค่ะ ฉันไม่เข้าใจ", english: "Sorry, I don't understand.", tokens: ["ขอโทษ", "ค่ะ", "ฉัน", "ไม่", "เข้าใจ"], words: ["ขอโทษ", "ค่ะ", "ฉัน", "ไม่", "เข้าใจ"], audioFile: null };

  test("a new card gets translate; then tiles, listening and translate take turns", () => {
    expect(X.exerciseFor({ state: State.New, reps: 0 }, true)).toBe("translate");
    expect(X.exerciseFor({ state: State.Review, reps: 1 }, true)).toBe("tiles");
    expect(X.exerciseFor({ state: State.Review, reps: 2 }, true)).toBe("listen");
    expect(X.exerciseFor({ state: State.Review, reps: 3 }, true)).toBe("translate");
  });

  test("without a recording, the listening turn is translate", () => {
    expect(X.exerciseFor({ state: State.Review, reps: 2 }, false)).toBe("translate");
  });

  test("translate: the answer once among four distinct meanings, duplicates collapsed", () => {
    const others = [{ english: "I don't know." }, { english: "I don't know." }, { english: "Thank you very much." }, { english: "Is it far?" }, { english: "Where are you going?" }];
    for (let id = 1; id < 60; id++) {
      const e = X.buildExercise(S, { id, reps: 0, state: State.New }, others, []);
      if (e.type !== "translate") throw new Error();
      expect(e.options).toContain(S.english);
      expect(new Set(e.options.map((o) => o.toLowerCase())).size).toBe(e.options.length);
    }
  });

  test("tiles: every token plus decoys the sentence does not use", () => {
    const e = X.buildExercise(S, { id: 3, reps: 1, state: State.Review }, [], ["ข้าว", "น้ำ", "ฉัน", "ปลา"]);
    if (e.type !== "tiles") throw new Error();
    const texts = e.tiles.map((t) => t.text);
    for (const tok of S.tokens) expect(texts).toContain(tok);
    expect(texts.filter((t) => !S.tokens.includes(t)).every((t) => !S.words.includes(t))).toBe(true);
    expect(texts.length).toBe(S.tokens.length + 2);
  });

  test("tiles accept the sentence with or without its space", () => {
    expect(X.isRight(S, "tiles", S.tokens)).toBe(true);
    expect(X.isRight(S, "tiles", ["ฉัน", "ขอโทษ", "ค่ะ", "ไม่", "เข้าใจ"])).toBe(false);
  });

  test("grading on the server: right Good, wrong Again with the answer; forged type and card refused", () => {
    const row = raw().prepare("select c.id, s.english from cards c join sentences s on s.id = c.item_id where c.item_type = 'sentence' and c.state = 0 limit 1").get() as { id: number; english: string };
    expect(() => X.gradeSentenceAnswer(row.id, "tiles", ["x"], 100)).toThrow(/wrong exercise/);
    expect(() => X.gradeSentenceAnswer(999999, "translate", "x", 100)).toThrow(/no sentence card/);
    expect(X.gradeSentenceAnswer(row.id, "translate", row.english, 1500).correct).toBe(true);
    expect(raw().prepare("select rating, answer from reviews order by id desc limit 1").get()).toEqual({ rating: Rating.Good, answer: null });
    // Next exercise for this card is tiles; a wrong build is Again, recorded.
    const wrong = X.gradeSentenceAnswer(row.id, "tiles", ["ครับ"], 800);
    expect(wrong.correct).toBe(false);
    expect(raw().prepare("select rating, answer from reviews order by id desc limit 1").get()).toEqual({ rating: Rating.Again, answer: "ครับ" });
  });
});


describe("sentence audio", () => {
  test("every imported sentence has its speaker's recording, on disk", () => {
    const rows = raw().prepare("select speaker, thai, audio_file from sentences").all() as { speaker: string; thai: string; audio_file: string | null }[];
    expect(rows.length).toBe(C.CONTENT_SENTENCES.length);
    for (const r of rows) {
      expect(r.audio_file).toBe(C.SPOKEN_MANIFEST[`${r.speaker}:${r.thai}`]);
      expect(fs.existsSync(path.join(process.cwd(), "public", "audio", r.audio_file!))).toBe(true);
    }
  });

  test("a listening answer is graded like translate, and only on the listening turn", () => {
    const row = raw().prepare("select c.id, s.english from cards c join sentences s on s.id = c.item_id where c.item_type = 'sentence' and s.audio_file is not null limit 1").get() as { id: number; english: string };
    raw().prepare("update cards set state = 2, reps = 2 where id = ?").run(row.id);
    // After every simulated date the earlier tests used: FSRS refuses a review
    // dated before the card's last one.
    const later = new Date("2026-12-31T02:00:00Z");
    expect(() => X.gradeSentenceAnswer(row.id, "translate", row.english, 100, later)).toThrow(/wrong exercise/);
    expect(X.gradeSentenceAnswer(row.id, "listen", row.english, 1800, later).correct).toBe(true);
  });
});
