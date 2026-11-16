"use client";

import { useState } from "react";

// Reviews per day: one series, so no legend (the title names it). Bars in the
// app's green, #059669, validated with the dataviz palette checker against both
// the light and the dark surface (inside each lightness band, >= 3:1 contrast).
// Thin bars, 4px rounded tops anchored to the baseline, a 2px gap between them,
// a hover/focus tooltip per bar with a hit target taller than the bar, and the
// same numbers as a table for anyone who would rather read them.
export function ReviewsChart({ data }: { data: { day: string; reviews: number; right: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.reviews));
  const label = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return (
    <figure>
      <div className="relative">
        <div className="flex h-32 items-end gap-[2px] border-b border-zinc-300 dark:border-zinc-700" role="img" aria-label="Reviews per day, last 14 days">
          {data.map((d, i) => (
            <button
              key={d.day}
              type="button"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              aria-label={`${label(d.day)}: ${d.reviews} reviews, ${d.right} right`}
              className="flex h-full flex-1 items-end"
            >
              <span
                className="block w-full rounded-t-[4px] bg-[#059669]"
                style={{ height: d.reviews ? `${Math.max(4, (d.reviews / max) * 100)}%` : 0, opacity: hover === null || hover === i ? 1 : 0.55 }}
              />
            </button>
          ))}
        </div>
        {hover !== null && (
          <div className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 -translate-y-full rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
            <span className="font-bold">{label(data[hover].day)}</span> · {data[hover].reviews} reviews · {data[hover].right} right
          </div>
        )}
      </div>
      <div className="mt-1 flex justify-between text-xs text-zinc-500">
        <span>{label(data[0].day)}</span>
        <span>today</span>
      </div>
      <details className="mt-2 text-xs text-zinc-500">
        <summary className="cursor-pointer">Show as a table</summary>
        <table className="mt-2 w-full">
          <thead><tr className="text-left"><th>Day</th><th>Reviews</th><th>Right</th></tr></thead>
          <tbody>{data.map((d) => <tr key={d.day}><td>{label(d.day)}</td><td>{d.reviews}</td><td>{d.right}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}
