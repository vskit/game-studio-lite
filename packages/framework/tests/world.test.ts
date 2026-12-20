import test from "node:test";
import assert from "node:assert/strict";
import { Camera2D, Entities, Scope } from "../runtime/index.ts";

test("entity updates skip removals, defer spawns, and stop on world disposal", () => {
  const scope = new Scope();
  const entities = new Entities<string>(scope);
  const a = entities.spawn("a");
  const b = entities.spawn("b");
  const calls: string[] = [];
  b.scope.defer(() => calls.push("removed"));
  entities.forEach(entry => {
    calls.push(entry.data);
    b.remove();
    entities.spawn("c");
  });
  assert.deepEqual(calls, ["a", "removed"]);
  assert.equal(entities.get(b.id), undefined);
  assert.equal(entities.size, 2);
  b.remove();
  scope.dispose();
  assert.ok(a.scope.closed);
  assert.equal(entities.size, 0);
  assert.throws(() => entities.spawn("late"), /disposed/);
});

test("camera follows and round-trips both world conventions", () => {
  for (const axis of ["up", "down"] as const) {
    const camera = new Camera2D(800, 1600, axis);
    camera.follow({ x: 200, y: 400 }, 0.5);
    const point = { x: 0, y: 300 };
    const screen = camera.project(point);
    assert.deepEqual(screen, { x: 300, y: axis === "up" ? 700 : 900 });
    assert.deepEqual(camera.unproject(screen), point);
  }
  assert.throws(() => new Camera2D(0, 640), RangeError);
});
