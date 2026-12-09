/** Labels, tones and plain-language help for each LAN lobby peer state. */
import type { ComponentProps } from "react";
import type { PeerState } from "@/backend/lobby";
import type { Chip } from "@/components/ui/kit";

export type Tone = NonNullable<ComponentProps<typeof Chip>["tone"]>;

export const PEER_STATE: Record<PeerState, { label: string; tone: Tone; what: string; tip?: string }> = {
  online: { label: "Online", tone: "ok", what: "You hear each other. Anything they host is one click away." },
  quiet: {
    label: "Quiet",
    tone: "neutral",
    what: "Their launcher stopped broadcasting a moment ago. CultForge sent a single ping to check; it may be closing, asleep or switching networks.",
  },
  "one-way": {
    label: "Can't hear you",
    tone: "warn",
    what: "You can see them, but their launcher isn't receiving yours.",
    tip: "Allow CultForge on Private networks in the firewall (yours and theirs), switch off VPNs, or both join Tailscale.",
  },
  unreachable: {
    label: "Unreachable",
    tone: "bad",
    what: "No broadcasts and no answer to a ping.",
    tip: "Check you're on the same Wi-Fi (not a guest network), allow CultForge through the firewall, or use Tailscale.",
  },
};
