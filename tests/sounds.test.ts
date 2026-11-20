import { describe, expect, test } from "vitest";
import script from "../content/script.json";
import { endExample, FINAL_SOUNDS, finalReason, lessonQuestions, startExample, unitLessons } from "@/lib/lessons";

// "What does it mean by the end of syllable? For บ ใบไม้, how come the end
// is P?" (owner, 2026-11-20). The reason after the question now shows the
// letter's start and end sound in verified words.

const C = (l: string) => script.consonants.find((c) => c.letter === l)!;
const bare = (p: string) => p.normalize("NFD").replace(/\p{M}/gu, "");

describe("start and end sounds", () => {
  test("8 ending sounds, read from the letter table", () => {
    expect([...FINAL_SOUNDS].sort()).toEqual(["k", "m", "n", "ng", "p", "t", "w", "y"]);
  });

  test("บ: b- at the start, -p at the end, each in a real word", () => {
    const r = finalReason(C("บ"));
    expect(r).toMatch(/^บ starts a syllable as b- \(\S+ b\S*\) but ends one as -p \(\S+ \S+p\)\./);
  });

  test("every end example really ends in its letter and sounds its final (Paiboon writes -y as i, -w as o)", () => {
    let found = 0;
    for (const c of script.consonants.filter((x) => !x.obsolete && x.finals.length)) {
      const e = endExample(c);
      if (!e) continue;
      found++;
      expect(e.thai.endsWith(c.letter)).toBe(true);
      const spelt = ({ y: "i", w: "o" } as Record<string, string>)[c.finals[0]] ?? c.finals[0];
      expect(bare(e.paiboon).split("-").pop()!.endsWith(spelt)).toBe(true);
    }
    expect(found).toBeGreaterThan(10); // positive control: the check had examples to look at
  });

  test("every start example begins with its letter and its sound", () => {
    for (const c of script.consonants.filter((x) => !x.obsolete && x.initial)) {
      const s = startExample(c)!;
      expect(s).toBeTruthy();
      expect(bare(s.paiboon).startsWith(c.initial)).toBe(true);
    }
  });

  test("control: a letter that sounds the same at both ends says 'and', not 'but'", () => {
    expect(finalReason(C("น"))).toContain("and ends one as -n");
    expect(finalReason(C("ร"))).toContain("but ends one as -n");
  });

  test("the end-sound question says why letters change, before you answer", () => {
    const qs = ["u1", "u2", "u3", "u4"].flatMap((u) => unitLessons(u).flatMap((l) => [0, 1, 2, 3].flatMap((a) => lessonQuestions(l.id, a))));
    const finals = qs.filter((q) => q.kind === "mc" && q.id.endsWith(".final"));
    expect(finals.length).toBeGreaterThan(0);
    for (const q of finals) if (q.kind === "mc") expect(q.prompt.hint).toBe("Thai syllables end in only 8 sounds, so many letters change there");
  });
});
