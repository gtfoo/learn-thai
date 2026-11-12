# Phase 2: generated sentences and exercises (learn-thai)

(The Phase 1 plan is kept in the repo at `docs/phase-1-plan.md`.)

## Context

Phase 1 is built and live: 100 Wiktionary-verified words, FSRS reviews on
`/`, a read-only `/words`. Still waiting on the owner: word audio (the
ElevenLabs key, plus approval of the write-only upload key) and a first real
session. Phase 2 of the build plan ends in **a Duolingo-style lesson built
only from your words**.

**Flag, owner's call:** the build plan's own risk table says *no new
feature until you have used the last one for a week*. This plan can be
approved now and built later.

Decisions made:
- **Cast (owner):** four everyday speakers.
  - Somchai สมชาย, male, a friend.
  - Malee มาลี, female, a coworker.
  - Pa Noi ป้าน้อย, female, an older market vendor.
  - Khun Wit คุณวิทย์, male, a taxi driver.

  Names are speaker labels only, never inside a sentence.
- **Pace (owner):** 5 new sentences a day, on top of 10 new words.

Feasibility, measured read-only against the seed list: nine natural
sentences (ห้องน้ำอยู่ที่ไหนครับ, คุณชอบกาแฟไหมคะ, ผมอยากดื่มน้ำเย็น…) segment
cleanly with the seed list as `custom_dict`. Their romanisation then
assembles from already-verified words. Out-of-list words (ไหน, ผัด, จาน) are
rejected, as they should be.

**The central rule this makes possible:** every token of a sentence must be
a word in `words.enriched.json`. Sentence romanisation is then never
generated, only assembled from Wiktionary-verified words. A sentence that
needs a new word adds that word through the word pipeline first (enrich
plus Wiktionary), and only then the sentence.

**What no check here can catch:** naturalness. The validator checks
vocabulary and register mechanically; it cannot tell whether a Thai person
would say the sentence. The owner is the learner and cannot judge that
either. Mitigation: short textbook-pattern sentences, and the build plan's
own guard, a Thai speaker skimming each ~200-sentence batch. Flagged, not
solved.

## Steps — one session each

### 1. Characters and the validator (laptop)
- `content/characters.json`: id, Thai name, English name, gender, role,
  particle (ครับ, or ค่ะ / คะ for questions), pronoun (ผม / ฉัน),
  `voice: null` until audio.
- `pipeline/validate.py`: `content/batches/*.json` (`{thai, english,
  speaker}`) → `content/sentences.json` + `content/sentences-rejected.json`
  with reasons. Exits 1 on any rejection. A sentence is rejected for:
  - a token not in the word list (segmenting against our own list, never
    the default dictionary);
  - a particle or pronoun that does not match the speaker's gender: ผม or
    ครับ from a female speaker, ฉัน, ค่ะ or คะ from a male one;
  - fewer than 3 or more than 8 tokens;
  - a duplicate;
  - a question form with ไหม plus a statement particle ค่ะ (female questions
    take คะ).
- Accepted sentences store their tokens, the assembled Paiboon+, the
  distinct word list and the speaker.
- pytest, including a control: a sentence with one unknown word and one
  wrong particle must be rejected for both reasons.

### 2. First batch (Claude Code writes, validator gates)
- About 40 sentences in `content/batches/001.json`, spread across the cast
  and the seed groups: ordering food, asking prices, directions, polite
  phrases. Each uses words only from the list.
- Run the validator, then fix or drop rejects. The owner skims the accepted
  list, ideally with a Thai speaker.

### 3. Schema and import
- Migration: a `sentences` table (`thai` unique, english, speaker, tokens
  JSON, paiboon, word_thai JSON, audio_file, batch, timestamps). Cards gain
  `item_type 'sentence'`, a text enum with no SQL constraint, so no data
  change.
- `src/lib/content.ts` gains `importSentences()`, the same contract as
  words: upsert by `thai`, content fields only, never learning state, never
  delete. One card per sentence.
- Tests: idempotent; leaves a reviewed sentence's card untouched (with the
  same control as words); rejects a sentence whose words are missing from
  the database.

### 4. Exercises (auto-graded, computed at review time)
- No `exercises` table. Distractors are drawn at review time from other
  sentences and words, so nothing goes stale. This departs from the plan's
  data model, deliberately.
- **Translate (multiple choice):** Thai sentence → pick its English from 4.
- **Word tiles:** English shown, then build the Thai from shuffled tiles of
  its tokens, plus 1–2 distractor words.
- **Listen and pick:** only when the sentence has audio, so it is
  hidden until audio exists.
- Grading: correct → Good, wrong → Again, through the existing `grade()`,
  so each answer is one transaction with its review log. The speaker label
  and the wrong answer chosen are kept for Phase 4's mistake log, as
  `reviews.response_ms` plus a new nullable `reviews.answer` column.
- The exercise type rotates by card state: a new card gets translate, then
  translate and tiles alternate.

### 5. Mixed daily session
- Order: due cards (words and sentences, oldest due first), then up to 10
  new words, then up to 5 new sentences.
- A sentence is eligible as new only when all but at most 2 of its words
  are `learning` or `known`. Its not-yet-seen words are shown glossed. With
  no reviews done yet, no sentence unlocks, which is the right answer.
- `session()` in `src/lib/srs.ts` grows a second new-item queue. The
  per-day caps reset at Asia/Singapore midnight, as now.
- Tests: the unlock rule, the queue order, the caps across midnight.

## Critical files
- New: `content/characters.json`, `content/batches/001.json`,
  `content/sentences.json`, `pipeline/validate.py` (+ tests),
  `src/app/review/exercise-*.tsx`, a drizzle migration
- Changed: `src/db/schema.ts`, `src/lib/content.ts`, `src/lib/srs.ts`,
  `src/app/page.tsx`, `src/instrumentation.ts`, `AGENTS.md` (the
  every-token-is-a-word rule), `TASKS.md`
- Reuse: `importWords`' upsert pattern, `grade()`, `dayStart()`,
  `wiktionary.lookup` and `enrich.py` for any new word a sentence needs,
  `audio.py` with one voice per character once audio is unblocked

## Verification
- Every step: typecheck, lint, vitest, pytest; CI green; the deploy log's
  checks pass.
- Validator: a control batch with known-bad sentences is rejected, with the
  right reason for each.
- Import: a redeploy adds nothing, and a reviewed sentence's card survives a
  content edit.
- Exercises: drive the production bundle locally (never the live deck). A
  right answer writes a Good review, a wrong one an Again with the answer
  recorded, and a forged answer is refused.
- Session: with no reviews done, no sentence is offered. After reviewing a
  sentence's words in a throwaway database, it unlocks.

## Not in Phase 2
Tone drills (Phase 3); the mistake log's weighting and stats (Phase 4);
speaking (Phase 5); sentence audio, which follows word audio once the key
and upload route exist.
