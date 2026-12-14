/**
 * One gate for notifications: per-type switches, quiet hours, the chime
 * (Web Audio, volume from settings), sound captions and system
 * notifications while the launcher is in the background.
 */
import { create } from "zustand";
import { opts } from "@/backend/options";
import { native } from "@/backend/tauri";
import { toast, useUi, type Prefs, type Toast } from "@/stores/ui";
import { CHIMES, chimeGain, type NotifyKind } from "./chimes";

export type { NotifyKind } from "./chimes";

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

export function inQuietHours(p: Pick<Prefs, "quietHours" | "quietStart" | "quietEnd">, hour = new Date().getHours()): boolean {
  if (!p.quietHours || p.quietStart === p.quietEnd) return false;
  return p.quietStart < p.quietEnd ? hour >= p.quietStart && hour < p.quietEnd : hour >= p.quietStart || hour < p.quietEnd;
}

let ctx: AudioContext | null = null;
let lastChime = 0;

/**
 * The shared audio context. Chromium (WebView2) creates it suspended until the
 * page has had a click or key press, and nothing resumed it, so chimes were
 * silent; it's resumed on every use and unlocked at the first interaction.
 */
function audio(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
  } catch {
    return null; // no audio device
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}
if (typeof window !== "undefined") for (const ev of ["pointerdown", "keydown"]) window.addEventListener(ev, () => void audio(), { once: true, capture: true });

/** Play a kind's chime: soft bell notes (sine + quiet overtones, low-passed), under half a second. */
export function chime(kind: NotifyKind, volume: number) {
  const now = performance.now();
  if (now - lastChime < 350) return; // a burst of notifications gets one chime
  lastChime = now;
  const ac = audio();
  if (!ac || volume <= 0) return;
  const play = () => {
    const t = ac.currentTime + 0.01;
    const out = ac.createGain();
    out.gain.value = chimeGain(volume);
    const soften = ac.createBiquadFilter();
    soften.type = "lowpass";
    soften.frequency.value = 4200;
    soften.connect(out);
    out.connect(ac.destination);
    for (const n of CHIMES[kind]) {
      const env = ac.createGain();
      env.connect(soften);
      env.gain.setValueAtTime(0.0001, t + n.at);
      env.gain.exponentialRampToValueAtTime(n.g, t + n.at + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, t + n.at + n.len);
      for (const [mul, g] of [[1, 1], [2.01, 0.18], [3, 0.05]] as const) {
        const o = ac.createOscillator();
        const part = ac.createGain();
        o.type = "sine";
        o.frequency.value = n.f * mul;
        part.gain.value = g;
        o.connect(part).connect(env);
        o.start(t + n.at);
        o.stop(t + n.at + n.len + 0.02);
      }
    }
  };
  if (ac.state === "running") play();
  else ac.resume().then(play, () => {});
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
  // The system toast is silent (os_toast.rs): the chime above is the one sound.
  if (native && p.osNotifications && (document.hidden || !document.hasFocus())) void opts.osNotify(t.title, t.body ?? "", tag).catch(() => {});
  return true;
}

/** Test button in settings: one chime (each press plays the next kind) with its caption. */
let testIndex = 0;
export function testChime() {
  const p = useUi.getState().prefs;
  const kinds = Object.keys(CHIMES) as NotifyKind[];
  const kind = kinds[testIndex++ % kinds.length];
  lastChime = 0;
  chime(kind, p.soundVolume);
  if (p.soundCaptions) caption(SOUND_LABEL[kind]);
}
