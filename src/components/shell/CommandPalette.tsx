import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Archive,
  ArrowDownToLine,
  CloudOff,
  CornerDownLeft,
  FolderOpen,
  Keyboard,
  MessagesSquare,
  Palette,
  Play,
  Plus,
  Search,
  Server,
  Settings,
  Shield,
  ShoppingBag,
} from "lucide-react";
import { native } from "@/backend/tauri";
import { Cover } from "@/components/ui/Art";
import { Avatar, Glyph } from "@/components/ui/kit";
import { Kbd } from "@/components/ui/Tooltip";
import { playServer } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { ago, KIND_SINGULAR, LOADER_LABEL } from "@/lib/format";
import { useAccount } from "@/stores/account";
import { sortBuilds, useApp } from "@/stores/app";
import { useCatalog } from "@/stores/catalog";
import { go } from "@/stores/nav";
import { useServers } from "@/stores/servers";
import { launch } from "@/stores/session";
import { useSocial } from "@/stores/social";
import { ACCENTS, toast, useUi } from "@/stores/ui";
import { useAnalyst } from "@/stores/analytics";
import { NAV } from "./Rail";

interface Cmd {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  kbd?: string;
  keywords?: string;
  run: () => void;
}

function score(cmd: Cmd, q: string): number {
  if (!q) return 1;
  const hay = `${cmd.label} ${cmd.keywords ?? ""} ${cmd.hint ?? ""}`.toLowerCase();
  const label = cmd.label.toLowerCase();
  if (label.startsWith(q)) return 100 - label.length * 0.1;
  if (label.split(/\s+/).some((w) => w.startsWith(q))) return 80;
  if (hay.includes(q)) return 60;
  // Subsequence match, e.g. "sky pl" → "Play Skyforge".
  let i = 0;
  for (const ch of hay) if (ch === q[i]) i++;
  return i === q.length ? 30 : 0;
}

function useCommands(open: boolean): Cmd[] {
  const builds = useApp((s) => s.builds);
  const friends = useSocial((s) => s.friends);
  const servers = useServers((s) => s.servers);
  const catalog = useCatalog((s) => s.byId);
  const openThread = useSocial((s) => s.openThread);
  return useMemo(() => {
    if (!open) return [];
    const ui = useUi.getState();
    const list: Cmd[] = [];
    for (const b of sortBuilds(builds)) {
      list.push({
        id: `play-${b.id}`,
        group: "Builds",
        label: `Play ${b.name}`,
        hint: `${LOADER_LABEL[b.loader]} ${b.mc} · ${ago(b.lastPlayed)}`,
        icon: <Cover hues={b.hues} seed={b.id} className="size-6 rounded-md" mark={false} fade={false} />,
        keywords: `launch start ${b.tags.join(" ")}`,
        run: () => launch(b.id),
      });
    }
    for (const b of sortBuilds(builds)) {
      list.push({ id: `open-${b.id}`, group: "Builds", label: `Open ${b.name}`, hint: "Content, worlds, settings", icon: <FolderOpen className="size-4" />, run: () => go({ to: "build", id: b.id }) });
    }
    list.push(
      { id: "new-build", group: "Actions", label: "New build", hint: "Pick a version and loader", icon: <Plus className="size-4" />, kbd: "Ctrl N", keywords: "create instance add", run: () => ui.openModal("new-build") },
      { id: "join-guild", group: "Actions", label: "Join a guild with a code", icon: <Shield className="size-4" />, keywords: "invite", run: () => ui.openModal("join-guild") },
      { id: "add-server", group: "Actions", label: "Add a server", icon: <Server className="size-4" />, run: () => ui.openModal("add-server") },
      { id: "activity", group: "Actions", label: "Show activity", hint: "Downloads and installs", icon: <ArrowDownToLine className="size-4" />, kbd: "Ctrl J", run: () => ui.openPanel("activity") },
      { id: "backup", group: "Actions", label: "Back up the selected build", icon: <Archive className="size-4" />, run: () => useApp.getState().createBackup(useApp.getState().selectedId, "full") },
      { id: "messages", group: "Actions", label: "Open messages", icon: <MessagesSquare className="size-4" />, kbd: "Ctrl M", run: () => ui.openPanel("messages") },
      { id: "shortcuts", group: "Actions", label: "Keyboard shortcuts", icon: <Keyboard className="size-4" />, kbd: "?", run: () => ui.openModal("shortcuts") },
    );
    for (const n of NAV) {
      if (n.area === "analytics" && !useAnalyst.getState().analyst) continue;
      list.push({ id: `nav-${n.area}`, group: "Go to", label: n.label, icon: n.icon, kbd: n.kbd, run: () => go({ to: n.area } as never) });
    }
    list.push({ id: "nav-settings", group: "Go to", label: "Settings", icon: <Settings className="size-4" />, kbd: "Ctrl ,", run: () => go({ to: "settings" }) });
    for (const f of friends.filter((x) => x.presence !== "offline")) {
      list.push({
        id: `dm-${f.id}`,
        group: "Friends",
        label: `Message ${f.name}`,
        hint: f.activity ? `Playing ${f.activity.buildName}` : f.presence === "away" ? "Away" : "Online",
        icon: <Avatar name={f.name} hue={f.hue} src={f.avatar} size={22} presence={f.presence} />,
        keywords: f.handle,
        run: () => openThread(f.id),
      });
    }
    for (const sv of servers.filter((x) => x.status !== "offline")) {
      list.push({ id: `srv-${sv.id}`, group: "Servers", label: `Join ${sv.name}`, hint: `${sv.players}/${sv.max} online · ${sv.ping} ms`, icon: <Server className="size-4" />, keywords: sv.address, run: () => playServer(sv) });
    }
    // Projects seen in the Store this session (live Modrinth results, or the sample catalog).
    for (const p of Object.values(catalog).filter((x) => x.source === "modrinth").concat(Object.values(catalog).filter((x) => x.source !== "modrinth")).slice(0, 60)) {
      list.push({
        id: `proj-${p.id}`,
        group: "Store",
        label: p.title,
        hint: `${KIND_SINGULAR[p.kind]} by ${p.author}`,
        icon: <Glyph name={p.title} hue={p.hue} src={p.iconUrl} size={22} />,
        keywords: p.categories.join(" "),
        run: () => go({ to: "store", q: p.title, kind: p.kind }),
      });
    }
    for (const a of ACCENTS) {
      list.push({
        id: `accent-${a.id}`,
        group: "Appearance",
        label: `Accent: ${a.name}`,
        icon: <span className="size-3.5 rounded-full" style={{ background: a.hex }} />,
        keywords: "theme color",
        run: () => ui.setPref("accent", a.id),
      });
    }
    list.push({ id: "surface", group: "Appearance", label: ui.prefs.surface === "oled" ? "Switch to dim surfaces" : "Switch to pure black (OLED)", icon: <Palette className="size-4" />, keywords: "theme dark oled black", run: () => ui.setPref("surface", ui.prefs.surface === "oled" ? "dim" : "oled") });
    if (!native)
      list.push({
        id: "offline",
        group: "Appearance",
        label: ui.connection === "online" ? "Preview offline mode" : "Go back online",
        icon: <CloudOff className="size-4" />,
        keywords: "network connection",
        run: () => {
          ui.setConnection(ui.connection === "online" ? "offline" : "online");
          if (ui.connection === "offline") toast({ title: "Back online", tone: "ok" });
        },
      });
    else if (ui.connection === "offline")
      list.push({ id: "reconnect", group: "Appearance", label: "Reconnect to CultForge", icon: <CloudOff className="size-4" />, keywords: "network connection offline retry", run: () => void useAccount.getState().start() });
    return list;
  }, [open, builds, friends, servers, openThread, catalog]);
}

export function CommandPalette() {
  const open = useUi((s) => s.palette);
  const setOpen = useUi((s) => s.setPalette);
  const [q, setQ] = useState("");
  const [index, setIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const cmds = useCommands(open);

  const results = useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) {
      // Short default list: recent builds, then actions and navigation.
      const plays = cmds.filter((c) => c.id.startsWith("play-")).slice(0, 3).map((c) => ({ ...c, group: "Jump back in" }));
      return [...plays, ...cmds.filter((c) => c.group === "Actions").slice(0, 4), ...cmds.filter((c) => c.group === "Go to")];
    }
    const scored = cmds
      .map((c) => ({ c, s: score(c, query) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 24)
      .map((x) => x.c);
    const searchStore: Cmd = {
      id: "search-store",
      group: "Search",
      label: `Search the Store for “${q.trim()}”`,
      icon: <ShoppingBag className="size-4" />,
      run: () => go({ to: "store", q: q.trim() }),
    };
    return [...scored, searchStore];
  }, [cmds, q]);

  const groups = useMemo(() => {
    const map = new Map<string, Cmd[]>();
    for (const r of results) map.set(r.group, [...(map.get(r.group) ?? []), r]);
    return [...map.entries()];
  }, [results]);

  useEffect(() => setIndex(0), [q, open]);
  useEffect(() => {
    if (!open) setQ("");
  }, [open]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" });
  }, [index]);

  const run = (c: Cmd | undefined) => {
    if (!c) return;
    setOpen(false);
    c.run();
  };

  let flat = -1;
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[85] flex justify-center px-6 pt-[12vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}>
          <div className="absolute inset-0 bg-black/70 backdrop-blur-[2px]" onClick={() => setOpen(false)} />
          <motion.div
            role="dialog"
            aria-label="Command palette"
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ type: "spring", bounce: 0.1, duration: 0.3 }}
            className="relative flex max-h-[min(560px,70vh)] w-full max-w-[640px] flex-col overflow-hidden rounded-2xl border border-line-2 bg-ink-1 shadow-[0_40px_140px_-10px_rgb(0_0_0/1)]"
          >
            <div className="flex items-center gap-3 border-b border-line px-4">
              <Search className="size-4 text-fg-3" />
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Type a command, build, mod or friend…"
                className="h-14 flex-1 bg-transparent text-[15px] outline-none placeholder:text-fg-4"
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setIndex((i) => Math.min(results.length - 1, i + 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setIndex((i) => Math.max(0, i - 1));
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    run(results[index]);
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    setOpen(false);
                  }
                }}
              />
              <Kbd>Esc</Kbd>
            </div>
            <div ref={listRef} className="flex-1 overflow-y-auto p-2">
              {groups.map(([group, items]) => (
                <div key={group} className="mb-1">
                  <div className="px-2.5 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-fg-4">{group}</div>
                  {items.map((c) => {
                    flat++;
                    const i = flat;
                    const on = i === index;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        data-index={i}
                        onMouseMove={() => setIndex(i)}
                        onClick={() => run(c)}
                        className={cn("relative flex h-10 w-full items-center gap-3 rounded-lg px-2.5 text-left", on ? "text-fg" : "text-fg-2")}
                      >
                        {on && <motion.span layoutId="palette-hl" className="absolute inset-0 rounded-lg bg-white/[0.07]" transition={{ type: "spring", bounce: 0, duration: 0.2 }} />}
                        <span className="relative grid size-6 shrink-0 place-items-center text-fg-2">{c.icon}</span>
                        <span className="relative min-w-0 flex-1 truncate text-[13px]">
                          {c.label}
                          {c.hint && <span className="ml-2 text-[12px] text-fg-4">{c.hint}</span>}
                        </span>
                        {c.kbd && <Kbd className="relative">{c.kbd}</Kbd>}
                        {on && <CornerDownLeft className="relative size-3.5 text-fg-3" />}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
            <div className="flex items-center gap-4 border-t border-line px-4 py-2 text-[11px] text-fg-4">
              <span className="flex items-center gap-1.5">
                <Kbd>↑</Kbd>
                <Kbd>↓</Kbd> to move
              </span>
              <span className="flex items-center gap-1.5">
                <Kbd>↵</Kbd> to run
              </span>
              <span className="ml-auto flex items-center gap-1.5">
                <Play className="size-3" /> Tip: type a build name to launch it
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
