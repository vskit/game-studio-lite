import type { Sketch, SketchItem } from "@game-studio-lite/protocol";
import { bounds } from "./document.js";

// 仅为旧项目和已有的 scene 调用方提供交换格式。新画布直接编辑 SketchItem。
interface BinaryFileData { id: string; dataURL: string; mimeType: string; created: number }
type BinaryFiles = Record<string, BinaryFileData>;
type LegacyElement = {
  id: string; x: number; y: number; width: number; height: number;
  strokeColor: string; customData: Record<string, unknown>; isDeleted?: boolean;
  [key: string]: unknown;
} & (
  | { type: "rectangle" | "diamond" | "ellipse" | "frame" }
  | { type: "text"; text: string; originalText?: string }
  | { type: "image"; fileId: string }
  | { type: "arrow" | "line" | "freedraw"; points: number[][] }
);

export function metadata(el: LegacyElement) {
  const name = el.type === "frame" ? el.name : el.customData?.gslName;
  const behavior = el.customData?.gslBehavior;
  return {
    name: typeof name === "string" ? name : "",
    behavior: typeof behavior === "string" ? behavior : "",
  };
}

export function binary(src: string, id = crypto.randomUUID() as string): BinaryFileData {
  if (!/^data:image\/(png|jpeg|webp);base64,/.test(src)) throw new Error("参考图请使用 PNG、JPEG 或 WebP");
  return { id, dataURL: src, mimeType: src.substring(5, src.indexOf(";")), created: Date.now() } as BinaryFileData;
}

/** 旧稿只提供几何和语义；原生图元则保留绑定、分组、线型等白板编辑信息。 */
export function importScene(sketch: Sketch) {
  const files: BinaryFiles = {};
  const originals = new Map<string, SketchItem>();
  const elements = sketch.items.map(item => {
    const raw = item.excalidraw;
    const native = raw && typeof raw === "object" && "id" in raw && typeof raw.id === "string"
      ? raw as LegacyElement : undefined;
    const id = native?.id ?? crypto.randomUUID();
    originals.set(id, item);
    const customData = { ...native?.customData, gslName: item.name ?? "", gslBehavior: item.behavior ?? "" };
    const geo = bounds(item);
    const base = { id, x: geo.x, y: geo.y, width: geo.width, height: geo.height, roughness: 0,
      strokeColor: item.color ?? "#34425c", customData };
    if (item.kind === "image") {
      const file = binary(item.src, native?.type === "image" && native.fileId || id);
      files[file.id] = file;
      return { ...base, ...native, customData, type: "image", fileId: file.id, status: "saved" };
    }
    if (native) return { ...native, customData };
    switch (item.kind) {
      case "rect": case "ellipse":
        return { ...base, type: item.kind === "rect" ? "rectangle" : "ellipse", fillStyle: "solid", backgroundColor: "transparent" };
      case "frame": return { ...base, type: "frame", name: item.name ?? "游戏画框" };
      case "text": return { ...base, type: "text", text: item.text, originalText: item.text, fontSize: 20, fontFamily: 2 };
      case "arrow": case "stroke": {
        const points = item.kind === "arrow" ? [item.from, item.to] : item.points;
        const start = points[0]!;
        const relative = points.map(p => [p.x - start.x, p.y - start.y]);
        if (relative.length === 1) relative.push([.1, .1]);
        return { ...base, type: item.kind === "arrow" ? "arrow" : "freedraw",
          x: start.x, y: start.y, points: relative, pressures: [], simulatePressure: true };
      }
    }
  });
  return { elements: elements as LegacyElement[], files, originals };
}

export function kind(el: LegacyElement): SketchItem["kind"] {
  switch (el.type) {
    case "ellipse": case "image": case "text": case "arrow": case "frame": return el.type;
    case "freedraw": case "line": return "stroke";
    default: return "rect";
  }
}

/** 原生图元作为扩展字段；导出通用的 v2 几何投影供不依赖编辑器的工具使用。 */
export function exportScene(sketch: Sketch, elements: readonly LegacyElement[], files: BinaryFiles,
  originals: Map<string, SketchItem>): Sketch {
  const items = elements.filter(el => !el.isDeleted).map((el): SketchItem => {
    const original = originals.get(el.id);
    const common: { color?: string; name: string; behavior: string; excalidraw: LegacyElement } =
      { ...original, ...metadata(el), excalidraw: el };
    if (/^#[0-9a-f]{6}$/i.test(el.strokeColor)) common.color = el.strokeColor;
    else delete common.color;
    const box = { x: el.x, y: el.y, width: Math.max(.01, el.width), height: Math.max(.01, el.height) };
    switch (el.type) {
      case "image": {
        const src = el.fileId && files[el.fileId]?.dataURL;
        if (!src || !/^data:image\/(png|jpeg|webp);base64,/.test(src)) throw new Error("请等待图片载入，或改用 PNG、JPEG、WebP 参考图");
        return { ...common, ...box, kind: "image", src };
      }
      case "text": return { ...common, ...box, kind: "text", text: el.originalText ?? el.text };
      case "arrow": case "line": case "freedraw": {
        const points = el.points.map(([x = 0, y = 0], i) => ({
          ...(original?.kind === "stroke" ? original.points[i] : {}), x: el.x + x, y: el.y + y,
        }));
        if (el.type === "arrow") {
          const old = original?.kind === "arrow" ? original : undefined;
          return { ...common, kind: "arrow", from: { ...old?.from, ...points[0]! }, to: { ...old?.to, ...points.at(-1)! } };
        }
        return { ...common, kind: "stroke", points };
      }
      default: return { ...common, ...box, kind: el.type === "frame" || el.type === "ellipse" ? el.type : "rect" };
    }
  });
  return { ...sketch, items };
}
