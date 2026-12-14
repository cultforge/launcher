/**
 * One gate for notifications: per-type switches, quiet hours, the chime
 * (Web Audio, volume from settings), sound captions and system
 * notifications while the launcher is in the background.
 */
import { create } from "zustand";
import { opts } from "@/backend/options";
import { native } from "@/backend/tauri";
import { toast, useUi, type Prefs, type Toast } from "@/stores/ui";

export type NotifyKind = "friends" | "messages" | "guild" | "servers" | "updates" | "downloads";

const SWITCH: Record<NotifyKind, keyof Prefs> = {
  friends: "notifyFriends",
  messages: "notifyMessages",
  guild: "notifyGuild",
  servers: "notifyServers",
  updates: "notifyUpdates",
  downloads: "notifyDownloads",
};

const SOUND_LABEL: Record<NotifyKind, string> = {
  friends: "Friend chime",
  messages: "Message chime",
  guild: "Guild chime",
  servers: "Server online chime",
  updates: "Update chime",
  downloads: "Download finished chime",
};

/** Two notes per kind, so they're told apart by ear. */
const NOTES: Record<NotifyKind, [number, number]> = {
  friends: [660, 880],
  messages: [784, 988],
  guild: [523, 784],
  servers: [440, 660],
  updates: [587, 880],
  downloads: [523, 659],
};

export function inQuietHours(p: Pick<Prefs, "quietHours" | "quietStart" | "quietEnd">, hour = new Date().getHours()): boolean {
  if (!p.quietHours || p.quietStart === p.quietEnd) return false;
  return p.quietStart < p.quietEnd ? hour >= p.quietStart && hour < p.quietEnd : hour >= p.quietStart || hour < p.quietEnd;
}

let ctx: AudioContext | null = null;
export function chime(kind: NotifyKind, volume: number) {
  try {
    ctx ??= new AudioContext();
    const t = ctx.currentTime;
    const gain = ctx.createGain();
    gain.connect(ctx.destination);
    const peak = Math.max(0, Math.min(1, volume / 100)) * 0.18;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(peak, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    NOTES[kind].forEach((f, i) => {
      const o = ctx!.createOscillator();
      o.type = "sine";
      o.frequency.value = f;
      o.connect(gain);
      o.start(t + i * 0.12);
      o.stop(t + 0.62);
    });
  } catch {
    /* no audio device */
  }
}

/* captions */
export const useCaptions = create<{ text: string | null; at: number }>()(() => ({ text: null, at: 0 }));
function caption(text: string) {
  const at = Date.now();
  useCaptions.setState({ text, at });
  window.setTimeout(() => useCaptions.getState().at === at && useCaptions.setState({ text: null }), 2600);
}

/** Show a notification if the person wants this kind now. Returns whether it showed. */
export function notify(kind: NotifyKind, t: Omit<Toast, "id">, tag: string = kind): boolean {
  const p = useUi.getState().prefs;
  if (!p[SWITCH[kind]]) return false;
  if (inQuietHours(p)) return false;
  toast(t);
  if (p.sounds && p.soundVolume > 0) {
    chime(kind, p.soundVolume);
    if (p.soundCaptions) caption(SOUND_LABEL[kind]);
  }
  if (native && p.osNotifications && (document.hidden || !document.hasFocus())) void opts.osNotify(t.title, t.body ?? "", tag).catch(() => {});
  return true;
}

/** Test button in settings: one chime with its caption. */
export function testChime() {
  const p = useUi.getState().prefs;
  chime("messages", p.soundVolume);
  if (p.soundCaptions) caption(SOUND_LABEL.messages);
}
