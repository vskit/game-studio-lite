import { execFileSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkedDirectory } from "./render.mjs";

const workspace = join(import.meta.dirname, "..");
export const tsc = fileURLToPath(import.meta.resolve("typescript/bin/tsc"));
export const manifest = JSON.parse(await readFile(join(workspace, "package.json"), "utf8"));

// 安装包只提供编译过的模块，不携带仓库开发命令、游戏素材或第三方引擎。
function packageManifest() {
  const { name, version, type, sideEffects, engines } = manifest;
  // 同一份入口清单：仓库从 dist/ 加载，压缩包直接以编译目录为根。
  const relative = path => path.replace(/^\.\/dist\//, "./");
  const exports = Object.fromEntries(Object.entries(manifest.exports).map(([key, entry]) =>
    [key, { types: relative(entry.types), import: relative(entry.import) }]));
  return {
    name, version, type, sideEffects, engines, private: true,
    types: exports["."].types, exports,
    peerDependencies: manifest.peerDependencies,
    peerDependenciesMeta: manifest.peerDependenciesMeta,
  };
}

/** 在空目录重新编译，避免旧 dist 文件、示例产物和本机配置意外混入压缩包。 */
export async function packFramework() {
  const npm = process.env.npm_execpath;
  if (!npm) throw new Error("请通过 npm run pack:framework 调用打包器");
  const output = await checkedDirectory(workspace, "dist", "packages");
  await mkdir(output, { recursive: true });
  const stage = await mkdtemp(join(output, ".stage-"));
  try {
    execFileSync(process.execPath, [
      tsc, "-p", "tsconfig.json", "--composite", "false", "--outDir", stage,
    ], { cwd: workspace, stdio: "inherit" });
    await writeFile(join(stage, "package.json"), JSON.stringify(packageManifest(), null, 2) + "\n");
    await copyFile(join(import.meta.dirname, "package.md"), join(stage, "README.md"));
    await mkdir(join(stage, "build"));
    for (const file of ["render.mjs", "render.d.mts", "laya.mjs"]) {
      await copyFile(join(import.meta.dirname, file), join(stage, "build", file));
    }
    const result = execFileSync(process.execPath, [npm, "pack", "--ignore-scripts", "--json"], {
      cwd: stage, encoding: "utf8",
    });
    const [archive] = JSON.parse(result);
    const path = join(output, archive.filename);
    await copyFile(join(stage, archive.filename), path);
    return { path, archive };
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { path, archive } = await packFramework();
  console.log(`${path} (${archive.entryCount} 个文件，${archive.size} 字节)`);
}
