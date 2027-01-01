/**
 * The staff route map (v2 `AdminClient`). Every call goes through the
 * helper's catalog proxy via `adminGet` / `adminMutate`, which handle the
 * capability (mutations refuse without a step-up; 401/403 drops it).
 */
import { adminGet, adminMutate } from "@/stores/admin";
import { fillAdminPath as fill, type QueryInput, type Rec } from "./adminParse";

export const adminApi = {
  metricsLive: () => adminGet("/v1/admin/metrics/live"),
  metricsServices: () => adminGet("/v1/admin/metrics/services"),

  listUsers: (q?: QueryInput) => adminGet("/v1/admin/users", q),
  getUser: (id: string) => adminGet(fill("/v1/admin/users/{id}", { id })),
  suspendUser: (id: string, hours: number, reason: string) => adminMutate("POST", fill("/v1/admin/users/{id}/suspend", { id }), { hours, reason }),
  unsuspendUser: (id: string) => adminMutate("POST", fill("/v1/admin/users/{id}/unsuspend", { id })),
  listStorage: (q?: QueryInput) => adminGet("/v1/admin/storage", q),
  renameStorage: (id: string, name: string) => adminMutate("PATCH", fill("/v1/admin/storage/{id}", { id }), { name }),
  deleteStorage: (id: string) => adminMutate("DELETE", fill("/v1/admin/storage/{id}", { id })),
  decideStorage: (id: string, action: "approve" | "reject" | "retry", reason?: string) => adminMutate("POST", fill(`/v1/admin/storage/{id}/${action}`, { id }), reason ? { reason } : undefined),
  storageFile: (id: string) => adminGet(fill("/v1/admin/storage/{id}/file", { id })),
  banUser: (id: string, body?: Rec) => adminMutate("POST", fill("/v1/admin/users/{id}/ban", { id }), body),
  unbanUser: (id: string) => adminMutate("POST", fill("/v1/admin/users/{id}/unban", { id })),
  setUserRoles: (id: string, body: { grant_admin?: boolean; revoke_admin?: boolean }) => adminMutate("PUT", fill("/v1/admin/users/{id}/roles", { id }), body),
  listUserSessions: (id: string) => adminGet(fill("/v1/admin/users/{id}/sessions", { id })),
  revokeAllUserSessions: (id: string) => adminMutate("POST", fill("/v1/admin/users/{id}/sessions/revoke-all", { id })),
  revokeSession: (sessionId: string) => adminMutate("POST", fill("/v1/admin/sessions/{session_id}/revoke", { session_id: sessionId })),

  listAudit: (q?: QueryInput) => adminGet("/v1/admin/audit", q),

  listNotificationsRecent: () => adminGet("/v1/admin/notifications/recent"),
  sendNotification: (body: Rec) => adminMutate("POST", "/v1/admin/notifications", body),
  sendMail: (body: Rec) => adminMutate("POST", "/v1/admin/mail", body),

  listRateLimits: () => adminGet("/v1/admin/rate-limits"),
  createRateLimit: (body: Rec) => adminMutate("POST", "/v1/admin/rate-limits", body),
  deleteRateLimit: (id: string) => adminMutate("DELETE", fill("/v1/admin/rate-limits/{id}", { id })),

  listReports: () => adminGet("/v1/admin/reports"),
  getReport: (id: string) => adminGet(fill("/v1/admin/reports/{id}", { id })),
  runReport: (body: Rec) => adminMutate("POST", "/v1/admin/reports/run", body),

  chloeOverview: () => adminGet("/v1/admin/chloe/overview"),
  getChloeQuota: (userId: string) => adminGet(fill("/v1/admin/chloe/quota/{user_id}", { user_id: userId })),
  setChloeQuota: (userId: string, body: Rec) => adminMutate("PUT", fill("/v1/admin/chloe/quota/{user_id}", { user_id: userId }), body),
  expireChloeAction: (id: string) => adminMutate("POST", fill("/v1/admin/chloe/actions/{id}/expire", { id })),

  listUpdates: () => adminGet("/v1/admin/updates"),
  createUpdate: (body: Rec) => adminMutate("POST", "/v1/admin/updates", body),

  authOverview: () => adminGet("/v1/admin/auth/overview"),
  revokeUserAuthSessions: (userId: string) => adminMutate("POST", "/v1/admin/auth/sessions/revoke-user", { user_id: userId }),

  cultStore: () => adminGet("/v1/admin/cultstore"),
  /** `id` is "default" or a guild server id. */
  setCultStoreLimits: (id: string, body: Rec) => adminMutate("PUT", fill("/v1/admin/cultstore/limits/{id}", { id }), body),
  resetCultStoreLimits: (id: string) => adminMutate("DELETE", fill("/v1/admin/cultstore/limits/{id}", { id })),

  storeReview: () => adminGet("/v1/admin/store/review"),
  storeReports: () => adminGet("/v1/admin/store/reports"),
  decideStoreItem: (id: string, action: "approve" | "reject" | "remove", reason: string) => adminMutate("POST", fill(`/v1/admin/store/items/{id}/${action}`, { id }), { reason }),
  sanctionCreator: (userId: string, body: Rec) => adminMutate("POST", fill("/v1/admin/creators/{user_id}/sanction", { user_id: userId }), body),
  storeFile: (id: string) => adminGet(fill("/v1/admin/store/items/{id}/file", { id })),
  dismissStoreReports: (itemId: string) => adminMutate("POST", fill("/v1/admin/store/reports/{item_id}/dismiss", { item_id: itemId })),
  heldVouchers: () => adminGet("/v1/admin/store/vouchers"),
  decideVoucher: (id: string, action: "approve" | "reject") => adminMutate("POST", fill(`/v1/admin/store/vouchers/{id}/${action}`, { id })),
  clearServerFlag: (id: string) => adminMutate("DELETE", fill("/v1/admin/store/servers/{id}/flag", { id })),
  allowedMods: () => adminGet("/v1/admin/store/allowed-mods"),
  allowMod: (body: Rec) => adminMutate("POST", "/v1/admin/store/allowed-mods", body),
  disallowMod: (id: string) => adminMutate("DELETE", fill("/v1/admin/store/allowed-mods/{mod_id}", { mod_id: id })),

  listInvites: (q?: QueryInput) => adminGet("/v1/admin/invites", q),
  revokeInvite: (code: string) => adminMutate("POST", fill("/v1/admin/invites/{code}/revoke", { code })),

  listGuilds: (q?: QueryInput) => adminGet("/v1/admin/guilds", q),
  getGuild: (id: string) => adminGet(fill("/v1/admin/guilds/{id}", { id })),
  unlistGuild: (id: string) => adminMutate("POST", fill("/v1/admin/guilds/{id}/unlist", { id })),
  setGuildFlags: (id: string, body: Rec) => adminMutate("POST", fill("/v1/admin/guilds/{id}/flags", { id }), body),
};
