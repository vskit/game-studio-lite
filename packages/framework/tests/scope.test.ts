import assert from "node:assert/strict";
import test from "node:test";
import { Scope } from "../runtime/index.ts";

test("nested scopes dispose in reverse order exactly once", () => {
  const scope = new Scope();
  const calls: number[] = [];
  scope.defer(() => calls.push(1));
  const child = scope.child();
  child.defer(() => calls.push(2));
  const early = child.defer(() => calls.push(3));
  early();
  early();
  scope.dispose();
  scope.dispose();
  assert.equal(child.closed, true);
  assert.deepEqual(calls, [3, 2, 1]);
});

test("an early child release does not close its parent", () => {
  const scope = new Scope();
  scope.child().dispose();
  assert.equal(scope.closed, false);
  scope.dispose();
  assert.equal(scope.child().closed, true);
});

test("cleanup continues after failures and immediately releases late resources", () => {
  const scope = new Scope();
  let count = 0;
  scope.defer(() => count++);
  scope.defer(() => { throw new Error("failed"); });
  assert.throws(() => scope.dispose(), AggregateError);
  scope.defer(() => count++);
  assert.equal(count, 2);
});
