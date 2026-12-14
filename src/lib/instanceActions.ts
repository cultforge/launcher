import { call, native } from "@/backend/tauri";
import type { Build } from "@/data/types";
import { refreshContent } from "@/stores/native";
import { toast } from "@/stores/ui";

const err = (e: unknown) => (e instanceof Error ? e.message : String(e));
export const desktopOnly = (what: string) => toast({ title: `${what} works in the desktop app`, body: "Open CultForge on your PC to use it." });

export type ContentKind = "mods" | "resourcepacks" | "shaderpacks" | "datapacks";

interface ImportFilesResult {
  imported: number;
  reroutes: { file: string; from: string; to: string }[];
}

/** Pick files on disk and copy them into the build (jars/zips are sniffed and moved to the right folder). */
export async function addFiles(build: Build, kind: ContentKind) {
  if (!native) return desktopOnly("Adding files");
  if (build.kind === "guild" && kind === "mods") {
    toast({ title: "Guild builds manage their own mods", body: "Duplicate it as a personal build to change mods.", tone: "warn" });
    return;
  }
  try {
    const paths = await call<string[]>("pick_content_files", { kind });
    if (!paths.length) return;
    const r = await call<ImportFilesResult>("import_instance_files", { buildId: build.id, destKind: kind, paths });
    await refreshContent(build.id).catch(() => {});
    const moved = r.reroutes.length ? ` ${r.reroutes.length} went to a better folder (${[...new Set(r.reroutes.map((x) => x.to))].join(", ")}).` : "";
    toast({ title: `Added ${r.imported} ${r.imported === 1 ? "file" : "files"} to ${build.name}`, body: moved || undefined, tone: "ok" });
  } catch (e) {
    toast({ title: "Couldn't add files", body: err(e), tone: "bad" });
  }
}

/** Import a world from a folder or a .zip into the build's saves. */
export async function importWorld(build: Build, from: "folder" | "zip") {
  if (!native) return desktopOnly("Importing worlds");
  try {
    const picked = await call<string[]>("pick_content_files", { kind: from === "folder" ? "worlds-folder" : "worlds" });
    let n = 0;
    let last = "";
    for (const source of picked) {
      const r = await call<{ worldPath: string; worldName: string }>("import_world", { buildId: build.id, source, sourceKind: from });
      n++;
      last = r.worldName;
    }
    if (!n) return;
    await refreshContent(build.id).catch(() => {});
    toast({ title: n === 1 ? `Imported ${last}` : `Imported ${n} worlds`, body: `Into ${build.name}`, tone: "ok" });
  } catch (e) {
    toast({ title: "Couldn't import the world", body: err(e), tone: "bad" });
  }
}

/** Zip the build's mods/config/worlds to CultForge/exports and show it. */
export async function exportPack(build: Build, include: { mods: boolean; config: boolean; worlds: boolean }) {
  if (!native) return desktopOnly("Exporting");
  const packName = build.name.replace(/[^\w.-]+/g, "_").slice(0, 60) || build.id;
  try {
    const r = await call<{ path: string; bytes: number }>("export_build_pack", {
      args: { buildId: build.id, packName, includeMods: include.mods, includeConfig: include.config, includeWorlds: include.worlds },
    });
    const folder = r.path.replace(/[\\/][^\\/]+$/, "");
    toast({
      title: `Exported ${build.name}`,
      body: `${(r.bytes / 1024 / 1024).toFixed(1)} MB · ${r.path}`,
      tone: "ok",
      action: { label: "Show", run: () => void call("open_instance_folder", { path: folder }).catch((e) => toast({ title: "Couldn't open the folder", body: err(e), tone: "bad" })) },
    });
  } catch (e) {
    toast({ title: "Export failed", body: err(e), tone: "bad" });
  }
}
