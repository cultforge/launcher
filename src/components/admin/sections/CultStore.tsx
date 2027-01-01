/** CultStore: how many CultTokens players may redeem per day, for every server or for one. */
import { useState } from "react";
import { RefreshCw, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Switch } from "@/components/ui/kit";
import { adminApi } from "@/lib/adminApi";
import { pickAdminBool, pickAdminNumber, pickAdminString, toTime, type Rec } from "@/lib/adminParse";
import { cn } from "@/lib/cn";
import { RelTime, StatusPill } from "@/components/adminkit/bits";
import { DetailDrawer, EntityHeader } from "@/components/adminkit/detail";
import { Field, TextInput, ToggleRow } from "@/components/adminkit/forms";
import { PageBody, PageHeader, Panel } from "@/components/adminkit/shell";
import { DataTable, type Column } from "@/components/adminkit/table";
import { askConfirm } from "../confirmStore";
import { useCultStore } from "../feeds";
import { CultStoreReview } from "./CultStoreReview";

const MAX = 1_000_000;
const on = (r: Rec) => pickAdminBool(r, ["enabled"]) === true;
const num = (r: Rec, key: string) => pickAdminNumber(r, [key]) ?? 0;
const serverId = (r: Rec) => pickAdminString(r, ["id"], "");
const serverName = (r: Rec) => pickAdminString(r, ["name", "id"]);
/** A new key resets the form, so it follows the saved limits only: a refresh must not wipe what is being typed. */
const formKey = (r: Rec) => [serverId(r), r.enabled, r.budget, r.player_limit, r.floor].join();
const count = (v: number) => v.toLocaleString();

const columns: Column<Rec>[] = [
  {
    id: "name",
    header: "Server",
    sort: serverName,
    cell: (r) => (
      <span className="block truncate" title={`${serverName(r)}, ${pickAdminString(r, ["guild_name"])}`}>
        <span className="text-fg">{serverName(r)}</span> <span className="text-fg-3">{pickAdminString(r, ["guild_name"], "")}</span>
      </span>
    ),
  },
  {
    id: "state",
    header: "Redeeming",
    width: 120,
    sort: (r) => (on(r) ? 0 : 1),
    cell: (r) =>
      pickAdminString(r, ["flag"], "") ? <StatusPill tone="bad">Flagged</StatusPill> : !on(r) ? <StatusPill>Off</StatusPill> : pickAdminBool(r, ["verified"]) ? <StatusPill tone="ok">On</StatusPill> : <StatusPill tone="warn">Not verified</StatusPill>,
  },
  { id: "limits", header: "Limits", width: 80, sort: (r) => (r.custom === true ? 0 : 1), cell: (r) => (r.custom === true ? "Own" : <span className="text-fg-3">Default</span>) },
  { id: "budget", header: "Per day", width: 90, align: "right", sort: (r) => num(r, "budget"), cell: (r) => <span className="tabular">{count(num(r, "budget"))}</span> },
  { id: "player", header: "Per player", width: 100, align: "right", sort: (r) => num(r, "player_limit"), cell: (r) => <span className="tabular">{count(num(r, "player_limit"))}</span> },
  { id: "floor", header: "Lowest price", width: 120, align: "right", sort: (r) => num(r, "floor"), cell: (r) => <span className="tabular">{count(num(r, "floor"))} Mint</span> },
  { id: "seen", header: "Last check", width: 100, sort: (r) => -(toTime(r.seen_at) ?? 0), cell: (r) => <RelTime at={toTime(r.seen_at)} empty="Never" className="text-fg-3" /> },
];

export function CultStoreSection() {
  const store = useCultStore();
  const [open, setOpen] = useState<string | null>(null);
  const defaults = store.data?.defaults;
  const servers = store.data?.servers ?? [];
  const picked = servers.find((r) => serverId(r) === open) ?? null;

  return (
    <div>
      <PageHeader
        title="CultStore"
        meta={defaults && <StatusPill tone={on(defaults) ? "ok" : "neutral"}>{on(defaults) ? "On by default" : "Off by default"}</StatusPill>}
        desc="How many CultTokens players can redeem from Mint each day. Running servers pick up changes within a few minutes. Days start at midnight UTC."
        actions={
          <Button size="sm" variant="ghost" icon={<RefreshCw className={cn("size-3.5", store.loading && "animate-spin")} />} onClick={() => void store.reload()}>
            Refresh
          </Button>
        }
      />
      <PageBody>
        <CultStoreReview />
        {defaults && (
          <Panel title="Default limits" meta="for every server without limits of its own">
            <LimitsForm key={formKey(defaults)} id="default" target="every server on the defaults" value={defaults} />
          </Panel>
        )}
        <DataTable
          label="CultStore servers"
          rows={servers}
          columns={columns}
          rowKey={serverId}
          loading={store.loading}
          error={store.error}
          onRetry={() => void store.reload()}
          activeKey={open}
          onRowClick={(r) => setOpen(serverId(r))}
          defaultSort={{ id: "name", dir: "asc" }}
          empty={{ title: "No servers yet", body: "A guild server shows up here once CultAgent runs it with the WorldMint mod." }}
        />
      </PageBody>

      <DetailDrawer
        open={!!picked}
        onClose={() => setOpen(null)}
        label="Server limits"
        header={
          picked && (
            <EntityHeader
              title={serverName(picked)}
              status={<StatusPill tone={picked.custom === true ? "info" : "neutral"}>{picked.custom === true ? "Own limits" : "Default limits"}</StatusPill>}
              sub={pickAdminString(picked, ["guild_name"])}
            />
          )
        }
        footer={
          picked?.custom === true && (
            <Button size="sm" variant="ghost" icon={<RotateCcw className="size-3.5" />} onClick={() => resetLimits(picked)}>
              Use the defaults…
            </Button>
          )
        }
      >
        {picked && (
          <>
            {pickAdminBool(picked, ["verified"]) !== true && <p className="mb-4 text-[12.5px] leading-relaxed text-warn">This guild is not verified, so nothing can be redeemed here whatever the limits say.</p>}
            {pickAdminString(picked, ["flag"], "") && (
              <div className="mb-4 flex items-center gap-3 rounded-lg border border-bad/30 bg-bad/[0.06] px-3 py-2.5 text-[12.5px]">
                <span className="flex-1">Overlapping vouchers came from this server: a restored backup or a forgery. Everything it sends is held.</span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    askConfirm({ title: "Clear the flag", target: serverName(picked), risk: "medium", effects: ["New vouchers from it are paid out again.", "Held ones still wait for a decision."], confirmLabel: "Clear flag", run: () => adminApi.clearServerFlag(serverId(picked)), success: "Flag cleared", invalidates: ["cultstore"] })
                  }
                >
                  Clear flag…
                </Button>
              </div>
            )}
            <LimitsForm key={formKey(picked)} id={serverId(picked)} target={serverName(picked)} value={picked} stacked />
          </>
        )}
      </DetailDrawer>
    </div>
  );
}

function resetLimits(r: Rec) {
  askConfirm({
    title: "Use the default limits",
    target: serverName(r),
    risk: "medium",
    effects: ["This server's own limits are removed.", "It follows the defaults from its next check."],
    confirmLabel: "Use the defaults",
    run: () => adminApi.resetCultStoreLimits(serverId(r)),
    success: "Server follows the defaults",
    invalidates: ["cultstore"],
  });
}

function LimitsForm({ id, target, value, stacked }: { id: string; target: string; value: Rec; stacked?: boolean }) {
  const [enabled, setEnabled] = useState(on(value));
  const [budget, setBudget] = useState(String(num(value, "budget")));
  const [player, setPlayer] = useState(String(num(value, "player_limit")));
  const [floor, setFloor] = useState(String(num(value, "floor")));
  const errors = {
    budget: budget === "" || Number(budget) > MAX ? `0 to ${count(MAX)}` : null,
    player: player === "" || Number(player) > Number(budget) ? "No more than the server's limit" : null,
    floor: !(Number(floor) >= 1 && Number(floor) <= MAX) ? `1 to ${count(MAX)}` : null,
  };
  const dirty = enabled !== on(value) || Number(budget) !== num(value, "budget") || Number(player) !== num(value, "player_limit") || Number(floor) !== num(value, "floor");
  const valid = !errors.budget && !errors.player && !errors.floor;
  const digits = (set: (v: string) => void) => (e: { target: { value: string } }) => set(e.target.value.replace(/\D/g, ""));

  const save = () =>
    askConfirm({
      title: "Change CultToken limits",
      target,
      risk: id === "default" ? "high" : "medium",
      effects: enabled
        ? [`At most ${count(Number(budget))} CultTokens a day per server, ${count(Number(player))} per player.`, `A CultToken never costs less than ${count(Number(floor))} Mint.`, "Tokens already redeemed today still count."]
        : ["Nobody can redeem Mint for CultTokens here.", "Mint and banks keep working."],
      undo: `Before: ${on(value) ? "on" : "off"}, ${count(num(value, "budget"))} a day, ${count(num(value, "player_limit"))} per player, lowest price ${count(num(value, "floor"))} Mint. Save these again to undo.`,
      confirmLabel: "Save limits",
      run: () => adminApi.setCultStoreLimits(id, { enabled, budget: Number(budget), player_limit: Number(player), floor: Number(floor) }),
      success: "Limits saved",
      invalidates: ["cultstore"],
    });

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (dirty && valid) save();
      }}
    >
      <ToggleRow label="Players can redeem Mint" hint="Off stops new CultTokens. Mint and banks keep working.">
        <Switch checked={enabled} onChange={setEnabled} label="Players can redeem Mint" />
      </ToggleRow>
      <div className={cn("grid gap-3", !stacked && "grid-cols-3")}>
        <Field label="CultTokens per day, whole server" error={errors.budget}>
          <TextInput aria-label="CultTokens per day, whole server" value={budget} onChange={digits(setBudget)} inputMode="numeric" maxLength={7} invalid={!!errors.budget} className="tabular" />
        </Field>
        <Field label="CultTokens per day, each player" error={errors.player}>
          <TextInput aria-label="CultTokens per day, each player" value={player} onChange={digits(setPlayer)} inputMode="numeric" maxLength={7} invalid={!!errors.player} className="tabular" />
        </Field>
        <Field label="Lowest price in Mint" error={errors.floor}>
          <TextInput aria-label="Lowest price in Mint" value={floor} onChange={digits(setFloor)} inputMode="numeric" maxLength={7} invalid={!!errors.floor} className="tabular" />
        </Field>
      </div>
      <div className="flex justify-end">
        <Button type="submit" size="sm" variant="primary" disabled={!dirty || !valid}>
          Save limits…
        </Button>
      </div>
    </form>
  );
}
