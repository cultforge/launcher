/**
 * What the signed-in user may do in each of their guilds, read from the guild
 * manifest's `viewer` block (`is_owner`, `permissions`). CultAgent controls
 * and guild party lobbies are shown only when these allow it; the server
 * enforces the same rules.
 */
import { create } from "zustand";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import { strings, text } from "@/lib/apiRows";
import { onSession } from "./account";
import { useGuilds } from "./guilds";
import { useSocial } from "./social";

export interface GuildAccess {
  owner: boolean;
  /** Lower-case permission ids, e.g. agent.view, lobby.create. */
  perms: string[];
}

interface GuildAccessState {
  access: Record<string, GuildAccess>;
  /** Guild ids the map was built for (joined), to know when to reload. */
  forGuilds: string;
}

const PREVIEW: Record<string, GuildAccess> = {
  "g-ash": { owner: false, perms: ["agent.view", "agent.manage", "agent.command", "agent.console", "lobby.create", "lobby.invite"] },
  "g-tide": { owner: false, perms: ["lobby.create"] },
};

export const useGuildAccess = create<GuildAccessState>()(() => ({ access: native ? {} : PREVIEW, forGuilds: "" }));

/** Owner, or the permission itself (the guild owner holds every permission). */
export function can(access: Record<string, GuildAccess>, guildId: string | undefined, perm: string): boolean {
  if (!guildId) return false;
  const a = access[guildId];
  return !!a && (a.owner || a.perms.includes(perm));
}

let pending: Promise<Record<string, GuildAccess>> | null = null;

/** Read each guild's manifest viewer block. Reuses the last result while the guild list is unchanged. */
export function loadGuildAccess(force = false): Promise<Record<string, GuildAccess>> {
  if (!native) return Promise.resolve(useGuildAccess.getState().access);
  const guilds = useGuilds.getState().guilds;
  const key = guilds.map((g) => g.id).sort().join(",");
  if (!force && key === useGuildAccess.getState().forGuilds) return Promise.resolve(useGuildAccess.getState().access);
  pending ??= (async () => {
    const me = useSocial.getState().me.id;
    const out: Record<string, GuildAccess> = {};
    await Promise.all(
      guilds.map(async (g) => {
        const raw = await sc.send("guilds", "get_guild_manifest", { guild_id: g.id }).catch(() => null);
        if (!raw) return;
        const manifest = sc.objOf(raw, ["manifest", "data"]);
        const viewer = sc.objOf(manifest.viewer ?? {}, []);
        const info = sc.objOf(manifest.guild ?? {}, []);
        out[g.id] = {
          owner: viewer.is_owner === true || (!!me && text(info, "owner_id") === me),
          perms: strings(viewer.permissions).map((p) => p.toLowerCase()),
        };
      }),
    );
    useGuildAccess.setState({ access: out, forGuilds: key });
    return out;
  })().finally(() => {
    pending = null;
  });
  return pending;
}

if (native) onSession({ signedIn: () => useGuildAccess.setState({ forGuilds: "" }), signedOut: () => useGuildAccess.setState({ access: {}, forGuilds: "" }) });
