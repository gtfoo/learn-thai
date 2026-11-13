# Script refresher + a Duolingo-style format (learn-thai)

(Phase 1 is kept at `docs/phase-1-plan.md`, Phase 2 at `docs/phase-2-plan.md`.)

## Context

The owner wants a refresher on the Thai script, and a fun, Duolingo-like
format across the app. Decided 2026-11-13:

- **Order:** the build plan's Phase 3 (script and tone refresher) jumps
  ahead. Phase 2 steps 3–5 (sentences in the app) wait until after it. Its
  steps 1–2 are done and stay committed.
- **Format:** a lesson path by letter group. Each unit opens with a short
  check, and you skip what you already know. Lessons take 2–3 minutes.
  Misses go into the daily review queue.
- **UX touches, all four chosen:**
  - instant right/wrong feedback with sound;
  - a lesson path and a progress bar;
  - a finish screen and a forgiving streak;
  - tap-to-answer exercises instead of self-rating where possible.
- **Limits kept from the build plan:** no XP, no leaderboards, no "your
  streak is dying" messages, and a clear "done for today".
- **Its own look, not a copy:** the format (path, bite-size lessons,
  instant feedback) is common to many apps. No Duolingo characters, art,
  colours, sounds or wording; the cast stays our four speakers.

**Where letter facts come from, measured read-only.** They follow the same
rule as pronunciation: never from the LLM.
- PyThaiNLP 5.4 gives the 44 consonants and the 4 tone marks, but not the
  letter names learners use.
- Wiktionary's letter pages do. Its `ก` page has the name กอ ไก่, the
  keyword ไก่, the class (category "mid consonants") and the obsolete flag
  (`ฃ`). Paiboon for the name renders as it does for words.
- Each letter's class gets a second, independent check: the class table
  already in `pipeline/pronounce.py`.
- Initial and final sounds are checked against the consonant-sound table in
  the same file. Any disagreement goes to review, as with words.

## Steps — each ends deployed or tested

### 1. Script data, verified (laptop pipeline)
- `pipeline/script.py` → `content/script.json`:
  - **Consonants (42 in use, 2 obsolete shown as such):** character, name
    (กอ ไก่), keyword, Paiboon+ of the name from Wiktionary, class, initial
    sound, final sound.
  - **Vowels:** the standard short/long pairs and specials (ไ ใ ำ เ-า),
    each tied to an example word whose Wiktionary Paiboon shows that vowel.
    A form with no verified example is held, not shipped.
  - **Tone marks:** the 4 marks, with names from PyThaiNLP's
    `tone_to_spelling`.
  - **Tone rules:** the class × live/dead × vowel length × mark table,
    tested against Wiktionary's tones for every example word, excluding
    the known spoken-tone words (เขา, ฉัน, ไหม).
- Fetching uses the existing Wiktionary cache and rate limits
  (`pipeline/wiktionary.py`).
- Tests, with controls:
  - a deliberately wrong class must be caught;
  - a tone-rule table with one cell flipped must fail against the
    examples.
- Letter-name audio, ~44 names, about 300 characters, through the existing
  `audio.py` guard into `public/audio`.

### 2. Exercise kit + instant feedback (app)
- Shared components:
  - **multiple choice** (4 options);
  - **match pairs** (tap two to pair);
  - **tiles** (build an answer);
  - **5-button tone pick**.
- Each gives instant feedback: green or red, the correct answer shown, and
  a short sound made with the browser's Web Audio API (no audio assets, so
  nothing copied).
- A progress bar inside a lesson, and a finish screen with a character
  line. Lines are pre-written per speaker in `content/characters.json`;
  they get voiced once character voices exist.
- **Daily word review becomes tap-to-answer:** Thai → pick the English
  from 4. Grading is automatic: right → Good, wrong → Again. That loses
  the Hard/Easy nuance of self-rating, an accepted trade for tapping.
  Through the existing `grade()`, so still one transaction per answer.
- Tests: graders (correct/incorrect, forged answers refused) and distractor
  choice (never the answer twice, never empty).

### 3. Lesson path and placement (app)
- A migration adds:
  - `letters` (imported from `script.json` like words: upsert, never
    learning state);
  - `lesson_progress` (lesson id, best score, completed_at).
- `/learn` is the path. Units in order:
  1. mid consonants
  2. high consonants
  3. low consonants with high partners
  4. low sonorants
  5. vowels (short/long pairs)
  6. special vowels
  7. tone marks
  8. live/dead syllables
  9. tone rules
  10. tone listening

  Each unit has 2–4 lessons of about 8 items.
- **Placement:** each unit opens with a 6-item check. Five or more right
  unlocks the next unit and marks this one "known, review only".
- **Misses become letter cards** in the existing FSRS queue (`item_type
  'letter'`), so weak letters come back in daily reviews.
- Exercises per letter:
  - see the letter → pick its name or sound;
  - hear the name → pick the letter;
  - match letter ↔ class;
  - for finals, letter → final sound.
- Tests: placement thresholds, unlock order, misses become cards once and
  only once, progress survives a redeploy.

### 4. Tone drills (app)
- **Tone rules:** a syllable with class, live/dead and mark revealed step
  by step → predict the tone; a wrong answer shows the rule that applies.
- **Tone listening:** a word's audio (the 100 already committed) → pick
  its tone from 5.
- Verified against the step-1 rule table and the words' Wiktionary-backed
  syllable tones. The milestone, from the build plan: predict the tone of
  an unseen word.

### 5. Home, streak, finish (app)
- Home shows today's reviews plus "continue your path".
- **Forgiving streak:** a day counts with at least one finished session;
  2 rest days a week are applied automatically; no warning messages.
- Weekly goal: 5 of 7 days, shown beside the streak.
- Day boundaries use the existing `dayStart()` (Asia/Singapore).
- Tests: streak across rest days and SGT midnight.

## Critical files
- New: `pipeline/script.py` (+ tests), `content/script.json`,
  `src/app/learn/…`, `src/components/exercise/…`, `src/lib/lessons.ts`,
  `src/lib/streak.ts`, a drizzle migration
- Changed: `src/db/schema.ts`, `src/lib/content.ts` (import letters),
  `src/lib/srs.ts` (letter cards in the queue), `src/app/page.tsx` and
  `src/app/review/card.tsx` (tap-to-answer), `content/characters.json`
  (finish lines), `AGENTS.md`, `TASKS.md`
- Reuse: `wiktionary.lookup` and `variants`, the `_SOUNDS` and class tables
  in `pronounce.py`, `audio.generate`, `importWords`' upsert contract,
  `grade()`, `dayStart()`

## Verification
- Every step: typecheck, lint, vitest, pytest; CI green; deploy checks pass.
- Data: every consonant's class agrees across Wiktionary and the
  pronunciation table. The controls (wrong class, flipped tone cell) fail
  as they should.
- App: drive the production bundle locally against a throwaway database,
  never the live deck. Check:
  - a placement check that skips a unit;
  - a miss that becomes a card;
  - a right and a wrong tap writing Good and Again.
- Owner: one evening on the phone, through the first unit.

## Not now
Phase 2 steps 3–5 (sentences in the app), resumed after this. Mistake-log
weighting and stats (Phase 4). Speaking (Phase 5). Character voices for
the finish lines, until voices are chosen.
