import assert from "node:assert/strict";
import test from "node:test";
import { defineAtlas, frameClip, particleTrack } from "../runtime/index.ts";

test("atlas frames are immutable pixel regions, clipped to the source bounds", () => {
  const sheet = defineAtlas(128, 64, { left: [0, 0, 64, 64], right: [64, 0, 64, 64] });
  assert.ok(Object.isFrozen(sheet.frames.right));
  assert.equal(sheet.frames.right.x, 64);
  assert.throws(() => defineAtlas(64, 64, { fish: [1, 0, 64, 64] }), /fish/);
  assert.throws(() => defineAtlas(64, 64, { fish: [0, 0, 0, 64] }), /fish/);
  assert.throws(() => defineAtlas(64, 64, { fish: [0, 0.5, 1, 1] }), /fish/);
});

test("clip lookup handles wraps, one-shot holds, ping-pong endpoints and rewind", () => {
  const loop = frameClip([1, 2, 3], 2, "pingpong");
  assert.equal(loop.duration, 8);
  assert.deepEqual([0, 1, 2, 4, 6, 8, 2].map(loop.at), [1, 1, 2, 3, 2, 1, 2]);
  assert.equal(frameClip(["a"], 2, "pingpong").at(7), "a");
  assert.equal(frameClip([1, 2], 2, "once").at(9), 2);
  assert.equal(frameClip([1, 2], 2).at(4), 1);
  assert.throws(() => frameClip([], 1), RangeError);
  assert.throws(() => loop.at(-1), RangeError);
});

test("particle slots replay without allocations or simulation history", () => {
  const options = {
    count: 4, seed: 9, lifetime: 20,
    initialize: (i: number, rand: () => number) => ({ x: rand(), vx: i, vy: -3, gravity: 1, spin: 0.25 }),
  };
  const stream = particleTrack({ ...options, mode: "stream" });
  const slots = stream.sample(0);
  const first = slots[0];
  assert.deepEqual(slots.map(p => p.progress), [0, 0.25, 0.5, 0.75]);
  const copy = structuredClone(stream.sample(2));
  assert.equal(copy[0]!.y, -4);
  assert.equal(stream.sample(89), slots);
  assert.equal(slots[0], first);
  assert.deepEqual(stream.sample(2), copy);
  assert.deepEqual(particleTrack({ ...options, mode: "stream" }).sample(22), copy);
  const burst = particleTrack({ ...options, mode: "burst" });
  assert.ok(burst.sample(20).every(p => p.progress === 1));
  assert.ok(burst.sample(0).every(p => p.progress === 0));
  assert.throws(() => particleTrack({ ...options, lifetime: 0, mode: "burst" }), RangeError);
});
