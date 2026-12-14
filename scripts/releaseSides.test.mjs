// Self-check for the Release studio client/server helpers: node --experimental-strip-types scripts/releaseSides.test.mjs
import assert from "node:assert/strict";
import { autoSides, effectiveSides, keepSideSettings, sideChanges, sideSetting } from "../src/lib/releaseDiff.ts";
const mod = (o) => ({ kind: "mod", name: "m", ...o });
assert.deepEqual(autoSides(mod({ clientSide: "optional", serverSide: "required" })), { client: "optional", server: "required", from: "modrinth" });
assert.deepEqual(autoSides(mod({ clientSide: "unsupported", serverSide: "unsupported", env: "client" })), { client: "required", server: "unsupported", from: "side" });
assert.deepEqual(autoSides({ kind: "shader", name: "s" }), { client: "required", server: "unsupported", from: "kind" });
assert.deepEqual(effectiveSides(mod({ clientSide: "required", serverSide: "required", server: "unsupported" })), { client: "required", server: "unsupported" });
assert.deepEqual(effectiveSides({ kind: "shader", name: "s", server: "required", client: "optional" }), { client: "optional", server: "unsupported" });
assert.equal(sideSetting(" Optional "), "optional");
assert.equal(sideSetting("auto"), undefined);
const prev = [mod({ projectId: "P1", slug: "jei", client: "optional" }), mod({ slug: "jade", server: "unsupported" }), mod({ projectId: "P3" })];
const next = keepSideSettings(prev, [mod({ projectId: "P1", slug: "x" }), mod({ projectId: "P2", slug: "JADE" }), mod({ projectId: "P3" }), { kind: "shader", name: "s", slug: "jei" }]);
assert.equal(next[0].client, "optional");
assert.equal(next[1].server, "unsupported");
assert.equal(next[2].client, undefined);
assert.equal(next[3].client, undefined, "other kinds don't match");
assert.deepEqual(sideChanges(prev, [mod({ projectId: "P1", name: "JEI" }), mod({ slug: "jade", name: "Jade", server: "unsupported" }), mod({ projectId: "P3", name: "C", client: "optional" }), mod({ projectId: "P9", name: "New" })]), ["JEI", "C"]);
console.log("launcher helpers OK");
