// node --test scripts/*.test.mjs: the self-update line on a CultAgent node card.
import assert from "node:assert/strict";
import test from "node:test";
import { toAgentUpdate, updateLine } from "../src/lib/agentUpdate.ts";

const line = (raw) => updateLine(toAgentUpdate(raw));

test("waiting for servers names them", () => {
  assert.deepEqual(line({ state: "pending", available_version: "0.2.8", waiting_for: ["Survival"] }), { text: "Updating to 0.2.8 when Survival stops", tone: "warn" });
  assert.equal(line({ state: "pending", available_version: "0.2.8", waiting_for: ["Survival", "Lobby", "Creative"] }).text, "Updating to 0.2.8 when Survival, Lobby and Creative stop");
  assert.equal(line({ state: "pending", available_version: "0.2.8" }).text, "Updating to 0.2.8 when its servers stop");
});

test("failures show the error", () => {
  assert.deepEqual(line({ state: "failed", last_error: "checksum mismatch" }), { text: "Update failed: checksum mismatch", tone: "bad" });
  assert.equal(line({ state: "FAILED" }).text, "Update failed: unknown error");
});

test("in-progress states are muted", () => {
  assert.deepEqual(line({ state: "downloading", available_version: "0.2.8" }), { text: "Updating to 0.2.8…", tone: "muted" });
  assert.equal(line({ state: "restarting" }).text, "Updating…");
});

test("nothing to say: no line", () => {
  for (const raw of [null, undefined, {}, "pending", { state: "up_to_date" }, { state: "idle" }, { state: "off" }, { state: "source" }, { state: "checking" }]) assert.equal(line(raw), undefined);
});
