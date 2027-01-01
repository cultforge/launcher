/** CultStore: what CultTokens buy. In-game items, skins, blueprints and hosted mods. The Modrinth "Store" is another page. */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Box, Download, Flag, Package, RefreshCw, Search, Shirt, Store as StoreIcon } from "lucide-react";
import { MotionIcon } from "@/components/ui/MotionIcon";
import { native } from "@/backend/tauri";
import { SkinFigure } from "@/components/head/SkinFigure";
import { useConfirm } from "@/components/servers/Confirm";
import { AccountGate } from "@/components/shell/SignIn";
import { Button, IconButton, Spinner } from "@/components/ui/Button";
import { CultToken, Tokens } from "@/components/ui/CultToken";
import { Card, Chip, Empty, Input, Segmented, Switch } from "@/components/ui/kit";
import { Drawer, Modal, ModalHeader } from "@/components/ui/Overlay";
import { cn } from "@/lib/cn";
import { ago } from "@/lib/format";
import { useApp } from "@/stores/app";
import {
  buy,
  deliver,
  downloadBlueprint,
  equipSkin,
  isMe,
  listItems,
  listOrders,
  listOwned,
  listServers,
  loadWallet,
  REPORT_REASONS,
  reportItem,
  setGuildShare,
  useCultStore,
  type Rarity,
  type ReportReason,
  type StoreItem,
  type StoreOrder,
  type StoreServer,
} from "@/stores/cultstore";
import { useGuilds } from "@/stores/guilds";
import { go, type Route, type StoreTab } from "@/stores/nav";

type CultStoreRoute = Extract<Route, { to: "cultstore" }>;

const TABS: { value: StoreTab; label: string }[] = [
  { value: "game_item", label: "In-game items" },
  { value: "skin", label: "Skins" },
  { value: "blueprint", label: "Blueprints" },
  { value: "mod", label: "Mods" },
  { value: "owned", label: "Yours" },
  { value: "history", label: "History" },
];
const ABOUT: Record<StoreTab, string> = {
  game_item: "Delivered to a WorldMint server you play on. Collect them at a bank there.",
  skin: "Worn in the launcher: on your profile, your head and for your friends.",
  blueprint: "Schematics made by players. Buy one, then load it with Create, Litematica or WorldEdit.",
  mod: "Mods that aren't on Modrinth, uploaded by their makers and checked by CultForge staff.",
  owned: "Everything you own.",
  history: "What you bought and where your CultTokens came from.",
};
/** Minecraft's own rarity colours. */
export const RARITY: Record<Rarity, { label: string; color: string }> = {
  common: { label: "Common", color: "#c9c9d2" },
  uncommon: { label: "Uncommon", color: "#ffff55" },
  rare: { label: "Rare", color: "#55ffff" },
  unique: { label: "Unique", color: "#ff77ff" },
};
const pretty = (id: string) => id.replace(/^[^:]+:/, "").replace(/_/g, " ");

export function ItemArt({ item, size }: { item: StoreItem; size: number }) {
  const [broken, setBroken] = useState(false);
  if (item.skin) return <SkinFigure src={item.skin.src} slim={item.skin.slim} height={size} label={`${item.name} skin`} />;
  if (item.icon && !broken) return <img src={item.icon} alt="" draggable={false} onError={() => setBroken(true)} className="object-contain" style={{ width: size * 0.66, height: size * 0.66, imageRendering: "pixelated" }} />;
  const Icon = item.kind === "blueprint" ? Box : Package;
  return <Icon className="text-fg-4" style={{ width: size * 0.4, height: size * 0.4 }} />;
}

export function ItemCard({ item, onOpen, footer }: { item: StoreItem; onOpen: () => void; footer?: ReactNode }) {
  const r = item.blueprint && RARITY[item.blueprint.rarity];
  return (
    <button type="button" onClick={onOpen} className="group flex flex-col overflow-hidden rounded-xl border border-line bg-ink-1 text-left transition-colors hover:border-line-2">
      <span className="mc-slot m-2 mb-0 grid h-32 place-items-center overflow-hidden">
        <ItemArt item={item} size={item.skin ? 116 : 96} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1 p-3">
        <span className="truncate text-[13px] font-semibold" style={r ? { color: r.color } : undefined} title={item.name}>
          {item.name}
        </span>
        <span className="truncate text-[11.5px] text-fg-3">{item.creator ? `by @${item.creator.handle || item.creator.name}` : item.mod ? pretty(item.mod) : "CultForge"}</span>
        <span className="mt-1 flex items-center justify-between text-[12.5px]">{footer ?? (item.owned ? <span className="text-ok">Owned</span> : item.price ? <Tokens value={item.price} /> : <span className="text-fg-2">Free</span>)}</span>
      </span>
    </button>
  );
}

function ReportModal({ item, onClose }: { item: StoreItem | null; onClose: () => void }) {
  const [reason, setReason] = useState<ReportReason>("sexual");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={!!item} onClose={onClose} label="Report" className="max-w-[460px]">
      <ModalHeader title={`Report ${item?.name ?? ""}`} sub="Staff see who reported; the creator doesn't." onClose={onClose} />
      <form
        className="space-y-3 px-6 pb-5"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!item) return;
          setBusy(true);
          if (await reportItem(item.id, reason, details.trim())) onClose();
          setBusy(false);
        }}
      >
        <div role="radiogroup" aria-label="Reason" className="space-y-1">
          {(Object.keys(REPORT_REASONS) as ReportReason[]).map((r) => (
            <label key={r} className={cn("flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-[13px]", r === reason ? "border-accent/50 bg-accent/[0.06]" : "border-line hover:border-line-2")}>
              <input type="radio" name="reason" checked={r === reason} onChange={() => setReason(r)} className="accent-[var(--a)]" /> {REPORT_REASONS[r]}
            </label>
          ))}
        </div>
        <textarea aria-label="Details" value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} rows={3} placeholder="Anything that helps (optional)" className="w-full resize-none rounded-[10px] border border-line bg-ink-2 px-3 py-2 text-[13px] outline-none placeholder:text-fg-4 focus:border-accent/60" />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={busy}>
            Send report
          </Button>
        </div>
      </form>
    </Modal>
  );
}

const selectCls = "h-9 w-full rounded-[10px] border border-line bg-ink-2 px-2.5 text-[13px] outline-none focus:border-accent/60";

/** Server and build for an in-game purchase. */
function Delivery({ item, servers, value, onChange }: { item: StoreItem; servers: StoreServer[] | null; value: { quantity: number; serverId: string; buildId: string }; onChange: (v: { quantity: number; serverId: string; buildId: string }) => void }) {
  const all = useApp((s) => s.builds);
  if (!servers) return <Spinner className="size-4" />;
  if (!servers.length) return <p className="text-[12.5px] leading-relaxed text-warn">None of your servers can take items yet. Your guild's server needs CultAgent and the WorldMint mod.</p>;
  return (
    <div className="grid grid-cols-2 gap-3 text-[12px] text-fg-3">
      <label className="space-y-1">
        <span>Server</span>
        <select className={selectCls} value={value.serverId} onChange={(e) => onChange({ ...value, serverId: e.target.value })}>
          {servers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-1">
        <span>Build you play it with</span>
        <select className={selectCls} value={value.buildId} onChange={(e) => onChange({ ...value, buildId: e.target.value })}>
          {all.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} ({b.mc})
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-1">
        <span>How many (up to {item.maxStack})</span>
        <input type="number" min={1} max={item.maxStack} value={value.quantity || ""} onChange={(e) => onChange({ ...value, quantity: Math.min(item.maxStack, Math.max(0, Math.floor(Number(e.target.value) || 0))) })} className={cn(selectCls, "tabular")} />
      </label>
    </div>
  );
}

function ItemDrawer({ item, onClose, onBought, onReport }: { item: StoreItem | null; onClose: () => void; onBought: () => void; onReport: (i: StoreItem) => void }) {
  const wallet = useCultStore((s) => s.wallet);
  const builds = useApp((s) => s.builds);
  const selected = useApp((s) => s.selectedId);
  const [servers, setServers] = useState<StoreServer[] | null>(null);
  const [game, setGame] = useState({ quantity: 1, serverId: "", buildId: "" });
  const [busy, setBusy] = useState(false);
  const key = useRef("");
  const inGame = item?.kind === "game_item";

  useEffect(() => {
    key.current = crypto.randomUUID();
    setGame({ quantity: 1, serverId: "", buildId: builds.find((b) => b.id === selected && b.loader === "forge")?.id ?? builds.find((b) => b.loader === "forge")?.id ?? builds[0]?.id ?? "" });
    if (!inGame) return;
    let live = true;
    setServers(null);
    listServers()
      .catch(() => [])
      .then((s) => {
        if (!live) return;
        setServers(s);
        setGame((g) => ({ ...g, serverId: s[0]?.id ?? "" }));
      });
    return () => {
      live = false;
    };
    // A new item (or a finished purchase) starts over; build changes don't.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id, inGame]);

  if (!item) return <Drawer open={false} onClose={onClose} label="Item" width={480}>{null}</Drawer>;
  const total = item.price * (inGame ? game.quantity : 1);
  const short = wallet ? total - wallet.balance : 0;
  const ready = !inGame || (!!game.serverId && !!game.buildId && game.quantity > 0);
  const b = item.blueprint;

  const act = async (run: () => Promise<unknown>) => {
    setBusy(true);
    await run();
    setBusy(false);
  };
  const purchase = () =>
    act(async () => {
      if (!(await buy(item, key.current, inGame ? game : undefined))) return;
      key.current = crypto.randomUUID();
      onBought();
    });

  return (
    <Drawer open onClose={onClose} label={item.name} width={480}>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="mc-slot m-4 mb-0 grid h-64 shrink-0 place-items-center overflow-hidden">
          {item.skin ? <SkinFigure src={item.skin.src} slim={item.skin.slim} height={230} drag label={`${item.name} skin`} /> : <ItemArt item={item} size={170} />}
        </div>
        <div className="space-y-4 px-6 py-5">
          <div>
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-[20px] font-semibold tracking-tight">{item.name}</h2>
              <IconButton label="Report" size="sm" onClick={() => onReport(item)}>
                <Flag className="size-4" />
              </IconButton>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {item.creator && (
                <button type="button" className="text-[12.5px] text-fg-3 hover:text-fg" onClick={() => go({ to: "space", userId: isMe(item) ? undefined : item.creator!.id })}>
                  by @{item.creator.handle || item.creator.name}
                </button>
              )}
              {item.mod && <Chip>{pretty(item.mod)}</Chip>}
              {item.skin && <Chip>{item.skin.slim ? "Slim arms" : "Classic arms"}</Chip>}
              {b && <span className="text-[12px] font-semibold" style={{ color: RARITY[b.rarity].color }}>{RARITY[b.rarity].label}</span>}
            </div>
          </div>
          {item.description && <p className="whitespace-pre-line text-[13px] leading-relaxed text-fg-2">{item.description}</p>}
          {b && (
            <div className="rounded-xl border border-line p-4">
              <div className="text-[12.5px] text-fg-2">
                {b.size.join(" × ")} · {b.blocks.toLocaleString()} blocks{b.mods.length ? ` · needs ${b.mods.map(pretty).join(", ")}` : ""}
              </div>
              <ul className="mt-3 grid max-h-44 grid-cols-2 gap-x-4 gap-y-1 overflow-y-auto text-[12px]">
                {b.materials.map((m) => (
                  <li key={m.id} className="flex justify-between gap-2">
                    <span className="truncate capitalize text-fg-3">{pretty(m.id)}</span>
                    <span className="tabular">{m.count.toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {inGame && <Delivery item={item} servers={servers} value={game} onChange={setGame} />}
          {item.owned && !inGame ? (
            <div className="flex gap-2">
              {item.skin && (
                <Button variant="primary" className="flex-1" loading={busy} icon={<Shirt className="size-4" />} onClick={() => void act(() => equipSkin(item))}>
                  Wear it
                </Button>
              )}
              {b && (
                <Button variant="primary" className="flex-1" loading={busy} icon={<Download className="size-4" />} onClick={() => void act(() => downloadBlueprint(item))}>
                  Download
                </Button>
              )}
              {item.kind === "mod" && <p className="text-[12.5px] text-fg-3">{item.modFile ? "Guilds can add it in the Release Studio: it's recognised by its file." : "Not hosted yet."}</p>}
            </div>
          ) : (
            <Button variant="primary" size="lg" className="w-full" loading={busy} disabled={!ready || short > 0 || !wallet} onClick={purchase}>
              {!wallet ? "Balance not loaded" : short > 0 ? `${short.toLocaleString()} more CultTokens needed` : total ? <>Buy for <Tokens value={total} /></> : "Get it for free"}
            </Button>
          )}
        </div>
      </div>
    </Drawer>
  );
}

function History({ orders, onReload }: { orders: StoreOrder[]; onReload: () => void }) {
  const wallet = useCultStore((s) => s.wallet);
  const builds = useApp((s) => s.builds);
  const [again, setAgain] = useState<StoreOrder | null>(null);
  const [buildId, setBuildId] = useState("");
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-4 py-3 text-[13px] font-semibold">
          Purchases
          <IconButton label="Refresh" size="sm" onClick={onReload}>
            <RefreshCw className="size-3.5" />
          </IconButton>
        </div>
        {!orders.length && <Empty title="Nothing bought yet" />}
        {orders.map((o) => (
          <div key={o.id} className="flex items-center gap-3 border-b border-line px-4 py-2.5 text-[12.5px] last:border-0">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">
                {o.name} {o.quantity > 1 && `×${o.quantity}`}
              </span>
              <span className="text-[11.5px] text-fg-4">{ago(o.at)}</span>
            </span>
            {o.purchase && (
              <Button size="xs" variant="ghost" title="Put the order in a build's folder again. The game accepts it only once." onClick={() => setAgain(o)}>
                Send again
              </Button>
            )}
            <Tokens value={o.price} size={12} />
          </div>
        ))}
      </Card>
      <Card className="self-start overflow-hidden">
        <div className="border-b border-line px-4 py-3 text-[13px] font-semibold">CultTokens</div>
        {!wallet?.recent.length && <Empty title="No CultTokens yet" body="Redeem Mint at a bank on a WorldMint server, or publish something in the Creator Studio." />}
        {wallet?.recent.map((r) => (
          <div key={r.id} className="flex items-center gap-3 border-b border-line px-4 py-2.5 text-[12.5px] last:border-0">
            <span className="min-w-0 flex-1">
              <span className="block truncate">{r.label || r.kind}</span>
              <span className="text-[11.5px] text-fg-4">{ago(r.at)}</span>
            </span>
            <span className={cn("font-semibold tabular", r.delta > 0 ? "text-ok" : "text-fg-2")}>
              {r.delta > 0 ? "+" : ""}
              {r.delta.toLocaleString()}
            </span>
          </div>
        ))}
      </Card>
      <Modal open={!!again} onClose={() => setAgain(null)} label="Send again" className="max-w-[420px]">
        <ModalHeader title={`Send ${again?.name ?? ""} again`} sub="Pick the build you play that server with." onClose={() => setAgain(null)} />
        <div className="flex gap-2 px-6 pb-5">
          <select aria-label="Build" className={selectCls} value={buildId || builds[0]?.id} onChange={(e) => setBuildId(e.target.value)}>
            {builds.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.mc})
              </option>
            ))}
          </select>
          <Button variant="primary" disabled={!builds.length} onClick={async () => again && (await deliver(again, buildId || builds[0].id)) && setAgain(null)}>
            Send
          </Button>
        </div>
      </Modal>
    </div>
  );
}

/** Opt-in: a tenth of what your creations earn goes to your guild's treasury. */
export function GuildShare() {
  const share = useCultStore((s) => s.wallet?.share);
  const guilds = useGuilds((s) => s.guilds);
  const [confirmNode, ask] = useConfirm();
  if (!share || !guilds.length) return null;
  const guild = guilds.find((g) => g.id === share.guildId) ?? guilds[0];
  return (
    <Card className="flex items-center gap-4 p-4">
      {confirmNode}
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-semibold">Share {share.percent}% of your sales with your guild</div>
        <div className="text-[12px] text-fg-3">{share.enabled ? `Goes to ${guild.name}'s treasury.` : "Off. All of it is yours."}</div>
      </div>
      {guilds.length > 1 && (
        <select aria-label="Guild" className={cn(selectCls, "w-44")} value={guild.id} onChange={(e) => void setGuildShare(share.enabled, e.target.value)}>
          {guilds.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      )}
      <Switch
        label="Share with your guild"
        checked={share.enabled}
        onChange={async (on) => {
          if (on && !(await ask({ title: `Share with ${guild.name}?`, body: `${share.percent}% of every sale goes to the guild's treasury from now on. You can turn it off any time.`, confirm: "Share" }))) return;
          void setGuildShare(on, guild.id);
        }}
      />
    </Card>
  );
}

type Load<T> = { at: string; data: T | null; error: string | null };

export function CultStorePage({ route }: { route: CultStoreRoute }) {
  const tab = route.tab ?? "game_item";
  const wallet = useCultStore((s) => s.wallet);
  const unavailable = useCultStore((s) => s.unavailable);
  const [q, setQ] = useState("");
  const [typed, setTyped] = useState("");
  const [mod, setMod] = useState("");
  const [state, setState] = useState<Load<{ items: StoreItem[]; total: number; orders: StoreOrder[] }>>({ at: "", data: null, error: null });
  const [open, setOpen] = useState<StoreItem | null>(null);
  const [report, setReport] = useState<StoreItem | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [more, setMore] = useState(false);
  const signedIn = !!wallet;

  useEffect(() => {
    const id = window.setTimeout(() => setQ(typed.trim()), 250);
    return () => window.clearTimeout(id);
  }, [typed]);
  useEffect(() => setMod(""), [tab]);

  const load = useCallback(async () => {
    if (tab === "history") return { items: [], total: 0, orders: await listOrders() };
    if (tab === "owned") {
      const items = await listOwned();
      return { items, total: items.length, orders: [] };
    }
    return { ...(await listItems({ kind: tab, q, mod })), orders: [] };
  }, [tab, q, mod]);
  const at = `${tab}|${q}|${mod}|${attempt}`;
  useEffect(() => {
    if (!native || !signedIn) return;
    let live = true;
    setState((s) => ({ at, data: s.at.startsWith(`${tab}|`) ? s.data : null, error: null }));
    load().then(
      (data) => live && setState({ at, data, error: null }),
      (e: unknown) => live && setState({ at, data: null, error: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      live = false;
    };
  }, [load, at, tab, signedIn]);

  const mods = useMemo(() => [...new Set((state.data?.items ?? []).map((i) => i.mod).filter(Boolean))].sort(), [state.data]);
  const reload = () => {
    setAttempt((n) => n + 1);
    void loadWallet();
  };
  const shown = (state.data?.items ?? []).filter((i) => tab !== "owned" || !q || i.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <AccountGate icon={<StoreIcon className="size-5" />} what="the CultStore">
      <div className="mx-auto max-w-[1400px] px-8 pb-36 pt-7">
        <div className="mc-band flex items-center justify-between gap-6 overflow-hidden rounded-2xl border border-line px-6 pb-9 pt-5">
          <div>
            <h1 className="text-[26px] font-semibold tracking-[-0.02em]">CultStore</h1>
            <p className="mt-1 text-[13px] text-fg-2">{ABOUT[tab]}</p>
          </div>
          {wallet && (
            <div className="flex items-center gap-3 rounded-xl bg-black/50 px-4 py-2.5">
              <CultToken size={32} />
              <div>
                <div className="text-[22px] font-semibold leading-none tabular text-white">{wallet.balance.toLocaleString()}</div>
                <div className="mt-1 text-[11.5px] text-white/60">{wallet.dailyLimit ? `${wallet.earnedToday} of ${wallet.dailyLimit} redeemed today` : "CultTokens"}</div>
              </div>
            </div>
          )}
        </div>

        {unavailable ? (
          <Empty className="mt-10" art={<MotionIcon name="comet" size={96} />} title="The CultStore isn't open yet" body="CultForge's server is being updated for it. It appears here as soon as it's ready." action={<Button size="sm" onClick={reload}>Check again</Button>} />
        ) : !wallet ? (
          <Empty className="mt-10" title={native ? "Loading your CultTokens" : "Only in the desktop app"} action={native && <Button size="sm" onClick={reload}>Try again</Button>} />
        ) : (
          <>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Segmented value={tab} onChange={(t) => go({ to: "cultstore", tab: t })} options={TABS} />
              <div className="flex-1" />
              {mods.length > 1 || mod ? (
                <select aria-label="Mod" className={cn(selectCls, "w-44")} value={mod} onChange={(e) => setMod(e.target.value)}>
                  <option value="">Every mod</option>
                  {[...new Set([mod, ...mods])].filter(Boolean).map((m) => (
                    <option key={m} value={m}>
                      {pretty(m)}
                    </option>
                  ))}
                </select>
              ) : null}
              {tab !== "history" && <Input icon={<Search className="size-4" />} placeholder="Search" aria-label="Search the CultStore" value={typed} onChange={(e) => setTyped(e.target.value)} wrapClassName="w-[240px]" />}
            </div>
            <div className="mt-5">
              {state.error ? (
                <Empty title="Couldn't load this" body={state.error} action={<Button size="sm" onClick={reload}>Try again</Button>} />
              ) : !state.data ? (
                <div className="grid h-40 place-items-center">
                  <Spinner />
                </div>
              ) : tab === "history" ? (
                <History orders={state.data.orders} onReload={reload} />
              ) : !shown.length ? (
                <Empty
                  title={q ? `Nothing found for "${q}"` : tab === "owned" ? "Nothing here yet" : "Nothing for sale yet"}
                  body={tab === "blueprint" || tab === "skin" ? "Made something good? Publish it in the Creator Studio." : undefined}
                  action={tab === "blueprint" || tab === "skin" ? <Button size="sm" onClick={() => go({ to: "studio" })}>Open Creator Studio</Button> : undefined}
                />
              ) : (
                <>
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3">
                    {shown.map((i) => (
                      <ItemCard key={i.id} item={i} onOpen={() => setOpen(i)} />
                    ))}
                  </div>
                  {tab !== "owned" && state.data.items.length < state.data.total && (
                    <div className="mt-5 text-center">
                      <Button
                        loading={more}
                        onClick={async () => {
                          setMore(true);
                          const next = await listItems({ kind: tab, q, mod, offset: state.data!.items.length }).catch(() => null);
                          setMore(false);
                          // Dropped when the tab or search changed meanwhile.
                          if (next) setState((s) => (s.at === at && s.data ? { ...s, data: { ...s.data, items: [...s.data.items, ...next.items] } } : s));
                        }}
                      >
                        Show more ({state.data.total - state.data.items.length} left)
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>
          </>
        )}
        <ItemDrawer
          item={open}
          onClose={() => setOpen(null)}
          onReport={setReport}
          onBought={() => {
            setOpen((i) => i && { ...i, owned: i.kind !== "game_item" });
            setAttempt((n) => n + 1);
          }}
        />
        <ReportModal key={report?.id} item={report} onClose={() => setReport(null)} />
      </div>
    </AccountGate>
  );
}
