import { create } from "zustand";
import { native } from "@/backend/tauri";
import type { Server } from "@/data/types";
import * as mock from "@/data/mock";
import { uid } from "@/lib/rng";
import * as live from "./guildsLive";
import { toast } from "./ui";

interface ServersState {
  servers: Server[];
  toggleFavorite: (id: string) => void;
  add: (input: { name: string; address: string; buildId?: string }) => void;
  remove: (id: string) => void;
  jitter: () => void;
}

export const useServers = create<ServersState>()((set, get) => ({
  servers: native ? [] : mock.servers,

  toggleFavorite: (id) => {
    set((s) => ({ servers: s.servers.map((x) => (x.id === id ? { ...x, favorite: !x.favorite } : x)) }));
    const sv = get().servers.find((x) => x.id === id);
    if (native && sv) live.saveFavorite(id, sv.favorite);
  },

  add: ({ name, address, buildId }) => {
    if (native) return void live.addPersonalServer({ name, address, buildId });
    set((s) => ({
      servers: [
        {
          id: uid("s"), name, address, scope: "personal", region: "Custom", ping: 60, players: 0, max: 20, status: "online", buildId,
          mc: "1.21.4", loader: "vanilla", tags: [], motd: "Added by you", favorite: true, history: Array(24).fill(1), hue: Math.floor(Math.random() * 360),
        },
        ...s.servers,
      ],
    }));
    toast({ title: `Added ${name}`, tone: "ok" });
  },

  remove: (id) => {
    if (native) return live.removeServer(id);
    const before = get().servers;
    const sv = before.find((x) => x.id === id);
    set((s) => ({ servers: s.servers.filter((x) => x.id !== id) }));
    if (sv) toast({ title: `Removed ${sv.name}`, action: { label: "Undo", run: () => set({ servers: before }) } });
  },

  jitter: () =>
    native ||
    set((s) => ({
      servers: s.servers.map((x) => {
        if (x.status === "offline") return x;
        const players = Math.max(0, Math.min(x.max, x.players + Math.round((Math.random() - 0.5) * Math.max(2, x.max * 0.02))));
        return {
          ...x,
          status: x.status === "starting" && Math.random() > 0.6 ? "online" : x.status,
          ping: Math.max(1, Math.round(x.ping + (Math.random() - 0.5) * 6)),
          players,
          history: [...x.history.slice(1), Math.max(1, players)],
        };
      }),
    })),
}));
