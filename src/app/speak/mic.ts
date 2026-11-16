"use client";

// The two ways the page hears you. Neither leaves audio on the server: the
// tone drill sends only pitch numbers, and say-it sends only the transcript.
// (Browser speech recognition itself is run by the browser's vendor: Chrome
// sends the audio to Google, Safari to Apple.)

type Recognition = {
  lang: string; maxAlternatives: number; interimResults: boolean; continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
};
const Ctor = () =>
  typeof window === "undefined" ? undefined
    : ((window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }).SpeechRecognition
      ?? (window as unknown as { webkitSpeechRecognition?: new () => Recognition }).webkitSpeechRecognition);

export const canRecognise = () => Boolean(Ctor());
export const canRecord = () => typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);

/** Listen once in Thai; resolves with the recogniser's alternatives ([] if nothing heard). */
export function recognise(): { done: Promise<string[]>; stop: () => void } {
  const C = Ctor();
  if (!C) return { done: Promise.reject(new Error("no speech recognition")), stop: () => {} };
  const r = new C();
  r.lang = "th-TH";
  r.maxAlternatives = 5;
  r.interimResults = false;
  r.continuous = false;
  let alts: string[] = [];
  const done = new Promise<string[]>((resolve, reject) => {
    r.onresult = (e) => {
      const res = e.results[0];
      alts = Array.from({ length: res.length }, (_, i) => res[i].transcript);
    };
    r.onerror = (e) => (e.error === "no-speech" || e.error === "aborted" ? resolve([]) : reject(new Error(e.error)));
    r.onend = () => resolve(alts);
  });
  r.start();
  return { done, stop: () => r.stop() };
}

/**
 * Record raw audio for the tone drill. Browser voice processing is turned off
 * (it bends pitch). Stops by itself after 0.6 s of quiet following speech, or
 * at maxMs, or when stop() is called.
 */
export function recordPcm(maxMs = 3000, onLevel?: (v: number) => void): { done: Promise<{ pcm: Float32Array; rate: number }>; stop: () => void } {
  let stopFn = () => {};
  const done = (async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(stream);
    const node = ctx.createScriptProcessor(2048, 1, 1);
    const chunks: Float32Array[] = [];
    let heard = false, quietSince = 0;
    const t0 = performance.now();
    return await new Promise<{ pcm: Float32Array; rate: number }>((resolve) => {
      const finish = () => {
        node.disconnect();
        src.disconnect();
        stream.getTracks().forEach((t) => t.stop());
        const rate = ctx.sampleRate;
        void ctx.close();
        const pcm = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
        let o = 0;
        for (const c of chunks) { pcm.set(c, o); o += c.length; }
        resolve({ pcm, rate });
      };
      stopFn = finish;
      node.onaudioprocess = (e) => {
        const d = e.inputBuffer.getChannelData(0);
        chunks.push(new Float32Array(d));
        let s = 0;
        for (let i = 0; i < d.length; i++) s += d[i] * d[i];
        const rms = Math.sqrt(s / d.length);
        onLevel?.(rms);
        const now = performance.now();
        if (rms > 0.02) { heard = true; quietSince = 0; }
        else if (heard && !quietSince) quietSince = now;
        if ((heard && quietSince && now - quietSince > 600) || now - t0 > maxMs) finish();
      };
      src.connect(node);
      node.connect(ctx.destination);
    });
  })();
  return { done, stop: () => stopFn() };
}
