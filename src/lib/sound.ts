/**
 * Tiny synthesised sound cues (Web Audio), so there are no audio files to download.
 * The AudioContext is created lazily on the first cue, which always follows a tap or key
 * press, so browsers' autoplay rules are satisfied.
 */
export type Cue = "hit" | "miss" | "win" | "lose" | "tick";

type Note = { freq: number; at: number; dur: number; type?: OscillatorType; gain?: number };

const CUES: Record<Cue, Note[]> = {
  hit: [{ freq: 660, at: 0, dur: 0.09, type: "triangle" }],
  miss: [{ freq: 180, at: 0, dur: 0.16, type: "sawtooth", gain: 0.05 }],
  tick: [{ freq: 1200, at: 0, dur: 0.03, type: "square", gain: 0.03 }],
  win: [
    { freq: 523, at: 0, dur: 0.12, type: "triangle" },
    { freq: 659, at: 0.1, dur: 0.12, type: "triangle" },
    { freq: 784, at: 0.2, dur: 0.22, type: "triangle" },
  ],
  lose: [
    { freq: 330, at: 0, dur: 0.18, type: "sine" },
    { freq: 247, at: 0.16, dur: 0.18, type: "sine" },
    { freq: 165, at: 0.32, dur: 0.35, type: "sine" },
  ],
};

let ctx: AudioContext | null = null;

export function playCue(cue: Cue) {
  if (typeof window === "undefined" || !("AudioContext" in window)) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const start = ctx.currentTime + 0.01;
    for (const n of CUES[cue]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = n.type ?? "sine";
      osc.frequency.value = n.freq;
      const t = start + n.at;
      const peak = n.gain ?? 0.08;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(peak, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + n.dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + n.dur + 0.02);
    }
  } catch {
    // audio unavailable: stay silent
  }
}

const VIBRATION: Partial<Record<Cue, number | number[]>> = {
  miss: 40,
  win: [30, 40, 30],
  lose: [80, 60, 120],
};

/** Haptic feedback where supported (mostly Android browsers). */
export function vibrate(cue: Cue) {
  const pattern = VIBRATION[cue];
  if (pattern !== undefined && typeof navigator !== "undefined") navigator.vibrate?.(pattern);
}
