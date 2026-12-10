import { native } from "@/backend/tauri";
import type { NoticeCta, Server } from "@/data/types";
import { useApp } from "@/stores/app";
import { useGuilds } from "@/stores/guilds";
import { joinGuildServer } from "@/stores/guildsManage";
import { go } from "@/stores/nav";
import { useServers } from "@/stores/servers";
import { launch } from "@/stores/session";
import { useSocial } from "@/stores/social";
import { toast, useUi } from "@/stores/ui";

function offerRelease(server: Server, title?: string, body?: string): boolean {
  const release = useGuilds.getState().releases.find((r) => r.id === server.releaseId);
  if (!release) return false;
  toast({
    title: title ?? `You need ${release.name} to join`,
    body: body ?? `${release.name} ${release.version} · Minecraft ${release.mc}`,
    tone: title ? "warn" : undefined,
    action: {
      label: useApp.getState().builds.some((b) => b.id === server.buildId) ? "Update" : "Get it",
      run: () => {
        const id = useGuilds.getState().installRelease(release.id);
        if (id) go({ to: "build", id });
      },
    },
  });
  return true;
}

/**
 * Join a server: launch the matching build, or offer to get it. Guild servers
 * on desktop ask the guild first (`POST .../servers/{sid}/join`): the server
 * checks the build and mods and answers with the address to use, which
 * prefers the CultAgent tunnel when there is one. Only when CultForge can't
 * be reached does the launcher fall back to the address it already knows.
 */
export function playServer(server: Server) {
  if (server.status === "offline") {
    toast({ title: `${server.name} is offline`, tone: "warn" });
    return;
  }
  const build = useApp.getState().builds.find((b) => b.id === server.buildId);
  if (build && native && server.scope === "guild" && server.guildId) {
    void joinGuildServer(server).then((r) => {
      if (r.ok) launch(build.id, server.name, r.address);
      else if (r.offline) launch(build.id, server.name, server.address);
      else if (!offerRelease(server, `Can't join ${server.name} yet`, r.message)) toast({ title: `Can't join ${server.name}`, body: r.message, tone: "warn" });
    });
    return;
  }
  if (build) {
    launch(build.id, server.name, server.address);
    return;
  }
  if (offerRelease(server)) return;
  toast({ title: "No matching build", body: `This server runs Minecraft ${server.mc}. Create a build for it first.`, tone: "warn" });
}

export function joinFriend(friendId: string) {
  const f = useSocial.getState().friends.find((x) => x.id === friendId);
  const server = useServers.getState().servers.find((s) => s.id === f?.activity?.serverId);
  if (!f || !server) {
    toast({ title: `${f?.name ?? "They"} isn't on a server you can join`, tone: "warn" });
    return;
  }
  playServer(server);
}

export function runNoticeCta(cta: NoticeCta) {
  const ui = useUi.getState();
  switch (cta.action) {
    case "open-guilds":
      ui.closePanel();
      go({ to: "guilds" });
      break;
    case "open-build":
      ui.closePanel();
      if (cta.target) go({ to: "build", id: cta.target });
      break;
    case "join-friend":
      ui.closePanel();
      if (cta.target) joinFriend(cta.target);
      break;
    case "review-updates":
      ui.closePanel();
      if (cta.target) go({ to: "build", id: cta.target, tab: "content", filter: "updates" });
      break;
    case "open-activity":
      ui.openPanel("activity");
      break;
  }
}

export function copy(text: string, label = "Copied to clipboard") {
  void navigator.clipboard?.writeText(text).catch(() => undefined);
  toast({ title: label, body: text.length < 60 ? text : undefined });
}
