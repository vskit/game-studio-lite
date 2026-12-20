import assert from "node:assert/strict";
import test from "node:test";
import { EventBus, Scheduler, Scope, Signal } from "../runtime/index.ts";

test("dispatch skips disposed subscribers and defers new ones", () => {
  const bus = new EventBus<{ hit: number }>();
  const root = new Scope();
  const child = root.child();
  const calls: number[] = [];
  bus.on(root, "hit", () => {
    child.dispose();
    bus.on(root, "hit", n => calls.push(n));
  });
  bus.on(child, "hit", n => calls.push(-n));
  bus.emit("hit", 1);
  bus.emit("hit", 2);
  root.dispose();
  bus.emit("hit", 3);
  assert.deepEqual(calls, [2]);
});

test("late views see current state once and stop receiving it on close", () => {
  const score = new Signal(0);
  score.value = 2;
  const view = new Scope();
  const calls: number[] = [];
  score.subscribe(view, n => calls.push(n));
  score.value = 2;
  score.value = 3;
  view.dispose();
  score.value = 4;
  score.subscribe(view, n => calls.push(n));
  assert.deepEqual(calls, [2, 3]);
});

test("timers run by logical step including nested scheduling and early release", () => {
  const clock = new Scheduler();
  const scope = new Scope();
  const calls: number[] = [];
  const record = () => calls.push(clock.tick);
  const cancel = clock.every(scope, 2, record);
  clock.after(scope, 2, () => clock.after(scope, 1, record));
  clock.after(scope, 5, cancel);
  for (let i = 0; i < 8; i++) clock.step();
  assert.deepEqual(calls, [2, 3, 4]);
  assert.throws(() => clock.every(scope, 0, record), RangeError);
});

test("closing a world cancels tasks even within the current step", () => {
  const clock = new Scheduler();
  const scope = new Scope();
  clock.after(scope, 1, () => scope.dispose());
  clock.every(scope, 1, () => assert.fail("old timer"));
  clock.step();
  clock.step();
});
