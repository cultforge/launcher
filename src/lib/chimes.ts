/**
 * Notification chimes, synthesized (no audio files). Each kind is a short
 * phrase of soft bell notes on one pentatonic palette, so they sound related
 * but are told apart by ear. Pure data; `notify.ts` plays it with Web Audio.
 */
export type NotifyKind = "friends" | "messages" | "guild" | "servers" | "updates" | "downloads";

/** One bell note: frequency (Hz), start and ring time (s), relative loudness. */
export interface Note {
  f: number;
  at: number;
  len: number;
  g: number;
}

const A5 = 880, C6 = 1046.5, D5 = 587.33, D6 = 1174.66, E6 = 1318.51, G5 = 783.99, B5 = 987.77, C5 = 523.25;

export const CHIMES: Record<NotifyKind, Note[]> = {
  // Two quick rising notes: a light "ding-ding".
  messages: [
    { f: A5, at: 0, len: 0.26, g: 0.8 },
    { f: E6, at: 0.085, len: 0.3, g: 0.7 },
  ],
  // An airy three-note arpeggio.
  friends: [
    { f: G5, at: 0, len: 0.22, g: 0.7 },
    { f: B5, at: 0.07, len: 0.22, g: 0.65 },
    { f: D6, at: 0.14, len: 0.28, g: 0.6 },
  ],
  // Warmer and lower: a small fanfare.
  guild: [
    { f: C5, at: 0, len: 0.24, g: 0.85 },
    { f: G5, at: 0.09, len: 0.24, g: 0.7 },
    { f: C6, at: 0.18, len: 0.28, g: 0.6 },
  ],
  // A rising fourth: something came up.
  servers: [
    { f: D5, at: 0, len: 0.24, g: 0.85 },
    { f: G5, at: 0.12, len: 0.32, g: 0.75 },
  ],
  updates: [
    { f: G5, at: 0, len: 0.24, g: 0.8 },
    { f: C6, at: 0.1, len: 0.3, g: 0.7 },
  ],
  // Settles downward: done.
  downloads: [
    { f: E6, at: 0, len: 0.22, g: 0.65 },
    { f: C6, at: 0.1, len: 0.34, g: 0.75 },
  ],
};

/** When the last note has faded (s). */
export const chimeLength = (notes: Note[]) => Math.max(...notes.map((n) => n.at + n.len));

/** Master gain for a 0–100 volume: quiet on purpose; notifications shouldn't startle. */
export const chimeGain = (volume: number) => Math.max(0, Math.min(1, volume / 100)) * 0.16;
