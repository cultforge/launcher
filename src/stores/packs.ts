/**
 * Resource and shader packs per build, read back from where the game keeps
 * them: resource packs in options.txt `resourcePacks` (order = priority),
 * shaders in the shader loader's own file (Iris/Oculus properties or
 * OptiFine's optionsshaders.txt, see gameSettings.shaderBackend).
 * The folder scan can't know either, so this patches `enabled` after it.
 */
import { instanceFiles } from "@/backend/instanceFiles";
import { native } from "@/backend/tauri";
import type { ContentItem } from "@/data/types";
import { enabledPacks, setPackOrder } from "@/lib/options/optionsTxt";
import { useApp } from "./app";
import { activeShader, loadList, setActiveShader, shaderBackend, shaderFileName, useGameSettings } from "./gameSettings";
import { useSession } from "./session";
import { toast } from "./ui";

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const packName = (c: ContentItem) => (c.fileName ?? "").replace(/\.disabled$/i, "");

async function readOptions(buildId: string): Promise<string | null> {
  const r = await instanceFiles.read(buildId, "options.txt");
  return r.exists ? r.text : null;
}

async function shaderState(buildId: string) {
  const b = useApp.getState().builds.find((x) => x.id === buildId);
  if (!b) return null;
  await loadList(buildId);
  const paths = (useGameSettings.getState().byBuild[buildId]?.list ?? []).map((f) => f.path);
  const mods = useApp.getState().content.filter((c) => c.buildId === buildId && c.kind === "mod").map((c) => `${c.name} ${c.fileName ?? ""}`);
  const sb = shaderBackend(b.loader, paths, mods);
  if (!sb.file || sb.kind === "none") return null;
  const r = await instanceFiles.read(buildId, sb.file);
  return { kind: sb.kind, file: sb.file, active: r.exists ? activeShader(sb.kind, r.text, sb.file) : null };
}

/** Enabled packs (top priority first) for a build, from options.txt. */
export async function packOrder(buildId: string): Promise<string[]> {
  return enabledPacks(await readOptions(buildId));
}

/** Set `enabled` on a build's resource and shader packs from the game's files. */
export async function syncPackState(buildId: string) {
  if (!native) return;
  try {
    const [order, shader] = await Promise.all([packOrder(buildId), shaderState(buildId).catch(() => null)]);
    const on = new Set(order);
    useApp.setState((s) => ({
      content: s.content.map((c) => {
        if (c.buildId !== buildId) return c;
        if (c.kind === "resourcepack") return { ...c, enabled: on.has(packName(c)) };
        if (c.kind === "shader") return { ...c, enabled: !!shader?.active && shader.active === shaderFileName(c) };
        return c;
      }),
    }));
  } catch {
    /* no options.txt yet: leave the scan's values */
  }
}

function busyGame(buildId: string) {
  const s = useSession.getState();
  if (s.phase !== "idle" && s.buildId === buildId) {
    toast({ title: "Change packs after closing the game", body: "Minecraft rewrites its options when it closes.", tone: "warn" });
    return true;
  }
  return false;
}

/** Turn a resource or shader pack on or off. */
export async function togglePack(item: ContentItem) {
  if (busyGame(item.buildId)) return;
  try {
    if (item.kind === "resourcepack") {
      const text = await readOptions(item.buildId);
      const order = enabledPacks(text).filter((p) => p !== packName(item));
      await instanceFiles.write(item.buildId, "options.txt", setPackOrder(text, item.enabled ? order : [packName(item), ...order]));
    } else if (item.kind === "shader") {
      const sh = await shaderState(item.buildId);
      if (!sh) throw new Error("This build has no shader loader (Iris, Oculus or OptiFine).");
      await setActiveShader(item.buildId, sh.kind, sh.file, item.enabled ? null : shaderFileName(item));
    }
    await syncPackState(item.buildId);
  } catch (e) {
    toast({ title: `Couldn't change ${item.name}`, body: errMsg(e), tone: "bad" });
  }
}

/** Move an enabled resource pack up (higher priority) or down. */
export async function movePack(buildId: string, fileName: string, dir: -1 | 1) {
  if (busyGame(buildId)) return;
  try {
    const text = await readOptions(buildId);
    const order = enabledPacks(text);
    const i = order.indexOf(fileName);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    await instanceFiles.write(buildId, "options.txt", setPackOrder(text, order));
    await syncPackState(buildId);
  } catch (e) {
    toast({ title: "Couldn't reorder packs", body: errMsg(e), tone: "bad" });
  }
}
