/** Hosted files of a guild or the platform: list, upload, replace, rename, delete. */
import { useEffect, useRef, useState } from "react";
import { Check, Copy, Download, Pencil, RefreshCw, Replace, Trash, Upload, X } from "lucide-react";
import { Button, IconButton, Spinner } from "@/components/ui/Button";
import { Card, Empty, Input, Segmented } from "@/components/ui/kit";
import { Modal, ModalHeader } from "@/components/ui/Overlay";
import { size } from "@/lib/format";
import { saveFile } from "@/stores/cultstore";
import { CONFIG_TYPES, MAX_FILE, STORAGE_KINDS, type ConfigType, type StorageApi, type StorageFile, type StorageKind, type StorageList } from "@/stores/storage";
import { toast } from "@/stores/ui";

const KINDS = Object.keys(STORAGE_KINDS) as StorageKind[];
const STATUS: Record<string, string> = { pending: "Waiting for review", hosting: "Being published", failed: "Not published", rejected: "Rejected" };
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const bytes = (n: number) => size(n / 1048576);

export function StorageFiles({ api }: { api: StorageApi }) {
  const [kind, setKind] = useState<StorageKind>("mods");
  const [configType, setConfigType] = useState<ConfigType>("mod");
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<StorageList | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState<{ file: StorageFile; name: string } | null>(null);
  const [deleting, setDeleting] = useState<StorageFile | null>(null);
  const [rejecting, setRejecting] = useState<{ file: StorageFile; name: string } | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const replaces = useRef<StorageFile | null>(null);
  const reload = () => setAttempt((n) => n + 1);

  useEffect(() => {
    let live = true;
    api.list(kind).then(
      (r) => live && (setData(r), setError("")),
      (e: unknown) => live && (setData(null), setError(errMsg(e))),
    );
    return () => {
      live = false;
    };
  }, [api, kind, attempt]);

  const act = async (done: string, run: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await run();
      toast({ tone: "ok", title: done });
      setRenaming(null);
      setDeleting(null);
      setRejecting(null);
      reload();
    } catch (e) {
      toast({ tone: "bad", title: "That didn't work", body: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  const pick = (old: StorageFile | null) => {
    replaces.current = old;
    picker.current?.click();
  };
  const onFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_FILE) return toast({ tone: "bad", title: "That file is too big", body: "Files can be up to 50 MB." });
    const old = replaces.current;
    void act(old ? "File replaced" : "File uploaded", () =>
      api.upload(file, { kind, name: old?.name ?? file.name.replace(/\.[^.]+$/, ""), configType: old ? (old.configType as ConfigType) : configType, replaces: old?.id }),
    );
  };

  const meta = STORAGE_KINDS[kind];
  const rows = data?.files ?? [];
  const can = data?.canManage === true;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          size="sm"
          value={kind}
          onChange={(k) => {
            setData(null);
            setKind(k);
          }}
          options={KINDS.map((k) => ({ value: k, label: STORAGE_KINDS[k].label }))}
        />
        {can && kind === "config" && <Segmented size="sm" value={configType} onChange={setConfigType} options={(Object.keys(CONFIG_TYPES) as ConfigType[]).map((t) => ({ value: t, label: CONFIG_TYPES[t] }))} />}
        <div className="flex-1" />
        {data && (
          <span className="text-[12px] text-fg-3 tabular">
            {bytes(data.used)}
            {data.quota ? ` of ${bytes(data.quota)}` : ""} used
          </span>
        )}
        <IconButton label="Refresh" size="sm" onClick={reload}>
          <RefreshCw className="size-4" />
        </IconButton>
        {can && (
          <Button size="sm" variant="primary" disabled={busy} icon={busy ? <Spinner /> : <Upload className="size-3.5" />} onClick={() => pick(null)}>
            Upload {meta.one.toLowerCase()}
          </Button>
        )}
        <input
          ref={picker}
          type="file"
          hidden
          accept={meta.accept}
          onChange={(e) => {
            onFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {can && (
        <p className="text-[12px] text-fg-3">
          Anyone with a file's link can download it, so leave out passwords, tokens and private addresses.
          {kind === "mods" && !api.decide ? " CultForge staff look at mods before they are published." : ""}
        </p>
      )}
      <Card className="divide-y divide-line overflow-hidden">
        {error ? (
          <Empty title="Couldn't load the files" body={error} action={<Button size="sm" onClick={reload}>Try again</Button>} />
        ) : !data ? (
          <div className="px-4 py-10 text-center text-[12.5px] text-fg-3">Loading files…</div>
        ) : !rows.length ? (
          <Empty title={`No ${meta.label.toLowerCase()} here yet`} body="Guild builds can use files from here when they aren't on Modrinth." />
        ) : (
          rows.map((f) => (
            <div key={f.id} className="flex items-center gap-3 px-4 py-2.5 text-[12.5px]">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium">{f.name}</div>
                <div className="truncate text-fg-3">
                  {[f.fileName, bytes(f.size), CONFIG_TYPES[f.configType as ConfigType], f.guildName, f.uploader && `@${f.uploader}`].filter(Boolean).join(" · ")}
                </div>
                {STATUS[f.status] && (
                  <div className={f.status === "failed" || f.status === "rejected" ? "text-bad" : "text-warn"}>
                    {STATUS[f.status]}
                    {f.error ? `: ${f.error}` : ""}
                  </div>
                )}
              </div>
              {api.file && f.status === "pending" && (
                <IconButton label="Get file" size="sm" onClick={() => void saveFile(f.name, () => api.file!(f.id))}>
                  <Download className="size-4" />
                </IconButton>
              )}
              {api.decide && f.status === "pending" && (
                <>
                  <Button size="sm" variant="primary" disabled={busy} icon={<Check className="size-3.5" />} onClick={() => void act("File approved", () => api.decide!(f.id, "approve"))}>
                    Approve
                  </Button>
                  <Button size="sm" variant="secondary" disabled={busy} icon={<X className="size-3.5" />} onClick={() => setRejecting({ file: f, name: "" })}>
                    Reject…
                  </Button>
                </>
              )}
              {api.decide && f.status === "failed" && (
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => void act("Publishing again", () => api.decide!(f.id, "retry"))}>
                  Try again
                </Button>
              )}
              {f.url && (
                <IconButton label="Copy link" size="sm" onClick={() => void navigator.clipboard.writeText(f.url).then(() => toast({ tone: "ok", title: "Link copied" }))}>
                  <Copy className="size-4" />
                </IconButton>
              )}
              {can && f.itemId && <span className="text-[11.5px] text-fg-4">{api.decide ? "From the Creator Studio: see CultStore" : "From the Creator Studio"}</span>}
              {can && !f.itemId && (
                <>
                  <IconButton label="Rename" size="sm" disabled={busy} onClick={() => setRenaming({ file: f, name: f.name })}>
                    <Pencil className="size-4" />
                  </IconButton>
                  <IconButton label="Replace file" size="sm" disabled={busy} onClick={() => pick(f)}>
                    <Replace className="size-4" />
                  </IconButton>
                  <IconButton label="Delete" size="sm" disabled={busy} onClick={() => setDeleting(f)}>
                    <Trash className="size-4" />
                  </IconButton>
                </>
              )}
            </div>
          ))
        )}
      </Card>

      <Modal open={!!renaming} onClose={() => setRenaming(null)} label="Rename file" className="w-[420px]">
        <ModalHeader title="Rename file" onClose={() => setRenaming(null)} />
        {renaming && (
          <form
            className="px-6 pb-6 pt-2"
            onSubmit={(e) => {
              e.preventDefault();
              const name = renaming.name.trim();
              if (name) void act("File renamed", () => api.rename(renaming.file.id, name));
            }}
          >
            <Input autoFocus aria-label="Name" value={renaming.name} maxLength={80} onChange={(e) => setRenaming({ ...renaming, name: e.target.value })} />
            <div className="mt-5 flex justify-end">
              <Button type="submit" variant="primary" disabled={busy || !renaming.name.trim()}>
                Rename
              </Button>
            </div>
          </form>
        )}
      </Modal>
      <Modal open={!!rejecting} onClose={() => setRejecting(null)} label="Reject file" className="w-[420px]">
        <ModalHeader title={`Reject ${rejecting?.file.name ?? ""}?`} sub="The guild sees your reason." onClose={() => setRejecting(null)} />
        {rejecting && (
          <form
            className="px-6 pb-6 pt-2"
            onSubmit={(e) => {
              e.preventDefault();
              const reason = rejecting.name.trim();
              if (reason) void act("File rejected", () => api.decide!(rejecting.file.id, "reject", reason));
            }}
          >
            <Input autoFocus aria-label="Reason" placeholder="e.g. it isn't yours to share" value={rejecting.name} maxLength={400} onChange={(e) => setRejecting({ ...rejecting, name: e.target.value })} />
            <div className="mt-5 flex justify-end">
              <Button type="submit" variant="danger" disabled={busy || !rejecting.name.trim()}>
                Reject file
              </Button>
            </div>
          </form>
        )}
      </Modal>
      <Modal open={!!deleting} onClose={() => setDeleting(null)} label="Delete file" className="w-[420px]">
        <ModalHeader title={`Delete ${deleting?.name ?? ""}?`} sub="Builds that download it from CultForge stop installing until you replace it there." onClose={() => setDeleting(null)} />
        <div className="flex justify-end gap-2 px-6 pb-6 pt-3">
          <Button variant="ghost" onClick={() => setDeleting(null)}>
            Keep it
          </Button>
          <Button variant="danger" disabled={busy} onClick={() => deleting && void act("File deleted", () => api.remove(deleting.id))}>
            Delete file
          </Button>
        </div>
      </Modal>
    </div>
  );
}
