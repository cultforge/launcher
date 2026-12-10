/**
 * Ctrl+K inside the console: jump to a person, guild, invite or page, or
 * start an action. People, guilds and invites are searched on the server.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, CornerDownLeft, KeyRound, Megaphone, Play, RefreshCw, Search, Timer, Wrench, X } from "lucide-react";
import { Avatar, Glyph } from "@/components/ui/kit";
import { Kbd } from "@/components/ui/Tooltip";
import { hueFor } from "@/backend/sidecar";
import { cn } from "@/lib/cn";
import { pickAdminString, rowId, userDisplayName, userHandle } from "@/lib/adminParse";
import { useAdmin, type AdminSection } from "@/stores/admin";
import { guildName, inviteCode, isBanned, useGuilds, useInvites, useUsers } from "./feeds";
import { useDebounced } from "./hooks";
import { NAV_ITEMS } from "./nav";

interface Hit {
  id: string;
  group: string;
  label: string;
  sub?: string;
  icon: ReactNode;
  tag?: ReactNode;
  run: () => void;
}

export function CommandBar({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <AnimatePresence>{open && <Palette key="admin-palette" onClose={onClose} />}</AnimatePresence>;
}

function Palette({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const dq = useDebounced(q.trim(), 220);
  const remote = dq.length >= 2 ? dq : null;
  const setSection = useAdmin((s) => s.setSection);
  const openEntity = useAdmin((s) => s.openEntity);
  const stepUp = useAdmin((s) => s.stepUp);
  const refresh = useAdmin((s) => s.refresh);
  const capability = useAdmin((s) => s.capabilityActive);

  // Remote lookups share the console cache; disabled (key-less) below two characters.
  const users = useUsers(remote ?? "", "all", !!remote);
  const guilds = useGuilds(remote ?? "", !!remote);
  const invites = useInvites(remote ?? "", !!remote);

  useEffect(() => {
    input.current?.focus();
  }, []);

  const hits = useMemo(() => {
    const go = (fn: () => void) => () => {
      fn();
      onClose();
    };
    const needle = q.trim().toLowerCase();
    const match = (s: string) => !needle || s.toLowerCase().includes(needle);
    const out: Hit[] = [];
    if (remote) {
      for (const u of (users.data?.rows ?? []).slice(0, 6)) {
        const id = rowId(u, "user_id");
        const name = userDisplayName(u);
        out.push({
          id: `u:${id}`,
          group: "People",
          label: name,
          sub: [userHandle(u) && `@${userHandle(u)}`, pickAdminString(u, ["email"], "")].filter(Boolean).join(" · "),
          icon: <Avatar name={name} hue={hueFor(name)} size={24} />,
          tag: isBanned(u) ? <span className="text-[10.5px] font-medium text-bad">Banned</span> : undefined,
          run: go(() => openEntity({ kind: "user", id, label: name })),
        });
      }
      for (const g of (guilds.data ?? []).slice(0, 5)) {
        const id = rowId(g, "guild_id");
        out.push({
          id: `g:${id}`,
          group: "Guilds",
          label: guildName(g),
          sub: `${pickAdminString(g, ["tag"], "")} · ${pickAdminString(g, ["member_count", "members"], "?")} members`,
          icon: <Glyph name={guildName(g)} hue={hueFor(guildName(g))} size={24} />,
          run: go(() => openEntity({ kind: "guild", id, label: guildName(g) })),
        });
      }
      for (const r of (invites.data ?? []).slice(0, 4)) {
        const gid = pickAdminString(r, ["guild_id"], "");
        const gname = pickAdminString(r, ["guild_name", "guild_id"]);
        out.push({
          id: `i:${inviteCode(r)}`,
          group: "Invites",
          label: inviteCode(r),
          sub: `Invite to ${gname}`,
          icon: <span className="grid size-6 place-items-center rounded-md border border-line bg-ink-3 font-mono text-[9px] text-fg-3">#</span>,
          run: go(() => (gid ? openEntity({ kind: "guild", id: gid, label: gname }) : setSection("invites"))),
        });
      }
    }
    const actions: Hit[] = [
      ...(!capability ? [{ id: "a:step", group: "Actions", label: "Step up for write access", sub: "Needs a recent sign-in", icon: <KeyRound className="size-4" />, run: go(() => void stepUp()) }] : []),
      { id: "a:bc", group: "Actions", label: "New broadcast", sub: "Notify one person or everyone", icon: <Megaphone className="size-4" />, run: go(() => setSection("comms")) },
      { id: "a:rl", group: "Actions", label: "New throttle", sub: "Rate-limit a user, IP or path", icon: <Timer className="size-4" />, run: go(() => setSection("limits")) },
      { id: "a:rep", group: "Actions", label: "Run a report", icon: <Play className="size-4" />, run: go(() => setSection("reports")) },
      { id: "a:hf", group: "Actions", label: "Publish a hotfix notice", icon: <Wrench className="size-4" />, run: go(() => setSection("hotfixes")) },
      { id: "a:chk", group: "Actions", label: "Check admin access again", icon: <RefreshCw className="size-4" />, run: go(() => void refresh()) },
    ].filter((a) => match(a.label));
    const pages: Hit[] = NAV_ITEMS.filter((n) => match(n.label) || match(n.hint)).map((n) => ({
      id: `p:${n.id}`,
      group: "Go to",
      label: n.label,
      sub: n.hint,
      icon: <n.Icon className="size-4" />,
      tag: <Kbd className="h-[18px] text-[10px]">G {n.key.toUpperCase()}</Kbd>,
      run: go(() => setSection(n.id as AdminSection)),
    }));
    return needle ? [...out, ...pages, ...actions] : [...pages, ...actions];
  }, [q, remote, users.data, guilds.data, invites.data, capability, onClose, openEntity, setSection, stepUp, refresh]);

  const active = Math.min(cursor, Math.max(0, hits.length - 1));
  const searching = !!remote && (users.loading || guilds.loading || invites.loading);

  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-hit="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  let lastGroup = "";
  return (
    <div className="absolute inset-0 z-40 flex justify-center bg-black/55 pt-[12vh]" onMouseDown={onClose}>
      <motion.div
        role="dialog"
        aria-label="Admin command bar"
        initial={{ opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.14, ease: "easeOut" }}
        onMouseDown={(e) => e.stopPropagation()}
        className="flex h-fit max-h-[64vh] w-[640px] flex-col overflow-hidden rounded-2xl border border-line-2 bg-ink-2 shadow-[0_40px_120px_-20px_rgb(0_0_0/0.95)]"
      >
        <div className="flex h-14 shrink-0 items-center gap-3 border-b border-line px-4">
          <Search className="size-[18px] text-fg-3" />
          <input
            ref={input}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setCursor(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setCursor(Math.min(hits.length - 1, active + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setCursor(Math.max(0, active - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                hits[active]?.run();
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                onClose();
              }
            }}
            placeholder="Find a person, guild or invite, or type a page or action"
            spellCheck={false}
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent text-[14.5px] text-fg outline-none placeholder:text-fg-4"
          />
          {searching && <span className="text-[11px] text-fg-3">Searching…</span>}
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-7 place-items-center rounded-md text-fg-3 hover:bg-white/[0.06] hover:text-fg">
            <X className="size-4" />
          </button>
        </div>
        <div ref={list} className="min-h-0 flex-1 overflow-y-auto p-2">
          {hits.length === 0 && (
            <div className="px-3 py-8 text-center text-[12.5px] text-fg-3">{searching ? "Searching…" : `Nothing matches "${q.trim()}". Try a handle, email, guild tag or invite code.`}</div>
          )}
          {hits.map((h, i) => {
            const head = h.group !== lastGroup;
            lastGroup = h.group;
            return (
              <div key={h.id}>
                {head && <div className="px-2.5 pb-1 pt-2.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-fg-4">{h.group}</div>}
                <button
                  type="button"
                  data-hit={i}
                  onMouseMove={() => setCursor(i)}
                  onClick={h.run}
                  className={cn("flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left", i === active ? "bg-white/[0.07]" : "")}
                >
                  <span className="grid size-6 shrink-0 place-items-center text-fg-2">{h.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] text-fg">{h.label}</span>
                    {h.sub && <span className="block truncate text-[11.5px] text-fg-3">{h.sub}</span>}
                  </span>
                  {h.tag}
                  {i === active && <ArrowRight className="size-3.5 text-fg-3" />}
                </button>
              </div>
            );
          })}
        </div>
        <div className="flex h-9 shrink-0 items-center gap-4 border-t border-line px-4 text-[11px] text-fg-3">
          <span className="flex items-center gap-1.5">
            <Kbd className="h-[18px]">↑</Kbd>
            <Kbd className="h-[18px]">↓</Kbd> move
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd className="h-[18px]">
              <CornerDownLeft className="size-3" />
            </Kbd>
            open
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd className="h-[18px]">G</Kbd> then a letter jumps to a page
          </span>
          <span className="ml-auto">Searches people, guilds and invites on the server</span>
        </div>
      </motion.div>
    </div>
  );
}
