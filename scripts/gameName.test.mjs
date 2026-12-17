// node --test scripts/*.test.mjs: the in-game name is the handle, Minecraft-safe.
import assert from "node:assert/strict";
import test from "node:test";
import { gameName } from "../src/lib/gameName.ts";

test("the handle is the in-game name", () => {
  assert.equal(gameName("GliTCH", "Arcade"), "GliTCH");
  assert.equal(gameName("@GliTCH", "Arcade"), "GliTCH");
});

test("names are made Minecraft-safe", () => {
  assert.equal(gameName("Glitch Kid!!", "x"), "GlitchKid");
  assert.equal(gameName("a_really_long_handle_name", "x"), "a_really_long_ha");
});

test("the username is used only when the handle can't be a name", () => {
  assert.equal(gameName("@a", "Long Google Name With Spaces"), "LongGoogleNameWi");
  assert.equal(gameName("", " "), "");
});
