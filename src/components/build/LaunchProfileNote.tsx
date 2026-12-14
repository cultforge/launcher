/**
 * Before Play: which play profile applies and what it writes into
 * options.txt, so nothing changes in the game without the player seeing it.
 */
import { useEffect, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";
import { native } from "@/backend/tauri";
import type { Build } from "@/data/types";
import { plural } from "@/lib/format";
import { CONTEXT_LABEL, DEFAULT_INSTANCE, type InstanceOverrides } from "@/lib/options/profiles";
import { go } from "@/stores/nav";
import type { GameValues } from "@/lib/options/gameOptions";
import { planLaunch, readOverrides, readRecommended } from "@/stores/native";
import { useAccount } from "@/stores/account";
import { useServers } from "@/stores/servers";
import { useUi } from "@/stores/ui";

export function LaunchProfileNote({ build, server }: { build: Build; server?: string | null }) {
  const game = useUi((s) => s.prefs.game);
  useUi((s) => s.connection);
  useAccount((s) => s.status);
  useServers((s) => s.servers);
  const [inst, setInst] = useState<InstanceOverrides>(DEFAULT_INSTANCE);
  const [rec, setRec] = useState<GameValues | null>(null);
  useEffect(() => {
    if (!native) return;
    let live = true;
    void readOverrides(build.id).then((o) => live && setInst(o));
    void readRecommended(build.id).then((v) => live && setRec(v));
    return () => {
      live = false;
    };
  }, [build.id, build.lastPlayed]);
  const plan = planLaunch(game, server, inst, rec);
  const n = Object.keys(plan.values).length + (plan.keyProfile ? 1 : 0);
  const extras = [plan.lite && "lite mode", plan.backupBeforePlay && "world backup first", plan.openLastWorld && "opens your last world", plan.address && `joins ${plan.address}`].filter(Boolean);
  const detail = (
    <div className="max-w-[300px] space-y-1 text-left">
      {plan.layers.length === 0 && !plan.keyProfile && <div>No game options are set, so options.txt is left as it is.</div>}
      {plan.layers.map((l) => (
        <div key={l.label}>
          <span className="font-medium">{l.label}:</span> {l.keys.slice(0, 6).join(", ")}
          {l.keys.length > 6 ? ` +${l.keys.length - 6}` : ""}
        </div>
      ))}
      {plan.keyProfile && <div>Key binds: {plan.keyProfile.name}</div>}
      {Object.entries(plan.caps).map(([k, v]) => (
        <div key={k}>
          {k} at most {v}
        </div>
      ))}
    </div>
  );
  return (
    <Tooltip label={detail} side="bottom">
      <button
        type="button"
        onClick={() => go({ to: "settings", section: "profiles" })}
        className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[12px] text-fg-3 transition-colors hover:bg-white/[0.05] hover:text-fg-2"
      >
        <SlidersHorizontal className="size-3.5" />
        <span>
          {CONTEXT_LABEL[plan.context]}
          {plan.profile ? ` · ${plan.profile === "offline" ? "Offline" : "Online"} profile` : ""} · {n ? plural(n, "option") : "game options untouched"}
          {extras.length ? ` · ${extras.join(", ")}` : ""}
        </span>
      </button>
    </Tooltip>
  );
}
