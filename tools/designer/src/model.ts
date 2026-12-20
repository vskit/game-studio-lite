import type { Box, Point, Sketch, SketchItem } from "@game-studio-lite/protocol";
import { bounds, label, moveItem, shapes } from "./document.js";

export type Shape = keyof typeof shapes;
export type Brush = "pen" | "marker" | "dashed";
export type Grid = "dots" | "lines" | "cross" | "paper" | "none";

interface Erasure {
  width: number;
  height: number;
  radius: number;
  points: Point[];
}

/** 视口缩放时按二倍级别调整可见网格。绘制和吸附都使用这个世界坐标间距。 */
export function gridStep(zoom: number) {
  return 24 * 2 ** Math.ceil(Math.log2(.65 / zoom));
}

/** 通用几何只存一份。编辑器特有的关系用稳定 ID 表示，不依赖数组顺序。 */
interface Details {
  id: string;
  sceneId?: string;
  groups?: string[];
  angle?: number;
  caption?: string;
  start?: string;
  end?: string;
  parent?: string;
  frameId?: string;
  fill?: string;
  weight?: number;
  fontSize?: number;
  diamond?: boolean;
  shape?: Shape;
  line?: boolean;
  brush?: Brush;
  erasures?: Erasure[];
}
export type Item = SketchItem & { designer: Details };
export type Ids = ReadonlySet<string>;
export const idOf = (item: Item) => item.designer.id;
export const center = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const inside = (b: Box, p: Point, pad = 0) => p.x >= b.x - pad && p.x <= b.x + b.width + pad &&
  p.y >= b.y - pad && p.y <= b.y + b.height + pad;
export const rectangle = (a: Point, b: Point) => ({
  x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y),
});
export const create = (item: SketchItem): Item => ({ ...item, designer: { id: crypto.randomUUID() } });
export const detail = (item: Item, values: Partial<Details>): Item =>
  ({ ...item, designer: { ...item.designer, ...values } });

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function validErasure(value: unknown) {
  const cut = record(value);
  return [cut.width, cut.height, cut.radius].every(n => typeof n === "number" && Number.isFinite(n) && n > 0) &&
    Array.isArray(cut.points) && cut.points.length > 0 &&
    cut.points.every(p => Number.isFinite(p?.x) && Number.isFinite(p?.y));
}

function readItem(item: SketchItem): Item {
  if ("designer" in item) {
    const d = record(item.designer);
    if (typeof d.id !== "string" || !d.id ||
      ("shape" in d && (typeof d.shape !== "string" || !Object.hasOwn(shapes, d.shape))) ||
      ("brush" in d && (typeof d.brush !== "string" || !["pen", "marker", "dashed"].includes(d.brush))) ||
      ("line" in d && typeof d.line !== "boolean") ||
      ("erasures" in d && (!Array.isArray(d.erasures) || !d.erasures.every(validErasure))) ||
      ["caption", "start", "end", "parent", "frameId", "fill", "sceneId"].some(k => k in d && typeof d[k] !== "string") ||
      ["angle", "weight", "fontSize"].some(k => k in d && !Number.isFinite(d[k])) ||
      ("groups" in d && (!Array.isArray(d.groups) || d.groups.some(g => typeof g !== "string")))) {
      throw new Error("对象编辑信息无效，已停止打开以保护原稿");
    }
    return item as Item;
  }
  // 旧稿的通用坐标由旧版保存时投影。保留原始扩展，不再用它覆盖新的编辑。
  const raw = record(item.excalidraw);
  if (typeof raw.id !== "string" || !raw.id) return create(item);
  const d: Details = { id: raw.id };
  if (Array.isArray(raw.groupIds)) d.groups = raw.groupIds.filter(g => typeof g === "string");
  if (typeof raw.angle === "number" && Number.isFinite(raw.angle)) d.angle = raw.angle;
  if (typeof raw.frameId === "string") d.frameId = raw.frameId;
  if (typeof raw.containerId === "string") d.parent = raw.containerId;
  if (typeof raw.backgroundColor === "string") d.fill = raw.backgroundColor;
  if (typeof raw.strokeWidth === "number") d.weight = raw.strokeWidth;
  if (typeof raw.fontSize === "number") d.fontSize = raw.fontSize;
  if (raw.type === "diamond") d.diamond = true;
  if (item.kind === "rect" || item.kind === "ellipse") d.caption = "";
  if (item.kind === "arrow") {
    const start = record(raw.startBinding).elementId, end = record(raw.endBinding).elementId;
    if (typeof start === "string") d.start = start;
    if (typeof end === "string") d.end = end;
  }
  return { ...item, designer: d };
}

export function loadItems(sketch: Sketch): Item[] {
  const items = sketch.items.map(readItem);
  if (new Set(items.map(idOf)).size !== items.length) throw new Error("画布对象 ID 重复，无法安全编辑");
  return items.map((item, i) => sketch.items[i]!.designer || sketch.items[i]!.excalidraw
    ? item : attachFrame(item, items));
}

export function attachFrame(item: Item, items: Item[]) {
  if (item.kind === "frame" || item.designer.parent) return item;
  const p = center(bounds(item));
  const frame = items.findLast(it => it.kind === "frame" && inside(it, p));
  const frameId = frame ? idOf(frame) : "";
  return frameId === (item.designer.frameId ?? "") ? item : detail(item, { frameId });
}

export function rotate(p: Point, c: Point, angle: number): Point {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return { x: c.x + (p.x - c.x) * cos - (p.y - c.y) * sin,
    y: c.y + (p.x - c.x) * sin + (p.y - c.y) * cos };
}

export function visualBox(item: Item): Box {
  const b = bounds(item), a = item.designer.angle ?? 0;
  if (!a) return b;
  const cos = Math.abs(Math.cos(a)), sin = Math.abs(Math.sin(a));
  const width = b.width * cos + b.height * sin, height = b.height * cos + b.width * sin;
  return { x: b.x + (b.width - width) / 2, y: b.y + (b.height - height) / 2, width, height };
}

// 从左上角顺时针排列。0 表示这条边拖动时锁定对应的局部轴。
const grips = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]] as const;

export function handles(item: Item): Point[] {
  if (item.kind === "stroke") return [];
  const c = center(bounds(item));
  const points = item.kind === "arrow" ? [item.from, item.to] :
    grips.map(([x, y]) => ({ x: c.x + x * item.width / 2, y: c.y + y * item.height / 2 }));
  return points.map(p => rotate(p, c, item.designer.angle ?? 0));
}

export function handleCursor(item: Item, index: number) {
  if (item.kind === "arrow") return "crosshair";
  const step = Math.round((item.designer.angle ?? 0) / (Math.PI / 4));
  return ["nwse-resize", "ns-resize", "nesw-resize", "ew-resize"][((index + step) % 4 + 4) % 4]!;
}

/** 从按下位置计算增量，指针不必精确落在手柄中心。对边（角）在世界坐标中固定。 */
export function resizeBox(item: Item, index: number, start: Point, end: Point): Item {
  if (item.kind === "arrow" || item.kind === "stroke" || !grips[index]) return item;
  const [sx, sy] = grips[index], angle = item.designer.angle ?? 0;
  const delta = rotate({ x: end.x - start.x, y: end.y - start.y }, { x: 0, y: 0 }, -angle);
  const width = sx ? Math.max(1, item.width + sx * delta.x) : item.width;
  const height = sy ? Math.max(1, item.height + sy * delta.y) : item.height;
  const c = center(item);
  const next = rotate({ x: c.x + sx * (width - item.width) / 2, y: c.y + sy * (height - item.height) / 2 }, c, angle);
  return { ...item, x: next.x - width / 2, y: next.y - height / 2, width, height };
}

/** 从拖动起点计算绝对位移，避免反复舍入产生漂移；多选只对齐一个共同锚点。 */
export function snapMove(items: Item[], ids: Ids, delta: Point, zoom: number) {
  const step = gridStep(zoom);
  let x = Infinity, y = Infinity;
  for (const item of items) if (ids.has(idOf(item))) {
    const box = visualBox(item);
    x = Math.min(x, box.x);
    y = Math.min(y, box.y);
  }
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { delta };
  const guide = { x: Math.round((x + delta.x) / step) * step, y: Math.round((y + delta.y) / step) * step };
  return { delta: { x: guide.x - x, y: guide.y - y }, guide };
}

export function nearSegment(p: Point, a: Point, b: Point, pad: number) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return distance(p, { x: a.x + dx * t, y: a.y + dy * t }) <= pad;
}

/** 同一套顶点用于显示、点击命中和连线求交，包含凹多边形。 */
export function polygon(item: Item): Point[] | undefined {
  const shape = item.designer.shape ?? (item.designer.diamond ? "diamond" : undefined);
  if (!shape || item.kind !== "rect") return;
  const vertices: number[][] = shape === "triangle" ? [[.5, 0], [1, 1], [0, 1]] :
    shape === "diamond" ? [[.5, 0], [1, .5], [.5, 1], [0, .5]] :
    shape === "hexagon" ? [[.25, 0], [.75, 0], [1, .5], [.75, 1], [.25, 1], [0, .5]] :
    [[.5, 0], [.65, .34], [1, .38], [.74, .64], [.81, 1], [.5, .82], [.19, 1], [.26, .64], [0, .38], [.35, .34]];
  return vertices.map(([x, y]) => ({ x: item.x + x! * item.width, y: item.y + y! * item.height }));
}

function rayScale(path: Point[], c: Point, dx: number, dy: number) {
  let scale = Infinity;
  for (const [i, a] of path.entries()) {
    const b = path[(i + 1) % path.length]!, ex = b.x - a.x, ey = b.y - a.y;
    const det = dx * ey - dy * ex;
    if (!det) continue;
    const t = ((a.x - c.x) * ey - (a.y - c.y) * ex) / det;
    const u = ((a.x - c.x) * dy - (a.y - c.y) * dx) / det;
    if (t >= 0 && u >= -1e-9 && u <= 1 + 1e-9) scale = Math.min(scale, t);
  }
  return scale;
}

/** 擦除轨迹相对对象中心保存。线段使用自身方向作横轴，端点移动时缺口仍在原来的比例位置。 */
export function eraserSpace(item: Item, b = bounds(item)) {
  const angle = item.designer.angle ?? 0;
  if (item.kind === "arrow") {
    return { ...center(b), angle: angle + Math.atan2(item.to.y - item.from.y, item.to.x - item.from.x),
      width: distance(item.from, item.to) || 1, height: 1 };
  }
  return { ...center(b), angle, width: b.width || 1, height: b.height || 1 };
}

function localPoint(space: ReturnType<typeof eraserSpace>, p: Point) {
  const v = rotate(p, space, -space.angle);
  return { x: v.x - space.x, y: v.y - space.y };
}

function erased(item: Item, point: Point, box: Box) {
  if (!item.designer.erasures?.length) return false;
  const space = eraserSpace(item, box), local = localPoint(space, point);
  return item.designer.erasures.some(({ points, width, height, radius }) => {
    const p = { x: local.x * width / space.width, y: local.y * height / space.height };
    return points.some((v, i) => nearSegment(p, points[i - 1] ?? v, v, radius));
  });
}

export function arrowWings(from: Point, to: Point) {
  const a = Math.atan2(to.y - from.y, to.x - from.x);
  const length = Math.min(16, distance(from, to) * .4);
  return [a - .45, a + .45].map(angle => ({ x: to.x - length * Math.cos(angle), y: to.y - length * Math.sin(angle) }));
}

export function hit(item: Item, point: Point, pad: number) {
  const b = bounds(item), c = center(b), p = rotate(point, c, -(item.designer.angle ?? 0));
  if (item.kind === "frame") return (inside(b, p, pad) && !inside(b, p, -pad)) ||
    inside({ ...b, y: b.y - 26, height: 26 }, p);
  pad += (item.designer.weight ?? 2.5) / 2;
  if (erased(item, point, b)) return false;
  if (item.kind === "arrow") return nearSegment(p, item.from, item.to, pad) ||
    (!item.designer.line && arrowWings(item.from, item.to).some(v => nearSegment(p, item.to, v, pad)));
  if (!inside(b, p, pad)) return false;
  if (item.kind === "stroke") return item.points.some((v, i) => nearSegment(p, item.points[i - 1] ?? v, v, pad));
  const x = Math.abs(p.x - c.x) / (b.width / 2 + pad), y = Math.abs(p.y - c.y) / (b.height / 2 + pad);
  const path = polygon(item);
  if (path) return rayScale(path, c, p.x - c.x, p.y - c.y) >= 1 ||
    path.some((v, i) => nearSegment(p, v, path[(i + 1) % path.length]!, pad));
  return item.kind !== "ellipse" || x * x + y * y <= 1;
}

export function groupMembers(items: Item[], item: Item) {
  const group = item.designer.groups?.at(-1);
  return group ? items.filter(i => i.designer.groups?.includes(group)) : [item];
}

export function groupItems(items: Item[], ids: Ids, ungroup: boolean) {
  const group = crypto.randomUUID();
  return items.map(item => {
    if (!ids.has(idOf(item))) return item;
    const groups = item.designer.groups ?? [];
    return detail(item, { groups: ungroup ? groups.slice(0, -1) : [...groups, group] });
  });
}

function descendants(items: Item[], ids: Ids) {
  const all = new Set(ids);
  for (const key of ["frameId", "parent"] as const) {
    for (const item of items) if (all.has(item.designer[key] ?? "")) all.add(idOf(item));
  }
  return all;
}

function anchor(item: Item, toward: Point): Point {
  const b = bounds(item), c = center(b), angle = item.designer.angle ?? 0, p = rotate(toward, c, -angle);
  const dx = p.x - c.x, dy = p.y - c.y;
  const x = Math.abs(dx) * 2 / b.width, y = Math.abs(dy) * 2 / b.height;
  const path = polygon(item);
  const scale = (item.kind === "ellipse" ? Math.hypot(x, y) : path ? 1 / rayScale(path, c, dx, dy) : Math.max(x, y)) || 1;
  return rotate({ x: c.x + dx / scale, y: c.y + dy / scale }, c, angle);
}

/** 只在端点或目标发生编辑时重新求交，打开旧稿不会重排连线。 */
export function reconnect(items: Item[], changed: Ids, translating = false): Item[] {
  const byId = new Map(items.map(i => [idOf(i), i]));
  const linked = items.map(item => {
    if (item.kind !== "arrow") return item;
    if (translating && changed.has(idOf(item))) return item;
    const { start = "", end = "" } = item.designer;
    if (!changed.has(idOf(item)) && !changed.has(start) && !changed.has(end)) return item;
    const a = byId.get(start), b = byId.get(end);
    if (!a && !b) return item;
    return { ...item, from: a ? { ...item.from, ...anchor(a, b ? center(bounds(b)) : item.to) } : item.from,
      to: b ? { ...item.to, ...anchor(b, a ? center(bounds(a)) : item.from) } : item.to };
  });
  for (const item of linked) if (item.kind === "arrow") byId.set(idOf(item), item);
  return linked.map(item => {
    const parent = byId.get(item.designer.parent ?? "");
    if (!parent || item.kind !== "text" || !changed.has(idOf(parent)) && parent.kind !== "arrow") return item;
    const c = center(bounds(parent));
    return { ...item, x: c.x - item.width / 2, y: c.y - item.height / 2 };
  });
}

export function translate(items: Item[], ids: Ids, dx: number, dy: number) {
  const all = descendants(items, ids);
  const moved = items.map(item => {
    if (!all.has(idOf(item))) return item;
    const next = moveItem(item, dx, dy) as Item;
    if (next.kind !== "arrow") return next;
    const { start = "", end = "" } = next.designer;
    return detail(next, { start: all.has(start) ? start : "", end: all.has(end) ? end : "" });
  });
  return reconnect(moved.map(i => all.has(idOf(i)) && !all.has(i.designer.frameId ?? "")
    ? attachFrame(i, moved) : i), all, true);
}

export function removeItems(items: Item[], ids: Ids) {
  const all = descendants(items, ids);
  return items.filter(i => !all.has(idOf(i))).map(i => {
    const { start = "", end = "" } = i.designer;
    if (!all.has(start) && !all.has(end)) return i;
    return detail(i, { start: all.has(start) ? "" : start, end: all.has(end) ? "" : end });
  });
}

function addCut(item: Item, from: Point, to: Point, radius: number) {
  const space = eraserSpace(item), { width, height } = space;
  const a = localPoint(space, from), b = localPoint(space, to);
  const cuts = [...(item.designer.erasures ?? [])], last = cuts.at(-1);
  if (last && last.radius === radius && last.width === width && last.height === height &&
    distance(last.points.at(-1)!, a) < 1e-7) {
    cuts[cuts.length - 1] = { ...last, points: [...last.points, b] };
  } else {
    cuts.push({ width, height, radius, points: distance(a, b) ? [a, b] : [a] });
  }
  return detail(item, { erasures: cuts });
}

/** 沿轨迹分段命中最上层对象。使用按下时的图层判断，避免同一手势从刚擦开的缺口穿透到底层。 */
export function erase(items: Item[], from: Point, to: Point, radius: number, original = items) {
  if (!Number.isFinite(radius) || radius <= 0) return items;
  const steps = Math.max(1, Math.ceil(distance(from, to) * 2 / radius));
  const at = (t: number) => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
  let next = items, target = -1, start = 0;
  for (let i = 0; i <= steps; i++) {
    const p = at((i + .5) / steps);
    const index = i === steps ? -1 : original.findLastIndex(it => it.kind !== "frame" && hit(it, p, radius));
    if (index === target) continue;
    if (target !== -1) {
      if (next === items) next = items.slice();
      next[target] = addCut(next[target]!, at(start / steps), at(i / steps), radius);
    }
    target = index;
    start = i;
  }
  return next;
}

export function duplicate(items: Item[], ids: Ids, offset = 24) {
  const all = descendants(items, ids), keys = new Map<string, string>(), groups = new Map<string, string>();
  const remap = (id: string, map = keys) => {
    if (!map.has(id)) map.set(id, crypto.randomUUID());
    return map.get(id)!;
  };
  const copies = items.filter(i => all.has(idOf(i))).map(item => {
    const d = { ...item.designer, id: remap(idOf(item)) };
    if (d.groups) d.groups = d.groups.map(g => remap(g, groups));
    for (const key of ["parent", "start", "end", "frameId"] as const) {
      const id = d[key];
      if (!id) continue;
      if (all.has(id)) d[key] = remap(id);
      else delete d[key];
    }
    return { ...item, designer: d };
  });
  const selection = new Set([...ids].map(id => remap(id)));
  return { items: offset ? translate([...items, ...copies], selection, offset, offset) : copies, selection };
}

/** 和历史一样持有不可变快照。即使从图层列表只选中了组中一项，也复制整个组。 */
export function copySelection(items: Item[], ids: Ids) {
  const groups = new Set(items.filter(i => ids.has(idOf(i))).flatMap(i => i.designer.groups?.slice(-1) ?? []));
  const selection = new Set(items.filter(i => ids.has(idOf(i)) || i.designer.groups?.some(g => groups.has(g))).map(idOf));
  const all = descendants(items, selection);
  return { items: items.filter(i => all.has(idOf(i))), selection };
}

/** 沿四个方向找最近的空位。复制画框时避开其他画框，普通对象则可以粘进画框。 */
function pasteOffset(items: Item[], copies: Item[]) {
  const hasFrame = copies.some(i => i.kind === "frame");
  const gap = hasFrame ? 48 : 24;
  const obstacles = items.filter(i => hasFrame || i.kind !== "frame").map(visualBox);
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const b of copies.map(visualBox)) {
    left = Math.min(left, b.x); right = Math.max(right, b.x + b.width);
    top = Math.min(top, b.y); bottom = Math.max(bottom, b.y + b.height);
  }
  // 合并会造成遮挡的位移区间，若原位被占则选择离零最近的边界。
  function nearest(blocked: { from: number; to: number }[]) {
    let low = -Infinity, high = -Infinity;
    for (const { from, to } of blocked.sort((a, b) => a.from - b.from)) {
      if (from >= high) {
        if (high > 0) break;
        low = from;
      }
      high = Math.max(high, to);
    }
    if (low >= 0 || high <= 0) return 0;
    return high <= -low ? high : low;
  }
  const x = nearest(obstacles.filter(b => b.y <= bottom && b.y + b.height >= top)
    .map(b => ({ from: b.x - right - gap, to: b.x + b.width - left + gap })));
  const y = nearest(obstacles.filter(b => b.x <= right && b.x + b.width >= left)
    .map(b => ({ from: b.y - bottom - gap, to: b.y + b.height - top + gap })));
  return Math.abs(x) <= Math.abs(y) ? { x, y: 0 } : { x: 0, y };
}

export function pasteSelection(page: Page, clip: ReturnType<typeof copySelection>) {
  const { items, selection } = duplicate(clip.items, clip.selection, 0);
  const delta = pasteOffset(page.items, items);
  const copies = items.map(i => {
    const moved = detail(moveItem(i, delta.x, delta.y) as Item, { sceneId: page.info.id });
    return moved.designer.frameId ? moved : attachFrame(moved, page.items);
  });
  return { items: [...page.items, ...copies], selection };
}

/** 拖动预览不入栈；一次提交保存一个不可变快照，图片和未编辑的对象共享引用。 */
export class History<T = Item[]> {
  private past: T[] = [];
  private future: T[] = [];
  constructor(public items: T) {}
  get canUndo() { return !!this.past.length; }
  get canRedo() { return !!this.future.length; }
  commit(next: T) {
    if (next === this.items) return;
    this.past.push(this.items);
    if (this.past.length > 100) this.past.shift();
    this.future.length = 0;
    this.items = next;
  }
  step(redo: boolean) {
    const next = (redo ? this.future : this.past).pop();
    if (next === undefined) return;
    (redo ? this.past : this.future).push(this.items);
    this.items = next;
  }
}

export interface Page {
  info: { id: string; name: string };
  items: Item[];
}

/** 在分场景之后才推断画框归属，防止不同画布上相同坐标的对象相互影响。 */
export function loadPages(sketch: Sketch): Page[] {
  const raw = sketch.designerScenes === undefined ? [{ id: "main", name: "场景 1" }] : sketch.designerScenes;
  if (!Array.isArray(raw) || !raw.length) throw new Error("场景列表无效");
  const buckets = new Map<string, SketchItem[]>();
  for (const info of raw) {
    if (!info || typeof info.id !== "string" || !info.id || buckets.has(info.id) ||
      typeof info.name !== "string" || !info.name.trim()) throw new Error("场景名称或 ID 无效");
    buckets.set(info.id, []);
  }
  for (const item of sketch.items) {
    const id = record(item.designer).sceneId ?? raw[0].id;
    const bucket = buckets.get(id);
    if (!bucket) throw new Error("对象所属场景不存在");
    bucket.push(item);
  }
  const pages = raw.map((info): Page => ({ info, items: loadItems({ formatVersion: 2, items: buckets.get(info.id)! }) }));
  if (new Set(pages.flatMap(p => p.items.map(idOf))).size !== sketch.items.length) throw new Error("跨场景对象 ID 重复");
  return pages;
}

export function savePages(sketch: Sketch, pages: Page[]): Sketch {
  return { ...sketch, designerScenes: pages.map(p => p.info),
    items: pages.flatMap(p => p.items.map(item => detail(item, { sceneId: p.info.id }))) };
}

/** 只交接已保存的稳定 ID。几何和外观按白名单投影，不传参考图、行为或编辑器扩展。 */
export function designFrames(sketch: Sketch) {
  const saved = new Set(sketch.items.flatMap(item => {
    const id = record(item.designer).id;
    return typeof id === "string" ? [id] : [];
  }));
  if (!saved.size) return [];
  return loadPages(sketch).flatMap(page => page.items.flatMap(frame => {
    if (frame.kind !== "frame" || !saved.has(idOf(frame)) || frame.designer.angle) return [];
    const width = Math.round(frame.width), height = Math.round(frame.height);
    const items = page.items.flatMap(item => {
      const d = item.designer;
      if (!saved.has(d.id) || d.frameId !== idOf(frame) || d.angle || d.erasures?.length ||
        (item.kind !== "rect" && item.kind !== "ellipse" && item.kind !== "text")) return [];
      // 分别取整两端，相邻矩形共用同一条边。
      const x = Math.round(item.x - frame.x), y = Math.round(item.y - frame.y);
      const right = Math.round(item.x - frame.x + item.width);
      const bottom = Math.round(item.y - frame.y + item.height);
      if (x < 0 || y < 0 || right > width || bottom > height || right <= x || bottom <= y) return [];
      const color = item.color ?? "#354562";
      const fill = d.fill && /^(?:#[a-f\d]{6}(?:[a-f\d]{2})?|transparent)$/i.test(d.fill) ? d.fill : `${color}10`;
      const box = { x, y, width: right - x, height: bottom - y };
      const path = polygon(item)?.map(p => ({ x: (p.x - item.x) / item.width, y: (p.y - item.y) / item.height }));
      const style = { kind: item.kind, color, fill, weight: Math.max(.5, Math.min(32, d.weight ?? 2.5)),
        caption: item.kind === "text" ? item.text : d.caption ?? item.name ?? "",
        fontSize: item.kind === "text" ? Math.max(1, Math.min(256, d.fontSize ?? 20)) : 18,
        ...(path ? { path } : {}) };
      return [{ id: d.id, name: label(item), box, style }];
    });
    return [{ id: idOf(frame), name: label(frame), scene: page.info.name, width, height, items }];
  }));
}

/** 场景切换不产生历史。跨页移动、复制或删除和普通绘制一样，一次撤销恢复整个项目。 */
export class SceneBook {
  readonly history: History<{ pages: Page[]; active: number }>;
  constructor(sketch: Sketch) {
    this.history = new History({ pages: loadPages(sketch), active: 0 });
  }
  get pages() { return this.history.items.pages; }
  get active() { return this.history.items.active; }
  get page() { return this.pages[this.active]!; }
  switchTo(active: number) {
    if (this.pages[active]) this.history.items = { pages: this.pages, active };
  }
  change(page: Page, position = this.active) {
    const pages = [...this.pages];
    pages.splice(this.active, 1);
    pages.splice(position, 0, page);
    this.history.commit({ pages, active: position });
  }
  add(mode: "empty" | "copy" | "split", selection: Ids) {
    const pages = [...this.pages], current = this.page;
    const info = { id: crypto.randomUUID(), name: mode === "copy" ? `${current.info.name} 副本` : `场景 ${pages.length + 1}` };
    let items: Item[] = [];
    if (mode === "copy") items = duplicate(current.items, new Set(current.items.map(idOf)), 0).items;
    if (mode === "split") {
      const all = descendants(current.items, selection);
      if (!all.size) return;
      pages[this.active] = { ...current, items: removeItems(current.items, all) };
      items = current.items.filter(i => all.has(idOf(i))).map(i => {
        const d = { ...i.designer };
        for (const key of ["start", "end", "frameId", "parent"] as const) {
          if (d[key] && !all.has(d[key])) delete d[key];
        }
        return { ...i, designer: d };
      });
    }
    pages.push({ info, items });
    this.history.commit({ pages, active: pages.length - 1 });
  }
  remove() {
    if (this.pages.length < 2) return;
    const pages = this.pages.filter(p => p !== this.page);
    this.history.commit({ pages, active: Math.min(this.active, pages.length - 1) });
  }
}
