import type { Rect } from "game-framework-lite";
import type { World } from "./motion.js";

type Position = { x: number; y: number };
export interface Layer {
  role: "player" | "walls" | "hazards" | "pickups" | "exit" | "decor";
  index: number;
  box: Rect;
  style: {
    kind: "rect" | "ellipse" | "text";
    path?: Position[];
    color: string;
    fill: string;
    weight: number;
    caption: string;
    fontSize: number;
  };
}

function paint(c: CanvasRenderingContext2D, { box, style }: Layer, position: Position) {
  const { width: w, height: h } = box;
  c.save();
  c.translate(position.x, position.y);
  const centered = style.kind !== "text";
  if (centered) {
    c.beginPath();
    if (style.kind === "ellipse") c.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    else if (style.path) {
      for (const point of style.path) c.lineTo(point.x * w, point.y * h);
      c.closePath();
    } else c.roundRect(0, 0, w, h, Math.min(10, w / 6, h / 6));
    c.lineJoin = "round";
    c.lineWidth = style.weight;
    c.fillStyle = style.fill;
    c.strokeStyle = style.color;
    c.fill();
    c.stroke();
  }
  if (style.caption) {
    const lines = style.caption.split("\n");
    const step = Math.min(style.fontSize * 1.4, h / lines.length);
    c.font = `500 ${step / 1.4}px "Segoe UI", "Microsoft YaHei", sans-serif`;
    c.textAlign = centered ? "center" : "left";
    c.textBaseline = "middle";
    c.fillStyle = style.color;
    const y = centered ? (h - step * lines.length) / 2 : 0;
    lines.forEach((line, i) => c.fillText(line, centered ? w / 2 : 0, y + step * (i + .5), centered ? w * .8 : w));
  }
  c.restore();
}

/** 预览和生成的游戏使用同一份显示数据，不加载设计文件或编辑器。 */
export function createLayoutView(canvas: HTMLCanvasElement, world: World, layers: Layer[]) {
  const { width, height } = world;
  const scale = Math.min(3, 2400 / Math.max(width, height));
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const c = canvas.getContext("2d")!;
  c.scale(canvas.width / width, canvas.height / height);
  return (s: Position & { count: number; collected: string }) => {
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, width, height);
    for (const layer of layers) {
      if (layer.role === "pickups" && s.collected[layer.index] === "1") continue;
      paint(c, layer, layer.role === "player" ? s : layer.box);
      if (layer.role === "exit" && s.count === world.pickups.length) {
        const { x, y, width: w, height: h } = layer.box;
        c.strokeStyle = layer.style.color;
        c.lineWidth = 2;
        c.beginPath();
        c.roundRect(x - 5, y - 5, w + 10, h + 10, 8);
        c.stroke();
      }
    }
  };
}
