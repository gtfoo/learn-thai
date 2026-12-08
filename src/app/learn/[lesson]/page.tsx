import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { findLesson, lessonQuestions, UNITS } from "@/lib/lessons";
import { currentAttempt, lessonAvailable } from "@/lib/path";
import { dueNow, warmup } from "@/lib/warmup";
import { LessonRunner } from "./runner";

export const metadata: Metadata = { title: "Lesson · Learn Thai" };

export default function LessonPage({ params }: PageProps<"/learn/[lesson]">) {
  return (
    <main className="flex flex-1 flex-col items-center px-4 pb-32 pt-6">
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <Lesson params={params} />
      </Suspense>
    </main>
  );
}

async function Lesson({ params }: { params: PageProps<"/learn/[lesson]">["params"] }) {
  await connection();
  const { lesson: id } = await params;
  const lesson = findLesson(id);
  if (!lesson) notFound();
  if (!lessonAvailable(id)) redirect("/learn");
  const attempt = currentAttempt(id);
  // Reviews inside lessons: up to three due cards first, graded as real reviews.
  const now = new Date();
  const warm = warmup(now);
  const due = dueNow(now);
  const unit = UNITS.find((u) => u.id === lesson.unitId)!;
  return (
    // Keyed by attempt: Next 16 keeps a visited page's state (Activity), so
    // without a key "Try again" would leave the last attempt's result showing.
    <LessonRunner
      key={`${id}:${attempt}`}
      warm={warm}
      dueAfter={Math.max(0, due - warm.length)}
      lessonId={id}
      attempt={attempt}
      title={`${unit.title} · ${lesson.kind === "check" ? "Test out" : `Lesson ${lesson.index}`}`}
      isCheck={lesson.kind === "check"}
      questions={lessonQuestions(id, attempt)}
    />
  );
}
