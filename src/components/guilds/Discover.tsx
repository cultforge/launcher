import { useEffect, useState } from "react";
import { create } from "zustand";
import { ArrowUpRight, Boxes, Compass, Mail, Search, Server as ServerIcon, Sparkles, Ticket, Users } from "lucide-react";
import { Cover } from "@/components/ui/Art";
import { Button, Spinner } from "@/components/ui/Button";
import { Chip, Input, Segmented } from "@/components/ui/kit";
import { Modal, ModalHeader } from "@/components/ui/Overlay";
import { native } from "@/backend/tauri";
import { hueFor, openExternal } from "@/backend/sidecar";
import { compact, until } from "@/lib/format";
import { useGuilds } from "@/stores/guilds";
import { discoverGuilds, loadPendingInvites, previewInvite, useManage, type DiscoverCard, type InvitePreview } from "@/stores/guildsManage";
import { toast } from "@/stores/ui";

const openLink = (url: string) => {
  if (!url) return;
  if (native) void openExternal(url).catch(() => toast({ title: "Couldn't open the link", body: url, tone: "bad" }));
  else window.open(url, "_blank", "noopener");
};

function GuildArt({ id, icon, banner, name, className }: { id: string; icon?: string; banner?: string; name: string; className?: string }) {
  const h = hueFor(id);
  return (
    <Cover hues={[h, (h + 60) % 360]} seed={id} className={className} markClassName="h-[120%] right-[4%] opacity-60" mark={!banner}>
      {banner && <img src={banner} alt="" draggable={false} onError={(e) => e.currentTarget.remove()} className="absolute inset-0 size-full object-cover opacity-60" />}
      <div className="flex h-full items-end p-3">
        <span className="grid size-11 place-items-center overflow-hidden rounded-[22%] bg-black/60 text-[13px] font-bold ring-1 ring-white/15">
          {icon ? <img src={icon} alt="" draggable={false} onError={(e) => e.currentTarget.remove()} className="size-full object-cover" /> : name.replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase()}
        </span>
      </div>
    </Cover>
  );
}

/** Look at an invite before joining (when the invite host answers with data). */
export function InviteCheck({ onJoined }: { onJoined?: () => void }) {
  const [code, setCode] = useState("");
  const [preview, setPreview] = useState<InvitePreview | null | "none" | "loading">(null);
  const join = (c: string) => {
    if (useGuilds.getState().joinWithCode(c)) onJoined?.();
    else toast({ title: "That doesn't look like an invite code", tone: "warn" });
  };
  return (
    <div className="rounded-xl border border-line bg-ink-2/50 p-3">
      <div className="mb-2 flex items-center gap-2 text-[12px] font-semibold text-fg-2">
        <Ticket className="size-3.5" /> Have an invite?
      </div>
      <div className="flex gap-2">
        <Input placeholder="Code or invite link" value={code} onChange={(e) => (setCode(e.target.value), setPreview(null))} wrapClassName="h-9 flex-1" onKeyDown={(e) => e.key === "Enter" && code.trim() && join(code)} />
        <Button
          variant="secondary"
          disabled={!code.trim()}
          loading={preview === "loading"}
          onClick={async () => {
            setPreview("loading");
            setPreview((await previewInvite(code)) ?? "none");
          }}
        >
          Preview
        </Button>
        <Button variant="primary" disabled={!code.trim()} onClick={() => join(code)}>
          Join
        </Button>
      </div>
      {preview && preview !== "loading" && (
        <div className="mt-3">
          {preview === "none" ? (
            <p className="text-[12px] text-fg-3">No preview for this invite. You can still join with it.</p>
          ) : !preview.valid ? (
            <p className="text-[12px] text-bad">This invite is invalid, used up or revoked.</p>
          ) : (
            <div className="flex items-center gap-3 rounded-lg border border-line bg-ink-1 p-2.5">
              <GuildArt id={preview.guildId || preview.code} icon={preview.icon} banner={preview.banner} name={preview.name} className="h-14 w-20 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13.5px] font-semibold">{preview.name}</div>
                <div className="line-clamp-2 text-[11.5px] text-fg-3">{preview.description}</div>
                <div className="mt-0.5 text-[11px] text-fg-4">
                  {preview.usesLeft !== undefined ? `${preview.usesLeft} uses left` : "No use limit"}
                  {preview.expiresAt ? ` · expires ${until(preview.expiresAt)}` : ""}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Invites sent to you personally (curated invites). */
export function PendingInvites({ onJoined }: { onJoined?: () => void }) {
  const pending = useManage((s) => s.pending);
  useEffect(() => {
    void loadPendingInvites();
  }, []);
  if (!pending.length) return null;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-[12px] font-semibold text-fg-2">
        <Mail className="size-3.5" /> Invited to
      </div>
      {pending.map((p) => (
        <div key={p.code} className="flex items-center gap-3 rounded-xl border border-accent/25 bg-accent/[0.05] px-3 py-2.5">
          <GuildArt id={p.guildId} icon={p.icon} name={p.guildName} className="h-10 w-14 shrink-0 rounded-lg" />
          <div className="min-w-0 flex-1 text-left">
            <div className="truncate text-[13px] font-semibold">{p.guildName}</div>
            {p.expiresAt && <div className="text-[11px] text-fg-3">expires {until(p.expiresAt)}</div>}
          </div>
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              if (useGuilds.getState().joinWithCode(p.code)) {
                useManage.setState((s) => ({ pending: s.pending.filter((x) => x.code !== p.code) }));
                onJoined?.();
              }
            }}
          >
            Accept
          </Button>
        </div>
      ))}
    </div>
  );
}

/** Publicly listed guilds (`GET /v1/guilds/discover`). Joining needs an invite from the guild. */
export function DiscoverModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"members" | "featured" | "newest">("members");
  const [list, setList] = useState<DiscoverCard[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    let alive = true;
    const t = window.setTimeout(() => {
      setError("");
      discoverGuilds(q, sort)
        .then((l) => alive && setList(l))
        .catch((e) => alive && (setError(e instanceof Error ? e.message : String(e)), setList([])));
    }, q ? 300 : 0);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [open, q, sort]);
  const mine = useGuilds((s) => s.guilds);
  return (
    <Modal open={open} onClose={onClose} label="Discover guilds" className="max-w-3xl">
      <ModalHeader title="Discover guilds" sub="Public guilds on CultForge. Ask one for an invite to join." onClose={onClose} />
      <div className="flex items-center gap-2 px-6 pb-3 pt-1">
        <Input icon={<Search className="size-3.5" />} placeholder="Search by name, tag or what they play" value={q} onChange={(e) => setQ(e.target.value)} wrapClassName="h-9 flex-1" autoFocus />
        <Segmented size="sm" value={sort} onChange={setSort} options={[{ value: "members", label: "Biggest" }, { value: "featured", label: "Featured" }, { value: "newest", label: "Newest" }]} />
      </div>
      <div className="max-h-[56vh] overflow-y-auto px-6 pb-4">
        {error ? (
          <p className="py-8 text-center text-[12.5px] text-fg-3">{error}</p>
        ) : !list ? (
          <div className="flex items-center justify-center gap-2 py-10 text-[12.5px] text-fg-3">
            <Spinner className="size-3.5" /> Looking…
          </div>
        ) : !list.length ? (
          <p className="py-8 text-center text-[12.5px] text-fg-3">No public guilds match.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {list.map((g) => {
              const joined = mine.some((x) => x.id === g.id);
              return (
                <div key={g.id} className="overflow-hidden rounded-2xl border border-line bg-ink-1">
                  <GuildArt id={g.id} icon={g.icon} banner={g.banner} name={g.name} className="h-24" />
                  <div className="p-3.5">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[14px] font-semibold">{g.name}</span>
                      {g.featured && (
                        <Chip tone="accent" className="h-5" icon={<Sparkles className="size-3" />}>
                          Featured
                        </Chip>
                      )}
                    </div>
                    <p className="mt-1 line-clamp-2 min-h-[34px] text-[12px] leading-relaxed text-fg-3">{g.description || "No description yet."}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-fg-3">
                      <span className="flex items-center gap-1">
                        <Users className="size-3" /> {compact(g.members)}
                      </span>
                      <span className="flex items-center gap-1">
                        <ServerIcon className="size-3" /> {g.servers}
                      </span>
                      <span className="flex items-center gap-1">
                        <Boxes className="size-3" /> {g.builds}
                      </span>
                      {g.tags.slice(0, 3).map((t) => (
                        <span key={t} className="rounded bg-white/[0.06] px-1.5 text-fg-2">
                          {t}
                        </span>
                      ))}
                    </div>
                    <div className="mt-3 flex gap-2">
                      {joined ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          className="flex-1"
                          onClick={() => {
                            useGuilds.getState().setActive(g.id);
                            onClose();
                          }}
                        >
                          You're in · open
                        </Button>
                      ) : (
                        <Button size="sm" variant="secondary" className="flex-1" icon={<ArrowUpRight className="size-3.5" />} disabled={!g.shareUrl} onClick={() => openLink(g.shareUrl)}>
                          Guild page
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <div className="border-t border-line px-6 py-4">
        <InviteCheck onJoined={onClose} />
      </div>
    </Modal>
  );
}

const useDiscover = create<{ open: boolean }>()(() => ({ open: false }));
export const openDiscover = () => useDiscover.setState({ open: true });

/** The Discover modal, opened from anywhere with openDiscover(). */
export function DiscoverHost() {
  const open = useDiscover((s) => s.open);
  return <DiscoverModal open={open} onClose={() => useDiscover.setState({ open: false })} />;
}

export { Compass as DiscoverIcon };
