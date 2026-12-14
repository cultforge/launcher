/**
 * Applies launcher options live: theme, accent, density, scale, text size,
 * contrast, focus rings, transparency (html data-attributes + CSS vars in
 * index.css), and pushes the desktop ones to Rust (window close, download
 * limits, start with the system). Mounted once in App.
 */
import { useEffect, useState } from "react";
import { nb } from "@/backend/native";
import { opts } from "@/backend/options";
import { native } from "@/backend/tauri";
import { toast, useUi, type Prefs } from "@/stores/ui";

const DENSITY: Record<Prefs["density"], string> = { compact: "0.22rem", comfortable: "0.25rem", spacious: "0.285rem" };

function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const fn = () => setOn(m.matches);
    m.addEventListener("change", fn);
    return () => m.removeEventListener("change", fn);
  }, [query]);
  return on;
}

/** Text height / font size of the UI font, so text can grow without moving layout. */
let aspect = 0;
function fontAspect(): number {
  if (aspect) return aspect;
  const probe = document.createElement("span");
  probe.style.cssText = "position:absolute;visibility:hidden;font-size:100px;height:1ex;line-height:1;width:1px";
  document.body.appendChild(probe);
  const h = probe.getBoundingClientRect().height;
  probe.remove();
  aspect = h > 20 && h < 80 ? h / 100 : 0.53;
  return aspect;
}

/** Black or white text on the custom accent, whichever reads better. */
function inkFor(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? "#0a0a0c" : "#ffffff";
}

export function reducedMotion(p: Prefs["motion"]): "always" | "never" | "user" {
  return p === "reduced" ? "always" : p === "full" ? "never" : "user";
}

export function useApplyPrefs() {
  const p = useUi((s) => s.prefs);
  const systemLight = useMedia("(prefers-color-scheme: light)");
  const light = p.theme === "light" || (p.theme === "system" && systemLight);

  useEffect(() => {
    const el = document.documentElement;
    el.dataset.accent = p.accent;
    el.dataset.surface = p.surface;
    el.dataset.theme = light ? "light" : "dark";
    el.dataset.motion = p.motion === "system" ? (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "reduced" : "full") : p.motion;
    el.dataset.contrast = p.highContrast ? "high" : "normal";
    el.dataset.focus = p.focusRings;
    el.dataset.glass = p.reduceTransparency ? "off" : "on";
    el.dataset.rail = p.railSide;
    if (p.accent === "custom") {
      el.style.setProperty("--a", p.accentCustom);
      el.style.setProperty("--a-ink", inkFor(p.accentCustom));
    } else {
      el.style.removeProperty("--a");
      el.style.removeProperty("--a-ink");
    }
    el.style.setProperty("--spacing", DENSITY[p.density]);
  }, [p.accent, p.accentCustom, p.surface, light, p.motion, p.highContrast, p.focusRings, p.reduceTransparency, p.railSide, p.density]);

  // Text size: font-size-adjust grows every font by the same factor, even px sizes.
  const textScale = Math.max(p.textScale, p.largeText ? 120 : 0) / 100;
  useEffect(() => {
    const apply = () => {
      document.documentElement.style.fontSizeAdjust = textScale === 1 ? "" : String(+(fontAspect() * textScale).toFixed(3));
    };
    if (textScale === 1) return apply();
    void document.fonts.ready.then(apply);
  }, [textScale]);

  // Interface scale: the webview's own zoom on desktop, CSS zoom in the browser preview.
  useEffect(() => {
    const z = p.uiScale / 100;
    if (native) {
      void import("@tauri-apps/api/webview").then(({ getCurrentWebview }) => getCurrentWebview().setZoom(z)).catch(() => {});
    } else {
      const el = document.documentElement;
      el.style.zoom = z === 1 ? "" : String(z);
      el.style.height = z === 1 ? "" : `${100 / z}vh`;
    }
  }, [p.uiScale]);

  /* desktop: Rust-side behaviour */
  useEffect(() => {
    if (native) void opts.setWindowBehaviour(p.closeToTray, p.confirmQuit).catch(() => {});
  }, [p.closeToTray, p.confirmQuit]);
  useEffect(() => {
    if (native) void opts.setDownloadLimits(p.concurrentDownloads, p.bandwidthKBps).catch(() => {});
  }, [p.concurrentDownloads, p.bandwidthKBps]);
  useEffect(() => {
    if (!native) return;
    void opts
      .autostartEnabled()
      .then((on) => (on === p.startOnBoot ? on : opts.setAutostart(p.startOnBoot)))
      .catch((e) => toast({ title: "Couldn't change start with the system", body: String(e instanceof Error ? e.message : e), tone: "bad" }));
  }, [p.startOnBoot]);
}

/** Once at start: hide to the tray when the OS started CultForge and the option is on. */
export async function startHiddenIfAsked() {
  if (!native || !useUi.getState().prefs.startMinimized) return;
  if (await opts.launchedAtLogin().catch(() => false)) {
    void nb.minimizeToTray().catch(() => {});
  }
}
