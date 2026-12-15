// node --test scripts/*.test.mjs: dependency resolution shared by the Store and the Release studio.
import assert from "node:assert/strict";
import test from "node:test";
import { missingDeps, resolveDeps, versionFits } from "../src/lib/deps.ts";
import { retryDelay } from "../src/lib/timeout.ts";

const ver = (id, o = {}) => ({ id, name: id, mc: ["1.20.1"], loaders: ["fabric"], date: 0, channel: "release", sizeKB: 1, deps: [], ...o });
const proj = (id, versions, o = {}) => ({ id, slug: id, title: id.toUpperCase(), kind: "mod", versions, loaders: ["fabric"], mc: ["1.20.1"], ...o });
const target = { mc: "1.20.1", loader: "fabric" };

function source(projects, versionOwners = {}) {
  const calls = [];
  return {
    calls,
    project: async (id) => {
      calls.push(id);
      if (id === "down") throw new Error("Couldn't reach Modrinth");
      return projects[id];
    },
    projectsOfVersions: async (ids) => new Map(ids.filter((v) => versionOwners[v]).map((v) => [v, versionOwners[v]])),
  };
}

test("dependencies of dependencies are pulled in, once, naming who needs them", async () => {
  const src = source({
    a: proj("a", [ver("a1", { deps: ["b", "c"] })]),
    b: proj("b", [ver("b1", { deps: ["c"] })]),
    c: proj("c", [ver("c1")]),
  });
  const plan = await resolveDeps([{ id: "a" }], target, new Set(), src);
  assert.deepEqual(plan.map((x) => [x.project.id, x.requiredBy]), [["a", undefined], ["b", "A"], ["c", "A"]]);
  assert.deepEqual(plan[0].needs, ["b", "c"]);
});

test("a dependency named only by version id is mapped to its project", async () => {
  const src = source({ a: proj("a", [ver("a1", { deps: ["v:XYZ"] })]), lib: proj("lib", [ver("l1")]) }, { XYZ: "lib" });
  const plan = await resolveDeps([{ id: "a" }], target, new Set(), src);
  assert.deepEqual(plan.map((x) => x.project.id), ["a", "lib"]);
  assert.deepEqual(plan[0].needs, ["lib"]);
  await assert.rejects(resolveDeps([{ id: "a" }], target, new Set(), source({ a: proj("a", [ver("a1", { deps: ["v:GONE"] })]) })), /A needs a file that isn't on Modrinth/);
});

test("installed dependencies are skipped by id, slug or name; roots are not", async () => {
  const src = source({ a: proj("a", [ver("a1", { deps: ["b", "c"] })]), b: proj("b", [ver("b1")]), c: proj("c", [ver("c1")], { slug: "cee" }) });
  const plan = await resolveDeps([{ id: "a" }], target, new Set(["b", "cee", "a"]), src);
  assert.deepEqual(plan.map((x) => x.project.id), ["a"]);
  assert.ok(!src.calls.includes("b"), "known ids skip the lookup");
});

test("quilt takes fabric versions; no fitting version names the mod that needed it", async () => {
  const src = source({ a: proj("a", [ver("a1", { deps: ["b"] })]), b: proj("b", [ver("b1", { mc: ["1.19.2"] })]) });
  assert.ok(versionFits(ver("x"), { kind: "mod" }, { mc: "1.20.1", loader: "quilt" }));
  assert.ok(!versionFits(ver("x"), { kind: "mod" }, { mc: "1.20.1", loader: "forge" }));
  assert.ok(versionFits(ver("x", { loaders: [] }), { kind: "shader" }, { mc: "1.20.1", loader: "forge" }));
  assert.ok(versionFits(ver("x", { loaders: ["forge"] }), { kind: "mod" }, { mc: "1.20.1", loader: "neoforge" }), "NeoForge 1.20.1 runs Forge mods");
  assert.ok(!versionFits(ver("x", { loaders: ["forge"], mc: ["1.21.1"] }), { kind: "mod" }, { mc: "1.21.1", loader: "neoforge" }), "later NeoForge doesn't");
  await assert.rejects(resolveDeps([{ id: "a" }], { mc: "1.20.1", loader: "quilt" }, new Set(), src), /B, which A needs, has no version for Quilt 1\.20\.1/);
});

test("lookup failures and incompatible mods are reported, not installed", async () => {
  await assert.rejects(resolveDeps([{ id: "a" }], target, new Set(), source({ a: proj("a", [ver("a1", { deps: ["down"] })]) })), /Couldn't look up a dependency of A: Couldn't reach Modrinth/);
  const src = source({ a: proj("a", [ver("a1", { deps: ["b"], conflicts: ["opt"] })]), b: proj("b", [ver("b1")]) });
  await assert.rejects(resolveDeps([{ id: "a" }], target, new Set(["opt"]), src), /A can't run alongside a mod that's already there/);
  const prefers = await resolveDeps([{ id: "p" }], target, new Set(), source({ p: proj("p", [ver("beta", { channel: "beta" }), ver("rel")]) }));
  assert.equal(prefers[0].version.id, "rel", "releases win over betas");
});

test("missingDeps finds requirements no entry covers", () => {
  const list = [
    { name: "Sodium Extra", projectId: "se", needs: ["sodium", "fapi"] },
    { name: "Sodium", projectId: "sodium" },
    { name: "Iris", projectId: "iris", needs: ["fapi"] },
  ];
  assert.deepEqual(missingDeps(list), [{ id: "fapi", requiredBy: "Sodium Extra" }]);
});

test("retryDelay retries rate limits and server errors, not client errors", () => {
  assert.equal(retryDelay(0, 429, 3000), 3000);
  assert.equal(retryDelay(0, 429, 60_000), 10_000);
  assert.equal(retryDelay(0, 503), 600);
  assert.equal(retryDelay(1, undefined), 1200);
  assert.equal(retryDelay(2, undefined), null);
  assert.equal(retryDelay(0, 404), null);
});

test("data packs: only the datapack build fits, and a datapack-only build never fits a mod list (Terralith)", () => {
  const jar = ver("t-mod", { loaders: ["fabric"] });
  const zip = ver("t-pack", { loaders: [], datapack: true });
  for (const loader of ["fabric", "forge", "vanilla"]) {
    assert.ok(versionFits(zip, { kind: "datapack" }, { mc: "1.20.1", loader }), `datapack fits ${loader}`);
    assert.ok(!versionFits(jar, { kind: "datapack" }, { mc: "1.20.1", loader }), `the mod jar isn't a data pack (${loader})`);
  }
  assert.ok(!versionFits(zip, { kind: "mod" }, target), "a datapack-only version never goes in mods/");
  assert.ok(!versionFits(ver("t-old", { loaders: [], datapack: true, mc: ["1.19.2"] }), { kind: "datapack" }, target), "and it must be for the release's Minecraft");
});

test("local build scan: data-pack-only versions and zips in mods/ are data packs, never mods", async () => {
  const { localKind } = await import("../src/lib/deps.ts");
  assert.equal(localKind("mod", "Terralith_1.20_v2.5.4.zip", ["datapack"]), "datapack");
  assert.equal(localKind("mod", "Terralith_1.20_v2.5.4.zip.jar", []), "datapack");
  assert.equal(localKind("mod", "Terralith-2.5.4.jar", ["fabric", "datapack"]), "mod", "the mod jar stays a mod");
  assert.equal(localKind("resourcepack", "pack.zip", ["minecraft"]), "resourcepack");
  assert.equal(localKind("datapack", "x.zip", []), "datapack");
});
