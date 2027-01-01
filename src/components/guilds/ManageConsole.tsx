/**
 * Guild admin, in the guild's Manage tab. Same admin kit as the staff
 * console: a sidebar grouped by job with counts, a top bar with breadcrumbs,
 * the guild as scope, a guild-wide search and your role, and full-width
 * pages of tables, drawers and settings.
 *
 * Each section appears only for people the server lets do it (owner,
 * guild.edit, roles.manage, members.manage, channels.create, invites.create,
 * build publishing); the server checks again on every call.
 */
import { useEffect, useRef, useState, type ComponentType } from "react";
import { ClipboardList, Flame, FolderOpen, Hash, Megaphone, Rocket, Server as ServerIcon, Settings2, ShieldCheck, Ticket, Users } from "lucide-react";
import type { Guild } from "@/data/types";
import { cn } from "@/lib/cn";
import { useGuilds } from "@/stores/guilds";
import { loadChannels, loadForms, loadHotfixes, loadRoles, loadServerRecs, permsOf, rightsOf, useManage, type Rights } from "@/stores/guildsManage";
import { StorageFiles } from "@/components/ui/StorageFiles";
import { guildStorage } from "@/stores/storage";
import { ConsoleShell, PageBody, PageHeader, RoleBadge, ScopeBadge, Sidebar, SidebarHead, Topbar, type SideItem } from "@/components/adminkit/shell";
import { FormsManager, HotfixManager } from "./FormsHotfixes";
import { ChannelsAdmin, PostsAdmin, ReleasesAdmin, ServersAdmin, SettingsAdmin } from "./ManageContent";
import { InvitesAdmin, MembersAdmin, RolesAdmin } from "./ManagePeople";

type Section = "members" | "roles" | "invites" | "posts" | "forms" | "hotfixes" | "channels" | "servers" | "releases" | "files" | "settings";

interface SectionDef {
  id: Section;
  label: string;
  group: string;
  Icon: ComponentType<{ className?: string }>;
  can: (r: Rights, g: Guild) => boolean;
  hint: string;
}

const SECTIONS: SectionDef[] = [
  { id: "members", label: "Members", group: "Community", Icon: Users, can: (r) => r.members || r.assign, hint: "Roles, stats, removing people" },
  { id: "roles", label: "Roles", group: "Community", Icon: ShieldCheck, can: (r) => r.roles || r.assign, hint: "Ranks and the permission matrix" },
  { id: "invites", label: "Invites", group: "Community", Icon: Ticket, can: (r) => r.invites, hint: "Invite links" },
  { id: "posts", label: "Posts", group: "Content", Icon: Megaphone, can: (r) => r.editor, hint: "Updates and events" },
  { id: "forms", label: "Forms", group: "Content", Icon: ClipboardList, can: (r) => r.editor, hint: "Sign-ups and applications" },
  { id: "hotfixes", label: "Hotfixes", group: "Content", Icon: Flame, can: (r) => r.editor, hint: "Notes above the guild's builds" },
  { id: "channels", label: "Channels", group: "Infrastructure", Icon: Hash, can: (r) => r.channels, hint: "Chat channels" },
  { id: "servers", label: "Servers", group: "Infrastructure", Icon: ServerIcon, can: (r) => r.editor, hint: "Where the guild plays" },
  { id: "releases", label: "Releases", group: "Infrastructure", Icon: Rocket, can: (_r, g) => !!g.canPublish, hint: "Guild builds" },
  { id: "files", label: "Files", group: "Infrastructure", Icon: FolderOpen, can: (_r, g) => !!g.canPublish, hint: "Mods, packs and config CultForge hosts for you" },
  { id: "settings", label: "Settings", group: "Guild", Icon: Settings2, can: (r) => r.editor, hint: "Profile, discovery, branding" },
];

const NONE: never[] = [];

export function ManageConsole({ guild }: { guild: Guild }) {
  const perms = useManage((s) => permsOf(s, guild.id));
  const rights = rightsOf(perms);
  const sections = SECTIONS.filter((s) => s.can(rights, guild));
  const [nav, setNav] = useState<{ section: Section | null; open?: string; n: number }>({ section: null, n: 0 });
  const section = nav.section && sections.some((s) => s.id === nav.section) ? nav.section : (sections[0]?.id ?? null);
  const def = SECTIONS.find((s) => s.id === section);
  const go = (s: Section, open?: string) => {
    setNav((v) => ({ section: s, open, n: v.n + 1 }));
    document.getElementById("guild-admin-scroll")?.scrollTo({ top: 0 });
  };

  // Counts for the sidebar.
  const roles = useManage((s) => s.roles[guild.id]);
  const channels = useManage((s) => s.channels[guild.id]);
  const servers = useManage((s) => s.servers[guild.id]);
  const forms = useManage((s) => s.forms[guild.id]);
  const hotfixes = useManage((s) => s.hotfixes[guild.id]);
  const posts = useGuilds((s) => s.posts);
  const releases = useGuilds((s) => s.releases);
  const can = (id: Section) => sections.some((s) => s.id === id);
  useEffect(() => {
    if (rights.roles || rights.assign) void loadRoles(guild.id);
    if (rights.channels) void loadChannels(guild.id);
    if (rights.editor) {
      void loadServerRecs(guild.id);
      void loadForms(guild.id);
      void loadHotfixes(guild.id);
    }
  }, [guild.id, rights.roles, rights.assign, rights.channels, rights.editor]);

  const countOf = (id: Section): Pick<SideItem<Section>, "count" | "tone"> => {
    switch (id) {
      case "members":
        return { count: guild.members };
      case "roles":
        return { count: roles?.length };
      case "posts":
        return { count: posts.filter((p) => p.guildId === guild.id).length };
      case "forms":
        return { count: (forms ?? NONE).filter((f) => f.open).length || undefined };
      case "hotfixes": {
        const critical = (hotfixes ?? NONE).filter((h) => h.published && h.severity === "critical").length;
        return critical ? { count: critical, tone: "bad" } : { count: hotfixes?.length };
      }
      case "channels":
        return { count: channels?.length };
      case "servers":
        return { count: servers?.length };
      case "releases": {
        const drafts = releases.filter((r) => r.guildId === guild.id && r.draft).length;
        return drafts ? { count: `${drafts} draft`, tone: "warn" } : { count: releases.filter((r) => r.guildId === guild.id).length };
      }
      default:
        return {};
    }
  };
  const groups = [...new Set(sections.map((s) => s.group))].map((g) => ({ label: g, items: sections.filter((s) => s.group === g).map((s) => ({ id: s.id, label: s.label, Icon: s.Icon, hint: s.hint, ...countOf(s.id) })) }));
  const roleName = perms.owner ? "Owner" : guild.role === "Leader" ? "Leader" : (perms.roles.find((r) => r !== "@everyone") ?? guild.role);
  const permDetail = perms.owner ? "all permissions" : `${perms.list.length} ${perms.list.length === 1 ? "permission" : "permissions"}`;

  return (
    <ConsoleShell
      scrollId="guild-admin-scroll"
      sidebar={
        <Sidebar
          label="Guild admin sections"
          head={<SidebarHead mark={guild.icon ? <img src={guild.icon} alt="" className="size-full object-cover" /> : <span className="text-[10px] font-bold">{guild.tag}</span>} title="Guild admin" sub={guild.name} />}
          groups={groups}
          active={section}
          onSelect={(id) => go(id)}
        />
      }
      topbar={
        <Topbar
          scope={<ScopeBadge>{guild.tag}</ScopeBadge>}
          crumbs={[{ label: guild.name }, ...(def ? [{ label: def.group }, { label: def.label }] : [])]}
          search={<GuildSearch guild={guild} can={can} go={go} />}
          right={<RoleBadge role={roleName} detail={permDetail} tone={perms.owner || guild.role === "Leader" ? "accent" : "info"} title={perms.owner ? "Owner: every permission" : perms.list.join(", ") || "No permissions"} />}
        />
      }
    >
      {!section || !def ? (
        <div className="px-6 py-16 text-center">
          <div className="text-[14px] font-semibold text-fg">No admin tools for your role</div>
          <p className="mx-auto mt-1 max-w-md text-[12.5px] text-fg-3">You're staff in {guild.name}, but your roles don't include any management permissions. Ask the owner for guild.edit, roles.manage, members.manage, channels.create or invites.create.</p>
        </div>
      ) : (
        <div key={`${section}:${nav.n}`}>
          {section === "members" && <MembersAdmin guild={guild} rights={rights} openId={nav.open} />}
          {section === "roles" && <RolesAdmin guild={guild} rights={rights} openId={nav.open} />}
          {section === "invites" && <InvitesAdmin guild={guild} />}
          {section === "posts" && <PostsAdmin guild={guild} />}
          {section === "forms" && <FormsManager guild={guild} />}
          {section === "hotfixes" && <HotfixManager guild={guild} />}
          {section === "channels" && <ChannelsAdmin guild={guild} />}
          {section === "servers" && <ServersAdmin guild={guild} openId={nav.open} />}
          {section === "releases" && <ReleasesAdmin guild={guild} />}
          {section === "files" && <FilesAdmin key={guild.id} guildId={guild.id} />}
          {section === "settings" && <SettingsAdmin guild={guild} rights={rights} />}
        </div>
      )}
    </ConsoleShell>
  );
}

function FilesAdmin({ guildId }: { guildId: string }) {
  const [api] = useState(() => guildStorage(guildId));
  return (
    <>
      <PageHeader title="Files" desc="Mods, shaders, packs and config that CultForge hosts for your guild's builds." />
      <PageBody>
        <StorageFiles api={api} />
      </PageBody>
    </>
  );
}

/* ------------------------------------------------------------------- search */

interface Hit {
  key: string;
  label: string;
  kind: string;
  section: Section;
  open?: string;
}

/** Guild-wide search: members, roles, channels, servers, posts, forms and the sections themselves. */
function GuildSearch({ guild, can, go }: { guild: Guild; can: (s: Section) => boolean; go: (s: Section, open?: string) => void }) {
  const [q, setQ] = useState("");
  const [focus, setFocus] = useState(false);
  const [cursor, setCursor] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const members = useGuilds((s) => s.members);
  const posts = useGuilds((s) => s.posts);
  const roles = useManage((s) => s.roles[guild.id]);
  const channels = useManage((s) => s.channels[guild.id]);
  const servers = useManage((s) => s.servers[guild.id]);
  const forms = useManage((s) => s.forms[guild.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName) && !document.querySelector("[role=dialog][aria-modal]")) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const n = q.trim().toLowerCase();
  const hits: Hit[] = !n
    ? []
    : [
        ...SECTIONS.filter((s) => can(s.id) && s.label.toLowerCase().includes(n)).map((s) => ({ key: `s:${s.id}`, label: s.label, kind: "Page", section: s.id })),
        ...(can("members") ? members.filter((m) => m.guildId === guild.id && m.name.toLowerCase().includes(n)).slice(0, 5).map((m) => ({ key: `m:${m.id}`, label: m.name, kind: m.role, section: "members" as const, open: m.id })) : []),
        ...(can("roles") ? (roles ?? NONE).filter((r) => r.name.toLowerCase().includes(n)).map((r) => ({ key: `r:${r.id}`, label: r.name, kind: "Role", section: "roles" as const, open: r.id })) : []),
        ...(can("channels") ? (channels ?? NONE).filter((c) => c.name.toLowerCase().includes(n)).map((c) => ({ key: `c:${c.id}`, label: `#${c.name}`, kind: "Channel", section: "channels" as const })) : []),
        ...(can("servers") ? (servers ?? NONE).filter((s) => `${s.name} ${s.address}`.toLowerCase().includes(n)).map((s) => ({ key: `v:${s.id}`, label: s.name, kind: "Server", section: "servers" as const, open: s.id })) : []),
        ...(can("posts") ? posts.filter((p) => p.guildId === guild.id && p.title.toLowerCase().includes(n)).slice(0, 4).map((p) => ({ key: `p:${p.id}`, label: p.title, kind: p.kind === "event" ? "Event" : "Update", section: "posts" as const })) : []),
        ...(can("forms") ? (forms ?? NONE).filter((f) => f.title.toLowerCase().includes(n)).map((f) => ({ key: `f:${f.id}`, label: f.title, kind: "Form", section: "forms" as const })) : []),
      ].slice(0, 10);
  const at = Math.min(cursor, Math.max(0, hits.length - 1));
  const pick = (h: Hit) => {
    go(h.section, h.open);
    setQ("");
    input.current?.blur();
  };

  return (
    <div className="relative">
      <label className="flex h-8 w-[300px] max-w-[30vw] items-center gap-2 rounded-md border border-line bg-ink-1 px-2.5 transition-colors focus-within:border-accent/60">
        <svg viewBox="0 0 24 24" className="size-3.5 shrink-0 text-fg-3" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" strokeLinecap="round" />
        </svg>
        <input
          ref={input}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setCursor(0);
          }}
          onFocus={() => setFocus(true)}
          onBlur={() => window.setTimeout(() => setFocus(false), 120)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setCursor(Math.min(hits.length - 1, at + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setCursor(Math.max(0, at - 1));
            } else if (e.key === "Enter" && hits[at]) {
              pick(hits[at]);
            } else if (e.key === "Escape") {
              setQ("");
              input.current?.blur();
            }
          }}
          placeholder={`Search ${guild.tag}: members, roles, servers…`}
          spellCheck={false}
          autoComplete="off"
          aria-label="Search this guild's admin"
          className="min-w-0 flex-1 bg-transparent text-[12.5px] text-fg outline-none placeholder:text-fg-3"
        />
        <kbd className="rounded border border-line px-1 font-mono text-[10px] text-fg-4">/</kbd>
      </label>
      {focus && n && (
        <div role="listbox" className="absolute right-0 top-10 z-40 w-[360px] overflow-hidden rounded-lg border border-line-2 bg-ink-2 py-1 shadow-[0_20px_60px_-10px_rgb(0_0_0/0.95)]">
          {hits.length ? (
            hits.map((h, i) => (
              <button
                key={h.key}
                type="button"
                role="option"
                aria-selected={i === at}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setCursor(i)}
                onClick={() => pick(h)}
                className={cn("flex w-full items-center gap-3 px-3 py-1.5 text-left text-[12.5px]", i === at ? "bg-white/[0.06] text-fg" : "text-fg-2")}
              >
                <span className="min-w-0 flex-1 truncate">{h.label}</span>
                <span className="shrink-0 text-[11px] text-fg-4">{h.kind}</span>
              </button>
            ))
          ) : (
            <div className="px-3 py-3 text-[12px] text-fg-3">Nothing in {guild.tag} matches "{q.trim()}".</div>
          )}
        </div>
      )}
    </div>
  );
}
