import { and, eq } from "drizzle-orm";
import { mistakes } from "@/db/schema";
import type { db } from "@/lib/db";
import { lengthPartner, type MCQ, unitItems } from "@/lib/lessons";

// What kind of mistake a wrong answer was, read from the QUESTION that was
// asked (its type and the item it was about), never guessed from the answer
// text. The build plan names tone, vowel length and wrong word. A typed
// answer (2026-12-11) is logged under its item's own category, kind
// "spelling (typed)": a letter under consonants, a word under words.

export const CATEGORIES = ["tones", "vowels", "consonants", "words", "sentences"] as const;
export type Category = (typeof CATEGORIES)[number];
export type Classified = { category: Category; kind: string };

// Computed on first use, never at module load: nothing here may run while
// the lesson engine is still initialising.
let vowelKeys: Set<string> | null = null;
const isVowelKey = (k: string) => (vowelKeys ??= new Set(["u5", "u6"].flatMap((u) => unitItems(u).map((i) => i.key)))).has(k);

/** A lesson or letter-card question answered wrongly. */
export function classifyQuestion(q: MCQ, chosen: string | undefined): Classified {
  const suffix = q.id.split(".").pop();
  if (isVowelKey(q.itemKey)) {
    const it = ["u5", "u6"].flatMap((u) => unitItems(u)).find((i) => i.key === q.itemKey);
    const partner = it && it.kind === "vowel" ? lengthPartner(it.v) : undefined;
    const partnerKey = partner ? `v:${partner.forms[0]}:${partner.length}` : null;
    return { category: "vowels", kind: chosen && chosen === partnerKey ? "vowel length" : "vowel sound" };
  }
  if (q.itemKey.startsWith("m:")) return { category: "tones", kind: "tone mark" };
  if (q.itemKey.startsWith("ld:")) return { category: "tones", kind: "live or dead" };
  if (q.itemKey.startsWith("tr:")) return { category: "tones", kind: "tone rule" };
  if (q.itemKey.startsWith("tl:")) return { category: "tones", kind: "tone listening" };
  const kind = { name: "letter name", hear: "letter by ear", class: "consonant class", sound: "start sound", final: "end sound", look: "lookalike by ear", lookname: "lookalike name" }[suffix ?? ""];
  return { category: "consonants", kind: kind ?? "letter" };
}

/** A sentence exercise answered wrongly. Tiles: the right tiles in the wrong order is word order. */
export function classifySentence(type: "translate" | "tiles" | "listen", tokens: string[], given: string | string[]): Classified {
  if (type === "listen") return { category: "sentences", kind: "listening" };
  if (type === "translate") return { category: "sentences", kind: "sentence meaning" };
  const g = Array.isArray(given) ? given : [given];
  const same = [...g].sort().join("\u0000") === [...tokens].sort().join("\u0000");
  return { category: "sentences", kind: same ? "word order" : "wrong word" };
}

type Tx = Pick<ReturnType<typeof db>, "insert" | "update">;

export function recordMistake(
  tx: Tx,
  m: { at: Date; source: "review" | "lesson" | "practice"; itemType: "word" | "letter" | "sentence"; itemKey: string; expected?: string | null; given?: string | null } & Classified,
) {
  tx.insert(mistakes).values({ ...m, expected: m.expected?.slice(0, 200) ?? null, given: m.given?.slice(0, 200) ?? null }).run();
}

/** Answered right in practice: that item's open mistakes are dealt with. */
export function clearMistakes(tx: Tx, itemType: "word" | "letter" | "sentence", itemKey: string) {
  tx.update(mistakes).set({ cleared: true }).where(and(eq(mistakes.itemType, itemType), eq(mistakes.itemKey, itemKey), eq(mistakes.cleared, false))).run();
}
