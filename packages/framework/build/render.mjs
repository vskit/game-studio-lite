import { lstat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { layaLibraries } from "./laya.mjs";

export const adapters = Object.freeze({ canvas: "canvas-view", pixi: "pixi", laya: "laya" });

export function renderer(key) {
  if (typeof key !== "string" || !Object.hasOwn(adapters, key)) {
    throw new Error(`未知渲染器 ${JSON.stringify(key)}，可选 canvas、pixi、laya`);
  }
  return key;
}

// 逐层拒绝符号链接或目录联接，避免创建项目或清空发布目录时写到别处。
export async function checkedDirectory(base, ...parts) {
  let path = base;
  for (const part of parts) {
    path = resolve(path, part);
    const stat = await lstat(path).catch(error => {
      if (error.code !== "ENOENT") throw error;
    });
    if (stat && !stat.isDirectory()) throw new Error(`需要普通目录，不能是文件或链接：${path}`);
  }
  return path;
}

/** 仓库内使用 TypeScript 源文件，独立项目使用已安装包的 ESM 入口。两者共用隔离检查。 */
export async function renderConfig(key, preview, entry) {
  const path = entry(adapters[renderer(key)]);
  return {
    base: "./",
    resolve: { alias: { "@renderer": path } },
    plugins: [key === "laya" && !preview && await layaLibraries(), {
      name: "check-renderer-isolation",
      moduleParsed({ id }) {
        const file = id.replaceAll("\\", "/").split("?")[0];
        if (/\/(acceptance(?:\/index)?\.[jt]s|game\.spec\.json|[^/]+\.test\.[jt]s)$/.test(file)) {
          this.error(`验收或测试文件不可进入发布包：${file}`);
        }
      },
      generateBundle(_, bundle) {
        const modules = Object.values(bundle).flatMap(file => file.type === "chunk" ? file.moduleIds : [])
          .map(id => id.replaceAll("\\", "/"));
        for (const name of Object.values(adapters)) {
          const used = modules.includes(entry(name).replaceAll("\\", "/"));
          if (used !== (name === adapters[key])) this.error(`Unexpected adapter graph: ${name} in ${key}`);
        }
        if (modules.some(id => id.includes("/node_modules/pixi.js/")) !== (key === "pixi")) {
          this.error(`Incorrect PixiJS dependency in ${key}`);
        }
        const libraries = Object.keys(bundle).filter(file => file.startsWith("laya-engine/"));
        if (libraries.length !== (key === "laya" ? 2 : 0)) this.error(`Unexpected LayaAir files in ${key}`);
      },
    }],
  };
}

/** 独立项目从安装包自身解析适配器，不读取框架仓库路径或仓库级配置。 */
export async function standaloneConfig({ mode, isPreview }, fallback = "canvas") {
  const key = renderer(["development", "production"].includes(mode) ? fallback : mode);
  if (key === "pixi" && !isPreview) {
    try { import.meta.resolve("pixi.js"); } catch {
      throw new Error("PixiJS 是可选依赖，请在游戏目录运行 npm install pixi.js@8.23.0");
    }
  }
  const entry = name => fileURLToPath(import.meta.resolve(`game-framework-lite/web/${name}`));
  const outDir = await checkedDirectory(process.cwd(), "dist", key);
  return {
    ...await renderConfig(key, isPreview, entry),
    build: { outDir, emptyOutDir: true },
    cacheDir: join("node_modules", ".vite", key),
  };
}
