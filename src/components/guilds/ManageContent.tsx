/**
 * Guild admin: Posts, Channels, Servers, Releases and Settings. Tables with
 * row menus, editing in a docked drawer, settings as labelled sections with
 * a sticky save bar. Gating comes from ManageConsole (rightsOf).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Crown, Hash, ImageUp, LogOut, Pin, PinOff, Plus, Rocket, Server as ServerIcon, SquarePen, Trash, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Segmented, Switch } from "@/components/ui/kit";
import type { Guild, GuildPost, GuildRelease } from "@/data/types";
import { copy } from "@/lib/actions";
import { size as fmtSize } from "@/lib/format";
import { skipWhileBusy } from "@/lib/timeout";
import { bindServer, nodeCaps, useAgentCtx, useAgents } from "@/stores/agentsLive";
import { useGuilds } from "@/stores/guilds";
import { deleteRelease } from "@/stores/guildsLive";
import { rawServerId } from "@/stores/guildsActivity";
import {
  deleteChannel,
  deleteNews,
  deleteServer,
  leaveGuild,
  loadChannels,
  loadRoles,
  loadServerRecs,
  reorderChannels,
  loadSettings,
  plainDescription,
  saveChannel,
  saveServer,
  saveSettings,
  serverImage,
  updateNews,
  uploadBranding,
  uploadServerImage,
  useManage,
  type ChannelRec,
  type GuildServerRec,
  type GuildSettings,
  type Rights,
  type ServerDraft,
} from "@/stores/guildsManage";
import { useServers } from "@/stores/servers";
import { CopyId, Mono, Reason, RelTime, StatusPill } from "@/components/adminkit/bits";
import { confirmAction } from "@/components/adminkit/confirm";
import { DetailDrawer, EntityHeader, PropertyList, SubHeading } from "@/components/adminkit/detail";
import { DangerRow, DangerZone, Field, SaveBar, Select, SettingsSection, TextArea, TextInput, ToggleRow } from "@/components/adminkit/forms";
import { PageBody, PageHeader } from "@/components/adminkit/shell";
import { DataTable, EntityCell, FilterChip, SearchField, Toolbar, ToolbarDivider } from "@/components/adminkit/table";
import { AgentAddress } from "@/components/servers/AgentAddress";
import { AttendeesDrawer, EventEditDrawer } from "./EventTools";
import { ReleaseStudio } from "./ReleaseStudio";

/** Hidden file input behind a button. */
function FilePick({ label, onFile, accept = "image/png,image/jpeg,image/webp" }: { label: string; onFile: (f: File) => void; accept?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button size="sm" variant="secondary" icon={<ImageUp className="size-3.5" />} onClick={() => ref.current?.click()}>
        {label}
      </Button>
      <input
        ref={ref}
        type="file"
        accept={accept}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onFile(f);
        }}
      />
    </>
  );
}

const count = (n: number | undefined) => (n === undefined ? undefined : <span className="font-mono text-[12px] text-fg-3">{n}</span>);

/* -------------------------------------------------------------------- posts */

const WHEN = [
  { value: 2, label: "In 2 hours" },
  { value: 24, label: "Tomorrow" },
  { value: 72, label: "In 3 days" },
  { value: 168, label: "Next week" },
];

function NewPostDrawer({ guild, open, onClose }: { guild: Guild; open: boolean; onClose: () => void }) {
  const publish = useGuilds((s) => s.publish);
  const [kind, setKind] = useState<"news" | "event">("news");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [when, setWhen] = useState(24);
  return (
    <DetailDrawer
      open={open}
      onClose={onClose}
      label="New post"
      header={<EntityHeader title="New post" sub="Shows on everyone's guild overview and as a notification." />}
      footer={
        <>
          <div className="flex-1" />
          <Button size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={!title.trim()}
            onClick={() => {
              publish(guild.id, { kind, title: title.trim(), body: body.trim(), tag: kind === "event" ? "Event" : "Update", startsAt: kind === "event" ? Date.now() + when * 3600_000 : undefined });
              setTitle("");
              setBody("");
              onClose();
            }}
          >
            {kind === "event" ? "Schedule event" : "Post update"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Type">
          <Select value={kind} onChange={(e) => setKind(e.target.value as "news" | "event")}>
            <option value="news">Update</option>
            <option value="event">Event</option>
          </Select>
        </Field>
        <Field label={kind === "event" ? "Event name" : "Headline"} aside={`${title.length}/200`}>
          <TextInput value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
        </Field>
        <Field label="Details">
          <TextArea value={body} onChange={(e) => setBody(e.target.value)} rows={6} />
        </Field>
        {kind === "event" && (
          <Field label="Starts">
            <Select value={String(when)} onChange={(e) => setWhen(Number(e.target.value))}>
              {WHEN.map((w) => (
                <option key={w.value} value={w.value}>
                  {w.label}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>
    </DetailDrawer>
  );
}

function NewsDrawer({ post, onClose }: { post: GuildPost | null; onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (post) {
      setTitle(post.title);
      setBody(post.body);
    }
  }, [post]);
  return (
    <DetailDrawer
      open={!!post}
      onClose={onClose}
      label="Edit update"
      header={<EntityHeader title="Edit update" id={post?.id} status={post?.pinned ? <StatusPill tone="accent">Pinned</StatusPill> : undefined} sub={post ? `by ${post.author}` : undefined} />}
      footer={
        <>
          <div className="flex-1" />
          <Button size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="primary"
            loading={busy}
            disabled={!title.trim()}
            onClick={async () => {
              if (!post) return;
              setBusy(true);
              const ok = await updateNews(post, { title: title.trim(), body });
              setBusy(false);
              if (ok) onClose();
            }}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Headline" error={!title.trim() ? "Add a headline" : null} aside={`${title.length}/200`}>
          <TextInput value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} invalid={!title.trim()} />
        </Field>
        <Field label="Details" hint="Edits show for everyone right away.">
          <TextArea value={body} onChange={(e) => setBody(e.target.value)} rows={9} />
        </Field>
      </div>
    </DetailDrawer>
  );
}

const askDeletePost = (p: GuildPost) =>
  confirmAction({ title: "Delete update", target: p.title, targetSub: p.id, effects: ["It disappears from the guild hall for everyone.", "This can't be undone."], confirmLabel: "Delete update", danger: true, run: () => deleteNews(p) });

export function PostsAdmin({ guild }: { guild: Guild }) {
  const all = useGuilds((s) => s.posts);
  const [view, setView] = useState<"all" | "news" | "event" | "pinned">("all");
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [editNews, setEditNews] = useState<GuildPost | null>(null);
  const [editEvent, setEditEvent] = useState<GuildPost | null>(null);
  const [rsvps, setRsvps] = useState<GuildPost | null>(null);
  const posts = all.filter((p) => p.guildId === guild.id);
  const rows = posts.filter((p) => (view === "pinned" ? p.pinned : view === "all" ? true : p.kind === view)).filter((p) => p.title.toLowerCase().includes(q.trim().toLowerCase()));
  const only = (fn: () => void) => {
    setCreating(false);
    setEditNews(null);
    setEditEvent(null);
    setRsvps(null);
    fn();
  };
  const edit = (p: GuildPost) => only(() => (p.kind === "event" ? setEditEvent(p) : setEditNews(p)));
  const active = editNews?.id ?? editEvent?.id ?? rsvps?.id ?? null;
  return (
    <div>
      <PageHeader
        title="Posts"
        meta={count(posts.length)}
        desc="Updates and events on the guild hall. Pin one update to the top; edits show for everyone right away."
        actions={
          <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => only(() => setCreating(true))}>
            New post
          </Button>
        }
      />
      <PageBody className="space-y-3">
        <Toolbar>
          <SearchField value={q} onChange={setQ} placeholder="Search titles" />
          <ToolbarDivider />
          <FilterChip on={view === "all"} onClick={() => setView("all")} count={posts.length}>
            All
          </FilterChip>
          <FilterChip on={view === "news"} onClick={() => setView("news")} count={posts.filter((p) => p.kind === "news").length}>
            Updates
          </FilterChip>
          <FilterChip on={view === "event"} onClick={() => setView("event")} count={posts.filter((p) => p.kind === "event").length}>
            Events
          </FilterChip>
          <FilterChip on={view === "pinned"} onClick={() => setView("pinned")} count={posts.filter((p) => p.pinned).length}>
            Pinned
          </FilterChip>
        </Toolbar>
        <DataTable
          label="Posts"
          rows={rows}
          rowKey={(p) => p.id}
          defaultSort={{ id: "at", dir: "asc" }}
          onRowClick={edit}
          activeKey={active}
          empty={{ title: "Nothing posted yet", body: "Post an update or schedule an event; members see it on the guild hall." }}
          columns={[
            {
              id: "title",
              header: "Title",
              sort: (p) => p.title.toLowerCase(),
              cell: (p) => (
                <span className="flex min-w-0 items-center gap-2">
                  {p.pinned && <Pin className="size-3 shrink-0 text-accent" />}
                  <span className="truncate font-medium text-fg">{p.title}</span>
                </span>
              ),
            },
            { id: "kind", header: "Type", width: 100, sort: (p) => p.kind, cell: (p) => (p.kind === "event" ? <StatusPill tone="accent">Event</StatusPill> : <StatusPill>Update</StatusPill>) },
            { id: "author", header: "Author", width: 130, sort: (p) => p.author.toLowerCase(), cell: (p) => <span className="block truncate">{p.author}</span> },
            { id: "starts", header: "Starts", width: 120, sort: (p) => p.startsAt ?? Number.MAX_SAFE_INTEGER, cell: (p) => (p.kind === "event" ? <RelTime at={p.startsAt} empty="No date" /> : <span className="text-fg-4">—</span>) },
            { id: "going", header: "Going", width: 80, align: "right", sort: (p) => p.going ?? -1, cell: (p) => (p.kind === "event" ? <span className="tabular">{p.going ?? 0}</span> : <span className="text-fg-4">—</span>) },
            { id: "at", header: "Posted", width: 110, sort: (p) => -p.at, cell: (p) => <RelTime at={p.at} /> },
          ]}
          rowMenu={(p) =>
            p.kind === "event"
              ? [
                  { label: "Edit event", icon: <SquarePen />, onSelect: () => edit(p) },
                  { label: "Attendees", icon: <UserCheck />, onSelect: () => only(() => setRsvps(p)) },
                ]
              : [
                  { label: "Edit update", icon: <SquarePen />, onSelect: () => edit(p) },
                  { label: p.pinned ? "Unpin" : "Pin to the hall", icon: p.pinned ? <PinOff /> : <Pin />, onSelect: () => void updateNews(p, { pinned: !p.pinned }) },
                  "sep",
                  { label: "Delete…", icon: <Trash />, danger: true, onSelect: () => askDeletePost(p) },
                ]
          }
        />
      </PageBody>
      <NewPostDrawer guild={guild} open={creating} onClose={() => setCreating(false)} />
      <NewsDrawer post={editNews} onClose={() => setEditNews(null)} />
      <EventEditDrawer post={editEvent} onClose={() => setEditEvent(null)} />
      <AttendeesDrawer post={rsvps} onClose={() => setRsvps(null)} />
    </div>
  );
}

/* ----------------------------------------------------------------- channels */

const CHANNEL_LABEL: Record<ChannelRec["type"], string> = { text: "Chat", news: "Announcements", forum: "Forum", guildhall: "Main channel" };

const NAME_RULE = /^[a-z0-9][a-z0-9_-]{0,31}$/;
type Over = "" | "allow" | "deny";
const overOf = (v: boolean | undefined): Over => (v === true ? "allow" : v === false ? "deny" : "");
const OVER_OPTS: { value: Over; label: string }[] = [
  { value: "", label: "Default" },
  { value: "allow", label: "Allow" },
  { value: "deny", label: "Deny" },
];

/** Create or edit a text channel: name, topic, type, who can see and post, archive. Used by Manage and the chat channel list. */
export function ChannelDrawer({ guild, ch, onClose }: { guild: Guild; ch: ChannelRec | "new" | null; onClose: () => void }) {
  const roles = useManage((s) => s.roles[guild.id]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState<ChannelRec["type"]>("text");
  const [archived, setArchived] = useState(false);
  const [over, setOver] = useState<ChannelRec["overwrites"]>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!ch) return;
    setName(ch === "new" ? "" : ch.name);
    setDescription(ch === "new" ? "" : ch.description);
    setType(ch === "new" ? "text" : ch.type);
    setArchived(ch !== "new" && ch.archived);
    setOver(ch === "new" ? {} : ch.overwrites);
    void loadRoles(guild.id);
  }, [ch, guild.id]);
  const hall = ch !== "new" && ch?.type === "guildhall";
  const slug = name.trim().toLowerCase().replace(/^#/, "").replace(/\s+/g, "-");
  const err = !slug ? "Give it a name" : NAME_RULE.test(slug) ? null : "1–32 characters: lowercase letters, numbers, - and _";
  const setRule = (roleId: string, key: "view" | "post", v: Over) =>
    setOver((o) => {
      const next = { ...(o[roleId] ?? {}) };
      if (v) next[key] = v === "allow";
      else delete next[key];
      const out = { ...o, [roleId]: next };
      if (!Object.keys(next).length) delete out[roleId];
      return out;
    });
  const list = [...(roles ?? [])].filter((r) => r.name.toLowerCase() !== "guildmaster").sort((a, b) => b.rank - a.rank);
  return (
    <DetailDrawer
      open={!!ch}
      onClose={onClose}
      label="Channel"
      header={<EntityHeader lead={<Hash className="mt-1 size-4 text-fg-3" />} title={ch === "new" ? "New channel" : (ch?.name ?? "")} id={ch && ch !== "new" ? ch.id : undefined} status={hall ? <StatusPill tone="info">Always kept</StatusPill> : archived ? <StatusPill tone="neutral">Archived</StatusPill> : undefined} />}
      footer={
        <>
          <div className="flex-1" />
          <Button size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="primary"
            loading={busy}
            disabled={!!err}
            onClick={async () => {
              setBusy(true);
              const old = ch && ch !== "new" ? ch : null;
              const ok = await saveChannel(guild.id, {
                id: old?.id,
                name,
                description,
                type,
                position: old?.position,
                archived: old && old.archived !== archived ? archived : undefined,
                overwrites: JSON.stringify(over) !== JSON.stringify(old?.overwrites ?? {}) ? over : undefined,
              });
              setBusy(false);
              if (ok) onClose();
            }}
          >
            {ch === "new" ? "Create channel" : "Save"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Name" error={name ? err : null} hint="Lowercase letters, numbers, - and _. Spaces become dashes." aside={`${slug.length}/32`}>
          <TextInput placeholder="channel-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} invalid={!!name && !!err} />
        </Field>
        <Field label="Topic" hint="Optional. Shown at the top of the channel.">
          <TextInput value={description} onChange={(e) => setDescription(e.target.value)} maxLength={255} />
        </Field>
        <Field label="Type" hint={hall ? "The guild's main channel keeps its type." : undefined}>
          <Select value={type} onChange={(e) => setType(e.target.value as ChannelRec["type"])} disabled={hall}>
            {hall && <option value="guildhall">Main channel</option>}
            <option value="text">Chat</option>
            <option value="news">Announcements</option>
            <option value="forum">Forum</option>
          </Select>
        </Field>
        {!hall && ch !== "new" && (
          <ToggleRow label="Archived" hint="Read-only and hidden from the channel list. History stays.">
            <Switch checked={archived} onChange={setArchived} label="Archived" />
          </ToggleRow>
        )}
        <SubHeading>Who can see and post</SubHeading>
        <p className="-mt-2 text-[11.5px] text-fg-3">Default follows each role's permissions (View channels, Post messages). Allow on any role wins over Deny; @everyone is the base.</p>
        {roles ? (
          <div className="divide-y divide-line rounded-lg border border-line">
            {list.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
                <span className="flex min-w-[110px] flex-1 items-center gap-1.5 text-[12.5px]">
                  <span className="size-2 rounded-full" style={{ background: r.color }} /> {r.name}
                </span>
                <span className="flex items-center gap-1.5 text-[11px] text-fg-3">
                  See <Segmented size="sm" value={overOf(over[r.id]?.view)} onChange={(v) => setRule(r.id, "view", v)} options={OVER_OPTS} />
                </span>
                <span className="flex items-center gap-1.5 text-[11px] text-fg-3">
                  Post <Segmented size="sm" value={overOf(over[r.id]?.post)} onChange={(v) => setRule(r.id, "post", v)} options={OVER_OPTS} />
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-[12px] text-fg-3">Loading roles…</div>
        )}
      </div>
    </DetailDrawer>
  );
}

export function ChannelsAdmin({ guild }: { guild: Guild }) {
  const list = useManage((s) => s.channels[guild.id]);
  const [edit, setEdit] = useState<ChannelRec | "new" | null>(null);
  useEffect(() => {
    void loadChannels(guild.id);
  }, [guild.id]);
  const sorted = [...(list ?? [])].sort((a, b) => a.position - b.position);
  const move = (c: ChannelRec) => {
    const i = sorted.findIndex((x) => x.id === c.id);
    const swap = (j: number) => {
      const ids = sorted.map((x) => x.id);
      [ids[i], ids[j]] = [ids[j], ids[i]];
      void reorderChannels(guild.id, ids);
    };
    return [
      ...(i > 0 ? [{ label: "Move up", icon: <ArrowUp />, onSelect: () => swap(i - 1) }] : []),
      ...(i >= 0 && i < sorted.length - 1 ? [{ label: "Move down", icon: <ArrowDown />, onSelect: () => swap(i + 1) }] : []),
    ];
  };
  const askDelete = (c: ChannelRec) =>
    confirmAction({ title: "Delete channel", target: `#${c.name}`, targetSub: c.id, effects: ["The channel and its messages go away for everyone.", "This can't be undone."], confirmLabel: "Delete channel", danger: true, run: () => deleteChannel(guild.id, c) });
  return (
    <div>
      <PageHeader
        title="Channels"
        meta={count(list?.length)}
        desc="Text channels, with who can see and post in each. The main channel (#general) always stays; archived ones are read-only."
        actions={
          <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setEdit("new")}>
            New channel
          </Button>
        }
      />
      <PageBody>
        <DataTable
          label="Channels"
          rows={list ?? []}
          rowKey={(c) => c.id}
          loading={!list}
          defaultSort={{ id: "pos", dir: "asc" }}
          onRowClick={(c) => setEdit(c)}
          activeKey={edit && edit !== "new" ? edit.id : null}
          empty={{ title: "No channels" }}
          columns={[
            { id: "pos", header: "#", width: 56, sort: (c) => c.position, cell: (c) => <span className="font-mono text-fg-4 tabular">{c.position}</span> },
            {
              id: "name",
              header: "Channel",
              width: "24%",
              sort: (c) => c.name,
              cell: (c) => (
                <span className="flex min-w-0 items-center gap-1.5">
                  <Hash className="size-3.5 shrink-0 text-fg-3" />
                  <span className="truncate font-medium text-fg">{c.name}</span>
                </span>
              ),
            },
            { id: "type", header: "Type", width: 140, sort: (c) => c.type, cell: (c) => (c.archived ? <StatusPill tone="neutral">Archived</StatusPill> : <StatusPill tone={c.type === "guildhall" ? "info" : "neutral"} dot={false}>{CHANNEL_LABEL[c.type]}</StatusPill>) },
            { id: "topic", header: "Topic", cell: (c) => <span className="block truncate text-fg-3">{c.description || "—"}</span> },
            { id: "id", header: "Channel id", width: 150, cell: (c) => <CopyId id={c.id} short={12} /> },
          ]}
          rowMenu={(c) => [
            { label: "Edit", icon: <SquarePen />, onSelect: () => setEdit(c) },
            ...move(c),
            { label: "Copy channel id", icon: <Copy />, onSelect: () => copy(c.id, "Id copied") },
            ...(c.type !== "guildhall" ? ["sep" as const, { label: "Delete…", icon: <Trash />, danger: true, onSelect: () => askDelete(c) }] : []),
          ]}
        />
      </PageBody>
      <ChannelDrawer guild={guild} ch={edit} onClose={() => setEdit(null)} />
    </div>
  );
}

/* ------------------------------------------------------------------ servers */

const EMPTY_SERVER: ServerDraft = { name: "", description: "", address: "", port: 25565, requiredBuild: "", themeColor: "#7A2CFF", active: true };

function ServerDrawer({ guild, rec, onClose }: { guild: Guild; rec: GuildServerRec | "new" | null; onClose: () => void }) {
  const allReleases = useGuilds((s) => s.releases);
  const releases = allReleases.filter((r) => r.guildId === guild.id);
  const [d, setD] = useState<ServerDraft>(EMPTY_SERVER);
  const [busy, setBusy] = useState(false);
  /** "" = players use the typed address; else the CultAgent node to bind on save. */
  const [hostNode, setHostNode] = useState<string | null>(null);
  const ctx = useAgentCtx();
  const nodes = useAgents((s) => s.nodes);
  const hosts = useMemo(() => nodes.filter((n) => n.guildId === guild.id && nodeCaps(n, ctx).bindGuild), [nodes, ctx, guild.id]);
  useEffect(() => {
    if (!rec) return;
    setD(rec === "new" ? EMPTY_SERVER : { ...rec, description: plainDescription(rec.description) });
    setHostNode(null);
  }, [rec]);
  const pickBuild = (id: string) => {
    const r = releases.find((x) => x.id === id);
    setD({ ...d, buildId: id || undefined, requiredBuild: r ? `${r.name} ${r.version}` : d.requiredBuild });
  };
  const existing = rec && rec !== "new" ? rec : null;
  // The list refreshes while the drawer is open; the agent's address follows it.
  const live = useManage((s) => s.servers[guild.id]?.find((x) => x.id === existing?.id)) ?? existing;
  const bound = !!live && (!!live.node || live.tunnel);
  const agent = bound || hostNode !== null;
  const errs = {
    name: d.name.trim().length < 2 ? "At least 2 characters" : null,
    address: !agent && !d.address.trim() ? "Where players connect" : null,
    node: hostNode === "" ? "Pick the node that runs it" : null,
    build: !d.requiredBuild.trim() ? "Say what players need" : null,
  };
  const bad = errs.name || errs.address || errs.node || errs.build;
  const icon = existing ? serverImage(guild.id, existing, "icon") : undefined;
  return (
    <DetailDrawer
      open={!!rec}
      onClose={onClose}
      width={500}
      label="Server"
      header={
        <EntityHeader
          lead={
            <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-md border border-line" style={{ background: `${d.themeColor}22` }}>
              {icon ? <img src={icon} alt="" className="size-full object-cover" onError={(e) => e.currentTarget.remove()} /> : <ServerIcon className="size-4" style={{ color: d.themeColor }} />}
            </span>
          }
          title={rec === "new" ? "Add a server" : (existing?.name ?? "")}
          id={existing?.id}
          status={existing ? existing.active ? <StatusPill tone="ok">Open</StatusPill> : <StatusPill tone="warn">Closed</StatusPill> : undefined}
          sub="Members join through the launcher, which checks their build against this."
        />
      }
      footer={
        <>
          <div className="flex-1" />
          <Button size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="primary"
            loading={busy}
            disabled={!!bad}
            onClick={async () => {
              setBusy(true);
              const id = await saveServer(guild.id, { ...d, id: existing?.id }, existing ?? undefined);
              const node = !bound && hosts.find((n) => n.id === hostNode);
              if (id && node) {
                await bindServer(node, { kind: "guild", serverId: id, guildId: guild.id }, true, d.name.trim());
                await loadServerRecs(guild.id);
              }
              setBusy(false);
              if (id) onClose();
            }}
          >
            {rec === "new" ? "Add server" : "Save"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Name" error={d.name ? errs.name : null}>
          <TextInput value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} maxLength={100} invalid={!!d.name && !!errs.name} />
        </Field>
        {bound ? (
          <Field label="Address" hint="Reported by the agent; it changes when its tunnel does.">
            <AgentAddress nodeId={live.node} address={live.effective} tunnel={live.tunnel} at={live.tunnelAt} fallback={!!live.address} />
          </Field>
        ) : (
          <Field label="Where it runs" error={existing && errs.node}>
            <Segmented
              size="sm"
              value={hostNode === null ? "address" : "agent"}
              onChange={(v) => setHostNode(v === "agent" ? (hosts.length === 1 ? hosts[0].id : "") : null)}
              options={[
                { value: "address", label: "Its own address" },
                { value: "agent", label: "Hosted by CultAgent", disabled: !hosts.length },
              ]}
            />
            {hostNode !== null ? (
              <Select className="mt-2" value={hostNode} onChange={(e) => setHostNode(e.target.value)} aria-label="CultAgent node">
                <option value="">Pick a node…</option>
                {hosts.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                    {n.status === "online" ? "" : ` (${n.status})`}
                  </option>
                ))}
              </Select>
            ) : (
              !hosts.length && <p className="mt-1 text-[11.5px] text-fg-4">To host it on CultAgent, add a node to this guild first (Servers → Nodes).</p>
            )}
            {hostNode !== null && <p className="mt-1 text-[11.5px] text-fg-3">The node is bound as primary when you save, and reports the address players use.</p>}
          </Field>
        )}
        <div className="grid grid-cols-[1fr_110px] gap-3">
          <Field label={agent ? "Fallback address" : "Address"} hint={agent ? "Optional. Players use it while the agent's tunnel is down." : undefined} error={existing && errs.address}>
            <TextInput value={d.address} onChange={(e) => setD({ ...d, address: e.target.value })} placeholder={agent ? "None" : "play.example.net"} className="font-mono" />
          </Field>
          <Field label="Port">
            <TextInput type="number" min={1} max={65535} value={d.port} onChange={(e) => setD({ ...d, port: Number(e.target.value) || 25565 })} className="font-mono" />
          </Field>
        </div>
        <Field label="Guild build">
          <Select value={d.buildId ?? ""} onChange={(e) => pickBuild(e.target.value)}>
            <option value="">None (any client)</option>
            {releases.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} {r.version}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Required build" hint='What players need, e.g. "fabric 1.21.1".' error={existing && errs.build}>
          <TextInput value={d.requiredBuild} onChange={(e) => setD({ ...d, requiredBuild: e.target.value })} />
        </Field>
        <Field label="Description" aside={`${d.description.length}/900`}>
          <TextArea rows={3} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} maxLength={900} />
        </Field>
        <div className="grid grid-cols-[120px_1fr] gap-3">
          <Field label="Theme colour">
            <input type="color" value={d.themeColor} onChange={(e) => setD({ ...d, themeColor: e.target.value })} className="h-8 w-full cursor-pointer rounded-md border border-line bg-ink-2 p-0.5" />
          </Field>
          <Field label="Joining">
            <ToggleRow label="Open for joining">
              <Switch checked={d.active} onChange={(v) => setD({ ...d, active: v })} label="Open for joining" />
            </ToggleRow>
          </Field>
        </div>
        {existing && (
          <>
            <SubHeading>Images</SubHeading>
            <p className="-mt-1 text-[11.5px] text-fg-3">Icon up to 1 MB, cover up to 4 MB. PNG, JPEG or WebP. Uploads apply at once.</p>
            <div className="flex gap-2">
              <FilePick label="Server icon" onFile={(f) => void uploadServerImage(guild.id, existing, "icon", f)} />
              <FilePick label="Cover image" onFile={(f) => void uploadServerImage(guild.id, existing, "cover", f)} />
            </div>
          </>
        )}
      </div>
    </DetailDrawer>
  );
}

export function ServersAdmin({ guild, openId }: { guild: Guild; openId?: string }) {
  const list = useManage((s) => s.servers[guild.id]);
  const live = useServers((s) => s.servers);
  const [edit, setEdit] = useState<GuildServerRec | "new" | null>(null);
  const [pendingOpen, setPendingOpen] = useState(openId ?? null);
  useEffect(() => {
    void loadServerRecs(guild.id);
    // CultAgent changes addresses on its own (tunnel up/down): keep the table and drawer current.
    const t = window.setInterval(skipWhileBusy(() => (document.hidden ? Promise.resolve() : loadServerRecs(guild.id))), 30_000);
    return () => window.clearInterval(t);
  }, [guild.id]);
  if (pendingOpen && list) {
    setPendingOpen(null);
    const hit = list.find((s) => s.id === pendingOpen);
    if (hit) setEdit(hit);
  }
  const liveOf = (s: GuildServerRec) => live.find((x) => rawServerId(x.id) === s.id || x.id === s.id);
  const askRemove = (s: GuildServerRec) =>
    confirmAction({ title: "Remove server", target: s.name, targetSub: s.effective || "No address yet", effects: ["Members no longer see it or join it from the launcher.", "The Minecraft server itself keeps running."], confirmLabel: "Remove server", danger: true, run: () => deleteServer(guild.id, s) });
  return (
    <div>
      <PageHeader
        title="Servers"
        meta={count(list?.length)}
        desc="Where the guild plays. A server running CultAgent also reports its live status and game log."
        actions={
          <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setEdit("new")}>
            Add server
          </Button>
        }
      />
      <PageBody>
        <DataTable
          label="Servers"
          rows={list ?? []}
          rowKey={(s) => s.id}
          loading={!list}
          onRowClick={(s) => setEdit(s)}
          activeKey={edit && edit !== "new" ? edit.id : null}
          empty={{ title: "No guild servers", body: "Add the server your guild plays on so members can join in one click.", action: <Button size="sm" variant="secondary" icon={<Plus className="size-3.5" />} onClick={() => setEdit("new")}>Add server</Button> }}
          columns={[
            {
              id: "name",
              header: "Server",
              width: "24%",
              sort: (s) => s.name.toLowerCase(),
              cell: (s) => {
                const icon = serverImage(guild.id, s, "icon");
                return (
                  <EntityCell
                    lead={
                      <span className="grid size-6 shrink-0 place-items-center overflow-hidden rounded" style={{ background: `${s.themeColor}26` }}>
                        {icon ? <img src={icon} alt="" className="size-full object-cover" onError={(e) => e.currentTarget.remove()} /> : <ServerIcon className="size-3.5" style={{ color: s.themeColor }} />}
                      </span>
                    }
                    title={s.name}
                  />
                );
              },
            },
            {
              id: "addr",
              header: "Address",
              sort: (s) => s.effective,
              cell: (s) => (
                <span className="flex min-w-0 items-center gap-2">
                  {s.effective ? <Mono className="truncate">{s.effective}</Mono> : <span className="truncate text-fg-4">{s.node ? "Waiting for the agent" : "None"}</span>}
                  {s.tunnel && (
                    <StatusPill tone="info" dot={false} className="shrink-0">
                      CultAgent
                    </StatusPill>
                  )}
                </span>
              ),
            },
            { id: "build", header: "Required build", sort: (s) => s.requiredBuild, cell: (s) => <span className="block truncate">{s.requiredBuild || "—"}</span> },
            {
              id: "live",
              header: "Live",
              width: 130,
              sort: (s) => liveOf(s)?.players ?? -1,
              cell: (s) => {
                const l = liveOf(s);
                if (!l) return <span className="text-fg-4">—</span>;
                return l.status === "online" ? <StatusPill tone="ok">{`${l.players}/${l.max} online`}</StatusPill> : l.status === "starting" ? <StatusPill tone="warn">Starting</StatusPill> : <StatusPill>Offline</StatusPill>;
              },
            },
            { id: "join", header: "Joining", width: 100, sort: (s) => Number(!s.active), cell: (s) => (s.active ? <StatusPill tone="ok" dot={false}>Open</StatusPill> : <StatusPill tone="warn" dot={false}>Closed</StatusPill>) },
          ]}
          rowMenu={(s) => [
            { label: "Edit", icon: <SquarePen />, onSelect: () => setEdit(s) },
            { label: "Copy address", icon: <Copy />, disabled: !s.effective, onSelect: () => copy(s.effective, "Address copied") },
            "sep",
            { label: "Remove…", icon: <Trash />, danger: true, onSelect: () => askRemove(s) },
          ]}
        />
      </PageBody>
      <ServerDrawer guild={guild} rec={edit} onClose={() => setEdit(null)} />
    </div>
  );
}

/* ----------------------------------------------------------------- releases */

export function ReleasesAdmin({ guild }: { guild: Guild }) {
  const all = useGuilds((s) => s.releases);
  const [studio, setStudio] = useState<{ releaseId?: string } | null>(null);
  const rows = all.filter((r) => r.guildId === guild.id);
  return (
    <div>
      <PageHeader
        title="Releases"
        meta={count(rows.length)}
        desc="Guild builds members install and keep in sync. Publishing hashes a local build, matches each file on Modrinth and posts the changelog as guild news."
        actions={
          <Button size="sm" variant="primary" icon={<Rocket className="size-3.5" />} onClick={() => setStudio({})}>
            Open release studio
          </Button>
        }
      />
      <PageBody>
        <DataTable
          label="Releases"
          rows={rows}
          rowKey={(r) => r.id}
          defaultSort={{ id: "at", dir: "asc" }}
          onRowClick={(r) => setStudio({ releaseId: r.id })}
          empty={{ title: "No releases yet", body: "Publish a local build as the guild's first release." }}
          columns={[
            {
              id: "name",
              header: "Build",
              width: "26%",
              sort: (r) => r.name.toLowerCase(),
              cell: (r: GuildRelease) => (
                <EntityCell
                  lead={<span className="grid size-6 shrink-0 place-items-center overflow-hidden rounded bg-ink-3">{r.icon ? <img src={r.icon} alt="" className="size-full object-cover" onError={(e) => e.currentTarget.remove()} /> : <Rocket className="size-3.5 text-fg-3" />}</span>}
                  title={r.name}
                  sub={r.tagline}
                />
              ),
            },
            { id: "ver", header: "Version", width: 110, sort: (r) => r.version, cell: (r) => <Mono>{r.version}</Mono> },
            { id: "mc", header: "Minecraft", width: 150, sort: (r) => r.mc, cell: (r) => <span className="capitalize">{`${r.loader} ${r.mc}`}</span> },
            { id: "mods", header: "Mods", width: 80, align: "right", sort: (r) => r.mods, cell: (r) => <span className="tabular">{r.mods}</span> },
            { id: "size", header: "Size", width: 100, align: "right", sort: (r) => r.sizeMB, cell: (r) => <span className="tabular text-fg-3">{r.sizeKnown === false ? "—" : fmtSize(r.sizeMB)}</span> },
            { id: "state", header: "Status", width: 110, sort: (r) => Number(!!r.draft), cell: (r) => (r.draft ? <StatusPill tone="warn">Draft</StatusPill> : r.installable === false ? <StatusPill tone="bad">No file list</StatusPill> : <StatusPill tone="ok">Published</StatusPill>) },
            { id: "at", header: "Updated", width: 110, sort: (r) => -r.publishedAt, cell: (r) => <RelTime at={r.publishedAt} /> },
          ]}
          rowMenu={(r) => [
            { label: "Publish a new version…", icon: <Rocket />, onSelect: () => setStudio({ releaseId: r.id }) },
            { label: "Copy release id", icon: <Copy />, onSelect: () => copy(r.id, "Id copied") },
            "sep",
            {
              label: "Delete release…",
              icon: <Trash />,
              danger: true,
              onSelect: () =>
                confirmAction({
                  title: "Delete release",
                  target: r.name,
                  targetSub: `${r.version} · ${r.id}`,
                  effects: ["Members can't install or update it any more.", "Copies already installed stay on members' PCs.", "This can't be undone."],
                  confirmLabel: "Delete release",
                  danger: true,
                  run: () => deleteRelease(guild.id, r.id, r.name),
                }),
            },
          ]}
        />
      </PageBody>
      <ReleaseStudio open={!!studio} guild={guild} releaseId={studio?.releaseId} onClose={() => setStudio(null)} />
    </div>
  );
}

/* ----------------------------------------------------------------- settings */

export function SettingsAdmin({ guild, rights }: { guild: Guild; rights: Rights }) {
  const saved = useManage((s) => s.settings[guild.id]);
  const [d, setD] = useState<GuildSettings | null>(null);
  const [tags, setTags] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void loadSettings(guild.id);
  }, [guild.id]);
  const reset = (s: GuildSettings) => {
    setD(s);
    setTags(s.tags.join(", "));
  };
  const [seen, setSeen] = useState<GuildSettings | null>(null);
  if (saved && saved !== seen) {
    setSeen(saved);
    reset(saved);
  }
  if (!d) {
    return (
      <div>
        <PageHeader title="Settings" desc="Profile, discovery and branding." />
        <PageBody>
          <div className="rounded-lg border border-line px-4 py-8 text-center text-[12.5px] text-fg-3">Loading settings…</div>
        </PageBody>
      </div>
    );
  }
  const next = { ...d, tags: tags.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 12) };
  const dirty = !saved || JSON.stringify(next) !== JSON.stringify(saved);
  const nameErr = d.name.trim().length < 3 ? "At least 3 characters" : null;
  const tagCount = tags.split(",").map((t) => t.trim()).filter(Boolean).length;
  const askLeave = () =>
    confirmAction({ title: "Leave guild", target: guild.name, targetSub: guild.id, effects: ["You lose its channels, builds and servers, and your roles in it.", "You need a new invite to come back."], confirmLabel: "Leave guild", danger: true, run: () => leaveGuild(guild.id) });
  return (
    <div>
      <PageHeader title="Settings" desc="Profile, discovery and branding. Changes to text fields save together; image uploads apply at once." />
      <PageBody>
        <div>
          <SettingsSection title="Profile" desc="Shown in the guild hall, on invites and in Discover.">
            <Field label="Name" error={nameErr} aside={`${d.name.length}/100`}>
              <TextInput value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} maxLength={100} invalid={!!nameErr} />
            </Field>
            <Field label="Description" hint="The first line is the guild's motto." aside={`${d.description.length}/400`}>
              <TextArea rows={4} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} maxLength={400} />
            </Field>
          </SettingsSection>
          <SettingsSection title="Discovery" desc="Whether people outside the guild can find it, and what it's about.">
            <ToggleRow label="Listed in Discover" hint="Anyone can find the guild and ask to join.">
              <Switch checked={d.listed} onChange={(v) => setD({ ...d, listed: v })} label="Listed in Discover" />
            </ToggleRow>
            <Field label="Tags" hint="Comma separated, up to 12. Lower case." error={tagCount > 12 ? `${tagCount} tags; only the first 12 are kept` : null} aside={`${Math.min(tagCount, 12)}/12`}>
              <TextInput value={tags} onChange={(e) => setTags(e.target.value)} placeholder="create, survival, pvp" />
            </Field>
          </SettingsSection>
          <SettingsSection title="Integrations" desc="The Discord server whose widget shows on the guild hall. The server must enable its widget.">
            <Field label="Discord widget" hint="A server id or an invite link.">
              <TextInput value={d.discord} onChange={(e) => setD({ ...d, discord: e.target.value })} placeholder="None" className="font-mono" />
            </Field>
          </SettingsSection>
          <SettingsSection title="Branding" desc="Icon up to 1 MB, banner up to 4 MB. PNG, JPEG or WebP. Uploads apply at once.">
            <div className="flex items-center gap-3">
              <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-ink-2 text-[12px] font-bold text-fg-3">{guild.icon ? <img src={guild.icon} alt="" className="size-full object-cover" /> : guild.tag}</span>
              <div className="h-14 min-w-0 flex-1 overflow-hidden rounded-lg border border-line bg-ink-2">{guild.banner ? <img src={guild.banner} alt="" className="size-full object-cover" /> : <span className="grid h-full place-items-center text-[12px] text-fg-4">No banner</span>}</div>
            </div>
            <div className="flex gap-2">
              <FilePick label="Upload icon" onFile={(f) => void uploadBranding(guild.id, "icon", f)} />
              <FilePick label="Upload banner" onFile={(f) => void uploadBranding(guild.id, "banner", f)} />
            </div>
          </SettingsSection>
          <SettingsSection title="Guild record" desc="For support requests and bug reports.">
            <PropertyList
              items={[
                ["Guild id", <CopyId key="i" id={guild.id} />],
                ["Tag", <Mono key="t">{guild.tag}</Mono>],
                ["Founded", new Date(guild.founded).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })],
                ["Members", guild.members.toLocaleString()],
                ["Your access", rights.owner ? "Owner" : guild.role],
              ]}
            />
          </SettingsSection>
          <SettingsSection title="Danger zone" desc="Leaving can't be undone without a new invite.">
            <DangerZone>
              <DangerRow
                title="Leave the guild"
                desc={rights.owner ? "The owner can't leave; transfer ownership first." : "You stop being a member and lose your roles here."}
                action={
                  <Reason why={rights.owner ? "The owner can't leave the guild" : null}>
                    <Button size="sm" variant="danger" icon={<LogOut className="size-3.5" />} disabled={rights.owner} onClick={askLeave}>
                      Leave…
                    </Button>
                  </Reason>
                }
              />
              <DangerRow
                title="Transfer ownership or delete the guild"
                desc="Owner only, and not available in the launcher yet."
                action={
                  <Reason why="Not available in the launcher yet">
                    <Button size="sm" variant="danger" icon={<Crown className="size-3.5" />} disabled>
                      Unavailable
                    </Button>
                  </Reason>
                }
              />
            </DangerZone>
          </SettingsSection>
        </div>
        <SaveBar
          dirty={dirty}
          saving={busy}
          blocked={nameErr ? "Name is too short" : null}
          onDiscard={() => saved && reset(saved)}
          onSave={async () => {
            setBusy(true);
            await saveSettings(guild.id, next);
            setBusy(false);
          }}
        />
      </PageBody>
    </div>
  );
}

