/**
 * Every staff change, as a confirm spec with its risk, effects and what to
 * reload afterwards. Pages, the triage inbox, bulk bars and the command bar
 * all ask through these, so one action reads the same everywhere.
 */
import { adminApi } from "@/lib/adminApi";
import { pickAdminString, userDisplayName, userHandle, type Rec } from "@/lib/adminParse";
import { askConfirm, type ConfirmSpec } from "./confirmStore";
import { guildName, inviteCode } from "./feeds";

export const userTarget = (u: Rec) => {
  const h = userHandle(u);
  return h ? `@${h}` : userDisplayName(u);
};

type After = { after?: () => void };

export function banUser(id: string, u: Rec, o: After = {}) {
  const t = userTarget(u);
  askConfirm({
    title: "Ban account",
    target: t,
    targetSub: id,
    risk: "high",
    effects: ["They lose access to CultForge until unbanned.", "Every session they have ends now.", "The reason is written to the audit log."],
    undo: "Undo: Unban from their profile.",
    reason: { label: "Reason (audit log)", placeholder: "e.g. spam in guild chat" },
    confirmLabel: `Ban ${t}`,
    run: (reason) => adminApi.banUser(id, reason ? { reason } : undefined),
    success: "Account banned",
    invalidates: ["users", "auth"],
    ...o,
  });
}

export const SUSPENSIONS = [
  { hours: 24, label: "24 hours" },
  { hours: 24 * 7, label: "7 days" },
  { hours: 24 * 30, label: "30 days" },
];

export function suspendUser(id: string, u: Rec, { hours, label }: (typeof SUSPENSIONS)[number], o: After = {}) {
  const t = userTarget(u);
  askConfirm({
    title: `Suspend for ${label}`,
    target: t,
    targetSub: id,
    risk: "high",
    effects: [`They can't use their account for ${label}. It ends by itself.`, "Every session they have ends now.", "They see the reason when they try to sign in."],
    undo: "Undo: Lift suspension from their profile.",
    reason: { label: "Reason (they see this)", placeholder: "e.g. spam in guild chat" },
    confirmLabel: `Suspend ${t}`,
    run: (reason) => adminApi.suspendUser(id, hours, reason || "Breaking the CultForge rules"),
    success: "Account suspended",
    invalidates: ["users", "auth"],
    ...o,
  });
}

export function unsuspendUser(id: string, u: Rec, o: After = {}) {
  const t = userTarget(u);
  askConfirm({
    title: "Lift suspension",
    target: t,
    targetSub: id,
    risk: "low",
    effects: ["They can sign in again right away."],
    confirmLabel: `Lift suspension of ${t}`,
    run: () => adminApi.unsuspendUser(id),
    success: "Suspension lifted",
    invalidates: ["users"],
    ...o,
  });
}

export function unbanUser(id: string, u: Rec, o: After = {}) {
  const t = userTarget(u);
  askConfirm({
    title: "Unban account",
    target: t,
    targetSub: id,
    risk: "low",
    effects: ["They can sign in again right away.", "Old sessions stay ended."],
    confirmLabel: `Unban ${t}`,
    run: () => adminApi.unbanUser(id),
    success: "Account unbanned",
    invalidates: ["users"],
    ...o,
  });
}

export function signOutEverywhere(id: string, u: Rec, o: After = {}) {
  const t = userTarget(u);
  askConfirm({
    title: "Sign out everywhere",
    target: t,
    targetSub: id,
    risk: "high",
    effects: ["Ends every session on every device.", "They have to sign in again. Their account is untouched."],
    confirmLabel: "Sign out everywhere",
    run: () => adminApi.revokeAllUserSessions(id),
    success: "Sessions revoked",
    invalidates: ["users", "auth"],
    ...o,
  });
}

export function revokeSession(sessionId: string, u: Rec, device: string, o: After = {}) {
  askConfirm({
    title: "Revoke one session",
    target: `${userTarget(u)} · ${device}`,
    targetSub: sessionId,
    risk: "medium",
    effects: ["Signs them out of this one device.", "Other devices keep working."],
    confirmLabel: "Revoke session",
    run: () => adminApi.revokeSession(sessionId),
    success: "Session revoked",
    invalidates: ["users", "auth"],
    ...o,
  });
}

export function setAdmin(id: string, u: Rec, grant: boolean, o: After = {}) {
  const t = userTarget(u);
  const handle = userHandle(u) || id;
  askConfirm({
    title: grant ? "Grant platform admin" : "Revoke platform admin",
    target: t,
    targetSub: id,
    risk: "critical",
    effects: grant
      ? ["Full staff access: this console and every action in it.", "They can grant admin to others."]
      : ["Removes every staff permission at once.", "The last platform admin can't be removed."],
    typeToConfirm: handle,
    confirmLabel: grant ? "Grant admin" : "Revoke admin",
    run: () => adminApi.setUserRoles(id, grant ? { grant_admin: true } : { revoke_admin: true }),
    success: grant ? "Admin granted" : "Admin revoked",
    invalidates: ["users"],
    ...o,
  });
}

export function setQuota(userId: string, label: string, from: number | null, to: number, o: After = {}) {
  askConfirm({
    title: "Set Chloe quota",
    target: label,
    targetSub: userId,
    risk: "low",
    effects: [`Daily Chloe actions go from ${from === null ? "the default" : from.toLocaleString()} to ${to.toLocaleString()}.`, "Applies from the next request."],
    confirmLabel: "Set quota",
    run: () => adminApi.setChloeQuota(userId, { quota: to }),
    success: "Quota updated",
    invalidates: ["quota", "chloe"],
    ...o,
  });
}

/* ------------------------------------------------------------------ guilds */

const FLAG_LABEL: Record<string, string> = { is_listed: "Listed in discovery", is_featured: "Featured", is_verified: "Verified" };

export const flagLabel = (k: string) => {
  const l = FLAG_LABEL[k] ?? k.replace(/^is_/, "").replace(/_/g, " ");
  return l.charAt(0).toUpperCase() + l.slice(1);
};

export function setGuildFlag(id: string, g: Rec, key: string, on: boolean, o: After = {}) {
  askConfirm({
    title: `${on ? "Turn on" : "Turn off"}: ${flagLabel(key)}`,
    target: guildName(g),
    targetSub: id,
    risk: on ? "low" : "medium",
    effects: [`Sets ${key} to ${on} for this guild.`, key === "is_listed" ? (on ? "It shows up in discovery again." : "It disappears from discovery; members and invites keep working.") : "Members see the change on their next refresh."],
    confirmLabel: "Save flag",
    run: () => adminApi.setGuildFlags(id, { [key]: on }),
    success: "Guild flag saved",
    invalidates: ["guilds"],
    ...o,
  });
}

export function unlistGuild(id: string, g: Rec, o: After = {}) {
  const name = guildName(g);
  askConfirm({
    title: "Force-unlist guild",
    target: name,
    targetSub: id,
    risk: "high",
    effects: ["Removes it from discovery right away.", "Members, chat and invites keep working.", "Owners can't relist it themselves."],
    undo: "Undo: turn \"Listed in discovery\" back on.",
    confirmLabel: `Unlist ${name}`,
    run: () => adminApi.unlistGuild(id),
    success: "Guild unlisted",
    invalidates: ["guilds"],
    ...o,
  });
}

export function revokeInvite(r: Rec, o: After = {}) {
  const code = inviteCode(r);
  askConfirm({
    title: "Revoke invite",
    target: code,
    targetSub: pickAdminString(r, ["guild_name", "guild_id"]),
    risk: "medium",
    effects: ["The code stops working immediately.", "People who already joined stay in the guild."],
    confirmLabel: "Revoke invite",
    run: () => adminApi.revokeInvite(code),
    success: "Invite revoked",
    invalidates: ["invites"],
    ...o,
  });
}

export function deleteLimit(r: Rec, o: After = {}) {
  const id = pickAdminString(r, ["id", "key", "name"], "");
  askConfirm({
    title: "Lift throttle",
    target: `${pickAdminString(r, ["scope"], "")} ${pickAdminString(r, ["key", "name", "id"])}`.trim(),
    targetSub: id,
    risk: "medium",
    effects: ["Requests from this key are no longer capped.", "If the abuse continues you'll need a new throttle."],
    confirmLabel: "Lift throttle",
    run: () => adminApi.deleteRateLimit(id),
    success: "Throttle lifted",
    invalidates: ["limits"],
    ...o,
  });
}

/* -------------------------------------------------------------------- bulk */

/** Runs one call per item; reports partial failures by name. */
export async function each<T>(items: T[], name: (t: T) => string, run: (t: T) => Promise<unknown>) {
  const failed: string[] = [];
  for (const t of items) {
    try {
      await run(t);
    } catch (e) {
      failed.push(`${name(t)} (${e instanceof Error ? e.message : "failed"})`);
    }
  }
  if (failed.length) throw new Error(`${items.length - failed.length} of ${items.length} done. Failed: ${failed.join(", ")}`);
}

export const listNames = (names: string[], max = 4) => (names.length <= max ? names.join(", ") : `${names.slice(0, max).join(", ")} and ${names.length - max} more`);

export type { ConfirmSpec };
