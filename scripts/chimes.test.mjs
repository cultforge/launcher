// node --test scripts/*.test.mjs: notification chimes stay short, soft and distinct.
import assert from "node:assert/strict";
import test from "node:test";
import { CHIMES, chimeGain, chimeLength } from "../src/lib/chimes.ts";

test("every chime is under half a second and quiet", () => {
  for (const [kind, notes] of Object.entries(CHIMES)) {
    assert.ok(notes.length >= 2, kind);
    assert.ok(chimeLength(notes) < 0.5, `${kind} lasts ${chimeLength(notes)} s`);
    for (const n of notes) assert.ok(n.g > 0 && n.g <= 1 && n.f >= 200 && n.f <= 2000, kind);
  }
  assert.equal(chimeGain(0), 0);
  assert.equal(chimeGain(250), chimeGain(100));
  assert.ok(chimeGain(100) <= 0.2);
});

test("each kind sounds different", () => {
  const shapes = Object.values(CHIMES).map((notes) => notes.map((n) => `${n.f}@${n.at}`).join(","));
  assert.equal(new Set(shapes).size, shapes.length);
});
