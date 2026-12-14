// node --test scripts/*.test.mjs (Node 22.18+ loads the .ts directly)
import assert from "node:assert/strict";
import test from "node:test";
import { applyLobbyEvent, channelBadge, isMissingRoute, toLobby } from "../src/lib/guildLobby.ts";

const rec = (id, members, extra = {}) => ({ id, guild_id: "g1", name: id, default: id === "main", channel_id: `ch_${id}`, capacity: 8, members: members.map((u) => ({ user_id: u, name: u, ready: false, online: true })), ...extra });

test("lobby records parse, with viewer flags only when sent", () => {
  const l = toLobby(rec("main", ["a"], { you: { in_lobby: true, can_join: true, can_kick: false, can_start: true, can_manage: false }, target: { name: "Main" }, last_launch: { by: "a", at: "2026-12-16T10:00:00Z", server_id: "gs1", state: "starting" } }));
  assert.equal(l.isDefault, true);
  assert.equal(l.targetName, "Main");
  assert.deepEqual(l.you, { inLobby: true, canJoin: true, canKick: false, canStart: true, canManage: false });
  assert.equal(l.lastLaunch.serverId, "gs1");
  assert.equal(toLobby(rec("x", [])).you, undefined);
  assert.equal(toLobby({}), null);
});

test("frames: join/leave update members, keep viewer rights, re-derive in_lobby; delete removes", () => {
  let list = [toLobby(rec("main", [], { you: { in_lobby: false, can_join: true, can_kick: true } }))];
  list = applyLobbyEvent(list, { guild_id: "g1", event: "join", lobby: rec("main", ["me", "b"]) }, "me");
  assert.deepEqual(list[0].members.map((m) => m.userId), ["me", "b"]);
  assert.equal(list[0].you.inLobby, true);
  assert.equal(list[0].you.canKick, true, "rights survive a frame");
  list = applyLobbyEvent(list, { event: "create", lobby: rec("raid", []) }, "me");
  assert.deepEqual(list.map((l) => l.id), ["main", "raid"], "default first");
  list = applyLobbyEvent(list, { event: "kick", lobby: rec("main", ["b"]) }, "me");
  assert.equal(list[0].you.inLobby, false);
  list = applyLobbyEvent(list, { event: "delete", lobby_id: "raid" }, "me");
  assert.deepEqual(list.map((l) => l.id), ["main"]);
  assert.equal(applyLobbyEvent(list, { event: "join" }, "me"), list, "junk frame changes nothing");
});

test("missing routes vs real errors", () => {
  assert.equal(isMissingRoute(500, "Command list_guild_lobbies not found in module guilds"), true);
  assert.equal(isMissingRoute(404, "Not Found"), true);
  assert.equal(isMissingRoute(404, "Guild not found."), false);
  assert.equal(isMissingRoute(404, "Lobby not found."), false);
  assert.equal(isMissingRoute(403, "Missing permission: lobby.join"), false);
});

test("channel badges: server counts, local arrivals, open channel clears", () => {
  assert.deepEqual(channelBadge({ unread: 4, mentions: 1 }, 2, false), { count: 4, mention: true });
  assert.deepEqual(channelBadge(undefined, 3, false), { count: 3, mention: false });
  assert.deepEqual(channelBadge({ unread: 4, mentions: 1 }, 9, true), { count: 0, mention: false });
});
