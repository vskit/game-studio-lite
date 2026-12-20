import assert from "node:assert/strict";
import test from "node:test";
import { Scheduler, Scope, tween } from "../runtime/index.ts";

test("tween reaches its exact endpoint once; disposal cancels future writes", () => {
  const clock = new Scheduler();
  const owner = new Scope();
  const values: number[] = [];
  const play = () => tween(clock, owner, {
    from: 0, to: 20, steps: 2, ease: t => t * t,
    write: v => values.push(v), complete: () => values.push(99),
  });
  play();
  clock.step();
  clock.step();
  clock.step();
  play();
  owner.dispose();
  clock.step();
  play();
  assert.deepEqual(values, [0, 5, 20, 99, 0]);
});
