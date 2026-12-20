import type { Box, Point } from "@game-studio-lite/protocol";
import { bounds, extent } from "./document.js";
import { center, idOf, polygon, rotate, visualBox, type Ids, type Item, type Page } from "./model.js";

export const ink = "#354562";
const accent = "#6151df";
type Context = CanvasRenderingContext2D;
const font = (size: number) => `500 ${size}px "Segoe UI", "Microsoft YaHei", sans-serif`;

export function area(items: Item[]) {
  return extent(items.map(i => ({ ...visualBox(i), kind: "rect" })));
}

export function handles(item: Item) {
  const box = bounds(item), c = center(box);
  const points = item.kind === "arrow" ? [item.from, item.to] : item.kind === "stroke" ? [] :
    [box, { x: box.x + box.width, y: box.y }, { x: box.x + box.width, y: box.y + box.height },
      { x: box.x, y: box.y + box.height }];
  return points.map(p => rotate(p, c, item.designer.angle ?? 0));
}

function write(ctx: Context, text: string, box: Box, size: number, centered = false) {
  const lines = text.split("\n");
  const line = Math.min(size * 1.4, box.height / lines.length);
  ctx.font = font(line / 1.4);
  ctx.textBaseline = "middle";
  ctx.textAlign = centered ? "center" : "left";
  const y = box.y + (centered ? (box.height - lines.length * line) / 2 : 0);
  lines.forEach((s, i) => ctx.fillText(s, box.x + (centered ? box.width / 2 : 0),
    y + (i + .5) * line, box.width * (centered ? .8 : 1)));
}

function draw(ctx: Context, item: Item, image?: HTMLImageElement) {
  const d = item.designer, box = bounds(item), { x, y, width: w, height: h } = box, c = center(box);
  const color = item.color ?? ink;
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(d.angle ?? 0);
  ctx.translate(-c.x, -c.y);
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = d.weight ?? 2.5;
  ctx.lineCap = ctx.lineJoin = "round";
  if (d.brush === "marker") ctx.globalAlpha = .38;
  if (d.brush === "dashed") ctx.setLineDash([ctx.lineWidth * 3, ctx.lineWidth * 2.5]);
  ctx.beginPath();
  switch (item.kind) {
    case "frame":
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = "#23335614";
      ctx.shadowBlur = 12;
      ctx.fillRect(x, y, w, h);
      ctx.shadowBlur = 0;
      ctx.strokeStyle = item.color ?? "#b8c2d7";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, w, h);
      ctx.fillStyle = item.color ?? "#5c6580";
      write(ctx, item.name || "游戏画框", { x, y: y - 30, width: w, height: 26 }, 16);
      break;
    case "rect": case "ellipse": {
      const path = polygon(item);
      if (item.kind === "ellipse") ctx.ellipse(c.x, c.y, w / 2, h / 2, 0, 0, Math.PI * 2);
      else if (path) {
        for (const point of path) ctx.lineTo(point.x, point.y);
        ctx.closePath();
      } else ctx.roundRect(x, y, w, h, Math.min(10, w / 6, h / 6));
      ctx.fillStyle = d.fill ?? `${color}10`;
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = color;
      write(ctx, d.caption ?? item.name ?? "", box, 18, true);
      break;
    }
    case "text":
      write(ctx, item.text, box, d.fontSize ?? 20);
      break;
    case "stroke":
      ctx.moveTo(item.points[0]!.x, item.points[0]!.y);
      for (const p of item.points) ctx.lineTo(p.x, p.y);
      ctx.stroke();
      break;
    case "arrow": {
      const { from, to } = item;
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      if (d.line) { ctx.stroke(); break; }
      const a = Math.atan2(to.y - from.y, to.x - from.x);
      const length = Math.min(16, Math.hypot(w, h) * .4);
      for (const angle of [a - .45, a + .45]) {
        ctx.moveTo(to.x, to.y);
        ctx.lineTo(to.x - length * Math.cos(angle), to.y - length * Math.sin(angle));
      }
      ctx.stroke();
      break;
    }
    case "image":
      if (image?.naturalWidth) ctx.drawImage(image, x, y, w, h);
      else { ctx.strokeRect(x, y, w, h); write(ctx, "参考图", box, 16, true); }
  }
  ctx.restore();
}

/** 屏幕与导出共用绘图逻辑。网格、选区和手柄只在屏幕上绘制。 */
export class Painter {
  private images = new Map<string, HTMLImageElement>();
  constructor(private repaint: () => void, private report: (error: unknown) => void) {}

  private image(src: string) {
    if (!this.images.has(src)) {
      const img = new Image();
      this.images.set(src, img);
      img.onload = this.repaint;
      img.onerror = () => this.report("参考图无法解码，请检查原图");
      img.src = src;
    }
    return this.images.get(src)!;
  }

  private paint(ctx: Context, items: Item[]) {
    for (const item of items) if (item.kind === "frame") draw(ctx, item);
    for (const item of items) {
      if (item.kind === "frame") continue;
      draw(ctx, item, item.kind === "image" ? this.image(item.src) : undefined);
    }
  }

  screen(canvas: HTMLCanvasElement, items: Item[], selection: Ids, offset: Point, zoom: number, marquee?: Box) {
    const ctx = canvas.getContext("2d")!, ratio = window.devicePixelRatio;
    const width = Math.round(canvas.clientWidth * ratio), height = Math.round(canvas.clientHeight * ratio);
    if (width !== canvas.width || height !== canvas.height) { canvas.width = width; canvas.height = height; }
    ctx.resetTransform();
    ctx.clearRect(0, 0, width, height);
    ctx.scale(ratio, ratio);
    ctx.translate(offset.x, offset.y);
    ctx.scale(zoom, zoom);
    this.paint(ctx, items);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5 / zoom;
    for (const item of items) {
      if (!selection.has(idOf(item))) continue;
      const b = visualBox(item);
      ctx.strokeRect(b.x, b.y, b.width, b.height);
      if (selection.size !== 1) continue;
      ctx.fillStyle = "white";
      for (const p of handles(item)) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5 / zoom, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
      }
    }
    if (marquee) {
      ctx.fillStyle = "#6554df14";
      ctx.fillRect(marquee.x, marquee.y, marquee.width, marquee.height);
      ctx.strokeRect(marquee.x, marquee.y, marquee.width, marquee.height);
    }
  }

  async png(pages: Page[], limit: number, background: string) {
    const rows = pages.filter(p => p.items.length).map(p => ({ ...p, box: area(p.items) }));
    if (!rows.length) return undefined;
    const header = pages.length > 1 ? 44 : 0;
    const width = rows.reduce((w, r) => Math.max(w, r.box.width), header ? 320 : 0);
    const height = rows.reduce((h, r) => h + header + r.box.height, 0);
    const scale = Math.min(2, limit / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    for (const { info, items, box } of rows) {
      for (const item of items) if (item.kind === "image") await this.image(item.src).decode();
      if (header) {
        ctx.fillStyle = "#edeafa";
        ctx.fillRect(0, 0, width, header);
        ctx.fillStyle = ink;
        write(ctx, info.name, { x: 16, y: 8, width: width - 32, height: 28 }, 20);
      }
      ctx.save();
      ctx.translate((width - box.width) / 2 - box.x, header - box.y);
      this.paint(ctx, items);
      ctx.restore();
      ctx.translate(0, header + box.height);
    }
    return canvas.toDataURL("image/png");
  }
}
