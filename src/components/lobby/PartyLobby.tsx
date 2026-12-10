/**
 * Online party lobby (Servers → Party). Friends or a guild gather in seats,
 * the host picks a server, everyone readies up, and Start sends each launcher
 * into that server the same way Play does. Works over the internet; the LAN
 * lobby next to it stays for people on the same network.
 */
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, Copy, Crown, Link2, LogOut, Mail, Minus, Play, Plus, Rocket, Server as ServerIcon, UserPlus, Users, X } from "lucide-react";
import { native } from "@/backend/tauri";
import { useConfirm } from "@/components/servers/Confirm";
import { Button, IconButton } from "@/components/ui/Button";
import { Avatar, Card, Chip, Dot, Empty, Input, Segmented } from "@/components/ui/kit";
import { Menu, Modal, ModalHeader, type MenuItem } from "@/components/ui/Overlay";
import { Tooltip } from "@/components/ui/Tooltip";
import type { Server } from "@/data/types";
import { copy } from "@/lib/actions";
import { hueFor } from "@/backend/sidecar";
import { rawServerId } from "@/lib/apiRows";
import { cn } from "@/lib/cn";
import { ago } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { can, loadGuildAccess, useGuildAccess } from "@/stores/guildAccess";
import { useGuilds } from "@/stores/guilds";
import {
  codeFrom,
  createParty,
  dismissInvite,
  inviteToParty,
  joinParty,
  joinTarget,
  kickFromParty,
  leaveParty,
  loadGuildLobbies,
  loadInvites,
  refresh,
  setCapacity,
  setReady,
  setTarget,
  shareLink,
  startParty,
  useParty,
  type PartyInvite,
  type PartyLobby,
  type PartyMember,
  type PartyScope,
} from "@/stores/lobbiesOnline";
import { useServers } from "@/stores/servers";
import { useSocial } from "@/stores/social";

const MIN_SEATS = 2;
const MAX_SEATS = 16;

/** Servers a host may point the party at: guild servers (of the party's guild) and, for friends parties, your personal servers too. */
function targetsFor(servers: Server[], scope: PartyScope, guildId?: string): Server[] {
  return servers.filter((s) => (s.scope === "guild" ? (scope === "friends" ? true : s.guildId === guildId) : s.scope === "personal" && scope === "friends"));
}

const toTarget = (s: Server) => ({ kind: s.scope === "guild" ? ("guild" as const) : ("personal" as const), serverId: rawServerId(s.id), name: s.name, guildId: s.guildId, address: s.address });

function TargetPicker({ options, value, onPick, disabled }: { options: Server[]; value?: { name: string; address?: string }; onPick: (s: Server) => void; disabled?: boolean }) {
  const items: MenuItem[] = options.length ? options.map((s) => ({ label: s.name, hint: s.address, icon: <ServerIcon className="size-4" />, onSelect: () => onPick(s) })) : [{ label: "No servers to pick from", disabled: true, onSelect: () => {} }];
  return (
    <Menu
      align="start"
      width={320}
      items={items}
      trigger={({ toggle }) => (
        <button
          type="button"
          disabled={disabled}
          onClick={toggle}
          className="flex h-10 w-full min-w-0 items-center gap-2.5 rounded-[10px] border border-line bg-ink-2 px-3 text-left hover:border-line-2 disabled:pointer-events-none disabled:opacity-60"
        >
          <ServerIcon className="size-4 shrink-0 text-fg-3" />
          <span className="min-w-0 flex-1 truncate text-[13px] text-fg">{value ? value.name : <span className="text-fg-3">Pick a server</span>}</span>
          {value?.address && <span className="hidden truncate font-mono text-[11.5px] text-fg-4 sm:inline">{value.address}</span>}
          {!disabled && <ChevronDown className="size-4 shrink-0 text-fg-4" />}
        </button>
      )}
    />
  );
}

/* ------------------------------------------------------------------ create */

function CreateParty() {
  const servers = useServers((s) => s.servers);
  const guilds = useGuilds((s) => s.guilds);
  const access = useGuildAccess((s) => s.access);
  const busy = useParty((s) => s.busy);
  const hostGuilds = useMemo(() => guilds.filter((g) => can(access, g.id, "lobby.create")), [guilds, access]);
  const [scope, setScope] = useState<PartyScope>("friends");
  const [guildId, setGuildId] = useState("");
  const [size, setSize] = useState(4);
  const [target, setTargetLocal] = useState<Server | null>(null);
  const gid = scope === "guild" ? guildId || hostGuilds[0]?.id : undefined;
  const options = targetsFor(servers, scope, gid);
  const pickedOk = target && options.some((s) => s.id === target.id);

  return (
    <Card className="p-5">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl border border-line bg-ink-2 text-accent">
          <Users className="size-5" />
        </span>
        <div>
          <h2 className="text-[15px] font-semibold tracking-tight">Start a party</h2>
          <p className="text-[12.5px] text-fg-3">Gather friends or guildmates online, pick a server, and go in together.</p>
        </div>
      </div>
      <div className="mt-5 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            value={scope}
            onChange={(v) => {
              setScope(v);
              setTargetLocal(null);
            }}
            options={[
              { value: "friends", label: "Friends" },
              { value: "guild", label: "Guild", disabled: !hostGuilds.length },
            ]}
          />
          {scope === "guild" && hostGuilds.length > 1 && (
            <Segmented value={gid ?? ""} onChange={(v) => { setGuildId(v); setTargetLocal(null); }} size="sm" options={hostGuilds.map((g) => ({ value: g.id, label: g.tag }))} />
          )}
          {scope === "guild" && hostGuilds.length === 1 && <Chip>{hostGuilds[0].name}</Chip>}
        </div>
        {!hostGuilds.length && guilds.length > 0 && <div className="-mt-2 text-[11.5px] text-fg-4">Guild parties need the lobby.create permission in a guild.</div>}
        <div>
          <span className="mb-1.5 block text-[12px] font-medium text-fg-2">Server</span>
          <TargetPicker options={options} value={pickedOk ? target : undefined} onPick={setTargetLocal} />
          <div className="mt-1.5 text-[11.5px] text-fg-4">You can pick or change it later. Starting needs one.</div>
        </div>
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-[12px] font-medium text-fg-2">Seats</div>
            <div className="text-[11.5px] text-fg-4">You included</div>
          </div>
          <SeatStepper value={size} onChange={setSize} />
        </div>
        <Button
          variant="primary"
          className="w-full"
          loading={busy === "create"}
          icon={<Plus className="size-4" />}
          disabled={scope === "guild" && !gid}
          onClick={() => void createParty({ scope, guildId: gid, capacity: size, target: pickedOk && target ? { kind: toTarget(target).kind, serverId: toTarget(target).serverId } : undefined })}
        >
          Create party
        </Button>
      </div>
    </Card>
  );
}

function SeatStepper({ value, onChange, disabled }: { value: number; onChange: (n: number) => void; disabled?: boolean }) {
  return (
    <div className="flex items-center gap-1 rounded-[10px] border border-line bg-ink-2 p-0.5">
      <IconButton label="Fewer seats" size="sm" disabled={disabled || value <= MIN_SEATS} onClick={() => onChange(value - 1)}>
        <Minus className="size-3.5" />
      </IconButton>
      <span className="w-8 text-center text-[13px] font-semibold tabular">{value}</span>
      <IconButton label="More seats" size="sm" disabled={disabled || value >= MAX_SEATS} onClick={() => onChange(value + 1)}>
        <Plus className="size-3.5" />
      </IconButton>
    </div>
  );
}

/* -------------------------------------------------------------------- join */

function LobbyLine({ lobby, onJoin, onDismiss, busy, sub }: { lobby: PartyLobby; onJoin: () => void; onDismiss?: () => void; busy: boolean; sub?: string }) {
  const host = lobby.members.find((m) => m.host);
  const full = lobby.members.length >= lobby.capacity;
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line bg-ink-2/40 px-3 py-2.5">
      <Avatar name={host?.name ?? "?"} hue={hueFor(lobby.hostId)} src={host?.avatar} size={32} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-semibold text-fg">{host?.name ?? "Someone"}'s party</div>
        <div className="truncate text-[11.5px] text-fg-3">
          {lobby.members.length}/{lobby.capacity} · {lobby.target ? lobby.target.name : "no server yet"}
          {sub ? ` · ${sub}` : ""}
        </div>
      </div>
      {onDismiss && (
        <IconButton label="Dismiss" size="sm" onClick={onDismiss}>
          <X className="size-3.5" />
        </IconButton>
      )}
      <Button size="sm" variant="primary" disabled={full} loading={busy} onClick={onJoin}>
        {full ? "Full" : "Join"}
      </Button>
    </div>
  );
}

function JoinParty() {
  const invites = useParty((s) => s.invites);
  const guildLobbies = useParty((s) => s.guildLobbies);
  const busy = useParty((s) => s.busy);
  const guilds = useGuilds((s) => s.guilds);
  const [code, setCode] = useState("");
  const now = useNow(30_000);
  const clean = codeFrom(code);

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <h3 className="text-[14px] font-semibold">Join with a code</h3>
        <p className="mt-0.5 text-[12.5px] text-fg-3">Paste the code or the party link someone shared.</p>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (clean.length >= 4) void joinParty({ code: clean }).then((ok) => ok && setCode(""));
          }}
        >
          <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABC-1234 or api.cultforge.com/lobby/…" icon={<Link2 className="size-3.5" />} wrapClassName="flex-1" className="font-mono" />
          <Button type="submit" variant="outline" disabled={clean.length < 4} loading={busy === "join"}>
            Join
          </Button>
        </form>
      </Card>

      <Card className="p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-[14px] font-semibold">Invites</h3>
          {invites.length > 0 && <Chip tone="accent">{invites.length}</Chip>}
        </div>
        <div className="mt-3 space-y-2">
          {invites.length ? (
            invites.map((inv: PartyInvite) =>
              inv.lobby ? (
                <LobbyLine key={inv.id} lobby={inv.lobby} busy={busy === "join"} sub={ago(inv.at, now)} onJoin={() => void joinParty({ lobbyId: inv.lobbyId }, inv.id)} onDismiss={() => void dismissInvite(inv.id)} />
              ) : (
                <div key={inv.id} className="flex items-center gap-3 rounded-xl border border-line bg-ink-2/40 px-3 py-2.5 text-[12.5px]">
                  <Mail className="size-4 text-fg-3" />
                  <span className="flex-1 text-fg-2">Party invite · {ago(inv.at, now)}</span>
                  <Button size="sm" variant="primary" onClick={() => void joinParty({ lobbyId: inv.lobbyId }, inv.id)}>
                    Join
                  </Button>
                </div>
              ),
            )
          ) : (
            <div className="text-[12.5px] text-fg-3">No invites right now. When a friend invites you, it shows up here and in your notifications.</div>
          )}
        </div>
      </Card>

      {guilds.length > 0 && (
        <Card className="p-5">
          <h3 className="text-[14px] font-semibold">Open guild parties</h3>
          <div className="mt-3 space-y-2">
            {guildLobbies.length ? (
              guildLobbies.map((l) => <LobbyLine key={l.id} lobby={l} busy={busy === "join"} sub={guilds.find((g) => g.id === l.guildId)?.tag} onJoin={() => void joinParty({ lobbyId: l.id })} />)
            ) : (
              <div className="text-[12.5px] text-fg-3">No guild party is forming right now.</div>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------- room */

function Seat({ m, canKick, onKick }: { m: PartyMember; canKick: boolean; onKick: () => void }) {
  const meId = useSocial((s) => s.me.id);
  const me = m.userId === meId;
  return (
    <motion.div layout initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className={cn("relative flex flex-col items-center rounded-2xl border px-3 pb-3 pt-4 text-center", m.ready ? "border-ok/30 bg-ok/[0.04]" : "border-line bg-ink-2/50")}>
      {canKick && (
        <IconButton label={`Remove ${m.name}`} size="sm" className="absolute right-1 top-1 hover:text-bad" onClick={onKick}>
          <X className="size-3.5" />
        </IconButton>
      )}
      <div className="relative">
        <Avatar name={m.name} hue={hueFor(m.userId)} src={m.avatar} size={52} />
        {m.host && (
          <span className="absolute -top-2 left-1/2 grid size-5 -translate-x-1/2 place-items-center rounded-full border border-line bg-ink-1">
            <Crown className="size-3 text-accent" />
          </span>
        )}
      </div>
      <div className="mt-2 w-full truncate text-[13px] font-semibold text-fg">
        {m.name}
        {me && <span className="font-normal text-fg-3"> (you)</span>}
      </div>
      <div className={cn("mt-1 flex items-center gap-1 text-[11.5px] font-medium", m.ready ? "text-ok" : "text-fg-4")}>
        {m.ready ? <Check className="size-3" /> : <Dot />}
        {m.ready ? "Ready" : "Not ready"}
      </div>
    </motion.div>
  );
}

function InviteModal({ open, onClose, lobby }: { open: boolean; onClose: () => void; lobby: PartyLobby }) {
  const friends = useSocial((s) => s.friends);
  const members = useGuilds((s) => s.members);
  const meId = useSocial((s) => s.me.id);
  const busy = useParty((s) => s.busy);
  const [picked, setPicked] = useState<string[]>([]);
  const inLobby = new Set(lobby.members.map((m) => m.userId));
  const people =
    lobby.scope === "guild"
      ? members.filter((m) => m.guildId === lobby.guildId && m.userId && m.userId !== meId && !inLobby.has(m.userId)).map((m) => ({ id: m.userId as string, name: m.name, hue: m.hue, avatar: m.avatar, presence: m.presence }))
      : friends.filter((f) => !inLobby.has(f.id)).map((f) => ({ id: f.id, name: f.name, hue: f.hue, avatar: f.avatar, presence: f.presence }));
  const sorted = [...people].sort((a, b) => Number(b.presence !== "offline") - Number(a.presence !== "offline") || a.name.localeCompare(b.name));
  const room = lobby.capacity - lobby.members.length;
  const close = () => {
    setPicked([]);
    onClose();
  };
  return (
    <Modal open={open} onClose={close} label="Invite to the party" className="max-w-[440px]">
      <ModalHeader title="Invite to the party" sub={`${room} open seat${room === 1 ? "" : "s"}. They get a notification with a Join button.`} onClose={close} />
      <div className="max-h-[360px] space-y-1 overflow-y-auto px-4 py-2">
        {sorted.length ? (
          sorted.map((p) => {
            const on = picked.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setPicked((x) => (on ? x.filter((i) => i !== p.id) : x.length < room ? [...x, p.id] : x))}
                className={cn("flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors", on ? "bg-accent/10" : "hover:bg-white/[0.04]")}
              >
                <Avatar name={p.name} hue={p.hue} src={p.avatar} presence={p.presence} size={30} />
                <span className="flex-1 truncate text-[13px] text-fg">{p.name}</span>
                <span className={cn("grid size-5 place-items-center rounded-md border", on ? "border-accent bg-accent text-accent-ink" : "border-line-2")}>{on && <Check className="size-3.5" />}</span>
              </button>
            );
          })
        ) : (
          <div className="px-2 py-8 text-center text-[12.5px] text-fg-3">{lobby.scope === "guild" ? "Everyone in the guild is already here." : "No friends left to invite. Share the code instead."}</div>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-line px-6 py-4">
        <Button variant="ghost" size="sm" icon={<Copy className="size-3.5" />} onClick={() => copy(shareLink(lobby.inviteCode), "Party link copied")}>
          Copy link
        </Button>
        <Button
          variant="primary"
          disabled={!picked.length}
          loading={busy === "invite"}
          onClick={() => {
            const names = sorted.filter((p) => picked.includes(p.id)).map((p) => p.name);
            void inviteToParty(picked, names).then((ok) => ok && close());
          }}
        >
          Invite {picked.length || ""}
        </Button>
      </div>
    </Modal>
  );
}

function PartyRoom({ lobby }: { lobby: PartyLobby }) {
  const meId = useSocial((s) => s.me.id);
  const busy = useParty((s) => s.busy);
  const servers = useServers((s) => s.servers);
  const access = useGuildAccess((s) => s.access);
  const guild = useGuilds((s) => s.guilds.find((g) => g.id === lobby.guildId));
  const [inviting, setInviting] = useState(false);
  const [confirmNode, ask] = useConfirm();
  const now = useNow(30_000);
  const host = lobby.hostId === meId;
  const mine = lobby.members.find((m) => m.userId === meId);
  const forming = lobby.status === "forming";
  const guildLobby = lobby.scope === "guild";
  const canInvite = forming && (guildLobby ? host || can(access, lobby.guildId, "lobby.invite") : host);
  const canKick = forming && (host || (guildLobby && can(access, lobby.guildId, "lobby.kick")));
  const canStart = forming && (host || (guildLobby && can(access, lobby.guildId, "lobby.start")));
  const waiting = lobby.members.filter((m) => !m.ready);
  const open = Math.max(0, lobby.capacity - lobby.members.length);
  const startBlock = !lobby.targetId ? "Pick a server first" : waiting.length ? `Waiting for ${waiting.map((m) => m.name).join(", ")}` : null;

  const kick = async (m: PartyMember) => {
    if (await ask({ title: `Remove ${m.name} from the party?`, body: `${m.name} leaves the party. They can join again with the code while it's open.`, confirm: `Remove ${m.name}`, danger: true })) void kickFromParty(m.userId);
  };
  const leave = async () => {
    if (host && forming) {
      if (!(await ask({ title: "Close the party?", body: "Everyone in it is sent back. You can start a new one any time.", confirm: "Close party", danger: true }))) return;
    }
    void leaveParty();
  };

  return (
    <Card className="p-5">
      {confirmNode}
      <div className="flex flex-wrap items-start gap-4">
        <span className="grid size-10 place-items-center rounded-xl border border-line bg-ink-2 text-accent">
          <Users className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[16px] font-semibold tracking-tight">{guildLobby ? `${guild?.name ?? "Guild"} party` : host ? "Your party" : `${lobby.members.find((m) => m.host)?.name ?? "Friend"}'s party`}</h2>
            <Chip tone={forming ? "info" : "ok"} icon={<Dot tone={forming ? "info" : "ok"} pulse={forming} />}>
              {forming ? "Forming" : "Started"}
            </Chip>
            <Chip>{guildLobby ? "Guild" : "Friends"}</Chip>
          </div>
          <div className="mt-0.5 text-[12px] text-fg-3">
            {lobby.members.length} of {lobby.capacity} seats{lobby.createdAt ? ` · opened ${ago(lobby.createdAt, now)}` : ""}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Tooltip label="Copy the party link">
            <button type="button" onClick={() => copy(shareLink(lobby.inviteCode), "Party link copied")} className="flex h-8 items-center gap-2 rounded-lg border border-line bg-ink-2 px-2.5 font-mono text-[12px] text-fg-2 hover:text-fg">
              {lobby.inviteCode}
              <Copy className="size-3" />
            </button>
          </Tooltip>
          <Button size="sm" variant="ghost" icon={<LogOut className="size-3.5" />} loading={busy === "leave"} onClick={() => void leave()}>
            {host ? "Close" : "Leave"}
          </Button>
        </div>
      </div>

      {!forming && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-ok/25 bg-ok/[0.06] px-4 py-3">
          <Rocket className="size-4 text-ok" />
          <span className="flex-1 text-[13px] text-fg">
            The party started{lobby.target ? ` for ${lobby.target.name}` : ""}. Your launcher is taking you there.
          </span>
          <Button size="sm" variant="outline" icon={<Play className="size-3.5" />} onClick={() => joinTarget(lobby)}>
            Join again
          </Button>
        </div>
      )}

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <AnimatePresence initial={false}>
          {lobby.members.map((m) => (
            <Seat key={m.userId} m={m} canKick={canKick && !m.host && m.userId !== meId} onKick={() => void kick(m)} />
          ))}
        </AnimatePresence>
        {forming &&
          Array.from({ length: Math.min(open, 8) }, (_, i) => (
            <button
              key={`open-${i}`}
              type="button"
              disabled={!canInvite}
              onClick={() => setInviting(true)}
              className="flex min-h-[124px] flex-col items-center justify-center rounded-2xl border border-dashed border-line text-[12px] text-fg-4 transition-colors hover:border-line-2 hover:text-fg-2 disabled:pointer-events-none"
            >
              <UserPlus className="mb-1.5 size-5" />
              {canInvite ? "Invite" : "Open seat"}
            </button>
          ))}
      </div>
      {forming && open > 8 && <div className="mt-2 text-[11.5px] text-fg-4">+{open - 8} more open seats</div>}

      <div className="mt-5 grid gap-4 border-t border-line pt-5 md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <span className="mb-1.5 block text-[12px] font-medium text-fg-2">Server</span>
          <TargetPicker
            disabled={!host || !forming}
            options={targetsFor(servers, lobby.scope, lobby.guildId)}
            value={lobby.target ? { name: lobby.target.name, address: lobby.target.address } : undefined}
            onPick={(s) => void setTarget(toTarget(s))}
          />
        </div>
        {host && forming && (
          <div>
            <span className="mb-1.5 block text-[12px] font-medium text-fg-2">Seats</span>
            <SeatStepper value={lobby.capacity} disabled={busy === "capacity"} onChange={(n) => n >= lobby.members.length && void setCapacity(n)} />
          </div>
        )}
      </div>

      {forming && (
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          {canInvite && (
            <Button variant="outline" icon={<UserPlus className="size-4" />} onClick={() => setInviting(true)} disabled={!open}>
              Invite
            </Button>
          )}
          {mine && (
            <Button variant={mine.ready ? "secondary" : "outline"} icon={mine.ready ? <X className="size-4" /> : <Check className="size-4" />} loading={busy === "ready"} onClick={() => void setReady(!mine.ready)}>
              {mine.ready ? "Not ready" : "I'm ready"}
            </Button>
          )}
          {canStart && (
            <Tooltip label={startBlock ?? "Everyone joins the server together"}>
              <Button variant="primary" icon={<Rocket className="size-4" />} disabled={!!startBlock} loading={busy === "start"} onClick={() => void startParty()}>
                Start
              </Button>
            </Tooltip>
          )}
        </div>
      )}
      <InviteModal open={inviting} onClose={() => setInviting(false)} lobby={lobby} />
    </Card>
  );
}

function PartyTips({ lobby }: { lobby: PartyLobby }) {
  const meId = useSocial((s) => s.me.id);
  const host = lobby.hostId === meId;
  const steps = host
    ? ["Invite people or share the code.", "Pick the server you're all going to.", "When every seat shows Ready, press Start."]
    : ["Press I'm ready when you're set.", "The host starts the party.", "Your launcher opens the right build and joins the server."];
  return (
    <Card className="p-5">
      <h3 className="text-[14px] font-semibold">How the party works</h3>
      <ol className="mt-3 space-y-2.5">
        {steps.map((t, i) => (
          <li key={t} className="flex gap-3 text-[12.5px] text-fg-2">
            <span className="grid size-5 shrink-0 place-items-center rounded-full border border-line text-[11px] font-semibold text-fg-3 tabular">{i + 1}</span>
            {t}
          </li>
        ))}
      </ol>
      <div className="mt-4 rounded-xl border border-line bg-ink-2/50 px-3 py-2.5 text-[11.5px] leading-relaxed text-fg-3">
        Parties work over the internet. For people on the same network, the LAN lobby also shows the worlds they host.
      </div>
    </Card>
  );
}

/* -------------------------------------------------------------------- page */

export function PartyLobby() {
  const lobby = useParty((s) => s.lobby);
  const loaded = useParty((s) => s.loaded);
  const guildKey = useGuilds((s) => s.guilds.map((g) => g.id).join(","));

  useEffect(() => {
    if (!native) return;
    void refresh();
    void loadGuildAccess();
    void loadGuildLobbies();
    const t = window.setInterval(() => {
      void loadInvites();
      if (!useParty.getState().lobby) void loadGuildLobbies();
    }, 30_000);
    return () => window.clearInterval(t);
  }, [guildKey]);

  if (!loaded)
    return (
      <Card>
        <Empty icon={<Users className="size-5" />} title="Checking for your party…" />
      </Card>
    );

  return lobby ? (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <PartyRoom lobby={lobby} />
      <PartyTips lobby={lobby} />
    </div>
  ) : (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
      <CreateParty />
      <JoinParty />
    </div>
  );
}

