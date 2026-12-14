// node --test scripts/*.test.mjs (Node 22.18+ loads the .ts directly)
import assert from "node:assert/strict";
import test from "node:test";
import { TimeoutError, withTimeout } from "../src/lib/timeout.ts";

const never = () => new Promise(() => {});

test("a call that never answers rejects with TimeoutError and aborts its signal", async () => {
  let seen;
  const t0 = Date.now();
  await assert.rejects(
    withTimeout(50, (signal) => ((seen = signal), never())),
    (e) => e instanceof TimeoutError && e.name === "TimeoutError" && e.ms === 50,
  );
  assert.ok(Date.now() - t0 < 1000);
  assert.equal(seen.aborted, true);
});

test("results and errors pass through", async () => {
  assert.equal(await withTimeout(1000, async () => 42), 42);
  await assert.rejects(withTimeout(1000, async () => { throw new Error("boom"); }), /boom/);
});

test("the caller aborting (view unmounted) rejects with AbortError, not a timeout", async () => {
  const ctl = new AbortController();
  const p = withTimeout(5000, never, ctl.signal);
  ctl.abort();
  await assert.rejects(p, (e) => e.name === "AbortError");
  const gone = new AbortController();
  gone.abort();
  let ran = false;
  await assert.rejects(withTimeout(5000, async () => { ran = true; }, gone.signal), (e) => e.name === "AbortError");
  assert.equal(ran, false, "an already-aborted caller doesn't start the request");
});

test("skipWhileBusy drops ticks while a poll is pending, then runs again", async () => {
  const { skipWhileBusy } = await import("../src/lib/timeout.ts");
  let calls = 0;
  let release;
  const tick = skipWhileBusy(() => (calls++, new Promise((r) => (release = r))));
  const first = tick();
  await tick();
  await tick();
  assert.equal(calls, 1, "ticks during a pending poll are skipped");
  release();
  await first;
  const again = tick();
  assert.equal(calls, 2);
  release();
  await again;
  const failing = skipWhileBusy(async () => { throw new Error("x"); });
  await failing();
  await failing(); // a failed tick doesn't wedge the poller
});
