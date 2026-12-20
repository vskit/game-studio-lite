import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { manifest, packFramework, tsc } from "./pack.mjs";

const { path, archive } = await packFramework();
for (const { path: file } of archive.files) {
  assert.match(file, /^(package\.json|README\.md|build\/(render\.d\.mts|(render|laya)\.mjs)|((runtime|renderers|platforms\/(web|mini))\/[^/]+|acceptance\/index)\.(js|d\.ts))$/);
}
const files = new Set(archive.files.map(file => `./${file.path}`));
for (const [name, entry] of Object.entries(manifest.exports)) {
  assert.ok(!name.includes("*"), `不能通过通配符暴露内部模块：${name}`);
  for (const path of [entry.import, entry.types]) {
    assert.ok(files.has(path.replace(/^\.\/dist\//, "./")), `缺少入口文件：${path}`);
  }
}

// 使用外部项目自己的解析上下文：不继承仓库 paths、DOM、Node 类型或 skipLibCheck。
async function typecheck(cwd, name, lib, source) {
  await writeFile(join(cwd, `${name}.mts`), source);
  await writeFile(join(cwd, `${name}.json`), JSON.stringify({
    compilerOptions: { strict: true, noEmit: true, module: "NodeNext", target: "ES2022", lib, types: [] },
    files: [`${name}.mts`],
  }));
  execFileSync(process.execPath, [tsc, "-p", `${name}.json`],
    { cwd, stdio: "inherit" });
}

// 在系统临时目录中安装，避免测试误用仓库自己的 exports、开发依赖或源码。
const cwd = await mkdtemp(join(tmpdir(), "gfl package-"));
try {
  await writeFile(join(cwd, "package.json"), '{"private":true,"type":"module"}');
  execFileSync(process.execPath, [process.env.npm_execpath, "install", "--offline", "--ignore-scripts",
    "--no-audit", "--no-fund", path], { cwd, stdio: "inherit" });
  await typecheck(cwd, "logic", ["ES2022"], `
    import { Game, type World, type Scope, type Replay } from "game-framework-lite";
    import { type FrameClock, type MiniAPI } from "game-framework-lite/mini/api";
    import { attachMini, type MiniApp } from "game-framework-lite/mini/host";
    import { miniStorage } from "game-framework-lite/mini/services";
    import { type AcceptanceDriver } from "game-framework-lite/acceptance";
    declare const api: MiniAPI, clock: FrameClock, app: MiniApp;
    const game = new Game({ storage: miniStorage(api) });
    const world: World<typeof game.services> = { modules: [() => [({ scope }) => {
      scope.defer(attachMini(api, clock, app));
      return dt => { game.services.storage.setItem("dt", String(dt)); };
    }]] };
    const entered: Promise<boolean> = game.replace(world);
  `);
  await typecheck(cwd, "browser", ["ES2022", "DOM"], `
    import { attachSurface } from "game-framework-lite/web";
    import type { Backend } from "game-framework-lite/web/sprites";
    import { backend as canvas } from "game-framework-lite/web/canvas-view";
    import { backend as pixi } from "game-framework-lite/web/pixi";
    import { backend as laya } from "game-framework-lite/web/laya";
    import { standaloneConfig } from "game-framework-lite/vite";
    const renderers: Backend[] = [canvas, pixi, laya];
    const path: string = (await standaloneConfig({ mode: "canvas" })).resolve.alias["@renderer"];
  `);
  execFileSync(process.execPath, ["--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import * as core from "game-framework-lite";
    import { FixedStep } from "game-framework-lite";
    import { attachSurface } from "game-framework-lite/web";
    import { backend } from "game-framework-lite/web/canvas-view";
    import { viewport } from "game-framework-lite/mini/host";
    import { miniStorage } from "game-framework-lite/mini/services";
    import { evaluate } from "game-framework-lite/acceptance";
    import { standaloneConfig } from "game-framework-lite/vite";
    for (const name of [
      "Scope", "EventBus", "Signal", "Scheduler", "Game", "FixedStep", "InputTape", "playback", "seededRandom",
      "clamp", "lerp", "distanceSquared", "intersects", "Pool", "StateMachine", "tween", "AssetManager", "Panels",
      "Entities", "Camera2D", "saveSlot", "parseReplay", "replayCursor", "defineAtlas", "frameClip", "particleTrack",
    ]) assert.equal(typeof core[name], "function", name);
    assert.throws(() => import.meta.resolve("game-framework-lite/web/cleanup"), { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" });
    assert.equal(new FixedStep().advance(1/30, () => {}), 2);
    assert.equal(backend.name, "Canvas 2D");
    for (const fn of [attachSurface, viewport, miniStorage, evaluate]) assert.equal(typeof fn, "function");
    assert.throws(() => import.meta.resolve("pixi.js"), { code: "ERR_MODULE_NOT_FOUND" });
    await assert.rejects(standaloneConfig({ mode: "pixi" }), /npm install pixi.js/);
    assert.match((await standaloneConfig({ mode: "canvas" })).resolve.alias["@renderer"], /canvas-view\\.js$/);
  `], { cwd, stdio: "inherit" });
  console.log(`安装包离线验证通过：${archive.filename}，${archive.size} 字节`);
} finally {
  await rm(cwd, { recursive: true, force: true });
}
