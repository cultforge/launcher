// node --test scripts/*.test.mjs: guildmates' activity for the Space.
import assert from "node:assert/strict";
import test from "node:test";
import { guildmates } from "../src/lib/guildmates.ts";

const m = (guildId, userId, name = userId) => ({ guildId, userId, name, hue: 1 });
const base = {
  meId: "me",
  guilds: [
    { id: "gA", name: "Alpha" },
    { id: "gB", name: "Beta" },
  ],
  members: [m("gA", "me"), m("gB", "me"), m("gA", "ann"), m("gB", "ann"), m("gA", "bob"), m("gB", "cid"), m("gC", "dee")],
  live: [],
  lobbies: {},
  servers: { s1: { name: "Survival", build: "Iron & Steam 1.4.0" }, s2: { name: "Beta SMP" } },
  online: new Set(),
};

test("playing beats lobby beats online; shared guilds listed", () => {
  const out = guildmates({
    ...base,
    live: [{ guildId: "gA", serverId: "s1", at: 5, players: [{ userId: "bob", dimension: "the_nether" }, { userId: "me" }] }],
    lobbies: { gB: [{ name: "Raid night", members: [{ userId: "cid", ready: true, online: true, joinedAt: 3 }, { userId: "bob", ready: false, online: true, joinedAt: 2 }] }] },
    online: new Set(["ann", "bob"]),
  });
  assert.deepEqual(
    out.map((x) => [x.userId, x.status, x.where]),
    [
      ["bob", "playing", "Survival"],
      ["cid", "lobby", "Raid night"],
      ["ann", "online", undefined],
    ],
  );
  assert.equal(out[0].build, "Iron & Steam 1.4.0");
  assert.equal(out[1].ready, true);
  assert.deepEqual(out[2].guilds, ["Alpha", "Beta"]);
  assert.ok(!out.some((x) => x.userId === "me"), "never yourself");
});

test("only guildmates, and only activity from a guild you share with them", () => {
  const out = guildmates({
    ...base,
    // cid shares only Beta with me: their play on Alpha's server isn't theirs to show here.
    live: [{ guildId: "gA", serverId: "s1", at: 1, players: [{ userId: "cid" }, { userId: "stranger" }, { userId: "dee" }] }],
    lobbies: { gB: [{ name: "Lobby", members: [{ userId: "stranger", ready: false, online: true, joinedAt: 1 }] }] },
    online: new Set(["dee", "stranger"]),
  });
  assert.deepEqual(out, []);
});

test("offline lobby seats don't count", () => {
  const out = guildmates({ ...base, lobbies: { gA: [{ name: "Lobby", members: [{ userId: "bob", ready: false, online: false, joinedAt: 1 }] }] } });
  assert.deepEqual(out, []);
});
