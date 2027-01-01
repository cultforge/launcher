/** Creator Studio: publish blueprints, skins and mods for CultTokens, and manage what you published. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Box, FileUp, Package, RefreshCw, Search, Shirt, Trash } from "lucide-react";
import { MotionIcon } from "@/components/ui/MotionIcon";
import { native } from "@/backend/tauri";
import { SkinFigure } from "@/components/head/SkinFigure";
import { useConfirm } from "@/components/servers/Confirm";
import { AccountGate } from "@/components/shell/SignIn";
import { Button, IconButton, Spinner } from "@/components/ui/Button";
import { Tokens } from "@/components/ui/CultToken";
import { Card, Chip, Empty, Input, Segmented } from "@/components/ui/kit";
import { cn } from "@/lib/cn";
import {
  creatorStatus,
  deleteCreation,
  deletePublishedBuild,
  myCreations,
  myPublishedBuilds,
  publishBlueprint,
  publishSkin,
  searchPublicBuilds,
  uploadMod,
  useCultStore,
  type CreatorStatus,
  type PublishedBuild,
  type StoreItem,
} from "@/stores/cultstore";
import { go } from "@/stores/nav";
import { toast } from "@/stores/ui";
import { GuildShare, ItemArt, RARITY } from "./CultStorePage";

type Kind = "blueprint" | "skin" | "mod";
type Tab = "publish" | "mine" | "builds";

const KINDS: { value: Kind; label: string; accept: string; pick: string; note: string; Icon: typeof Box }[] = [
  { value: "blueprint", label: "Blueprint", accept: ".nbt,.schem,.litematic", pick: "Choose a .nbt, .schem or .litematic", note: "Up to 2 MB. Blocks must come from Minecraft, a mod on Modrinth or a mod CultForge allows. The reward depends on materials and how different it is from what's already there.", Icon: Box },
  { value: "skin", label: "Skin", accept: "image/png", pick: "Choose a 64×64 PNG", note: "Your own work only. No real people, no adult content.", Icon: Shirt },
  { value: "mod", label: "Mod", accept: ".jar", pick: "Choose a .jar", note: "For mods that aren't on Modrinth, up to 50 MB. You need the right to share it. Once approved, CultForge hosts it and guilds can put it in their releases.", Icon: Package },
];
const CATEGORIES = ["House", "Castle", "Farm", "Redstone", "Factory", "Decoration", "Terrain", "Other"];
const field = "w-full rounded-[10px] border border-line bg-ink-2 px-3 py-2 text-[13px] outline-none placeholder:text-fg-4 focus:border-accent/60";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-[12px] text-fg-3">{label}</span>
      {children}
    </label>
  );
}

function Publish({ onDone }: { onDone: () => void }) {
  const [kind, setKind] = useState<Kind>("blueprint");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [price, setPrice] = useState("10");
  const [slim, setSlim] = useState(false);
  const [rights, setRights] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const k = KINDS.find((x) => x.value === kind)!;

  useEffect(() => {
    if (kind !== "skin" || !file) return setPreview("");
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file, kind]);

  const pick = (f: File | null | undefined) => {
    if (!f) return;
    setFile(f);
    setError(null);
    if (!name) setName(f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").slice(0, 60));
  };
  const submit = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    const p = { name: name.trim(), description: description.trim(), price: Math.min(10_000, Number(price) || 0) };
    try {
      if (kind === "blueprint") await publishBlueprint(file, { ...p, category });
      else if (kind === "skin") await publishSkin(file, { ...p, slim });
      else await uploadMod(file, p);
      toast({ title: `${p.name} sent for review`, body: "You'll find it under Your creations. It's listed once staff approve it.", tone: "ok" });
      setFile(null);
      setName("");
      setDescription("");
      setRights(false);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <Card className="space-y-4 p-5">
        <Segmented
          value={kind}
          onChange={(v) => {
            setKind(v);
            setFile(null);
            setError(null);
          }}
          options={KINDS.map(({ value, label }) => ({ value, label }))}
        />
        <Field label="Name">
          <input className={field} value={name} minLength={3} maxLength={80} required onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Description">
          <textarea className={cn(field, "resize-none")} rows={4} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          {kind === "blueprint" && (
            <Field label="Category">
              <select className={field} value={category} onChange={(e) => setCategory(e.target.value)}>
                {CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
          )}
          {kind === "skin" && (
            <Field label="Arms">
              <select className={field} value={slim ? "slim" : "classic"} onChange={(e) => setSlim(e.target.value === "slim")}>
                <option value="classic">Classic (4 px)</option>
                <option value="slim">Slim (3 px)</option>
              </select>
            </Field>
          )}
          {kind !== "mod" && (
            <Field label="Price in CultTokens">
              <input className={cn(field, "tabular")} inputMode="numeric" value={price} maxLength={5} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))} />
            </Field>
          )}
        </div>
        {error && (
          <p role="alert" className="text-[12.5px] text-bad">
            {error}
          </p>
        )}
      </Card>
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            pick(e.dataTransfer.files[0]);
          }}
          className="mc-slot grid h-56 w-full place-items-center overflow-hidden text-center"
        >
          {preview ? (
            <SkinFigure src={preview} slim={slim} height={200} label="Skin preview" />
          ) : (
            <span className="space-y-2 px-4 text-[12.5px] text-fg-3">
              {file ? <k.Icon className="mx-auto size-8 text-accent" /> : <FileUp className="mx-auto size-8" />}
              <span className="block break-all text-fg-2">{file?.name ?? k.pick}</span>
            </span>
          )}
        </button>
        <input
          ref={input}
          type="file"
          accept={k.accept}
          className="hidden"
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <p className="text-[12px] leading-relaxed text-fg-3">{k.note}</p>
        <label className="flex cursor-pointer items-start gap-2.5 text-[12.5px] text-fg-2">
          <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} className="mt-0.5 accent-[var(--a)]" />I made this or may share it, and it follows the CultForge content rules.
        </label>
        <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy} disabled={!file || name.trim().length < 3 || !rights}>
          Send for review
        </Button>
      </div>
    </form>
  );
}

const STATUS: Record<string, { label: string; tone: "ok" | "warn" | "bad" | "neutral" }> = {
  pending: { label: "In review", tone: "warn" },
  approved: { label: "Approved", tone: "ok" },
  listed: { label: "Listed", tone: "ok" },
  rejected: { label: "Not accepted", tone: "bad" },
  removed: { label: "Removed by staff", tone: "bad" },
};

/** Load once, again on demand. */
function useLoad<T>(load: () => Promise<T>) {
  const [s, set] = useState<{ data: T | null; error: string | null }>({ data: null, error: null });
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!native) return;
    let live = true;
    set((x) => ({ ...x, error: null }));
    load().then(
      (data) => live && set({ data, error: null }),
      (e: unknown) => live && set({ data: null, error: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      live = false;
    };
  }, [load, n]);
  return { ...s, reload: useCallback(() => setN((x) => x + 1), []) };
}

function State({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  return error ? <Empty title="Couldn't load this" body={error} action={<Button size="sm" onClick={onRetry}>Try again</Button>} /> : <div className="grid h-40 place-items-center"><Spinner /></div>;
}

function Creations() {
  const { data, error, reload } = useLoad(myCreations);
  const [confirmNode, ask] = useConfirm();
  const remove = async (i: StoreItem) => {
    if ((await ask({ title: `Delete ${i.name}?`, body: "It leaves the CultStore. People who bought it keep it.", confirm: "Delete", danger: true })) && (await deleteCreation(i))) reload();
  };
  return (
    <div className="space-y-4">
      {confirmNode}
      <GuildShare />
      {!data ? (
        <State error={error} onRetry={reload} />
      ) : !data.length ? (
        <Empty title="Nothing published yet" body="Blueprints, skins and mods you send in show up here with their review state." />
      ) : (
        <Card className="divide-y divide-line overflow-hidden">
          {data.map((i) => {
            const st = STATUS[i.status] ?? { label: i.status || "Sent", tone: "neutral" as const };
            return (
              <div key={i.id} className="flex items-center gap-4 px-4 py-3">
                <span className="mc-slot grid size-14 shrink-0 place-items-center overflow-hidden">
                  <ItemArt item={i} size={52} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold">{i.name}</div>
                  <div className="truncate text-[12px] text-fg-3">
                    {i.blueprint && (
                      <>
                        <span style={{ color: RARITY[i.blueprint.rarity].color }}>{RARITY[i.blueprint.rarity].label}</span> · {i.blueprint.blocks.toLocaleString()} blocks · reward {i.blueprint.reward}
                      </>
                    )}
                    {i.reason || i.hostingError}
                  </div>
                </div>
                <Chip tone={st.tone}>{st.label}</Chip>
                {i.kind !== "mod" && <Tokens value={i.price} />}
                <IconButton label={`Delete ${i.name}`} size="sm" onClick={() => void remove(i)}>
                  <Trash className="size-4" />
                </IconButton>
              </div>
            );
          })}
        </Card>
      )}
    </div>
  );
}

function BuildRow({ b, onDelete }: { b: PublishedBuild; onDelete?: () => void }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-semibold">
          {b.name} <span className="font-mono text-[11.5px] font-normal text-fg-3">{b.version}</span>
        </div>
        <div className="truncate text-[12px] text-fg-3">{[b.mc && `Minecraft ${b.mc}`, b.loader, b.owner, b.tagline].filter(Boolean).join(" · ")}</div>
      </div>
      {!b.published && <Chip>Draft</Chip>}
      {onDelete && (
        <IconButton label={`Delete ${b.name}`} size="sm" onClick={onDelete}>
          <Trash className="size-4" />
        </IconButton>
      )}
    </div>
  );
}

function Builds() {
  const mine = useLoad(myPublishedBuilds);
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const pub = useLoad(useCallback(() => searchPublicBuilds(q), [q]));
  const [confirmNode, ask] = useConfirm();
  useEffect(() => {
    const id = window.setTimeout(() => setQ(typed.trim()), 300);
    return () => window.clearTimeout(id);
  }, [typed]);
  const remove = async (b: PublishedBuild) => {
    if ((await ask({ title: `Delete ${b.name}?`, body: "It disappears from CultForge and from search for everyone. Copies on people's PCs stay. This can't be undone.", confirm: "Delete build", danger: true })) && (await deletePublishedBuild(b))) {
      mine.reload();
      pub.reload();
    }
  };
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      {confirmNode}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <span className="text-[13px] font-semibold">Builds you published</span>
          <IconButton label="Refresh" size="sm" onClick={mine.reload}>
            <RefreshCw className="size-3.5" />
          </IconButton>
        </div>
        {!mine.data ? <State error={mine.error} onRetry={mine.reload} /> : !mine.data.length ? <Empty title="None yet" body="Guild releases are managed in the guild, under Manage → Releases." /> : <div className="divide-y divide-line">{mine.data.map((b) => <BuildRow key={b.id} b={b} onDelete={() => void remove(b)} />)}</div>}
      </Card>
      <Card className="overflow-hidden">
        <div className="border-b border-line p-3">
          <Input icon={<Search className="size-4" />} placeholder="Search public builds" aria-label="Search public builds" value={typed} onChange={(e) => setTyped(e.target.value)} />
        </div>
        {!pub.data ? <State error={pub.error} onRetry={pub.reload} /> : !pub.data.length ? <Empty title={q ? `No public build matches "${q}"` : "No public builds yet"} /> : <div className="max-h-[60vh] divide-y divide-line overflow-y-auto">{pub.data.map((b) => <BuildRow key={b.id} b={b} />)}</div>}
      </Card>
    </div>
  );
}

const BLOCKED: Record<Exclude<CreatorStatus["status"], "ok">, string> = { cooldown: "You can publish again", suspended: "Publishing is paused", banned: "You can't publish any more" };

export function StudioPage() {
  const [tab, setTab] = useState<Tab>("publish");
  const unavailable = useCultStore((s) => s.unavailable);
  const status = useLoad(creatorStatus);
  const s = status.data;
  return (
    <AccountGate icon={<Box className="size-5" />} what="the Creator Studio">
      <div className="mx-auto max-w-[1100px] px-8 pb-36 pt-7">
        <div className="mc-band flex items-center justify-between gap-6 overflow-hidden rounded-2xl border border-line px-6 pb-9 pt-5">
          <MotionIcon name="pickaxe" size={56} />
          <div className="flex-1">
            <h1 className="text-[26px] font-semibold tracking-[-0.02em]">Creator Studio</h1>
            <p className="mt-1 text-[13px] text-fg-2">Share Minecraft builds, skins and mods. Approved work earns CultTokens, and so does every sale.</p>
          </div>
          {s && (
            <div className="rounded-xl bg-black/50 px-4 py-2.5 text-right">
              <Tokens value={s.earned} size={18} className="text-[18px] text-white" />
              <div className="text-[11.5px] text-white/60">earned so far</div>
            </div>
          )}
        </div>
        <div className="mt-5 flex items-center gap-3">
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: "publish", label: "Publish" },
              { value: "mine", label: "Your creations" },
              { value: "builds", label: "Builds" },
            ]}
          />
          <div className="flex-1" />
          <Button size="sm" variant="ghost" onClick={() => go({ to: "cultstore", tab: "blueprint" })}>
            See what others made
          </Button>
        </div>
        <div className="mt-5">
          {tab === "builds" ? (
            <Builds />
          ) : unavailable ? (
            <Empty title="The Creator Studio isn't open yet" body="CultForge's server is being updated for it. It appears here as soon as it's ready." />
          ) : tab === "mine" ? (
            <Creations />
          ) : s && s.status !== "ok" ? (
            <Empty title={`${BLOCKED[s.status]}${s.until && s.status !== "banned" ? ` ${s.status === "cooldown" ? "after" : "until"} ${new Date(s.until).toLocaleString()}` : ""}`} body={s.reason || undefined} />
          ) : (
            <Publish onDone={() => setTab("mine")} />
          )}
        </div>
      </div>
    </AccountGate>
  );
}
