/**
 * This build's own option overrides: game options, key binds and Java that
 * win over the launcher defaults and play profiles. Saved in the build's
 * config.json (`overrides`), applied at each launch.
 */
import { useEffect, useState } from "react";
import { Card, Row, Switch } from "@/components/ui/kit";
import { GameValuesEditor } from "@/components/settings/options/GameValuesEditor";
import { useJavaCheck } from "@/components/settings/options/Custom";
import { nb } from "@/backend/native";
import { native } from "@/backend/tauri";
import type { Build } from "@/data/types";
import { cleanInstance } from "@/lib/options/prefsSchema";
import { DEFAULT_INSTANCE, type InstanceOverrides } from "@/lib/options/profiles";
import { readOverrides } from "@/stores/native";
import { go } from "@/stores/nav";
import { toast, useUi } from "@/stores/ui";
import { Select, TextField } from "./controls";

export function OverridesSection({ build }: { build: Build }) {
  const [o, setO] = useState<InstanceOverrides | null>(null);
  const keyProfiles = useUi((s) => s.prefs.game.keyProfiles);
  useEffect(() => {
    if (!native) return setO(DEFAULT_INSTANCE);
    let live = true;
    void readOverrides(build.id).then((x) => live && setO(x));
    return () => {
      live = false;
    };
  }, [build.id]);

  const save = async (next: InstanceOverrides) => {
    const clean = cleanInstance(next);
    setO(clean);
    if (!native) return;
    try {
      const cfg = await nb.readConfig(build.id);
      await nb.writeConfig(build.id, { ...cfg, overrides: clean });
    } catch (e) {
      toast({ title: "Couldn't save this build's overrides", body: e instanceof Error ? e.message : String(e), tone: "bad" });
    }
  };

  const java = useJavaCheck(o?.javaPath ?? "");
  if (!o) return null;
  return (
    <div>
      <h3 className="text-[16px] font-semibold tracking-tight">Profiles and overrides</h3>
      <p className="mt-1 max-w-[720px] text-[12.5px] text-fg-3">
        Options set here win over the launcher's game options and{" "}
        <button type="button" className="text-accent hover:underline" onClick={() => go({ to: "settings", section: "profiles" })}>
          play profiles
        </button>
        . They're written into options.txt each time this build starts; nothing else in the file changes.
      </p>
      <Card className="mt-4 px-5 py-1">
        <Row title="Ignore play profiles" hint="Only the launcher's game options and this build's own overrides apply.">
          <Switch checked={o.ignoreProfiles} onChange={(v) => void save({ ...o, ignoreProfiles: v })} label="Ignore play profiles" />
        </Row>
        <Row title="Key binds" hint="Apply a saved key bind profile at every launch.">
          <Select value={o.keyProfile} ariaLabel="Key bind profile" options={[{ value: "", label: "Like the profile" }, ...keyProfiles.map((k) => ({ value: k.id, label: k.name }))]} onChange={(v) => void save({ ...o, keyProfile: v })} />
        </Row>
        <Row title="Java for this build" hint={java.error ? <span className="text-bad">{java.error}</span> : java.version ? `${java.version}. Used for every launch of this build.` : "Full path to java or javaw. Empty: the launcher's choice."}>
          <TextField value={o.javaPath} mono placeholder="C:\…\bin\javaw.exe" className="w-[300px]" ariaLabel="Java path" onCommit={(v) => void save({ ...o, javaPath: v.trim() })} />
        </Row>
        <div className="border-b border-line py-2 last:border-0">
          <div className="pt-2 text-[13px] font-medium">Game options for this build</div>
          <GameValuesEditor values={o.values} onChange={(v) => void save({ ...o, values: v })} empty="Nothing overridden: this build follows the launcher and the profile." />
        </div>
      </Card>
    </div>
  );
}
