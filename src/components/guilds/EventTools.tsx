import { useEffect, useState } from "react";
import { CalendarClock, MapPin, UserCheck } from "lucide-react";
import { Button, Spinner } from "@/components/ui/Button";
import { Avatar, Chip, Input } from "@/components/ui/kit";
import { Modal, ModalHeader } from "@/components/ui/Overlay";
import type { GuildPost } from "@/data/types";
import { hueFor } from "@/backend/sidecar";
import { loadRsvps, updateEvent, type Rsvp } from "@/stores/guildsManage";

/** <input type="datetime-local"> value for a timestamp, in local time. */
export const localInput = (ts: number) => {
  const d = new Date(ts - new Date(ts).getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 16);
};

export const TEXTAREA = "w-full resize-none rounded-[10px] border border-line bg-ink-2 px-3 py-2 text-[13px] outline-none placeholder:text-fg-4 focus:border-accent/60";

/** Edit an event's title, details, time and place (`PATCH .../events/{eid}`). */
export function EventEditModal({ post, onClose }: { post: GuildPost | null; onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [when, setWhen] = useState("");
  const [location, setLocation] = useState("");
  const [cap, setCap] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!post) return;
    setTitle(post.title);
    setBody(post.body);
    setWhen(localInput(post.startsAt ?? Date.now()));
    setLocation(post.tag && post.tag !== "Event" ? post.tag : "");
    setCap("");
  }, [post]);
  const startsAt = Date.parse(when);
  return (
    <Modal open={!!post} onClose={onClose} label="Edit event" className="max-w-xl">
      <ModalHeader title="Edit event" sub="Everyone who RSVP'd sees the change." onClose={onClose} />
      <div className="space-y-3 px-6 pb-6 pt-2">
        <Input placeholder="Event name" value={title} onChange={(e) => setTitle(e.target.value)} wrapClassName="h-10" maxLength={200} />
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={5} placeholder="Details (markdown)" className={TEXTAREA} />
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-[11.5px] text-fg-3">
            Starts
            <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} wrapClassName="mt-1" icon={<CalendarClock className="size-3.5" />} />
          </label>
          <label className="block text-[11.5px] text-fg-3">
            Where
            <Input placeholder="East portal, Ashen SMP…" value={location} onChange={(e) => setLocation(e.target.value)} wrapClassName="mt-1" icon={<MapPin className="size-3.5" />} maxLength={255} />
          </label>
        </div>
        <label className="block text-[11.5px] text-fg-3">
          Seats (optional)
          <Input type="number" min={1} placeholder="No limit" value={cap} onChange={(e) => setCap(e.target.value)} wrapClassName="mt-1 w-40" />
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            loading={busy}
            disabled={!title.trim() || !Number.isFinite(startsAt)}
            onClick={async () => {
              if (!post) return;
              setBusy(true);
              const ok = await updateEvent(post, { title, body, startsAt, location, maxParticipants: Number(cap) > 0 ? Number(cap) : undefined });
              setBusy(false);
              if (ok) onClose();
            }}
          >
            Save event
          </Button>
        </div>
      </div>
    </Modal>
  );
}

const STATUS_LABEL: Record<string, string> = { going: "Going", maybe: "Maybe", not_going: "Can't make it" };

/** Who's coming (`GET .../events/{eid}/rsvp`). */
export function AttendeesModal({ post, onClose }: { post: GuildPost | null; onClose: () => void }) {
  const [list, setList] = useState<Rsvp[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!post) return;
    let alive = true;
    setList(null);
    setError("");
    loadRsvps(post)
      .then((l) => alive && setList(l))
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [post]);
  const groups = ["going", "maybe", "not_going"].map((s) => [s, (list ?? []).filter((r) => (r.status || "going") === s)] as const).filter(([, l]) => l.length);
  return (
    <Modal open={!!post} onClose={onClose} label="Attendees">
      <ModalHeader title={post?.title ?? "Event"} sub={list ? `${list.filter((r) => r.status === "going").length} going` : undefined} onClose={onClose} />
      <div className="max-h-[60vh] overflow-y-auto px-6 pb-6 pt-1">
        {error ? (
          <p className="py-6 text-center text-[12.5px] text-fg-3">{error}</p>
        ) : !list ? (
          <div className="flex items-center justify-center gap-2 py-8 text-[12.5px] text-fg-3">
            <Spinner className="size-3.5" /> Loading…
          </div>
        ) : !list.length ? (
          <p className="py-6 text-center text-[12.5px] text-fg-3">Nobody has answered yet.</p>
        ) : (
          groups.map(([status, rows]) => (
            <div key={status} className="mb-3">
              <div className="mb-1 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-4">
                {status === "going" && <UserCheck className="size-3.5 text-ok" />} {STATUS_LABEL[status] ?? status} · {rows.length}
              </div>
              <div className="grid grid-cols-2 gap-1">
                {rows.map((r) => (
                  <div key={r.userId} className="flex items-center gap-2 rounded-lg px-2 py-1.5">
                    <Avatar name={r.name} hue={hueFor(r.userId)} src={r.avatar} size={24} />
                    <span className="truncate text-[12.5px]">{r.name}</span>
                    {status === "maybe" && (
                      <Chip className="ml-auto h-5" tone="warn">
                        maybe
                      </Chip>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </Modal>
  );
}
