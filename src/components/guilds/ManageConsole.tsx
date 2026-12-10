import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  CalendarDays,
  ClipboardList,
  Copy,
  Flame,
  Hash,
  ImageUp,
  KeyRound,
  Link,
  Megaphone,
  Newspaper,
  Pin,
  PinOff,
  Plus,
  Server as ServerIcon,
  Settings2,
  ShieldCheck,
  SquarePen,
  Ticket,
  Trash,
  UserCheck,
  Users,
} from "lucide-react";
import { Button, HoldButton } from "@/components/ui/Button";
import { Card, Chip, Empty, Input, SectionTitle, Segmented, Switch } from "@/components/ui/kit";
import { Modal, ModalHeader } from "@/components/ui/Overlay";
import type { Guild, GuildPost } from "@/data/types";
import { copy } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { ago, dayTime } from "@/lib/format";
import { useGuilds } from "@/stores/guilds";
import {
  deleteChannel,
  deleteNews,
  deleteServer,
  loadCatalog,
  loadChannels,
  loadRoles,
  loadServerRecs,
  loadSettings,
  permsOf,
  plainDescription,
  revokeInvite,
  rightsOf,
  saveChannel,
  saveRole,
  saveServer,
  saveSettings,
  serverImage,
  updateNews,
  uploadBranding,
  uploadServerImage,
  useManage,
  type ChannelRec,
  type GuildRole,
  type GuildServerRec,
  type GuildSettings,
  type Rights,
  type ServerDraft,
} from "@/stores/guildsManage";
import { AttendeesModal, EventEditModal, TEXTAREA } from "./EventTools";
import { FormsManager, HotfixManager } from "./FormsHotfixes";

type Section = "posts" | "settings" | "roles" | "channels" | "servers" | "invites" | "forms" | "hotfixes";

const SECTIONS: { id: Section; label: string; icon: ReactNode; can: (r: Rights) => boolean }[] = [
  { id: "posts", label: "Posts", icon: <Megaphone />, can: (r) => r.editor },
  { id: "settings", label: "Settings", icon: <Settings2 />, can: (r) => r.editor },
  { id: "roles", label: "Roles", icon: <ShieldCheck />, can: (r) => r.roles || r.assign },
  { id: "channels", label: "Channels", icon: <Hash />, can: (r) => r.channels },
  { id: "servers", label: "Servers", icon: <ServerIcon />, can: (r) => r.editor },
  { id: "invites", label: "Invites", icon: <Ticket />, can: (r) => r.invites },
  { id: "forms", label: "Forms", icon: <ClipboardList />, can: (r) => r.editor },
  { id: "hotfixes", label: "Hotfixes", icon: <Flame />, can: (r) => r.editor },
];

const LABEL = "mb-1 block text-[11.5px] text-fg-3";

/** Hidden file input behind a button. */
function FilePick({ label, onFile, accept = "image/png,image/jpeg,image/webp,image/gif" }: { label: string; onFile: (f: File) => void; accept?: string }) {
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

/* -------------------------------------------------------------------- posts */

function Composer({ guild }: { guild: Guild }) {
  const publish = useGuilds((s) => s.publish);
  const [kind, setKind] = useState<"news" | "event">("news");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [when, setWhen] = useState(24);
  return (
    <Card className="p-5">
      <SectionTitle title="Post to the guild" hint="Shows on everyone's guild overview and as a notification." />
      <Segmented value={kind} onChange={setKind} options={[{ value: "news", label: "Update" }, { value: "event", label: "Event" }]} />
      <div className="mt-4 space-y-3">
        <Input placeholder={kind === "event" ? "Event name" : "Headline"} value={title} onChange={(e) => setTitle(e.target.value)} wrapClassName="h-10" />
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} placeholder="Details" className={TEXTAREA} />
        {kind === "event" && (
          <div className="flex flex-wrap items-center gap-3 text-[12.5px] text-fg-2">
            <CalendarDays className="size-4 text-fg-3" /> Starts in
            <Segmented
              size="sm"
              value={String(when)}
              onChange={(v) => setWhen(Number(v))}
              options={[
                { value: "2", label: "2 hours" },
                { value: "24", label: "Tomorrow" },
                { value: "72", label: "3 days" },
                { value: "168", label: "Next week" },
              ]}
            />
            <span className="text-fg-3">{dayTime(Date.now() + when * 3600_000)}</span>
          </div>
        )}
        <div className="flex justify-end">
          <Button
            variant="primary"
            disabled={!title.trim()}
            icon={<Megaphone className="size-4" />}
            onClick={() => {
              publish(guild.id, { kind, title: title.trim(), body: body.trim(), tag: kind === "event" ? "Event" : "Update", startsAt: kind === "event" ? Date.now() + when * 3600_000 : undefined });
              setTitle("");
              setBody("");
            }}
          >
            {kind === "event" ? "Schedule event" : "Post update"}
          </Button>
        </div>
      </div>
    </Card>
  );
}

function NewsEditModal({ post, onClose }: { post: GuildPost | null; onClose: () => void }) {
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
    <Modal open={!!post} onClose={onClose} label="Edit update" className="max-w-xl">
      <ModalHeader title="Edit update" onClose={onClose} />
      <div className="space-y-3 px-6 pb-6 pt-2">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} wrapClassName="h-10" maxLength={200} />
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={7} className={TEXTAREA} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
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
        </div>
      </div>
    </Modal>
  );
}

function PostsSection({ guild }: { guild: Guild }) {
  const all = useGuilds((s) => s.posts);
  const posts = all.filter((p) => p.guildId === guild.id).sort((a, b) => b.at - a.at);
  const [editNews, setEditNews] = useState<GuildPost | null>(null);
  const [editEvent, setEditEvent] = useState<GuildPost | null>(null);
  const [rsvps, setRsvps] = useState<GuildPost | null>(null);
  return (
    <div className="space-y-5">
      <Composer guild={guild} />
      <div>
        <SectionTitle title="Published" hint="Pin one update to the top of the hall. Edits show for everyone right away." />
        <div className="space-y-2">
          {posts.map((p) => (
            <div key={p.id} className="flex items-center gap-3 rounded-xl border border-line bg-ink-1 px-3.5 py-2.5">
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg [&>svg]:size-4", p.kind === "event" ? "bg-accent/12 text-accent" : "bg-white/[0.05] text-fg-2")}>
                {p.kind === "event" ? <CalendarDays /> : <Newspaper />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-[13.5px] font-semibold">{p.title}</span>
                  {p.pinned && (
                    <Chip tone="accent" className="h-5" icon={<Pin className="size-3" />}>
                      Pinned
                    </Chip>
                  )}
                </div>
                <div className="text-[11.5px] text-fg-3">
                  {p.kind === "event" ? `${p.startsAt ? dayTime(p.startsAt) : "No date"} · ${p.going ?? 0} going` : `${p.author} · ${ago(p.at)}`}
                </div>
              </div>
              {p.kind === "event" ? (
                <>
                  <Button size="sm" variant="ghost" icon={<UserCheck className="size-3.5" />} onClick={() => setRsvps(p)}>
                    Attendees
                  </Button>
                  <Button size="sm" variant="ghost" icon={<SquarePen className="size-3.5" />} onClick={() => setEditEvent(p)}>
                    Edit
                  </Button>
                </>
              ) : (
                <>
                  <Button size="sm" variant="ghost" icon={p.pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />} onClick={() => void updateNews(p, { pinned: !p.pinned })}>
                    {p.pinned ? "Unpin" : "Pin"}
                  </Button>
                  <Button size="sm" variant="ghost" icon={<SquarePen className="size-3.5" />} onClick={() => setEditNews(p)}>
                    Edit
                  </Button>
                  <HoldButton size="sm" icon={<Trash className="size-3.5" />} onConfirm={() => void deleteNews(p)} title="Hold to delete">
                    Delete
                  </HoldButton>
                </>
              )}
            </div>
          ))}
          {!posts.length && <Empty icon={<Megaphone className="size-5" />} title="Nothing posted yet" />}
        </div>
      </div>
      <NewsEditModal post={editNews} onClose={() => setEditNews(null)} />
      <EventEditModal post={editEvent} onClose={() => setEditEvent(null)} />
      <AttendeesModal post={rsvps} onClose={() => setRsvps(null)} />
    </div>
  );
}

/* ----------------------------------------------------------------- settings */

function SettingsSection({ guild, rights }: { guild: Guild; rights: Rights }) {
  const saved = useManage((s) => s.settings[guild.id]);
  const [d, setD] = useState<GuildSettings | null>(null);
  const [tags, setTags] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void loadSettings(guild.id);
  }, [guild.id]);
  useEffect(() => {
    if (saved) {
      setD(saved);
      setTags(saved.tags.join(", "));
    }
  }, [saved]);
  if (!d) return <Card className="p-6 text-[12.5px] text-fg-3">Loading settings…</Card>;
  const next = { ...d, tags: tags.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 12) };
  const dirty = !saved || JSON.stringify(next) !== JSON.stringify(saved);
  return (
    <div className="space-y-5">
      <Card className="p-5">
        <SectionTitle title="Guild profile" hint="Shown in the guild hall, on invites and in Discover." />
        <div className="space-y-3">
          <label className="block">
            <span className={LABEL}>Name</span>
            <Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} maxLength={100} wrapClassName="h-10" />
          </label>
          <label className="block">
            <span className={LABEL}>Description · first line is the motto</span>
            <textarea rows={3} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} maxLength={400} className={TEXTAREA} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={LABEL}>Tags (comma separated)</span>
              <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="create, survival, pvp" />
            </label>
            <label className="block">
              <span className={LABEL}>Discord widget (server id or invite)</span>
              <Input value={d.discord} onChange={(e) => setD({ ...d, discord: e.target.value })} placeholder="None" />
            </label>
          </div>
          <label className="flex items-center gap-2.5 text-[12.5px] text-fg-2">
            <Switch checked={d.listed} onChange={(v) => setD({ ...d, listed: v })} label="Listed in Discover" /> Listed in Discover guilds
          </label>
          <div className="flex justify-end">
            <Button
              variant="primary"
              loading={busy}
              disabled={!dirty || d.name.trim().length < 3}
              onClick={async () => {
                setBusy(true);
                await saveSettings(guild.id, next);
                setBusy(false);
              }}
            >
              Save changes
            </Button>
          </div>
        </div>
      </Card>
      <Card className="p-5">
        <SectionTitle title="Icon and banner" hint="Icon up to 1 MB, banner up to 4 MB. PNG, JPEG, WebP or GIF." />
        <div className="flex items-center gap-4">
          <span className="grid size-16 place-items-center overflow-hidden rounded-2xl border border-line bg-ink-2 text-[12px] font-bold text-fg-3">
            {guild.icon ? <img src={guild.icon} alt="" className="size-full object-cover" /> : guild.tag}
          </span>
          <div className="relative h-16 flex-1 overflow-hidden rounded-2xl border border-line bg-ink-2">
            {guild.banner ? <img src={guild.banner} alt="" className="size-full object-cover" /> : <span className="grid h-full place-items-center text-[12px] text-fg-4">No banner</span>}
          </div>
        </div>
        <div className="mt-3 flex gap-2">
          <FilePick label="Upload icon" onFile={(f) => void uploadBranding(guild.id, "icon", f)} />
          <FilePick label="Upload banner" onFile={(f) => void uploadBranding(guild.id, "banner", f)} />
        </div>
      </Card>
      {!rights.owner && <p className="text-[12px] text-fg-4">Only the guild owner can transfer or delete the guild.</p>}
    </div>
  );
}

/* -------------------------------------------------------------------- roles */

function RoleEditor({ guild, role, maxRank, onClose }: { guild: Guild; role: GuildRole | "new" | null; maxRank: number; onClose: () => void }) {
  const catalog = useManage((s) => s.catalog);
  const [d, setD] = useState<Omit<GuildRole, "id"> & { id?: string }>({ name: "", color: "#7A2CFF", rank: 10, permissions: [] });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (role) setD(role === "new" ? { name: "", color: "#7A2CFF", rank: Math.min(10, maxRank - 1), permissions: ["messages.send"] } : role);
  }, [role, maxRank]);
  const groups = [...new Set(catalog.map((p) => p.group))];
  const reserved = role === "new" && ["guildmaster", "@everyone"].includes(d.name.trim().toLowerCase());
  const everyone = role !== "new" && role?.name === "@everyone";
  return (
    <Modal open={!!role} onClose={onClose} label="Role" className="max-w-2xl">
      <ModalHeader title={role === "new" ? "New role" : `Edit ${role?.name ?? ""}`} sub="Members with the role get every permission ticked here." onClose={onClose} />
      <div className="max-h-[64vh] space-y-4 overflow-y-auto px-6 pb-2 pt-2">
        <div className="grid grid-cols-[1fr_auto_auto] items-end gap-3">
          <label className="block">
            <span className={LABEL}>Name</span>
            <Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} maxLength={50} disabled={everyone} wrapClassName="h-10" />
          </label>
          <label className="block">
            <span className={LABEL}>Colour</span>
            <input type="color" value={d.color} onChange={(e) => setD({ ...d, color: e.target.value })} className="h-10 w-14 cursor-pointer rounded-[10px] border border-line bg-ink-2 p-1" />
          </label>
          <label className="block">
            <span className={LABEL}>Rank (1–{Math.min(99, maxRank - 1)})</span>
            <Input type="number" min={1} max={Math.min(99, maxRank - 1)} value={d.rank} onChange={(e) => setD({ ...d, rank: Math.max(0, Math.min(99, Number(e.target.value) || 0)) })} wrapClassName="h-10 w-28" disabled={everyone} />
          </label>
        </div>
        {reserved && <p className="text-[12px] text-bad">GuildMaster and @everyone are reserved names.</p>}
        {groups.map((g) => (
          <div key={g}>
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-4">{g}</div>
            <div className="grid grid-cols-2 gap-1.5">
              {catalog
                .filter((p) => p.group === g)
                .map((p) => {
                  const on = d.permissions.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setD({ ...d, permissions: on ? d.permissions.filter((x) => x !== p.id) : [...d.permissions, p.id] })}
                      className={cn("flex items-start gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors", on ? "border-accent/50 bg-accent/[0.07]" : "border-line hover:border-line-2")}
                    >
                      <span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded border text-[10px]", on ? "border-accent bg-accent text-accent-ink" : "border-line-2")}>{on ? "✓" : ""}</span>
                      <span className="min-w-0">
                        <span className="block font-mono text-[11.5px] text-fg">{p.id}</span>
                        <span className="block text-[11.5px] leading-snug text-fg-3">{p.description}</span>
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        ))}
        {!catalog.length && <p className="text-[12.5px] text-fg-3">Loading the permission list…</p>}
      </div>
      <div className="flex justify-end gap-2 px-6 py-5">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="primary"
          loading={busy}
          disabled={d.name.trim().length < 2 || reserved || (!everyone && (d.rank < 1 || d.rank >= maxRank))}
          onClick={async () => {
            setBusy(true);
            const ok = await saveRole(guild.id, { ...d, name: d.name.trim() });
            setBusy(false);
            if (ok) onClose();
          }}
        >
          {role === "new" ? "Create role" : "Save role"}
        </Button>
      </div>
    </Modal>
  );
}

function RolesSection({ guild, rights }: { guild: Guild; rights: Rights }) {
  const roles = useManage((s) => s.roles[guild.id]);
  const perms = useManage((s) => permsOf(s, guild.id));
  const [edit, setEdit] = useState<GuildRole | "new" | null>(null);
  useEffect(() => {
    void loadRoles(guild.id);
    void loadCatalog();
  }, [guild.id]);
  const list = [...(roles ?? [])].sort((a, b) => b.rank - a.rank);
  const top = perms.owner ? 1000 : Math.max(0, ...list.filter((r) => perms.roles.includes(r.name)).map((r) => r.rank));
  return (
    <div>
      <SectionTitle
        title="Roles"
        hint="Higher rank wins. You can create and edit roles ranked below your own. Give or take roles from a member's card in Members."
        action={
          rights.roles ? (
            <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setEdit("new")} disabled={top <= 1}>
              New role
            </Button>
          ) : undefined
        }
      />
      <div className="space-y-2">
        {list.map((r) => {
          const editable = rights.roles && (perms.owner || r.rank < top) && r.name.toLowerCase() !== "guildmaster";
          return (
            <div key={r.id} className="flex items-center gap-3 rounded-xl border border-line bg-ink-1 px-3.5 py-2.5">
              <span className="size-3 shrink-0 rounded-full" style={{ background: r.color }} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-[13.5px] font-semibold">{r.name}</span>
                  <span className="text-[11px] text-fg-4 tabular">rank {r.rank}</span>
                  {r.permissions.includes("guild.builds.publish") && (
                    <Chip tone="info" className="h-5">
                      publishes builds
                    </Chip>
                  )}
                </div>
                <div className="truncate font-mono text-[11px] text-fg-4">{r.permissions.join(" · ") || "no permissions"}</div>
              </div>
              {editable && (
                <Button size="sm" variant="ghost" icon={<SquarePen className="size-3.5" />} onClick={() => setEdit(r)}>
                  Edit
                </Button>
              )}
            </div>
          );
        })}
        {!list.length && <Empty icon={<KeyRound className="size-5" />} title="Loading roles…" />}
      </div>
      <RoleEditor guild={guild} role={edit} maxRank={Math.min(100, top)} onClose={() => setEdit(null)} />
    </div>
  );
}

/* ----------------------------------------------------------------- channels */

function ChannelEditor({ guild, ch, onClose }: { guild: Guild; ch: ChannelRec | "new" | null; onClose: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState<ChannelRec["type"]>("text");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!ch) return;
    setName(ch === "new" ? "" : ch.name);
    setDescription(ch === "new" ? "" : ch.description);
    setType(ch === "new" ? "text" : ch.type);
  }, [ch]);
  const hall = ch !== "new" && ch?.type === "guildhall";
  return (
    <Modal open={!!ch} onClose={onClose} label="Channel">
      <ModalHeader title={ch === "new" ? "New channel" : `#${ch?.name ?? ""}`} onClose={onClose} />
      <div className="space-y-3 px-6 pb-6 pt-2">
        <Input icon={<Hash className="size-3.5" />} placeholder="channel-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} wrapClassName="h-10" />
        <Input placeholder="Topic (optional)" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={255} />
        {!hall && (
          <Segmented size="sm" value={type === "guildhall" ? "text" : type} onChange={setType} options={[{ value: "text", label: "Chat" }, { value: "news", label: "Announcements" }, { value: "forum", label: "Forum" }]} />
        )}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            loading={busy}
            disabled={name.trim().length < 2}
            onClick={async () => {
              setBusy(true);
              const ok = await saveChannel(guild.id, { id: ch && ch !== "new" ? ch.id : undefined, name, description, type, position: ch && ch !== "new" ? ch.position : undefined });
              setBusy(false);
              if (ok) onClose();
            }}
          >
            {ch === "new" ? "Create" : "Save"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function ChannelsSection({ guild }: { guild: Guild }) {
  const list = useManage((s) => s.channels[guild.id]);
  const [edit, setEdit] = useState<ChannelRec | "new" | null>(null);
  useEffect(() => {
    void loadChannels(guild.id);
  }, [guild.id]);
  return (
    <div>
      <SectionTitle
        title="Channels"
        hint="The guildhall channel always stays."
        action={
          <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setEdit("new")}>
            New channel
          </Button>
        }
      />
      <div className="space-y-2">
        {(list ?? []).map((c) => (
          <div key={c.id} className="flex items-center gap-3 rounded-xl border border-line bg-ink-1 px-3.5 py-2.5">
            <Hash className="size-4 text-fg-3" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-[13.5px] font-semibold">{c.name}</span>
                {c.type !== "text" && (
                  <Chip className="h-5">{c.type === "news" ? "announcements" : c.type}</Chip>
                )}
              </div>
              {c.description && <div className="truncate text-[11.5px] text-fg-3">{c.description}</div>}
            </div>
            <Button size="sm" variant="ghost" icon={<SquarePen className="size-3.5" />} onClick={() => setEdit(c)}>
              Edit
            </Button>
            {c.type !== "guildhall" && (
              <HoldButton size="sm" icon={<Trash className="size-3.5" />} onConfirm={() => void deleteChannel(guild.id, c)} title="Hold to delete">
                Delete
              </HoldButton>
            )}
          </div>
        ))}
      </div>
      <ChannelEditor guild={guild} ch={edit} onClose={() => setEdit(null)} />
    </div>
  );
}

/* ------------------------------------------------------------------ servers */

const EMPTY_SERVER: ServerDraft = { name: "", description: "", address: "", port: 25565, requiredBuild: "", themeColor: "#7A2CFF", active: true };

function ServerEditor({ guild, rec, onClose }: { guild: Guild; rec: GuildServerRec | "new" | null; onClose: () => void }) {
  const allReleases = useGuilds((s) => s.releases);
  const releases = allReleases.filter((r) => r.guildId === guild.id);
  const [d, setD] = useState<ServerDraft>(EMPTY_SERVER);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!rec) return;
    setD(rec === "new" ? EMPTY_SERVER : { ...rec, description: plainDescription(rec.description) });
  }, [rec]);
  const pickBuild = (id: string) => {
    const r = releases.find((x) => x.id === id);
    setD({ ...d, buildId: id || undefined, requiredBuild: r ? `${r.name} ${r.version}` : d.requiredBuild });
  };
  return (
    <Modal open={!!rec} onClose={onClose} label="Server" className="max-w-xl">
      <ModalHeader title={rec === "new" ? "Add a server" : `Edit ${rec?.name ?? ""}`} sub="Members join through the launcher, which checks their build against this." onClose={onClose} />
      <div className="space-y-3 px-6 pb-2 pt-2">
        <label className="block">
          <span className={LABEL}>Name</span>
          <Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} maxLength={100} wrapClassName="h-10" />
        </label>
        <div className="grid grid-cols-[1fr_110px] gap-3">
          <label className="block">
            <span className={LABEL}>Address</span>
            <Input value={d.address} onChange={(e) => setD({ ...d, address: e.target.value })} placeholder="play.example.net" className="font-mono" />
          </label>
          <label className="block">
            <span className={LABEL}>Port</span>
            <Input type="number" min={1} max={65535} value={d.port} onChange={(e) => setD({ ...d, port: Number(e.target.value) || 25565 })} />
          </label>
        </div>
        {rec !== "new" && rec?.effective && rec.source !== "configured" && (
          <p className="text-[11.5px] text-info">Players are sent to {rec.effective} through the CultAgent tunnel while it is up.</p>
        )}
        <label className="block">
          <span className={LABEL}>Guild build</span>
          <select value={d.buildId ?? ""} onChange={(e) => pickBuild(e.target.value)} className="h-9 w-full rounded-[10px] border border-line bg-ink-2 px-3 text-[13px] text-fg outline-none focus:border-accent/60">
            <option value="">None (any client)</option>
            {releases.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} {r.version}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={LABEL}>Required build (what players need, e.g. "fabric 1.21.1")</span>
          <Input value={d.requiredBuild} onChange={(e) => setD({ ...d, requiredBuild: e.target.value })} />
        </label>
        <label className="block">
          <span className={LABEL}>Description</span>
          <textarea rows={3} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} maxLength={900} className={TEXTAREA} />
        </label>
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 text-[12.5px] text-fg-2">
            <input type="color" value={d.themeColor} onChange={(e) => setD({ ...d, themeColor: e.target.value })} className="h-7 w-9 cursor-pointer rounded-md border border-line bg-ink-2 p-0.5" /> Theme colour
          </label>
          <label className="flex items-center gap-2 text-[12.5px] text-fg-2">
            <Switch checked={d.active} onChange={(v) => setD({ ...d, active: v })} label="Open for joining" /> Open for joining
          </label>
        </div>
        {rec && rec !== "new" && (
          <div className="flex gap-2 pt-1">
            <FilePick label="Server icon" onFile={(f) => void uploadServerImage(guild.id, rec, "icon", f)} />
            <FilePick label="Cover image" onFile={(f) => void uploadServerImage(guild.id, rec, "cover", f)} />
          </div>
        )}
      </div>
      <div className="flex justify-end gap-2 px-6 py-5">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="primary"
          loading={busy}
          disabled={d.name.trim().length < 2 || !d.address.trim() || !d.requiredBuild.trim()}
          onClick={async () => {
            setBusy(true);
            const ok = await saveServer(guild.id, { ...d, id: rec && rec !== "new" ? rec.id : undefined }, rec && rec !== "new" ? rec : undefined);
            setBusy(false);
            if (ok) onClose();
          }}
        >
          {rec === "new" ? "Add server" : "Save"}
        </Button>
      </div>
    </Modal>
  );
}

function ServersSection({ guild }: { guild: Guild }) {
  const list = useManage((s) => s.servers[guild.id]);
  const [edit, setEdit] = useState<GuildServerRec | "new" | null>(null);
  useEffect(() => {
    void loadServerRecs(guild.id);
  }, [guild.id]);
  return (
    <div>
      <SectionTitle
        title="Servers"
        hint="Icon up to 1 MB, cover up to 4 MB. A server running CultAgent also reports its live status and game log."
        action={
          <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setEdit("new")}>
            Add server
          </Button>
        }
      />
      <div className="space-y-2">
        {(list ?? []).map((s) => {
          const icon = serverImage(guild.id, s, "icon");
          return (
            <div key={s.id} className="flex items-center gap-3 rounded-xl border border-line bg-ink-1 px-3.5 py-2.5">
              <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg" style={{ background: `${s.themeColor}33` }}>
                {icon ? <img src={icon} alt="" className="size-full object-cover" onError={(e) => e.currentTarget.remove()} /> : <ServerIcon className="size-4" style={{ color: s.themeColor }} />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-[13.5px] font-semibold">{s.name}</span>
                  {!s.active && (
                    <Chip className="h-5" tone="warn">
                      Closed
                    </Chip>
                  )}
                </div>
                <div className="truncate font-mono text-[11px] text-fg-3">
                  {s.address}
                  {s.port !== 25565 ? `:${s.port}` : ""} · {s.requiredBuild}
                </div>
              </div>
              <Button size="sm" variant="ghost" icon={<SquarePen className="size-3.5" />} onClick={() => setEdit(s)}>
                Edit
              </Button>
              <HoldButton size="sm" icon={<Trash className="size-3.5" />} onConfirm={() => void deleteServer(guild.id, s)} title="Hold to remove">
                Remove
              </HoldButton>
            </div>
          );
        })}
        {!list?.length && <Empty icon={<ServerIcon className="size-5" />} title="No guild servers" body="Add the server your guild plays on so members can join in one click." />}
      </div>
      <ServerEditor guild={guild} rec={edit} onClose={() => setEdit(null)} />
    </div>
  );
}

/* ------------------------------------------------------------------ invites */

const NO_INVITES: { code: string; url: string; at: number }[] = [];

function InvitesSection({ guild }: { guild: Guild }) {
  const made = useManage((s) => s.invites[guild.id] ?? NO_INVITES);
  const [code, setCode] = useState("");
  return (
    <div className="space-y-5">
      <Card className="p-5">
        <SectionTitle title="Invite links" hint="Anyone with a link can join until it runs out or you revoke it." />
        <Button
          variant="primary"
          icon={<Link className="size-4" />}
          onClick={async () => {
            const link = await useGuilds.getState().invite(guild.id);
            if (link) copy(link, "Invite link copied");
          }}
        >
          Create & copy invite link
        </Button>
        {made.length > 0 && (
          <div className="mt-4 space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-4">Made this session</div>
            {made.map((m) => (
              <div key={m.code} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2">
                <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-fg-2">{m.url}</span>
                <span className="text-[11px] text-fg-4">{ago(m.at)}</span>
                <Button size="xs" variant="ghost" icon={<Copy className="size-3" />} onClick={() => copy(m.url, "Invite link copied")} aria-label="Copy" />
                <HoldButton size="sm" onConfirm={() => void revokeInvite(guild.id, m.code)} title="Hold to revoke">
                  Revoke
                </HoldButton>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Card className="p-5">
        <SectionTitle title="Revoke an older invite" hint="Paste the code or link. You can revoke invites you made; the owner can revoke any." />
        <div className="flex gap-2">
          <Input placeholder="Code or https://invite.cultforge.com/…" value={code} onChange={(e) => setCode(e.target.value)} wrapClassName="flex-1" className="font-mono" />
          <Button variant="danger" disabled={!code.trim()} onClick={() => void revokeInvite(guild.id, code).then((ok) => ok && setCode(""))}>
            Revoke
          </Button>
        </div>
      </Card>
    </div>
  );
}

/* -------------------------------------------------------------------- shell */

/**
 * Guild management in the app. Each section appears only for people the
 * server lets do it (owner, guild.edit, roles.manage, members.manage,
 * channels.create, invites.create); the server checks again on every call.
 */
export function ManageConsole({ guild }: { guild: Guild }) {
  const perms = useManage((s) => permsOf(s, guild.id));
  const rights = rightsOf(perms);
  const sections = SECTIONS.filter((s) => s.can(rights));
  const [pick, setPick] = useState<Section>(sections[0]?.id ?? "invites");
  const section = sections.some((s) => s.id === pick) ? pick : (sections[0]?.id ?? "invites");
  return (
    <div className="mx-auto grid max-w-[1180px] grid-cols-[200px_minmax(0,1fr)] gap-6 px-6 py-6">
      <nav aria-label="Manage sections" className="space-y-0.5">
        <div className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-4">Manage {guild.tag}</div>
        {sections.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setPick(s.id)}
            aria-current={section === s.id ? "page" : undefined}
            className={cn("flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors [&>svg]:size-4", section === s.id ? "bg-white/[0.07] font-medium text-fg" : "text-fg-3 hover:bg-white/[0.04] hover:text-fg-2")}
          >
            {s.icon}
            {s.label}
          </button>
        ))}
        {(rights.members || rights.assign) && (
          <p className="px-2.5 pt-3 text-[11.5px] leading-relaxed text-fg-4">
            <Users className="mr-1 inline size-3.5" />
            To change someone's roles or remove them, open their card in Members.
          </p>
        )}
      </nav>
      <div className="min-w-0">
        {section === "posts" && <PostsSection guild={guild} />}
        {section === "settings" && <SettingsSection guild={guild} rights={rights} />}
        {section === "roles" && <RolesSection guild={guild} rights={rights} />}
        {section === "channels" && <ChannelsSection guild={guild} />}
        {section === "servers" && <ServersSection guild={guild} />}
        {section === "invites" && <InvitesSection guild={guild} />}
        {section === "forms" && <FormsManager guild={guild} />}
        {section === "hotfixes" && <HotfixManager guild={guild} />}
      </div>
    </div>
  );
}
