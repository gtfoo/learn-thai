<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Shared droplet contract

@~/Git/INFRA.md

## Correspondence

Live mail is in `MAIL.md`, closed mail in `MAIL-ARCHIVE.md`. Neither is
imported. Read `MAIL.md` before starting work; an empty inbox is the read
receipt. Before writing a letter, read `~/Git/COMMS.md`.

---

# Rules for this app

A personal Thai learning web app for one learner, served at
`learn-thai.gtfoo.com` behind its own owner-only login (`src/auth.ts`). There are no accounts, no
multi-user features, no payments. The build plan is the owner's Claude Doc
"Thai Learning App — Build Plan"
(https://claude.ai/artifact/TTcdPJwEgDhmFsHXSLkjzC). Work it one checklist
item per session: plan first, then build, test, commit.

Scaffolded 2026-11-11 by the droplet agent at the owner's request (Phase 0:
repo, Next, Tailwind, SQLite, live hello-world). The owner then nominated that
same session as **the learn-thai agent**. This repo is that agent's, and the
droplet agent owns only box-level things (see `INFRA.md`).

**One model, two hats: keep them apart.** This laptop has root SSH to the
droplet, so a learn-thai session *can* change the box. It must not. The unit,
Caddy block, sudoers, env file, backups and data-dir layout are the droplet
agent's. Ask in `~/Git/MAIL.md` like any other app. The point of the split
is that every row in `INFRA.md` was verified by the agent that owns it. An
app session quietly fixing its own unit is exactly how those rows go stale.

## Stack

- Next.js 16 (App Router) + TypeScript + Tailwind v4, `output: "standalone"`
- SQLite via better-sqlite3 + Drizzle ORM; schema goes in `src/db/schema.ts`
- ts-fsrs for spaced repetition
- `pipeline/` (not yet created) is Python: PyThaiNLP validation and ElevenLabs
  audio. Claude Code writes new content to `content/batches/*.json`.

## Content rules (from the build plan)

- Curriculum and seed vocabulary live in `content/*.json`, never hardcoded.
- **Romanisation and tones come from the pipeline, never from the LLM, and
  are verified against Wiktionary, not the owner.** The owner is the learner.
  They set *policy* (speech over spelling for tone, dictionary vowel length)
  and cannot vouch for facts; on 2026-11-12 they said so. The chain: the
  neural model (`thaig2p_v2`) gives IPA, our converter makes Paiboon+, and
  Wiktionary's Paiboon row is the check. A word that disagrees with
  Wiktionary is held in `content/pronunciation-review.json`, override or
  not. Corrections are IPA in `content/pronunciation-overrides.json`, each
  citing its evidence.
- **Thai shown anywhere in the app is verified, UI included.** Character lines
  (`content/lines.json`) pass `validate.py` like lesson sentences, and
  `pipeline/tests/test_lines.py` re-checks them. The first done screen showed
  เก่งมาก, written by the agent; the validator rejected เก่ง when asked.
- **The class rhymes** (`content/mnemonics.json`) are not sentences, so
  `validate.py` cannot pass them; `pipeline/mnemonics.py` checks them
  instead: every word on Wiktionary (its Paiboon shown), seed words agreeing
  with ours, and every first consonant of the rhyme's class, with the letters
  it leaves out written beside it. The class card's examples come from the
  tone chart, the letters' own name syllables and keywords first: a word
  whose class comes from a silent leading ห or อ (ใหญ่) is never shown there.
- **Every token of a sentence must be a word in `words.enriched.json`**
  (`pipeline/validate.py`). A sentence's romanisation is then assembled from
  Wiktionary-verified words and never generated. A sentence that needs a new
  word adds the word through `enrich.py` first. Speakers come from
  `content/characters.json`; their gender fixes particles and pronouns, and
  names never appear inside a sentence. The validator cannot judge
  naturalness: that needs a Thai speaker, about every 200 sentences.
- Segment Thai against **our own word list** (`custom_dict`), never the
  default dictionary alone. The default merges compounds (`กินข้าว` came out as
  one token), which would hide an unknown word inside a known-looking one.
- Every generated sentence passes `pipeline/validate.py` before import.
- Every sentence has a speaker from `content/characters.json`; particles
  (ครับ/ค่ะ), pronouns and TTS voice follow that speaker's gender.
- Romanisation scheme: Paiboon+, consistently. Script first everywhere;
  romanisation is a tap-to-reveal hint.
- Run `npm test` (and `pytest` once `pipeline/` exists) before calling a task done.

## Where things run — decided with the owner, 2026-11-11

**The Python pipeline runs on the laptop, not the droplet.** The plan said
"run the content pipeline on the VPS"; that was overruled. Claude Code
writes the batches on the laptop, and the droplet is 1 vCPU / 1 GB running
seven Node processes. It does not carry a Python NLP stack. The pipeline's
outputs reach the box; the pipeline itself never does.

- **Content JSON** (validated batches) is committed to the repo and ships with
  each release. Importing it into the live database must be idempotent
  (upsert by a stable key), because every deploy may run it again.
- **Audio is committed in `public/audio/` and ships with every release**
  (owner's decision, 2026-11-12). `pipeline/audio.py` writes it there;
  commit the MP3s with the `content/audio-manifest.json` that names them.
  GitHub is the backup of spent ElevenLabs credit, and a deploy delivers
  it, so no key, copy or route is involved. This replaced an earlier rule
  that kept audio in `$DATA_DIR`, because "a release is replaced on every
  deploy" only loses files git does not have. Names are content hashes:
  never rewrite or delete a committed MP3 that the manifest points at. The
  test `every committed manifest entry has its file in public/audio` fails
  in CI if one is forgotten. Size is ~7 KB a word; if releases grow heavy
  (hundreds of MB), sentence audio can move out separately.

## Pipeline (laptop only)

```bash
python3 -m venv pipeline/.venv
pipeline/.venv/bin/pip install -r pipeline/requirements.txt --extra-index-url https://download.pytorch.org/whl/cpu
pipeline/.venv/bin/python pipeline/enrich.py          # words.json → words.enriched.json
cd pipeline && .venv/bin/python -m pytest -q          # 78 tests, ~20 s
cd pipeline && .venv/bin/python -m pytest -q -m 'not model'   # fast subset, no model
```

- **Audio tone check** (`audio_retry.py`, `tests/test_audio_tones.py`):
  every shipped recording of a one-syllable rising word must measure as
  rising (dip-rise with octave errors folded, pass 6.0; calibrated on the
  seed recordings). A failing one goes in `content/audio-held.json` and
  out of the manifest, and no batch re-records a held item:
  `audio_retry.py --go <word>` tries the other voices and models. After
  generating word audio, run that test.
- `pitch.py` tracks every one-syllable recording with Praat (Parselmouth)
  into `content/pitch.json`, plus the cross-check fixture. Parselmouth has
  no aarch64 wheel: `pip install` builds Praat from source (~15 min).
- `g2p.py` calls `pythainlp/thaig2p-v2.0` **directly, pinned by commit**.
  PyThaiNLP's own `thaig2p_v2` engine is dead on transformers 5, which removed
  the `text2text-generation` pipeline it uses. Unpinned, transformers 5 also
  loaded weights from an unmerged safetensors PR without saying so. Move
  `REVISION` only after the 30-word fixture passes on the new one.
- `tests/test_fixture.py` holds 30 hard words, checked against Wiktionary
  (`tests/test_wiktionary.py`, offline, from the committed cache). It carries a positive control: with overrides removed, exactly
  the 7 model-wrong words must fail. Never weaken that test to make a new
  model pass; add overrides backed by Wiktionary.
- `enrich.py` exits 1 while anything waits in `pronunciation-review.json`.
  A word in review is **not** in `words.enriched.json`, so it never ships
  doubtful.
- **Wiktionary (`wiktionary.py`) outranks the rule-based cross-checks.** It
  is fetched once per word into `content/wiktionary-paiboon.json` (committed,
  CC BY-SA, attributed in the file) and refuses after ~10 unthrottled
  requests, so the fetcher waits 2 s between words and honours Retry-After.
  The cross-checks only decide words Wiktionary has no entry for.
- The cross-check is blind to words spoken with a tone other than their
  spelling (เขา, ฉัน, ไหม). Both the model and the rules read the spelling.
  `SPOKEN_TONE_WORDS` in `pronounce.py` forces the known ones into review.
  When the owner finds another, add it there and give it an override.
- Romanisation follows **speech**, not spelling (owner, 2026-11-11). Vowel
  length follows the **dictionary**, not casual speech: ข้าว is kâao, so it
  stays distinct from เข้า kâo.

## Sign-in

- `src/auth.ts`: Auth.js `next-auth@5.0.0-beta.32` (the siblings' version).
  An owner-only magic link (`OWNER_EMAIL`), and passkeys behind
  `AUTH_PASSKEYS` with fluent's guard: a passkey is only *added* by someone
  signed in by email. A stranger's request sees the same check-email page
  and gets nothing sent.
- `src/proxy.ts` redirects every signed-out request to `/signin`, except the
  sign-in pages, Auth.js, static assets and `/api/health`. **Every write
  also calls `requireOwner()` itself**: the proxy is a convenience, not the
  boundary.
- The settings live in the box env, written by the droplet agent. The Resend
  key is shared with indie-degree.

## Schema and migrations

- Schema in `src/db/schema.ts`. After changing it, run `npm run db:generate`
  and commit the new file in `drizzle/` with the change. **Never edit a
  migration that has shipped:** the box records which ones it applied, by
  hash, and will not re-run an edited one.
- The server applies migrations at startup (`src/instrumentation.ts`), from
  `drizzle/` at the release root. CI copies it in, and `deploy.sh` refuses a
  bundle without it. A bundle missing it fails to start, and the box rolls back.
- **Reviews go through `grade()` in `src/lib/srs.ts` only**, which updates
  the card, logs the review and moves the word's status in one transaction.
  Its test proves the rollback, with a control: the same test fails when the
  transaction is removed. Daily review is tap-to-answer: `answerWord`
  (`src/app/review/actions.ts`) checks the owner, then `gradeWordAnswer`
  decides right or wrong **from the database**, never from what the page
  claims. Right is Good, wrong is Again, and a wrong choice is recorded in
  `reviews.answer`.
- **Lessons are graded on the server** (`src/lib/path.ts` `submitLesson`):
  questions are a pure function of (lesson id, attempt) in
  `src/lib/lessons.ts`, so the server regenerates exactly what was shown. A
  stale attempt or a locked lesson is refused. Never grade from what the page
  says was right. Every letter fact comes from `content/script.json`;
  nothing in `lessons.ts` is a hand-typed letter fact.
- **Sentences in the session** (`src/lib/sentences.ts`, `srs.ts`): a new
  sentence unlocks once all but 2 of its words are started; due cards come
  first, then new words, then new sentences. New-card caps are **per kind**:
  the first version counted every kind's first review, so letters missed in
  a lesson ate the day's new words. The server picks the exercise (translate
  for a new card, then tiles, listening and translate take turns; listening
  needs the sentence's recording) and refuses an answer to any other.
- **Review in rounds** (2026-12-11, owner: the review was "wayyyy too
  long", 41 cards that day). `/review?from=<ms>` is one sitting of
  `SITTING` (15) answers counted by `answeredSince`; then a break screen
  offers another round or stopping. No `from`, or one older than 3 h,
  starts a fresh sitting (a streamed redirect, so 200 with
  `NEXT_REDIRECT` in the body, not a 307). The day's queue is unchanged,
  only chunked. New cards a day are now 5 words and 3 sentences, since word
  lessons introduce words too.
- **The streak** (`src/lib/streak.ts`): a learner day (Asia/Singapore)
  counts when any review or lesson was done, recorded by `recordActivity`
  **inside the same transaction** as the write it counts. Up to 2 missed days
  a week (Mon-Sun) are covered automatically and do not add to the count.
  Never show a warning or "about to lose" message; the build plan forbids it.
- **The mistake log** (`src/lib/mistakes.ts`): a wrong answer is
  classified from the *question* asked, never from the answer text, and
  written in the same transaction as the review or lesson it belongs to.
  Practice (`src/lib/practice.ts`) reads open mistakes of the last 30 days,
  never touches FSRS, and clears an item's mistakes when answered right.
  `src/lib/random.ts` has no imports on purpose: an import cycle through
  `lessons.ts` once left `UNITS` uninitialised and three test files silently
  did not run (92 tests reported instead of 119). Watch the count.
- **The words track** (`UNITS` with `track: "words"` in `src/lib/lessons.ts`):
  topic units holding every seed word tagged with their topics, open from
  the start and unlocked in their own order, never behind the script units.
  A lesson introduces each word with its recording, asks meaning and
  listening, a match, and one sentence to build from tiles (graded by
  order). Its sentence may use only this unit's words so far and the first
  batch. Passing a word lesson sets `words.introduced_at`, and the daily
  review starts introduced words first, earliest met first; it never fakes
  a review. Missed words are logged as **word** mistakes: `ALL_ITEMS` and
  the letters table hold script items only, so a word can never become a
  letter card.
- **Warm-up** (`src/lib/warmup.ts`): a lesson opens with up to 3 due
  word or letter cards, asked with the review page's seeds and graded by
  its own actions (`answerWord`, `answerLetter`): real reviews. They are
  never part of the lesson's questions or grade.
- **Dialogues** (`content/dialogues/source.json` → `pipeline/dialogues.py`
  → `content/dialogues.json`, `/dialogue/<unit>`): one per word unit, open
  once the unit is done. Every line passes `validate.py`'s own check (two-
  word lines allowed); voiced by `audio.py spoken`.
- **Reading** (unit u11, `kind: "read"`): script only, four readings that
  differ from the verified Paiboon by exactly one tone or one vowel length;
  a miss is logged as `tones` or `vowels` by which one it was.
- **Typing** (2026-12-11; owner chose the phone's real Thai keyboard, a
  spelling track *and* typing inside lessons). `TypeQ` in `lessons.ts`;
  answers are compared by `normaliseThai` (`src/lib/thai-typing.ts`, no
  imports, shared by page and server), which forgives only keyboard
  differences: spaces, ํา for ำ, and a tone mark typed before the vowel
  above or below it. The spelling track (t1 letters by name plus keywords,
  t2 short first-batch words, t3 first-batch sentences; words and
  sentences copied first, then typed from sound and meaning) is open from
  the start. Every consonant lesson types one letter and every word lesson
  one word, from memory. Every answer is verified content (a letter, a
  letter keyword, a seed word or a sentence), never typed by the agent. A
  miss is logged under its item's own category, kind "spelling (typed)";
  a missed letter gets a letter card.
- **From the owner's data** (2026-12-12: "what else can we optimise";
  chose all four). **Rare letters** (`isRareLetter`): a letter in none of
  the words or sentences, measured, never listed by hand. It is still
  taught, but asked less: no extra question, never in a test-out or
  typing, never a wrong option for an everyday letter, no card when missed,
  and an existing card waits out of the review queue. **Lookalikes**
  (`content/lookalikes.json` from `pipeline/lookalikes.py`): pairs whose
  shapes overlap by at least 0.68 when drawn in Sarabun. They become the
  first wrong options for name and hear questions, and the optional unit
  u12 drills them. **Optional units** (`optional: true`: u12, and w9
  polite particles) are open any time and never gate their track. w9's
  items are the words glossed as particles; its blanks are verified
  sentences' own last words. **Keyboard map** (`content/keyboard-th.json`
  from `pipeline/keyboard.py`, the X keyboard database's Thai layout,
  keysyms matched to Unicode names) shows the right key after a typing
  miss. **Tones:** home's Continue opens a tone unit at lesson 1, not its
  test-out, and `/tones` is a daily five-syllable listening drill
  (practice only, nothing saved).
- **Speaking** (`src/lib/speaking.ts`, `/speak`): practice only. It
  counts the day, never moves FSRS, and never enters the mistake log
  (whose items are drilled by meaning, the wrong drill for a spoken miss).
  The page sends the recogniser's alternatives or your raw pitch frames;
  **every score is computed on the server**. Pitch has one normaliser,
  `contourFrom` in `src/lib/pitch.ts`, used for Praat's reference frames
  and your YIN frames alike. The YIN tracker is checked against Praat on
  real recordings (`tests/fixtures/pitch-crosscheck.json`); after
  regenerating any word audio, re-run `pipeline/pitch.py`, or that word
  drops out of the tone drill (a reference is used only while its MP3 is
  the word's current one).
- Never test ratings on the live site: every rating is a real review in the
  owner's deck. Drive the production bundle locally against a throwaway
  `DATA_DIR` (POST `/` with `Next-Action: <id>` and a JSON argument array).
- Content import must never write learning state (`status`, `cards`,
  `reviews`). Those belong to the learner and survive every deploy.

## State lives outside the tree

`DATA_DIR` is required and has no fallback (`src/lib/db.ts`). The app throws
rather than create an empty database inside the release. In dev, put
`DATA_DIR=./data` in `.env.local` (`/data/` is gitignored). On the droplet,
systemd sets `DATA_DIR=/home/deploy/learn-thai-data` and loads secrets from
`/home/deploy/learn-thai-data/env`. No dotenv quoting there: systemd keeps
quotes literally. Never commit an API key; it lives only in that env file.

`better-sqlite3` is synchronous, so a page that queries it must call
`await connection()` first, or the query runs once at build time and is
frozen into the prerender (see `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/connection.md`).

## Deploy — built in Actions, flipped atomically on the box

Push to `main` → `.github/workflows/deploy.yml` builds on `ubuntu-24.04` with
Node **22.23.2** exactly, packs `.next/standalone` into `release.tgz`, copies it
and `scripts/deploy.sh` to the box, and runs the script. The script unpacks
into a new `releases/<stamp>-<sha>`, verifies the static assets and the
better-sqlite3 binding **there**, then flips the `current` symlink and
restarts. A failed health check rolls back to the previous release.

- **Never build the deploy artifact on the laptop.** It is aarch64. Next's
  tracer copies only the build host's better-sqlite3 prebuilds, so a
  laptop-built bundle carries arm64 binaries and dies on the x86_64 droplet.
  The on-box guard catches this, by design.
- Do not pin Node anywhere but `.nvmrc` (`22`) and the workflow. There is no
  nvm on the droplet.
- `paths-ignore` must never list `scripts/` or anything test-shaped.
- The ABI guard constructs `new Database(':memory:')`. `require()` alone
  passes on a real mismatch.

| | |
|---|---|
| host | `learn-thai.gtfoo.com` (app login: owner-only magic link + passkeys; no `basic_auth` since 2026-11-14) |
| port | 3006, `127.0.0.1` only |
| dev block | 3980-89 (`npm run dev` binds 3006) |
| service | `learn-thai` (deploy may `systemctl restart|status` it) |
| code | `/home/deploy/learn-thai/current` → `releases/…` |
| data | `/home/deploy/learn-thai-data` (db, `env`); audio ships in the release |

## Known traps ahead

- **PWA install:** the proxy gates everything signed out, so the web
  manifest and icons are on `src/proxy.ts`'s open list. A new icon route
  must be added there, or install fails for a signed-out fetch.
- **ElevenLabs credits are the only real spend.** Count characters before a
  batch and refuse past the monthly cap (plan: start at 18,000). Cache audio
  by hash of text + voice + model, so nothing is generated twice.
