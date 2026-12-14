import { create } from "zustand";
import type { Server } from "@/data/types";
import * as live from "./guildsLive";

interface ServersState {
  servers: Server[];
  toggleFavorite: (id: string) => void;
  add: (input: { name: string; address: string; buildId?: string }) => void;
  remove: (id: string) => void;
}

/** Guild + personal servers from the account (guildsLive); the browser preview has none. */
export const useServers = create<ServersState>()((set, get) => ({
  servers: [],

  toggleFavorite: (id) => {
    set((s) => ({ servers: s.servers.map((x) => (x.id === id ? { ...x, favorite: !x.favorite } : x)) }));
    const sv = get().servers.find((x) => x.id === id);
    if (sv) live.saveFavorite(id, sv.favorite);
  },

  add: ({ name, address, buildId }) => void live.addPersonalServer({ name, address, buildId }),
  remove: (id) => live.removeServer(id),
}));
