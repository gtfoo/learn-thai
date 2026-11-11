# Phase 1: vocabulary and flashcards (learn-thai)

## Context

Phase 0 is live: `learn-thai.gtfoo.com`, Next 16 standalone, SQLite in
`DATA_DIR`, Actions build, atomic release flip. Phase 1 of the build plan
ends in **a daily word review you open each morning**: ~100 of your words,
each with script, Paiboon+ romanisation, tones and audio, scheduled by FSRS.

Three things found while researching change the plan:

- **PyThaiNLP 5.4 has no Paiboon+.** It romanises in RTGS only, which has no
  tones or vowel length. Its rule-based `tone_detector` is right on explicit
  syllables (ข้าว f, ขาว r, ครับ h, ไก่ l), but its syllable splitter drops
  hidden vowels: `สวัสดี` → `สวัส|ดี`, romanised "swatdi". **Your decision:**
  neural G2P (`thaig2p_v2`, IPA with tones) → our own tested IPA→Paiboon+
  mapping. The rule-based detector cross-checks it, and disagreements go to
  an overrides file you review.
- **Its default tokenizer merges compounds** (`กินข้าว` came out as one
  word). Segmenting against *our* word list as `custom_dict` fixes it: known
  words split cleanly and unknown ones come out whole (`ก๋วยเตี๋ยว`). The
  validator will rely on this in Phase 2. Phase 1 uses it to flag seed words
  that are really compounds.
- **The ElevenLabs key belongs on the laptop now**, not in the box's env
  file. The pipeline runs on the laptop, so the server never calls
  ElevenLabs. `TASKS.md` currently says the opposite and gets corrected.

Also: tltk (another G2P) needs an old numpy compiled from source on this
aarch64 laptop. I stopped that build after 5 minutes and tltk is out.
ts-fsrs 6 cards carry `learning_steps`, `scheduled_days` and `last_review`
in addition to the plan's list, so the schema stores the full card.

**Seed words: you supply the list.** Step 3 waits on it. Steps 1 and 2 do not.

## Steps — one session each, each ends deployed or tested

### 1. Schema, migrations, test runner
- `src/db/schema.ts`: Phase 1 tables only. Later phases add tables by migration.
  - `words`: id, `thai` (unique), english, `paiboon`, `syllables` (JSON:
    text, tone, live/dead, length, consonant class), tags (JSON),
    `status` (new/learning/known), `audio_file` (nullable), `source`, timestamps
  - `cards`: id, `item_type` ('word'), `item_id`, `direction` ('recognise';
    'produce' comes later), and the whole ts-fsrs `Card` (due, stability,
    difficulty, scheduled_days, learning_steps, reps, lapses, state,
    last_review). Unique on (item_type, item_id, direction).
  - `reviews`: id, card_id, rating, state, due, stability, difficulty,
    scheduled_days, learning_steps, reviewed_at, `response_ms`. Mirrors the
    ts-fsrs log, for later re-tuning.
- `drizzle.config.ts` + `drizzle-kit generate` → committed `drizzle/`.
- `src/instrumentation.ts` `register()` (Node runtime only) runs `migrate()`
  from `drizzle-orm/better-sqlite3/migrator` at server start, using
  `rawDb()` from `src/lib/db.ts`. CI copies `drizzle/` into the standalone
  bundle, and `scripts/deploy.sh` gains a check that it is there.
- Add vitest (path alias `@/`). Tests run against a temp `DATA_DIR`: migrate
  from empty works, and running it twice is a no-op.
- Deploy. `/api/health` also reports the migration count.

### 2. Pronunciation pipeline (laptop, Python)
- `pipeline/` with a venv and pinned `requirements.txt` (pythainlp 5.4.0,
  torch CPU, pytest). `pipeline/.env` (gitignored) for `ELEVENLABS_API_KEY`.
- **Bake-off first, before any mapping code:** 30 words chosen to be hard
  (hidden vowels like สวัสดี and ตลาด, irregular tones like ค่ะ and น้ำ,
  long/short pairs, clusters). Run `thaig2p_v2` and record its IPA. **You
  confirm the 30 correct pronunciations.** That list becomes the test
  fixture. If thaig2p_v2 is badly wrong, we stop and fall back to
  rule-based + overrides.
- `pipeline/pronounce.py`: Thai word → syllables (from G2P), tone per
  syllable, vowel length, Paiboon+ string. Consonant class and live/dead
  come from PyThaiNLP rules per syllable.
- **Cross-check:** where PyThaiNLP's `tone_detector` disagrees with G2P, or
  the syllable counts differ, the word is written to
  `content/pronunciation-review.json` and is not enriched. Your verdict goes
  in `content/pronunciation-overrides.json`, and overrides always win.
- pytest: the 30-word fixture, the IPA→Paiboon+ table (every tone mark and
  vowel), and that overrides take precedence.
- `pipeline/enrich.py`: `content/words.json` → `content/words.enriched.json`.

### 3. Seed vocabulary (needs your list)
- You send the words; I structure them as `content/words.json` (thai,
  english, tags by situation). Run `enrich.py`, segment each entry against
  the list itself (compounds get flagged), and you clear the review file.
- `src/lib/content.ts` imports `words.enriched.json` statically, so it is
  traced into the bundle. At startup, after migrations, it **upserts by
  `thai`**: content fields update, and learning state (`status`, cards,
  reviews) is never touched. A missing card is created as `createEmptyCard()`.
- `/words`: read-only list (script first, Paiboon+ behind a tap, tone
  marks). Deploy. The words are live and nothing is scheduled yet.

### 4. Word audio
- **Transport, mine to ask for:** a letter to the droplet agent proposing a
  laptop key for `deploy` restricted with `rrsync` to
  `/home/deploy/learn-thai-data/audio/` (write-only, that path only), and
  `pipeline/push-audio.sh` around `rsync`. I build nothing on the box side.
  It waits for the reply.
- `pipeline/audio.py`: one narrator voice for words (characters are Phase 2
  speakers). Model: check `GET /v1/models` for Thai at build time. Do not
  trust the plan's v4 note blindly. Run a 10-word bake-off, v4 vs v4 Turbo,
  ~100 credits. Cache by sha256(text+voice+model) → `<hash>.mp3`. **Budget
  guard:** counts characters, refuses past the monthly cap (18,000), and
  writes a usage log to `content/audio-usage.jsonl`. Writes `audio_file` back
  into the enriched JSON.
- `src/app/audio/[file]/route.ts`: serves `DATA_DIR/audio/<hash>.mp3`. Strict
  hex filename (no traversal), `Cache-Control: immutable`, 404 when missing,
  so the app degrades to text.
- Cost: 100 words × ~5 characters ≈ 500 credits, plus the bake-off.

### 5. Review screen (the milestone)
- `/` becomes today's session: due cards first (`due <= now`, oldest first),
  then up to **10 new cards/day**. "Day" is Asia/Singapore, set by an env var.
- Card: Thai script large, audio plays on reveal (or tap), then English plus
  tap-to-reveal Paiboon+, then Again / Hard / Good / Easy.
- A Server Action computes the next card with `fsrs().next()` (fuzz on,
  retention 0.9), updates the card and inserts the review **in one
  transaction**, and records `response_ms`. Status moves new → learning on
  the first review; *known* waits for the plan's promotion rule (stability
  ≥ ~7 days and no lapse in the last 3), which is a pure function with tests.
- Done screen when the queue is empty: "done for today", no streak pressure.
- Tests: queue ordering, the new-card cap across the SGT midnight, the
  transaction (a failure leaves no half-written review), the promotion rule.

## Critical files
- New: `src/db/schema.ts`, `drizzle.config.ts`, `drizzle/`,
  `src/instrumentation.ts`, `src/lib/content.ts`, `src/lib/srs.ts`,
  `src/app/words/page.tsx`, `src/app/audio/[file]/route.ts`,
  `src/app/review/actions.ts`, `pipeline/*.py`, `content/*.json`
- Changed: `src/lib/db.ts` (reuse `rawDb()`/`db()`), `src/app/page.tsx`,
  `.github/workflows/deploy.yml` (ship `drizzle/`), `scripts/deploy.sh`
  (check migrations shipped), `package.json` (vitest), `AGENTS.md`
  (pronunciation rule: G2P plus reviewed overrides, never the LLM),
  `TASKS.md` (key location)
- Any page that queries SQLite calls `await connection()` first (Next 16,
  see `AGENTS.md`).

## Verification
- Every step: `npm run typecheck && npm run lint && npm test` locally, CI
  green, the deploy log shows the guard, health and asset checks passing.
- Step 1: `/api/health` reports migrations applied. A second deploy applies
  none.
- Step 2: `pytest` passes the 30-word fixture you confirmed. A control word
  deliberately wrong in the fixture must fail.
- Step 3: redeploy twice and the word count is unchanged (idempotence).
  Review one word, redeploy, and its card is untouched.
- Step 4: an audio URL returns 200 `audio/mpeg` behind the login and 401
  without it. A missing hash returns 404 and the page still renders. A
  second `audio.py` run spends 0 credits (cache hit), visible in the usage log.
- Step 5: on the phone, a full morning session over real DNS. Review
  rows appear, and due dates move out as expected for Good versus Again.

## Not in Phase 1
Sentences, characters, the validator's sentence mode, exercises, mistakes,
PWA, stats. They are Phases 2–4, and each gets its own plan.
