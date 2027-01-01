import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const list = (file, from) => {
  const text = readFileSync(new URL(file, import.meta.url), "utf8"), at = text.indexOf("[\n", text.indexOf(from));
  return new Function(`return ${text.slice(at, text.indexOf("\n" + text.slice(0, at).split("\n").pop().match(/^ */)[0] + "];", at))}\n]`)();
};

test("the editor and the page offer the same looks", () => {
  const editor = list("../src/components/space/PageScene.tsx", "const LOOKS"), page = list("../public/space/world.js", "window.cultLooks");
  assert.equal(editor.length, 9);
  assert.deepEqual(editor.slice(1), page.slice(1));
  assert.deepEqual([editor[0][1], page[0][1]], [{}, {}]);
});
