// node --test scripts/*.test.mjs: a guild server player's live state, with the role rule.
import assert from "node:assert/strict";
import test from "node:test";
import { facing, liveRows, sessionRows } from "../src/lib/playerStats.ts";

const p = { health: 17.5, food: 20, gamemode: "survival", dimension: "minecraft:the_nether", ping: 42, pos: { x: 120.4, y: 64, z: -33.6, yaw: 180 } };

test("members never see coordinates, even if a stale staff copy is around", () => {
  const labels = liveRows(p, "public").map(([k]) => k);
  assert.deepEqual(labels, ["Health", "Food", "Game mode", "Dimension", "Ping"]);
});

test("staff see position and facing when the server sent them", () => {
  const rows = Object.fromEntries(liveRows(p, "full"));
  assert.equal(rows.Position, "120, 64, -34");
  assert.equal(rows.Facing, "north");
  assert.equal(rows.Dimension, "Nether");
  assert.equal(Object.fromEntries(liveRows({ ...p, pos: undefined }, "full")).Position, undefined, "nothing made up");
});

test("session stats: known keys in order, new keys still shown", () => {
  const rows = sessionRows({ xp_gained: 30, playtime_seconds: 3720, new_thing: 4, blocks_mined: 1200, distance_m: 2500 });
  assert.deepEqual(rows, [
    ["Playtime", "1 h 2 m"],
    ["Blocks mined", "1,200"],
    ["Distance", "2.5 km"],
    ["XP gained", "30"],
    ["New thing", "4"],
  ]);
  assert.deepEqual(sessionRows(undefined), []);
});

test("facing follows Minecraft yaw", () => {
  assert.equal(facing(0), "south");
  assert.equal(facing(90), "west");
  assert.equal(facing(-90), "east");
  assert.equal(facing(359), "south");
  assert.equal(facing(undefined), undefined);
});
