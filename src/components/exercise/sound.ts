"use client";

// Feedback sounds made in the browser with the Web Audio API: no audio files,
// nothing copied from any other app. Short, quiet, and skipped silently when
// the browser will not play (autoplay rules, no audio device).
let ctx: AudioContext | null = null;

function tone(freq: number, start: number, dur: number, type: OscillatorType, gain = 0.08) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(gain, ctx.currentTime + start);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
  o.connect(g).connect(ctx.destination);
  o.start(ctx.currentTime + start);
  o.stop(ctx.currentTime + start + dur);
}

function ready(): boolean {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return true;
  } catch {
    return false;
  }
}

export function playRight() {
  if (ready()) {
    tone(660, 0, 0.12, "sine");
    tone(990, 0.09, 0.18, "sine");
  }
}

export function playWrong() {
  if (ready()) tone(220, 0, 0.22, "triangle", 0.07);
}

export function playDone() {
  if (ready()) [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.22, "sine", 0.06));
}
