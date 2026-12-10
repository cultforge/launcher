import { useEffect, useState } from "react";
import { Check, Copy, Search, UserCheck, UserPlus, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Avatar, Card, Chip, Empty, Input } from "@/components/ui/kit";
import { hueFor } from "@/backend/sidecar";
import { copy } from "@/lib/actions";
import { go } from "@/stores/nav";
import { useProfile } from "@/stores/profile";
import { useSocial } from "@/stores/social";
import { requestFriend, searchPeople, type PersonHit } from "@/stores/standing";

/** "Add friend" search: type a name or handle, see real players, add or visit them. */
export function FindPeople() {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<PersonHit[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [error, setError] = useState("");
  const [sent, setSent] = useState<string[]>([]);
  const friends = useSocial((s) => s.friends);
  const requests = useSocial((s) => s.requests);
  const term = q.replace(/^@/, "").trim();

  useEffect(() => {
    if (term.length < 2) {
      setHits([]);
      setStatus("idle");
      return;
    }
    const ctl = new AbortController();
    setStatus("loading");
    const t = window.setTimeout(() => {
      searchPeople(term, ctl.signal)
        .then((list) => {
          setHits(list);
          setStatus("ready");
        })
        .catch((e) => {
          if ((e as Error).name === "AbortError") return;
          setError(e instanceof Error ? e.message : String(e));
          setStatus("error");
        });
    }, 250);
    return () => {
      window.clearTimeout(t);
      ctl.abort();
    };
  }, [term]);

  const add = async (p: PersonHit) => {
    if (await requestFriend(p.id, `@${p.handle}`)) setSent((s) => [...s, p.id]);
  };

  return (
    <div className="grid grid-cols-12 gap-5">
      <div className="col-span-12 xl:col-span-8">
        <Input autoFocus icon={<Search className="size-4" />} placeholder="Search players by name or @handle" value={q} onChange={(e) => setQ(e.target.value)} wrapClassName="mb-4 max-w-[420px]" aria-label="Search players" />
        <Card className="p-1.5">
          {status === "idle" && <Empty icon={<Users className="size-5" />} title="Find people on CultForge" body="Type at least two letters of a username or handle." />}
          {status === "loading" && !hits.length && <div className="px-4 py-6 text-center text-[12.5px] text-fg-3">Searching…</div>}
          {status === "error" && <Empty icon={<Users className="size-5" />} title="Search didn't work" body={error} />}
          {status === "ready" && !hits.length && <Empty icon={<Users className="size-5" />} title={`Nobody called "${term}"`} body="Check the spelling, or ask them for their profile link." />}
          {hits.map((p) => {
            const friend = friends.some((f) => f.id === p.id);
            const out = sent.includes(p.id) || requests.some((r) => r.direction === "out" && r.peerId === p.id);
            const incoming = requests.find((r) => r.direction === "in" && r.peerId === p.id);
            return (
              <div key={p.id} className="flex items-center gap-3.5 rounded-xl px-3 py-2.5 hover:bg-white/[0.03]">
                <button type="button" onClick={() => go({ to: "space", userId: p.id })} className="flex min-w-0 flex-1 items-center gap-3.5 text-left">
                  <Avatar name={p.name} hue={hueFor(p.id)} src={p.avatar} size={36} />
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-[13.5px] font-medium">{p.name}</span>
                      {p.bot && <Chip className="h-5">Bot</Chip>}
                    </span>
                    <span className="block truncate text-[12px] text-fg-4">@{p.handle}</span>
                  </span>
                </button>
                {friend ? (
                  <Chip tone="ok" icon={<Check className="size-3" />}>
                    Friends
                  </Chip>
                ) : incoming ? (
                  <Button size="sm" variant="primary" icon={<UserCheck className="size-3.5" />} onClick={() => useSocial.getState().accept(incoming.id)}>
                    Accept
                  </Button>
                ) : (
                  <Button size="sm" variant={out ? "ghost" : "secondary"} disabled={out || p.bot} icon={out ? <Check className="size-3.5" /> : <UserPlus className="size-3.5" />} onClick={() => void add(p)}>
                    {out ? "Sent" : "Add"}
                  </Button>
                )}
              </div>
            );
          })}
        </Card>
      </div>
      <div className="col-span-12 xl:col-span-4">
        <ProfileLinkCard />
      </div>
    </div>
  );
}

/** Your public profile link (the card's share_url, e.g. https://api.cultforge.com/u/<id>). */
export function useProfileLink(): string | null {
  const share = useProfile((s) => s.card?.shareUrl);
  const id = useSocial((s) => s.me.id);
  return share ?? (id ? `https://api.cultforge.com/u/${id}` : null);
}

export function ProfileLinkCard() {
  const link = useProfileLink();
  if (!link) return null;
  return (
    <Card className="p-5">
      <div className="mb-1 text-[13px] font-semibold">Your profile link</div>
      <div className="mb-3 text-[12px] text-fg-3">Share it so people can find and add you.</div>
      <button
        type="button"
        onClick={() => copy(link, "Profile link copied")}
        className="flex w-full items-center gap-2 rounded-lg border border-line bg-ink-2 px-3 py-2 font-mono text-[12px] text-fg-2 hover:text-fg"
      >
        <span className="truncate">{link.replace(/^https?:\/\//, "")}</span>
        <Copy className="ml-auto size-3.5 shrink-0" />
      </button>
    </Card>
  );
}
