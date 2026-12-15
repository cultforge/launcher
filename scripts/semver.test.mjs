// node --test scripts/*.test.mjs (Node 22.18+ loads the .ts directly)
import assert from "node:assert/strict";
import test from "node:test";
import { agentTooOldForRelay, compareVersions } from "../src/lib/semver.ts";

test("remote controller gate: only known agents below 0.2.4 are refused", () => {
  for (const v of ["0.2.3", "0.2.2", "v0.1.9", "0.2.4-rc.1"]) assert.equal(agentTooOldForRelay(v), true, v);
  for (const v of ["0.2.4", "0.2.10", "1.0.0", null, undefined, "", "dev"]) assert.equal(agentTooOldForRelay(v), false, String(v));
});

test("compareVersions", () => {
  assert.equal(compareVersions("3.0.0", "2.4.5"), 1);
  assert.equal(compareVersions("1.2", "1.2.0"), 0);
  assert.equal(compareVersions("x", "1.0.0"), null);
});

test("update toast: once per newer version; Later snoozes that version only", async () => {
  const { updateToastDue } = await import("../src/lib/semver.ts");
  assert.equal(updateToastDue("3.1.3", "3.1.2", null), true);
  assert.equal(updateToastDue("3.1.3", "3.1.2", "3.1.3"), false, "already toasted or snoozed");
  assert.equal(updateToastDue("3.1.4", "3.1.2", "3.1.3"), true, "a newer release toasts again");
  assert.equal(updateToastDue("3.1.2", "3.1.2", null), false, "not newer");
  assert.equal(updateToastDue("weird", "3.1.2", null), false, "can't prove it is newer");
  assert.equal(updateToastDue(null, "3.1.2", null), false);
});
