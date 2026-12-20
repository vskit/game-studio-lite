import type { Box, LegacySketch, Point, Sketch, SketchItem } from "@game-studio-lite/protocol";

export interface Draft {
  name: string;
  notes: string;
  sketch: Sketch;
}

export interface DocumentState extends Draft {
  revision: string;
  assets: string[];
  warnings: string[];
  extensions?: Record<string, unknown>;
  id?: string;
}

export const names = {
  frame: "画框", rect: "矩形", ellipse: "椭圆", arrow: "箭头",
  stroke: "画笔", text: "文字", image: "参考图",
};

export const shapes = { triangle: "三角形", diamond: "菱形", hexagon: "六边形", star: "五角星" };

export function kindName(item: SketchItem) {
  const d = item.designer;
  if (d && typeof d === "object") {
    if (item.kind === "arrow" && "line" in d && d.line) return "直线";
    if (item.kind === "rect" && "shape" in d && typeof d.shape === "string" && Object.hasOwn(shapes, d.shape)) {
      return shapes[d.shape as keyof typeof shapes];
    }
  }
  return names[item.kind];
}

/** 只在打开时投影成可编辑的通用对象，不自动写回旧文件。 */
export function editable(sketch?: Sketch | LegacySketch): Sketch {
  if (!sketch) return { formatVersion: 2, items: [] };
  if (sketch.formatVersion === 2) return sketch;
  const items = sketch.items.map((item): SketchItem => {
    if (item.kind === "stroke") return { ...item };
    if (item.kind === "jump") return { ...item, kind: "arrow" };
    if (item.kind === "annotation") {
      return { ...item, kind: "text", x: item.x - 120, y: item.y - 20, width: 240, height: 40 };
    }
    const [name, width, height] = ({
      hero: ["角色", 84, 116], platform: ["平台", 240, 100], star: ["星星", 84, 76],
    } as const)[item.kind];
    return { ...item, kind: item.kind === "platform" ? "rect" : "ellipse", name,
      x: item.x - width / 2, y: item.y - height / 2, width, height };
  });
  return { ...sketch, formatVersion: 2, items };
}

export function bounds(item: SketchItem): Box {
  if (item.kind !== "stroke" && item.kind !== "arrow") return item;
  const points = item.kind === "stroke" ? item.points : [item.from, item.to];
  let x = Infinity, y = Infinity, right = -Infinity, bottom = -Infinity;
  for (const p of points) {
    x = Math.min(x, p.x); y = Math.min(y, p.y);
    right = Math.max(right, p.x); bottom = Math.max(bottom, p.y);
  }
  return { x, y, width: right - x, height: bottom - y };
}

export function extent(items: SketchItem[]): Box {
  if (!items.length) return { x: 0, y: 0, width: 960, height: 540 };
  let x = Infinity, y = Infinity, right = -Infinity, bottom = -Infinity;
  for (const item of items) {
    const b = bounds(item);
    x = Math.min(x, b.x); y = Math.min(y, b.y);
    right = Math.max(right, b.x + b.width); bottom = Math.max(bottom, b.y + b.height);
  }
  return { x: x - 32, y: y - 40, width: right - x + 64, height: bottom - y + 72 };
}

export function moveItem(item: SketchItem, dx: number, dy: number): SketchItem {
  const move = (p: Point) => ({ ...p, x: p.x + dx, y: p.y + dy });
  if (item.kind === "arrow") return { ...item, from: move(item.from), to: move(item.to) };
  if (item.kind === "stroke") return { ...item, points: item.points.map(move) };
  return { ...item, x: item.x + dx, y: item.y + dy };
}

export function label(item: SketchItem) {
  return item.name?.trim() || (item.kind === "text" && item.text.trim()) || kindName(item);
}

function literal(text: string) {
  return text.replace(/[\\`*_{}[\]()<>#+!|~&-]/g, "\\$&").replace(/\r\n?|\n/g, "\n  ");
}

export function markdown({ name, notes, assets, sketch }: Draft & { assets: string[] }, includePrompt = true) {
  const pos = ({ x, y }: Point) => `(${Math.round(x)}, ${Math.round(y)})`;
  const lines = [
    `# ${literal(name)} · 游戏设计`, "", "## 设计说明", "", literal(notes) || "尚未填写", "",
  ];
  if (sketch.items.length) lines.push("## 画布", "", "![设计草图](sketch.png)", "",
    "以下为画布世界坐标，向右为 X 正方向，向下为 Y 正方向。连线表示设计意图，不是执行规则。", "",
    "## 对象与交互（从底层到顶层）", "");
  const scenes = Array.isArray(sketch.designerScenes) ? sketch.designerScenes : [];
  const sceneNames = new Map<string, string>();
  for (const s of scenes) if (typeof s?.name === "string") sceneNames.set(s.id, literal(s.name));
  if (sceneNames.size) lines.push(`场景顺序：${[...sceneNames.values()].join("、")}。各场景坐标独立。`, "");
  let previousScene: unknown;
  const references = new Map<string, string>();
  sketch.items.forEach((item, index) => {
    const d = item.designer;
    if (d && typeof d === "object" && "id" in d && typeof d.id === "string") {
      references.set(d.id, `${index + 1}. ${literal(label(item))}`);
    }
  });
  sketch.items.forEach((item, index) => {
    const meta = item.designer;
    const scene = meta && typeof meta === "object" && "sceneId" in meta ? meta.sceneId : scenes[0]?.id;
    if (scene !== previousScene && sceneNames.has(scene)) lines.push("", `### ${sceneNames.get(scene)}`, "");
    previousScene = scene;
    const b = bounds(item);
    const kind = kindName(item);
    const location = item.kind === "arrow" ? `${pos(item.from)} ${kind === "直线" ? "—" : "→"} ${pos(item.to)}`
      : `${pos(b)}，${Math.round(b.width)} × ${Math.round(b.height)}`;
    lines.push(`${index + 1}. ${literal(label(item))}（${kind}）：${location}`);
    const d = item.designer;
    if (d && typeof d === "object") {
      if ("caption" in d && typeof d.caption === "string" && d.caption && d.caption !== item.name) {
        lines.push(`   - 画面文字：${literal(d.caption)}`);
      }
      if (item.kind === "arrow") {
        const from = "start" in d && typeof d.start === "string" && references.get(d.start);
        const to = "end" in d && typeof d.end === "string" && references.get(d.end);
        if (from || to) lines.push(`   - 连接：${from || pos(item.from)} ${kind === "直线" ? "—" : "→"} ${to || pos(item.to)}`);
      }
    }
    if (item.kind === "text" && item.name) lines.push(`   - 文字：${literal(item.text)}`);
    if (item.behavior?.trim()) lines.push(`   - 行为与交互：${literal(item.behavior)}`);
  });
  if (assets.length) lines.push("", "## 素材引用（相对项目根目录）", "", ...assets.map(path => `- ${literal(path)}`));
  if (includePrompt) lines.push("", "## 给 AI 的任务", "", "结合文字、草图和对象说明整理玩法与视觉设计稿。保留画框比例、相对布局和交互意图。先列出需要确认的规则，不把示意图形当作最终美术或硬编码的玩法。");
  return lines.join("\n") + "\n";
}
