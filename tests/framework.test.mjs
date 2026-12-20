import assert from "node:assert/strict";
import { realpath } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { evaluate } from "game-framework-lite/acceptance";
import { attachMini } from "game-framework-lite/mini/host";
import { attachCanvas } from "game-framework-lite/web";
import { standaloneConfig } from "game-framework-lite/vite";

test("Framework 在本仓库按职责分层，外部仍用原包名和子路径", async () => {
  const root = new URL("../packages/framework/", import.meta.url);
  for (const [entry, path] of [
    ["", "dist/runtime/index.js"],
    ["/web", "dist/platforms/web/canvas.js"],
    ["/web/canvas-view", "dist/renderers/canvas-view.js"],
    ["/mini/host", "dist/platforms/mini/host.js"],
    ["/acceptance", "dist/acceptance/index.js"],
    ["/vite", "build/render.mjs"],
  ]) {
    const resolved = new URL(import.meta.resolve(`game-framework-lite${entry}`));
    assert.equal(await realpath(resolved), await realpath(new URL(path, root)));
  }
  for (const api of [evaluate, attachMini, attachCanvas]) assert.equal(typeof api, "function");
});

test("Vite 仍会拒绝把迁移后的验收器打入游戏", async () => {
  const config = await standaloneConfig({ mode: "canvas" });
  const input = fileURLToPath(import.meta.resolve("game-framework-lite/acceptance"));
  await assert.rejects(build({
    ...config, configFile: false, logLevel: "silent",
    build: { write: false, rolldownOptions: { input } },
  }), /验收或测试文件不可进入发布包/);
});
