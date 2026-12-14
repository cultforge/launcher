/**
 * Launch arguments typed by the user (JVM arguments, wrapper command, Java
 * path). They are split here into arrays and checked; the Rust launcher
 * checks them again (launch.rs `check_jvm_args` / `check_wrapper`) and passes
 * them to the process as separate arguments, never through a shell.
 * Pure: imported by node tests (scripts/options.test.mjs).
 */

/** Split like a shell would for quoting only: "a b" and 'a b' stay one argument. No escapes, no expansion. */
export function splitArgs(s: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q: '"' | "'" | null = null;
  let has = false;
  for (const ch of s) {
    if (q) {
      if (ch === q) q = null;
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      q = ch;
      has = true;
    } else if (/\s/.test(ch)) {
      if (has || cur) out.push(cur);
      cur = "";
      has = false;
    } else {
      cur += ch;
      has = true;
    }
  }
  if (has || cur) out.push(cur);
  return out;
}

export interface Refused {
  arg: string;
  reason: string;
}

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

/** JVM options the launcher sets itself, or that run commands. */
function jvmRefusal(a: string): string | null {
  if (CONTROL.test(a)) return "has control characters";
  if (a.length > 2048) return "is too long";
  if (!a.startsWith("-")) return "isn't an option (options start with -)";
  if (/^-XX:\+?On(OutOfMemory)?Error=/i.test(a) || /^-XX:OnOutOfMemoryError/i.test(a)) return "runs a command";
  if (a === "-cp" || a === "-classpath" || a.startsWith("--class-path") || a === "-p" || a.startsWith("--module-path") || a === "-jar") return "is set by the launcher";
  if (a.startsWith("-Djava.library.path")) return "is set by the launcher";
  if (a.startsWith("@")) return "reads arguments from a file";
  if (/^-(agentpath|agentlib)[:=]|^-XX:(Flags=|VMOptionsFile)/i.test(a)) return "loads native code or another options file";
  return null;
}

export function checkJvmArgs(args: string[]): { ok: string[]; refused: Refused[] } {
  const ok: string[] = [];
  const refused: Refused[] = [];
  for (const a of args.slice(0, 128)) {
    const r = jvmRefusal(a);
    if (r) refused.push({ arg: a, reason: r });
    else ok.push(a);
  }
  if (args.length > 128) refused.push({ arg: `${args.length - 128} more`, reason: "too many arguments (128 at most)" });
  return { ok, refused };
}

const SHELLS = new Set(["cmd", "powershell", "pwsh", "sh", "bash", "zsh", "fish", "dash", "ksh", "csh", "tcsh", "wscript", "cscript", "mshta", "env", "sudo", "doas", "start"]);

/** Program name without folder or .exe/.com/.bat. */
const programName = (p: string) =>
  p
    .split(/[\\/]/)
    .pop()!
    .toLowerCase()
    .replace(/\.(exe|com|bat|cmd)$/, "");

/** A wrapper is a program plus its own arguments, e.g. `gamemoderun` or `prime-run`. Shells are refused. */
export function checkWrapper(args: string[]): Refused | null {
  if (!args.length) return null;
  if (args.length > 16) return { arg: args.join(" "), reason: "too many arguments (16 at most)" };
  const bad = args.find((a) => CONTROL.test(a) || /[;&|<>`$]/.test(a));
  if (bad !== undefined) return { arg: bad, reason: "has shell characters (; & | < > ` $), and wrappers don't run in a shell" };
  if (/\.(bat|cmd|ps1|vbs|js)$/i.test(args[0])) return { arg: args[0], reason: "scripts need a shell; point at a program instead" };
  if (SHELLS.has(programName(args[0]))) return { arg: args[0], reason: "is a shell; wrappers run the game directly" };
  return null;
}

/** A custom Java executable: an absolute path to java/javaw. */
export function checkJavaPath(p: string): string | null {
  const t = p.trim();
  if (!t) return null;
  if (CONTROL.test(t)) return "The path has control characters.";
  if (!/^([a-zA-Z]:[\\/]|\/|\\\\)/.test(t)) return "Use the full path, e.g. C:\\Program Files\\Java\\bin\\javaw.exe.";
  if (!/^javaw?(\.exe)?$/i.test(t.split(/[\\/]/).pop() ?? "")) return "Point at java or javaw (javaw.exe on Windows).";
  return null;
}
