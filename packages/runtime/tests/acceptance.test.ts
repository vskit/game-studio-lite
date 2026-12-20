import assert from "node:assert/strict";
import test from "node:test";
import { evaluate, parseSpec, type AcceptanceDriver } from "../scripts/acceptance.ts";

function fixture() {
  return {
    version: 1, title: "计数", goal: "累加输入", controls: "输入数字", rules: ["每帧先乘十再加输入"],
    cases: [{
      name: "空帧及同帧顺序",
      tape: { seed: 1, ticks: 3, commands: [{ tick: 0, input: 2 }, { tick: 0, input: 3 }] },
      checkpoints: [{ at: 0, expect: { n: 1 } }, { at: 1, expect: { n: 15 } }, { at: 3, expect: { n: 1500 } }],
    }],
  };
}

function counter() {
  const calls = { created: 0, disposed: 0 };
  const driver: AcceptanceDriver<number> = {
    decode(raw) {
      if (typeof raw !== "number" || raw < 0) throw new Error("输入不是非负数");
      return raw;
    },
    async create(seed) {
      calls.created++;
      let n = seed;
      return {
        advance(inputs) {
          n *= 10;
          for (const input of inputs) {
            if (input === 99) throw new Error("推进失败");
            n += input;
          }
        },
        snapshot: () => ({ n }),
        dispose() { calls.disposed++; },
      };
    },
  };
  return { driver, calls };
}

test("spec rejects ambiguous or vacuous acceptance criteria before creating any game", () => {
  const raw = fixture();
  const item = raw.cases[0]!;
  for (const invalid of [
    { version: 2 }, { rules: ["  "] }, { cases: [] }, { typo: true }, { cases: [item, item] },
    { cases: [{ ...item, checkpoints: [{ at: 3, expect: {} }] }] },
    { cases: [{ ...item, checkpoints: [{ at: 3, expect: { n: [] } }] }] },
    { cases: [{ ...item, checkpoints: item.checkpoints.slice(0, 2) }] },
    { cases: [{ ...item, checkpoints: item.checkpoints.slice().reverse() }] },
    { cases: [{ ...item, tape: { ...item.tape, ticks: 100001 } }] },
  ]) assert.throws(() => parseSpec({ ...raw, ...invalid }));
});

test("acceptance compares initial and final states and keeps replay frame semantics", async () => {
  const { driver, calls } = counter();
  const spec = parseSpec(fixture());
  const report = await evaluate(spec, driver);
  assert.equal(report.ok, true);
  assert.equal(report.passed, 1);
  assert.deepEqual(await evaluate(spec, driver), report);
  assert.deepEqual(calls, { created: 2, disposed: 2 });
});

test("first mismatch, missing fields and driver failures are isolated and release their worlds", async () => {
  const { driver, calls } = counter();
  const raw = fixture();
  const item = raw.cases[0]!;
  const cases = [
    { ...item, name: "数值错误", checkpoints: [{ at: 1, expect: { n: 16 } }, item.checkpoints[2]] },
    { ...item, name: "字段缺失", checkpoints: [{ at: 3, expect: { missing: null } }] },
    ...[-1, 99].map(input => ({ ...item, name: String(input),
      tape: { ...item.tape, commands: [{ tick: 0, input }] } })),
    item,
  ];
  const report = await evaluate(parseSpec({ ...raw, cases }), driver);
  assert.equal(report.ok, false);
  assert.equal(report.passed, 1);
  assert.deepEqual(report.cases[0], { name: "数值错误", ok: false, at: 1, field: "n", expected: 16, actual: 15 });
  assert.match(report.cases[1]!.error!, /字段缺失/);
  assert.match(report.cases[2]!.error!, /非负数/);
  assert.match(report.cases[3]!.error!, /推进失败/);
  assert.equal(report.cases[4]!.ok, true);
  assert.deepEqual(calls, { created: 4, disposed: 4 });
});
