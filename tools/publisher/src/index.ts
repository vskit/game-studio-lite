import { createHash } from "node:crypto";
import { once } from "node:events";
import { lstat, mkdir, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { Worker } from "node:worker_threads";
import { openProject } from "@game-studio-lite/core";
import { inspectPlan } from "@game-studio-lite/developer";
import { latestCheck, testProject } from "@game-studio-lite/tester";
import { digest, inspectArchive, readArchive } from "./web.js";

export { previewPackage } from "./preview.js";
type Check = NonNullable<Awaited<ReturnType<typeof latestCheck>>>;
const sprout = new URL("../../../examples/sprout/", import.meta.url);

export class PublishError extends Error {
  constructor(message: string, readonly reason: "failed" | "changed") { super(message); }
}

// Tester 只比较玩法。页面、图层绑定或素材变化也应该使旧发布包失效。
async function source(root: string, check: Check) {
  const builtin = root === await realpath(sprout);
  const hash = createHash("sha256").update(check.fingerprint);
  if (builtin) {
    async function include(path: string) {
      const file = join(root, path);
      const entry = await lstat(file);
      if (entry.isDirectory()) {
        for (const child of (await readdir(file)).sort()) await include(`${path}/${child}`);
      } else if (entry.isFile()) {
        hash.update(path).update("\0").update(digest(await readFile(file)));
      } else throw Error(`发布输入不能是链接：${path}`);
    }
    for (const path of ["index.html", "style.css", "vite.config.mjs", "src", "assets"]) await include(path);
  } else {
    const plan = await inspectPlan(root);
    if (plan.problem || !plan.etag) throw Error(plan.problem || "请先确认开发方案");
    hash.update(plan.revision).update(plan.etag);
  }
  return { builtin, key: hash.digest("hex").slice(0, 20) };
}

export async function verifyPackage(path: string) {
  return inspectArchive(await readArchive(path)).info;
}

/** 独立命令和工作台均从这里发布。调用者不能指定执行入口、Vite 配置或输出路径。 */
export async function publishProject(directory: string, options: { maxBytes?: number } = {}) {
  const maxBytes = options.maxBytes ?? 64 * 1024 * 1024;
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw Error("ZIP 字节预算必须是正整数");
  const root = await realpath(directory);
  const project = await openProject(root);
  await project.assertAssets();
  const run = await testProject(root);
  const report = basename(run.path);
  if (!run.result.ok) throw new PublishError(`当前版本未通过测试，请查看 reports/${report}`, "failed");
  async function current() {
    const check = await latestCheck(root);
    if (!check?.ok || check.name !== report) throw new PublishError("项目或测试记录已变更，请重新打包", "changed");
    return source(root, check);
  }
  const { builtin, key } = await current();
  const worker = new Worker(new URL("./build.js", import.meta.url), {
    workerData: { root, builtin, maxBytes }, env: { ...process.env, NODE_ENV: "production" },
  });
  const [bytes] = await once(worker, "message") as [Uint8Array];
  const sha256 = digest(bytes);
  const { info } = inspectArchive({ bytes, sha256 });
  await project.assertAssets();
  if ((await current()).key !== key) throw new PublishError("构建期间发布内容已变更，请重新打包", "changed");
  const dist = join(root, "dist");
  await mkdir(dist, { recursive: true });
  if (!(await lstat(dist)).isDirectory()) throw Error("dist 必须是普通目录，不能使用链接");
  const createdAt = Date.now();
  const output = `dist/web-${key}${sha256.slice(0, 16)}-${createdAt}.zip`;
  const path = join(root, output);
  await writeFile(path, bytes, { flag: "wx" });
  try {
    if ((await current()).key !== key) throw new PublishError("写入期间项目已变更，请重新打包", "changed");
  } catch (error) {
    await rm(path, { force: true });
    throw error;
  }
  return { ...info, output, createdAt, report: `reports/${report}`, passed: run.result.passed };
}

/** 旧版只绑定测试指纹。新包同时绑定构建输入和实际 ZIP 内容，优先于旧版。 */
async function currentArchive(directory: string, check?: Check) {
  check ??= await latestCheck(directory);
  if (!check?.ok) return;
  const root = await realpath(directory);
  const dist = join(root, "dist");
  if (!await lstat(dist).then(s => s.isDirectory(), () => false)) return;
  const entries = await readdir(dist, { withFileTypes: true });
  const packages = entries.flatMap(entry => {
    const match = entry.isFile() && /^web-([a-f0-9]{20})([a-f0-9]{16})?-(\d{13})\.zip$/.exec(entry.name);
    return match ? [{ name: entry.name, key: match[1], legacy: !match[2], createdAt: Number(match[3]) }] : [];
  });
  if (!packages.length) return;
  const project = await openProject(root);
  if (project.assetDiagnostics.length) return;
  const { key } = await source(root, check);
  const current = packages.filter(e => !e.legacy && e.key === key);
  const candidates = current.length ? current : packages.filter(e => e.legacy && e.key === check.fingerprint.slice(0, 20));
  const newest = candidates.sort((a, b) => b.createdAt - a.createdAt)[0];
  if (!newest) return;
  const archive = await readArchive(join(dist, newest.name));
  return { archive, info: { output: `dist/${newest.name}`, createdAt: newest.createdAt,
    bytes: archive.bytes.length, sha256: archive.sha256, legacy: newest.legacy } };
}

export async function latestRelease(directory: string, check?: Check) {
  return (await currentArchive(directory, check))?.info;
}

export async function downloadRelease(directory: string, output: string) {
  const release = await currentArchive(directory);
  if (!release || release.info.output !== output) return;
  inspectArchive(release.archive);
  return release.archive.bytes;
}
