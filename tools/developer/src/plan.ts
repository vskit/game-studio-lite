import { evaluate, parseSpec, type AcceptanceDriver } from "game-framework-lite/acceptance";
import { createGame, type Game, type Phase } from "./model.js";
import { commands, createMotion, overlaps, type MotionGame, type World } from "./motion.js";
import { resolveLayout, type Frames } from "./layout.js";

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

function integer(value: unknown, path: string, min: number, max: number) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw Error(`${path} 需要 ${min}–${max} 的整数`);
  }
  return value;
}

function parseWorld(raw: unknown): World {
  const w = object(raw, "world", ["width", "height", "player", "speed", "gravity", "jump",
    "walls", "hazards", "pickups", "exit"]);
  const width = integer(w.width, "width", 160, 1920);
  const height = integer(w.height, "height", 120, 1080);
  const speed = integer(w.speed, "speed", 1, 32);
  const gravity = integer(w.gravity, "gravity", 0, 8);
  const jump = integer(w.jump, "jump", gravity ? gravity + 1 : 0, gravity ? 48 : 0);
  function rect(value: unknown, name: string) {
    const r = object(value, name, ["x", "y", "width", "height"]);
    const x = integer(r.x, `${name}.x`, 0, width - 1);
    const y = integer(r.y, `${name}.y`, 0, height - 1);
    return { x, y, width: integer(r.width, `${name}.width`, 1, width - x),
      height: integer(r.height, `${name}.height`, 1, height - y) };
  }
  function rects(key: string) {
    const items = w[key];
    if (!Array.isArray(items) || items.length > 64) throw Error(`${key} 需要 0–64 个矩形`);
    return items.map((r, i) => rect(r, `${key}[${i}]`));
  }
  const player = rect(w.player, "player"), exit = rect(w.exit, "exit");
  const walls = rects("walls"), hazards = rects("hazards"), pickups = rects("pickups");
  if ([...walls, ...hazards, ...pickups, exit].some(r => overlaps(player, r))) {
    throw Error("玩家出生位置不能与其他物体重叠");
  }
  if ([...hazards, ...pickups, exit].some(r => walls.some(wall => overlaps(wall, r)))) {
    throw Error("危险区、收集物和出口不能与墙体重叠");
  }
  return { width, height, speed, gravity, jump, player, walls, hazards, pickups, exit };
}

/** 方案只能表达数据。禁止将模型输出、用户脚本或测试驱动作为代码加载。 */
export function parsePlan(raw: unknown, revision: string, frames: Frames = []) {
  const { version } = object(raw, "plan");
  if (version !== 1 && version !== 2) throw Error("仅支持版本 1 和 2 的开发方案");
  const plan = object(raw, "plan", ["version", "revision", "spec", ...(version === 1 ? ["actions", "states"] : ["world", "layout"])]);
  if (plan.revision !== revision) throw Error("设计稿已变更，请重新核对方案和验收预期，再更新 revision");
  const spec = parseSpec(plan.spec);
  if (version === 2) {
    if (("world" in plan) === ("layout" in plan)) throw Error("移动方案必须且只能选择 world 或 layout 之一");
    const layout = "layout" in plan ? resolveLayout(plan.layout, frames) : undefined;
    const world = parseWorld(layout?.world ?? plan.world);
    if (!spec.cases.some(c => c.checkpoints.at(-1)?.expect.state === "won")) {
      throw Error("移动方案至少需要一条最终断言 state 为 won 的通关用例");
    }
    const allowed = commands(world);
    const game: MotionGame = { title: spec.title, goal: spec.goal, controls: spec.controls, world };
    const driver: AcceptanceDriver<string> = {
      decode(input) {
        if (typeof input !== "string" || !allowed.includes(input)) throw Error(`未知移动操作：${String(input)}`);
        return input;
      },
      async create() { return { ...createMotion(world), dispose() {} }; },
    };
    return { game, spec, driver, layers: layout?.layers };
  }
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

export async function checkPlan(raw: unknown, revision: string, frames: Frames = []) {
  const { game, spec, driver, layers } = parsePlan(raw, revision, frames);
  const report = await evaluate(spec, driver);
  if (!report.ok) throw Error(`玩法验收未通过：${JSON.stringify(report.cases.filter(c => !c.ok))}`);
  return { game, spec, report, layers };
}
