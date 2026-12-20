import assert from "node:assert/strict";
import test from "node:test";
import { parseReplay, replayCursor } from "../runtime/index.ts";

test("disposing during a rewind releases the late world and rejects concurrent seeks", async () => {
  let disposed = 0;
  const cursor = await replayCursor({ seed: 1, ticks: 1, commands: [] }, async () => ({
    state: {}, advance() {}, dispose() { disposed++; },
  }));
  await cursor.step();
  const pending = cursor.seek(0);
  const raced = cursor.seek(1);
  cursor.dispose();
  await Promise.all([assert.rejects(pending, /disposed/), assert.rejects(raced, /progress/)]);
  assert.equal(disposed, 2);
});

test("cursor includes empty and simultaneous ticks and releases both worlds on rewind and disposal", async () => {
  let disposed = 0;
  const tape = parseReplay({ seed: 42, ticks: 3, commands: [
    { tick: 1, input: "a" }, { tick: 1, input: "b" },
  ] }, String);
  const cursor = await replayCursor(tape, async () => {
    const state: string[] = [];
    return { state, advance(inputs) { state.push(inputs.join("")); }, dispose() { disposed++; } };
  });
  assert.deepEqual(await cursor.seek(3), ["", "ab", ""]);
  await assert.rejects(cursor.step(), RangeError);
  assert.deepEqual(await cursor.seek(1), [""]);
  assert.deepEqual(await cursor.step(), ["", "ab"]);
  cursor.dispose();
  cursor.dispose();
  assert.equal(disposed, 2);
  await assert.rejects(cursor.seek(0), /disposed/);
});
