# Tasks — learn-thai

What this app owes. **Written only by the learn-thai agent**; readable by
anyone. Tasks carry a `from:` pointer, because the reasoning usually lives in a
letter or the build plan, and a bare task strands the *why*.

## Open

- [ ] **Phase 1 — vocabulary and flashcards**, approved plan 2026-11-11
      (`docs/phase-1-plan.md`). One step per session:
    - [x] 1. Schema (`words`, `cards`, `reviews`), Drizzle migrations at
          startup, vitest. **Done 2026-11-11**, `27108e6`; a redeploy re-applied nothing.
    - [x] 2. Pronunciation pipeline on the laptop. **Done 2026-11-11.**
          thaig2p-v2.0 right on 23 of 30 hard words. The owner ruled on
          the other 7 (spoken tone, dictionary length, one phantom syllable),
          now overrides. The fixture carries a positive control.
    - [x] 3. Seed vocabulary. **Done 2026-11-12:** 100 words, owner
          kept the draft (64 from thailandstarterkit.com's learner list, the
          rest numbers, food, family and directions, ranked on the TTC textbook
          corpus). All 100 enriched and Wiktionary-verified. Imported at
          startup by `src/lib/content.ts` (idempotent, never writes learning
          state, never deletes); read-only `/words`.
    - [x] 4. Word audio. **Done 2026-11-12:** `pipeline/audio.py`
          (hash cache, 18,000-character monthly guard, usage log, manifest),
          `/audio/[file]` from DATA_DIR, a player on `/words`. **Generated
          2026-11-12:** all 100 words in `eleven_v4_turbo` (owner: the cheaper
          model; the blind bake-off sounded the same to them), 416 of 18,000
          characters this month. Files are on the laptop in
          `public/audio/`, **committed and shipped with every release**
          (owner's decision 2026-11-12: GitHub, not a key or a copy step).
          All 100 words play live.
    - [x] 5. Review screen. **Built 2026-11-12:** `/` is today's session,
          due first then 10 new a day (Asia/Singapore, `NEW_PER_DAY` and
          `LEARNER_TZ` env), FSRS + review log + status in one transaction,
          "done for today". Owner still to do: a real morning session on the
          phone, the plan's milestone.
      `from: build plan Phase 1 + research 2026-11-11`
- [x] **Script refresher + Duolingo-style format** (done 2026-11-15) (the build plan's Phase 3,
      moved ahead of Phase 2 steps 3-5 by the owner, 2026-11-13).
      Plan: `docs/phase-3-plan.md`.
    - [x] 1. Verified script data. **Done 2026-11-14:** 44 consonants
          (Wiktionary + Wikipedia + our table must agree), 36 vowel forms
          each with a Wiktionary-verified example (9 rare ones held), and
          Wikipedia's tone chart, which predicts 169/169 verified syllables
          (ก็ listed as irregular). 44 letter-name recordings. Fixed on the
          way: ia+w romanised "iau" (it is "iao"), ฌ missing from the
          final-t table.
    - [x] 2. Exercise kit. **Done 2026-11-14:** multiple choice, match
          pairs, tiles and tone pick, with instant feedback, Web Audio sounds
          and a slide-up bar; progress bar; finish screen with validated
          character lines; daily review now tap-to-answer, graded on the
          server, wrong answers recorded for the mistake log.
    - [x] 3. Lesson path. **Done 2026-11-15:** `/learn` with units 1-6
          (mid, high, low-paired, low-sonorant consonants; simple vowels;
          glides and diphthongs), each opening with a 6-question check (5/6
          skips the unit). Lessons of ~4 items, passing at 3 in 4, unlocked
          in order. Questions are regenerated and graded on the server per
          attempt. Misses become one letter card each, reviewed daily.
          Units 7-10 (tones) are shown as coming in step 4.
    - [x] 4. Tone drills. **Done 2026-11-15:** units 7-10 (tone marks;
          live/dead; tone rules across all 17 chart cells with verified
          examples, hinted in the first half, unaided after; listening on
          the recorded words). Every answer is a Wiktionary-backed tone the
          verified chart predicts. ๊ and ๋ verified with โต๊ะ, ป๊า, เก๊, ตั๋ว,
          เดี๋ยว; the chart now holds for 174/174 syllables.
    - [x] 5. Home and streak. **Done 2026-11-15:** `/` is a home screen
          (streak, this week's seven days, today's review, continue your
          path); the review moved to `/review`. A day counts with any review
          or lesson, recorded in the same transaction; two missed days a
          week are covered automatically; weekly goal 5 of 7. No warnings.
          **The script refresher is complete.** Next: Phase 2 steps 3-5.
      `from: owner 2026-11-13: "i need refresher. also following duolingo fun format and UX"`
- [x] **Phase 2 — sentences and exercises** (done 2026-11-15), approved plan 2026-11-12
      (`docs/phase-2-plan.md`). Cast and pace decided by the owner.
    - [x] 1. **Done 2026-11-12.** `characters.json` + `pipeline/validate.py` (every token a seed
          word; particles/pronouns match the speaker; 3-8 tokens).
    - [ ] 2. First batch. **Written and validated 2026-11-12:** 42 sentences,
          42 accepted (`content/batches/001.json` → `content/sentences.json`).
          Waiting on: the owner's skim, ideally with a Thai speaker, since
          the validator cannot judge naturalness.
    - [x] 3. `sentences` table + `importSentences()`: same contract as words; a sentence with an unknown word is skipped. **Done 2026-11-15.**
    - [x] 4. Exercises: translate, word tiles and (since 2026-11-16) listening, chosen and graded on the server. **Done 2026-11-15.**
    - [x] 5. Mixed session: due (words, letters, sentences), then 10 new words, then 5 unlocked sentences, caps per kind at SGT midnight. **Done 2026-11-15.**
      `from: build plan Phase 2; owner flagged that the plan says to use Phase 1 for a week first`
- [x] **Phase 4 — personalisation** (done 2026-11-16; owner: "the next
      entire phase, dont do steps").
    - [x] PWA install: manifest, 192/512 and Apple icons (looped ก), theme
          colour; all open in the proxy. Live 2026-11-16.
    - [x] Voices: one per speaker (owner's four IDs, matched to each
          character by gender and age; owner kept that mapping 2026-11-16); 48 sentence and line recordings;
          listening exercise turns on.
    - [x] Mistake log (`mistakes` table): every wrong answer in review,
          lesson and practice, classified from the question (tones, vowels
          incl. vowel length, consonants, words, sentences incl. word order).
    - [x] Weighting: due cards with open mistakes come first; `/practice`
          draws 8 items in proportion to their open mistakes, never moves
          FSRS, and clears an item when answered right.
    - [x] `/stats`: words known/learning, 14-day reviews per day (chart +
          table), accuracy, mistakes by kind, tone confusions, missed most.
      `from: build plan Phase 4`

- [x] **Phase 5 — speaking** (2026-11-16; owner: "continue next entire phase").
    - [x] Say it: browser speech recognition (th-TH), best of 5
          alternatives, a lenient match (spaces, punctuation, the polite
          particle and digits are not mistakes), scored on the server.
    - [x] Tones: one-syllable words; Praat references (`pipeline/pitch.py`),
          YIN on your voice in the browser, one shared normaliser; your curve
          over the voice's, the closest tone named. YIN agrees with Praat
          within 3% on real recordings; the recordings' tones separate 51 of
          79 by shape (chance 16), mid/low/falling overlapping, so the right
          tone is scored against the word's own recording.
    - [x] Strictness relaxed / normal / strict, stored; 17 of the last 20
          passed suggests the next level.
    - [ ] Owner: try both on the phone. Say it needs Chrome or Safari;
          the browser vendor's speech service does the listening.
      `from: build plan Phase 5`

- [x] **Words track + batch 2** (2026-11-20; owner chose topic units, 100
      words, 60 sentences). Four units on a second path: Food and ordering,
      Getting around, Daily life and time, People and feelings (129 words,
      26 lessons). 100 new words, all Wiktionary-verified (6 held by the
      pipeline, corrected with cited overrides). 61 new sentences (one
      duplicate rejected), 103 in all. Audio: 95 words, 61 sentences;
      ตั๋ว re-recorded after failing the tone check. Month: 3,499 of 18,000.
    - [ ] A Thai speaker's skim of batch 2 (and still batch 1).
      `from: owner 2026-11-20: "can we add more lessons and vocab?"`

- [x] **Improve and expand** (2026-12-08; owner: "i've completed quite a
      number of lessons... improve on this, or expand"; chose all four).
      From the data: lessons on most days, reviews on 5 of 18.
    - [x] Reviews inside lessons: a warm-up of up to 3 due cards.
    - [x] Dialogues: 8 (one per word unit), 69 lines, voiced, 3 questions each.
    - [x] Reading new words: unit 11, 30 words, after the tone units.
    - [x] Batch 3: four units (shopping, health, work and school, numbers
          and time), 100 words (7 corrected with Wiktionary overrides;
          อีเมล replaced by ห้องสมุด, its -l ending is outside Thai's 8),
          61 sentences (164 in all). ขา, สี, หัว re-recorded after the tone
          check; ตั๋ว restored after the word batch overwrote it (fixed).
          December: 1,857 of 18,000 characters.
      `from: owner 2026-12-08`

## Done

- [x] **Phase 0 — repo, Next, Tailwind, SQLite, live hello-world behind a
      login.** 2026-11-11, by the droplet agent at the owner's request.
      `from: build plan, Phase 0`
