// node --test scripts/*.test.mjs (Node 22.18+ loads the .ts directly)
import assert from "node:assert/strict";
import test from "node:test";
import { blankForm, docToForm, editableDoc, formProblems, formToDoc, phaseOf, toMine, toProgressRows } from "../src/lib/guildMissions.ts";

const DOC = {
  title: "Miner",
  description: "",
  assignment: { mode: "auto" },
  window: { duration: "48h" },
  objectives: [
    { event: "block_broken", match: { block: "minecraft:iron_ore" }, count: 3 },
    { event: "level_changed", level_gte: 10 },
  ],
  rewards: [{ give_items: { items: [{ item: "minecraft:iron_ingot", count: 4 }] } }, { add_xp: { levels: 2 } }],
  guild_server_ids: ["gs_A"],
  meta: {},
};

test("/missions/mine parses, progress null when the member has none", () => {
  const d = toMine({
    status: true,
    data: {
      linked: true,
      missions: [
        {
          id: "m1",
          title: "Miner",
          objectives: DOC.objectives,
          rewards: DOC.rewards,
          target: 4,
          revision: 2,
          published_at: "2026-12-16T10:00:00",
          progress: { current: 3, target: 3, state: "completed", reward_status: "delivered", guild_server_id: "gs_B", server_name: "Creative", servers: 2, completed_at: "2026-12-16T11:00:00+00:00" },
        },
        { id: "m2", progress: null },
      ],
    },
  });
  assert.equal(d.linked, true);
  assert.equal(d.missions[0].progress.serverName, "Creative");
  assert.equal(d.missions[0].progress.servers, 2);
  assert.equal(d.missions[0].publishedAt, Date.parse("2026-12-16T10:00:00Z"), "naive API times are UTC");
  assert.equal(d.missions[1].progress, null);
  assert.equal(d.missions[1].title, "Untitled mission");
  assert.deepEqual(toMine({}).missions, []);
});

test("phase: not started, active ratio, reward pending, rewarded, no-reward completion", () => {
  assert.deepEqual(phaseOf(null, 5), { label: "Not started", tone: "neutral", ratio: 0 });
  assert.equal(phaseOf({ current: 2, target: 4, state: "active" }).ratio, 0.5);
  assert.equal(phaseOf({ current: 2, target: 0, state: "active" }, 8).ratio, 0.25, "falls back to the mission target");
  assert.equal(phaseOf({ current: 9, target: 4, state: "active" }).ratio, 1, "capped");
  assert.equal(phaseOf({ current: 4, target: 4, state: "completed", rewardStatus: "pending" }).label, "Reward pending");
  assert.equal(phaseOf({ current: 4, target: 4, state: "completed", rewardStatus: "delivered" }).label, "Rewarded");
  assert.equal(phaseOf({ current: 4, target: 4, state: "completed", rewardStatus: "pending" }, 4, false).label, "Completed");
  assert.equal(phaseOf({ current: 0, target: 4, state: "expired" }).label, "Expired");
});

test("progress rows: players only, keyed per server", () => {
  const rows = toProgressRows({
    data: [
      { kind: "progress", guild_server_id: "gs_A", player_uuid: "u1", player_name: "Steve", state: "active", data: { current: 1, target: 3 }, reported_at: "2026-12-16T10:00:00" },
      { kind: "status", guild_server_id: "gs_A", player_uuid: null, state: "pending_owner_approval" },
    ],
  });
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].key, rows[0].player, rows[0].current, rows[0].target], ["gs_A|u1", "Steve", 1, 3]);
});

test("form round-trips a document it can hold, and refuses one it can't", () => {
  const f = docToForm(DOC);
  assert.ok(f);
  assert.equal(f.objectives[1].value, "10");
  const { meta: _meta, ...rest } = DOC;
  assert.deepEqual(formToDoc(f), rest);
  assert.equal(docToForm({ ...DOC, objectives: [{ event: "item_collected", match: { tag: "#forge:cobblestone" }, count: 5 }] }), null, "tag match");
  assert.equal(
    docToForm({
      ...DOC,
      rewards: [
        {
          give_items: {
            items: [
              { item: "a", count: 1 },
              { item: "b", count: 1 },
            ],
          },
        },
      ],
    }),
    null,
    "two items",
  );
  assert.equal(docToForm({ ...DOC, meta: { x: 1 } }), null, "meta");
  assert.equal(docToForm({ ...DOC, rewards: [{ run_command: { command: "say hi" } }] }), null);
  const players = docToForm({ ...DOC, assignment: { mode: "players", players: ["a", "b"] } });
  assert.deepEqual(formToDoc(players).assignment, { mode: "players", players: ["a", "b"] });
});

test("editable doc drops server-added keys; form checks", () => {
  assert.deepEqual(Object.keys(editableDoc({ ...DOC, mission_id: "guild:x", source: "guild", guild_id: "g", revision: 3 })).sort(), Object.keys(DOC).sort());
  assert.deepEqual(formProblems({ ...blankForm(), title: "Ok" }), []);
  assert.ok(formProblems(blankForm()).length === 1, "title needed");
  assert.ok(formProblems({ ...blankForm(), title: "x", duration: "1 week" }).some((p) => p.includes("duration")));
  assert.ok(formProblems({ ...blankForm(), title: "x", duration: "" }).some((p) => p.includes("end time")));
  assert.ok(formProblems({ ...blankForm(), title: "x", mode: "players" }).some((p) => p.includes("UUID")));
});
