import { useCallback, useEffect, useRef, useState } from "react";
import { CloudUpload, Download, FolderSync, HardDrive, RotateCcw, Trash, Upload } from "lucide-react";
import { call, native } from "@/backend/tauri";
import { Button, HoldButton, Spinner } from "@/components/ui/Button";
import { Card, Chip, Row, Segmented, Switch } from "@/components/ui/kit";
import { Modal, ModalHeader } from "@/components/ui/Overlay";
import { cn } from "@/lib/cn";
import { ago, size } from "@/lib/format";
import { bundleName, bundleParts, makeBundle, parseBundle, restoreBundle, type SettingsBundle } from "@/lib/settingsBundle";
import { toast } from "@/stores/ui";

interface Target {
  id: string;
  label: string;
  path: string;
  cloud: boolean;
}
interface BackupFile {
  name: string;
  path: string;
  sizeBytes: number;
  modifiedMs: number;
}

const TARGET_KEY = "cf-gen3-backup-target";
const AUTO_KEY = "cf-gen3-backup-auto";
const LAST_KEY = "cf-gen3-backup-last";

const SAMPLE_TARGETS: Target[] = [
  { id: "onedrive", label: "OneDrive", path: "C:\\Users\\you\\OneDrive", cloud: true },
  { id: "local", label: "This PC only", path: "%APPDATA%\\CultForge", cloud: false },
];

async function writeBackup(root: string): Promise<string> {
  const b = await makeBundle();
  const name = bundleName(b.createdAt);
  await call<string>("write_settings_backup", { root, name, body: JSON.stringify(b, null, 2) });
  localStorage.setItem(LAST_KEY, String(Date.now()));
  return name;
}

/** Called once at start: daily or weekly automatic backup to the chosen folder. */
export async function autoBackupOnStart() {
  if (!native) return;
  const root = localStorage.getItem(TARGET_KEY);
  const every = localStorage.getItem(AUTO_KEY) ?? "daily";
  if (!root || every === "off") return;
  const last = Number(localStorage.getItem(LAST_KEY) ?? 0);
  const gap = every === "weekly" ? 7 * 86_400_000 : 86_400_000;
  if (Date.now() - last < gap) return;
  try {
    await writeBackup(root);
  } catch (e) {
    console.warn("[backup] automatic backup failed", e);
  }
}

function RestoreDialog({ bundle, onClose }: { bundle: SettingsBundle | null; onClose: () => void }) {
  const parts = bundleParts().filter((p) => bundle && p.id in bundle.parts);
  const [pick, setPick] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => setPick(parts.map((p) => p.id)), [bundle]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal open={!!bundle} onClose={onClose} label="Restore settings" className="w-[min(520px,calc(100vw-48px))]">
      <ModalHeader title="Restore settings" sub={bundle ? `Backed up ${ago(bundle.createdAt)} on ${bundle.device}` : undefined} onClose={onClose} />
      <div className="space-y-1 px-6 pb-2">
        {parts.map((p) => (
          <label key={p.id} className="flex cursor-pointer items-center justify-between rounded-lg px-2 py-2 hover:bg-white/[0.03]">
            <span className="text-[13px]">{p.label}</span>
            <Switch checked={pick.includes(p.id)} onChange={(v) => setPick((x) => (v ? [...x, p.id] : x.filter((y) => y !== p.id)))} />
          </label>
        ))}
        {!parts.length && <div className="py-4 text-[13px] text-fg-3">Nothing in this backup can be restored here.</div>}
      </div>
      <div className="flex justify-end gap-2 px-6 pb-5 pt-3">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="primary"
          loading={busy}
          disabled={!pick.length}
          icon={<RotateCcw className="size-4" />}
          onClick={async () => {
            if (!bundle) return;
            setBusy(true);
            try {
              const done = await restoreBundle(bundle, pick);
              toast({ title: "Settings restored", body: done.join(", "), tone: "ok" });
              onClose();
            } catch (e) {
              toast({ title: "Couldn't restore", body: e instanceof Error ? e.message : String(e), tone: "bad" });
            } finally {
              setBusy(false);
            }
          }}
        >
          Restore {pick.length} {pick.length === 1 ? "part" : "parts"}
        </Button>
      </div>
    </Modal>
  );
}

/**
 * Settings → Backup. Backs up every setting (launcher, game settings for each
 * build, launch arguments, mod configs, your space) to a cloud-synced folder
 * that's already on this PC, so OneDrive / iCloud Drive / Dropbox / Google
 * Drive carry it to your other machines. Also exports and imports a file.
 */
export function CloudBackup() {
  const [targets, setTargets] = useState<Target[] | null>(native ? null : SAMPLE_TARGETS);
  const [root, setRoot] = useState(() => localStorage.getItem(TARGET_KEY) ?? "");
  const [auto, setAuto] = useState(() => localStorage.getItem(AUTO_KEY) ?? "daily");
  const [files, setFiles] = useState<BackupFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [restore, setRestore] = useState<SettingsBundle | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!native) return;
    call<Target[]>("detect_backup_targets")
      .then((t) => {
        setTargets(t);
        if (!localStorage.getItem(TARGET_KEY) && t.length) {
          const best = t.find((x) => x.cloud) ?? t[0];
          setRoot(best.path);
          localStorage.setItem(TARGET_KEY, best.path);
        }
      })
      .catch(() => setTargets([]));
  }, []);

  const refresh = useCallback(async () => {
    if (!native || !root) return;
    try {
      setFiles(await call<BackupFile[]>("list_settings_backups", { root }));
    } catch {
      setFiles([]);
    }
  }, [root]);
  useEffect(() => void refresh(), [refresh]);

  const target = targets?.find((t) => t.path === root);

  return (
    <>
      <section className="mb-8">
        <h2 className="text-[20px] font-semibold tracking-tight">Backup</h2>
        <p className="mt-1 text-[13px] text-fg-3">Keep every setting safe: launcher, game settings and launch arguments for each build, mod configs and your space.</p>
        <Card className="mt-4 p-5">
          <div className="mb-3 text-[13px] font-medium">Back up to</div>
          {targets === null ? (
            <div className="flex items-center gap-2 text-[12.5px] text-fg-3">
              <Spinner className="size-4" /> Looking for OneDrive, iCloud Drive, Dropbox and Google Drive…
            </div>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-2">
              {targets.map((t) => (
                <button
                  key={t.path}
                  type="button"
                  onClick={() => {
                    setRoot(t.path);
                    localStorage.setItem(TARGET_KEY, t.path);
                  }}
                  className={cn("rounded-xl border p-3 text-left transition-colors", root === t.path ? "border-accent bg-accent/[0.06]" : "border-line hover:border-line-2")}
                >
                  <div className="flex items-center gap-2 text-[13px] font-medium">
                    {t.cloud ? <CloudUpload className="size-4 text-info" /> : <HardDrive className="size-4 text-fg-3" />}
                    {t.label}
                    {t.cloud && <Chip className="ml-auto h-5" tone="info">Syncs</Chip>}
                  </div>
                  <div className="mt-1 truncate font-mono text-[10.5px] text-fg-4" title={t.path}>
                    {t.path}
                  </div>
                </button>
              ))}
            </div>
          )}
          {targets && !targets.some((t) => t.cloud) && (
            <p className="mt-3 text-[12px] text-fg-3">No cloud folder found. Install OneDrive, iCloud Drive, Dropbox or Google Drive and sign in, and it shows up here. Until then backups stay on this PC.</p>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              icon={<FolderSync className="size-4" />}
              loading={busy}
              disabled={!native || !root}
              onClick={async () => {
                setBusy(true);
                try {
                  const name = await writeBackup(root);
                  toast({ title: "Settings backed up", body: `${name} in ${target?.label ?? "your folder"}`, tone: "ok" });
                  await refresh();
                } catch (e) {
                  toast({ title: "Backup failed", body: e instanceof Error ? e.message : String(e), tone: "bad" });
                } finally {
                  setBusy(false);
                }
              }}
            >
              Back up now
            </Button>
            <Button
              variant="secondary"
              icon={<Download className="size-4" />}
              onClick={async () => {
                const b = await makeBundle();
                const url = URL.createObjectURL(new Blob([JSON.stringify(b, null, 2)], { type: "application/json" }));
                const a = document.createElement("a");
                a.href = url;
                a.download = bundleName(b.createdAt);
                a.click();
                window.setTimeout(() => URL.revokeObjectURL(url), 2000);
              }}
            >
              Export file
            </Button>
            <Button variant="ghost" icon={<Upload className="size-4" />} onClick={() => fileInput.current?.click()}>
              Restore from file
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                try {
                  setRestore(parseBundle(await f.text()));
                } catch (err) {
                  toast({ title: "Couldn't read that file", body: err instanceof Error ? err.message : String(err), tone: "bad" });
                }
              }}
            />
          </div>
        </Card>
      </section>

      <section className="mb-8">
        <Card className="px-5 py-1">
          <Row title="Automatic backups" hint="Runs when CultForge starts. Keeps the newest 30.">
            <Segmented
              size="sm"
              value={auto}
              onChange={(v) => {
                setAuto(v);
                localStorage.setItem(AUTO_KEY, v);
              }}
              options={[
                { value: "off", label: "Off" },
                { value: "daily", label: "Daily" },
                { value: "weekly", label: "Weekly" },
              ]}
            />
          </Row>
          <Row title="What's included" hint={bundleParts().map((p) => p.label).join(" · ")}>
            <span />
          </Row>
        </Card>
      </section>

      {native && (
        <section className="mb-8">
          <h3 className="mb-3 text-[15px] font-semibold">Backups in {target?.label ?? "this folder"}</h3>
          <Card className="divide-y divide-line">
            {files.map((f) => (
              <div key={f.path} className="flex items-center gap-3 px-4 py-2.5">
                <FolderSync className="size-4 shrink-0 text-fg-3" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-mono text-[12px]">{f.name}</div>
                  <div className="text-[11px] text-fg-4">
                    {ago(f.modifiedMs)} · {size(f.sizeBytes / 1024 / 1024)}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<RotateCcw className="size-3.5" />}
                  onClick={async () => {
                    try {
                      setRestore(parseBundle(await call<string>("read_settings_backup", { root, name: f.name })));
                    } catch (e) {
                      toast({ title: "Couldn't open backup", body: e instanceof Error ? e.message : String(e), tone: "bad" });
                    }
                  }}
                >
                  Restore
                </Button>
                <HoldButton
                  size="sm"
                  icon={<Trash className="size-3.5" />}
                  onConfirm={async () => {
                    await call("delete_settings_backup", { root, name: f.name }).catch(() => {});
                    await refresh();
                  }}
                >
                  Delete
                </HoldButton>
              </div>
            ))}
            {!files.length && <div className="px-4 py-5 text-[13px] text-fg-3">No backups here yet.</div>}
          </Card>
        </section>
      )}
      <RestoreDialog bundle={restore} onClose={() => setRestore(null)} />
    </>
  );
}
