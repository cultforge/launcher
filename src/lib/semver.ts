/**
 * Semantic version compare (semver 2.0 precedence). Accepts a leading "v",
 * missing minor/patch ("1.2" = "1.2.0") and ignores build metadata ("+win").
 * Returns null when either side isn't a version, so callers never claim an
 * update they can't prove.
 */
export interface Version {
  core: [number, number, number];
  pre: (string | number)[];
}

const RE = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

export function parseVersion(v: string | null | undefined): Version | null {
  const m = String(v ?? "").trim().match(RE);
  if (!m) return null;
  return {
    core: [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)],
    pre: m[4] ? m[4].split(".").map((p) => (/^\d+$/.test(p) ? Number(p) : p)) : [],
  };
}

/** -1, 0 or 1 like a sort comparator; null when either isn't a version. */
export function compareVersions(a: string | null | undefined, b: string | null | undefined): -1 | 0 | 1 | null {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return null;
  for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i] < y.core[i] ? -1 : 1;
  // A pre-release sorts before the release it leads up to.
  if (!x.pre.length || !y.pre.length) return x.pre.length === y.pre.length ? 0 : x.pre.length ? -1 : 1;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i];
    const q = y.pre[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    if (p === q) continue;
    if (typeof p === "number" && typeof q === "number") return p < q ? -1 : 1;
    if (typeof p === "number") return -1;
    if (typeof q === "number") return 1;
    return p < q ? -1 : 1;
  }
  return 0;
}

/** The first CultAgent that answers relay requests (the remote controller). */
export const RELAY_MIN_AGENT = "0.2.4";

/** True only for a known version below RELAY_MIN_AGENT; unknown versions still get a try. */
export const agentTooOldForRelay = (version: string | null | undefined) => compareVersions(version, RELAY_MIN_AGENT) === -1;

/**
 * Should the launcher pop a toast for `latest`? Only for a version newer than the running
 * one that hasn't had its toast yet (shown once, or "Later" pressed: both snooze that version).
 */
export const updateToastDue = (latest: string | null | undefined, running: string | null | undefined, toasted: string | null | undefined) =>
  !!latest && latest !== toasted && compareVersions(running, latest) === -1;
