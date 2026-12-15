// node --test scripts/*.test.mjs: which address players join for agent-hosted servers.
import assert from "node:assert/strict";
import test from "node:test";
import { AGENT_PLACEHOLDER, fallbackOf, isPlaceholder, joinAddressOf, shownPlayers } from "../src/lib/agentAddress.ts";

test("the agent's tunnel wins while the API says it is up", () => {
  const row = { server_address: "play.example.net", port: 25565, effective_address: "ab12.joinmc.link", effective_port: 41234, address_source: "tunnel" };
  assert.deepEqual(joinAddressOf(row), { address: "ab12.joinmc.link:41234", tunnel: true });
});

test("tunnel down: the typed fallback, with its port when it isn't the default", () => {
  const row = { server_address: "play.example.net", port: 25570, effective_address: "play.example.net", effective_port: 25570, address_source: "configured", tunnel_address: null };
  assert.deepEqual(joinAddressOf(row), { address: "play.example.net:25570", tunnel: false });
  assert.equal(joinAddressOf({ server_address: "play.example.net", port: 25565, address_source: "configured" }).address, "play.example.net");
});

test("the create placeholder is never a join address", () => {
  const row = { server_address: AGENT_PLACEHOLDER, port: 25565, effective_address: AGENT_PLACEHOLDER, effective_port: 25565, address_source: "configured" };
  assert.deepEqual(joinAddressOf(row), { address: "", tunnel: false });
  assert.equal(joinAddressOf({ ...row, effective_address: "x.joinmc.link", address_source: "tunnel" }).address, "x.joinmc.link");
  assert.ok(isPlaceholder("CultAgent.invalid:25565"));
  assert.equal(fallbackOf(AGENT_PLACEHOLDER), "");
  assert.equal(fallbackOf("play.example.net"), "play.example.net");
});

test("a live share's 0 players (CultAgent <= 0.2.5) doesn't hide what the ping sees", () => {
  assert.equal(shownPlayers(0, 4), 4);
  assert.equal(shownPlayers(6, 4), 6);
  assert.equal(shownPlayers(3), 3);
});
