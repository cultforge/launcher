import { useEffect, useMemo, useState } from "react";
import { parseConfig, type ConfigEntry, type ParsedConfig } from "@/lib/configFormats";
import { loadFile, loadList, useGameSettings } from "@/stores/gameSettings";

/** A settings file for a build: loads it on first use. */
export function useFile(buildId: string, path: string | null) {
  const file = useGameSettings((s) => (path ? s.byBuild[buildId]?.files[path] : undefined));
  const error = useGameSettings((s) => (path ? s.byBuild[buildId]?.errors[path] : undefined));
  const loading = useGameSettings((s) => (path ? !!s.byBuild[buildId]?.loading[path] : false));
  useEffect(() => {
    if (path) void loadFile(buildId, path);
  }, [buildId, path]);
  return { file, error, loading };
}

/** The build's settings file list (loads once). */
export function useFileList(buildId: string) {
  const list = useGameSettings((s) => s.byBuild[buildId]?.list ?? null);
  const error = useGameSettings((s) => s.byBuild[buildId]?.listError);
  useEffect(() => {
    void loadList(buildId);
  }, [buildId]);
  return { list, error };
}

/** Parsed current text and parsed defaults (by id). */
export function useParsed(path: string | null, text: string | undefined, defaultText: string | null | undefined) {
  const parsed = useMemo<ParsedConfig | null>(() => (path && text !== undefined ? parseConfig(path, text) : null), [path, text]);
  const defaults = useMemo(() => {
    if (!path || defaultText === null || defaultText === undefined) return new Map<string, ConfigEntry>();
    return new Map(parseConfig(path, defaultText).entries.map((e) => [e.id, e]));
  }, [path, defaultText]);
  return { parsed, defaults };
}

/** Show long lists a page at a time (pair with <ShowMore />). */
export function useWindow<T>(items: T[], page = 200) {
  const [limit, setLimit] = useState(page);
  return {
    shown: items.length > limit ? items.slice(0, limit) : items,
    left: Math.max(0, items.length - limit),
    next: () => setLimit((l) => l + page),
  };
}
