/** CultStore moderation: uploads waiting for review, player reports, and mods allowed besides Modrinth's. */
import { useState } from "react";
import { Ban, Check, Trash, X } from "lucide-react";
import { Button, IconButton } from "@/components/ui/Button";
import { Chip, Empty, Segmented } from "@/components/ui/kit";
import { adminApi } from "@/lib/adminApi";
import { asRecord, extractAdminRows, pickAdminString, stringList, toTime, unwrapAdminData, type Rec } from "@/lib/adminParse";
import { ItemArt, RARITY } from "@/pages/CultStorePage";
import { toItem, type StoreItem } from "@/stores/cultstore";
import { RelTime } from "@/components/adminkit/bits";
import { TextInput } from "@/components/adminkit/forms";
import { Panel } from "@/components/adminkit/shell";
import { askConfirm } from "../confirmStore";
import { useResource } from "../resource";

const rows = async (load: Promise<unknown>) => {
  const raw = await load;
  const data = asRecord(unwrapAdminData(raw));
  return Array.isArray(data?.items) ? data.items.map(asRecord).filter((r): r is Rec => !!r) : extractAdminRows(raw);
};
const WHY = { label: "Reason the creator sees", placeholder: "e.g. Not your own work" };

function decide(item: StoreItem, action: "approve" | "reject" | "remove") {
  const label = { approve: "Approve", reject: "Reject", remove: "Remove" }[action];
  askConfirm({
    title: `${label} upload`,
    target: item.name,
    targetSub: `${item.kind.replace("_", " ")}${item.creator ? ` by @${item.creator.handle || item.creator.name}` : ""}`,
    risk: "medium",
    effects:
      action === "approve"
        ? [item.kind === "mod" ? "It's hosted publicly and guilds can use it." : "Everyone can see and buy it.", ...(item.blueprint?.reward ? [`The creator gets ${item.blueprint.reward} CultTokens.`] : [])]
        : action === "reject"
          ? ["It isn't listed and nothing is paid."]
          : ["It leaves the CultStore right away."],
    reason: action === "approve" ? undefined : WHY,
    confirmLabel: label,
    run: (reason) => adminApi.decideStoreItem(item.id, action, reason),
    success: action === "approve" ? "Approved" : action === "reject" ? "Rejected" : "Removed",
    invalidates: ["cultstore"],
  });
}

const SANCTIONS = { cooldown: { label: "24 h cooldown", hours: 24 }, suspend: { label: "Suspend 30 days", hours: 720 }, ban: { label: "Ban from publishing", hours: undefined }, clear: { label: "Lift sanctions", hours: undefined } } as const;

function sanction(item: StoreItem, kind: keyof typeof SANCTIONS) {
  const c = item.creator;
  if (!c) return;
  askConfirm({
    title: SANCTIONS[kind].label,
    target: `@${c.handle || c.name}`,
    risk: kind === "ban" ? "high" : "medium",
    effects: kind === "clear" ? ["They can publish again."] : ["They can't publish meanwhile.", "Their account, games and listed work aren't touched."],
    reason: kind === "clear" ? undefined : WHY,
    confirmLabel: SANCTIONS[kind].label,
    run: (reason) => adminApi.sanctionCreator(c.id, { kind, hours: SANCTIONS[kind].hours, reason }),
    success: "Creator updated",
    invalidates: ["cultstore"],
  });
}

function Entry({ item, flags, note, actions }: { item: StoreItem; flags?: string[]; note?: string; actions: ("approve" | "reject" | "remove")[] }) {
  return (
    <li className="flex items-start gap-4 border-b border-line px-4 py-3 last:border-0">
      <span className="mc-slot grid h-28 w-20 shrink-0 place-items-center overflow-hidden">
        <ItemArt item={item} size={item.skin ? 104 : 76} />
      </span>
      <div className="min-w-0 flex-1 space-y-1 text-[12.5px]">
        <div className="text-[13px] font-semibold">{item.name}</div>
        <div className="text-fg-3">
          {item.kind.replace("_", " ")} · {item.creator ? `@${item.creator.handle || item.creator.name}` : "CultForge"} · {item.price} CultTokens
          {item.blueprint && (
            <>
              {" · "}
              <span style={{ color: RARITY[item.blueprint.rarity].color }}>{RARITY[item.blueprint.rarity].label}</span>, {item.blueprint.size.join("×")}, {item.blueprint.blocks.toLocaleString()} blocks, reward {item.blueprint.reward}
              {item.blueprint.mods.length > 0 && `, mods: ${item.blueprint.mods.join(", ")}`}
            </>
          )}
          {item.modFile && ` · ${item.modFile.fileName}`}
        </div>
        {item.description && <p className="line-clamp-3 whitespace-pre-line text-fg-2">{item.description}</p>}
        {note && <p className="text-warn">{note}</p>}
        {!!flags?.length && (
          <div className="flex flex-wrap gap-1.5">
            {flags.map((f) => (
              <Chip key={f} tone="bad">
                {f}
              </Chip>
            ))}
          </div>
        )}
        {item.creator && (
          <div className="flex flex-wrap gap-1 pt-1">
            {(Object.keys(SANCTIONS) as (keyof typeof SANCTIONS)[]).map((k) => (
              <Button key={k} size="xs" variant="ghost" icon={k === "ban" ? <Ban className="size-3" /> : undefined} onClick={() => sanction(item, k)}>
                {SANCTIONS[k].label}…
              </Button>
            ))}
          </div>
        )}
      </div>
      <div className="flex shrink-0 flex-col gap-1.5">
        {actions.map((a) => (
          <Button key={a} size="sm" variant={a === "approve" ? "primary" : a === "remove" ? "danger" : "secondary"} icon={a === "approve" ? <Check className="size-3.5" /> : a === "reject" ? <X className="size-3.5" /> : <Trash className="size-3.5" />} onClick={() => decide(item, a)}>
            {{ approve: "Approve…", reject: "Reject…", remove: "Remove…" }[a]}
          </Button>
        ))}
      </div>
    </li>
  );
}

export function CultStoreReview() {
  const [tab, setTab] = useState<"review" | "reports" | "mods">("review");
  const review = useResource("cultstore:review", () => rows(adminApi.storeReview()));
  const reports = useResource("cultstore:reports", () => rows(adminApi.storeReports()));
  const mods = useResource("cultstore:mods", () => rows(adminApi.allowedMods()));
  const [mod, setMod] = useState({ mod_id: "", name: "", note: "" });
  const now = { review, reports, mods }[tab];
  const data = now.data ?? [];

  const allow = () =>
    askConfirm({
      title: "Allow this mod",
      target: mod.mod_id,
      targetSub: mod.name,
      risk: "medium",
      effects: ["Blueprints may use its blocks even though it isn't on Modrinth."],
      confirmLabel: "Allow mod",
      run: () => adminApi.allowMod(mod),
      success: "Mod allowed",
      invalidates: ["cultstore:mods"],
      after: () => setMod({ mod_id: "", name: "", note: "" }),
    });

  return (
    <Panel
      title="Moderation"
      meta={
        <Segmented
          size="sm"
          value={tab}
          onChange={setTab}
          options={[
            { value: "review", label: "To review", count: review.data?.length },
            { value: "reports", label: "Reports", count: reports.data?.length },
            { value: "mods", label: "Allowed mods", count: mods.data?.length },
          ]}
        />
      }
    >
      {tab === "mods" && (
        <form
          className="mb-3 grid grid-cols-[1fr_1fr_1.5fr_auto] gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            allow();
          }}
        >
          <TextInput aria-label="Mod id" placeholder="Mod id, e.g. create" value={mod.mod_id} maxLength={64} onChange={(e) => setMod({ ...mod, mod_id: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "") })} />
          <TextInput aria-label="Name" placeholder="Name" value={mod.name} maxLength={80} onChange={(e) => setMod({ ...mod, name: e.target.value })} />
          <TextInput aria-label="Note" placeholder="Why it's allowed" value={mod.note} maxLength={200} onChange={(e) => setMod({ ...mod, note: e.target.value })} />
          <Button type="submit" size="sm" variant="primary" disabled={!mod.mod_id || !mod.name.trim()}>
            Allow…
          </Button>
        </form>
      )}
      {now.error ? (
        <Empty title="Couldn't load this" body={now.error} action={<Button size="sm" onClick={() => void now.reload()}>Try again</Button>} />
      ) : !data.length ? (
        <Empty title={now.loading ? "Loading…" : { review: "Nothing waiting", reports: "No open reports", mods: "Only Minecraft and Modrinth mods" }[tab]} />
      ) : (
        <ul>
          {data.map((r, i) => {
            if (tab === "mods") {
              const id = pickAdminString(r, ["mod_id"], "");
              return (
                <li key={id} className="flex items-center gap-3 border-b border-line px-1 py-2 text-[12.5px] last:border-0">
                  <span className="w-44 truncate font-mono">{id}</span>
                  <span className="min-w-0 flex-1 truncate text-fg-3">{[pickAdminString(r, ["name"], ""), pickAdminString(r, ["note"], "")].filter(Boolean).join(" · ")}</span>
                  <IconButton
                    label={`Stop allowing ${id}`}
                    size="sm"
                    onClick={() =>
                      askConfirm({ title: "Stop allowing this mod", target: id, risk: "medium", effects: ["New blueprints can't use its blocks.", "Listed ones stay."], confirmLabel: "Stop allowing", run: () => adminApi.disallowMod(id), success: "Mod no longer allowed", invalidates: ["cultstore:mods"] })
                    }
                  >
                    <Trash className="size-4" />
                  </IconButton>
                </li>
              );
            }
            const item = toItem(tab === "reports" ? (asRecord(r.item) ?? {}) : r);
            if (!item) return null;
            return tab === "review" ? (
              <Entry key={item.id} item={item} flags={stringList(r.flags)} actions={["approve", "reject"]} />
            ) : (
              <div key={pickAdminString(r, ["id"], String(i))}>
                <Entry item={item} note={[pickAdminString(r, ["reason"], ""), pickAdminString(r, ["details"], "")].filter(Boolean).join(": ")} actions={["remove"]} />
                <RelTime at={toTime(r.at)} className="sr-only" />
              </div>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
