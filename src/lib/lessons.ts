import script from "../../content/script.json";
import audioManifest from "../../content/audio-manifest.json";
import mnemonics from "../../content/mnemonics.json";
import seedWords from "../../content/words.enriched.json";
import wiktionary from "../../content/wiktionary-paiboon.json";
import sentencesJson from "../../content/sentences.json";
import spokenManifest from "../../content/audio-spoken.json";
import lookalikesJson from "../../content/lookalikes.json";
import characters from "../../content/characters.json";
import { seeded, shuffle } from "@/lib/random";
import { typedRight } from "@/lib/thai-typing";

// The script refresher's lesson path (owner's plan, 2026-11-13). Every fact
// comes from content/script.json, which pipeline/script.py verified against
// Wiktionary and Wikipedia; nothing here is a hand-typed letter fact.
//
// Questions are pure functions of (lesson id, attempt), so the server can
// regenerate exactly the questions a learner saw and grade the answers
// itself, never trusting the page's claim of what was right.

export type Consonant = (typeof script.consonants)[number];
export type Vowel = (typeof script.vowels)[number];
const CONSONANTS = script.consonants as Consonant[];
const VOWELS = script.vowels as Vowel[];
export type ToneExample = (typeof script.tone_examples)[number];
const EXAMPLES = script.tone_examples as ToneExample[];
type ChartRow = { low: string | null; mid: string | null; high: string | null; name: string };
const CHART = script.tone_chart as unknown as Record<string, ChartRow>;
const MARKS = ["\u0e48", "\u0e49", "\u0e4a", "\u0e4b"]; // mai ek, mai tho, mai tri, mai chattawa
export const TONE_IDS = ["mid", "low", "falling", "high", "rising"] as const;
const AUDIO = audioManifest as Record<string, string>;

export const consonantKey = (c: Consonant) => c.letter;
export const vowelKey = (v: Vowel) => `v:${v.forms[0]}:${v.length}`;

/** How a vowel's sound is written for a learner: ◌ำ is "am", เ◌อ is its long "əə". */
export function vowelSound(v: Vowel): string {
  if (v.ipa.includes("am")) return "am";
  return [...v.paiboon].sort((a, b) => b.length - a.length)[0];
}

type UnitDef = { id: string; title: string; thai?: string; letters?: string[]; vowelGroups?: string[]; kind?: "mark" | "livedead" | "rule" | "listen" | "read" | "typeLetter" | "typeWord" | "typeSentence" | "lookalike" | "particles"; comingIn?: string; track?: "words" | "spelling";
  /** Open any time and never in the way: it neither waits for the unit before it nor holds up the next. */
  optional?: boolean; topics?: string[] };

/**
 * Consonant groups the way Thai is taught: by class, and the low class split
 * into the ones paired with a high-class letter (same sound, different tone
 * behaviour) and the sonorants that have no high partner. Obsolete ฃ and ฅ
 * are shown in the unit but never asked about.
 */
export const UNITS: UnitDef[] = [
  { id: "u1", title: "Mid consonants", letters: ["ก", "จ", "ฎ", "ฏ", "ด", "ต", "บ", "ป", "อ"] },
  { id: "u2", title: "High consonants", letters: ["ข", "ฃ", "ฉ", "ฐ", "ถ", "ผ", "ฝ", "ศ", "ษ", "ส", "ห"] },
  { id: "u3", title: "Low consonants with a high partner", letters: ["ค", "ฅ", "ฆ", "ช", "ซ", "ฌ", "ฑ", "ฒ", "ท", "ธ", "พ", "ฟ", "ภ", "ฮ"] },
  { id: "u4", title: "Low sonorants", letters: ["ง", "ญ", "ณ", "น", "ม", "ย", "ร", "ล", "ว", "ฬ"] },
  { id: "u5", title: "Vowels: short and long", vowelGroups: ["simple vowels"] },
  { id: "u6", title: "Vowels: glides and diphthongs", vowelGroups: ["diphthongs", "phonemic diphthongs", "extra vowels"] },
  { id: "u7", title: "Tone marks", kind: "mark" },
  { id: "u8", title: "Live and dead syllables", kind: "livedead" },
  { id: "u9", title: "Tone rules", kind: "rule" },
  { id: "u10", title: "Tone listening", kind: "listen" },
  // Reading (owner, 2026-12-08): after the tone units, unseen words in script
  // only; you work out how each is said, then hear it.
  { id: "u11", title: "Reading new words", kind: "read" },
  // Extras (owner, 2026-12-12), open any time: most letter-name misses were
  // letters that look alike, so they are drilled against each other.
  { id: "u12", title: "Extra: lookalike letters", kind: "lookalike", optional: true },
  // The words track (owner, 2026-11-20): topic units, open from the start and
  // unlocked in their own order, not behind the script units. A unit holds
  // every seed word tagged with its topics, the first batch's words first.
  { id: "w1", title: "Food and ordering", track: "words", topics: ["food"] },
  { id: "w2", title: "Getting around", track: "words", topics: ["getting around"] },
  { id: "w3", title: "Daily life and time", track: "words", topics: ["daily life", "time"] },
  { id: "w4", title: "People and feelings", track: "words", topics: ["people"] },
  { id: "w5", title: "Shopping and money", track: "words", topics: ["shopping"] },
  { id: "w6", title: "Health and the body", track: "words", topics: ["health"] },
  { id: "w7", title: "Work and school", track: "words", topics: ["work"] },
  { id: "w8", title: "Numbers and time", track: "words", topics: ["numbers", "telling time"] },
  // The most-lapsed word was ค่ะ, picked as the question particle three times.
  { id: "w9", title: "Extra: polite particles", track: "words", kind: "particles", optional: true },
  // The spelling track (owner, 2026-12-11): type Thai on the phone's own Thai
  // keyboard, from a single letter up to a sentence. Its own track, open from
  // the start; typing questions also appear inside consonant and word lessons.
  { id: "t1", title: "Typing letters", track: "spelling", kind: "typeLetter" },
  { id: "t2", title: "Typing words", track: "spelling", kind: "typeWord" },
  { id: "t3", title: "Typing sentences", track: "spelling", kind: "typeSentence" },
];

export type SeedWord = { thai: string; english: string; paiboon: string; tags: string[]; syllables: { tone: string }[] };
const WORDS = seedWords as unknown as SeedWord[];

export type Item =
  | { key: string; kind: "consonant"; c: Consonant }
  | { key: string; kind: "vowel"; v: Vowel }
  | { key: string; kind: "mark"; mark: string }
  | { key: string; kind: "livedead" | "rule" | "listen"; e: ToneExample; audio?: string | null }
  | { key: string; kind: "word"; w: SeedWord }
  | { key: string; kind: "read"; w: SeedWord }
  | { key: string; kind: "typeLetter"; c: Consonant }
  | { key: string; kind: "typeWord"; w: SeedWord }
  | { key: string; kind: "typeSentence"; s: SentenceRow }
  | { key: string; kind: "lookalike"; a: Consonant; b: Consonant };

// Meaningful words teach better than bare letter sounds; sources in that order.
const SOURCE_RANK: Record<string, number> = { "seed word": 0, "letter keyword": 1, "vowel example": 2, "fixture word": 3, "letter sound": 4 };
const byRank = (a: ToneExample, b: ToneExample) => (SOURCE_RANK[a.source] ?? 9) - (SOURCE_RANK[b.source] ?? 9) || a.thai.localeCompare(b.thai);
const category = (e: ToneExample) => e.mark ?? e.kind;
const CATEGORY_ORDER = ["live", "dead short", "dead long", ...MARKS];

/** Up to `per` examples for each (category, class) cell, ordered as the rules are taught. */
function cellSample(per: number): ToneExample[] {
  const out: ToneExample[] = [];
  for (const cat of CATEGORY_ORDER) for (const cls of ["mid", "high", "low"]) {
    out.push(...EXAMPLES.filter((e) => category(e) === cat && e.class === cls).sort(byRank).slice(0, per));
  }
  return out;
}

export function unitItems(unitId: string): Item[] {
  const typing = typingItems(unitId) ?? extraItems(unitId);
  if (typing) return typing;
  const u = UNITS.find((x) => x.id === unitId);
  if (!u) return [];
  if (u.kind === "mark") return MARKS.map((m) => ({ key: `m:${m}`, kind: "mark" as const, mark: m }));
  if (u.kind === "livedead") {
    const live = EXAMPLES.filter((e) => e.kind === "live").sort(byRank).slice(0, 6);
    const dead = EXAMPLES.filter((e) => e.kind !== "live").sort(byRank).slice(0, 6);
    return [...live, ...dead].map((e) => ({ key: `ld:${e.thai}`, kind: "livedead" as const, e }));
  }
  if (u.kind === "rule") return cellSample(2).map((e) => ({ key: `tr:${e.thai}`, kind: "rule" as const, e }));
  if (u.kind === "listen") {
    const withAudio = EXAMPLES.filter((e) => e.source === "seed word" && AUDIO[e.thai]);
    return TONE_IDS.flatMap((t) => withAudio.filter((e) => e.actual === t).sort(byRank).slice(0, 4))
      .map((e) => ({ key: `tl:${e.thai}`, kind: "listen" as const, e, audio: AUDIO[e.thai] }));
  }
  if (u.kind === "read") {
    // Second-batch words of one or two syllables, with a recording, whose
    // spelling follows the rules: loanwords with a silent letter (เบียร์,
    // รถเมล์) or an irregular reading are left out. The first 30, in list order.
    return WORDS.slice(100).filter((w) => w.syllables.length <= 2 && AUDIO[w.thai] && !/[\u0e4c]/.test(w.thai) && !READ_SKIP.has(w.thai))
      .slice(0, 30).map((w) => ({ key: `r:${w.thai}`, kind: "read" as const, w }));
  }
  if (u.track === "words") {
    return WORDS.filter((w) => w.tags.some((t) => u.topics?.includes(t))).map((w) => ({ key: `w:${w.thai}`, kind: "word" as const, w }));
  }
  if (u.letters) {
    return u.letters.map((l) => {
      const c = CONSONANTS.find((x) => x.letter === l);
      if (!c) throw new Error(`unit ${unitId}: ${l} is not in the verified script data`);
      return { key: l, kind: "consonant" as const, c };
    });
  }
  return VOWELS.filter((v) => u.vowelGroups?.includes(v.group)).map((v) => ({ key: vowelKey(v), kind: "vowel" as const, v }));
}

/** Items a question may be about: obsolete letters are shown but never asked. */
const askable = (items: Item[]) => items.filter((i) => i.kind !== "consonant" || !i.c.obsolete);

const LESSON_SIZE = 4;
const READ_SKIP = new Set(["แท็กซี่"]); // a loanword spelled outside the rules
const WORD_LESSON_SIZE = 5;

export type LessonDef = { id: string; unitId: string; kind: "check" | "lesson"; index: number; itemKeys: string[] };

export function unitLessons(unitId: string): LessonDef[] {
  const items = askable(unitItems(unitId));
  if (!items.length) return [];
  const lessons: LessonDef[] = [{ id: `${unitId}.check`, unitId, kind: "check", index: 0, itemKeys: items.map((i) => i.key) }];
  const size = items[0].kind === "lookalike" ? LESSON_SIZE : items[0].kind === "typeLetter" ? 6 : items[0].kind === "typeSentence" ? 4
    : items[0].kind === "word" || items[0].kind === "read" || items[0].kind === "typeWord" ? WORD_LESSON_SIZE : LESSON_SIZE;
  for (let i = 0; i < items.length; i += size) {
    let chunk = items.slice(i, i + size);
    // A last lesson of one or two would be thin: fold it into the previous one.
    if (chunk.length < 3 && lessons.length > 1) {
      lessons[lessons.length - 1].itemKeys.push(...chunk.map((c) => c.key));
      continue;
    }
    lessons.push({ id: `${unitId}.l${lessons.length}`, unitId, kind: "lesson", index: lessons.length, itemKeys: chunk.map((c) => c.key) });
    chunk = [];
  }
  return lessons;
}

export function findLesson(id: string): LessonDef | null {
  const unitId = id.split(".")[0];
  return unitLessons(unitId).find((l) => l.id === id) ?? null;
}

// ------------------------------------------------------------------ questions
export type Opt = { id: string; label: string; lang?: "th"; audio?: string | null };
export type MCQ = {
  id: string;
  kind: "mc";
  itemKey: string;
  ask: string;
  prompt: { text?: string; lang?: "th"; audio?: string | null; big?: boolean; hint?: string };
  options: Opt[];
  answerId: string;
  explain?: string;
  tones?: boolean; // options are the five tones: drawn with pitch contours
  afterAudio?: string | null; // played once answered, never before: it could give the answer away
};
export type MatchQ = { id: string; kind: "match"; itemKeys: string[]; ask: string; pairs: { id: string; left: string; right: string }[]; order: string[] };
/** Not a question: a new letter or vowel shown before it is asked about. Never graded. */
export type IntroQ = {
  id: string;
  kind: "intro";
  label?: string; // "New word"; letters and vowels say so themselves
  itemKey: string;
  big: string; // the letter, or the vowel form
  name?: string; // ก ไก่
  paiboon: string; // gɔɔ gài, or the vowel's sound
  meaning?: string;
  facts: string[]; // class, initial and final sound, or vowel length and an example
  audio: string | null;
};
/**
 * Not a question: an idea explained before it is drilled (consonant class so
 * far). Never graded. Every Thai example in it comes from content/script.json
 * (the verified tone chart) or content/mnemonics.json (pipeline/mnemonics.py).
 */
export type ConceptCell = { tone: string; thai: string; paiboon: string; audio: string | null };
export type ConceptQ = ClassConceptQ | VowelConceptQ | EndingsConceptQ | ToneConceptQ | ParticlesConceptQ;
/** The polite particles, from the verified word list and the cast's verified sentences. */
export type ParticlesConceptQ = {
  id: string; kind: "concept"; topic: "particles"; itemKey: string;
  particles: { thai: string; paiboon: string; english: string; tone: string; audio: string | null }[];
  examples: { thai: string; english: string; speaker: string; gender: string; particle: string; audio: string | null }[];
};
type Cls = "mid" | "high" | "low";
/** The tone units' cards (owner, 2026-11-22: "there's no way a new learner will know this"). */
export type ToneConceptQ = {
  id: string;
  kind: "concept";
  topic: "marks" | "livedead" | "rules" | "tones" | "read";
  itemKey: string;
  marks: { mark: string; name: string; ordinal: string; cells: Record<Cls, ConceptCell | null> }[];
  live: { examples: (Heard & { why: string })[] };
  dead: { examples: (Heard & { why: string })[] };
  chart: { label: string; cells: Record<Cls, ConceptCell | null> }[];
  tones: { tone: string; example: Heard }[];
};
/** Build a sentence from tiles: its own words, shuffled, plus a decoy. Graded on the order. */
export type TilesQ = { id: string; kind: "tiles"; itemKey: string; ask: string; english: string; audio: string | null; tiles: { id: string; text: string }[]; answer: string[] };
export type Heard = { thai: string; paiboon: string; audio: string | null };
/** The vowel card: where vowels sit, short and long, and the romanisation's special letters. */
export type VowelConceptQ = {
  id: string;
  kind: "concept";
  topic: "vowels";
  itemKey: string;
  places: { where: string; form: string; sound: string; example: Heard }[];
  length: { short: { form: string; sound: string; example: Heard }; long: { form: string; sound: string; example: Heard } };
  letters: { letter: string; like: string; sound: string; form: string; example: Heard }[];
};
export type ClassConceptQ = {
  id: string;
  kind: "concept";
  topic: "class";
  itemKey: string;
  rows: { label: string; cells: Record<"mid" | "high" | "low", ConceptCell> }[];
  letters: { mid: string[]; high: string[]; low: number };
  rhymes: { cls: "mid" | "high"; words: { thai: string; paiboon: string; audio: string | null }[]; line: string | null; english: string; rest: { letter: string; sound: string; obsolete: boolean }[] }[];
};
/**
 * Type the answer in Thai, on the phone's own Thai keyboard. `show` is the
 * Thai to copy (absent when typing from memory); `paiboon` is a
 * tap-to-reveal hint except for a letter, whose name is the prompt itself.
 * Graded with normaliseThai (src/lib/thai-typing.ts) on the page and again
 * on the server.
 */
export type TypeQ = {
  id: string; kind: "type"; itemKey: string; ask: string;
  show?: string; english?: string; paiboon?: string; name?: boolean;
  audio: string | null; answer: string; explain: string;
};
/** Two lookalike letters side by side, each with its name and recording. Shown, never graded. */
export type PairQ = {
  id: string; kind: "pair"; itemKey: string;
  letters: { letter: string; name: string; paiboon: string; meaning: string; audio: string | null }[];
};
export type Question = MCQ | MatchQ | IntroQ | ConceptQ | TilesQ | TypeQ | PairQ;

const CLASS_OPTS: Opt[] = [{ id: "mid", label: "mid" }, { id: "high", label: "high" }, { id: "low", label: "low" }];
const soundLabel = (s: string) => (s === "" ? "silent (vowel carrier)" : `${s}-`);
const finalLabel = (f: string) => `-${f}`;

function pickOthers<T>(pool: T[], answer: T, key: (t: T) => string, n: number, rand: () => number): T[] {
  const seen = new Set([key(answer)]);
  const out: T[] = [];
  for (const p of shuffle(pool, rand)) {
    if (out.length >= n) break;
    if (seen.has(key(p))) continue;
    seen.add(key(p));
    out.push(p);
  }
  return out;
}

// ------------------------------------------------------- rare and lookalike letters
let rare: Set<string> | null = null;
/**
 * A letter in none of the app's words or sentences: measured from the
 * content, never chosen. It is still taught, but asked less: no extra
 * question, never in a test-out or typing, never a distractor for an
 * everyday letter, and no review card when missed.
 */
export function isRareLetter(letter: string): boolean {
  rare ??= new Set(CONSONANTS.filter((c) => !c.obsolete && !WORDS.some((w) => w.thai.includes(c.letter)) && !SENTENCES.some((x) => x.thai.includes(c.letter))).map((c) => c.letter));
  return rare.has(letter);
}

type LookPair = { a: string; b: string; overlap: number };
const LOOK_PAIRS = (lookalikesJson as { pairs: LookPair[] }).pairs;
const consonant = (l: string) => CONSONANTS.find((c) => c.letter === l)!;

/** Letters that look like this one, most alike first (measured: pipeline/lookalikes.py). */
export function lookalikesOf(letter: string): string[] {
  return LOOK_PAIRS.filter((p) => p.a === letter || p.b === letter).sort((x, y) => y.overlap - x.overlap).map((p) => (p.a === letter ? p.b : p.a));
}

/** Three wrong letters: up to two that look like it, then any; rare letters only against rare ones' own questions. */
function letterDistractors(c: Consonant, rand: () => number, n = 3): Consonant[] {
  const allowRare = isRareLetter(c.letter);
  const ok = (x: Consonant) => !x.obsolete && x.letter !== c.letter && (allowRare || !isRareLetter(x.letter));
  const look = shuffle(lookalikesOf(c.letter).map(consonant).filter(ok), rand).slice(0, 2);
  const rest = pickOthers(CONSONANTS.filter((x) => ok(x) && !look.includes(x)), c, (x) => x.letter, n - look.length, rand);
  return [...look, ...rest];
}

function consonantQuestions(c: Consonant, qid: string, rand: () => number, types: string[]): MCQ[] {
  const pool = CONSONANTS.filter((x) => !x.obsolete);
  const qs: MCQ[] = [];
  for (const t of types) {
    const id = `${qid}.${t}`;
    const afterAudio = AUDIO[c.name] ?? null;
    if (t === "name") {
      const others = letterDistractors(c, rand);
      qs.push({
        id, kind: "mc", itemKey: c.letter, ask: "Which name is this letter?",
        prompt: { text: c.letter, lang: "th", big: true },
        // Each option can be heard before answering (owner, 2026-11-16: "treat me like a
        // beginner"). Hearing all four names does not give the answer: the learner still
        // has to match one of them to the shape of the letter.
        options: shuffle([c, ...others], rand).map((x) => ({ id: x.letter, label: `${x.name_paiboon} · ${x.meaning}`, audio: AUDIO[x.name] ?? null })),
        answerId: c.letter, explain: `${c.name} (${c.name_paiboon}), "${c.meaning}"`, afterAudio,
      });
    } else if (t === "hear") {
      const others = letterDistractors(c, rand);
      const audio = AUDIO[c.name] ?? null;
      qs.push({
        id, kind: "mc", itemKey: c.letter, ask: audio ? "Which letter do you hear?" : "Which letter is this name?",
        prompt: { text: audio ? undefined : c.name_paiboon, audio },
        options: shuffle([c, ...others], rand).map((x) => ({ id: x.letter, label: x.letter, lang: "th" as const })),
        answerId: c.letter, explain: `${c.name} (${c.name_paiboon})`,
      });
    } else if (t === "class") {
      qs.push({
        id, kind: "mc", itemKey: c.letter, ask: "Which class is this letter?",
        prompt: { text: c.letter, lang: "th", big: true, audio: afterAudio }, options: CLASS_OPTS, answerId: c.class,
        explain: classReason(c), afterAudio,
      });
    } else if (t === "sound") {
      const sounds = [...new Set(pool.map((x) => x.initial))];
      const others = pickOthers(sounds, c.initial, (s) => s, 3, rand);
      qs.push({
        id, kind: "mc", itemKey: c.letter, ask: "Which sound does it start a syllable with?",
        prompt: { text: c.letter, lang: "th", big: true, audio: afterAudio },
        options: shuffle([c.initial, ...others], rand).map((s) => ({ id: `s:${s}`, label: soundLabel(s) })),
        answerId: `s:${c.initial}`, explain: `${c.letter} (${c.name_paiboon}) starts a syllable with ${soundLabel(c.initial)}`, afterAudio,
      });
    } else if (t === "final" && c.finals.length) {
      const others = pickOthers(FINAL_SOUNDS, c.finals[0], (s) => s, 3, rand).filter((f) => !c.finals.includes(f));
      qs.push({
        id, kind: "mc", itemKey: c.letter, ask: "How does it sound at the END of a syllable?",
        prompt: { text: c.letter, lang: "th", big: true, audio: afterAudio, hint: `Thai syllables end in only ${FINAL_SOUNDS.length} sounds, so many letters change there` },
        options: shuffle([c.finals[0], ...others.slice(0, 3)], rand).map((f) => ({ id: `f:${f}`, label: finalLabel(f) })),
        answerId: `f:${c.finals[0]}`, explain: finalReason(c), afterAudio,
      });
    }
  }
  return qs;
}

/** The same vowel with the other length (u ↔ uu, ai ↔ aai): what learners actually confuse. */
export function lengthPartner(v: Vowel): Vowel | undefined {
  const s = vowelSound(v);
  const doubled = s.length > 1 && s[0] === s[1];
  const want = doubled ? s.slice(1) : s[0] + s;
  return VOWELS.find((x) => x !== v && vowelSound(x) === want);
}

function vowelQuestion(v: Vowel, qid: string, rand: () => number): MCQ {
  const partner = lengthPartner(v);
  const rest = pickOthers(VOWELS.filter((x) => x !== partner), v, (x) => vowelSound(x), partner ? 2 : 3, rand);
  const others = partner ? [partner, ...rest] : rest;
  const ex = heardIn(v);
  return {
    id: `${qid}.sound`, kind: "mc", itemKey: vowelKey(v), ask: "Which vowel sound is this?",
    // Hear it first (owner, 2026-11-15: "listen before i answer"), in a word
    // that has it; every option can be heard too, in a word of its own.
    prompt: { text: v.forms[0], lang: "th", big: true, audio: ex?.audio ?? null, ...(ex ? { hint: `Hear it in ${ex.thai}` } : {}) },
    options: shuffle([v, ...others], rand).map((x) => ({ id: vowelKey(x), label: vowelSound(x), audio: heardIn(x)?.audio ?? null })),
    answerId: vowelKey(v),
    explain: `${v.forms[0]} is ${v.length} "${vowelSound(v)}"${ex ? `, as in ${ex.thai} (${ex.paiboon})` : ""}.${v.length === "long" ? " Long vowels are written double." : ""}`,
  };
}

const KIND_LABEL: Record<string, string> = { live: "live", "dead short": "dead (short)", "dead long": "dead (long)" };
const markName = (m: string) => CHART[m]?.name ?? m;
const MARK_ORDINAL: Record<string, string> = { "\u0e48": "1st", "\u0e49": "2nd", "\u0e4a": "3rd", "\u0e4b": "4th" };
const toneOptions = (): Opt[] => TONE_IDS.map((t) => ({ id: t, label: t }));

/** Why a syllable has its tone, in the chart's own terms. */
export function ruleExplanation(e: ToneExample): string {
  const parts = [`${e.class} class`, e.mark ? `${markName(e.mark)} (${MARK_ORDINAL[e.mark]} mark)` : `no mark, ${KIND_LABEL[e.kind]}`];
  return `${e.thai} (${e.paiboon}): ${parts.join(" + ")} → ${e.actual}`;
}

function liveDeadWhy(e: ToneExample): string {
  if (e.kind === "live") return `${e.thai} (${e.paiboon}) is live: a long vowel, or it ends in -n, -m, -ng, -y or -w`;
  return `${e.thai} (${e.paiboon}) is dead: ${e.kind === "dead short" ? "a short vowel, or it ends in -k, -t or -p" : "it ends in -k, -t or -p"}`;
}

function toneQuestions(it: Item, qid: string, rand: () => number, hints: boolean): MCQ[] {
  if (it.kind === "mark") {
    const others = MARKS.filter((m) => m !== it.mark);
    const midOnly = CHART[it.mark] && CHART[it.mark].low === null && CHART[it.mark].high === null;
    return [
      {
        id: `${qid}.name`, kind: "mc", itemKey: it.key, ask: "Which tone mark is this?",
        prompt: { text: `อ${it.mark}`, lang: "th", big: true },
        options: shuffle([it.mark, ...others], rand).map((m) => ({ id: m, label: `${markName(m)} · ${MARK_ORDINAL[m]} mark`, lang: "th" as const })),
        answerId: it.mark, explain: `${markName(it.mark)}, the ${MARK_ORDINAL[it.mark]} tone mark`,
      },
      {
        id: `${qid}.who`, kind: "mc", itemKey: it.key, ask: "Which consonants can carry this mark?",
        prompt: { text: `อ${it.mark}`, lang: "th", big: true },
        options: [{ id: "all", label: "all three classes" }, { id: "mid", label: "mid class only" }],
        answerId: midOnly ? "mid" : "all",
        explain: midOnly ? `${markName(it.mark)} is used only on mid-class consonants` : `${markName(it.mark)} appears on all three classes`,
      },
    ];
  }
  if (it.kind === "livedead") {
    return [{
      id: `${qid}.ld`, kind: "mc", itemKey: it.key, ask: "Live or dead syllable?",
      prompt: { text: it.e.thai, lang: "th", big: true },
      options: [{ id: "live", label: "live" }, { id: "dead", label: "dead" }],
      answerId: it.e.kind === "live" ? "live" : "dead", explain: liveDeadWhy(it.e),
    }];
  }
  if (it.kind === "rule") {
    const hint = hints ? `${it.e.class} class · ${it.e.mark ? markName(it.e.mark) : KIND_LABEL[it.e.kind]}` : undefined;
    return [{
      id: `${qid}.tone`, kind: "mc", itemKey: it.key, ask: hints ? "Use the rule: which tone?" : "Which tone does the spelling give?",
      prompt: { text: it.e.thai, lang: "th", big: true, ...(hint ? { hint } : {}) },
      options: toneOptions(), answerId: it.e.actual, tones: true, explain: ruleExplanation(it.e),
    }];
  }
  if (it.kind === "listen") {
    return [{
      id: `${qid}.hear`, kind: "mc", itemKey: it.key, ask: "Which tone do you hear?",
      prompt: { audio: it.audio ?? null, text: it.audio ? undefined : it.e.thai, lang: "th" },
      options: toneOptions(), answerId: it.e.actual, tones: true, explain: `${it.e.thai} (${it.e.paiboon}) is ${it.e.actual}`,
    }];
  }
  return [];
}

// ------------------------------------------------------------------ words
type SentenceRow = { thai: string; english: string; speaker: string; tokens: string[]; paiboon: string; words: string[] };
const SENTENCES = sentencesJson as SentenceRow[];
const SPOKEN = spokenManifest as Record<string, string>;
const BATCH_ONE = new Set(WORDS.slice(0, 100).map((w) => w.thai));

/** Meaning (hear and read it, pick the English) and, with a recording, listening (hear it, pick the Thai). */
function wordQuestions(w: SeedWord, unitWords: SeedWord[], qid: string, rand: () => number, types: ("meaning" | "hear")[]): MCQ[] {
  const audio = AUDIO[w.thai] ?? null;
  const qs: MCQ[] = [];
  for (const t of types) {
    if (t === "meaning") {
      const same = WORDS.filter((x) => x.thai !== w.thai && x.english !== w.english && x.tags.some((g) => w.tags.includes(g)));
      const pool = same.length >= 3 ? same : WORDS.filter((x) => x.thai !== w.thai && x.english !== w.english);
      const others = shuffle(pool, rand).filter((x, i, a) => a.findIndex((y) => y.english === x.english) === i).slice(0, 3);
      qs.push({
        id: `${qid}.meaning`, kind: "mc", itemKey: `w:${w.thai}`, ask: "What does this mean?",
        prompt: { text: w.thai, lang: "th", big: w.thai.length <= 6, audio },
        options: shuffle([w, ...others], rand).map((x) => ({ id: x.english, label: x.english })),
        answerId: w.english, explain: `${w.thai} (${w.paiboon}) means "${w.english}"`,
      });
    } else if (audio) {
      const others = shuffle(unitWords.filter((x) => x.thai !== w.thai), rand).slice(0, 3);
      qs.push({
        id: `${qid}.hear`, kind: "mc", itemKey: `w:${w.thai}`, ask: "Which word do you hear?",
        prompt: { audio },
        options: shuffle([w, ...others], rand).map((x) => ({ id: x.thai, label: x.thai, lang: "th" as const })),
        answerId: w.thai, explain: `${w.thai} (${w.paiboon}), "${w.english}"`,
      });
    }
  }
  return qs;
}

/**
 * One sentence to build in a word lesson: it uses one of this lesson's words,
 * and every other word in it is from this unit so far or the first batch.
 */
function sentenceTiles(lessonWords: SeedWord[], known: Set<string>, qid: string, rand: () => number): TilesQ | null {
  const mine = new Set(lessonWords.map((w) => w.thai));
  const s = shuffle(SENTENCES.filter((x) => x.words.some((w) => mine.has(w)) && x.words.every((w) => known.has(w))), rand)[0];
  if (!s) return null;
  const decoy = shuffle([...known].filter((w) => !s.tokens.includes(w)), rand)[0];
  const texts = decoy ? [...s.tokens, decoy] : [...s.tokens];
  return {
    id: `${qid}.tiles`, kind: "tiles", itemKey: `s:${s.thai}`, ask: "Build the sentence", english: s.english,
    audio: SPOKEN[`${s.speaker}:${s.thai}`] ?? null,
    tiles: shuffle(texts.map((text, i) => ({ id: `t${i}`, text })), rand), answer: s.tokens,
  };
}

function introFor(it: Item, lessonId: string): IntroQ | null {
  if (it.kind === "word") {
    const w = it.w;
    return {
      id: `${lessonId}.${it.key}.intro`, kind: "intro", label: "New word", itemKey: it.key, big: w.thai, paiboon: w.paiboon,
      meaning: w.english, facts: [], audio: AUDIO[w.thai] ?? null,
    };
  }
  if (it.kind === "consonant") {
    const c = it.c;
    const e = endExample(c);
    const g = groupOf(c);
    const finals = c.finals.length
      ? `ends a syllable as -${c.finals[0]}${e ? `, as in ${e.thai} ${e.paiboon}` : ""}${g && g.letters.length > 1 && c.initial !== c.finals[0] ? ` (one of ${g.letters.length} letters that all end as -${c.finals[0]})` : ""}`
      : "never ends a syllable";
    return {
      id: `${lessonId}.${it.key}.intro`, kind: "intro", itemKey: it.key, big: c.letter, name: c.name,
      paiboon: c.name_paiboon, meaning: c.meaning,
      facts: [`${c.class} class`, c.initial ? `starts a syllable as ${c.initial}-` : "a silent vowel carrier at the start", finals,
        ...(isRareLetter(c.letter) ? [`rare: in none of this app's ${WORDS.length} words, so it is asked less`] : [])],
      audio: AUDIO[c.name] ?? null,
    };
  }
  if (it.kind === "vowel") {
    const v = it.v;
    const ex = heardIn(v); // the word named is the word played
    return {
      id: `${lessonId}.${it.key}.intro`, kind: "intro", itemKey: it.key, big: v.forms[0], paiboon: vowelSound(v),
      facts: [`${v.length} vowel`, ...(v.forms.length > 1 ? [`also written ${v.forms.slice(1).join(", ")}`] : []), ...(ex ? [`as in ${ex.thai} (${ex.paiboon})`] : [])],
      audio: heardIn(v)?.audio ?? null,
    };
  }
  return null;
}

// ------------------------------------------------------- start and end sounds
/** Every ending sound any letter makes, from the letter table: 8 of them. */
export const FINAL_SOUNDS = [...new Set(CONSONANTS.flatMap((c) => c.finals))];

// Verified words to show a sound in: seed words first, then the tone chart's
// examples, the letters' own name syllables last. All carry checked Paiboon.
/** Wiktionary's Paiboon for a cached word: its first standalone form (a trailing "-" marks a compound-only form). */
const wikiPaiboon = (rows: string[]) =>
  rows.flatMap((r) => r.replace(/[(),]/g, " ").split(/\s+/)).find((v) => v && !v.endsWith("-") && /\p{L}/u.test(v));
const SOUND_POOL: { thai: string; paiboon: string }[] = [
  ...(seedWords as { thai: string; paiboon: string }[]),
  ...EXAMPLES.filter((e) => e.source !== "letter sound"),
  ...EXAMPLES.filter((e) => e.source === "letter sound"),
  // Last: words checked on Wiktionary but not in the seed list (ประเทศ bprà-têet).
  ...Object.entries(wiktionary as Record<string, { rows?: string[] }>)
    .filter(([k, v]) => !k.startsWith("_") && v.rows?.length && wikiPaiboon(v.rows))
    .map(([thai, v]) => ({ thai, paiboon: wikiPaiboon(v.rows!)! })),
];
const SEED = new Set((seedWords as { thai: string }[]).map((w) => w.thai));
const bare = (p: string) => p.normalize("NFD").replace(/\p{M}/gu, "");
const LETTERS = new Set(CONSONANTS.map((c) => c.letter));
const firstConsonant = (t: string) => [...t].find((ch) => LETTERS.has(ch));

/** A verified word that starts with this letter, sounding its initial. */
export function startExample(c: Consonant) {
  if (!c.initial) return undefined;
  return SOUND_POOL.find((w) => firstConsonant(w.thai) === c.letter && bare(w.paiboon).startsWith(c.initial));
}

/** A verified word whose last written letter is this one, ending in its final sound. */
export function endExample(c: Consonant) {
  const f = c.finals[0];
  if (!f) return undefined;
  // Paiboon writes the glide endings as vowels: ตาย dtaai, ข้าว kâao.
  const spelt = ({ y: "i", w: "o" } as Record<string, string>)[f] ?? f;
  return SOUND_POOL.find((w) => w.thai.length > 1 && w.thai.endsWith(c.letter) && bare(w.paiboon).split("-").pop()!.endsWith(spelt));
}

/**
 * The letters grouped by the sound they end a syllable with, from the letter
 * table: every letter whose sound is made at one place folds into that
 * place's one ending (ด ต ท ส ศ จ ช ซ... all end as -t).
 */
export const ENDING_GROUPS: { sound: string; letters: string[]; starts: string[] }[] = FINAL_SOUNDS.map((sound) => {
  const cs = CONSONANTS.filter((c) => !c.obsolete && c.finals[0] === sound);
  return { sound, letters: cs.map((c) => c.letter), starts: [...new Set(cs.map((c) => c.initial).filter(Boolean))] };
});
const groupOf = (c: Consonant) => ENDING_GROUPS.find((g) => g.letters.includes(c.letter));

/** Why a letter's end sound differs from its start sound, with real words where there are any. */
export function finalReason(c: Consonant): string {
  const f = c.finals[0];
  const s = startExample(c), e = endExample(c);
  const start = c.initial ? `starts a syllable as ${c.initial}-${s ? ` (${s.thai} ${s.paiboon})` : ""}` : "is silent at the start";
  const end = `${c.initial === f ? "and ends one as" : "but ends one as"} -${f}${e ? ` (${e.thai} ${e.paiboon})` : ""}`;
  const g = groupOf(c);
  const group = g && g.letters.length > 1 ? ` It is one of ${g.letters.length} letters that all end as -${f}: Thai syllables end in only ${FINAL_SOUNDS.length} sounds.` : ` Thai syllables end in only ${FINAL_SOUNDS.length} sounds.`;
  return `${c.letter} ${start} ${end}.${group}`;
}

export type EndingsConceptQ = {
  id: string;
  kind: "concept";
  topic: "endings";
  itemKey: string;
  groups: { sound: string; letters: string[]; starts: string[]; example: Heard | null }[];
  never: string[];
};

/** The ending-sounds card: 8 endings, and which letters fold into each. */
export function endingsConcept(lessonId: string): EndingsConceptQ {
  return {
    id: `${lessonId}.concept.endings`, kind: "concept", topic: "endings", itemKey: "concept:endings",
    groups: ENDING_GROUPS.map((g) => {
      // A recorded word ending in one of the group's letters, everyday words first.
      const e = g.letters.map((l) => endExample(CONSONANTS.find((c) => c.letter === l)!)).find((x) => x && AUDIO[x.thai]);
      return { ...g, example: e ? { ...e, audio: AUDIO[e.thai] ?? null } : null };
    }),
    never: CONSONANTS.filter((c) => !c.obsolete && !c.finals.length).map((c) => c.letter),
  };
}

// ------------------------------------------------------------------ vowel card
/**
 * The word a vowel is heard in: an everyday seed word with a recording first
 * (กิน, ดี, ขอ rather than เณร or เฌอ), then any recorded example, then the first.
 */
export function heardIn(v: Vowel): Heard | undefined {
  const e = v.examples.find((x) => SEED.has(x.thai) && AUDIO[x.thai]) ?? v.examples.find((x) => AUDIO[x.thai]) ?? v.examples[0];
  return e ? { thai: e.thai, paiboon: e.paiboon, audio: AUDIO[e.thai] ?? null } : undefined;
}

// Rough English guides for the romanisation's special letters. They describe
// how to say a letter, not a Thai fact; the example word beside each is the
// verified part, and it is what to listen to.
const LETTER_LIKE: Record<string, string> = {
  "ʉ": "\"oo\" as in food, with your lips spread, not rounded",
  "ɔ": "\"aw\" as in saw",
  "ɛ": "\"a\" as in bat",
  "ə": "\"er\" as in her, without the r",
};

const PLACES: [string, RegExp][] = [
  ["after the consonant", /^◌[า]$/],
  ["before it", /^[เแโ]◌$/],
  ["above it", /^◌[\u0e34-\u0e37]$/],
  ["below it", /^◌[\u0e38\u0e39]$/],
  ["around it", /^เ◌[\u0e35\u0e37]ย$/],
];

export function vowelConcept(lessonId: string): VowelConceptQ {
  const withEx = (v: Vowel) => {
    const e = heardIn(v);
    if (!e) throw new Error(`no example for ${v.forms[0]}`);
    return { form: v.forms[0], sound: vowelSound(v), example: e };
  };
  const places = PLACES.map(([where, re]) => {
    const v = VOWELS.find((x) => re.test(x.forms[0]) && heardIn(x)?.audio);
    if (!v) throw new Error(`no vowel ${where}`);
    return { where, ...withEx(v) };
  });
  const short = VOWELS.find((v) => v.length === "short" && v.forms[0] === "◌ิ")!;
  const letters = Object.entries(LETTER_LIKE).map(([letter, like]) => {
    const v = VOWELS.find((x) => x.length === "long" && vowelSound(x) === letter + letter && heardIn(x)?.audio);
    if (!v) throw new Error(`no long vowel for ${letter}`);
    return { letter, like, ...withEx(v) };
  });
  return {
    id: `${lessonId}.concept.vowels`, kind: "concept", topic: "vowels", itemKey: "concept:vowels",
    places, length: { short: withEx(short), long: withEx(lengthPartner(short)!) }, letters,
  };
}

// ------------------------------------------------------------- consonant class
const CLASSES = ["mid", "high", "low"] as const;

/** A letter's name syllable (กอ, ขอ…) from the verified tone chart. */
const nameSyllable = (c: Consonant) => EXAMPLES.find((e) => e.source === "letter sound" && e.thai === `${c.letter}\u0e2d`);

/**
 * Why the class matters, for this letter: its own name syllable, with no
 * mark, takes the class's tone; and where a letter of another class makes the
 * same sound, the same syllable on it takes a different tone.
 */
export function classReason(c: Consonant): string {
  const own = nameSyllable(c);
  const base = `${c.letter} is ${c.class} class`;
  if (!own) return base;
  const line = `${base}, so ${own.thai} is ${own.paiboon}, ${own.actual} tone.`;
  const twin = CONSONANTS.find((x) => !x.obsolete && x.class !== c.class && x.initial === c.initial && c.initial !== "" && nameSyllable(x)?.actual !== own.actual);
  const t = twin && nameSyllable(twin);
  return t ? `${line} Same sound, ${twin.class} class: ${t.thai} ${t.paiboon}, ${t.actual}.` : line;
}

const RHYMES = mnemonics as unknown as Record<"mid" | "high", { words: { thai: string; paiboon: string }[]; english: string; rest: string[] }>;

/** The consonant-class card: the same tone mark, a different tone on each class. */
export function classConcept(lessonId: string): ClassConceptQ {
  const pick = (mark: string | null, cls: string): ConceptCell => {
    // The letters' own name syllables and keywords first (กอ ขอ คอ, ไก่ ไข่):
    // the class shows in the letter you see. A seed word like ใหญ่ is high
    // class only through a silent leading ห, which would mislead on this card.
    const rank = (src: string) => ["letter sound", "letter keyword"].indexOf(src) + 1 || 9;
    const pool = EXAMPLES.filter((e) => e.mark === mark && e.kind === "live" && e.class === cls)
      .filter((e) => !/^[เแโใไ]?ห[งญนมยรลว]|^อย/.test(e.thai))
      .sort((a, b) => rank(a.source) - rank(b.source) || Number(Boolean(AUDIO[b.thai])) - Number(Boolean(AUDIO[a.thai])));
    const e = pool[0];
    if (!e) throw new Error(`no verified example for ${cls} ${mark ?? "no mark"}`);
    return { tone: e.actual, thai: e.thai, paiboon: e.paiboon, audio: AUDIO[e.thai] ?? null };
  };
  const cells = (mark: string | null) => Object.fromEntries(CLASSES.map((k) => [k, pick(mark, k)])) as Record<"mid" | "high" | "low", ConceptCell>;
  return {
    id: `${lessonId}.concept.class`, kind: "concept", topic: "class", itemKey: "concept:class",
    rows: [{ label: "no mark", cells: cells(null) }, { label: `with \u25cc\u0e48 (${markName("\u0e48")})`, cells: cells("\u0e48") }],
    letters: {
      mid: CONSONANTS.filter((x) => x.class === "mid").map((x) => x.letter),
      high: CONSONANTS.filter((x) => x.class === "high").map((x) => x.letter),
      low: CONSONANTS.filter((x) => x.class === "low").length,
    },
    rhymes: (["mid", "high"] as const).map((cls) => ({
      cls, english: RHYMES[cls].english,
      words: RHYMES[cls].words.map((w) => ({ ...w, audio: AUDIO[w.thai] ?? null })),
      // The whole rhyme, read with a pause between words (pipeline/audio.py letters).
      line: AUDIO[RHYMES[cls].words.map((w) => w.thai).join(" ")] ?? null,
      rest: RHYMES[cls].rest.map((l) => {
        const c = CONSONANTS.find((x) => x.letter === l)!;
        return { letter: l, sound: c.initial, obsolete: Boolean(c.obsolete) };
      }),
    })),
  };
}

// ------------------------------------------------------------------ tone cards
/** A verified example for a chart cell, recorded, everyday words first. */
function chartExample(category: string, cls: string): ConceptCell | null {
  const e = EXAMPLES.filter((x) => (x.mark ?? x.kind) === category && x.class === cls && AUDIO[x.thai]).sort(byRank)[0];
  return e ? { tone: e.actual, thai: e.thai, paiboon: e.paiboon, audio: AUDIO[e.thai] } : null;
}

/** One card for each tone unit, every Thai word from the verified tone chart. */
export function toneConcept(lessonId: string, topic: ToneConceptQ["topic"]): ToneConceptQ {
  const classes: Cls[] = ["mid", "high", "low"];
  const row = (category: string) => Object.fromEntries(classes.map((c) => [c, CHART[category]?.[c] ? chartExample(category, c) : null])) as Record<Cls, ConceptCell | null>;
  // One example per reason, so the card shows each way a syllable is live or dead.
  const pick = (kinds: string[], n: number) => {
    const seen = new Set<string>();
    return EXAMPLES.filter((e) => kinds.includes(e.kind) && !e.mark && AUDIO[e.thai] && !e.paiboon.includes("-")).sort(byRank)
      .map((e) => ({ thai: e.thai, paiboon: e.paiboon, audio: AUDIO[e.thai], why: syllableEnd(e.paiboon, e.kind !== "live") }))
      .filter((e) => !seen.has(e.why) && (seen.add(e.why), true)).slice(0, n);
  };
  return {
    id: `${lessonId}.concept.${topic}`, kind: "concept", topic, itemKey: `concept:${topic}`,
    marks: MARKS.map((m) => ({ mark: m, name: markName(m), ordinal: MARK_ORDINAL[m], cells: row(m) })),
    live: { examples: pick(["live"], 4) },
    dead: { examples: pick(["dead short", "dead long"], 4) },
    chart: [
      { label: "no mark, live", cells: row("live") },
      { label: "no mark, dead, short vowel", cells: row("dead short") },
      { label: "no mark, dead, long vowel", cells: row("dead long") },
      ...MARKS.map((m) => ({ label: `\u25cc${m} ${markName(m)}`, cells: row(m) })),
    ],
    tones: TONE_IDS.map((t) => {
      const e = EXAMPLES.filter((x) => x.actual === t && AUDIO[x.thai] && !x.paiboon.includes("-")).sort(byRank)[0];
      if (!e) throw new Error(`no recorded example of the ${t} tone`);
      return { tone: t, example: { thai: e.thai, paiboon: e.paiboon, audio: AUDIO[e.thai] } };
    }),
  };
}

/**
 * Why one syllable is live or dead, read from its verified romanisation:
 * the ending it has, or its vowel's length. Paiboon writes -y as i and -w as
 * o after a vowel (ไกล glai, ข้าว kâao), and a long vowel doubled (ขวา kwǎa).
 */
export function syllableEnd(paiboon: string, dead: boolean): string {
  const b = paiboon.normalize("NFD").replace(/\p{M}/gu, "");
  const stop = b.match(/[ktp]$/)?.[0];
  if (dead) return stop ? `ends in -${stop}` : "ends in a short vowel";
  if (b.endsWith("ng")) return "ends in -ng";
  const nasal = b.match(/[nm]$/)?.[0];
  if (nasal) return `ends in -${nasal}`;
  if (/(.)\1$/.test(b) || /(ia|ʉa|ua)$/.test(b)) return "ends in a long vowel";
  if (/[aeiouɛɔəʉ]i$/.test(b)) return "ends in -y (written i)";
  if (/[aeiouɛɔəʉ]o$/.test(b)) return "ends in -w (written o)";
  return "ends in a long vowel";
}

const TONE_TOPIC: Record<string, ToneConceptQ["topic"]> = { mark: "marks", livedead: "livedead", rule: "rules", listen: "tones" };

/** The questions of one lesson attempt. Pure: same (lesson, attempt) → same questions. */
export function lessonQuestions(lessonId: string, attempt: number): Question[] {
  const lesson = findLesson(lessonId);
  if (!lesson) return [];
  const rand = seeded(hash(`${lessonId}#${attempt}`));
  const items = unitItems(lesson.unitId).filter((i) => lesson.itemKeys.includes(i.key));
  const qs: Question[] = [];

  const kindOfUnit = UNITS.find((u) => u.id === lesson.unitId)?.kind;
  if (kindOfUnit === "lookalike") return lookalikeLesson(lesson, items as Extract<Item, { kind: "lookalike" }>[], rand, lessonId);
  if (kindOfUnit === "particles") return particleLesson(lesson, items as Extract<Item, { kind: "word" }>[], rand, lessonId);
  if (items.length && items[0].kind === "word") return wordLesson(lesson, items as Extract<Item, { kind: "word" }>[], rand, lessonId);
  if (items.length && items[0].kind.startsWith("type")) return typeLesson(lesson, items, rand, lessonId);
  if (items.length && items[0].kind === "read") return readLesson(lesson, items as Extract<Item, { kind: "read" }>[], rand, lessonId);
  const tonal = items.length > 0 && !["consonant", "vowel"].includes(items[0].kind);
  if (tonal) {
    const lessons = unitLessons(lesson.unitId).filter((l) => l.kind === "lesson");
    // The rule drills give the class and syllable type as a hint in the first
    // half of the lessons, and none in the second half or the check: the build
    // plan's milestone is predicting the tone of a word unaided.
    const hints = lesson.kind === "lesson" && lesson.index <= Math.ceil(lessons.length / 2);
    const unitKind = UNITS.find((u) => u.id === lesson.unitId)?.kind;
    const card: ConceptQ[] = (lesson.kind === "check" || lesson.index === 1) && unitKind && TONE_TOPIC[unitKind] ? [toneConcept(lessonId, TONE_TOPIC[unitKind])] : [];
    if (lesson.kind === "check") {
      qs.push(...card);
      const pool = shuffle(items, rand);
      for (let k = 0; qs.length < 6 + card.length && k < 24; k++) {
        const it = pool[k % pool.length];
        const options = toneQuestions(it, `${lessonId}.${it.key}.${k}`, rand, false);
        qs.push(options[k % options.length]);
      }
      return qs;
    }
    for (const it of items) qs.push(...toneQuestions(it, `${lessonId}.${it.key}`, rand, hints));
    return [...card, ...shuffle(qs, rand)];
  }

  // Consonant units open with the class card, in the test-out and in lesson
  // 1: a learner may start at either, and both ask which class a letter is.
  const opening = lesson.kind === "check" || lesson.index === 1;
  const concept: ConceptQ[] = !opening ? []
    : items.every((i) => i.kind === "consonant") ? [classConcept(lessonId), endingsConcept(lessonId)]
    : items.every((i) => i.kind === "vowel") ? [vowelConcept(lessonId)] : [];

  if (lesson.kind === "check") {
    qs.push(...concept);
    // Six across the whole unit, to see whether it can be skipped.
    for (const it of shuffle(items.filter((i) => i.kind !== "consonant" || !isRareLetter(i.c.letter)), rand).slice(0, 6)) {
      if (it.kind === "vowel") qs.push(vowelQuestion(it.v, `${lessonId}.${it.key}`, rand));
      else if (it.kind === "consonant") qs.push(...consonantQuestions(it.c, `${lessonId}.${it.key}`, rand, [shuffle(["name", "class", "sound"], rand)[0]]));
    }
    return qs;
  }

  for (const it of items) {
    if (it.kind === "vowel") {
      qs.push(vowelQuestion(it.v, `${lessonId}.${it.key}`, rand));
    } else if (it.kind === "consonant") {
      const extra = shuffle(["class", "sound", ...(it.c.finals.length ? ["final"] : [])], rand)[0];
      qs.push(...consonantQuestions(it.c, `${lessonId}.${it.key}`, rand, isRareLetter(it.c.letter) ? ["name"] : ["name", extra]));
    }
  }
  if (items.every((i) => i.kind === "consonant")) {
    const cs = items.map((i) => (i as { c: Consonant }).c);
    qs.push({
      id: `${lessonId}.match`, kind: "match", itemKeys: cs.map((c) => c.letter), ask: "Match each letter to its keyword's meaning",
      pairs: cs.map((c) => ({ id: c.letter, left: c.letter, right: c.meaning })),
      order: shuffle(cs.map((c) => c.letter), rand),
    });
  }
  // New letters are introduced first, with their recording, then asked about.
  const intros = items.map((i) => introFor(i, lessonId)).filter((x): x is IntroQ => x !== null);
  // Interleave so the same letter does not come twice in a row, then a "hear it" round to finish.
  const mcs = shuffle(qs.filter((q) => q.kind === "mc"), rand);
  const match = qs.filter((q) => q.kind === "match");
  const hear = items.filter((i) => i.kind === "consonant").slice(0, 2)
    .flatMap((i) => consonantQuestions((i as { c: Consonant }).c, `${lessonId}.${i.key}`, rand, ["hear"]));
  // One letter to type from its name (owner, 2026-12-11).
  const typeOne = shuffle(items.filter((i): i is Extract<Item, { kind: "consonant" }> => i.kind === "consonant" && !i.c.obsolete && !isRareLetter(i.c.letter)), rand)
    .slice(0, 1).map((i) => typeLetterQ(i.c, `${lessonId}.${i.key}`));
  return [...concept, ...intros, ...mcs, ...match, ...hear, ...typeOne];
}

function wordLesson(lesson: LessonDef, items: Extract<Item, { kind: "word" }>[], rand: () => number, lessonId: string): Question[] {
  const unitWords = (unitItems(lesson.unitId) as Extract<Item, { kind: "word" }>[]).map((i) => i.w);
  if (lesson.kind === "check") {
    return shuffle(items, rand).slice(0, 6).map((it, k) =>
      wordQuestions(it.w, unitWords, `${lessonId}.${it.key}`, rand, [k % 2 && AUDIO[it.w.thai] ? "hear" : "meaning"])[0]);
  }
  // Words met so far: this unit's lessons up to this one, plus the first batch.
  const upTo = unitLessons(lesson.unitId).filter((l) => l.kind === "lesson" && l.index <= lesson.index).flatMap((l) => l.itemKeys);
  const known = new Set([...BATCH_ONE, ...upTo.map((k) => k.slice(2))]);
  const intros = items.map((i) => introFor(i, lessonId)).filter((x): x is IntroQ => x !== null);
  const mcs = shuffle(items.flatMap((it) => wordQuestions(it.w, unitWords, `${lessonId}.${it.key}`, rand, ["meaning", "hear"])), rand);
  const match: MatchQ = {
    id: `${lessonId}.match`, kind: "match", itemKeys: items.map((i) => i.key), ask: "Match each word to its meaning",
    pairs: items.map((i) => ({ id: i.key, left: i.w.thai, right: i.w.english })), order: shuffle(items.map((i) => i.key), rand),
  };
  const tiles = sentenceTiles(items.map((i) => i.w), known, `${lessonId}.s`, rand);
  // One word of this lesson to type from memory, the shortest (owner, 2026-12-11).
  const short = [...items].sort((a, b) => [...a.w.thai].length - [...b.w.thai].length || a.w.thai.localeCompare(b.w.thai))[0];
  return [...intros, ...mcs, match, typeWordQ(short.w, `${lessonId}.${short.key}`, false), ...(tiles ? [tiles] : [])];
}

// ----------------------------------------------------------------- reading
const TONE_MARKS: Record<string, string> = { mid: "", low: "\u0300", falling: "\u0302", high: "\u0301", rising: "\u030c" };
const VOWEL_LETTER = /[aeiouɛɔəʉ]/;

/** A Paiboon syllable with its tone mark replaced (on the first vowel letter, as Paiboon places it). */
export function withTone(syl: string, tone: string): string {
  const bare = syl.normalize("NFD").replace(/[\u0300\u0301\u0302\u030c]/g, "");
  const i = bare.search(VOWEL_LETTER);
  return i < 0 ? syl : (bare.slice(0, i + 1) + TONE_MARKS[tone] + bare.slice(i + 1)).normalize("NFC");
}
const toneOf = (syl: string) => {
  const n = syl.normalize("NFD");
  return n.includes("\u0300") ? "low" : n.includes("\u0302") ? "falling" : n.includes("\u0301") ? "high" : n.includes("\u030c") ? "rising" : "mid";
};
/** The same syllable with its simple vowel's length flipped (a <-> aa), or null for a diphthong. */
export function flipLength(syl: string): string | null {
  const tone = toneOf(syl);
  const bare = syl.normalize("NFD").replace(/[\u0300\u0301\u0302\u030c]/g, "");
  const m = bare.match(/[aeiouɛɔəʉ]+/);
  if (!m) return null;
  const run = m[0];
  let next: string;
  if (run.length === 2 && run[0] === run[1]) next = run[0];
  else if (run.length === 1) next = run + run;
  else return null; // ia, ʉa, ua, ai, ao...: not a simple length pair
  return withTone(bare.slice(0, m.index) + next + bare.slice(m.index! + run.length), tone);
}

/** Three wrong readings of a verified Paiboon: other tones, and a flipped vowel length. */
export function readingDistractors(paiboon: string, rand: () => number): string[] {
  const syls = paiboon.split("-");
  const out = new Set<string>();
  const variants: string[] = [];
  syls.forEach((s, k) => {
    for (const t of TONE_IDS) if (t !== toneOf(s)) variants.push([...syls.slice(0, k), withTone(s, t), ...syls.slice(k + 1)].join("-"));
    const f = flipLength(s);
    if (f) variants.push([...syls.slice(0, k), f, ...syls.slice(k + 1)].join("-"));
  });
  const lengths = variants.filter((v) => v.normalize("NFD").replace(/\p{M}/gu, "") !== paiboon.normalize("NFD").replace(/\p{M}/gu, ""));
  for (const v of [...shuffle(lengths, rand).slice(0, 1), ...shuffle(variants, rand)]) {
    if (out.size === 3) break;
    if (v.normalize("NFC") !== paiboon.normalize("NFC")) out.add(v.normalize("NFC"));
  }
  return [...out];
}

function readLesson(lesson: LessonDef, items: Extract<Item, { kind: "read" }>[], rand: () => number, lessonId: string): Question[] {
  const pick = lesson.kind === "check" ? shuffle(items, rand).slice(0, 6) : items;
  const qs: Question[] = pick.map((it) => {
    const w = it.w;
    const rule = w.syllables.length === 1 ? EXAMPLES.find((e) => e.thai === w.thai) : undefined;
    return {
      id: `${lessonId}.${it.key}.read`, kind: "mc", itemKey: it.key, ask: "How do you read this?",
      // No sound before the answer: reading is the point. You hear it after.
      prompt: { text: w.thai, lang: "th", big: w.thai.length <= 6 },
      options: shuffle([w.paiboon, ...readingDistractors(w.paiboon, rand)], rand).map((p) => ({ id: p, label: p })),
      answerId: w.paiboon, afterAudio: AUDIO[w.thai] ?? null,
      explain: `${w.thai} is ${w.paiboon}, "${w.english}"${rule ? `. ${ruleExplanation(rule as ToneExample)}` : ""}`,
    };
  });
  const card: ConceptQ[] = lesson.kind === "check" || lesson.index === 1 ? [toneConcept(lessonId, "read")] : [];
  return [...card, ...shuffle(qs, rand)];
}

// ------------------------------------------------------------------ typing
const TYPE_WORDS = 40;
const TYPE_SENTENCES = 20;

/** The spelling track's items, or null for any other unit. */
function typingItems(unitId: string): Item[] | null {
  const kind = UNITS.find((u) => u.id === unitId)?.kind;
  if (kind === "typeLetter") return CONSONANTS.filter((c) => !c.obsolete && !isRareLetter(c.letter)).map((c) => ({ key: `k:${c.letter}`, kind: "typeLetter" as const, c }));
  if (kind === "typeWord") {
    // The first batch, which every word unit starts with: short words first.
    return WORDS.slice(0, 100).filter((w) => w.syllables.length <= 2).slice(0, TYPE_WORDS)
      .map((w) => ({ key: `kw:${w.thai}`, kind: "typeWord" as const, w }));
  }
  if (kind === "typeSentence") {
    const first = new Set(WORDS.slice(0, 100).map((w) => w.thai));
    return SENTENCES.filter((x) => x.words.every((w) => first.has(w)))
      .sort((a, b) => [...a.thai].length - [...b.thai].length || a.thai.localeCompare(b.thai)).slice(0, TYPE_SENTENCES)
      .map((x) => ({ key: `ks:${x.thai}`, kind: "typeSentence" as const, s: x }));
  }
  return null;
}

/** Type a letter from its name, which you see and hear. Missed, it becomes a letter mistake (and card). */
function typeLetterQ(c: Consonant, qid: string): TypeQ {
  return {
    id: `${qid}.type`, kind: "type", itemKey: c.letter, ask: "Type the letter", name: true,
    paiboon: c.name_paiboon, english: c.meaning, audio: AUDIO[c.name] ?? null, answer: c.letter,
    explain: `${c.letter} is ${c.name_paiboon}, "${c.meaning}"`,
  };
}

/** Type a word: copy it (`show`), or from its sound and meaning. */
function typeWordQ(w: SeedWord, qid: string, copy: boolean): TypeQ {
  return {
    id: `${qid}.${copy ? "copy" : "type"}`, kind: "type", itemKey: `w:${w.thai}`, ask: copy ? "Copy the word" : "Type the word",
    ...(copy ? { show: w.thai } : {}), english: w.english, paiboon: w.paiboon, audio: AUDIO[w.thai] ?? null, answer: w.thai,
    explain: `${w.thai} (${w.paiboon}), "${w.english}"`,
  };
}

function typeSentenceQ(x: SentenceRow, qid: string, copy: boolean): TypeQ {
  return {
    id: `${qid}.${copy ? "copy" : "type"}`, kind: "type", itemKey: `s:${x.thai}`, ask: copy ? "Copy the sentence" : "Type the sentence",
    ...(copy ? { show: x.thai } : {}), english: x.english, paiboon: x.paiboon, audio: SPOKEN[`${x.speaker}:${x.thai}`] ?? null,
    answer: x.thai, explain: `${x.thai}, "${x.english}"`,
  };
}

/**
 * A spelling lesson. Letters: each typed from its name, then two letters'
 * keywords as words. Words and sentences: each copied first, then typed from
 * its sound and meaning, in a new order. A test-out asks six from memory.
 */
function typeLesson(lesson: LessonDef, items: Item[], rand: () => number, lessonId: string): Question[] {
  const recall = (it: Item, qid: string): TypeQ | null =>
    it.kind === "typeLetter" ? typeLetterQ(it.c, qid)
    : it.kind === "typeWord" ? typeWordQ(it.w, qid, false)
    : it.kind === "typeSentence" ? typeSentenceQ(it.s, qid, false) : null;
  const ok = (q: TypeQ | null): q is TypeQ => q !== null;
  if (lesson.kind === "check") return shuffle(items, rand).slice(0, 6).map((it) => recall(it, `${lessonId}.${it.key}`)).filter(ok);
  if (items[0].kind === "typeLetter") {
    const letters = items as Extract<Item, { kind: "typeLetter" }>[];
    const keywords = shuffle(letters, rand).map((it) => {
      const e = EXAMPLES.find((x) => x.source === "letter keyword" && x.thai === it.c.keyword);
      return e ? { it, e } : null;
    }).filter((x) => x !== null).slice(0, 2).map(({ it, e }) => ({
      id: `${lessonId}.${it.key}.keyword`, kind: "type" as const, itemKey: it.c.letter, ask: "Type the word",
      english: it.c.meaning, paiboon: e.paiboon, audio: AUDIO[e.thai] ?? null, answer: e.thai,
      explain: `${e.thai} (${e.paiboon}), "${it.c.meaning}", the keyword of ${it.c.letter}`,
    }));
    return [...shuffle(letters.map((it) => typeLetterQ(it.c, `${lessonId}.${it.key}`)), rand), ...keywords];
  }
  const copies = items.map((it) =>
    it.kind === "typeWord" ? typeWordQ(it.w, `${lessonId}.${it.key}`, true)
    : it.kind === "typeSentence" ? typeSentenceQ(it.s, `${lessonId}.${it.key}`, true) : null).filter(ok);
  return [...copies, ...shuffle(items, rand).map((it) => recall(it, `${lessonId}.${it.key}`)).filter(ok)];
}

// ------------------------------------------------------- extras: lookalikes, particles
function extraItems(unitId: string): Item[] | null {
  const kind = UNITS.find((u) => u.id === unitId)?.kind;
  if (kind === "lookalike") return LOOK_PAIRS.map((p) => ({ key: `lk:${p.a}${p.b}`, kind: "lookalike" as const, a: consonant(p.a), b: consonant(p.b) }));
  // The particles are the seed words glossed as particles: chosen by the word list, not typed here.
  if (kind === "particles") return WORDS.filter((w) => /particle/.test(w.english)).map((w) => ({ key: `w:${w.thai}`, kind: "word" as const, w }));
  return null;
}

const nameOpt = (x: Consonant): Opt => ({ id: x.letter, label: `${x.name_paiboon} · ${x.meaning}`, audio: AUDIO[x.name] ?? null });

/**
 * A lookalike lesson: each pair side by side, then for each pair one letter
 * picked by ear and the other named, against the pair and one more lookalike.
 */
function lookalikeLesson(lesson: LessonDef, items: Extract<Item, { kind: "lookalike" }>[], rand: () => number, lessonId: string): Question[] {
  const group = (it: Extract<Item, { kind: "lookalike" }>) => {
    const more = [...lookalikesOf(it.a.letter), ...lookalikesOf(it.b.letter)].filter((l) => l !== it.a.letter && l !== it.b.letter);
    const third = shuffle([...new Set(more)], rand).slice(0, 1).map(consonant);
    // A pair with no third lookalike still gets three options: one more letter of the same kind (rare or everyday).
    const rareOk = isRareLetter(it.a.letter) || isRareLetter(it.b.letter);
    const fill = third.length ? [] : pickOthers(CONSONANTS.filter((x) => !x.obsolete && x !== it.a && x !== it.b && (rareOk || !isRareLetter(x.letter))), it.a, (x) => x.letter, 1, rand);
    return [it.a, it.b, ...third, ...fill];
  };
  const both = (x: Consonant, y: Consonant) => `${x.letter} is ${x.name_paiboon}, "${x.meaning}"; ${y.letter} is ${y.name_paiboon}, "${y.meaning}"`;
  const questions = (it: Extract<Item, { kind: "lookalike" }>): MCQ[] => {
    const [x, y] = rand() < 0.5 ? [it.a, it.b] : [it.b, it.a];
    const g = group(it);
    const audio = AUDIO[x.name] ?? null;
    return [
      {
        id: `${lessonId}.${it.key}.${x.letter}.look`, kind: "mc", itemKey: x.letter, ask: audio ? "Which letter do you hear?" : "Which letter is this name?",
        prompt: { text: audio ? undefined : x.name_paiboon, audio },
        options: shuffle(g, rand).map((c) => ({ id: c.letter, label: c.letter, lang: "th" as const })),
        answerId: x.letter, explain: both(x, y),
      },
      {
        id: `${lessonId}.${it.key}.${y.letter}.lookname`, kind: "mc", itemKey: y.letter, ask: "Which name is this letter?",
        prompt: { text: y.letter, lang: "th", big: true }, options: shuffle(g, rand).map(nameOpt),
        answerId: y.letter, explain: both(y, x), afterAudio: AUDIO[y.name] ?? null,
      },
    ];
  };
  if (lesson.kind === "check") {
    return shuffle(items, rand).slice(0, 6).map((it, k) => questions(it)[k % 2]);
  }
  const cards: PairQ[] = items.map((it) => ({
    id: `${lessonId}.${it.key}.pair`, kind: "pair", itemKey: it.key,
    letters: [it.a, it.b].map((c) => ({ letter: c.letter, name: c.name, paiboon: c.name_paiboon, meaning: c.meaning, audio: AUDIO[c.name] ?? null })),
  }));
  return [...cards, ...shuffle(items.flatMap(questions), rand)];
}

const CAST = characters.characters as { id: string; english: string; gender: string }[];

/**
 * The particles card and its drills. Which particle ends a sentence is read
 * from verified sentences: the speaker's gender and whether it asks.
 */
export function particlesConcept(lessonId: string, items: Extract<Item, { kind: "word" }>[]): ParticlesConceptQ {
  const polite = items.filter((i) => /^polite particle/.test(i.w.english)).map((i) => i.w.thai);
  const who = (id: string) => CAST.find((c) => c.id === id)!;
  const pick = (test: (x: SentenceRow) => boolean) => SENTENCES.find((x) => test(x) && SPOKEN[`${x.speaker}:${x.thai}`]);
  const ex = [
    ...polite.flatMap((p) => [pick((x) => x.tokens.at(-1) === p && !x.english.endsWith("?")), pick((x) => x.tokens.at(-1) === p && x.english.endsWith("?"))]),
    ...items.filter((i) => !polite.includes(i.w.thai)).map((i) => pick((x) => x.tokens.includes(i.w.thai))),
  ].filter((x): x is SentenceRow => Boolean(x));
  return {
    id: `${lessonId}.concept.particles`, kind: "concept", topic: "particles", itemKey: "concept:particles",
    particles: items.map((i) => ({ thai: i.w.thai, paiboon: i.w.paiboon, english: i.w.english, tone: i.w.syllables[0]?.tone ?? "", audio: AUDIO[i.w.thai] ?? null })),
    examples: [...new Map(ex.map((x) => [x.thai, x])).values()].map((x) => ({
      thai: x.thai, english: x.english, speaker: who(x.speaker).english, gender: who(x.speaker).gender,
      particle: x.tokens.find((t) => items.some((i) => i.w.thai === t)) ?? "", audio: SPOKEN[`${x.speaker}:${x.thai}`] ?? null,
    })),
  };
}

function particleLesson(lesson: LessonDef, items: Extract<Item, { kind: "word" }>[], rand: () => number, lessonId: string): Question[] {
  const polite = items.filter((i) => /^polite particle/.test(i.w.english)).map((i) => i.w);
  const gloss = (t: string) => polite.find((w) => w.thai === t)!;
  const who = (id: string) => CAST.find((c) => c.id === id)!;
  const ending = (p: string) => SENTENCES.filter((x) => x.tokens.length >= 2 && x.tokens.at(-1) === p);
  // Fill in the ending: balanced across the particles, so guessing one always fails.
  const fills = (n: number): MCQ[] => {
    const per = Math.ceil(n / polite.length);
    return shuffle(polite.flatMap((p) => shuffle(ending(p.thai), rand).slice(0, per)), rand).slice(0, n).map((x) => {
      const p = x.tokens.at(-1)!;
      const w = who(x.speaker);
      return {
        id: `${lessonId}.w:${p}.${x.thai}.fill`, kind: "mc" as const, itemKey: `w:${p}`, ask: "Which word ends it?",
        prompt: { text: `${x.tokens.slice(0, -1).join("")} …`, lang: "th" as const, hint: `${w.english} (${w.gender}): “${x.english}”` },
        options: polite.map((o) => ({ id: o.thai, label: o.thai, lang: "th" as const, audio: AUDIO[o.thai] ?? null })),
        answerId: p, afterAudio: SPOKEN[`${x.speaker}:${x.thai}`] ?? null,
        explain: `${w.english} is ${w.gender}, and it ${x.english.endsWith("?") ? "asks" : "says"}: ${p} (${gloss(p).paiboon}), ${gloss(p).english}`,
      };
    });
  };
  const card = particlesConcept(lessonId, items);
  if (lesson.kind === "check") return [card, ...fills(6)];
  // Hear the female pair apart: the same syllable, one tone mark different.
  const female = polite.filter((w) => /female/.test(w.english) && AUDIO[w.thai]);
  const hears: MCQ[] = shuffle(female, rand).map((w) => ({
    id: `${lessonId}.w:${w.thai}.hear`, kind: "mc", itemKey: `w:${w.thai}`, ask: "Which do you hear?",
    prompt: { audio: AUDIO[w.thai] }, options: female.map((o) => ({ id: o.thai, label: o.thai, lang: "th" as const })),
    answerId: w.thai, explain: `${w.thai} is ${w.paiboon}, ${w.syllables[0]?.tone} tone: ${w.english}`,
  }));
  return [card, ...hears, ...fills(6)];
}

export type Answer = { qid: string; chosen?: string; wrongKeys?: string[]; order?: string[] };

export const PASS = 0.75;

/** Grade on the server from regenerated questions. Returns the score and the items missed. */
export function gradeLesson(lessonId: string, attempt: number, answers: Answer[]) {
  const qs = lessonQuestions(lessonId, attempt);
  if (!qs.length) throw new Error(`no lesson ${lessonId}`);
  const byId = new Map(answers.map((a) => [a.qid, a]));
  let right = 0;
  const missed = new Set<string>();
  // Each wrong answer, with the question it answered: the mistake log reads its kind from the question.
  const wrong_: { q: MCQ | MatchQ | TilesQ | TypeQ; itemKey: string; chosen?: string }[] = [];
  const graded = qs.filter((q): q is MCQ | MatchQ | TilesQ | TypeQ => q.kind === "mc" || q.kind === "match" || q.kind === "tiles" || q.kind === "type");
  for (const q of graded) {
    const a = byId.get(q.id);
    if (q.kind === "mc") {
      if (a?.chosen === q.answerId) right++;
      else {
        missed.add(q.itemKey);
        wrong_.push({ q, itemKey: q.itemKey, chosen: a?.chosen });
      }
    } else if (q.kind === "type") {
      if (typedRight(a?.chosen ?? "", q.answer)) right++;
      else {
        // A letter missed becomes a letter card; words and sentences are logged, as in their lessons.
        if (!q.itemKey.includes(":")) missed.add(q.itemKey);
        wrong_.push({ q, itemKey: q.itemKey, chosen: a?.chosen });
      }
    } else if (q.kind === "tiles") {
      // Whitespace is not a word: the order of the tiles is the answer.
      const built = (a?.order ?? []).join("").replace(/\s+/g, "");
      if (built && built === q.answer.join("").replace(/\s+/g, "")) right++;
      else wrong_.push({ q, itemKey: q.itemKey, chosen: (a?.order ?? []).join(" ") });
    } else if (q.kind === "match") {
      // Only keys that belong to this question count; anything else is ignored.
      const wrongKeys = (a?.wrongKeys ?? []).filter((k) => q.itemKeys.includes(k));
      if (a && wrongKeys.length === 0) right++;
      wrongKeys.forEach((k) => missed.add(k));
      if (!a) q.itemKeys.forEach((k) => missed.add(k));
      for (const k of a ? wrongKeys : q.itemKeys) wrong_.push({ q, itemKey: k });
    }
  }
  const lesson = findLesson(lessonId)!;
  const threshold = lesson.kind === "check" ? 5 / 6 : PASS;
  return { total: graded.length, right, passed: right / graded.length >= threshold - 1e-9, missed: [...missed], wrong: wrong_ };
}

function hash(s: string): number {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619);
  return h >>> 0;
}


/** The question a letter card asks in the daily review, seeded so a refresh asks the same. */
export function letterReviewQuestion(key: string, seed: number): MCQ | null {
  const rand = seeded(seed);
  const c = CONSONANTS.find((x) => x.letter === key);
  if (c) return consonantQuestions(c, `card.${key}`, rand, ["name"])[0];
  const v = VOWELS.find((x) => vowelKey(x) === key);
  if (v) return vowelQuestion(v, `card.${key}`, rand);
  const it = ALL_ITEMS().find((i) => i.key === key);
  if (!it) return null;
  const qs = toneQuestions(it, `card.${key}`, rand, false);
  return qs.length ? qs[Math.floor(rand() * qs.length)] : null;
}

/** Letters, vowels and tone items: what the letters table holds. Words live in the words table. */
export const ALL_ITEMS = (): Item[] => UNITS.filter((u) => !u.track && u.kind !== "read" && u.kind !== "lookalike").flatMap((u) => unitItems(u.id));
