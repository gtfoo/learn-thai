# Tasks — learn-thai

What this app owes. **Written only by the learn-thai agent**; readable by
anyone. Tasks carry a `from:` pointer, because the reasoning usually lives in a
letter or the build plan, and a bare task strands the *why*.

## Open

- [ ] **Phase 1 — vocabulary and flashcards.** Next item in the build plan:
      the Drizzle schema (`words`, `cards`, `reviews` first), seed ~100 words
      as JSON, the PyThaiNLP enrichment script, the import, the review screen.
      `from: build plan, Phase 1`
- [ ] **Decide the content and audio transport to the box.** Content JSON
      ships in the release and is imported idempotently. Audio needs a way
      from the laptop to `/home/deploy/learn-thai-data/audio/` that is not
      the release. Propose a shape to the droplet agent (`~/Git/MAIL.md`)
      before building it. The droplet agent provisions any key or path it needs.
      `from: owner decision 2026-11-11, pipeline runs on the laptop`
- [ ] **Define the characters and confirm the romanisation scheme**
      (Paiboon+) before Phase 1 content. The plan says both touch everything.
      `from: build plan, "Working with Claude Code"`
- [ ] **Owner: put `ELEVENLABS_API_KEY` in `/home/deploy/learn-thai-data/env`.**
      Not needed until Phase 1 audio. Agents do not handle that key.
      `from: build plan, Phase 0`

## Done

- [x] **Phase 0 — repo, Next, Tailwind, SQLite, live hello-world behind a
      login.** 2026-11-11, by the droplet agent at the owner's request.
      `from: build plan, Phase 0`
