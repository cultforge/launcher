/**
 * JVM argument helpers: tokenising (the launcher splits on whitespace),
 * presets, merging and checks for conflicts and ordering mistakes.
 */

export const DEFAULT_JVM_ARGS = "-XX:+UnlockExperimentalVMOptions -XX:+UseG1GC -XX:G1NewSizePercent=20";

export interface JvmPreset {
  id: string;
  label: string;
  hint: string;
  args: string;
  minJava?: number;
}

export const JVM_PRESETS: JvmPreset[] = [
  {
    id: "default",
    label: "CultForge default",
    hint: "G1 with a larger young generation",
    args: DEFAULT_JVM_ARGS,
  },
  {
    id: "g1",
    label: "G1GC tuned",
    hint: "What the official launcher uses",
    args: "-XX:+UnlockExperimentalVMOptions -XX:+UseG1GC -XX:G1NewSizePercent=20 -XX:G1ReservePercent=20 -XX:MaxGCPauseMillis=50 -XX:G1HeapRegionSize=32M",
  },
  {
    id: "aikar",
    label: "Aikar's flags",
    hint: "Popular G1 tuning for big modpacks",
    args: "-XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:+AlwaysPreTouch -XX:G1NewSizePercent=30 -XX:G1MaxNewSizePercent=40 -XX:G1HeapRegionSize=8M -XX:G1ReservePercent=20 -XX:G1HeapWastePercent=5 -XX:G1MixedGCCountTarget=4 -XX:InitiatingHeapOccupancyPercent=15 -XX:G1MixedGCLiveThresholdPercent=90 -XX:G1RSetUpdatingPauseTimePercent=5 -XX:SurvivorRatio=32 -XX:+PerfDisableSharedMem -XX:MaxTenuringThreshold=1",
  },
  {
    id: "zgc",
    label: "ZGC generational",
    hint: "Very short pauses. Java 21 or newer",
    args: "-XX:+UseZGC -XX:+ZGenerational -XX:+AlwaysPreTouch -XX:+DisableExplicitGC",
    minJava: 21,
  },
  {
    id: "shenandoah",
    label: "Shenandoah",
    hint: "Low pauses on Java 17+ (not in Oracle builds)",
    args: "-XX:+UseShenandoahGC -XX:+AlwaysPreTouch -XX:+DisableExplicitGC",
    minJava: 17,
  },
];

/** Java reads options in order: an experimental one before its unlock flag stops the game from starting. */
const unlocks = (t: string) => /^-XX:\+Unlock\w+VMOptions$/.test(t);
export const unlockFirst = <T,>(items: T[], text: (t: T) => string): T[] => [...items.filter((t) => unlocks(text(t))), ...items.filter((t) => !unlocks(text(t)))];

export const tokenize = (s: string) => s.split(/\s+/).filter(Boolean);

/** The part that identifies a flag: "-XX:G1NewSizePercent=20" → "-XX:G1NewSizePercent", "-XX:+UseG1GC" → "-XX:UseG1GC". */
export function flagName(tok: string): string {
  if (/^-Xm[sxn]/.test(tok)) return tok.slice(0, 4);
  if (/^-Xss/.test(tok)) return "-Xss";
  const xx = tok.match(/^-XX:[+-]?([^=]+)/);
  if (xx) return `-XX:${xx[1]}`;
  const d = tok.match(/^-D([^=]+)/);
  if (d) return `-D${d[1]}`;
  return tok.split("=")[0];
}

const GC_RE = /^-XX:\+Use(G1|Z|Shenandoah|Parallel|ParallelOld|Serial|ConcMarkSweep|Epsilon)GC$/;
const EXPERIMENTAL = new Set([
  "G1NewSizePercent",
  "G1MaxNewSizePercent",
  "G1MixedGCLiveThresholdPercent",
  "G1RSetUpdatingPauseTimePercent",
  "EnableJVMCI",
  "UseJVMCICompiler",
  "UseEpsilonGC",
]);

export type TokenKind = "memory" | "gc" | "unlock" | "property" | "agent" | "flag" | "other";

export function tokenKind(tok: string): TokenKind {
  if (/^-Xm[sxn]|^-Xss/.test(tok)) return "memory";
  if (/^-XX:\+Unlock(Experimental|Diagnostic)VMOptions$/.test(tok)) return "unlock";
  if (GC_RE.test(tok) || /^-XX:[+-]?(G1|Z[A-Z]|Shenandoah|ParallelGC|MaxGCPause|InitiatingHeap|SurvivorRatio|MaxTenuring|ParallelRefProc|DisableExplicitGC)/.test(tok))
    return "gc";
  if (tok.startsWith("-D")) return "property";
  if (tok.startsWith("-javaagent")) return "agent";
  if (tok.startsWith("-")) return "flag";
  return "other";
}

export const KIND_LABEL: Record<TokenKind, string> = {
  memory: "Memory",
  gc: "GC",
  unlock: "Unlock",
  property: "Property",
  agent: "Agent",
  flag: "JVM",
  other: "Value",
};

export interface ArgIssue {
  /** Token indexes the issue points at (empty = whole list). */
  at: number[];
  tone: "warn" | "bad";
  text: string;
  /** Optional one-click fix: the new token list. */
  fix?: { label: string; tokens: string[] };
}

export function analyse(tokens: string[], opts: { java: number; memoryMB: number }): ArgIssue[] {
  const out: ArgIssue[] = [];
  const gcs = tokens.map((t, i) => [t, i] as const).filter(([t]) => GC_RE.test(t));
  if (gcs.length > 1) {
    out.push({
      at: gcs.map(([, i]) => i),
      tone: "bad",
      text: `${gcs.length} garbage collectors are selected. Java refuses to start with more than one.`,
      fix: { label: `Keep ${gcs[gcs.length - 1][0].replace(/^-XX:\+Use/, "")}`, tokens: tokens.filter((_, i) => !gcs.slice(0, -1).some(([, j]) => j === i)) },
    });
  }
  for (const [t, i] of gcs) {
    if (/ConcMarkSweep/.test(t) && opts.java >= 14) out.push({ at: [i], tone: "bad", text: "CMS was removed in Java 14. The game won't start with it." });
    if (/UseZGC/.test(t) && opts.java < 15) out.push({ at: [i], tone: "bad", text: `ZGC needs Java 15 or newer (this build uses Java ${opts.java}).` });
    if (/UseShenandoahGC/.test(t) && opts.java < 17) out.push({ at: [i], tone: "warn", text: "Shenandoah needs Java 17 or a build that includes it." });
  }
  const zgen = tokens.findIndex((t) => t === "-XX:+ZGenerational");
  if (zgen !== -1 && opts.java < 21) out.push({ at: [zgen], tone: "bad", text: "-XX:+ZGenerational needs Java 21 or newer." });
  if (zgen !== -1 && opts.java >= 24) out.push({ at: [zgen], tone: "warn", text: "From Java 24 ZGC is always generational; this flag is ignored." });

  const mem = tokens.map((t, i) => [t, i] as const).filter(([t]) => /^-Xm[sx]/.test(t));
  for (const [t, i] of mem) {
    out.push({
      at: [i],
      tone: "warn",
      text: `${t} overrides the memory slider (${opts.memoryMB / 1024} GB). Use the slider instead.`,
      fix: { label: "Remove it", tokens: tokens.filter((_, j) => j !== i) },
    });
  }

  // Same flag set twice: the last one wins.
  const seen = new Map<string, number[]>();
  tokens.forEach((t, i) => {
    if (GC_RE.test(t) || /^-Xm[sx]/.test(t)) return;
    const n = flagName(t);
    seen.set(n, [...(seen.get(n) ?? []), i]);
  });
  for (const [name, at] of seen) {
    if (at.length < 2) continue;
    const same = at.every((i) => tokens[i] === tokens[at[0]]);
    out.push({
      at,
      tone: "warn",
      text: same ? `${name} is listed ${at.length} times.` : `${name} is set ${at.length} times; the last one wins.`,
      fix: { label: same ? "Remove copies" : "Keep the last", tokens: tokens.filter((_, i) => !at.slice(0, -1).includes(i)) },
    });
  }

  // Experimental flags must come after the unlock flag.
  const unlock = tokens.indexOf("-XX:+UnlockExperimentalVMOptions");
  tokens.forEach((t, i) => {
    const m = t.match(/^-XX:[+-]?([A-Za-z0-9]+)/);
    if (!m || !EXPERIMENTAL.has(m[1])) return;
    if (unlock === -1) {
      out.push({
        at: [i],
        tone: "bad",
        text: `${flagName(t)} is experimental and needs -XX:+UnlockExperimentalVMOptions.`,
        fix: { label: "Add the unlock flag", tokens: ["-XX:+UnlockExperimentalVMOptions", ...tokens] },
      });
    } else if (unlock > i) {
      out.push({
        at: [i, unlock],
        tone: "bad",
        text: `${flagName(t)} comes before -XX:+UnlockExperimentalVMOptions. Move the unlock flag up.`,
        fix: { label: "Move it up", tokens: ["-XX:+UnlockExperimentalVMOptions", ...tokens.filter((_, j) => j !== unlock)] },
      });
    }
  });

  tokens.forEach((t, i) => {
    if (!t.startsWith("-")) out.push({ at: [i], tone: "warn", text: `"${t}" doesn't start with "-". Arguments are split on spaces, so values can't contain them.` });
    else if (t === "-cp" || t === "-classpath" || t.startsWith("-Djava.library.path")) out.push({ at: [i], tone: "bad", text: `${t} is set by the launcher. Overriding it breaks the game.` });
  });
  return out;
}

/** Merge a preset into the current args: preset flags replace same-named ones; other GCs go. */
export function mergeArgs(current: string[], preset: string[]): string[] {
  const presetGc = preset.find((t) => GC_RE.test(t));
  const names = new Set(preset.map(flagName));
  const kept = current.filter((t) => !names.has(flagName(t)) && !(presetGc && GC_RE.test(t)));
  // Keep the preset's own order (unlock flags first), then the rest.
  return [...preset, ...kept];
}
