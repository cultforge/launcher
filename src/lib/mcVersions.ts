/**
 * Minecraft and mod loader versions for the New build dialog. Desktop asks
 * the Rust backend: `list_mojang_versions` (Mojang's version manifest) and
 * `list_loader_versions` (Fabric/Quilt meta, Forge and NeoForge maven). The
 * browser preview uses the sample lists.
 */
import { useCallback, useEffect, useState } from "react";
import { javaForMc, nb, type LoaderVersion } from "@/backend/native";
import { call, native } from "@/backend/tauri";
import { javaFor as sampleJava, loaderVersions as sampleLoader, MC_RELEASES, MC_SNAPSHOTS } from "@/data/mock";
import type { Loader } from "@/data/types";

interface MojangVersion {
  id: string;
  type: string;
  releaseTime: string;
  latestRelease: boolean;
  latestSnapshot: boolean;
}

export interface McVersions {
  releases: string[];
  snapshots: string[];
  status: "loading" | "ready" | "error";
  error?: string;
  retry: () => void;
}

type Lists = { releases: string[]; snapshots: string[] };
let manifest: Promise<Lists> | null = null;
let manifestValue: Lists | null = null;

function loadManifest(): Promise<Lists> {
  manifest ??= call<MojangVersion[]>("list_mojang_versions")
    .then((list) => {
      // The manifest is newest first; keep the recent snapshots only.
      const v = { releases: list.filter((x) => x.type === "release").map((x) => x.id), snapshots: list.filter((x) => x.type === "snapshot").map((x) => x.id).slice(0, 24) };
      manifestValue = v;
      return v;
    })
    .catch((e) => {
      manifest = null;
      throw e;
    });
  return manifest;
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function useMcVersions(): McVersions {
  const [state, setState] = useState<Omit<McVersions, "retry">>(() =>
    !native ? { releases: MC_RELEASES, snapshots: MC_SNAPSHOTS, status: "ready" } : manifestValue ? { ...manifestValue, status: "ready" } : { releases: [], snapshots: [], status: "loading" },
  );
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!native) return;
    let live = true;
    loadManifest()
      .then((v) => live && setState({ ...v, status: "ready" }))
      .catch((e) => live && setState({ releases: [], snapshots: [], status: "error", error: errMsg(e) }));
    return () => {
      live = false;
    };
  }, [attempt]);
  const retry = useCallback(() => {
    setState((s) => ({ ...s, status: "loading" }));
    setAttempt((n) => n + 1);
  }, []);
  return { ...state, retry };
}

export interface LoaderChoice {
  status: "idle" | "loading" | "ready" | "error";
  /** The version a new build gets: recommended, else latest, else stable, else newest. */
  pick?: string;
  count: number;
  error?: string;
}

const loaderCache = new Map<string, Promise<LoaderVersion[]>>();

const choose = (list: LoaderVersion[]) => (list.find((v) => v.recommended) ?? list.find((v) => v.latest) ?? list.find((v) => v.stable) ?? list[0])?.version;

export function useLoaderVersion(loader: Loader, mc: string): LoaderChoice {
  const [state, setState] = useState<LoaderChoice>({ status: "idle", count: 0 });
  useEffect(() => {
    if (loader === "vanilla" || !mc) {
      setState({ status: "ready", pick: loader === "vanilla" ? mc : undefined, count: 0 });
      return;
    }
    if (!native) {
      setState({ status: "ready", pick: sampleLoader(loader, mc).recommended, count: 1 });
      return;
    }
    const key = `${loader}:${mc}`;
    let p = loaderCache.get(key);
    if (!p) {
      p = nb.listLoaderVersions(loader, mc);
      loaderCache.set(key, p);
      p.catch(() => loaderCache.delete(key));
    }
    let live = true;
    setState({ status: "loading", count: 0 });
    p.then((list) => live && setState({ status: "ready", pick: choose(list), count: list.length })).catch((e) => live && setState({ status: "error", count: 0, error: errMsg(e) }));
    return () => {
      live = false;
    };
  }, [loader, mc]);
  return state;
}

/** Java major a version needs (snapshots use the newest). */
export function javaFor(mc: string): number {
  if (!native) return sampleJava(mc);
  if (!/^\d+\.\d+/.test(mc)) return 21;
  return javaForMc(mc);
}
