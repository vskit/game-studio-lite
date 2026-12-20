import { parseReplay, playback, type Replay } from "../runtime/index.ts";

type Scalar = string | number | boolean | null;
type Snapshot = Readonly<Record<string, Scalar>>;
type Scenario = {
  name: string;
  tape: Replay<unknown>;
  checkpoints: { at: number; expect: Snapshot }[];
};

/** 由每个游戏提供薄适配层。验收器只驱动公开输入，不直接修改游戏状态。 */
export interface AcceptanceDriver<Input> {
  decode(raw: unknown): Input;
  create(seed: number): Promise<{
    advance(inputs: readonly Input[]): void;
    snapshot(): Snapshot;
    dispose(): void;
  }>;
}

function object(value: unknown, path: string, keys?: string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${path} 需要对象`);
  if (keys) {
    for (const key of Object.keys(value)) {
      if (!keys.includes(key)) throw new Error(`${path}.${key} 不是支持的字段`);
    }
  }
  return value as Record<string, unknown>;
}

function text(value: unknown, path: string) {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${path} 需要非空文本`);
  return value.trim();
}

function list(value: unknown, path: string) {
  if (!Array.isArray(value) || !value.length) throw new Error(`${path} 需要非空数组`);
  return value as unknown[];
}

function scalar(value: unknown): value is Scalar {
  return value === null || typeof value === "string" || typeof value === "boolean" || Number.isFinite(value);
}

/** brief 只读 JSON，不导入游戏代码。输入内容是否合法留给 accept 阶段的游戏解码器判断。 */
export function parseSpec(raw: unknown) {
  const spec = object(raw, "spec", ["version", "title", "goal", "controls", "rules", "cases"]);
  if (spec.version !== 1) throw new Error("spec.version 必须为 1");
  const title = text(spec.title, "title");
  const goal = text(spec.goal, "goal");
  const controls = text(spec.controls, "controls");
  const rules = list(spec.rules, "rules").map((rule, i) => text(rule, `rules[${i}]`));
  const names = new Set<string>();
  let total = 0;
  const cases = list(spec.cases, "cases").map((item, i): Scenario => {
    const path = `cases[${i}]`;
    const row = object(item, path, ["name", "tape", "checkpoints"]);
    const name = text(row.name, `${path}.name`);
    if (names.has(name)) throw new Error(`重复的验收名称：${name}`);
    names.add(name);
    let tape: Replay<unknown>;
    try {
      tape = parseReplay(row.tape, input => input);
    } catch (error) {
      throw new Error(`${path}.tape: ${String(error)}`);
    }
    total += tape.ticks;
    if (total > 500_000) throw new Error("验收总帧数不能超过 500000");
    let previous = -1;
    const checkpoints = list(row.checkpoints, `${path}.checkpoints`).map((point, j) => {
      const location = `${path}.checkpoints[${j}]`;
      const { at, expect } = object(point, location, ["at", "expect"]);
      if (typeof at !== "number" || !Number.isSafeInteger(at) || at <= previous || at > tape.ticks) {
        throw new Error(`${location}.at 必须严格递增且在 0..${tape.ticks} 内`);
      }
      previous = at;
      const fields = object(expect, `${location}.expect`);
      if (!Object.keys(fields).length) throw new Error(`${location}.expect 不能为空`);
      for (const [key, value] of Object.entries(fields)) {
        if (!key.trim() || !scalar(value)) throw new Error(`${location}.expect.${key} 需要 JSON 标量`);
      }
      return { at, expect: fields as Snapshot };
    });
    if (previous !== tape.ticks) throw new Error(`${path} 缺少第 ${tape.ticks} 帧的最终断言`);
    return { name, tape, checkpoints };
  });
  return { version: 1, title, goal, controls, rules, cases };
}

/** 一条用例一个全新世界。每条只报告首个不一致的检查点，避免后续连锁错误淹没原因。 */
async function runCase<I>({ name, tape, checkpoints }: Scenario, driver: AcceptanceDriver<I>) {
  let at = 0;
  try {
    const decoded = parseReplay(tape, value => driver.decode(value));
    const game = await driver.create(tape.seed);
    try {
      const frames = playback(decoded);
      for (const point of checkpoints) {
        // at 是已执行的步数；tick: 0 的指令在 at: 0 之后、at: 1 之前消费。
        while (at < point.at) {
          const frame = frames.next();
          if (frame.done) throw new Error("录像提前结束");
          game.advance(frame.value);
          at++;
        }
        const state = game.snapshot();
        for (const [field, expected] of Object.entries(point.expect)) {
          const actual = state[field];
          if (!Object.hasOwn(state, field) || !scalar(actual)) {
            return { name, ok: false, at, field, expected, error: "快照字段缺失或不是 JSON 标量" };
          }
          if (actual !== expected) return { name, ok: false, at, field, expected, actual };
        }
      }
      return { name, ok: true, at };
    } finally {
      game.dispose();
    }
  } catch (error) {
    return { name, ok: false, at, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function evaluate<I>(spec: ReturnType<typeof parseSpec>, driver: AcceptanceDriver<I>) {
  const cases = [];
  for (const scenario of spec.cases) cases.push(await runCase(scenario, driver));
  const passed = cases.filter(item => item.ok).length;
  return { ok: passed === cases.length, passed, total: cases.length, cases };
}
