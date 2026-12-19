import assert from "node:assert/strict";
import test from "node:test";
import { createClimb, HZ, result, SLOTS } from "../examples/sprout/src/model.ts";
import { createSession } from "../examples/sprout/src/session.ts";

test("云芽跳跳：框架固定输入在第 49、98 帧先后踩中两座岛心", () => {
  const tape = {
    seed: 2026, ticks: 98,
    commands: [
      { tick: 0, input: 1 }, { tick: 22, input: 0 },
      { tick: 49, input: -1 }, { tick: 74, input: 0 },
    ],
  };
  const replay = createSession(0, tape);
  const { state } = replay;
  for (let i = 0; i < 48; i++) replay.frame(1 / HZ);
  assert.equal(state.x, 310);
  assert.equal(state.landed, 0);
  replay.frame(1 / HZ);
  assert.equal(state.stars, 1);
  assert.equal(state.landed, 1);
  assert.equal(state.y, 92);
  assert.ok(state.vy > 0);
  for (let i = 49; i < 98; i++) replay.frame(1 / HZ);
  assert.deepEqual(result(state), { ticks: 98, height: 25, islands: 2, stars: 2, x: 185, over: false });
  assert.ok(replay.done());
});

test("边缘落脚自动弹起但不摘星，起跳岛不再参与碰撞", () => {
  const run = createClimb(2026);
  for (let i = 0; i < 49; i++) run.step(i === 0 ? [1] : i === 12 ? [0] : []);
  assert.equal(run.state.landed, 1);
  assert.equal(run.state.islands[0].id, 1);
  assert.equal(run.state.stars, 0);
  assert.ok(run.state.vy > 0);
});

test("穿过侧边、暂停、跌落与回放：第 75 帧结算，暂停时不记录输入", () => {
  const live = createSession(2026);
  live.steer(-1);
  for (let i = 0; i < 41; i++) live.frame(1 / HZ);
  assert.equal(live.state.x, 395);
  live.pause(true);
  live.steer(1);
  live.frame(5);
  assert.equal(live.state.tick, 41);
  live.pause(false);
  for (let i = 41; i < 74; i++) live.frame(1 / HZ);
  assert.equal(live.state.over, false);
  live.frame(1 / HZ);
  assert.equal(live.state.over, true);
  assert.equal(result(live.state).height, 16);
  assert.deepEqual(live.recording().commands, [{ tick: 0, input: -1 }, { tick: 41, input: 0 }]);
  const replay = createSession(0, live.recording());
  for (let i = 0; i < 40; i++) replay.frame(1 / 30);
  assert.deepEqual(replay.state, live.state);
});

test("原示例 24 跳基准：1154 帧、248 米、24 颗星，跨刷新率回放一致", () => {
  const live = createSession(2026);
  const expected = [];
  for (let i = 0; i < 1154; i++) {
    const distance = live.state.islands[1].x - live.state.x;
    live.steer(Math.abs(distance) <= 2.5 ? 0 : Math.sign(distance));
    live.frame(1 / HZ);
    expected.push(result(live.state));
  }
  assert.deepEqual(result(live.state), {
    ticks: 1154, height: 248, islands: 24, stars: 24, x: 100, over: false,
  });
  assert.equal(live.state.islands.length, SLOTS);
  for (const fps of [30, 60, 120]) {
    const replay = createSession(0, live.recording());
    replay.steer(-1);
    for (let frame = 0; frame < expected.length * fps / HZ; frame++) {
      replay.frame(1 / fps);
      const tick = replay.state.tick;
      if (tick) assert.deepEqual(result(replay.state), expected[tick - 1], `${fps} Hz，第 ${tick} 帧`);
    }
    assert.deepEqual(replay.state, live.state);
  }
});
