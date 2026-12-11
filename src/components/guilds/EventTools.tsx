import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Avatar } from "@/components/ui/kit";
import type { GuildPost } from "@/data/types";
import { hueFor } from "@/backend/sidecar";
import { loadRsvps, updateEvent, type Rsvp } from "@/stores/guildsManage";
import { StatusPill } from "@/components/adminkit/bits";
import { DetailDrawer, EntityHeader } from "@/components/adminkit/detail";
import { Field, TextArea, TextInput } from "@/components/adminkit/forms";
import { DataTable, EntityCell } from "@/components/adminkit/table";

/** <input type="datetime-local"> value for a timestamp, in local time. */
export const localInput = (ts: number) => {
  const d = new Date(ts - new Date(ts).getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 16);
};

export const TEXTAREA = "w-full resize-none rounded-[10px] border border-line bg-ink-2 px-3 py-2 text-[13px] outline-none placeholder:text-fg-4 focus:border-accent/60";

/** Edit an event's title, details, time and place (`PATCH .../events/{eid}`). */
export function EventEditDrawer({ post, onClose }: { post: GuildPost | null; onClose: () => void }) {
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
  const badWhen = !Number.isFinite(startsAt);
  return (
    <DetailDrawer
      open={!!post}
      onClose={onClose}
      label="Edit event"
      header={<EntityHeader title="Edit event" id={post?.id} status={<StatusPill tone="accent">Event</StatusPill>} sub="Everyone who RSVP'd sees the change." />}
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
            disabled={!title.trim() || badWhen}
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
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Event name" error={!title.trim() ? "Give the event a name" : null} aside={`${title.length}/200`}>
          <TextInput value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} invalid={!title.trim()} />
        </Field>
        <Field label="Details" hint="Markdown.">
          <TextArea value={body} onChange={(e) => setBody(e.target.value)} rows={6} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Starts" error={badWhen ? "Pick a date and time" : null}>
            <TextInput type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} invalid={badWhen} />
          </Field>
          <Field label="Where">
            <TextInput placeholder="East portal, Ashen SMP…" value={location} onChange={(e) => setLocation(e.target.value)} maxLength={255} />
          </Field>
        </div>
        <Field label="Seats" hint="Leave empty for no limit.">
          <TextInput type="number" min={1} placeholder="No limit" value={cap} onChange={(e) => setCap(e.target.value)} className="w-40" />
        </Field>
      </div>
    </DetailDrawer>
  );
}

const STATUS: Record<string, { label: string; tone: "ok" | "warn" | "neutral" }> = {
  going: { label: "Going", tone: "ok" },
  maybe: { label: "Maybe", tone: "warn" },
  not_going: { label: "Can't make it", tone: "neutral" },
};

/** Who's coming (`GET .../events/{eid}/rsvp`), as a table. */
export function AttendeesDrawer({ post, onClose }: { post: GuildPost | null; onClose: () => void }) {
  const [list, setList] = useState<Rsvp[] | null>(null);
  const [error, setError] = useState("");
  const [seq, setSeq] = useState(0);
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
  }, [post, seq]);
  const going = (list ?? []).filter((r) => (r.status || "going") === "going").length;
  return (
    <DetailDrawer open={!!post} onClose={onClose} label="Attendees" header={<EntityHeader title={post?.title ?? "Event"} id={post?.id} sub={list ? `${going} going · ${list.length} answered` : "Attendees"} />}>
      <DataTable
        label="Attendees"
        rows={list ?? []}
        rowKey={(r) => r.userId}
        loading={!list && !error}
        error={error || null}
        onRetry={() => setSeq((n) => n + 1)}
        empty={{ title: "Nobody has answered yet" }}
        pageSize={0}
        quietFooter
        skeleton={5}
        defaultSort={{ id: "status", dir: "asc" }}
        columns={[
          { id: "name", header: "Member", sort: (r) => r.name.toLowerCase(), cell: (r) => <EntityCell lead={<Avatar name={r.name} hue={hueFor(r.userId)} src={r.avatar} size={22} />} title={r.name} /> },
          { id: "status", header: "Answer", width: 120, sort: (r) => Object.keys(STATUS).indexOf(r.status || "going"), cell: (r) => <StatusPill tone={(STATUS[r.status || "going"] ?? STATUS.going).tone}>{(STATUS[r.status || "going"] ?? { label: r.status }).label}</StatusPill> },
        ]}
      />
    </DetailDrawer>
  );
}
