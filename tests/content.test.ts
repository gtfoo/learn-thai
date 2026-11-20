import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, expect, test } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "learn-thai-content-"));
let content: typeof import("@/lib/content");
let raw: typeof import("@/lib/db").rawDb;

beforeAll(async () => {
  process.env.DATA_DIR = dir;
  (await import("@/lib/migrate")).runMigrations();
  content = await import("@/lib/content");
  raw = (await import("@/lib/db")).rawDb;
});

const count = (table: string) => (raw().prepare(`select count(*) as n from ${table}`).get() as { n: number }).n;
const card = (thai: string) =>
  raw().prepare("select c.* from cards c join words w on w.id = c.item_id where w.thai = ?").get(thai);

test("the bundled content is the verified seed list", () => {
  // Counts follow the content file (batch 2 made it 200), with a floor so a
  // truncated file cannot pass.
  const w = content.CONTENT_WORDS;
  expect(w.length).toBeGreaterThanOrEqual(200);
  expect(new Set(w.map((x) => x.thai)).size).toBe(w.length);
  expect(w.every((x) => x.paiboon && x.syllables.length > 0)).toBe(true);
});

test("first import creates every word and one new card each", () => {
  const N = content.CONTENT_WORDS.length;
  expect(content.importWords()).toEqual({ words: N, inserted: N, cardsCreated: N });
  expect(count("cards")).toBe(N);
  expect(raw().prepare("select count(*) as n from cards where state = 0 and reps = 0").get()).toEqual({ n: N });
});

test("a second import changes nothing", () => {
  const before = raw().prepare("select * from words order by id").all();
  expect(content.importWords()).toEqual({ words: content.CONTENT_WORDS.length, inserted: 0, cardsCreated: 0 });
  const after = raw().prepare("select * from words order by id").all() as Record<string, unknown>[];
  // updated_at moves; nothing else may.
  const strip = (rows: Record<string, unknown>[]) =>
    rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "updated_at")));
  expect(strip(after)).toEqual(strip(before as Record<string, unknown>[]));
});

test("a content change updates content fields and never learning state", () => {
  // Simulate a learner who has reviewed ข้าว.
  const id = (raw().prepare("select id from words where thai = 'ข้าว'").get() as { id: number }).id;
  raw().prepare("update words set status = 'learning' where id = ?").run(id);
  raw().prepare("update cards set reps = 3, state = 2, stability = 9.5, due = 1893456000000 where item_id = ?").run(id);
  const c = card("ข้าว") as { id: number };
  raw()
    .prepare(
      `insert into reviews (card_id, rating, state, due, stability, difficulty, scheduled_days, learning_steps, reviewed_at)
       values (?, 3, 2, 0, 9.5, 5, 9, 0, 0)`,
    )
    .run(c.id);
  const cardBefore = card("ข้าว");

  const edited = content.CONTENT_WORDS.map((w) => (w.thai === "ข้าว" ? { ...w, english: "rice; a meal" } : w));
  content.importWords(edited);

  expect(raw().prepare("select english, status from words where id = ?").get(id)).toEqual({ english: "rice; a meal", status: "learning" });
  expect(card("ข้าว")).toEqual(cardBefore);
  expect(count("reviews")).toBe(1);
});

test("a word dropped from the content is kept, with its card", () => {
  content.importWords(content.CONTENT_WORDS.filter((w) => w.thai !== "ข้าว"));
  expect(raw().prepare("select count(*) as n from words where thai = 'ข้าว'").get()).toEqual({ n: 1 });
  expect(card("ข้าว")).toBeTruthy();
});

test("a manifest entry whose file is not on disk gets no audio", () => {
  content.importWords(content.CONTENT_WORDS, new Date(), { กิน: "d".repeat(64) + ".mp3" }, path.join(dir, "audio"));
  expect(raw().prepare("select audio_file from words where thai = 'กิน'").get()).toEqual({ audio_file: null });
});

test("audio files come from the manifest and are a content field", () => {
  const file = "c".repeat(64) + ".mp3";
  fs.mkdirSync(path.join(dir, "audio"), { recursive: true });
  fs.writeFileSync(path.join(dir, "audio", file), "ID3");
  content.importWords(content.CONTENT_WORDS, new Date(), { กิน: file }, path.join(dir, "audio"));
  expect(raw().prepare("select audio_file from words where thai = 'กิน'").get()).toEqual({ audio_file: file });
  content.importWords(content.CONTENT_WORDS, new Date(), {}, path.join(dir, "audio"));
  expect(raw().prepare("select audio_file from words where thai = 'กิน'").get()).toEqual({ audio_file: null });
});


test("every committed manifest entry has its file in public/audio", () => {
  // The real manifest against the real folder: a file forgotten in a commit
  // fails here, in CI, instead of as a silent missing player in production.
  const missing = Object.entries(content.AUDIO_MANIFEST).filter(
    ([, f]) => !fs.existsSync(path.join(process.cwd(), "public", "audio", f)),
  );
  expect(missing).toEqual([]);
  expect(Object.keys(content.AUDIO_MANIFEST).length).toBeGreaterThanOrEqual(100);
});
