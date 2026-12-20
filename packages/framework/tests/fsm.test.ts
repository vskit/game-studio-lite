import test from "node:test";
import assert from "node:assert/strict";
import { StateMachine } from "../runtime/index.ts";

test("unsupported actions cannot revive a terminal state", () => {
  const machine = new StateMachine<"play" | "done", "finish" | "start">("play", {
    play: { finish: "done" }, done: {},
  });
  assert.equal(machine.send("finish"), true);
  assert.equal(machine.send("start"), false);
  assert.equal(machine.state, "done");
});
