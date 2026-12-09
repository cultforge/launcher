import type { NoticeCta, Server } from "@/data/types";
import { useApp } from "@/stores/app";
import { useGuilds } from "@/stores/guilds";
import { go } from "@/stores/nav";
import { useServers } from "@/stores/servers";
import { launch } from "@/stores/session";
import { useSocial } from "@/stores/social";
import { toast, useUi } from "@/stores/ui";

/** Join a server: launch the matching build, or offer to get it. */
export function playServer(server: Server) {
  if (server.status === "offline") {
    toast({ title: `${server.name} is offline`, tone: "warn" });
    return;
  }
  const build = useApp.getState().builds.find((b) => b.id === server.buildId);
  if (build) {
    launch(build.id, server.name, server.address);
    return;
  }
  const release = useGuilds.getState().releases.find((r) => r.id === server.releaseId);
  if (release) {
    toast({
      title: `You need ${release.name} to join`,
      body: `${release.name} ${release.version} · Minecraft ${release.mc}`,
      action: {
        label: "Get it",
        run: () => {
          const id = useGuilds.getState().installRelease(release.id);
          if (id) go({ to: "build", id });
        },
      },
    });
    return;
  }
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
