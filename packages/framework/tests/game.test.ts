import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../runtime/index.ts";

function gate() {
  let open!: () => void;
  const ready = new Promise<void>(resolve => { open = resolve; });
  return { open, ready };
}

test("plugins outlive worlds; only a fully entered world updates", async () => {
  const pending = gate();
  const calls: string[] = [];
  const game = new Game(calls).use((log, scope) => {
    scope.defer(() => log.push("plugin released"));
  });
  const loading = game.replace({
    modules: [({ scope }) => {
      scope.defer(() => calls.push("module released"));
      return [({ scope, services, clock }) => {
        scope.defer(() => services.push("controller released"));
        clock.after(scope, 1, () => services.push("timer"));
        return () => services.push("update");
      }];
    }],
    async enter() {
      await pending.ready;
      calls.push("entered");
    },
  });
  await new Promise(resolve => setImmediate(resolve));
  game.step(1);
  assert.deepEqual(calls, []);
  pending.open();
  assert.equal(await loading, true);
  game.step(1);
  await game.replace({ modules: [] });
  game.step(1);
  game.dispose();
  assert.deepEqual(calls, [
    "entered", "timer", "update", "controller released", "module released", "plugin released",
  ]);
  await assert.rejects(game.replace({ modules: [] }), /disposed/);
});

test("a newer request supersedes a pending loader immediately and releases late assets", async () => {
  const pending = gate();
  const game = new Game({});
  const calls: string[] = [];
  const first = game.replace({
    modules: [async ({ scope }) => {
      await pending.ready;
      scope.defer(() => calls.push("released"));
      return [() => { calls.push("stale controller"); }];
    }],
    enter() { calls.push("stale enter"); },
  });
  const next = game.replace({ modules: [], enter() { calls.push("current"); } });
  assert.equal(await first, false);
  assert.equal(await next, true);
  pending.open();
  await pending.ready;
  assert.deepEqual(calls, ["current", "released"]);
});

test("load failure rolls back initialized modules and permits retry", async () => {
  const game = new Game({});
  let released = 0;
  await assert.rejects(game.replace({
    modules: [
      ({ scope }) => { scope.defer(() => released++); },
      async () => { throw new Error("missing prefab"); },
    ],
    enter() { assert.fail("entered broken world"); },
  }), /missing prefab/);
  assert.equal(released, 1);
  assert.equal(await game.replace({ modules: [] }), true);
});

test("disposing during a tick skips remaining controllers", async () => {
  const game = new Game({});
  await game.replace({
    modules: [() => [
      () => () => game.dispose(),
      () => () => assert.fail("stale update"),
    ]],
  });
  game.step(1);
});

test("closing a controller detaches only its update, even when two owners share a function", async () => {
  let updates = 0;
  const shared = () => { updates++; };
  const game = new Game({});
  await game.replace({ modules: [() => [
    ({ clock, scope }) => {
      clock.after(scope, 2, () => scope.dispose());
      return shared;
    },
    () => shared,
  ]] });
  game.step(1);
  assert.equal(updates, 2);
  game.step(1);
  assert.equal(updates, 3);
  game.dispose();
});

test("failed plugins report the original error as well as rollback errors", () => {
  const game = new Game({});
  const failed = new Error("install");
  assert.throws(() => game.use((_, scope) => {
    scope.defer(() => { throw new Error("rollback"); });
    throw failed;
  }), (error: unknown) => error instanceof AggregateError && error.errors[0] === failed &&
    error.errors[1] instanceof AggregateError);
  game.dispose();
});
