import type { designFrames } from "@game-studio-lite/designer/model";
import type { Layer } from "./layout-view.js";
import type { World } from "./motion.js";

export { createLayoutView } from "./layout-view.js";
export type Frames = ReturnType<typeof designFrames>;

/** 同一份显式绑定用于审阅、验收和导出。只有开发方案决定角色，图形和名称不参与推断。 */
export function resolveLayout(raw: unknown, frames: Frames) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw Error("layout 必须是对象");
  const layout = raw as Record<string, unknown>;
  for (const key of Object.keys(layout)) {
    if (!["frame", "speed", "gravity", "jump", "player", "walls", "hazards", "pickups", "exit", "decor"].includes(key)) {
      throw Error(`layout 不支持字段 ${key}`);
    }
  }
  const frame = frames.find(f => f.id === layout.frame);
  if (!frame) throw Error("找不到已保存的画框，请核对 layout.frame 与设计任务的 ID");
  const { width, height, items } = frame;
  if (width < 160 || width > 1920 || height < 120 || height > 1080) {
    throw Error("画框需要宽 160–1920、高 120–1080 像素");
  }
  const source = new Map(items.map(item => [item.id, item]));
  const bound = new Map<string, Layer>();
  function bind(id: unknown, role: Layer["role"], index = 0) {
    if (typeof id !== "string" || !source.has(id)) throw Error(`${role} 引用了画框内不可用的对象：${String(id)}`);
    const { style, box } = source.get(id)!;
    if (bound.has(id)) throw Error(`不能重复绑定对象：${id}`);
    if (style.kind === "text" && role !== "decor") throw Error(`文字只能用作装饰：${id}`);
    bound.set(id, { role, index, box, style });
    return box;
  }
  function group(role: "walls" | "hazards" | "pickups" | "decor") {
    const ids = layout[role];
    if (!Array.isArray(ids) || ids.length > 64) throw Error(`layout.${role} 需要 0–64 个对象 ID`);
    return ids.map((id, i) => bind(id, role, i));
  }
  const { speed, gravity, jump } = layout;
  if (typeof speed !== "number" || typeof gravity !== "number" || typeof jump !== "number") {
    throw Error("请填写速度、重力与跳跃参数");
  }
  const world: World = { width, height, speed, gravity, jump, player: bind(layout.player, "player"),
    exit: bind(layout.exit, "exit"), walls: group("walls"), hazards: group("hazards"), pickups: group("pickups") };
  if ("decor" in layout) group("decor");
  // 图层按画稿顺序，收集位按方案顺序，不随编辑器中的前移/后移改变含义。
  const bindings = items.flatMap(({ id, name }) => {
    const layer = bound.get(id);
    return layer ? [{ id, name, layer }] : [];
  });
  return { frame, world, bindings, layers: bindings.map(b => b.layer) };
}
