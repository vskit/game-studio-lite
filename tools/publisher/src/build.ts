import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parentPort, workerData } from "node:worker_threads";
import { withWebBuild } from "@game-studio-lite/developer";
import { build } from "vite";
import { packSite } from "./web.js";

// 生产构建独占工作线程，避免 Vite 改动工作台或同时运行的开发服务的环境。
const { root, builtin, maxBytes } = workerData as { root: string; builtin: boolean; maxBytes: number };

async function buildSite() {
  if (!builtin) return withWebBuild(root, web => packSite(web, maxBytes));
  const web = await mkdtemp(join(tmpdir(), "studio-web-"));
  try {
    await build({ root, publicDir: false, envDir: false, logLevel: "error", build: { outDir: web, emptyOutDir: false } });
    return await packSite(web, maxBytes);
  } finally {
    await rm(web, { recursive: true, force: true });
  }
}

parentPort!.postMessage(await buildSite());
