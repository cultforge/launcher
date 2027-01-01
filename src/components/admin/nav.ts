/** Console navigation, grouped by the job you're doing rather than by endpoint. */
import type { ComponentType } from "react";
import { Activity, Bot, Castle, Coins, FileChartColumn, FolderOpen, HeartPulse, Inbox, KeyRound, LayoutDashboard, Megaphone, ShieldUser, Ticket, Timer, Users, Wrench } from "lucide-react";
import type { AdminSection } from "@/stores/admin";

export type NavIcon = ComponentType<{ className?: string }>;

export interface NavItem {
  id: AdminSection;
  label: string;
  Icon: NavIcon;
  /** Second key of the "g then …" chord. */
  key: string;
  hint: string;
}

export const ADMIN_NAV: { group: string; items: NavItem[] }[] = [
  {
    group: "Monitor",
    items: [
      { id: "home", label: "Command center", Icon: LayoutDashboard, key: "h", hint: "Platform at a glance" },
      { id: "health", label: "Health", Icon: HeartPulse, key: "s", hint: "Traffic, latency and services" },
      { id: "audit", label: "Activity", Icon: Activity, key: "a", hint: "Every staff action" },
    ],
  },
  {
    group: "Moderate",
    items: [
      { id: "inbox", label: "Triage", Icon: Inbox, key: "t", hint: "Things that need a decision" },
      { id: "users", label: "People", Icon: Users, key: "p", hint: "Accounts, bans, roles, sessions" },
      { id: "limits", label: "Throttles", Icon: Timer, key: "l", hint: "Rate limits on users, IPs, paths" },
    ],
  },
  {
    group: "Community",
    items: [
      { id: "guilds", label: "Guilds", Icon: Castle, key: "g", hint: "Discovery, flags, reports" },
      { id: "invites", label: "Invites", Icon: Ticket, key: "i", hint: "Every guild invite code" },
      { id: "comms", label: "Broadcasts", Icon: Megaphone, key: "b", hint: "Notifications and email" },
    ],
  },
  {
    group: "Platform",
    items: [
      { id: "auth", label: "Sign-in", Icon: KeyRound, key: "n", hint: "Sign-ins, providers, sessions" },
      { id: "chloe", label: "Chloe", Icon: Bot, key: "c", hint: "Assistant usage and quotas" },
      { id: "hotfixes", label: "Hotfix notices", Icon: Wrench, key: "f", hint: "Notices players see in the launcher" },
      { id: "cultstore", label: "CultStore", Icon: Coins, key: "m", hint: "CultToken limits per server and player" },
      { id: "storage", label: "Storage", Icon: FolderOpen, key: "o", hint: "Mods, packs and config CultForge hosts" },
      { id: "reports", label: "Reports", Icon: FileChartColumn, key: "r", hint: "Run and read platform reports" },
    ],
  },
  { group: "You", items: [{ id: "session", label: "Access", Icon: ShieldUser, key: "x", hint: "Your step-up and the staff catalog" }] },
];

export const NAV_ITEMS: NavItem[] = ADMIN_NAV.flatMap((g) => g.items);
export const NAV_BY_ID = Object.fromEntries(NAV_ITEMS.map((i) => [i.id, i])) as Record<AdminSection, NavItem>;
export const GROUP_OF = Object.fromEntries(ADMIN_NAV.flatMap((g) => g.items.map((i) => [i.id, g.group]))) as Record<AdminSection, string>;
