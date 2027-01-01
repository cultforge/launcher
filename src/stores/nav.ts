import { create } from "zustand";
import { native } from "@/backend/tauri";
import type { ContentKind, ProjectKind } from "@/data/types";

export type SpaceTab = "overview" | "family" | "journal" | "achievements" | "titles";
export type BuildTab = "overview" | "content" | "worlds" | "settings" | "backups";
export type GuildTab = "home" | "chat" | "lobby" | "events" | "builds" | "servers" | "missions" | "members" | "rankings" | "discord" | "manage";
export type FriendsTab = "online" | "all" | "requests" | "find" | "chat";
export type ServersTab = "list" | "party" | "lobby" | "nodes" | "agent";
export type SettingsSection = "appearance" | "behaviour" | "game" | "profiles" | "downloads" | "notifications" | "privacy" | "accessibility" | "advanced" | "java" | "storage" | "account" | "backup" | "shortcuts" | "about";

const STORE_TABS = ["game_item", "skin", "blueprint", "mod", "owned", "history"] as const;
export type StoreTab = (typeof STORE_TABS)[number];

export type Route =
  | { to: "home" }
  | { to: "play" }
  | { to: "space"; userId?: string; tab?: SpaceTab }
  | { to: "build"; id: string; tab?: BuildTab; contentKind?: ContentKind | "all"; filter?: "updates"; /** Prefill the content search. */ q?: string }
  | { to: "store"; q?: string; kind?: ProjectKind; target?: string; /** Project id or slug to open. */ project?: string }
  | { to: "cultstore"; tab?: StoreTab }
  | { to: "studio" }
  | { to: "analytics" }
  | { to: "guilds"; tab?: GuildTab; guildId?: string; channel?: string }
  | { to: "servers"; tab?: ServersTab; /** With tab "agent": a remote node's controller (none = this PC). */ node?: string }
  | { to: "friends"; tab?: FriendsTab }
  | { to: "settings"; section?: SettingsSection };

export type Area = "home" | "play" | "store" | "cultstore" | "studio" | "analytics" | "guilds" | "servers" | "friends" | "settings";

export const areaOf = (r: Route): Area => (r.to === "build" ? "play" : r.to === "space" ? "settings" : r.to);

/** Pages keep their state while only sub-tabs change, so the key ignores tabs. */
export function routeKey(r: Route): string {
  return r.to === "build" ? `build:${r.id}` : r.to;
}

/** Initial route from the URL hash, e.g. #/build/b-sky/content. Also the deep-link entry point. */
export function routeFromHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  switch (parts[0]) {
    case "build":
      return parts[1] ? { to: "build", id: parts[1], tab: parts[2] as BuildTab | undefined } : { to: "play" };
    case "store":
      if (parts[1] === "p" && parts[2]) return { to: "store", project: decodeURIComponent(parts[2]) };
      return { to: "store", q: parts[1] ? decodeURIComponent(parts[1]) : undefined };
    case "cultstore":
      return { to: "cultstore", tab: STORE_TABS.find((t) => t === parts[1]) };
    case "studio":
      return { to: "studio" };
    case "analytics":
      return { to: "analytics" };
    case "guilds":
      return { to: "guilds", tab: parts[1] as GuildTab | undefined, channel: parts[2] ? decodeURIComponent(parts[2]) : undefined };
    case "play":
      return { to: "play" };
    case "space":
      return parts[1] && ["overview", "family", "journal", "achievements", "titles"].includes(parts[1]) ? { to: "space", tab: parts[1] as SpaceTab } : { to: "space", userId: parts[1] };
    case "servers":
      return { to: "servers", tab: parts[1] as ServersTab | undefined, node: parts[1] === "agent" && parts[2] ? decodeURIComponent(parts[2]) : undefined };
    case "friends":
      return { to: "friends", tab: parts[1] as FriendsTab | undefined };
    case "settings":
      return { to: "settings", section: parts[1] as SettingsSection | undefined };
    default:
      return { to: "home" };
  }
}

const LAST_PAGE = "cultforge.gen3.lastPage";

/** No deep link: open the start page from Settings → Appearance (read straight from storage, before the stores hydrate). */
function startRoute(): Route {
  if (typeof window === "undefined") return { to: "home" };
  if (window.location.hash.replace(/^#\/?/, "")) return routeFromHash(window.location.hash);
  try {
    const start = JSON.parse(localStorage.getItem("cultforge.gen3.ui") ?? "null")?.state?.prefs?.startPage as string | undefined;
    if (start === "last") return routeFromHash(localStorage.getItem(LAST_PAGE) ?? "");
    if (start && ["play", "store", "cultstore", "studio", "guilds", "servers", "friends"].includes(start)) return { to: start } as Route;
  } catch {
    /* unreadable settings: Home */
  }
  return { to: "home" };
}

/** The area last visited, for "Start page: Last visited". Only top-level pages, never a build that may be gone. */
function rememberPage(r: Route) {
  const area = areaOf(r);
  try {
    localStorage.setItem(LAST_PAGE, area === "settings" ? "settings" : area);
  } catch {
    /* storage full: keep the old value */
  }
}

interface NavState {
  route: Route;
  stack: Route[];
  go: (r: Route) => void;
  replace: (r: Route) => void;
  back: () => void;
}

export const useNav = create<NavState>()((set) => ({
  route: startRoute(),
  stack: [],
  go: (r) =>
    set((s) => {
      if (JSON.stringify(s.route) === JSON.stringify(r)) return s;
      rememberPage(r);
      return { route: r, stack: [...s.stack, s.route].slice(-30) };
    }),
  replace: (r) => set({ route: r }),
  back: () =>
    set((s) => {
      const prev = s.stack[s.stack.length - 1];
      if (!prev) return s;
      return { route: prev, stack: s.stack.slice(0, -1) };
    }),
}));

export const go = (r: Route) => useNav.getState().go(r);

/** cultforge://<route> links (the installer registers the scheme) open that page, e.g. cultforge://guilds/chat or cultforge://nav/settings/java. */
export async function startDeepLinks() {
  if (!native) return;
  const open = (urls: string[] | null) => {
    const url = urls?.find((u) => u.startsWith("cultforge://"));
    if (url) go(routeFromHash(url.slice("cultforge://".length).replace(/^nav\//, "").split(/[?#]/)[0]));
  };
  try {
    const { getCurrent, onOpenUrl } = await import("@tauri-apps/plugin-deep-link");
    open(await getCurrent());
    await onOpenUrl(open);
  } catch {
    /* no deep-link plugin (dev without registration): links just focus the window */
  }
}
