import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Copy, Ellipsis, MessageCircle, Play, User, UserMinus, UserPlus, Users, X } from "lucide-react";
import { GlobalChat } from "@/components/chat/GlobalChat";
import { FindPeople, ProfileLinkCard } from "@/components/friends/FindPeople";
import { RankingsCard } from "@/components/standing/Standing";
import { useGlobalChat } from "@/stores/globalChat";
import { ChannelsWidget, FriendActivityWidget, NowPlayingWidget, PeopleWidget } from "@/components/friends/FriendsRail";
import { Cover } from "@/components/ui/Art";
import { Button, IconButton } from "@/components/ui/Button";
import { Avatar, Card, Chip, Empty, Input, SectionTitle, Segmented } from "@/components/ui/kit";
import { Menu } from "@/components/ui/Overlay";
import type { Friend } from "@/data/types";
import { copy, joinFriend } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { profileUrl } from "@/lib/profileUrl";
import { ago, hours } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { useApp } from "@/stores/app";
import { go, useNav, type FriendsTab, type Route } from "@/stores/nav";
import { useSocial } from "@/stores/social";
import { AccountGate } from "@/components/shell/SignIn";

type FriendsRoute = Extract<Route, { to: "friends" }>;

function PlayingCard({ f }: { f: Friend }) {
  const openThread = useSocial((s) => s.openThread);
  const now = useNow(30_000);
  const build = useApp((s) => s.builds.find((b) => b.name === f.activity?.buildName));
  return (
    <Card className="overflow-hidden">
      <Cover hues={build?.hues ?? [f.hue, (f.hue + 60) % 360]} seed={build?.id ?? f.id} className="h-24" markClassName="h-[120%] right-[3%]">
        <div className="flex h-full items-end gap-3 p-4">
          <Avatar name={f.name} hue={f.hue} src={f.avatar} size={44} presence={f.presence} className="ring-4 ring-black" />
          <div className="min-w-0 pb-0.5">
            <div className="text-[15px] font-semibold">{f.name}</div>
            <div className="text-[11.5px] text-fg-2">@{f.handle}</div>
          </div>
        </div>
      </Cover>
      <div className="p-4">
        <div className="text-[13px]">
          Playing <span className="font-semibold">{f.activity?.buildName}</span>
        </div>
        <div className="mt-0.5 text-[12px] text-fg-3">
          {f.activity?.server ?? "Singleplayer"} · {hours(Math.round((now - (f.activity?.since ?? now)) / 60_000))}
        </div>
        <div className="mt-4 flex gap-2">
          {f.activity?.serverId ? (
            <Button size="sm" variant="primary" className="flex-1" icon={<Play className="size-3.5 fill-current" />} onClick={() => joinFriend(f.id)}>
              Join
            </Button>
          ) : (
            <Button size="sm" variant="secondary" className="flex-1" disabled title="They're in singleplayer">
              Singleplayer
            </Button>
          )}
          <Button size="sm" variant="secondary" icon={<MessageCircle className="size-3.5" />} onClick={() => openThread(f.id)}>
            Message
          </Button>
        </div>
      </div>
    </Card>
  );
}

function FriendRow({ f }: { f: Friend }) {
  const openThread = useSocial((s) => s.openThread);
  const remove = useSocial((s) => s.removeFriend);
  const status = f.presence === "playing" ? `Playing ${f.activity?.buildName}` : f.presence === "online" ? "Online" : f.presence === "away" ? "Away" : `Last seen ${ago(f.lastSeen).toLowerCase()}`;
  return (
    <motion.div layout className="group flex items-center gap-3.5 rounded-xl px-3 py-2.5 hover:bg-white/[0.03]">
      <button type="button" onClick={() => go({ to: "space", userId: f.id })} aria-label={`${f.name}'s profile`}>
        <Avatar name={f.name} hue={f.hue} src={f.avatar} size={36} presence={f.presence} />
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => go({ to: "space", userId: f.id })} className="text-[13.5px] font-medium hover:underline">
            {f.name}
          </button>
          <span className="text-[12px] text-fg-4">@{f.handle}</span>
          {f.guildTag && <Chip className="h-5">{f.guildTag}</Chip>}
        </div>
        <div className={cn("text-[12px]", f.presence === "playing" ? "text-accent" : "text-fg-3")}>{status}</div>
      </div>
      <div className="flex items-center gap-1 opacity-60 transition-opacity group-hover:opacity-100">
        {f.activity?.serverId && (
          <Button size="xs" variant="primary" onClick={() => joinFriend(f.id)}>
            Join
          </Button>
        )}
        <IconButton label="Message" size="sm" onClick={() => openThread(f.id)}>
          <MessageCircle className="size-4" />
        </IconButton>
        <Menu
          width={180}
          trigger={({ toggle, open }) => (
            <IconButton label="More" size="sm" active={open} onClick={toggle}>
              <Ellipsis className="size-4" />
            </IconButton>
          )}
          items={[
            { label: "View profile", icon: <User />, onSelect: () => go({ to: "space", userId: f.id }) },
            { label: "Copy profile link", icon: <Copy />, onSelect: () => copy(profileUrl(f.handle, f.id), "Profile link copied") },
            "sep",
            { label: "Remove friend", icon: <UserMinus />, danger: true, onSelect: () => remove(f.id) },
          ]}
        />
      </div>
    </motion.div>
  );
}

export function FriendsPage({ route }: { route: FriendsRoute }) {
  return (
    <AccountGate icon={<Users className="size-5" />} what="your friends">
      <Friends route={route} />
    </AccountGate>
  );
}

function Friends({ route }: { route: FriendsRoute }) {
  const friends = useSocial((s) => s.friends);
  const requests = useSocial((s) => s.requests);
  const accept = useSocial((s) => s.accept);
  const decline = useSocial((s) => s.decline);
  const addFriend = useSocial((s) => s.addFriend);
  const unseen = useGlobalChat((s) => s.unseen);
  const replace = useNav((s) => s.replace);
  const tab: FriendsTab = route.tab ?? "online";
  const [handle, setHandle] = useState("");
  const [q, setQ] = useState("");

  const playing = friends.filter((f) => f.presence === "playing");
  const online = friends.filter((f) => f.presence === "online" || f.presence === "away");
  const incoming = requests.filter((r) => r.direction === "in");
  const outgoing = requests.filter((r) => r.direction === "out");
  const all = [...friends].filter((f) => `${f.name} ${f.handle}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="mx-auto max-w-[1280px] px-8 pb-36 pt-7 min-[1700px]:max-w-[2200px]">
      <div className="flex items-end justify-between gap-6">
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.02em]">Friends</h1>
          <p className="mt-1 text-[13px] text-fg-3">
            {playing.length} playing · {online.length} online · {friends.length} friends
          </p>
        </div>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            addFriend(handle);
            setHandle("");
          }}
        >
          <Input icon={<span className="text-[13px]">@</span>} placeholder="handle" value={handle} onChange={(e) => setHandle(e.target.value)} wrapClassName="w-[220px]" />
          <Button type="submit" variant="primary" icon={<UserPlus className="size-4" />} disabled={!handle.trim()}>
            Add friend
          </Button>
        </form>
      </div>

      <div className="mt-6 grid gap-6 min-[1700px]:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0">
      <div>
        <Segmented
          value={tab}
          onChange={(t) => replace({ to: "friends", tab: t })}
          options={[
            { value: "online", label: "Online", count: playing.length + online.length },
            { value: "all", label: "All", count: friends.length },
            { value: "requests", label: "Requests", count: incoming.length },
            { value: "find", label: "Find people" },
            { value: "chat", label: "Global chat", count: unseen || undefined },
          ]}
        />
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="mt-6">
          {tab === "online" && (
            <div className="space-y-8">
              {playing.length > 0 && (
                <section>
                  <SectionTitle title="Playing now" hint="Join puts you on the same server with the right build." />
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {playing.map((f) => (
                      <PlayingCard key={f.id} f={f} />
                    ))}
                  </div>
                </section>
              )}
              <section>
                <SectionTitle title="Online" />
                <Card className="p-1.5">
                  {online.length ? online.map((f) => <FriendRow key={f.id} f={f} />) : <Empty icon={<Users className="size-5" />} title="Nobody else is online" />}
                </Card>
              </section>
              <div className="grid grid-cols-12 gap-5 min-[1700px]:hidden">
                <FriendActivityWidget className="col-span-12 md:col-span-6" limit={5} />
                <PeopleWidget className="col-span-12 md:col-span-6" limit={5} />
              </div>
              <PeopleWidget className="hidden min-[1700px]:flex" limit={6} tiles />
            </div>
          )}

          {tab === "all" && (
            <div>
              <Input placeholder="Search friends" value={q} onChange={(e) => setQ(e.target.value)} wrapClassName="mb-4 w-[280px]" />
              <Card className="p-1.5">
                {all.map((f) => (
                  <FriendRow key={f.id} f={f} />
                ))}
                {!all.length && <Empty icon={<Users className="size-5" />} title="No friends match" />}
              </Card>
            </div>
          )}

          {tab === "requests" && (
            <div className="grid grid-cols-12 gap-5">
              <div className="col-span-12 xl:col-span-8">
                <SectionTitle title="Incoming" />
                <Card className="p-1.5">
                  {incoming.map((r) => (
                    <div key={r.id} className="flex items-center gap-3.5 rounded-xl px-3 py-3">
                      <Avatar name={r.name} hue={r.hue} src={r.avatar} size={40} />
                      <div className="min-w-0 flex-1">
                        <div className="text-[13.5px] font-medium">
                          {r.name} <span className="text-[12px] font-normal text-fg-4">@{r.handle}</span>
                        </div>
                        <div className="text-[12px] text-fg-3">
                          {r.mutual ? `${r.mutual} mutual friends · ` : ""}
                          {ago(r.at)}
                        </div>
                      </div>
                      <Button size="sm" variant="primary" icon={<Check className="size-3.5" />} onClick={() => accept(r.id)}>
                        Accept
                      </Button>
                      <IconButton label="Decline" size="sm" onClick={() => decline(r.id)}>
                        <X className="size-4" />
                      </IconButton>
                    </div>
                  ))}
                  {!incoming.length && <Empty icon={<UserPlus className="size-5" />} title="No requests" body="When someone adds you, it shows up here." />}
                </Card>
              </div>
              <div className="col-span-12 space-y-5 xl:col-span-4">
                <Card className="p-5">
                  <div className="mb-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Sent</div>
                  {outgoing.length ? (
                    outgoing.map((r) => (
                      <div key={r.id} className="flex items-center gap-3 py-1.5">
                        <Avatar name={r.name} hue={r.hue} src={r.avatar} size={28} />
                        <span className="flex-1 text-[13px]">@{r.handle}</span>
                        <Button size="xs" variant="ghost" onClick={() => decline(r.id)}>
                          Cancel
                        </Button>
                      </div>
                    ))
                  ) : (
                    <div className="text-[12.5px] text-fg-3">No pending requests.</div>
                  )}
                </Card>
                <ProfileLinkCard />
              </div>
            </div>
          )}

          {tab === "find" && <FindPeople />}

          {tab === "chat" && (
            <div className="grid grid-cols-12 gap-5">
              <GlobalChat className="col-span-12 xl:col-span-8" />
              <RankingsCard className="col-span-12 self-start xl:col-span-4" />
            </div>
          )}
        </motion.div>
      </AnimatePresence>
      </div>
      <aside className="hidden min-[1700px]:block">
        <div className="space-y-4">
          <NowPlayingWidget />
          <FriendActivityWidget />
          <ChannelsWidget />
        </div>
      </aside>
      </div>
    </div>
  );
}
