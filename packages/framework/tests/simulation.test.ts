import assert from "node:assert/strict";
import test from "node:test";
import { FixedStep, InputTape, playback, seededRandom } from "../runtime/index.ts";

test("30, 60, and 144 Hz hosts advance the same simulation ticks", () => {
  for (const hz of [30, 60, 144]) {
    const loop = new FixedStep(60);
    let ticks = 0;
    for (let i = 0; i < hz * 10; i++) {
      loop.advance(1 / hz, dt => {
        assert.equal(dt, 1 / 60);
        ticks++;
      });
    }
    assert.equal(ticks, 600);
  }
});

test("stalls are capped and a pause can reset partial steps", () => {
  const loop = new FixedStep(60, 4);
  const noop = () => {};
  assert.equal(loop.advance(30, noop), 4);
  assert.equal(loop.advance(0, noop), 0);
  loop.advance(1 / 120, noop);
  loop.reset();
  assert.equal(loop.advance(1 / 120, noop), 0);
  assert.throws(() => loop.advance(NaN, noop), RangeError);
  assert.throws(() => new FixedStep(-1), RangeError);
});

test("recordings round-trip via JSON with idle ticks and simultaneous inputs", () => {
  const tape = new InputTape<string>(12);
  tape.record([]);
  tape.record(["left", "right"]);
  tape.record([]);
  const saved = tape.snapshot();
  tape.record(["extra"]);
  assert.deepEqual([...playback(JSON.parse(JSON.stringify(saved)))], [[], ["left", "right"], []]);
  assert.throws(() => [...playback({ ...saved, ticks: 1 })], RangeError);
  const a = seededRandom(saved.seed);
  const b = seededRandom(12);
  for (let i = 0; i < 100; i++) assert.equal(a(), b());
});
