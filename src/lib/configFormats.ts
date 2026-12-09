/**
 * Small, tolerant parsers for game and mod settings files. Every parser
 * records where each value sits in the source text, so edits splice just that
 * value and keep comments, ordering and formatting intact (no re-serialising).
 *
 * Formats: options.txt (`key:value`), TOML, JSON / JSON5, .properties,
 * INI-like key/value files and old Forge .cfg. YAML and SNBT stay raw text.
 */

export type ConfigFormat = "options" | "toml" | "json" | "properties" | "kv" | "forgecfg" | "raw";
export type ValueType = "bool" | "int" | "float" | "string" | "list" | "raw";

export interface ConfigEntry {
  /** Unique within the file: section path + key. */
  id: string;
  key: string;
  /** Display path of the enclosing section ("" at top level). */
  section: string;
  type: ValueType;
  /** Logical value: strings unquoted and unescaped; lists and raw values are their source text. */
  value: string;
  hint?: string;
  min?: number;
  max?: number;
  choices?: string[];
  /** Span of the value's source text. */
  start: number;
  end: number;
  /** Quote style of a string value ("" when unquoted). */
  quote?: string;
}

export interface ParsedConfig {
  format: ConfigFormat;
  entries: ConfigEntry[];
  /** Set when the file couldn't be parsed; edit it as text. */
  error?: string;
}

export const FORMAT_LABEL: Record<ConfigFormat, string> = {
  options: "options.txt",
  toml: "TOML",
  json: "JSON",
  properties: "Properties",
  kv: "Key/value",
  forgecfg: "Forge cfg",
  raw: "Text",
};

const ext = (path: string) => path.toLowerCase().split(".").pop() ?? "";

export function formatOf(path: string, text = ""): ConfigFormat {
  const name = path.toLowerCase().split("/").pop() ?? "";
  if (name === "options.txt" || name === "optionsof.txt") return "options";
  switch (ext(path)) {
    case "toml":
      return "toml";
    case "json":
    case "json5":
      return "json";
    case "properties":
      return "properties";
    case "ini":
      return "kv";
    case "cfg":
      return /^\s*[BIDS]:\S/m.test(text) ? "forgecfg" : "kv";
    case "txt":
      // optionsshaders.txt and shaderpacks/<pack>.txt are key=value.
      return "properties";
    default:
      return "raw";
  }
}

/* ------------------------------------------------------------------ helpers */

interface Line {
  text: string;
  start: number;
}

function lines(text: string): Line[] {
  const out: Line[] = [];
  let pos = 0;
  while (pos <= text.length) {
    const nl = text.indexOf("\n", pos);
    const endRaw = nl === -1 ? text.length : nl;
    const end = endRaw > pos && text[endRaw - 1] === "\r" ? endRaw - 1 : endRaw;
    out.push({ text: text.slice(pos, end), start: pos });
    if (nl === -1) break;
    pos = nl + 1;
  }
  return out;
}

const INT_RE = /^[+-]?(\d[\d_]*|0x[\da-fA-F_]+|0o[0-7_]+|0b[01_]+)$/;
const FLOAT_RE = /^[+-]?(\d[\d_]*)?(\.\d[\d_]*)?([eE][+-]?\d+)?$|^[+-]?(inf|nan)$/;

function scalarType(v: string): ValueType {
  if (v === "true" || v === "false") return "bool";
  if (INT_RE.test(v)) return "int";
  if (v !== "" && v !== "." && /\d|inf|nan/.test(v) && FLOAT_RE.test(v)) return "float";
  return "string";
}

/** Pull "Range: a ~ b" and "Allowed Values: x, y" out of Forge-style comments. */
function hintMeta(comments: string[]): Pick<ConfigEntry, "hint" | "min" | "max" | "choices"> {
  const keep: string[] = [];
  let min: number | undefined;
  let max: number | undefined;
  let choices: string[] | undefined;
  for (const c of comments) {
    const range = c.match(/range:\s*(-?[\d.eE+-]+)\s*~\s*(-?[\d.eE+-]+)/i);
    const gt = c.match(/range:\s*>\s*(-?[\d.eE+-]+)/i);
    const allowed = c.match(/allowed values:\s*(.+)$/i);
    const cfgRange = c.match(/\[range:\s*(-?[\d.eE+-]+)\s*~\s*(-?[\d.eE+-]+)/i);
    if (cfgRange) {
      min = Number(cfgRange[1]);
      max = Number(cfgRange[2]);
      keep.push(c.replace(/\s*\[(range|default):[^\]]*\]/gi, "").trim());
    } else if (range) {
      min = Number(range[1]);
      max = Number(range[2]);
    } else if (gt) {
      min = Number(gt[1]);
    } else if (allowed) {
      choices = allowed[1]
        .split(",")
        .map((s) => s.trim().replace(/^"|"$/g, ""))
        .filter(Boolean);
    } else if (c.trim() && !/^default:/i.test(c.trim())) {
      keep.push(c.replace(/\s*\[default:[^\]]*\]/i, "").trim());
    }
  }
  // Huge ranges (Integer.MAX_VALUE) are just "any number".
  if (min !== undefined && max !== undefined && (!Number.isFinite(min) || !Number.isFinite(max) || max - min > 1e7)) {
    min = undefined;
    max = undefined;
  }
  return { hint: keep.filter(Boolean).join(" ") || undefined, min, max, choices };
}

function unquote(raw: string): { value: string; quote: string } {
  if (raw.length >= 2 && raw[0] === '"' && raw[raw.length - 1] === '"') {
    try {
      return { value: JSON.parse(raw) as string, quote: '"' };
    } catch {
      return { value: raw.slice(1, -1), quote: '"' };
    }
  }
  if (raw.length >= 2 && raw[0] === "'" && raw[raw.length - 1] === "'") return { value: raw.slice(1, -1), quote: "'" };
  return { value: raw, quote: "" };
}

function uniqueId(seen: Map<string, number>, id: string) {
  const n = seen.get(id) ?? 0;
  seen.set(id, n + 1);
  return n ? `${id}#${n + 1}` : id;
}

/* ------------------------------------------------------------- options.txt */

function parseOptions(text: string): ConfigEntry[] {
  const out: ConfigEntry[] = [];
  const seen = new Map<string, number>();
  for (const ln of lines(text)) {
    const i = ln.text.indexOf(":");
    if (i <= 0) continue;
    const key = ln.text.slice(0, i);
    const raw = ln.text.slice(i + 1);
    const start = ln.start + i + 1;
    const end = ln.start + ln.text.length;
    let type: ValueType = scalarType(raw);
    let value = raw;
    let quote = "";
    if (raw.startsWith("[")) type = "list";
    else if (raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2) {
      ({ value, quote } = unquote(raw));
      type = value === "true" || value === "false" ? "bool" : "string";
    }
    out.push({ id: uniqueId(seen, key), key, section: "", type, value, start, end, quote });
  }
  return out;
}

/* -------------------------------------------------------------- properties */

function parseProperties(text: string): ConfigEntry[] {
  const out: ConfigEntry[] = [];
  const seen = new Map<string, number>();
  let comments: string[] = [];
  const ls = lines(text);
  for (let li = 0; li < ls.length; li++) {
    const ln = ls[li];
    const t = ln.text.trimStart();
    if (!t) {
      comments = [];
      continue;
    }
    if (t[0] === "#" || t[0] === "!") {
      comments.push(t.slice(1).trim());
      continue;
    }
    const lead = ln.text.length - t.length;
    let sep = -1;
    for (let i = 0; i < t.length; i++) {
      if (t[i] === "\\") {
        i++;
        continue;
      }
      if (t[i] === "=" || t[i] === ":") {
        sep = i;
        break;
      }
    }
    if (sep <= 0) {
      comments = [];
      continue;
    }
    const key = t.slice(0, sep).trim();
    let vs = sep + 1;
    while (vs < t.length && (t[vs] === " " || t[vs] === "\t")) vs++;
    const start = ln.start + lead + vs;
    let end = ln.start + ln.text.length;
    let raw = t.slice(vs);
    let type: ValueType = scalarType(raw.trim());
    // Continuation lines: keep the whole thing as raw text.
    if (/(^|[^\\])(\\\\)*\\$/.test(ln.text)) {
      while (li + 1 < ls.length && /(^|[^\\])(\\\\)*\\$/.test(ls[li].text)) li++;
      end = ls[li].start + ls[li].text.length;
      raw = text.slice(start, end);
      type = "raw";
    }
    out.push({ id: uniqueId(seen, key), key, section: "", type, value: raw, start, end, quote: "", ...hintMeta(comments) });
    comments = [];
  }
  return out;
}

/* ----------------------------------------------------------- INI / generic */

function parseKv(text: string): ConfigEntry[] {
  const out: ConfigEntry[] = [];
  const seen = new Map<string, number>();
  let section = "";
  let comments: string[] = [];
  for (const ln of lines(text)) {
    const t = ln.text.trim();
    if (!t) {
      comments = [];
      continue;
    }
    if (t[0] === "#" || t[0] === ";" || t.startsWith("//")) {
      comments.push(t.replace(/^(#|;|\/\/)\s?/, ""));
      continue;
    }
    const sec = t.match(/^\[(.+)\]$/);
    if (sec) {
      section = sec[1].trim();
      comments = [];
      continue;
    }
    const lead = ln.text.length - ln.text.trimStart().length;
    const body = ln.text.slice(lead);
    let sep = body.indexOf("=");
    if (sep <= 0) sep = body.indexOf(":");
    if (sep <= 0) {
      comments = [];
      continue;
    }
    const key = body.slice(0, sep).trim();
    let vs = sep + 1;
    while (vs < body.length && (body[vs] === " " || body[vs] === "\t")) vs++;
    const rawFull = body.slice(vs);
    const raw = rawFull.trimEnd();
    const start = ln.start + lead + vs;
    const end = start + raw.length;
    const { value, quote } = unquote(raw);
    const type: ValueType = quote ? "string" : scalarType(raw);
    out.push({ id: uniqueId(seen, section ? `${section}.${key}` : key), key, section, type, value, start, end, quote, ...hintMeta(comments) });
    comments = [];
  }
  return out;
}

/* ------------------------------------------------------- Forge 1.12 .cfg */

function parseForgeCfg(text: string): ConfigEntry[] {
  const out: ConfigEntry[] = [];
  const seen = new Map<string, number>();
  const stack: string[] = [];
  let comments: string[] = [];
  const ls = lines(text);
  for (let li = 0; li < ls.length; li++) {
    const ln = ls[li];
    const t = ln.text.trim();
    if (!t) continue;
    if (t.startsWith("#")) {
      const c = t.replace(/^#+\s?/, "");
      if (!/^#+$/.test(t)) comments.push(c);
      continue;
    }
    if (t === "}") {
      stack.pop();
      comments = [];
      continue;
    }
    const cat = t.match(/^"?([^"{]+?)"?\s*\{$/);
    if (cat) {
      stack.push(cat[1].trim());
      comments = [];
      continue;
    }
    const m = ln.text.match(/^(\s*)([BIDS]):("[^"]*"|[^=<]+?)\s*(=|<)\s?/);
    if (!m) {
      comments = [];
      continue;
    }
    const key = m[3].replace(/^"|"$/g, "");
    const section = stack.join(" / ");
    const id = uniqueId(seen, section ? `${section}.${key}` : key);
    if (m[4] === "<") {
      // S:list < ... > spans lines until a lone ">".
      let j = li + 1;
      while (j < ls.length && ls[j].text.trim() !== ">") j++;
      const start = ln.start + ln.text.length;
      const end = j < ls.length ? ls[j].start : text.length;
      out.push({ id, key, section, type: "raw", value: text.slice(start, end), start, end, quote: "", ...hintMeta(comments) });
      li = j;
    } else {
      const start = ln.start + m[0].length;
      const end = ln.start + ln.text.trimEnd().length;
      const value = text.slice(start, end);
      const type: ValueType = m[2] === "B" ? "bool" : m[2] === "I" ? "int" : m[2] === "D" ? "float" : "string";
      out.push({ id, key, section, type: type === "bool" && value !== "true" && value !== "false" ? "string" : type, value, start, end, quote: "", ...hintMeta(comments) });
    }
    comments = [];
  }
  return out;
}

/* -------------------------------------------------------------------- TOML */

/** End index (exclusive) of a quoted string starting at `i`, or -1. */
function stringEnd(s: string, i: number): number {
  const q = s[i];
  if (s.startsWith(q.repeat(3), i)) {
    const close = s.indexOf(q.repeat(3), i + 3);
    if (close === -1) return -1;
    let e = close + 3;
    while (s[e] === q) e++; // """a"""" is legal
    return e;
  }
  for (let j = i + 1; j < s.length; j++) {
    if (q === '"' && s[j] === "\\") {
      j++;
      continue;
    }
    if (s[j] === q) return j + 1;
    if (s[j] === "\n") return -1;
  }
  return -1;
}

/** End of a bracketed value ([..] or {..}) starting at `i`, skipping strings and comments. */
function bracketEnd(s: string, i: number): number {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    const ch = s[j];
    if (ch === '"' || ch === "'") {
      const e = stringEnd(s, j);
      if (e === -1) return -1;
      j = e - 1;
    } else if (ch === "#") {
      const nl = s.indexOf("\n", j);
      if (nl === -1) return -1;
      j = nl;
    } else if (ch === "[" || ch === "{") depth++;
    else if (ch === "]" || ch === "}") {
      depth--;
      if (depth === 0) return j + 1;
    }
  }
  return -1;
}

function tomlKeyParts(raw: string): string[] {
  const parts: string[] = [];
  let i = 0;
  while (i < raw.length) {
    while (raw[i] === " " || raw[i] === "\t") i++;
    if (raw[i] === '"' || raw[i] === "'") {
      const e = stringEnd(raw, i);
      if (e === -1) break;
      parts.push(unquote(raw.slice(i, e)).value);
      i = e;
    } else {
      let j = i;
      while (j < raw.length && raw[j] !== ".") j++;
      parts.push(raw.slice(i, j).trim());
      i = j;
    }
    while (raw[i] === " " || raw[i] === "\t") i++;
    if (raw[i] === ".") i++;
  }
  return parts.filter((p) => p !== "");
}

function parseToml(text: string): ConfigEntry[] {
  const out: ConfigEntry[] = [];
  const seen = new Map<string, number>();
  const tableCount = new Map<string, number>();
  let section = "";
  let comments: string[] = [];
  let pos = 0;
  while (pos < text.length) {
    const nl = text.indexOf("\n", pos);
    const lineEnd = nl === -1 ? text.length : nl;
    const line = text.slice(pos, lineEnd).replace(/\r$/, "");
    const t = line.trim();
    const lead = line.length - line.trimStart().length;
    let next = nl === -1 ? text.length : nl + 1;

    if (!t) comments = [];
    else if (t[0] === "#") comments.push(t.replace(/^#+\s?/, ""));
    else if (t.startsWith("[[")) {
      const name = tomlKeyParts(t.slice(2, t.indexOf("]]"))).join(".");
      const n = tableCount.get(name) ?? 0;
      tableCount.set(name, n + 1);
      section = `${name}[${n}]`;
      comments = [];
    } else if (t[0] === "[") {
      const close = t.lastIndexOf("]");
      section = tomlKeyParts(t.slice(1, close)).join(".");
      comments = [];
    } else {
      // key = value
      let i = pos + lead;
      let eq = -1;
      while (i < lineEnd) {
        const ch = text[i];
        if (ch === '"' || ch === "'") {
          const e = stringEnd(text, i);
          if (e === -1) break;
          i = e;
          continue;
        }
        if (ch === "=") {
          eq = i;
          break;
        }
        i++;
      }
      if (eq !== -1) {
        const parts = tomlKeyParts(text.slice(pos + lead, eq));
        let vs = eq + 1;
        while (text[vs] === " " || text[vs] === "\t") vs++;
        const ch = text[vs];
        const start = vs;
        let end = -1;
        let type: ValueType = "raw";
        let value = "";
        let quote = "";
        if (ch === '"' || ch === "'") {
          end = stringEnd(text, vs);
          if (end !== -1) {
            const src = text.slice(vs, end);
            if (src.startsWith(ch.repeat(3))) {
              type = "raw";
              value = src;
            } else {
              ({ value, quote } = unquote(src));
              type = "string";
            }
          }
        } else if (ch === "[" || ch === "{") {
          end = bracketEnd(text, vs);
          if (end !== -1) {
            value = text.slice(vs, end);
            type = ch === "[" ? "list" : "raw";
          }
        } else {
          let j = vs;
          while (j < lineEnd && text[j] !== "#") j++;
          const src = text.slice(vs, j).replace(/\r$/, "").trimEnd();
          end = vs + src.length;
          value = src;
          type = scalarType(src);
          if (type === "string") type = "raw"; // dates and the like
        }
        if (end === -1) {
          // Unterminated value: give up on the rest of the file.
          throw new Error(`Couldn't read the value of "${parts.join(".")}"`);
        }
        const key = parts[parts.length - 1] ?? "";
        const sec = [section, ...parts.slice(0, -1)].filter(Boolean).join(".");
        out.push({
          id: uniqueId(seen, sec ? `${sec}.${key}` : key),
          key,
          section: sec,
          type,
          value,
          start,
          end,
          quote,
          ...hintMeta(comments),
        });
        comments = [];
        if (end > lineEnd) {
          const after = text.indexOf("\n", end);
          next = after === -1 ? text.length : after + 1;
        }
      } else comments = [];
    }
    pos = next;
  }
  return out;
}

/* ------------------------------------------------------------- JSON / JSON5 */

class JsonReader {
  i = 0;
  out: ConfigEntry[] = [];
  lastComment = "";
  private readonly s: string;
  constructor(s: string) {
    this.s = s;
  }

  fail(msg: string): never {
    const upto = this.s.slice(0, this.i);
    const line = upto.split("\n").length;
    throw new Error(`${msg} on line ${line}`);
  }

  ws() {
    const s = this.s;
    for (;;) {
      const ch = s[this.i];
      if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "﻿") this.i++;
      else if (ch === "/" && s[this.i + 1] === "/") {
        const nl = s.indexOf("\n", this.i);
        const end = nl === -1 ? s.length : nl;
        this.lastComment = s.slice(this.i + 2, end).trim();
        this.i = end;
      } else if (ch === "/" && s[this.i + 1] === "*") {
        const close = s.indexOf("*/", this.i + 2);
        if (close === -1) this.fail("Unclosed comment");
        this.lastComment = s
          .slice(this.i + 2, close)
          .replace(/^\s*\*+/gm, "")
          .trim();
        this.i = close + 2;
      } else if (ch === "#") {
        // Some mods write # comments in .json5.
        const nl = s.indexOf("\n", this.i);
        const end = nl === -1 ? s.length : nl;
        this.lastComment = s.slice(this.i + 1, end).trim();
        this.i = end;
      } else return;
    }
  }

  str(): { value: string; quote: string } {
    const s = this.s;
    const q = s[this.i];
    let j = this.i + 1;
    let v = "";
    while (j < s.length && s[j] !== q) {
      if (s[j] === "\\") {
        const e = s[j + 1];
        const map: Record<string, string> = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", "0": "\0" };
        if (e === "u") {
          v += String.fromCharCode(parseInt(s.slice(j + 2, j + 6), 16));
          j += 6;
          continue;
        }
        if (e === "\n") {
          j += 2;
          continue;
        }
        v += map[e] ?? e;
        j += 2;
        continue;
      }
      v += s[j];
      j++;
    }
    if (j >= s.length) this.fail("Unclosed string");
    this.i = j + 1;
    return { value: v, quote: q };
  }

  key(): string {
    const s = this.s;
    const ch = s[this.i];
    if (ch === '"' || ch === "'") return this.str().value;
    const m = s.slice(this.i).match(/^[A-Za-z0-9_$\-.]+/);
    if (!m) this.fail("Expected a key");
    this.i += m[0].length;
    return m[0];
  }

  value(path: string[], hint: string) {
    this.ws();
    const s = this.s;
    const ch = s[this.i];
    const start = this.i;
    const key = path[path.length - 1] ?? "";
    const section = path.slice(0, -1).join(" / ");
    const id = path.join("/");
    if (ch === "{") {
      this.i++;
      for (;;) {
        this.lastComment = "";
        this.ws();
        if (s[this.i] === "}") {
          this.i++;
          return;
        }
        const h = this.lastComment;
        const k = this.key();
        this.ws();
        if (s[this.i] !== ":") this.fail(`Expected ":" after "${k}"`);
        this.i++;
        this.value([...path, k], h);
        this.ws();
        if (s[this.i] === ",") this.i++;
        else if (s[this.i] !== "}") this.fail("Expected , or }");
      }
    }
    if (ch === "[") {
      const before = this.out.length;
      let primitive = true;
      this.i++;
      let n = 0;
      for (;;) {
        this.ws();
        if (s[this.i] === "]") {
          this.i++;
          break;
        }
        if (s[this.i] === "{" || s[this.i] === "[") primitive = false;
        this.value([...path, String(n++)], "");
        this.ws();
        if (s[this.i] === ",") this.i++;
        else if (s[this.i] !== "]") this.fail("Expected , or ]");
      }
      if (primitive) {
        this.out.length = before;
        this.out.push({ id, key, section, type: "list", value: s.slice(start, this.i), start, end: this.i, quote: "", hint: hint || undefined });
      }
      return;
    }
    if (ch === '"' || ch === "'") {
      const { value, quote } = this.str();
      this.out.push({ id, key, section, type: "string", value, start, end: this.i, quote, hint: hint || undefined });
      return;
    }
    const m = s.slice(this.i).match(/^(true|false|null|[+-]?(Infinity|NaN|0x[\da-fA-F]+|(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?))/);
    if (!m) this.fail("Unexpected character");
    this.i += m[0].length;
    const v = m[0];
    const type: ValueType = v === "true" || v === "false" ? "bool" : v === "null" ? "raw" : /^[+-]?\d+$|^0x/.test(v) ? "int" : "float";
    this.out.push({ id, key, section, type, value: v, start, end: this.i, quote: "", hint: hint || undefined });
  }
}

function parseJson(text: string): ConfigEntry[] {
  const r = new JsonReader(text);
  r.ws();
  if (r.i >= text.length) return [];
  r.value([], "");
  r.ws();
  if (r.i < text.length) r.fail("Unexpected text after the end");
  return r.out;
}

/* ------------------------------------------------------------------- public */

export function parseConfig(path: string, text: string): ParsedConfig {
  const format = formatOf(path, text);
  try {
    switch (format) {
      case "options":
        return { format, entries: parseOptions(text) };
      case "properties":
        return { format, entries: parseProperties(text) };
      case "kv":
        return { format, entries: parseKv(text) };
      case "forgecfg":
        return { format, entries: parseForgeCfg(text) };
      case "toml":
        return { format, entries: parseToml(text) };
      case "json":
        return { format, entries: parseJson(text) };
      default:
        return { format, entries: [] };
    }
  } catch (e) {
    return { format, entries: [], error: e instanceof Error ? e.message : String(e) };
  }
}

/** Source text for `value` in the style of `entry`. */
export function encodeValue(format: ConfigFormat, entry: ConfigEntry, value: string): string {
  if (entry.type !== "string" && !(entry.type === "bool" && entry.quote)) return value;
  const q = entry.quote ?? "";
  if (!q) return value;
  if (q === "'" && (format === "toml" || format === "json") && !value.includes("'") && !value.includes("\n")) return `'${value}'`;
  if (q === "'" && format === "json") return `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, "\\n")}'`;
  if (q === "'") return `'${value}'`;
  return JSON.stringify(value);
}

/** Replace one value, keeping everything else byte for byte. */
export function setValue(text: string, format: ConfigFormat, entry: ConfigEntry, value: string): string {
  return text.slice(0, entry.start) + encodeValue(format, entry, value) + text.slice(entry.end);
}

/** Apply several value changes at once (ids → logical values). */
export function setValues(text: string, path: string, changes: Record<string, string>): string {
  const parsed = parseConfig(path, text);
  const hits = parsed.entries.filter((e) => e.id in changes).sort((a, b) => b.start - a.start);
  let out = text;
  for (const e of hits) out = out.slice(0, e.start) + encodeValue(parsed.format, e, changes[e.id]) + out.slice(e.end);
  return out;
}

/**
 * Set a key in a flat key/value file (options.txt, .properties, shader option
 * files), appending it when missing.
 */
export function upsertFlat(text: string, path: string, key: string, value: string): string {
  const parsed = parseConfig(path, text);
  const hit = parsed.entries.find((e) => e.key === key && !e.section);
  if (hit) return setValue(text, parsed.format, hit, value);
  const sep = parsed.format === "options" ? ":" : "=";
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const body = text && !text.endsWith("\n") ? text + eol : text;
  return `${body}${key}${sep}${value}${eol}`;
}

/** Remove a key's line from a flat key/value file. */
export function removeFlat(text: string, path: string, key: string): string {
  const parsed = parseConfig(path, text);
  const hit = parsed.entries.find((e) => e.key === key && !e.section);
  if (!hit) return text;
  const lineStart = text.lastIndexOf("\n", hit.start - 1) + 1;
  const nl = text.indexOf("\n", hit.end);
  return text.slice(0, lineStart) + (nl === -1 ? "" : text.slice(nl + 1));
}

/** Flat map of id → logical value. */
export function valueMap(parsed: ParsedConfig): Map<string, ConfigEntry> {
  return new Map(parsed.entries.map((e) => [e.id, e]));
}

/** Compare two logical values the way the game would (1.0 == 1). */
export function sameValue(a: string, b: string): boolean {
  if (a === b) return true;
  const na = Number(a);
  const nb = Number(b);
  if (a.trim() !== "" && b.trim() !== "" && Number.isFinite(na) && Number.isFinite(nb)) return na === nb;
  return a.replace(/\s+/g, "") === b.replace(/\s+/g, "");
}
