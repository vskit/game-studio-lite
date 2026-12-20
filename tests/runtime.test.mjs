import assert from "node:assert/strict";
import { realpath } from "node:fs/promises";
import test from "node:test";
import { evaluate } from "game-framework-lite/acceptance";
import { attachMini } from "game-framework-lite/mini/host";
import { attachCanvas } from "game-framework-lite/web";

test("Studio 使用本仓库的 Runtime，游戏与验收入口无需启动编辑器", async () => {
  const entry = new URL(import.meta.resolve("game-framework-lite"));
  assert.equal(await realpath(entry), await realpath(new URL("../packages/runtime/dist/src/index.js", import.meta.url)));
  for (const api of [evaluate, attachMini, attachCanvas]) assert.equal(typeof api, "function");
});
