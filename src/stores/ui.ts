import { create } from "zustand";
import { persist } from "zustand/middleware";
import { uid } from "@/lib/rng";

export type Accent = "ember" | "volt" | "ion" | "bloom" | "aurum";

export const ACCENTS: { id: Accent; name: string; hex: string }[] = [
  { id: "ember", name: "Ember", hex: "#ff6b2c" },
  { id: "volt", name: "Volt", hex: "#c4f542" },
  { id: "ion", name: "Ion", hex: "#46b6ff" },
  { id: "bloom", name: "Bloom", hex: "#ff5cd1" },
  { id: "aurum", name: "Aurum", hex: "#ffc53d" },
];

export type Panel = "activity" | "notifications" | "messages" | null;
export type ModalId = "new-build" | "join-guild" | "shortcuts" | "add-server" | null;

export interface Toast {
  id: string;
  title: string;
  body?: string;
  tone?: "default" | "ok" | "warn" | "bad";
  action?: { label: string; run: () => void };
  ttl?: number;
  /** Small picture instead of the tone icon (e.g. a guild build icon); falls back if it fails. */
  image?: string;
}

export interface Prefs {
  accent: Accent;
  surface: "oled" | "dim";
  motion: "full" | "reduced";
  afterLaunch: "hide" | "minimize" | "keep";
  defaultMemoryMB: number;
  defaultJava: "auto" | "17" | "21";
  autoJava: boolean;
  concurrentDownloads: number;
  music: boolean;
  startOnBoot: boolean;
  autoUpdate: boolean;
  weeklyBackups: boolean;
  notifyUpdates: boolean;
  notifyFriends: boolean;
  notifyGuild: boolean;
  osNotifications: boolean;
  telemetry: boolean;
  /** Tenor API key for the GIF picker (empty = GIF search off). */
  tenorKey: string;
  /** Discord server shown on Home (id or widget link). */
  discordSource: string;
  /** Splash screen on start. */
  splash: boolean;
  /** Bottom-right status tray. */
  tray: boolean;
}

const DEFAULT_PREFS: Prefs = {
  accent: "ember",
  surface: "oled",
  motion: "full",
  afterLaunch: "hide",
  defaultMemoryMB: 6144,
  defaultJava: "auto",
  autoJava: true,
  concurrentDownloads: 3,
  music: false,
  startOnBoot: false,
  autoUpdate: true,
  weeklyBackups: true,
  notifyUpdates: true,
  notifyFriends: true,
  notifyGuild: true,
  osNotifications: false,
  telemetry: false,
  tenorKey: "",
  discordSource: "",
  splash: true,
  tray: true,
};

interface UiState {
  prefs: Prefs;
  setPref: <K extends keyof Prefs>(key: K, value: Prefs[K]) => void;
  palette: boolean;
  setPalette: (open: boolean) => void;
  panel: Panel;
  togglePanel: (p: Exclude<Panel, null>) => void;
  openPanel: (p: Exclude<Panel, null>) => void;
  closePanel: () => void;
  modal: ModalId;
  openModal: (m: Exclude<ModalId, null>) => void;
  closeModal: () => void;
  toasts: Toast[];
  toast: (t: Omit<Toast, "id">) => string;
  dismiss: (id: string) => void;
  connection: "online" | "offline";
  setConnection: (c: "online" | "offline") => void;
  dmThread: string | null;
  setDmThread: (id: string | null) => void;
}

export const useUi = create<UiState>()(
  persist(
    (set, get) => ({
      prefs: DEFAULT_PREFS,
      setPref: (key, value) => set((s) => ({ prefs: { ...s.prefs, [key]: value } })),
      palette: false,
      setPalette: (open) => set({ palette: open }),
      panel: null,
      togglePanel: (p) => set((s) => ({ panel: s.panel === p ? null : p })),
      openPanel: (p) => set({ panel: p }),
      closePanel: () => set({ panel: null }),
      modal: null,
      openModal: (m) => set({ modal: m, palette: false }),
      closeModal: () => set({ modal: null }),
      toasts: [],
      toast: (t) => {
        const id = uid("toast");
        set((s) => ({ toasts: [...s.toasts, { ...t, id }].slice(-4) }));
        const ttl = t.ttl ?? (t.action ? 7000 : 4200);
        window.setTimeout(() => get().dismiss(id), ttl);
        return id;
      },
      dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
      connection: "online",
      setConnection: (c) => set({ connection: c }),
      dmThread: null,
      setDmThread: (id) => set({ dmThread: id }),
    }),
    {
      name: "cultforge.gen3.ui",
      partialize: (s) => ({ prefs: s.prefs }),
      merge: (persisted, current) => ({
        ...current,
        prefs: { ...DEFAULT_PREFS, ...((persisted as { prefs?: Partial<Prefs> } | undefined)?.prefs ?? {}) },
      }),
    },
  ),
);

export const toast = (t: Omit<Toast, "id">) => useUi.getState().toast(t);
