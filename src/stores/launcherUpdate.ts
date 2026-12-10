/**
 * "Check for updates": compares this launcher's version (from Tauri, or
 * package.json in the preview) with the latest published release that
 * CultForge's API reports (`GET /v1/launcher/latest`, helper command
 * `api/latest_community_launcher_version_and_binary_url`, sourced from
 * GitHub Releases). There is no Tauri updater plugin in this build, so an
 * update is a download link plus the release page, never a silent install.
 */
import { create } from "zustand";
import pkgRaw from "../../package.json?raw";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import { isLinux, isMac } from "@/lib/platform";
import { compareVersions } from "@/lib/semver";
import { toast, useUi } from "./ui";

export interface LatestRelease {
  version: string | null;
  tag: string | null;
  /** Installer for this OS, when the release has one. */
  binaryUrl: string | null;
  binaryName: string | null;
  /** The release page (notes, every asset). */
  pageUrl: string;
  publishedAt: number | null;
  prerelease: boolean;
  note: string | null;
}

export type UpdateStatus =
  | "idle"
  | "checking"
  /** Same or newer than the latest release. */
  | "current"
  | "available"
  /** No release yet, or versions that can't be compared. */
  | "unknown"
  | "error";

interface UpdateState {
  appVersion: string | null;
  status: UpdateStatus;
  latest: LatestRelease | null;
  error?: string;
  checkedAt: number;
}

const PKG_VERSION = (() => {
  try {
    return String((JSON.parse(pkgRaw) as { version?: string }).version ?? "") || null;
  } catch {
    return null;
  }
})();

const OS = isMac ? "mac" : isLinux ? "linux" : "windows";
const RELEASES_PAGE = "https://github.com/cultforge/CultForge/releases";

export const useLauncherUpdate = create<UpdateState>()(() => ({
  appVersion: native ? null : PKG_VERSION,
  status: "idle",
  latest: null,
  checkedAt: 0,
}));

let versionLoad: Promise<string | null> | null = null;
/** The running app's version: Tauri's (tauri.conf.json) on desktop. */
export function appVersion(): Promise<string | null> {
  if (!native) return Promise.resolve(PKG_VERSION);
  versionLoad ??= import("@tauri-apps/api/app")
    .then((m) => m.getVersion())
    .catch(() => PKG_VERSION)
    .then((v) => {
      useLauncherUpdate.setState({ appVersion: v });
      return v;
    });
  return versionLoad;
}

function toRelease(raw: unknown): LatestRelease {
  const o = sc.objOf(raw, ["data"]);
  const pub = Date.parse(sc.str(o, "published_at"));
  return {
    version: sc.str(o, "version") || null,
    tag: sc.str(o, "tag") || null,
    binaryUrl: sc.str(o, "binary_url") || null,
    binaryName: sc.str(o, "binary_name") || null,
    pageUrl: sc.str(o, "html_url") || RELEASES_PAGE,
    publishedAt: Number.isFinite(pub) ? pub : null,
    prerelease: o.prerelease === true,
    note: sc.str(o, "note") || null,
  };
}

/** Ask the API for the latest release and compare. Returns the resulting status. */
export async function checkForUpdates(): Promise<UpdateStatus> {
  if (useLauncherUpdate.getState().status === "checking") return "checking";
  useLauncherUpdate.setState({ status: "checking", error: undefined });
  const current = await appVersion();
  if (!native) {
    // Preview: no helper to ask. Report the bundled version as current.
    await new Promise((r) => setTimeout(r, 600));
    useLauncherUpdate.setState({
      status: "current",
      latest: { version: current, tag: current ? `v${current}` : null, binaryUrl: null, binaryName: null, pageUrl: RELEASES_PAGE, publishedAt: Date.now() - 6 * 86_400_000, prerelease: false, note: null },
      checkedAt: Date.now(),
    });
    return "current";
  }
  try {
    const latest = toRelease(await sc.send("api", "latest_community_launcher_version_and_binary_url", { os: OS }));
    const cmp = compareVersions(current, latest.version);
    const status: UpdateStatus = !latest.version || cmp === null ? "unknown" : cmp < 0 ? "available" : "current";
    useLauncherUpdate.setState({ status, latest, checkedAt: Date.now() });
    return status;
  } catch (e) {
    useLauncherUpdate.setState({ status: "error", error: e instanceof Error ? e.message : String(e), checkedAt: Date.now() });
    return "error";
  }
}

/** Open the installer (or the release page when there is none for this OS). */
export function openDownload() {
  const l = useLauncherUpdate.getState().latest;
  const url = l?.binaryUrl ?? l?.pageUrl ?? RELEASES_PAGE;
  if (native) void sc.openExternal(url).catch(() => window.open(url, "_blank"));
  else window.open(url, "_blank", "noopener");
}

export function openReleasePage() {
  const url = useLauncherUpdate.getState().latest?.pageUrl ?? RELEASES_PAGE;
  if (native) void sc.openExternal(url).catch(() => window.open(url, "_blank"));
  else window.open(url, "_blank", "noopener");
}

let started = false;
/** One quiet check a little after start when "Check for updates on start" is on. Desktop only. */
export function startLauncherUpdates() {
  if (started || !native) return;
  started = true;
  void appVersion();
  window.setTimeout(async () => {
    if (!useUi.getState().prefs.autoUpdate) return;
    if ((await checkForUpdates()) !== "available") return;
    const l = useLauncherUpdate.getState().latest;
    toast({ title: `CultForge ${l?.version} is available`, body: `You have ${useLauncherUpdate.getState().appVersion}.`, tone: "ok", action: { label: "Download", run: openDownload } });
  }, 45_000);
}
