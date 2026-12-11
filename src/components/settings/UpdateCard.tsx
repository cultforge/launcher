import { useEffect } from "react";
import { Download, ExternalLink, RotateCw, Sparkles } from "lucide-react";
import { Logo } from "@/components/ui/Art";
import { Button } from "@/components/ui/Button";
import { Card, Progress } from "@/components/ui/kit";
import { native } from "@/backend/tauri";
import { ago } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { dataDirLabel, platformName } from "@/lib/platform";
import { appVersion, checkForUpdates, installUpdate, openDownload, openReleasePage, useLauncherUpdate } from "@/stores/launcherUpdate";

/** About card: the real app version, an update check (signed feed + `/v1/launcher/latest`) and in-place install. */
export function UpdateCard() {
  const version = useLauncherUpdate((s) => s.appVersion);
  const status = useLauncherUpdate((s) => s.status);
  const latest = useLauncherUpdate((s) => s.latest);
  const error = useLauncherUpdate((s) => s.error);
  const checkedAt = useLauncherUpdate((s) => s.checkedAt);
  const canInstall = useLauncherUpdate((s) => s.canInstall);
  const progress = useLauncherUpdate((s) => s.progress);
  const busy = status === "downloading" || status === "restarting";
  const now = useNow(60_000);
  useEffect(() => {
    void appVersion();
  }, []);
  const line =
    status === "checking"
      ? "Checking for updates…"
      : status === "available"
        ? `CultForge ${latest?.version} is available${latest?.publishedAt ? `, released ${ago(latest.publishedAt, now).toLowerCase()}` : ""}.`
        : status === "downloading"
          ? `Downloading CultForge ${latest?.version}${progress !== null ? ` · ${Math.round(progress * 100)} %` : "…"}`
          : status === "restarting"
            ? "Installed. CultForge is restarting…"
        : status === "current"
          ? `You're on the latest version${latest?.version && latest.version !== version ? ` (latest release ${latest.version})` : ""}.`
          : status === "unknown"
            ? latest?.version
              ? `The latest release is ${latest.version}; this build's version can't be compared with it.`
              : "No release is published yet."
            : status === "error"
              ? `Couldn't ${canInstall ? "install the update" : "check"}: ${error}`
              : null;
  return (
    <Card className="p-6">
      <div className="flex items-center gap-5">
        <Logo className="size-14" />
        <div className="min-w-0 flex-1">
          <div className="text-[20px] font-semibold tracking-tight">CultForge</div>
          <div className="text-[12.5px] text-fg-3">
            Gen3 · {version ?? "…"} · {native ? `${platformName} · reading builds from ${dataDirLabel}` : "browser preview with sample builds"}
          </div>
        </div>
        <Button variant="secondary" icon={<Sparkles className="size-4" />} loading={status === "checking"} disabled={busy} onClick={() => void checkForUpdates()}>
          Check for updates
        </Button>
      </div>
      {line && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-ink-2/60 px-4 py-3">
          <span className={status === "available" ? "text-[13px] font-medium text-fg" : status === "error" ? "text-[13px] text-bad" : "text-[13px] text-fg-2"}>{line}</span>
          {checkedAt > 0 && status !== "checking" && <span className="text-[11.5px] text-fg-4">checked {ago(checkedAt, now).toLowerCase()}</span>}
          <div className="flex-1" />
          {status === "available" &&
            (canInstall ? (
              <Button size="sm" variant="primary" icon={<RotateCw className="size-3.5" />} onClick={() => void installUpdate()}>
                Install and restart
              </Button>
            ) : (
              <Button size="sm" variant="primary" icon={<Download className="size-3.5" />} onClick={openDownload}>
                {latest?.binaryUrl ? "Download" : "Get it"}
              </Button>
            ))}
          {latest && status !== "checking" && !busy && (
            <Button size="sm" variant="ghost" icon={<ExternalLink className="size-3.5" />} onClick={openReleasePage}>
              Release notes
            </Button>
          )}
        </div>
      )}
      {status === "downloading" && <Progress value={progress ?? 0} indeterminate={progress === null} className="mt-3" />}
      {status === "available" && (
        <p className="mt-2 text-[11.5px] text-fg-4">{canInstall ? "CultForge closes, installs the update and opens again" : "Install it over this one"}; your builds and settings stay.</p>
      )}
    </Card>
  );
}
