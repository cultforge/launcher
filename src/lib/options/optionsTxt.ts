/**
 * options.txt merge: read the instance's file, set only the keys CultForge
 * manages, keep every other line (unknown keys, mod keys, comments, order,
 * line endings) and write it back. Version differences handled here:
 * - before 1.16 graphics is `fancyGraphics:true|false`, from 1.16 `graphicsMode:0|1|2`;
 * - string options are JSON-quoted from 1.19 (`renderClouds:"true"`); an existing
 *   line's quoting always wins;
 * - key binds are names (`key.keyboard.w`) only from 1.13, and a file without a
 *   `version:` line is run through Minecraft's data fixers, so binds are skipped there.
 * Pure: imported by node tests (scripts/options.test.mjs).
 */

export interface MergeResult {
  text: string;
  /** Keys whose value changed. */
  changed: string[];
  /** Keys left out, with why. */
  skipped: { key: string; reason: string }[];
}

/** [minor, patch] of a "1.x.y" release; snapshots and odd ids count as new. */
export function mcMinor(mc: string): [number, number] {
  const m = /^1\.(\d+)(?:\.(\d+))?/.exec(mc.trim());
  return m ? [Number(m[1]), Number(m[2] ?? 0)] : [99, 0];
}
export const mcAtLeast = (mc: string, minor: number, patch = 0) => {
  const [a, b] = mcMinor(mc);
  return a > minor || (a === minor && b >= patch);
};

const STRING_KEYS = new Set(["renderClouds", "mainHand"]);

interface Line {
  key: string | null;
  value: string;
  raw: string;
}

function parse(text: string): Line[] {
  if (!text) return [];
  const lines = text.split(/\r?\n/);
  if (lines[lines.length - 1] === "") lines.pop();
  return lines.map((raw) => {
    const i = raw.indexOf(":");
    return i > 0 ? { key: raw.slice(0, i), value: raw.slice(i + 1), raw } : { key: null, value: "", raw };
  });
}

/** Value of a key as the game reads it (last line wins), unquoted. */
export function readOption(text: string, key: string): string | undefined {
  const hit = parse(text)
    .filter((l) => l.key === key)
    .pop();
  return hit ? unquote(hit.value) : undefined;
}

const unquote = (v: string) => (/^".*"$/.test(v) ? v.slice(1, -1).replace(/\\"/g, '"') : v);
const quote = (v: string) => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

/** Map managed values onto what this Minecraft version stores. */
export function adaptForVersion(values: Record<string, string>, mc: string): { values: Record<string, string>; skipped: { key: string; reason: string }[] } {
  const out: Record<string, string> = { ...values };
  const skipped: { key: string; reason: string }[] = [];
  if (!mcAtLeast(mc, 16)) {
    if (out.graphicsMode !== undefined) out.fancyGraphics = out.graphicsMode === "0" ? "false" : "true";
    delete out.graphicsMode;
  } else {
    delete out.fancyGraphics;
  }
  if (!mcAtLeast(mc, 13)) {
    for (const k of Object.keys(out)) {
      if (k.startsWith("key_")) {
        delete out[k];
        skipped.push({ key: k, reason: "Key binds use number codes before 1.13" });
      }
    }
    if (out.lang) out.lang = out.lang.replace(/_([a-z]+)$/, (_, c: string) => `_${c.toUpperCase()}`);
  }
  return { values: out, skipped };
}

/**
 * Merge `values` (file-format, unquoted) into `existing` (null = no file yet).
 * `caps` lower numeric keys to at most that value, whether they come from
 * `values` or are already in the file (e.g. a server's render distance cap).
 */
export function mergeOptions(existing: string | null, values: Record<string, string>, mc: string, caps: Record<string, number> = {}): MergeResult {
  const adapted = adaptForVersion(values, mc);
  const want = adapted.values;
  const skipped = [...adapted.skipped];
  const lines = parse(existing ?? "");
  const eol = existing && /\r\n/.test(existing) ? "\r\n" : "\n";
  const fresh = existing === null || !lines.some((l) => l.key === "version");
  if (fresh) {
    for (const k of Object.keys(want)) {
      if (!k.startsWith("key_")) continue;
      delete want[k];
      skipped.push({ key: k, reason: "Applied after the game has created options.txt" });
    }
  }
  for (const [k, cap] of Object.entries(caps)) {
    const cur = Number(want[k] ?? readOption(existing ?? "", k));
    if (Number.isFinite(cur) && cur > cap) want[k] = String(cap);
  }

  const lastIndex = new Map<string, number>();
  lines.forEach((l, i) => l.key && lastIndex.set(l.key, i));
  const changed: string[] = [];
  const quoted = (k: string, idx: number | undefined) => (idx !== undefined ? /^".*"$/.test(lines[idx].value) : STRING_KEYS.has(k) && mcAtLeast(mc, 19));

  for (const [k, v] of Object.entries(want)) {
    const idx = lastIndex.get(k);
    const value = quoted(k, idx) ? quote(v) : v;
    if (idx === undefined) {
      lines.push({ key: k, value, raw: `${k}:${value}` });
      changed.push(k);
    } else if (lines[idx].value !== value) {
      if (unquote(lines[idx].value) !== v) changed.push(k);
      lines[idx] = { key: k, value, raw: `${k}:${value}` };
    }
  }
  const text = lines.length ? lines.map((l) => l.raw).join(eol) + eol : "";
  return { text, changed, skipped };
}

/** Every key:value line as file-format values (unquoted), last line wins. */
export function optionValues(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const l of parse(text)) if (l.key) out[l.key.trim()] = unquote(l.value.trim());
  return out;
}

/* ------------------------------------------------------------ resource packs */

/** `resourcePacks:["vanilla","file/a.zip"]` → entries, lowest priority first. */
export function parsePackList(raw: string | undefined): string[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (Array.isArray(v)) return v.filter((x): x is string => typeof x === "string");
  } catch {
    /* fall through: lenient */
  }
  return [...raw.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\(.)/g, "$1"));
}

export const packEntry = (fileName: string) => `file/${fileName.replace(/\.disabled$/i, "")}`;

/**
 * Write the enabled packs (highest priority first, as the game's list shows
 * them) into resourcePacks, keeping built-in entries ("vanilla", mod packs)
 * that aren't files at the bottom.
 */
export function setPackOrder(existing: string | null, enabledTopFirst: string[]): string {
  const current = parsePackList(readOption(existing ?? "", "resourcePacks") ?? undefined);
  const builtIn = current.filter((p) => !p.startsWith("file/"));
  const list = [...(builtIn.length ? builtIn : ["vanilla"]), ...[...enabledTopFirst].reverse().map(packEntry)];
  const lines = parse(existing ?? "");
  const idx = lines.map((l) => l.key).lastIndexOf("resourcePacks");
  const value = JSON.stringify(list);
  const eol = existing && /\r\n/.test(existing) ? "\r\n" : "\n";
  if (idx === -1) lines.push({ key: "resourcePacks", value, raw: `resourcePacks:${value}` });
  else lines[idx] = { key: "resourcePacks", value, raw: `resourcePacks:${value}` };
  return lines.map((l) => l.raw).join(eol) + eol;
}

/** Enabled file packs, highest priority first. */
export function enabledPacks(existing: string | null): string[] {
  return parsePackList(readOption(existing ?? "", "resourcePacks") ?? undefined)
    .filter((p) => p.startsWith("file/"))
    .map((p) => p.slice(5))
    .reverse();
}

/** Every `key_*` line of a file (for saving a key bind profile). */
export function keyBinds(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const l of parse(text)) if (l.key?.startsWith("key_")) out[l.key] = l.value;
  return out;
}
