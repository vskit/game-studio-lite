import { test } from "node:test";
import assert from "node:assert/strict";
import { peaks, start, step } from "./src/model.ts";

function wait(state, count) {
  for (let i = 0; i < count; i++) step(state);
}
function leap(state, ticks) {
  step(state, ["press"]);
  wait(state, ticks - 1);
  step(state, ["release"]);
  wait(state, 41);
}

test("从泰山逐简攀升，最后一笔落完才能封卷，封卷后输入不再前进", () => {
  const holds = [28, 35, 25, 30, 40, 27, 35, 23, 39, 32, 43];
  const s = start();
  assert.equal(peaks[0].name, "泰山");
  assert.equal(peaks.length, 12);
  for (const [i, ticks] of holds.entries()) {
    assert.ok(peaks[i + 1].height > peaks[i].height);
    leap(s, ticks);
    assert.equal(s.index, i + 1);
    assert.equal(s.phase, "landing");
    step(s, ["press", "release"]);
    wait(s, 35);
    assert.equal(s.phase, i === 10 ? "won" : "ready");
  }
  assert.equal(peaks[s.index].name, "珠穆朗玛峰");
  assert.equal(peaks[s.index].height, 8848.86);
  leap(s, 26);
  assert.equal(s.phase, "won");
  assert.equal(s.misses, 0);
});

test("短跳、过冲均退回黄山，不涂下一简；失败后可以重试", () => {
  const s = start();
  leap(s, 28);
  wait(s, 36);
  for (const t of [10, 60]) {
    leap(s, t);
    assert.equal(s.phase, "missed");
    assert.equal(s.index, 1);
    wait(s, 54);
    assert.equal(s.phase, "ready");
  }
  leap(s, 35);
  assert.equal(s.index, 2);
  assert.equal(s.misses, 2);
});

test("取消蓄力不跳；同帧点按从最短距离起步；回摆时仍能落地", () => {
  const s = start();
  step(s, ["press"]);
  wait(s, 27);
  step(s, ["cancel"]);
  assert.equal(s.phase, "ready");
  step(s, ["press", "release"]);
  assert.equal(s.distance, 100);
  wait(s, 95);
  leap(s, 92);
  assert.equal(s.index, 1);
});

test("下降时脚尖恰好落在华山右边缘判定为成功，超一档则落空", () => {
  for (const [distance, expected] of [[378, "landing"], [384, "missed"]]) {
    const s = { ...start(), index: 1, phase: "flying", age: 41, distance };
    step(s);
    assert.equal(s.phase, expected);
  }
});
