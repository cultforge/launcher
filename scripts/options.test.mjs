// Launcher and game options: options.txt merge, argument checks, profile selection,
// settings schema migration and validation. node --test scripts/*.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { enabledPacks, keyBinds, mergeOptions, optionValues, readOption, setPackOrder } from "../src/lib/options/optionsTxt.ts";
import { checkJavaPath, checkJvmArgs, checkWrapper, splitArgs } from "../src/lib/options/args.ts";
import { DEFAULT_GAME, launchValues, pickContext, profileFor, resolveLaunch, serverKey } from "../src/lib/options/profiles.ts";
import { cleanInstance, cleanPref, DEFAULT_PREFS, migratePrefs, sanitizePrefs } from "../src/lib/options/prefsSchema.ts";
import { cleanValue, cleanValues, memoryPresets, presetDiff, PRESETS } from "../src/lib/options/gameOptions.ts";

const MODERN = "version:3955\nfov:0.0\nrenderDistance:12\nrenderClouds:\"true\"\nlang:en_us\nkey_key.jump:key.keyboard.space\nsodium.someModKey:42\n";

/* ----------------------------------------------------------- options.txt */

test("merge round-trip: same values give the same text", () => {
  const r = mergeOptions(MODERN, { fov: "0.0", renderDistance: "12" }, "1.21.1");
  assert.equal(r.text, MODERN);
  assert.deepEqual(r.changed, []);
});

test("merge sets only managed keys and keeps unknown keys and order", () => {
  const r = mergeOptions(MODERN, { renderDistance: "20", maxFps: "144" }, "1.21.1");
  const lines = r.text.trim().split("\n");
  assert.equal(lines[2], "renderDistance:20");
  assert.equal(lines[lines.length - 1], "maxFps:144");
  assert.ok(r.text.includes("sodium.someModKey:42"));
  assert.ok(r.text.includes("lang:en_us"));
  assert.deepEqual(r.changed.sort(), ["maxFps", "renderDistance"]);
});

test("merge keeps an existing line's quoting and quotes new strings on 1.19+", () => {
  assert.ok(mergeOptions(MODERN, { renderClouds: "fast" }, "1.21").text.includes('renderClouds:"fast"'));
  assert.ok(mergeOptions("version:3000\n", { renderClouds: "fast" }, "1.20.1").text.includes('renderClouds:"fast"'));
  assert.ok(mergeOptions("version:1500\n", { renderClouds: "fast" }, "1.16.5").text.includes("renderClouds:fast\n"));
});

test("merge keeps CRLF line endings and updates the last duplicate", () => {
  const crlf = "version:1\r\nfov:0.0\r\nfov:0.5\r\n";
  const r = mergeOptions(crlf, { fov: "1.0" }, "1.20");
  assert.equal(r.text, "version:1\r\nfov:0.0\r\nfov:1.0\r\n");
});

test("old versions: fancyGraphics before 1.16, number key codes before 1.13", () => {
  const r = mergeOptions("version:1343\nfancyGraphics:true\n", { graphicsMode: "0", "key_key.jump": "key.keyboard.j", lang: "de_de" }, "1.12.2");
  assert.ok(r.text.includes("fancyGraphics:false"));
  assert.ok(!r.text.includes("graphicsMode"));
  assert.ok(!r.text.includes("key_key.jump"));
  assert.ok(r.text.includes("lang:de_DE"));
  assert.equal(r.skipped[0].key, "key_key.jump");
  const m = mergeOptions("version:3000\nfancyGraphics:true\n", { graphicsMode: "2" }, "1.20.4");
  assert.ok(m.text.includes("graphicsMode:2"));
});

test("missing file: written fresh without key binds", () => {
  const r = mergeOptions(null, { fov: "0.5", "key_key.jump": "key.keyboard.j" }, "1.21");
  assert.equal(r.text, "fov:0.5\n");
  assert.equal(r.skipped.length, 1);
});

test("caps lower values from the file and from the profile", () => {
  assert.ok(mergeOptions(MODERN, {}, "1.21", { renderDistance: 8 }).text.includes("renderDistance:8"));
  assert.ok(mergeOptions(MODERN, { renderDistance: "6" }, "1.21", { renderDistance: 8 }).text.includes("renderDistance:6"));
});

test("resource pack order and key binds", () => {
  const base = 'version:1\nresourcePacks:["vanilla","fabric","file/old.zip"]\n';
  const t = setPackOrder(base, ["top.zip", "low.zip"]);
  assert.equal(readOption(t, "resourcePacks"), '["vanilla","fabric","file/low.zip","file/top.zip"]');
  assert.deepEqual(enabledPacks(t), ["top.zip", "low.zip"]);
  assert.deepEqual(keyBinds(MODERN), { "key_key.jump": "key.keyboard.space" });
});

test("pack enable, disable and order round-trip through options.txt", () => {
  // What the content list does: enabling puts a pack on top, disabling drops it, moving swaps; the scan reads enabledPacks back.
  const enable = (t, f) => setPackOrder(t, [f, ...enabledPacks(t).filter((x) => x !== f)]);
  const disable = (t, f) => setPackOrder(t, enabledPacks(t).filter((x) => x !== f));
  let t = MODERN; // no resourcePacks line yet
  t = enable(t, "A.zip");
  t = enable(t, "B pack.zip");
  assert.equal(readOption(t, "resourcePacks"), '["vanilla","file/A.zip","file/B pack.zip"]', "vanilla stays lowest, newest on top");
  assert.deepEqual(enabledPacks(t), ["B pack.zip", "A.zip"]);
  t = setPackOrder(t, ["A.zip", "B pack.zip"]);
  assert.deepEqual(enabledPacks(t), ["A.zip", "B pack.zip"]);
  t = disable(t, "A.zip");
  assert.deepEqual(enabledPacks(t), ["B pack.zip"]);
  t = disable(t, "B pack.zip");
  assert.equal(readOption(t, "resourcePacks"), '["vanilla"]');
  // Other lines and their order survive every step; a .disabled suffix never reaches the game.
  assert.equal(t.split("\n").filter((l) => !l.startsWith("resourcePacks:")).join("\n"), MODERN);
  assert.deepEqual(enabledPacks(enable(MODERN, "C.zip.disabled")), ["C.zip"]);
});

test("guild recommended options: read from the build's file, online only, under the server and build", () => {
  const rec = optionValues('version:1\nrenderDistance:8\nrenderClouds:"false"\nnot a line\nsodium.x:1\n');
  assert.equal(rec.renderClouds, "false");
  const game = { ...DEFAULT_GAME, servers: { "g.net": { renderCap: 0, resourcePacks: "default", chat: "2", lite: "default" } } };
  const online = resolveLaunch(game, "guild", "g.net", { values: { renderDistance: "12" }, keyProfile: "", javaPath: "", ignoreProfiles: false }, rec);
  assert.ok(online.layers.some((l) => l.label === "Guild recommended"));
  assert.equal(online.values.renderClouds, "false");
  assert.equal(online.values.renderDistance, "12", "the build's own override wins");
  assert.equal(online.values.chatVisibility, "2");
  assert.ok(!("sodium.x" in online.values) && !("version" in online.values), "only managed options");
  const off = resolveLaunch(game, "singleplayer", null, null, rec);
  assert.ok(!off.layers.some((l) => l.label === "Guild recommended"));
  const optedOut = resolveLaunch({ ...game, online: { ...game.online, syncGuild: false } }, "guild", "g.net", null, rec);
  assert.ok(!optedOut.layers.some((l) => l.label === "Guild recommended"));
  assert.equal(resolveLaunch(game, "guild", "g.net", null, null).values.renderClouds, undefined, "no file: nothing added");
});

/* ------------------------------------------------------------- arguments */

test("splitArgs keeps quoted arguments together and never expands", () => {
  assert.deepEqual(splitArgs(`-Xss2M "-Dpath=C:\\My Games" '-Da=b c' $(rm -rf ~)`), ["-Xss2M", "-Dpath=C:\\My Games", "-Da=b c", "$(rm", "-rf", "~)"]);
  assert.deepEqual(splitArgs('  ""  '), [""]);
});

test("JVM arguments: commands, launcher-owned flags and non-options are refused", () => {
  const { ok, refused } = checkJvmArgs(["-XX:+UseG1GC", "-XX:OnOutOfMemoryError=calc.exe", "-XX:OnError=sh", "-cp", "x.jar", "@args.txt", "-Djava.library.path=x", "a\nb"]);
  assert.deepEqual(ok, ["-XX:+UseG1GC"]);
  assert.equal(refused.length, 7);
  assert.equal(checkJvmArgs(["-agentpath:C:\\x.dll", "-agentlib:jdwp=x", "-XX:Flags=.hotspotrc", "-XX:VMOptionsFile=f", "-javaagent:x.jar"]).refused.length, 4);
});

test("wrapper: programs pass, shells and shell characters don't", () => {
  assert.equal(checkWrapper(["gamemoderun"]), null);
  assert.equal(checkWrapper(["prime-run", "--flag"]), null);
  assert.ok(checkWrapper(["cmd.exe", "/c", "x"]));
  assert.ok(checkWrapper(["C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"]));
  assert.ok(checkWrapper(["/bin/sh", "-c", "x"]));
  assert.ok(checkWrapper(["mangohud", "&&", "calc"]));
  assert.ok(checkWrapper(["run.bat"]));
});

test("java path must be an absolute java/javaw", () => {
  assert.equal(checkJavaPath("C:\\Program Files\\Java\\bin\\javaw.exe"), null);
  assert.equal(checkJavaPath("/usr/lib/jvm/bin/java"), null);
  assert.ok(checkJavaPath("javaw.exe"));
  assert.ok(checkJavaPath("C:\\evil\\calc.exe"));
});

/* -------------------------------------------------------------- profiles */

test("profile selection from how the game is launched", () => {
  assert.equal(pickContext({ signedIn: false, online: true }), "offline");
  assert.equal(pickContext({ signedIn: true, online: false }), "offline");
  assert.equal(pickContext({ signedIn: true, online: true }), "singleplayer");
  assert.equal(pickContext({ address: "play.x.net", isGuildServer: true, signedIn: true, online: true }), "guild");
  assert.equal(pickContext({ address: "localhost:25566", signedIn: false, online: false }), "server");
  assert.equal(profileFor("singleplayer"), "offline");
  assert.equal(profileFor("guild"), "online");
  assert.equal(serverKey("Play.X.net:25565"), "play.x.net");
});

test("layers: defaults < profile < lite < server < build, then caps", () => {
  const game = {
    ...DEFAULT_GAME,
    defaults: { fov: "0.25", renderDistance: "12" },
    online: { ...DEFAULT_GAME.online, values: { renderDistance: "16" }, lite: true, resourcePacks: "decline", keyProfile: "kp" },
    servers: { "busy.net": { renderCap: 6, resourcePacks: "accept", chat: "1", lite: "default" } },
    keyProfiles: [{ id: "kp", name: "PvP", binds: { "key_key.drop": "key.keyboard.g" } }],
  };
  const r = resolveLaunch(game, "server", "busy.net", { values: { fov: "0.5" }, keyProfile: "", javaPath: "", ignoreProfiles: false });
  assert.equal(r.values.fov, "0.5");
  assert.equal(r.values.renderDistance, "16");
  assert.equal(r.values.particles, "2");
  assert.equal(r.values.chatVisibility, "1");
  assert.equal(r.caps.renderDistance, 6);
  assert.equal(r.resourcePacks, "accept");
  assert.equal(launchValues(r)["key_key.drop"], "key.keyboard.g");
  const off = resolveLaunch(game, "offline", null, null);
  assert.equal(off.profile, "offline");
  assert.equal(off.values.renderDistance, "16");
  assert.equal(off.resourcePacks, null);
  const ignore = resolveLaunch(game, "server", "busy.net", { values: { fov: "1.0" }, keyProfile: "", javaPath: "", ignoreProfiles: true });
  assert.deepEqual(ignore.values, { ...game.defaults, fov: "1.0" }, "ignoring profiles keeps the global defaults");
  const disabled = resolveLaunch({ ...game, offline: { ...game.offline, enabled: false } }, "singleplayer", null, null);
  assert.equal(disabled.profile, null);
  assert.deepEqual(disabled.values, game.defaults);
});

/* --------------------------------------------------------- schema / migration */

test("migration from the 3.0 shape keeps meaning and drops dead keys", () => {
  const p = migratePrefs({ accent: "ion", surface: "dim", motion: "reduced", music: true, telemetry: true, defaultJava: "17", concurrentDownloads: 3, notifyFriends: false, tenorKey: "k" }, 0);
  assert.equal(p.accent, "ion");
  assert.equal(p.surface, "dim");
  assert.equal(p.motion, "reduced");
  assert.equal(p.concurrentDownloads, DEFAULT_PREFS.concurrentDownloads);
  assert.equal(p.notifyMessages, false);
  assert.equal(p.tenorKey, "k");
  assert.ok(!("music" in p) && !("telemetry" in p) && !("defaultJava" in p));
  assert.deepEqual(p.game.offline.values, DEFAULT_PREFS.game.offline.values);
});

test("3.1.1 turns notification sounds on once; later choices stick", () => {
  assert.equal(migratePrefs({ sounds: false }, 2).sounds, true);
  assert.equal(migratePrefs({ sounds: false }, 3).sounds, false);
  assert.equal(migratePrefs({}, 2).sounds, DEFAULT_PREFS.sounds);
});

test("validation clamps numbers and refuses bad choices and values", () => {
  const p = sanitizePrefs({ uiScale: 500, concurrentDownloads: -3, accent: "pink", theme: "neon", bandwidthKBps: 3, accentCustom: "red", backgroundImage: "javascript:alert(1)", quietStart: 7.4, game: { defaults: { fov: "9", renderDistance: "99", nope: "1", particles: "7" }, keyProfiles: [{ name: "x", binds: { "key_key.jump": "key.keyboard.j", "bad key": "x" } }] } });
  assert.equal(p.uiScale, 130);
  assert.equal(p.concurrentDownloads, 1);
  assert.equal(p.accent, DEFAULT_PREFS.accent);
  assert.equal(p.theme, DEFAULT_PREFS.theme);
  assert.equal(p.bandwidthKBps, DEFAULT_PREFS.bandwidthKBps);
  assert.equal(p.accentCustom, DEFAULT_PREFS.accentCustom);
  assert.equal(p.backgroundImage, "");
  assert.equal(p.quietStart, 7);
  assert.deepEqual(p.game.defaults, { fov: "1", renderDistance: "32" });
  assert.deepEqual(p.game.keyProfiles[0].binds, { "key_key.jump": "key.keyboard.j" });
  assert.equal(cleanPref("soundVolume", 101), 100);
  assert.equal(cleanValue("maxFps", "5"), "10");
  assert.equal(cleanValue("enableVsync", "yes"), null);
  assert.deepEqual(cleanValues({ lang: "de_de", narrator: "9" }), { lang: "de_de" });
  assert.equal(cleanInstance({ javaPath: "C:\\j\\javaw.exe\n", ignoreProfiles: "yes" }).javaPath, "");
});

test("presets preview what changes; memory presets follow the PC", () => {
  const ultra = PRESETS.find((p) => p.id === "ultra");
  const diff = presetDiff({ renderDistance: "24" }, ultra.values);
  assert.ok(!diff.some((d) => d.key === "renderDistance"));
  assert.ok(diff.some((d) => d.key === "maxFps" && d.to === "Unlimited"));
  assert.deepEqual(memoryPresets(8192).map((p) => p.mb), [3072, 4096]);
  assert.equal(memoryPresets(32768)[1].mb, 6144);
});
