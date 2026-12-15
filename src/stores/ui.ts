import { create } from "zustand";
import { persist } from "zustand/middleware";
import { uid } from "@/lib/rng";
import { cleanGame, cleanPref, DEFAULT_PREFS, migratePrefs, PREFS_VERSION, sanitizePrefs, type Accent, type Prefs } from "@/lib/options/prefsSchema";
import type { GameModel } from "@/lib/options/profiles";

export type { Accent, Prefs };
export { DEFAULT_PREFS };

export const ACCENTS: { id: Exclude<Accent, "custom">; name: string; hex: string }[] = [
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
  /** A quieter second button (e.g. "Later"); it closes the toast too. */
  secondary?: { label: string; run: () => void };
  ttl?: number;
  /** Small picture instead of the tone icon (e.g. a guild build icon); falls back if it fails. */
  image?: string;
}

interface UiState {
  prefs: Prefs;
  setPref: <K extends keyof Prefs>(key: K, value: Prefs[K]) => void;
  /** Change the game profiles (validated before it's stored). */
  setGame: (fn: (g: GameModel) => GameModel) => void;
  /** Put a group's options back to their defaults. */
  resetPrefs: (keys: (keyof Prefs)[]) => void;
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
      setPref: (key, value) => set((s) => ({ prefs: { ...s.prefs, [key]: cleanPref(key, value) } })),
      setGame: (fn) => set((s) => ({ prefs: { ...s.prefs, game: cleanGame(fn(s.prefs.game)) } })),
      resetPrefs: (keys) => set((s) => ({ prefs: { ...s.prefs, ...Object.fromEntries(keys.map((k) => [k, DEFAULT_PREFS[k]])) } })),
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
      version: PREFS_VERSION,
      partialize: (s) => ({ prefs: s.prefs }),
      migrate: (persisted, version) => ({ prefs: migratePrefs((persisted as { prefs?: unknown } | undefined)?.prefs, version) }),
      merge: (persisted, current) => ({
        ...current,
        prefs: sanitizePrefs((persisted as { prefs?: unknown } | undefined)?.prefs),
      }),
    },
  ),
);

export const toast = (t: Omit<Toast, "id">) => useUi.getState().toast(t);
