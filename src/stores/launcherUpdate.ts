/**
 * "Check for updates". On desktop the Tauri updater reads the signed feed
 * (`plugins.updater.endpoints` in tauri.conf.json) and can download, install
 * and relaunch. CultForge's API (`GET /v1/launcher/latest`, helper command
 * `api/latest_community_launcher_version_and_binary_url`) is asked too, for the
 * release page and notes, and is the fallback when the feed has nothing
 * signed: then an update is a download link, not an install.
 */
import type { Update } from "@tauri-apps/plugin-updater";
import { create } from "zustand";
import pkgRaw from "../../package.json?raw";
import * as sc from "@/backend/sidecar";
import { call, native } from "@/backend/tauri";
import { isLinux, isMac } from "@/lib/platform";
import { compareVersions, updateToastDue } from "@/lib/semver";
import { skipWhileBusy } from "@/lib/timeout";
import { notify } from "@/lib/notify";
import { useUi } from "./ui";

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
  | "downloading"
  /** Installed; the app is about to restart. */
  | "restarting"
  /** No release yet, or versions that can't be compared. */
  | "unknown"
  | "error";

interface UpdateState {
  appVersion: string | null;
  status: UpdateStatus;
  latest: LatestRelease | null;
  /** The signed feed has this update, so it can be installed in place. */
  canInstall: boolean;
  /** Download progress 0..1, null when the size isn't known. */
  progress: number | null;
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
const RELEASES_PAGE = "https://github.com/cultforge/launcher/releases";

export const useLauncherUpdate = create<UpdateState>()(() => ({
  appVersion: native ? null : PKG_VERSION,
  status: "idle",
  latest: null,
  canInstall: false,
  progress: null,
  checkedAt: 0,
}));

/** The signed update found by the last check (a Tauri resource, kept out of the store). */
let pending: Update | null = null;

/** Ask the signed feed. Null when there's no newer signed build or the feed can't be read. */
async function checkSigned(): Promise<Update | null> {
  try {
    const { check } = await import("@tauri-apps/plugin-updater");
    return await check();
  } catch {
    return null;
  }
}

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

/** Ask the signed feed and the API for the latest release and compare. Returns the resulting status. */
export async function checkForUpdates(): Promise<UpdateStatus> {
  const now = useLauncherUpdate.getState().status;
  if (now === "checking" || now === "downloading" || now === "restarting") return now;
  useLauncherUpdate.setState({ status: "checking", error: undefined });
  const current = await appVersion();
  const [signed, api] = await Promise.all([
    checkSigned(),
    sc.send("api", "latest_community_launcher_version_and_binary_url", { os: OS }).then(toRelease, (e: unknown) => (e instanceof Error ? e : new Error(String(e)))),
  ]);
  pending = signed;
  if (signed) {
    const info = api instanceof Error ? null : api;
    const date = Date.parse(signed.date ?? "");
    const latest: LatestRelease = {
      version: signed.version,
      tag: info?.tag ?? `v${signed.version}`,
      binaryUrl: info?.binaryUrl ?? null,
      binaryName: info?.binaryName ?? null,
      pageUrl: info?.pageUrl ?? RELEASES_PAGE,
      publishedAt: info?.publishedAt ?? (Number.isFinite(date) ? date : null),
      prerelease: info?.prerelease ?? false,
      note: info?.note ?? signed.body ?? null,
    };
    useLauncherUpdate.setState({ status: "available", latest, canInstall: true, checkedAt: Date.now() });
    return "available";
  }
  if (api instanceof Error) {
    useLauncherUpdate.setState({ status: "error", canInstall: false, error: api.message, checkedAt: Date.now() });
    return "error";
  }
  const cmp = compareVersions(current, api.version);
  const status: UpdateStatus = !api.version || cmp === null ? "unknown" : cmp < 0 ? "available" : "current";
  useLauncherUpdate.setState({ status, latest: api, canInstall: false, checkedAt: Date.now() });
  return status;
}

/** Download the signed update with progress, install it and restart. */
export async function installUpdate() {
  const update = pending;
  if (!update || useLauncherUpdate.getState().status === "downloading") return;
  useLauncherUpdate.setState({ status: "downloading", progress: 0, error: undefined });
  let total = 0;
  let done = 0;
  let shown = -1;
  try {
    await update.download((e) => {
      if (e.event === "Started") total = e.data.contentLength ?? 0;
      else if (e.event === "Progress") {
        done += e.data.chunkLength;
        const pct = total ? Math.floor((done * 100) / total) : -1;
        if (pct !== shown) {
          shown = pct;
          useLauncherUpdate.setState({ progress: total ? Math.min(1, done / total) : null });
        }
      }
    });
    await call("stop_helpers").catch(() => {});
    await update.install();
    // Windows quits into the installer above; macOS/Linux restart here.
    useLauncherUpdate.setState({ status: "restarting", progress: 1 });
    const { relaunch } = await import("@tauri-apps/plugin-process");
    await relaunch();
  } catch (e) {
    useLauncherUpdate.setState({ status: "error", progress: null, error: e instanceof Error ? e.message : String(e) });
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

/** The last version that got its toast ("Later" keeps it here too): one toast per version. */
const TOASTED_KEY = "cf-gen3-update-toasted";
const toasted = () => {
  try {
    return localStorage.getItem(TOASTED_KEY);
  } catch {
    return null;
  }
};

/** Toast a newer version once, with Update now / Later. Uses the notify gate (switch, quiet hours, chime). */
export function announceUpdate() {
  const { status, latest: l, canInstall, appVersion: have } = useLauncherUpdate.getState();
  if (status !== "available" || !updateToastDue(l?.version, have, toasted())) return;
  const version = l!.version!;
  const snooze = () => {
    try {
      localStorage.setItem(TOASTED_KEY, version);
    } catch {
      /* private storage: it may toast again next start */
    }
  };
  const shown = notify(
    "updates",
    {
      title: `CultForge ${version} is available`,
      body: `You have ${have}.${canInstall ? " Update now installs it and restarts CultForge." : " Update now opens the download."}`,
      tone: "ok",
      ttl: 20_000,
      action: { label: "Update now", run: canInstall ? () => void installUpdate() : openDownload },
      secondary: { label: "Later", run: snooze },
    },
    "launcher-update",
  );
  if (shown) snooze();
}

const CHECK_EVERY = 4 * 60 * 60_000;
let started = false;
/** A quiet check a little after start, then every few hours while running, when "Check for updates" is on. Desktop only. */
export function startLauncherUpdates() {
  if (started || !native) return;
  started = true;
  void appVersion();
  const tick = skipWhileBusy(async () => {
    if (!useUi.getState().prefs.autoUpdate) return;
    if ((await checkForUpdates()) === "available") announceUpdate();
  });
  window.setTimeout(() => {
    void tick();
    window.setInterval(() => void tick(), CHECK_EVERY);
  }, 45_000);
}
