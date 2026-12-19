import assert from "node:assert/strict";
import test from "node:test";
import { FixedStep, InputTape, playback } from "game-framework-lite";
import { newGame, step } from "../examples/cloud-walk/src/model.ts";

test("云端漫步：固定输入在第 208 帧三星通关，30/60/120 Hz 回放逐帧一致", () => {
  const game = newGame();
  const tape = new InputTape(0);
  const expected = [];
  const commands = new Map([
    [0, ["right", "jump"]],
    [50, ["jump"]],
    [105, ["jump"]],
    [155, ["jump"]],
  ]);
  for (let tick = 0; tick < 208; tick++) {
    const inputs = commands.get(tick) ?? [];
    tape.record(inputs);
    step(game, inputs);
    expected.push(structuredClone(game));
  }
  assert.equal(expected.findIndex(frame => frame.status === "won") + 1, 208);
  assert.deepEqual(game.collected, [true, true, true]);
  assert.equal(game.y, 340);

  const recording = tape.snapshot();
  for (const fps of [30, 60, 120]) {
    const replay = newGame();
    const frames = playback(recording);
    const clock = new FixedStep(60);
    let tick = 0;
    for (let i = 0; i < recording.ticks * fps / clock.hz; i++) {
      clock.advance(1 / fps, () => {
        step(replay, frames.next().value);
        assert.deepEqual(replay, expected[tick], `${fps} Hz，第 ${tick + 1} 帧`);
        tick++;
      });
    }
    assert.equal(tick, recording.ticks);
    assert.equal(frames.next().done, true);
  }
});

test("云端漫步：走出平台会跌落，结束后不再接受指令", () => {
  const game = newGame();
  step(game, ["right"]);
  for (let tick = 1; tick < 60; tick++) step(game, []);
  assert.equal(game.status, "lost");
  const end = structuredClone(game);
  step(game, ["left", "jump"]);
  assert.deepEqual(game, end);
});

test("云端漫步：不能在空中连跳，松开方向后可垂直落回云面", () => {
  const game = newGame();
  step(game, ["right", "jump"]);
  const x = game.x;
  step(game, ["stop", "jump"]);
  assert.equal(game.vy, -11.5);
  for (let tick = 2; tick < 60; tick++) step(game, []);
  assert.equal(game.x, x);
  assert.equal(game.y, newGame().y);
  assert.equal(game.grounded, true);
});
