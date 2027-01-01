/**
 * CultStore: CultTokens, the catalogue, purchases, skins and the Creator Studio.
 * The server decides every price, balance and reward; this only shows and asks.
 * Mint from WorldMint servers arrives as voucher files that are claimed here.
 */
import { create } from "zustand";
import { nb } from "@/backend/native";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import { useAccount, onSession } from "./account";
import { useProfile } from "./profile";
import { useSocial } from "./social";
import { toast } from "./ui";

type Row = Record<string, unknown>;
export type StoreKind = "skin" | "game_item" | "blueprint" | "mod";
export type Rarity = "common" | "uncommon" | "rare" | "unique";

export interface Blueprint {
  size: [number, number, number];
  blocks: number;
  materials: { id: string; count: number }[];
  mods: string[];
  rarity: Rarity;
  reward: number;
}

export interface StoreItem {
  id: string;
  kind: StoreKind;
  name: string;
  description: string;
  price: number;
  /** Ready to use in <img>. */
  icon?: string;
  creator: { id: string; handle: string; name: string } | null;
  mod: string;
  gameId: string;
  maxStack: number;
  tags: string[];
  owned: boolean;
  /** pending | approved | listed | rejected | removed … as the server says. */
  status: string;
  /** Why it was rejected or removed, when the server says. */
  reason: string;
  blueprint?: Blueprint;
  skin?: { src: string; slim: boolean };
  modFile?: { fileName: string; url: string };
  /** Staff and creator only: why an approved mod isn't hosted yet. */
  hostingError: string;
}

export interface Wallet {
  balance: number;
  earnedToday: number;
  dailyLimit: number;
  share: { enabled: boolean; percent: number; guildId: string };
  recent: { id: string; delta: number; kind: string; label: string; at: number }[];
}

export interface StoreOrder {
  id: string;
  name: string;
  quantity: number;
  price: number;
  serverId: string;
  /** Signed line for the game; only for in-game items. */
  purchase: string;
  status: string;
  at: number;
}

export interface StoreServer {
  id: string;
  name: string;
}

export interface EquippedSkin {
  itemId: string;
  src: string;
  slim: boolean;
}

interface State {
  wallet: Wallet | null;
  /** The server doesn't have the CultStore yet (older API). */
  unavailable: boolean;
}

export const useCultStore = create<State>()(() => ({ wallet: null, unavailable: false }));

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const num = (v: unknown) => Number(v) || 0;
const obj = (v: unknown): Row => (v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {});
const list = (v: unknown): Row[] => (Array.isArray(v) ? v.map(obj) : []);
const words = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
/** An API that is older than the CultStore answers 404 for its routes. */
const missing = (e: unknown) => e instanceof sc.SidecarError && (e.status === 404 || e.status === 405);

/** A store picture through the helper: the API path after /v1/store/. */
const media = (url: string): string | undefined => {
  const path = url.split("/v1/store/")[1]?.split(/[?#]/)[0];
  return path ? sc.mediaUrl(`/media/store/${path}`) : undefined;
};
const skinSrc = (id: string) => sc.mediaUrl(`/media/store/skins/${encodeURIComponent(id)}.png`) ?? "";

export function toItem(o: Row): StoreItem | null {
  const id = sc.str(o, "id");
  const kind = sc.str(o, "kind") as StoreKind;
  if (!id || !["skin", "game_item", "blueprint", "mod"].includes(kind)) return null;
  const c = obj(o.creator);
  const b = obj(o.blueprint);
  const m = obj(o.mod_file);
  const size = Array.isArray(b.size) ? b.size.map(num) : [];
  return {
    id,
    kind,
    name: sc.str(o, "name") || id,
    description: sc.str(o, "description"),
    price: num(o.price),
    icon: media(sc.str(o, "icon_url")),
    creator: o.creator ? { id: sc.str(c, "user_id"), handle: sc.str(c, "handle"), name: sc.str(c, "name") } : null,
    mod: sc.str(o, "mod"),
    gameId: sc.str(o, "game_id"),
    maxStack: num(o.max_stack) || 64,
    tags: words(o.tags),
    owned: o.owned === true,
    status: sc.str(o, "status"),
    reason: sc.str(o, "reason"),
    hostingError: sc.str(o, "hosting_error"),
    blueprint: o.blueprint
      ? {
          size: [size[0] ?? 0, size[1] ?? 0, size[2] ?? 0],
          blocks: num(b.blocks),
          materials: list(b.materials).map((x) => ({ id: sc.str(x, "id"), count: num(x.count) })),
          mods: words(b.mods),
          rarity: (sc.str(b, "rarity") || "common") as Rarity,
          reward: num(b.reward),
        }
      : undefined,
    skin: kind === "skin" ? { src: skinSrc(id), slim: obj(o.skin).slim === true } : undefined,
    modFile: o.mod_file ? { fileName: sc.str(m, "file_name"), url: sc.str(m, "url") } : undefined,
  };
}
const toItems = (rows: Row[]) => rows.map(toItem).filter((x): x is StoreItem => !!x);

/* ------------------------------------------------------------------ wallet */

export async function loadWallet(): Promise<void> {
  if (!native || useAccount.getState().status !== "signed-in") return;
  try {
    const o = sc.objOf(await sc.send("api", "store_wallet"), ["data"]);
    const g = obj(o.guild_share);
    useCultStore.setState({
      unavailable: false,
      wallet: {
        balance: num(o.balance),
        earnedToday: num(o.earned_today),
        dailyLimit: num(o.daily_limit),
        share: { enabled: g.enabled === true, percent: num(g.percent) || 10, guildId: sc.str(g, "guild_id") },
        recent: list(o.recent).map((r) => ({ id: sc.str(r, "id"), delta: num(r.delta), kind: sc.str(r, "kind"), label: sc.str(r, "label"), at: sc.when(r, "at") })),
      },
    });
  } catch (e) {
    // Keep the last balance on a network blip.
    if (missing(e)) useCultStore.setState({ unavailable: true, wallet: null });
  }
}

const setBalance = (balance: unknown) => {
  if (balance !== undefined) useCultStore.setState((s) => ({ wallet: s.wallet && { ...s.wallet, balance: num(balance) } }));
};

export async function setGuildShare(enabled: boolean, guildId: string): Promise<void> {
  try {
    await sc.mutate("api", "update_guild_share", { enabled, guild_id: guildId || null }, "PATCH");
    await loadWallet();
  } catch (e) {
    toast({ title: "Couldn't change the guild share", body: errMsg(e), tone: "bad" });
  }
}

/* ---------------------------------------------------------------- catalogue */

export async function listItems(q: { kind: StoreKind; q?: string; mod?: string; offset?: number }): Promise<{ items: StoreItem[]; total: number }> {
  const o = sc.objOf(await sc.send("api", "list_store_items", { kind: q.kind, q: q.q || undefined, mod: q.mod || undefined, limit: 60, offset: q.offset ?? 0 }), ["data"]);
  return { items: toItems(list(o.items)), total: num(o.total) };
}

export const listOwned = async () => toItems(sc.listOf(await sc.send("api", "list_owned_store_items")));

export async function listServers(): Promise<StoreServer[]> {
  return sc
    .listOf(await sc.send("api", "list_store_servers"), ["data", "servers", "items"])
    .map((o) => ({ id: sc.str(o, "server_id"), name: sc.str(o, "name") || "Server" }))
    .filter((s) => s.id);
}

const toOrder = (o: Row): StoreOrder => ({
  id: sc.str(o, "id"),
  name: sc.str(obj(o.item), "name") || sc.str(o, "item_name", "item"),
  quantity: num(o.quantity) || 1,
  price: num(o.price),
  serverId: sc.str(o, "server_id"),
  purchase: sc.str(o, "purchase"),
  status: sc.str(o, "status"),
  at: sc.when(o, "at"),
});

export const listOrders = async () => sc.listOf(await sc.send("api", "list_store_orders"), ["data", "orders", "items"]).map(toOrder);

/**
 * Buy something. In-game items also need the server and the build used for it: the signed
 * purchase goes into that build's folder and the game hands the items out at a bank.
 * `key` stays the same when the same click is retried, so nothing is paid twice.
 */
export async function buy(item: StoreItem, key: string, game?: { quantity: number; serverId: string; buildId: string }): Promise<boolean> {
  let order: StoreOrder;
  try {
    const r = sc.objOf(await sc.mutate("api", "buy_store_item", { item_id: item.id, idempotency_key: key, ...(game ? { quantity: game.quantity, server_id: game.serverId } : {}) }), ["data"]);
    order = toOrder(obj(r.order));
    setBalance(r.balance);
  } catch (e) {
    toast({ title: `Couldn't buy ${item.name}`, body: errMsg(e), tone: "bad" });
    return false;
  }
  void loadWallet();
  if (!game) {
    toast({ title: `${item.name} is yours`, tone: "ok" });
    return true;
  }
  if (await deliver(order, game.buildId)) toast({ title: `${item.name} ×${order.quantity} bought`, body: "Collect it at a bank on the server.", tone: "ok" });
  return true;
}

/** Write a paid order into a build's folder (again). The game accepts each order once, so repeating is safe. */
export async function deliver(order: StoreOrder, buildId: string): Promise<boolean> {
  try {
    await nb.cultstoreDeliver(buildId, order.id, order.purchase);
    return true;
  } catch (e) {
    toast({ title: "Paid, but not delivered yet", body: `${errMsg(e)}. Send it again from CultStore → History.`, tone: "warn", ttl: 12_000 });
    return false;
  }
}

/** The server's report codes. Child safety goes to the top of the staff queue. */
export const REPORT_REASONS = {
  sexual: "Sexual or adult content",
  child_safety: "Harms or exploits children",
  hate: "Hate or harassment",
  stolen: "Stolen work",
  malware: "Malware or cheating",
  spam: "Spam",
  other: "Something else",
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;

/** Why a Mint voucher was held, in words. */
export const HELD_REASONS: Record<string, string> = {
  overlap: "It overlaps another voucher from that server",
  server_flagged: "That server is being checked",
  store_off: "Redeeming is off on that server",
  wrong_day: "It's from another day",
  price_or_grant: "The price or the server's limits don't match",
  rate: "The server's rate changed too fast",
  server_budget: "The server's limit for that day is used up",
  player_limit: "Your limit for that day is used up",
};

export async function reportItem(id: string, reason: ReportReason, details: string): Promise<boolean> {
  try {
    await sc.mutate("api", "report_store_item", { item_id: id, reason, details });
    toast({ title: "Report sent", body: "A moderator will look at it.", tone: "ok" });
    return true;
  } catch (e) {
    toast({ title: "Couldn't send the report", body: errMsg(e), tone: "bad" });
    return false;
  }
}

/* ------------------------------------------------------------------- skins */

/** The skin a player wears in the launcher, or null (none, or an older server). */
export async function userSkin(userId: string): Promise<EquippedSkin | null> {
  const o = obj(obj(await sc.send("api", "get_user_skin", { user_id: userId }).catch(() => null)).data);
  const id = sc.str(o, "item_id");
  return id ? { itemId: id, src: skinSrc(id), slim: o.slim === true } : null;
}

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Couldn't read the picture"));
    r.readAsDataURL(blob);
  });

/** Wear a skin you own: friends see it on your profile, and your head everywhere in the launcher follows. */
export async function equipSkin(item: StoreItem): Promise<boolean> {
  try {
    await sc.mutate("api", "equip_skin", { item_id: item.id }, "PUT");
    const res = await fetch(item.skin!.src);
    if (!res.ok) throw new Error("The skin is set, but its picture couldn't be loaded here");
    useProfile.getState().setSkin({ kind: "file", dataUrl: await toDataUrl(await res.blob()) });
    toast({ title: `Wearing ${item.name}`, body: "You and your friends see it in the launcher. Minecraft itself only shows skins from your Minecraft account.", tone: "ok" });
    return true;
  } catch (e) {
    toast({ title: `Couldn't wear ${item.name}`, body: errMsg(e), tone: "bad" });
    return false;
  }
}

/** Back to your own head: nothing to do when no store skin was worn. */
export const takeOffSkin = () => void sc.mutate("api", "equip_skin", { item_id: null }, "PUT").catch(() => {});

/* ---------------------------------------------------------- creator studio */

export interface CreatorStatus {
  status: "ok" | "cooldown" | "suspended" | "banned";
  until: number;
  reason: string;
  earned: number;
}

export async function creatorStatus(): Promise<CreatorStatus> {
  const o = sc.objOf(await sc.send("api", "creator_status"), ["data"]);
  return { status: (sc.str(o, "status") || "ok") as CreatorStatus["status"], until: sc.when(o, "until"), reason: sc.str(o, "reason"), earned: num(o.earned_total) };
}

export const myCreations = async () => toItems(sc.listOf(await sc.send("api", "my_creations")));

export async function deleteCreation(item: StoreItem): Promise<boolean> {
  try {
    await sc.mutate("api", "delete_creation", { item_id: item.id }, "DELETE");
    toast({ title: `${item.name} deleted`, tone: "ok" });
    return true;
  } catch (e) {
    toast({ title: `Couldn't delete ${item.name}`, body: errMsg(e), tone: "bad" });
    return false;
  }
}

const base64 = async (file: File) => (await toDataUrl(file)).split(",")[1] ?? "";

export const BLUEPRINT_MAX = 2 * 1024 * 1024;
export const MOD_MAX = 50 * 1024 * 1024;

export async function publishBlueprint(file: File, p: { name: string; description: string; category: string; price: number }): Promise<void> {
  if (!/\.(nbt|schem|litematic)$/i.test(file.name)) throw new Error("Use a .nbt, .schem or .litematic file.");
  if (file.size > BLUEPRINT_MAX) throw new Error("Blueprints can be up to 2 MB.");
  await sc.mutate("api", "publish_blueprint", { ...p, file_base64: await base64(file), file_name: file.name });
}

export async function publishSkin(file: File, p: { name: string; description: string; price: number; slim: boolean }): Promise<void> {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (file.type !== "image/png" || !bmp || bmp.width !== 64 || bmp.height !== 64) throw new Error("Skins are 64×64 PNG files.");
  await sc.mutate("api", "publish_skin", { ...p, png_base64: await base64(file), rights_confirmed: true });
}

/** The jar goes to the helper as it is (JSON would triple it in memory); the helper forwards it. */
export async function uploadMod(file: File, p: { name: string; description: string }): Promise<void> {
  if (!/\.jar$/i.test(file.name)) throw new Error("Use a .jar file.");
  if (file.size > MOD_MAX) throw new Error("Mods can be up to 50 MB.");
  await sc.upload("/creator/mods", file, { ...p, file_name: file.name, rights_confirmed: "true" });
}

/** Save a blueprint you own to your Downloads folder. */
export const downloadBlueprint = (item: StoreItem) => saveFile(item.name, () => sc.send("api", "download_blueprint", { item_id: item.id }));

/** Save a `{file_name, file_base64}` answer to the Downloads folder. */
export async function saveFile(name: string, load: () => Promise<unknown>): Promise<void> {
  try {
    const o = sc.objOf(await load(), ["data"]);
    const bytes = Uint8Array.from(atob(sc.str(o, "file_base64")), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes]));
    const a = document.createElement("a");
    a.href = url;
    a.download = sc.str(o, "file_name") || name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    toast({ title: `${a.download} saved`, body: "It's in your Downloads folder.", tone: "ok" });
  } catch (e) {
    toast({ title: `Couldn't download ${name}`, body: errMsg(e), tone: "bad" });
  }
}

/* ---------------------------------------------------------- published builds */

export interface PublishedBuild {
  id: string;
  name: string;
  version: string;
  mc: string;
  loader: string;
  tagline: string;
  published: boolean;
  owner: string;
}

const toPublished = (o: Row): PublishedBuild => ({
  id: sc.str(o, "id", "build_id"),
  name: sc.str(o, "name") || "Build",
  version: sc.str(o, "version"),
  mc: sc.str(o, "minecraft_version", "mc_version"),
  loader: sc.str(o, "loader"),
  tagline: sc.str(o, "tagline", "description"),
  published: o.is_published !== false,
  owner: sc.str(o, "guild_name", "owner_name", "author", "owner_handle"),
});

const builds = (raw: unknown) => sc.listOf(raw, ["data", "builds", "items", "results"]).map(toPublished).filter((b) => b.id);
export const myPublishedBuilds = async () => builds(await sc.send("api", "list_my_builds"));
export const searchPublicBuilds = async (q: string) => builds(await sc.send("api", "search_public_build_catalog", { q: q || undefined, limit: 50 }));

export async function deletePublishedBuild(b: PublishedBuild): Promise<boolean> {
  try {
    await sc.mutate("api", "delete_my_build", { build_id: b.id }, "DELETE");
    toast({ title: `${b.name} deleted`, tone: "ok" });
    return true;
  } catch (e) {
    toast({ title: `Couldn't delete ${b.name}`, body: errMsg(e), tone: "bad" });
    return false;
  }
}

/* ---------------------------------------------------------------- vouchers */

/** Vouchers the server refused for good; asking again in this session won't help. */
const refused = new Set<string>();
let claiming = false;

/** Claim every waiting Mint voucher. Files stay until the server has recorded them. */
async function claimVouchers(): Promise<void> {
  if (claiming || useAccount.getState().status !== "signed-in" || useCultStore.getState().unavailable) return;
  claiming = true;
  try {
    for (const v of await nb.cultstoreVouchers()) {
      if (refused.has(v.id)) continue;
      try {
        const r = sc.objOf(await sc.mutate("api", "claim_worldmint_voucher", { voucher: v.voucher }), ["data"]);
        await nb.cultstoreVoucherDone(v.buildId, v.id);
        const status = sc.str(r, "status");
        if (status === "credited") toast({ title: `+${num(r.tokens).toLocaleString()} CultTokens`, body: `Redeemed on ${sc.str(r, "server") || "your server"}`, tone: "ok" });
        else if (status === "held") toast({ title: "A Mint voucher is being checked", body: `${HELD_REASONS[sc.str(r, "reason")] ?? "It needs a second look"}. CultForge staff decide; nothing is lost.`, tone: "warn" });
        void loadWallet();
      } catch (e) {
        const s = e instanceof sc.SidecarError ? e.status : 0;
        if (missing(e)) return;
        if (s === 400 || s === 403 || s === 409 || s === 422) {
          refused.add(v.id);
          toast({ title: "A Mint voucher wasn't accepted", body: errMsg(e), tone: "warn" });
        } else return; // offline, signed out or busy: the next round tries again
      }
    }
  } catch {
    /* builds folder unreadable: next round */
  } finally {
    claiming = false;
  }
}

export function startCultStore() {
  if (!native) return;
  onSession({
    signedIn: () => void loadWallet().then(claimVouchers),
    signedOut: () => useCultStore.setState({ wallet: null }),
  });
  window.setInterval(() => void claimVouchers(), 20_000);
  // Sales and approvals happen elsewhere.
  window.setInterval(() => document.visibilityState === "visible" && void loadWallet(), 120_000);
}

export const isMe = (item: StoreItem) => !!item.creator && item.creator.id === useSocial.getState().me.id;
