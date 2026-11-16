// Two pitch curves: the voice's and yours. Two series, so a legend, and each
// is also told apart by line style (dashed reference), never by colour alone.
// Semitones, mean removed: the shape is the point, not how high your voice is.
export function Curves({ voice, you, passed }: { voice: number[]; you?: number[] | null; passed?: boolean }) {
  const W = 280, H = 110, pad = 8;
  const all = [...voice, ...(you ?? [])];
  const lim = Math.max(4, ...all.map(Math.abs)) + 0.5;
  const path = (p: number[]) => p.map((v, i) => `${i ? "L" : "M"}${(pad + (i * (W - 2 * pad)) / (p.length - 1)).toFixed(1)} ${(H / 2 - (v / lim) * (H / 2 - pad)).toFixed(1)}`).join(" ");
  const youColour = passed === false ? "#e11d48" : "#059669";
  return (
    <figure className="w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={you ? "Your pitch curve over the voice's" : "The voice's pitch curve"}>
        <line x1={pad} x2={W - pad} y1={H / 2} y2={H / 2} className="stroke-zinc-200 dark:stroke-zinc-800" strokeWidth="1" />
        <path d={path(voice)} fill="none" className="stroke-zinc-400 dark:stroke-zinc-500" strokeWidth="2" strokeDasharray="5 4" strokeLinecap="round" />
        {you && <path d={path(you)} fill="none" stroke={youColour} strokeWidth="2.5" strokeLinecap="round" />}
      </svg>
      <figcaption className="mt-1 flex gap-4 text-xs text-zinc-500">
        <span className="flex items-center gap-1"><svg width="18" height="6" aria-hidden><line x1="0" x2="18" y1="3" y2="3" className="stroke-zinc-400" strokeWidth="2" strokeDasharray="5 4" /></svg>the voice</span>
        {you && <span className="flex items-center gap-1"><svg width="18" height="6" aria-hidden><line x1="0" x2="18" y1="3" y2="3" stroke={youColour} strokeWidth="2.5" /></svg>you</span>}
      </figcaption>
    </figure>
  );
}
