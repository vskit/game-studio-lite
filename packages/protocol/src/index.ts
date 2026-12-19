/** game.json 的最小公共字段。版本号指文件格式，不是游戏的发布版本。 */
export interface GameManifest {
  formatVersion: 1;
  name: string;
}

/** 只检查公共字段，保留各工具暂时不认识的扩展字段。 */
export function assertGameManifest(value: unknown): asserts value is GameManifest {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("game.json 必须是一个 JSON 对象");
  }
  if (!("formatVersion" in value) || value.formatVersion !== 1) {
    throw new TypeError("game.json 的 formatVersion 当前只支持数字 1");
  }
  if (!("name" in value) || typeof value.name !== "string" || !value.name.trim()) {
    throw new TypeError("game.json 的 name 必须是非空字符串");
  }
}
