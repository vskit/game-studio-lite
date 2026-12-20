import assert from "node:assert/strict";
import test from "node:test";
import { AssetManager, Scope } from "../runtime/index.ts";

test("concurrent owners share one load; only the last exit releases the asset", async () => {
  const a = new Scope(), b = new Scope();
  let created = 0;
  const freed: number[] = [];
  const assets = new AssetManager(() => ++created, id => freed.push(id));
  assert.deepEqual(await Promise.all([assets.acquire(a, "boat"), assets.acquire(b, "boat")]), [1, 1]);
  a.dispose();
  assert.equal(freed.length, 0);
  b.dispose();
  assert.deepEqual(freed, [1]);
  assert.equal(assets.size, 0);
});

test("a late result is destroyed without evicting a new request for the same key", async () => {
  let finish!: (n: number) => void;
  const pending = new Promise<number>(resolve => { finish = resolve; });
  let first = true;
  const freed: number[] = [];
  const assets = new AssetManager(() => {
    if (!first) return 2;
    first = false;
    return pending;
  }, value => freed.push(value));
  const old = new Scope(), current = new Scope();
  const stale = assets.acquire(old, "boat");
  old.dispose();
  assert.equal(await assets.acquire(current, "boat"), 2);
  finish(1);
  await assert.rejects(stale, /disposed/);
  assert.deepEqual(freed, [1]);
  assert.equal(assets.size, 1);
  current.dispose();
  assert.deepEqual(freed, [1, 2]);
});

test("failed loads are evicted and can be retried", async () => {
  const owner = new Scope();
  let tries = 0;
  const assets = new AssetManager(() => {
    if (!tries++) throw new Error("missing");
    return 1;
  }, () => {});
  await assert.rejects(assets.acquire(owner, "boat"), /missing/);
  assert.equal(assets.size, 0);
  assert.equal(await assets.acquire(owner, "boat"), 1);
  owner.dispose();
});

test("asset groups deduplicate, report progress and roll back only their own leases", async () => {
  const scope = new Scope();
  const freed: string[] = [], progress: string[] = [];
  const manager = new AssetManager((key: string) => {
    if (key === "bad") throw new Error("missing");
    return key;
  }, key => freed.push(key));
  const keys = await manager.acquireGroup(scope, ["a", "b", "a"], (n, total, key) => progress.push(`${key}:${n}/${total}`));
  assert.deepEqual([...keys], [["a", "a"], ["b", "b"]]);
  assert.deepEqual(progress, ["a:1/2", "b:2/2"]);
  await assert.rejects(manager.acquireGroup(scope, ["a", "c", "bad"]), /missing/);
  assert.deepEqual(freed, ["c"]);
  assert.equal(manager.size, 2);
  scope.dispose();
  assert.deepEqual(freed.sort(), ["a", "b", "c"]);
});

test("a cancelled group rejects before a late texture finishes, without reporting progress", async () => {
  let finish!: (value: number) => void;
  let free!: (value: number) => void;
  const released = new Promise<number>(resolve => { free = resolve; });
  const scope = new Scope();
  const manager = new AssetManager(() => new Promise<number>(resolve => { finish = resolve; }), free);
  const pending = manager.acquireGroup(scope, ["texture"], () => assert.fail("late progress"));
  scope.dispose();
  await assert.rejects(pending, /disposed/);
  assert.equal(manager.size, 0);
  finish(9);
  assert.equal(await released, 9);
});

test("cancelling one pending lease settles it promptly and leaves the shared load alive", async () => {
  const a = new Scope(), b = new Scope();
  let finish!: (value: string) => void;
  const freed: string[] = [];
  const assets = new AssetManager(() => new Promise<string>(resolve => { finish = resolve; }), s => freed.push(s));
  const cancelled = assets.acquire(a, "shared");
  const active = assets.acquire(b, "shared");
  a.dispose();
  const outcome = await Promise.race([
    cancelled.then(() => "unexpected success", error => error.message),
    new Promise<string>(resolve => setImmediate(() => resolve("still waiting"))),
  ]);
  finish("sheet");
  assert.equal(await active, "sheet");
  assert.deepEqual(freed, []);
  b.dispose();
  assert.deepEqual(freed, ["sheet"]);
  assert.equal(outcome, "Asset owner disposed");
});

test("disposing during group progress stops notifications and releases each asset once", async () => {
  const owner = new Scope();
  const freed: string[] = [], progress: number[] = [];
  const assets = new AssetManager((key: string) => key, item => freed.push(item));
  await assert.rejects(assets.acquireGroup(owner, ["a", "b"], n => {
    progress.push(n);
    owner.dispose();
  }), /disposed/);
  assert.deepEqual(progress, [1]);
  assert.deepEqual(freed.sort(), ["a", "b"]);
  assert.equal(assets.size, 0);
});
