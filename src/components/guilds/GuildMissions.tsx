import { useState } from "react";
import { Braces, ListChecks, Plus, Target, Trash2 } from "lucide-react";
import { MotionIcon } from "@/components/ui/MotionIcon";
import type { Guild } from "@/data/types";
import { Button, Spinner } from "@/components/ui/Button";
import { Card, Empty, Progress } from "@/components/ui/kit";
import { Callout, Panel } from "@/components/adminkit/shell";
import { RelTime, StatusPill, type KitTone } from "@/components/adminkit/bits";
import { confirmAction } from "@/components/adminkit/confirm";
import { DetailDrawer, EntityHeader, PropertyList, SubHeading } from "@/components/adminkit/detail";
import { Field, Select, TextArea, TextInput } from "@/components/adminkit/forms";
import { DataTable } from "@/components/adminkit/table";
import {
  blankForm,
  COUNTED,
  docToForm,
  EVENT_LABEL,
  EVENTS,
  formProblems,
  formToDoc,
  objectiveLine,
  phaseOf,
  rewardLine,
  type MissionEvent,
  type MissionForm,
  type MyMission,
  type RewardKind,
  type StaffMission,
} from "@/lib/guildMissions";
import { useLiveStats } from "@/stores/gameStats";
import { linkMinecraftIdentity, loadGuildMissions, loadMissionProgress, loadMyMissions, saveMission, setMissionPublished, useMissions } from "@/stores/guildMissions";
import { useSocial } from "@/stores/social";
import { toast } from "@/stores/ui";
import { permsOf, rightsOf, useManage } from "@/stores/guildsManage";
import { rawServerId } from "@/stores/guildsActivity";
import { useServers } from "@/stores/servers";

const STATUS_TONE: Record<StaffMission["status"], KitTone> = { draft: "neutral", published: "ok", withdrawn: "warn" };
const titleOf = (m: StaffMission) => String(m.doc.title ?? "") || "Untitled mission";
const windowLine = (w: Record<string, unknown>) =>
  [w.duration ? `${String(w.duration)} per player` : "", w.ends_at ? `ends ${new Date(String(w.ends_at)).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}` : ""]
    .filter(Boolean)
    .join(" · ");

function useGuildServerNames(guildId: string) {
  const servers = useServers((s) => s.servers);
  return servers.filter((s) => s.guildId === guildId).map((s) => ({ id: rawServerId(s.id), name: s.name }));
}

/** Guild page tab: every member's own missions; staff also see all missions, player progress and authoring. */
export function GuildMissionsTab({ guild }: { guild: Guild }) {
  const rights = rightsOf(useManage((s) => permsOf(s, guild.id)));
  const staff = rights.missionProgress;
  const mine = useMissions((s) => s.mine[guild.id]);
  const all = useMissions((s) => s.all[guild.id]);
  const error = useMissions((s) => s.errors[guild.id]);
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<StaffMission | "new" | null>(null);
  const [linking, setLinking] = useState(false);
  const linkNow = async () => {
    setLinking(true);
    const ok = await linkMinecraftIdentity(useSocial.getState().me.id, true);
    await loadMyMissions(guild.id).catch(() => undefined);
    setLinking(false);
    if (!ok) toast({ title: "Couldn't link your Minecraft identity", body: "Try again later, or ask guild staff to link it.", tone: "bad" });
  };
  useLiveStats(`missions:${guild.id}:${staff}`, async () => {
    await Promise.all([loadMyMissions(guild.id), staff ? loadGuildMissions(guild.id) : null]);
  });
  const opened = all?.find((m) => m.id === open) ?? null;

  return (
    <div className="mx-auto max-w-[1100px] px-6 py-6">
      <header className="mb-4 flex items-center gap-2.5">
        <Target className="size-[18px] text-fg-3" />
        <span className="text-[16px] font-semibold tracking-tight">Missions</span>
        <span className="truncate text-[12.5px] text-fg-3">Goals on the guild's servers · progress comes from CultAgent every few minutes</span>
        <div className="flex-1" />
        {rights.missions && (
          <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setEditing("new")}>
            New mission
          </Button>
        )}
      </header>

      {mine === undefined ? (
        error ? (
          <Empty icon={<Target className="size-5" />} title="Couldn't load missions" body={`${error} It retries every minute.`} />
        ) : (
          <Empty icon={<Spinner />} title="Loading missions…" />
        )
      ) : mine === null ? (
        <Empty icon={<Target className="size-5" />} title="Missions aren't available on this server yet" body="The CultForge API this launcher talks to doesn't have guild missions." />
      ) : (
        <>
          {!mine.linked && (
            <Callout
              tone="info"
              title="Your progress isn't linked yet"
              className="mb-4"
              action={
                <Button size="sm" variant="secondary" loading={linking} onClick={() => void linkNow()}>
                  Link now
                </Button>
              }
            >
              Progress is matched by the Minecraft identity you play as in {guild.name}. CultForge links it automatically each time you sign in to the launcher; Link now does it right away.
            </Callout>
          )}
          {mine.missions.length ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-3">
              {mine.missions.map((m) => (
                <MissionCard key={m.id} m={m} />
              ))}
            </div>
          ) : (
            <Empty
              art={<MotionIcon name="swords" size={88} />}
              title="No missions right now"
              body={rights.missions ? "Create one with New mission, then publish it to the guild's servers." : "When guild staff publish a mission it shows here with your progress."}
            />
          )}
        </>
      )}

      {staff && all && (
        <Panel title="All missions" meta={`${all.length}`} className="mt-6" flush>
          <DataTable
            label="Guild missions"
            bare
            quietFooter
            rows={all}
            rowKey={(m) => m.id}
            onRowClick={(m) => setOpen(m.id)}
            activeKey={open}
            empty={{ title: "No missions yet" }}
            defaultSort={{ id: "updated", dir: "desc" }}
            columns={[
              { id: "title", header: "Mission", cell: (m) => titleOf(m), sort: (m) => titleOf(m) },
              { id: "status", header: "Status", width: 120, cell: (m) => <StatusPill tone={STATUS_TONE[m.status]}>{m.status}</StatusPill>, sort: (m) => m.status },
              { id: "rev", header: "Revision", width: 90, align: "right", cell: (m) => m.revision, sort: (m) => m.revision },
              { id: "updated", header: "Updated", width: 130, cell: (m) => <RelTime at={m.updatedAt} />, sort: (m) => m.updatedAt },
            ]}
          />
        </Panel>
      )}

      <MissionDrawer
        guild={guild}
        mission={opened}
        canEdit={rights.missions}
        onClose={() => setOpen(null)}
        onEdit={(m) => {
          setOpen(null);
          setEditing(m);
        }}
      />
      {editing && (
        <MissionEditor key={editing === "new" ? "new" : editing.id} guild={guild} mission={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={(m) => setOpen(m.id)} />
      )}
    </div>
  );
}

function MissionCard({ m }: { m: MyMission }) {
  const p = m.progress;
  const phase = phaseOf(p, m.target, m.rewards.length > 0);
  const goal = p?.target || m.target;
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-start gap-2">
        <span className="min-w-0 flex-1 text-[14px] font-semibold leading-snug">{m.title}</span>
        <StatusPill tone={phase.tone}>{phase.label}</StatusPill>
      </div>
      {m.description && <p className="selectable whitespace-pre-line text-[12.5px] leading-relaxed text-fg-2">{m.description}</p>}
      <ul className="space-y-0.5 text-[12.5px] text-fg-2">
        {m.objectives.map((o, i) => (
          <li key={i} className="flex gap-2">
            <ListChecks className="mt-0.5 size-3.5 shrink-0 text-fg-4" />
            {objectiveLine(o)}
          </li>
        ))}
      </ul>
      <div>
        <div className="mb-1 flex items-baseline justify-between text-[11.5px] text-fg-3 tabular">
          <span>{p ? `${p.state === "completed" ? goal : p.current} / ${goal}` : `0 / ${goal}`}</span>
          <span>{p?.serverName ? `on ${p.serverName}${p.servers > 1 ? ` +${p.servers - 1} more` : ""}` : ""}</span>
        </div>
        <Progress value={phase.ratio} tone={phase.tone === "ok" ? "ok" : phase.tone === "warn" ? "warn" : "accent"} />
      </div>
      <div className="mt-auto space-y-0.5 text-[11.5px] text-fg-3">
        {m.rewards.length > 0 && <div>Reward: {m.rewards.map(rewardLine).join(" · ")}</div>}
        {windowLine(m.window) && <div>{windowLine(m.window)}</div>}
        {p?.completedAt ? (
          <div>
            Completed <RelTime at={p.completedAt} />
          </div>
        ) : p?.reportedAt ? (
          <div>
            Last report <RelTime at={p.reportedAt} />
          </div>
        ) : null}
      </div>
    </Card>
  );
}

function MissionDrawer({ guild, mission, canEdit, onClose, onEdit }: { guild: Guild; mission: StaffMission | null; canEdit: boolean; onClose: () => void; onEdit: (m: StaffMission) => void }) {
  const rows = useMissions((s) => (mission ? s.progress[mission.id] : undefined));
  const servers = useGuildServerNames(guild.id);
  const id = mission?.id ?? null;
  useLiveStats(id && `mission-progress:${id}`, () => (id ? loadMissionProgress(guild.id, id) : Promise.resolve()));
  const name = (sid: string) => servers.find((s) => s.id === sid)?.name ?? sid;
  const doc = mission?.doc ?? {};
  const scope = Array.isArray(doc.guild_server_ids) ? doc.guild_server_ids.map(String) : [];
  const assignment = (doc.assignment ?? {}) as Record<string, unknown>;
  const target = (Array.isArray(doc.objectives) ? doc.objectives : []).reduce((a: number, o: { count?: number }) => a + (Number(o?.count) || 1), 0);

  const flip = (publish: boolean) =>
    mission &&
    confirmAction({
      title: publish ? "Publish this mission?" : "Withdraw this mission?",
      target: titleOf(mission),
      effects: publish
        ? ["Every guild server in its scope picks it up within about 15 minutes.", "Server owners may need to approve its rewards first."]
        : ["Guild servers drop it at their next sync; open assignments end.", "Players keep rewards already delivered."],
      undo: publish ? "Withdraw it again at any time." : "Publish it again at any time.",
      confirmLabel: publish ? "Publish" : "Withdraw",
      danger: !publish,
      run: () => setMissionPublished(guild.id, mission.id, publish),
    });

  return (
    <DetailDrawer
      open={!!mission}
      onClose={onClose}
      width={560}
      label="Mission"
      header={
        mission && (
          <EntityHeader
            title={titleOf(mission)}
            id={`guild:${mission.id}`}
            status={<StatusPill tone={STATUS_TONE[mission.status]}>{mission.status}</StatusPill>}
            sub={`Revision ${mission.revision}`}
          />
        )
      }
      footer={
        mission &&
        canEdit && (
          <>
            <Button size="sm" variant="secondary" onClick={() => onEdit(mission)}>
              Edit
            </Button>
            <div className="flex-1" />
            {mission.status === "published" ? (
              <Button size="sm" variant="danger" onClick={() => flip(false)}>
                Withdraw
              </Button>
            ) : (
              <Button size="sm" variant="primary" onClick={() => flip(true)}>
                Publish
              </Button>
            )}
          </>
        )
      }
    >
      {mission && (
        <>
          <PropertyList
            items={[
              doc.description ? ["Description", String(doc.description)] : null,
              [
                "Assignment",
                assignment.mode === "players" ? `Listed players (${Array.isArray(assignment.players) ? assignment.players.length : 0})` : String(assignment.mode ?? "auto").replace("_", "-"),
              ],
              ["Window", windowLine((doc.window ?? {}) as Record<string, unknown>) || "—"],
              ["Servers", scope.length ? scope.map(name).join(", ") : "All guild servers"],
              ["Objectives", (Array.isArray(doc.objectives) ? doc.objectives : []).map((o) => objectiveLine(o as Record<string, unknown>)).join("; ")],
              ["Rewards", (Array.isArray(doc.rewards) ? doc.rewards : []).map((r) => rewardLine(r as Record<string, unknown>)).join("; ") || "None"],
              mission.publishedAt ? ["Published", <RelTime key="p" at={mission.publishedAt} />] : null,
            ]}
          />
          <SubHeading right={rows ? <span className="text-[11px] text-fg-4">{rows.length}</span> : <Spinner className="size-3.5 text-fg-3" />}>Player progress</SubHeading>
          <DataTable
            label="Player progress"
            rows={rows ?? []}
            loading={rows === undefined}
            rowKey={(r) => r.key}
            quietFooter
            empty={{ title: "No progress yet", body: "Players show here after the guild server's CultAgent reports them." }}
            defaultSort={{ id: "last", dir: "desc" }}
            columns={[
              { id: "player", header: "Player", cell: (r) => r.player, sort: (r) => r.player },
              { id: "server", header: "Server", width: 110, cell: (r) => name(r.serverId), sort: (r) => name(r.serverId) },
              {
                id: "progress",
                header: "Progress",
                width: 80,
                align: "right",
                cell: (r) => `${r.current}/${r.target || target}`,
                sort: (r) => (r.target || target ? r.current / (r.target || target) : 0),
              },
              { id: "state", header: "State", width: 120, cell: (r) => <StatusPill tone={phaseOf(r, target).tone}>{phaseOf(r, target).label}</StatusPill>, sort: (r) => phaseOf(r, target).label },
              { id: "last", header: "Last report", width: 100, cell: (r) => <RelTime at={r.reportedAt} />, sort: (r) => r.reportedAt },
            ]}
          />
        </>
      )}
    </DetailDrawer>
  );
}

const pad = (v: number) => String(v).padStart(2, "0");
/** ISO → value for <input type="datetime-local"> (local time). */
const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function MissionEditor({ guild, mission, onClose, onSaved }: { guild: Guild; mission: StaffMission | null; onClose: () => void; onSaved: (m: StaffMission) => void }) {
  const servers = useGuildServerNames(guild.id);
  const initial = mission ? docToForm(mission.doc) : blankForm();
  const [form, setForm] = useState<MissionForm>(initial ?? blankForm());
  const [json, setJson] = useState<string | null>(initial ? null : JSON.stringify(mission?.doc ?? {}, null, 2));
  const [busy, setBusy] = useState(false);
  const [jsonError, setJsonError] = useState<string | null>(null);
  const set = (p: Partial<MissionForm>) => setForm((f) => ({ ...f, ...p }));
  const problems = json === null ? formProblems(form) : [];

  const save = async () => {
    let doc: Record<string, unknown>;
    if (json !== null) {
      try {
        doc = JSON.parse(json) as Record<string, unknown>;
      } catch (e) {
        setJsonError(e instanceof Error ? e.message : "Not valid JSON");
        return;
      }
    } else doc = formToDoc(form);
    setBusy(true);
    const saved = await saveMission(guild.id, mission?.id, doc);
    setBusy(false);
    if (saved) {
      onClose();
      onSaved(saved);
    }
  };

  const toJson = () => setJson(JSON.stringify(formToDoc(form), null, 2));
  const toForm = () => {
    try {
      const f = docToForm(JSON.parse(json ?? "{}") as Record<string, unknown>);
      if (f) {
        setForm(f);
        setJson(null);
      } else setJsonError("This document uses fields the form can't show (tags, several items in one reward, meta…). Keep editing it as JSON.");
    } catch (e) {
      setJsonError(e instanceof Error ? e.message : "Not valid JSON");
    }
  };

  return (
    <DetailDrawer
      open
      onClose={onClose}
      width={600}
      label={mission ? "Edit mission" : "New mission"}
      header={
        <EntityHeader
          title={mission ? `Edit ${titleOf(mission)}` : "New mission"}
          sub={
            mission?.status === "published"
              ? "Saving updates it on the guild's servers. Changed rewards may need the server owners' approval again."
              : "Saved as a draft. Publish it from the mission when it's ready."
          }
        />
      }
      footer={
        <>
          <Button size="sm" variant="ghost" icon={<Braces className="size-3.5" />} onClick={json === null ? toJson : toForm}>
            {json === null ? "Edit as JSON" : "Back to form"}
          </Button>
          <div className="flex-1" />
          <Button size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button size="sm" variant="primary" loading={busy} disabled={problems.length > 0} onClick={() => void save()}>
            {mission ? "Save" : "Create draft"}
          </Button>
        </>
      }
    >
      {json !== null ? (
        <Field label="Mission document" hint="The CultAgent mission format: title, description, assignment, window, objectives, rewards, guild_server_ids, meta." error={jsonError}>
          <TextArea
            value={json}
            onChange={(e) => {
              setJson(e.target.value);
              setJsonError(null);
            }}
            rows={24}
            className="font-mono text-[12px]"
            invalid={!!jsonError}
          />
        </Field>
      ) : (
        <div className="space-y-4">
          <Field label="Title" aside={`${form.title.length}/96`}>
            <TextInput value={form.title} maxLength={96} onChange={(e) => set({ title: e.target.value })} />
          </Field>
          <Field label="Description" aside={`${form.description.length}/512`}>
            <TextArea value={form.description} maxLength={512} rows={3} onChange={(e) => set({ description: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Who gets it">
              <Select value={form.mode} onChange={(e) => set({ mode: e.target.value as MissionForm["mode"] })}>
                <option value="auto">Every player (automatic)</option>
                <option value="offer">Offered, players accept</option>
                <option value="opt_in">Opt-in with /missions</option>
                <option value="players">Only listed players</option>
              </Select>
            </Field>
            <Field label="Time per player" hint="Like 30m, 12h or 7d. Leave empty to use only an end time.">
              <TextInput value={form.duration} onChange={(e) => set({ duration: e.target.value })} placeholder="7d" />
            </Field>
          </div>
          {form.mode === "players" && (
            <Field label="Player UUIDs" hint="One Minecraft UUID per line.">
              <TextArea value={form.players} rows={3} className="font-mono text-[12px]" onChange={(e) => set({ players: e.target.value })} />
            </Field>
          )}
          <Field label="Ends" hint="Optional. After this time nobody can progress.">
            <TextInput type="datetime-local" value={form.endsAt ? toLocalInput(form.endsAt) : ""} onChange={(e) => set({ endsAt: e.target.value ? new Date(e.target.value).toISOString() : "" })} />
          </Field>
          <Field label="Servers" hint="None ticked means every guild server.">
            <div className="flex flex-wrap gap-x-4 gap-y-1.5">
              {servers.length ? (
                servers.map((s) => (
                  <label key={s.id} className="flex items-center gap-1.5 text-[12.5px] text-fg-2">
                    <input
                      type="checkbox"
                      checked={form.servers.includes(s.id)}
                      onChange={(e) => set({ servers: e.target.checked ? [...form.servers, s.id] : form.servers.filter((x) => x !== s.id) })}
                    />
                    {s.name}
                  </label>
                ))
              ) : (
                <span className="text-[12px] text-fg-4">This guild has no servers yet.</span>
              )}
            </div>
          </Field>

          <SubHeading
            right={
              form.objectives.length < 8 && (
                <Button size="xs" variant="ghost" icon={<Plus className="size-3" />} onClick={() => set({ objectives: [...form.objectives, { event: "item_collected", value: "", count: 1 }] })}>
                  Objective
                </Button>
              )
            }
          >
            Objectives (all must be met)
          </SubHeading>
          {form.objectives.map((o, i) => {
            const upd = (p: Partial<typeof o>) => set({ objectives: form.objectives.map((x, j) => (j === i ? { ...x, ...p } : x)) });
            const counted = (COUNTED as readonly string[]).includes(o.event);
            return (
              <div key={i} className="flex items-center gap-2">
                <Select aria-label="Objective" className="w-[170px] shrink-0" value={o.event} onChange={(e) => upd({ event: e.target.value as MissionEvent })}>
                  {EVENTS.map((ev) => (
                    <option key={ev} value={ev}>
                      {EVENT_LABEL[ev]}
                    </option>
                  ))}
                </Select>
                <TextInput
                  aria-label="Target"
                  value={o.value}
                  onChange={(e) => upd({ value: e.target.value })}
                  placeholder={
                    o.event === "level_changed"
                      ? "Level, e.g. 10"
                      : o.event === "dimension_changed"
                        ? "minecraft:the_nether"
                        : o.event === "advancement_earned"
                          ? "minecraft:story/mine_diamond"
                          : o.event === "entity_killed"
                            ? "minecraft:zombie"
                            : "minecraft:oak_log"
                  }
                />
                {counted && <TextInput aria-label="Count" type="number" min={1} className="w-[84px] shrink-0" value={o.count} onChange={(e) => upd({ count: Number(e.target.value) })} />}
                <button
                  type="button"
                  aria-label="Remove objective"
                  disabled={form.objectives.length < 2}
                  onClick={() => set({ objectives: form.objectives.filter((_, j) => j !== i) })}
                  className="grid size-7 shrink-0 place-items-center rounded-md text-fg-3 hover:bg-white/[0.06] hover:text-fg disabled:opacity-30"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            );
          })}

          <SubHeading
            right={
              form.rewards.length < 8 && (
                <Button size="xs" variant="ghost" icon={<Plus className="size-3" />} onClick={() => set({ rewards: [...form.rewards, { kind: "give_items", value: "", count: 1 }] })}>
                  Reward
                </Button>
              )
            }
          >
            Rewards
          </SubHeading>
          {form.rewards.length === 0 && <p className="text-[12px] text-fg-4">No reward. Guild missions may give items, XP levels or a message.</p>}
          {form.rewards.map((r, i) => {
            const upd = (p: Partial<typeof r>) => set({ rewards: form.rewards.map((x, j) => (j === i ? { ...x, ...p } : x)) });
            return (
              <div key={i} className="flex items-center gap-2">
                <Select aria-label="Reward" className="w-[130px] shrink-0" value={r.kind} onChange={(e) => upd({ kind: e.target.value as RewardKind })}>
                  <option value="give_items">Items</option>
                  <option value="add_xp">XP levels</option>
                  <option value="message">Message</option>
                </Select>
                {r.kind !== "add_xp" && (
                  <TextInput
                    aria-label={r.kind === "message" ? "Message" : "Item"}
                    value={r.value}
                    maxLength={r.kind === "message" ? 256 : 128}
                    onChange={(e) => upd({ value: e.target.value })}
                    placeholder={r.kind === "message" ? "Well done, {player}!" : "minecraft:iron_ingot"}
                  />
                )}
                {r.kind !== "message" && (
                  <TextInput
                    aria-label={r.kind === "add_xp" ? "Levels" : "Count"}
                    type="number"
                    min={1}
                    className="w-[84px] shrink-0"
                    value={r.count}
                    onChange={(e) => upd({ count: Number(e.target.value) })}
                  />
                )}
                {r.kind === "add_xp" && <div className="flex-1" />}
                <button
                  type="button"
                  aria-label="Remove reward"
                  onClick={() => set({ rewards: form.rewards.filter((_, j) => j !== i) })}
                  className="grid size-7 shrink-0 place-items-center rounded-md text-fg-3 hover:bg-white/[0.06] hover:text-fg"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            );
          })}

          {problems.length > 0 && (
            <ul className="space-y-0.5 rounded-md border border-line px-3 py-2 text-[12px] text-fg-3">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </DetailDrawer>
  );
}
