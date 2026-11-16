import { and, eq, gte, ne } from "drizzle-orm";
import { State } from "ts-fsrs";
import pitchJson from "../../content/pitch.json";
import { cards, sentences, settings, speakingAttempts, words } from "@/db/schema";
import { db } from "@/lib/db";
import { centroids, type Centroids, contourFrom, scoreTone, type Strictness, type Tone, TONES } from "@/lib/pitch";
import { seeded, shuffle } from "@/lib/random";
import { scoreSay } from "@/lib/speech-match";
import { recordActivity } from "@/lib/streak";

// Phase 5, speaking: say it (browser speech recognition, fuzzy-matched) and
// the tone drill (your pitch curve against the voice's, tracked by Praat on
// the laptop). Scores are computed HERE from what the page sends (the
// recogniser's alternatives, or your raw pitch frames), never taken from the
// page. Speaking is practice: it counts the day, it never moves FSRS.

export const SPEAK_SIZE = 8;
export const STRICTNESS: Strictness[] = ["relaxed", "normal", "strict"];
type PitchFile = { tracker: string; step: number; words: Record<string, { file: string; hz: number[] }> };
const PITCH = pitchJson as PitchFile;

export function getStrictness(): Strictness {
  const v = db().select().from(settings).where(eq(settings.key, "strictness")).get()?.value;
  return STRICTNESS.includes(v as Strictness) ? (v as Strictness) : "relaxed";
}

export function setStrictness(level: Strictness) {
  if (!STRICTNESS.includes(level)) throw new Error("bad strictness");
  db().insert(settings).values({ key: "strictness", value: level }).onConflictDoUpdate({ target: settings.key, set: { value: level } }).run();
}

/** Reference contours: Praat's frames, normalised by the same code as your voice. */
type Ref = { thai: string; tone: Tone; points: number[]; file: string };
let refsCache: { refs: Map<string, Ref>; centroids: Centroids } | null = null;
export function references(): { refs: Map<string, Ref>; centroids: Centroids } {
  if (refsCache) return refsCache;
  const tones = new Map(
    db().select({ thai: words.thai, syllables: words.syllables, audio: words.audioFile }).from(words).all()
      .filter((w) => w.syllables.length === 1).map((w) => [w.thai, { tone: w.syllables[0].tone as Tone, audio: w.audio }]),
  );
  const refs = new Map<string, Ref>();
  for (const [thai, p] of Object.entries(PITCH.words)) {
    const w = tones.get(thai);
    // Only while the recording is the one the app plays: a regenerated MP3 needs a re-track.
    if (!w || !TONES.includes(w.tone) || w.audio !== p.file) continue;
    const c = contourFrom(p.hz);
    if (c) refs.set(thai, { thai, tone: w.tone, points: c.points, file: p.file });
  }
  refsCache = { refs, centroids: centroids([...refs.values()]) };
  return refsCache;
}
export const resetReferences = () => { refsCache = null; };

export type SayItem = { itemType: "word" | "sentence"; thai: string; english: string; paiboon: string; audio: string | null };
export type ToneItem = { thai: string; english: string; paiboon: string; tone: Tone; audio: string; ref: number[] };

const daySeed = (now: Date, round: number) => Math.floor(now.getTime() / 86_400_000) * 37 + round;

/** Words and sentences you have started, with a recording; a beginner gets unstarted words to fill. */
export function sayItems(now = new Date(), round = 0): SayItem[] {
  const rand = seeded(daySeed(now, round));
  const all = db().select().from(words).all().filter((w) => w.audioFile);
  const started = all.filter((w) => w.status !== "new");
  const sents = db().select().from(cards).innerJoin(sentences, and(eq(cards.itemType, "sentence"), eq(sentences.id, cards.itemId)))
    .where(ne(cards.state, State.New)).all().filter((r) => r.sentences.audioFile).map((r) => r.sentences);
  const pick = [
    ...shuffle(started, rand).slice(0, 5).map((w) => ({ itemType: "word" as const, thai: w.thai, english: w.english, paiboon: w.paiboon, audio: w.audioFile })),
    ...shuffle(sents, rand).slice(0, 3).map((s) => ({ itemType: "sentence" as const, thai: s.thai, english: s.english, paiboon: s.paiboon, audio: s.audioFile })),
  ];
  const fill = shuffle(all.filter((w) => w.status === "new"), rand)
    .map((w) => ({ itemType: "word" as const, thai: w.thai, english: w.english, paiboon: w.paiboon, audio: w.audioFile }));
  return shuffle([...pick, ...fill.slice(0, Math.max(0, SPEAK_SIZE - pick.length))], rand);
}

/** One-syllable words with a reference curve: started ones first, then the rest. */
export function toneItems(now = new Date(), round = 0): ToneItem[] {
  const rand = seeded(daySeed(now, round) + 1);
  const { refs } = references();
  const rows = db().select().from(words).all().filter((w) => refs.has(w.thai));
  const order = [...shuffle(rows.filter((w) => w.status !== "new"), rand), ...shuffle(rows.filter((w) => w.status === "new"), rand)];
  return order.slice(0, SPEAK_SIZE).map((w) => {
    const r = refs.get(w.thai)!;
    return { thai: w.thai, english: w.english, paiboon: w.paiboon, tone: r.tone, audio: r.file, ref: r.points };
  });
}

function target(itemType: "word" | "sentence", thai: string): string {
  const row = itemType === "word"
    ? db().select({ thai: words.thai }).from(words).where(eq(words.thai, thai)).get()
    : db().select({ thai: sentences.thai }).from(sentences).where(eq(sentences.thai, thai)).get();
  if (!row) throw new Error("no such item");
  return row.thai;
}

export function saveSay(itemType: "word" | "sentence", thai: string, alternatives: string[], now = new Date()) {
  const t = target(itemType, thai);
  const strictness = getStrictness();
  const r = scoreSay(alternatives, t, strictness);
  db().transaction((tx) => {
    tx.insert(speakingAttempts).values({
      at: now, mode: "say", itemType, itemKey: t, strictness, target: t, heard: r.heard || null, score: r.similarity, distance: null, passed: r.passed,
    }).run();
    recordActivity(tx, now, "lesson");
  });
  return { ...r, strictness };
}

/** Your raw pitch frames in; the contour, the score and the verdict are all computed here. */
export function saveTone(thai: string, hz: number[], now = new Date()) {
  const { refs, centroids: c } = references();
  const ref = refs.get(thai);
  if (!ref) throw new Error("no reference for this word");
  const contour = contourFrom(hz);
  if (!contour) return { heard: false as const };
  const strictness = getStrictness();
  const s = scoreTone(contour.points, ref.points, ref.tone, c, strictness);
  db().transaction((tx) => {
    tx.insert(speakingAttempts).values({
      at: now, mode: "tone", itemType: "word", itemKey: thai, strictness, target: ref.tone, heard: s.closest, score: s.score / 100, distance: s.distance, passed: s.passed,
    }).run();
    recordActivity(tx, now, "lesson");
  });
  return { heard: true as const, ...s, points: contour.points, strictness };
}

/** Speaking over the last 30 days, and whether you are ready to raise strictness. */
export function speakingStats(now = new Date()) {
  const rows = db().select().from(speakingAttempts).where(gte(speakingAttempts.at, new Date(now.getTime() - 30 * 86_400_000))).all();
  const by = (m: "say" | "tone") => {
    const r = rows.filter((x) => x.mode === m);
    return { attempts: r.length, passed: r.filter((x) => x.passed).length };
  };
  const confusions = new Map<string, number>();
  for (const r of rows) if (r.mode === "tone" && r.heard && r.heard !== r.target) confusions.set(`${r.target}\u0000${r.heard}`, (confusions.get(`${r.target}\u0000${r.heard}`) ?? 0) + 1);
  const strictness = getStrictness();
  const recent = rows.filter((r) => r.strictness === strictness).sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 20);
  const next = STRICTNESS[STRICTNESS.indexOf(strictness) + 1];
  const ready = Boolean(next) && recent.length === 20 && recent.filter((r) => r.passed).length >= 17;
  return {
    say: by("say"), tone: by("tone"), strictness, suggest: ready ? next : null,
    toneConfusions: [...confusions].map(([k, n]) => ({ expected: k.split("\u0000")[0], heard: k.split("\u0000")[1], n })).sort((a, b) => b.n - a.n),
  };
}
