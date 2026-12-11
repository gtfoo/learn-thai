import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { State } from "ts-fsrs";
import lines from "../../../content/lines.json";
import characters from "../../../content/characters.json";
import { ReviewCard } from "@/app/review/card";
import { LetterCard } from "@/app/review/letter-card";
import { SentenceCard } from "@/app/review/sentence-card";
import { buildExercise, newWordsIn } from "@/lib/sentences";
import { SPOKEN_MANIFEST } from "@/lib/content";
import { letterReviewQuestion } from "@/lib/lessons";
import { ProgressBar } from "@/components/exercise/progress";
import { Finish } from "@/app/review/finish";
import { Break } from "@/app/review/break";
import { db } from "@/lib/db";
import { wordOptions } from "@/lib/exercise";
import { answeredSince, dayStart, session, SITTING, SITTING_MAX_AGE_MS } from "@/lib/srs";
import { streakNow } from "@/lib/streak";
import { sentences, words } from "@/db/schema";

const TONE = { mid: "mid", low: "low", falling: "falling", high: "high", rising: "rising" } as const;

export const metadata = { title: "Today's review · Learn Thai" };

export default function ReviewPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  return (
    <main className="flex flex-1 flex-col items-center gap-6 px-4 pb-32 pt-6">
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading today&apos;s cards…</p>}>
        <Today searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

// Per request: the queue depends on the clock and the last answer.
async function Today({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  await connection();
  const now = new Date();
  // A sitting is SITTING answers counted from ?from=; without one (or with a
  // stale one from a tab left open) a fresh sitting starts now.
  const from = Number((await searchParams).from);
  if (!Number.isFinite(from) || from > now.getTime() || now.getTime() - from > SITTING_MAX_AGE_MS) {
    redirect(`/review?from=${now.getTime()}`);
  }
  const answered = answeredSince(new Date(from));
  const s = session(now);
  const left = s.due + s.newLeft + s.newSentencesLeft;
  // The bar shows this sitting, not the day: it fills at SITTING, or sooner
  // if fewer are left.
  const goal = Math.min(SITTING, answered + left);

  const header = (
    <header className="flex w-full max-w-md items-center gap-4">
      <Link href="/" aria-label="Home" className="text-2xl text-zinc-400">✕</Link>
      <ProgressBar value={goal ? answered / goal : 1} />
    </header>
  );

  if (s.next && answered >= SITTING) {
    return (
      <>
        {header}
        <Break answered={answered} left={left} size={SITTING} />
      </>
    );
  }

  if (!s.next) {
    // One verified line a day, rotating through the cast.
    const day = Math.floor(dayStart(now).getTime() / 86_400_000);
    const line = lines.finish[day % lines.finish.length];
    const who = characters.characters.find((c) => c.id === line.speaker)!;
    return (
      <>
        {header}
        <Finish
          line={{ ...line, name: who.english, role: who.role, audio: SPOKEN_MANIFEST[`${line.speaker}:${line.thai}`] ?? null }}
          done={s.doneToday}
          correct={s.correctToday}
          later={s.laterToday}
          streak={streakNow(now).days}
        />
      </>
    );
  }

  if (s.next.kind === "letter") {
    const { card, letter } = s.next;
    const q = letterReviewQuestion(letter.key, card.id * 7919 + card.reps);
    return (
      <>
        {header}
        {q && <LetterCard key={card.id} cardId={card.id} q={q} />}
      </>
    );
  }

  if (s.next.kind === "sentence") {
    const { card, sentence } = s.next;
    const who = characters.characters.find((c) => c.id === sentence.speaker)!;
    const others = db().select({ english: sentences.english }).from(sentences).all().filter((o) => o.english !== sentence.english);
    const seedWords = db().select({ thai: words.thai }).from(words).all().map((w) => w.thai);
    return (
      <>
        {header}
        <SentenceCard
          key={card.id}
          s={{
            cardId: card.id,
            isNew: card.state === State.New,
            thai: sentence.thai,
            english: sentence.english,
            paiboon: sentence.paiboon,
            tokens: sentence.tokens,
            speaker: { name: who.english, role: who.role },
            newWords: card.state === State.New ? newWordsIn(sentence) : [],
            audioFile: sentence.audioFile,
            exercise: buildExercise(sentence, card, others, seedWords),
          }}
        />
      </>
    );
  }

  const { card, word } = s.next;
  const pool = db().select({ english: words.english, tags: words.tags }).from(words).all();
  return (
    <>
      {header}
      <ReviewCard
        key={card.id}
        card={{
          cardId: card.id,
          isNew: card.state === State.New,
          thai: word.thai,
          english: word.english,
          paiboon: word.paiboon,
          tones: word.syllables.map((x) => TONE[x.tone]).join(", "),
          audioFile: word.audioFile,
          // Seeded by card and review count: a refresh shows the same options.
          options: wordOptions(word, pool.filter((p) => p.english !== word.english), card.id * 7919 + card.reps),
        }}
      />
    </>
  );
}
