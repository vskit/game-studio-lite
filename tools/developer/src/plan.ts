import { evaluate, parseSpec, type AcceptanceDriver } from "game-framework-lite/acceptance";
import { createGame, type Game, type Phase } from "./model.js";

function object(value: unknown, path: string, keys?: string[]) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error(`${path} 必须是对象`);
  for (const key of Object.keys(value)) {
    if (keys && !keys.includes(key)) throw Error(`${path} 不支持字段 ${key}`);
  }
  return value as Record<string, unknown>;
}

function list(value: unknown, path: string, max: number) {
  if (!Array.isArray(value) || !value.length || value.length > max) throw Error(`${path} 需要 1–${max} 项`);
  return value as unknown[];
}

function text(value: unknown, path: string) {
  if (typeof value !== "string" || !value.trim()) throw Error(`${path} 需要非空文本`);
  return value.trim();
}

function register(value: unknown, ids: Set<string>) {
  const id = text(value, "id");
  if (!/^[a-z][a-z0-9_-]{0,47}$/.test(id) || ids.has(id)) throw Error(`无效或重复的 id：${id}`);
  ids.add(id);
  return id;
}

/** 方案只能表达数据。禁止将模型输出、用户脚本或测试驱动作为代码加载。 */
export function parsePlan(raw: unknown, revision: string) {
  const plan = object(raw, "plan", ["version", "revision", "actions", "states", "spec"]);
  if (plan.version !== 1) throw Error("仅支持版本 1 的开发方案");
  if (plan.revision !== revision) throw Error("设计稿已变更，请重新核对方案和验收预期，再更新 revision");
  const spec = parseSpec(plan.spec);
  const actionIds = new Set<string>(), stateIds = new Set<string>();
  const actions = list(plan.actions, "actions", 12).map(value => {
    const a = object(value, "action", ["id", "label", "color"]);
    const id = register(a.id, actionIds);
    if (typeof a.color !== "string" || !/^#[a-fA-F0-9]{6}$/.test(a.color)) throw Error(`${id} 颜色无效`);
    return { id, label: text(a.label, "label"), color: a.color };
  });
  function action(id: unknown) {
    if (typeof id !== "string" || !actionIds.has(id)) throw Error(`未知操作：${String(id)}`);
    return id;
  }
  const states = list(plan.states, "states", 128).map(value => {
    const s = object(value, "state", ["id", "prompt", "on", "light", "after"]);
    const id = register(s.id, stateIds);
    const on = Object.fromEntries(Object.entries(object(s.on, `${id}.on`)).map(([key, target]) =>
      [action(key), target === null ? null : text(target, `${id}.on.${key}`)]));
    const phase: Phase = { id, prompt: text(s.prompt, "prompt"), on };
    if ("light" in s) {
      phase.light = action(s.light);
      if (!Object.hasOwn(on, phase.light)) throw Error(`${id} 的高亮操作不在 on 中`);
    }
    if ("after" in s) {
      const { ticks, to } = object(s.after, "after", ["ticks", "to"]);
      if (typeof ticks !== "number" || !Number.isSafeInteger(ticks) || ticks < 1 || ticks > 36000) {
        throw Error(`${id} 计时需要 1–36000 帧`);
      }
      phase.after = { ticks, to: text(to, "after.to") };
    }
    return phase;
  });
  const byId = new Map(states.map(s => [s.id, s]));
  const reachable = new Set([states[0]!.id]);
  for (const id of reachable) {
    const s = byId.get(id);
    if (!s) throw Error(`未知目标状态：${id}`);
    for (const next of [...Object.values(s.on), s.after?.to]) if (next) reachable.add(next);
  }
  for (const id of stateIds) if (!reachable.has(id)) throw Error(`无法到达状态：${id}`);
  if (!states.some(s => Object.values(s.on).some(Boolean))) throw Error("方案至少需要一个可用操作");
  const game: Game = { title: spec.title, goal: spec.goal, actions, states };
  const driver: AcceptanceDriver<string> = {
    decode: action,
    async create() {
      const model = createGame(game);
      return { advance: model.advance, snapshot: model.snapshot, dispose() {} };
    },
  };
  return { game, spec, driver };
}

export async function checkPlan(raw: unknown, revision: string) {
  const { game, spec, driver } = parsePlan(raw, revision);
  const report = await evaluate(spec, driver);
  if (!report.ok) throw Error(`玩法验收未通过：${JSON.stringify(report.cases.filter(c => !c.ok))}`);
  return { game, spec, report };
}
