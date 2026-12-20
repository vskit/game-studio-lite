import { isDeepStrictEqual } from "node:util";
import { evaluate, type AcceptanceDriver, type parseSpec } from "game-framework-lite/acceptance";

type Spec = ReturnType<typeof parseSpec>;
type Snapshot = Readonly<Record<string, number | boolean | string | null>>;

/** 只观察 Runtime 实际请求的检查点，不另写录像解码、步进或断言逻辑。 */
async function observe<I>(spec: Spec, driver: AcceptanceDriver<I>) {
  const trace: { at: number; state: Snapshot }[] = [];
  const report = await evaluate(spec, {
    decode: value => driver.decode(value),
    async create(seed) {
      const game = await driver.create(seed);
      let at = 0;
      return {
        advance(inputs) { game.advance(inputs); at++; },
        snapshot() {
          const state = { ...game.snapshot() };
          trace.push({ at, state });
          return state;
        },
        dispose() { game.dispose(); },
      };
    },
  });
  return { result: report.cases[0]!, trace };
}

type Run = Awaited<ReturnType<typeof observe>>;

// 预期只约束作者关心的字段；确定性还要比较未写入 expect 的快照字段。
function firstDifference(first: Run, second: Run) {
  for (let i = 0; i < Math.max(first.trace.length, second.trace.length); i++) {
    const a = first.trace[i], b = second.trace[i];
    if (!a || !b) return { at: (a ?? b)!.at, field: "checkpoint", first: !!a, second: !!b };
    for (const field of new Set([...Object.keys(a.state), ...Object.keys(b.state)])) {
      const left = Object.hasOwn(a.state, field) ? a.state[field] : { missing: true };
      const right = Object.hasOwn(b.state, field) ? b.state[field] : { missing: true };
      if (!isDeepStrictEqual(left, right)) return { at: a.at, field, first: left, second: right };
    }
  }
  if (!isDeepStrictEqual(first.result, second.result)) {
    return { at: Math.min(first.result.at, second.result.at), field: "result", first: first.result, second: second.result };
  }
  return null;
}

export async function runSuite<I>(spec: Spec, driver: AcceptanceDriver<I>) {
  const cases = [];
  for (const scenario of spec.cases) {
    const single = { ...spec, cases: [scenario] };
    const first = await observe(single, driver);
    const second = await observe(single, driver);
    const difference = firstDifference(first, second);
    cases.push({
      name: scenario.name, ok: first.result.ok && second.result.ok && !difference,
      deterministic: !difference, difference, ...first,
      ...(difference ? { repeat: second } : {}),
    });
  }
  const passed = cases.filter(c => c.ok).length;
  return { ok: passed === cases.length, passed, total: cases.length, cases };
}
