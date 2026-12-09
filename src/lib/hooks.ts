import { useEffect, useRef, useState } from "react";

/** Re-renders every `ms` and returns the current time. */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

/**
 * Bind a keyboard combo such as "mod+k", "mod+shift+n", "alt+arrowleft", "?".
 * `mod` is Ctrl on Windows/Linux and Cmd on macOS.
 */
export function useHotkey(
  combo: string,
  handler: (e: KeyboardEvent) => void,
  opts: { allowInInput?: boolean; enabled?: boolean } = {},
) {
  const ref = useRef(handler);
  ref.current = handler;
  const { allowInInput = false, enabled = true } = opts;

  useEffect(() => {
    if (!enabled) return;
    const parts = combo.toLowerCase().split("+");
    const key = parts[parts.length - 1];
    const wantMod = parts.includes("mod");
    const wantShift = parts.includes("shift");
    const wantAlt = parts.includes("alt");

    const onKey = (e: KeyboardEvent) => {
      if (!allowInInput && isTyping(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod !== wantMod || e.altKey !== wantAlt) return;
      // "?" is produced with shift, so only enforce shift for letter/number keys.
      if (key.length === 1 && /[a-z0-9]/.test(key) && e.shiftKey !== wantShift) return;
      if (e.key.toLowerCase() !== key) return;
      e.preventDefault();
      ref.current(e);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [combo, allowInInput, enabled]);
}

/** Debounced "saved" indicator for autosaving forms. */
export function useSavedFlash(dep: unknown): boolean {
  const [saved, setSaved] = useState(false);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setSaved(true);
    const id = window.setTimeout(() => setSaved(false), 1600);
    return () => window.clearTimeout(id);
  }, [dep]);
  return saved;
}
