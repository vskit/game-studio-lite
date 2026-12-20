import type { Point } from "@game-studio-lite/protocol";
import { bounds } from "./document.js";
import { center, create, detail, rotate, type Item } from "./model.js";
import { font, ink } from "./paint.js";

/** 输入期间不改模型。原字形由原生输入框替代，保留图形的轮廓和填充。 */
export class InlineText {
  readonly input = document.createElement("textarea");
  private initial: string;
  private size: number;
  private color: string;

  constructor(private canvas: HTMLCanvasElement, private point: Point, private target: Item | undefined, color: string) {
    this.size = target && target.kind !== "text" ? 18 : target?.designer.fontSize ?? 20;
    this.color = target ? target.color ?? ink : color;
    const input = this.input;
    input.id = "canvas-text";
    input.setAttribute("aria-label", "画布文字");
    input.setAttribute("aria-keyshortcuts", "Enter Shift+Enter Escape");
    input.wrap = "off";
    input.spellcheck = false;
    input.value = target?.kind === "text" ? target.text : target?.designer.caption ?? target?.name ?? "";
    this.initial = input.value;
    input.style.color = this.color;
    const rgb = parseInt(this.color.slice(1, 7), 16);
    if ((rgb >> 16) * .3 + (rgb >> 8 & 255) * .59 + (rgb & 255) * .11 > 160) {
      input.style.backgroundColor = "#222839";
    }
    canvas.after(input);
  }

  preview(items: Item[]) {
    const target = this.target;
    if (!target) return items;
    if (target.kind === "text") return items.filter(i => i !== target);
    return items.map(i => i === target ? detail(i, { caption: "" }) : i);
  }

  private measure(size: number) {
    const lines = this.input.value.split("\n"), ctx = this.canvas.getContext("2d")!;
    ctx.save();
    ctx.font = font(size);
    const width = lines.reduce((w, s) => Math.max(w, ctx.measureText(s).width + 4), 32);
    ctx.restore();
    return { width, height: lines.length * size * 1.4 };
  }

  position(offset: Point, zoom: number) {
    const target = this.target, angle = target?.designer.angle ?? 0;
    const centered = target && target.kind !== "text";
    const box = target && bounds(target);
    const anchor = box ? centered ? center(box) : rotate(box, center(box), angle) : this.point;
    const size = Math.min(96, Math.max(14, this.size * zoom));
    const text = this.measure(size), w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    const cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle));
    // 按旋转后的外接框限制输入区。长行由 textarea 内部滚动，光标不会滑出画布。
    const line = Math.ceil(size * 1.4);
    const width = Math.max(1, Math.min(Math.max(72, text.width, (box?.width ?? 0) * zoom * (centered ? .8 : 1)),
      cos > 1e-6 ? (w - 20 - line * sin) / cos : Infinity, sin > 1e-6 ? (h - 20 - line * cos) / sin : Infinity));
    const height = Math.max(line, Math.min(Math.ceil(text.height),
      sin > 1e-6 ? (w - 20 - width * cos) / sin : Infinity, cos > 1e-6 ? (h - 20 - width * sin) / cos : Infinity));
    const c = centered ? anchor : rotate({ x: anchor.x + width / (2 * zoom), y: anchor.y + height / (2 * zoom) }, anchor, angle);
    const clamp = (v: number, span: number, limit: number) => {
      const margin = Math.min(span / 2 + 8, limit / 2);
      return Math.max(margin, Math.min(v, limit - margin));
    };
    const x = clamp(offset.x + c.x * zoom, width * cos + height * sin, w);
    const y = clamp(offset.y + c.y * zoom, width * sin + height * cos, h);
    Object.assign(this.input.style, {
      left: `${x - width / 2}px`, top: `${y - height / 2}px`, width: `${width}px`, height: `${height}px`,
      transform: `rotate(${angle}rad)`, font: font(size), lineHeight: "1.4", textAlign: centered ? "center" : "left",
    });
  }

  result(): Item | undefined {
    const text = this.input.value, target = this.target;
    if (text === this.initial || (!target && !text.trim())) return;
    if (target && target.kind !== "text") return detail(target, { caption: text });
    const size = this.measure(this.size);
    if (!target) return create({ kind: "text", ...this.point, ...size, text, color: this.color });
    // 保留手调尺寸和绑定标签。独立文字需要扩展时，固定旋转后的左上角。
    if (target.designer.parent) return { ...target, text };
    const width = Math.max(target.width, size.width), height = Math.max(target.height, size.height);
    const c = rotate(center({ ...target, width, height }), center(target), target.designer.angle ?? 0);
    return { ...target, text, width, height, x: c.x - width / 2, y: c.y - height / 2 };
  }
}
