/**
 * Files CultForge hosts (storage-cultforge.github.io): mods, shaders, packs and
 * config, per guild or for the whole platform. The server names them by hash,
 * keeps the index and decides who may change what.
 */
import * as sc from "@/backend/sidecar";
import { adminApi } from "@/lib/adminApi";

export const STORAGE_KINDS = {
  mods: { label: "Mods", one: "Mod", accept: ".jar" },
  shaders: { label: "Shaders", one: "Shader pack", accept: ".zip" },
  resourcepacks: { label: "Resource packs", one: "Resource pack", accept: ".zip" },
  datapacks: { label: "Data packs", one: "Data pack", accept: ".zip" },
  config: { label: "Config", one: "Config", accept: ".txt,.json,.json5,.toml,.cfg,.properties,.yml,.yaml,.ini,.conf,.zip" },
} as const;
export type StorageKind = keyof typeof STORAGE_KINDS;
export const CONFIG_TYPES = { mod: "Mod settings", minecraft: "Minecraft options", shader: "Shader settings" } as const;
export type ConfigType = keyof typeof CONFIG_TYPES;
export const MAX_FILE = 50 * 1024 * 1024;

export interface StorageFile {
  id: string;
  kind: StorageKind;
  name: string;
  fileName: string;
  configType: string;
  size: number;
  sha256: string;
  sha512: string;
  /** Set when it came from the Creator Studio: managed in the store review. */
  itemId: string;
  /** pending | hosting | listed | failed | rejected */
  status: string;
  error: string;
  url: string;
  guildName: string;
  uploader: string;
  createdAt: string;
}

export interface StorageList {
  files: StorageFile[];
  used: number;
  /** Null for the platform: no quota. */
  quota: number | null;
  canManage: boolean;
}

export interface StorageApi {
  key: string;
  list: (kind: StorageKind) => Promise<StorageList>;
  upload: (file: File, q: { kind: StorageKind; name: string; configType?: ConfigType; replaces?: string }) => Promise<unknown>;
  rename: (id: string, name: string) => Promise<unknown>;
  remove: (id: string) => Promise<unknown>;
  decide?: (id: string, action: "approve" | "reject" | "retry", reason?: string) => Promise<unknown>;
  /** Open a file that isn't published yet. */
  file?: (id: string) => Promise<unknown>;
}

const isKind = (k: string): k is StorageKind => k in STORAGE_KINDS;

export function toStorageList(raw: unknown, platform = false): StorageList {
  const o = sc.objOf(raw, ["data"]);
  const files = (Array.isArray(o.files) ? (o.files as Record<string, unknown>[]) : []).flatMap((f): StorageFile[] => {
    const kind = sc.str(f, "kind");
    if (!isKind(kind)) return [];
    return [
      {
        id: sc.str(f, "id"),
        kind,
        name: sc.str(f, "name") || sc.str(f, "file_name"),
        fileName: sc.str(f, "file_name"),
        configType: sc.str(f, "config_type"),
        size: Number(f.size) || 0,
        sha256: sc.str(f, "sha256"),
        sha512: sc.str(f, "sha512"),
        itemId: sc.str(f, "item_id"),
        status: sc.str(f, "status"),
        error: sc.str(f, "error"),
        url: sc.str(f, "url"),
        guildName: sc.str(f, "guild_name"),
        uploader: sc.str(f, "uploader_handle"),
        createdAt: sc.str(f, "created_at"),
      },
    ];
  });
  return { files, used: Number(o.used) || 0, quota: platform ? null : Number(o.quota) || 0, canManage: platform || o.can_manage === true };
}

const query = (file: File, q: Parameters<StorageApi["upload"]>[1]) => ({
  kind: q.kind,
  name: q.name,
  file_name: file.name,
  ...(q.kind === "config" && q.configType ? { config_type: q.configType } : {}),
  ...(q.replaces ? { replaces: q.replaces } : {}),
});

export const guildStorage = (guildId: string): StorageApi => ({
  key: guildId,
  list: async (kind) => toStorageList(await sc.send("api", "list_guild_storage", { guild_id: guildId, kind })),
  upload: (file, q) => sc.upload("/storage/upload", file, { ...query(file, q), guild_id: guildId }),
  rename: (id, name) => sc.mutate("api", "rename_guild_storage", { guild_id: guildId, file_id: id, name }, "PATCH"),
  remove: (id) => sc.mutate("api", "delete_guild_storage", { guild_id: guildId, file_id: id }, "DELETE"),
});

export const platformStorage: StorageApi = {
  key: "platform",
  // shortcut: shows the newest 200 files per kind; page through them when a kind holds more.
  list: async (kind) => toStorageList(await adminApi.listStorage({ kind, limit: 200 }), true),
  upload: (file, q) => sc.upload("/storage/upload", file, query(file, q)),
  rename: adminApi.renameStorage,
  remove: adminApi.deleteStorage,
  decide: adminApi.decideStorage,
  file: adminApi.storageFile,
};
