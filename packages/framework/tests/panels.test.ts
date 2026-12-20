import assert from "node:assert/strict";
import test from "node:test";
import { Panels, Scope } from "../runtime/index.ts";

test("panels are unique per parent and close descendants on world exit", () => {
  const owner = new Scope();
  const panels = new Panels<string>(owner);
  const exits: string[] = [];
  const hud = panels.open("hud", parent => {
    parent.scope.defer(() => exits.push("hud"));
    parent.children.open("pause", child => child.scope.defer(() => exits.push("pause")));
  });
  assert.equal(panels.open("hud", () => assert.fail("duplicate")), hud);
  owner.dispose();
  assert.equal(panels.size, 0);
  assert.equal(hud.children.size, 0);
  assert.deepEqual(exits, ["pause", "hud"]);
  assert.throws(() => panels.open("new", () => {}), /disposed/);
});

test("a failed mount rolls back; stale close handles cannot close a replacement", () => {
  const panels = new Panels<string>(new Scope());
  assert.throws(() => panels.open("dialog", () => { throw new Error("mount"); }), /mount/);
  assert.equal(panels.size, 0);
  const first = panels.open("dialog", () => {});
  panels.close("dialog");
  const next = panels.open("dialog", () => {});
  first.close();
  assert.equal(next.scope.closed, false);
});
