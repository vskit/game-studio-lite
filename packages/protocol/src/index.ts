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
}
