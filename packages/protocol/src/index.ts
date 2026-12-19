/** game.json 的最小公共字段。版本号指文件格式，不是游戏的发布版本。 */
export interface GameManifest {
  formatVersion: 1;
  name: string;
  [key: string]: unknown;
}

/** design/brief.json 中可独立编辑的设计说明。 */
export interface DesignBrief {
  formatVersion: 1;
  notes: string;
  assets: string[];
  sketch?: Sketch | LegacySketch;
  [key: string]: unknown;
}

export interface Point {
  x: number;
  y: number;
}

/** v1 仅供旧项目读取，不能用它限制新画布。 */
export type LegacyItem = (
  | (Point & { kind: "hero" | "platform" | "star" })
  | (Point & { kind: "annotation"; text: string })
  | { kind: "jump"; from: Point; to: Point }
  | { kind: "stroke"; points: Point[] }
) & { [key: string]: unknown };

export interface LegacySketch {
  formatVersion: 1;
  items: LegacyItem[];
  [key: string]: unknown;
}

export interface Box extends Point {
  width: number;
  height: number;
}

export type SketchItem = (
  | (Box & { kind: "frame" | "rect" | "ellipse" })
  | (Box & { kind: "text"; text: string })
  | (Box & { kind: "image"; src: string })
  | { kind: "arrow"; from: Point; to: Point }
  | { kind: "stroke"; points: Point[] }
) & {
  name?: string;
  behavior?: string;
  color?: string;
  [key: string]: unknown;
};

export interface Sketch {
  formatVersion: 2;
  items: SketchItem[];
  [key: string]: unknown;
}

function assertDocument(value: unknown, file: string): asserts value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${file} 必须是一个 JSON 对象`);
  }
  if (!("formatVersion" in value) || value.formatVersion !== 1) {
    throw new TypeError(`${file} 的 formatVersion 当前只支持数字 1`);
  }
}

/** 只检查公共字段，保留各工具暂时不认识的扩展字段。 */
export function assertGameManifest(value: unknown): asserts value is GameManifest {
  assertDocument(value, "game.json");
  if (typeof value.name !== "string" || !value.name.trim()) {
    throw new TypeError("game.json 的 name 必须是非空字符串");
  }
}

/** 以项目根目录为基准，使用可在 Windows 和 POSIX 间移动的路径。 */
export function assertAssetPath(value: unknown): asserts value is string {
  if (typeof value !== "string" || !value.startsWith("assets/")) {
    throw new TypeError("素材路径必须以 assets/ 开头");
  }
  for (const part of value.split("/")) {
    if (
      !part || /[. ]$/.test(part) || /[\u0000-\u001f<>:"\\|?*]/.test(part) ||
      /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(\.|$)/i.test(part)
    ) {
      throw new TypeError(`无效的素材路径：${value}`);
    }
  }
}

export function assertDesignBrief(value: unknown): asserts value is DesignBrief {
  assertDocument(value, "design/brief.json");
  if (typeof value.notes !== "string") {
    throw new TypeError("design/brief.json 的 notes 必须是字符串");
  }
  if (!Array.isArray(value.assets)) {
    throw new TypeError("design/brief.json 的 assets 必须是数组");
  }
  for (const asset of value.assets) assertAssetPath(asset);
  if ("sketch" in value) assertSketch(value.sketch);
}

function assertPoint(value: unknown, path: string, legacy: boolean) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
    !("x" in value && typeof value.x === "number" && Number.isFinite(value.x)) ||
    !("y" in value && typeof value.y === "number" && Number.isFinite(value.y)) ||
    (legacy && (value.x < 0 || value.x > 1200 || value.y < 0 || value.y > 720))) {
    throw new TypeError(`${path} 坐标无效`);
  }
}

export function assertSketch(value: unknown): asserts value is Sketch | LegacySketch {
  if (!value || typeof value !== "object" || !("formatVersion" in value) ||
      (value.formatVersion !== 1 && value.formatVersion !== 2) || !("items" in value)) {
    throw new TypeError("sketch 格式或版本不支持");
  }
  const legacy = value.formatVersion === 1;
  if (!Array.isArray(value.items)) throw new TypeError("sketch.items 必须是数组");
  for (const [index, item] of value.items.entries()) {
    const path = `sketch.items[${index}]`;
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new TypeError(`${path} 无效`);
    if (!legacy) {
      for (const key of ["name", "behavior", "color"]) {
        if (key in item && typeof item[key] !== "string") throw new TypeError(`${path}.${key} 必须是字符串`);
      }
      if ("color" in item && !/^#[a-f0-9]{6}$/i.test(item.color)) throw new TypeError(`${path}.color 无效`);
    }
    if (item.kind === "stroke") {
      if (!Array.isArray(item.points) || !item.points.length) throw new TypeError(`${path}.points 不能为空`);
      for (const point of item.points) assertPoint(point, `${path}.points`, legacy);
    } else if (item.kind === (legacy ? "jump" : "arrow")) {
      assertPoint(item.from, `${path}.from`, legacy);
      assertPoint(item.to, `${path}.to`, legacy);
    } else if (legacy && ["hero", "platform", "star", "annotation"].includes(item.kind)) {
      assertPoint(item, path, true);
      if (item.kind === "annotation" && (typeof item.text !== "string" || !item.text.trim() ||
          item.text.length > 24 || /[\r\n]/.test(item.text))) throw new TypeError(`${path}.text 无效`);
    } else if (!legacy && ["rect", "ellipse", "frame", "text", "image"].includes(item.kind)) {
      assertPoint(item, path, false);
      if (![item.width, item.height].every(n => Number.isFinite(n) && n > 0)) throw new TypeError(`${path} 尺寸无效`);
      if (item.kind === "text" && typeof item.text !== "string") throw new TypeError(`${path}.text 无效`);
      if (item.kind === "image" && (typeof item.src !== "string" ||
          !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(item.src))) {
        throw new TypeError(`${path}.src 必须是内嵌的 PNG、JPEG 或 WebP 参考图`);
      }
    } else {
      throw new TypeError(`${path}.kind 不支持`);
    }
  }
}
