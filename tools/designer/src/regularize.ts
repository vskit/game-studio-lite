import type { Box, Point } from "@game-studio-lite/protocol";
import { bounds } from "./document.js";
import { detail, distance, idOf, inside, polygon, type Item, type Shape } from "./model.js";

const count = 64;

function length(path: Point[]) {
  let sum = 0;
  for (let i = 1; i < path.length; i++) sum += distance(path[i - 1]!, path[i]!);
  return sum;
}

/** 按弧长等距采样，局部停笔、鼠标事件频率不影响各边的权重。 */
function samples(path: Point[]) {
  const step = length(path) / count;
  let i = 1, offset = 0;
  return Array.from({ length: count }, (_, n) => {
    const target = n * step;
    while (i < path.length - 1) {
      const segment = distance(path[i - 1]!, path[i]!);
      if (segment && offset + segment >= target) break;
      offset += segment;
      i++;
    }
    const a = path[i - 1]!, b = path[i]!;
    const t = (target - offset) / (distance(a, b) || 1);
    return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
  });
}

const square = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
const circle = Array.from({ length: count }, (_, i) => ({
  x: .5 + .5 * Math.cos(i * 2 * Math.PI / count), y: .5 + .5 * Math.sin(i * 2 * Math.PI / count),
}));
const templates = (["rect", "ellipse", "triangle", "diamond", "hexagon", "star"] as const).map(shape => {
  const path = shape === "rect" ? square : shape === "ellipse" ? circle : polygon({
    kind: "rect", x: 0, y: 0, width: 1, height: 1, designer: { id: "", shape },
  })!;
  const closed = [...path, path[0]!];
  return { shape, points: samples(closed), perimeter: length(closed) };
});

/** 闭合轮廓允许从任意起点顺画或逆画。比较有序路径，避免将同一范围内的涂鸦误识别成圆。 */
function match(path: Point[]) {
  const actual = samples(path), perimeter = length(path);
  let best = count * .085 ** 2;
  let result: Shape | "rect" | "ellipse" | undefined;
  for (const { shape, points, perimeter: expected } of templates) {
    if (Math.abs(perimeter / expected - 1) > .22) continue;
    for (const direction of [-1, 1]) for (let start = 0; start < count; start++) {
      let sum = 0;
      for (let i = 0; i < count && sum < best; i++) {
        const a = actual[i]!, b = points[(start + count + direction * i) % count]!;
        const error = (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
        sum += error > .21 ** 2 ? Infinity : error;
      }
      if (sum < best) { best = sum; result = shape; }
    }
  }
  return result;
}

function recognize(item: Item, region: Box): Item {
  if (item.kind !== "stroke" || item.designer.angle || item.designer.erasures?.length || item.points.length < 3) return item;
  const box = bounds(item), { x, y, width, height } = box;
  if (!inside(region, box) || !inside(region, { x: x + width, y: y + height })) return item;
  const { points, ...base } = item;
  const a = points[0]!, b = points.at(-1)!, span = distance(a, b), diagonal = Math.hypot(width, height);
  if (diagonal < 8) return item;
  // 带压感等扩展的原始点作为附加信息保留，不在规整时静默丢弃。
  const source = points.some(p => Object.keys(p).length > 2) ? item : base;
  if (span >= .9 * diagonal && length(points) <= span * 1.18) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const error = points.reduce((max, p) => Math.max(max, Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx)), 0);
    if (error > span * span * .064) return item;
    const from = { ...a }, to = { ...b };
    if (Math.abs(dx) < .1 * span) from.x = to.x = (a.x + b.x) / 2;
    if (Math.abs(dy) < .1 * span) from.y = to.y = (a.y + b.y) / 2;
    return detail({ ...source, kind: "arrow", from, to }, { line: true });
  }
  if (span > diagonal * .2 || Math.min(width, height) < 5) return item;
  const path = points.map(p => ({ x: (p.x - x) / width, y: (p.y - y) / height }));
  const shape = match([...path, path[0]!]);
  if (!shape) return item;
  const next: Item = { ...source, ...box, kind: shape === "ellipse" ? "ellipse" : "rect" };
  return shape === "rect" || shape === "ellipse" ? next : detail(next, { shape });
}

export function regularize(items: Item[], region: Box) {
  const selection = new Set<string>();
  const next = items.map(item => {
    const result = recognize(item, region);
    if (result !== item) selection.add(idOf(item));
    return result;
  });
  return { items: selection.size ? next : items, selection };
}
