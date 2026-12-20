import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, readdir, readFile, realpath, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { parseSpec, type AcceptanceDriver } from "game-framework-lite/acceptance";
import { parsePlan, readPlan } from "@game-studio-lite/developer";
import type { Frames } from "@game-studio-lite/developer/layout";
import { runSuite } from "./runner.js";

export { runSuite };
export type TestResult = Awaited<ReturnType<typeof runSuite>>;

const sprout = new URL("../../../examples/sprout/", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));

async function json(path: string) {
  if (!(await lstat(path)).isFile()) throw Error("只接受普通 JSON 文件，不能使用链接");
  return JSON.parse(await readFile(path, "utf8")) as unknown;
}

async function versions(files: URL[]) {
  const model = createHash("sha256");
  for (const file of files) model.update((await readFile(file, "utf8")).replaceAll("\r\n", "\n")).update("\0");
  return {
    tester: String(manifest.version), runtime: String(manifest.dependencies["game-framework-lite"]),
    model: model.digest("hex"),
  };
}

// 不依据报告里的路径、模块名或脚本加载代码，只允许内置驱动和已校验的声明式方案。
async function prepare(source: unknown, frames: Frames = []) {
  if (!source || typeof source !== "object" || !("kind" in source)) throw Error("缺少测试来源");
  if (source.kind === "sprout" && "spec" in source) {
    const entry = new URL("src/acceptance.ts", sprout);
    const { driver }: { driver: AcceptanceDriver<number> } = await import(entry.href);
    const spec = parseSpec(source.spec);
    return {
      source: { kind: "sprout", spec },
      versions: await versions([entry, new URL("src/model.ts", sprout)]),
      execute: () => runSuite(spec, driver),
    };
  }
  if (source.kind === "prototype" && "plan" in source && "revision" in source && typeof source.revision === "string") {
    const { revision } = source;
    const { game, spec, driver } = parsePlan(source.plan, revision, frames);
    const plan = "world" in game ? { version: 2, revision, world: game.world, spec }
      : { version: 1, revision, actions: game.actions, states: game.states, spec };
    const model = "world" in game ? import.meta.resolve("@game-studio-lite/developer/motion")
      : import.meta.resolve("@game-studio-lite/developer/model");
    return {
      source: { kind: "prototype", revision, plan },
      versions: await versions([new URL(model)]),
      execute: () => runSuite(spec, driver),
    };
  }
  throw Error("不支持的测试来源");
}

async function projectSuite(root: string) {
  if (root === await realpath(sprout)) return prepare({ kind: "sprout", spec: await json(join(root, "game.spec.json")) });
  const { raw, revision, frames } = await readPlan(root);
  // 在当前项目中解析引用，报告只保留可独立重放的世界坐标，不带画布或样式。
  return prepare({ kind: "prototype", revision, plan: raw }, frames);
}

/** 旧报告仍可复现，但设计、方案、驱动或验收标准变化后不能代表当前进度。 */
export async function latestCheck(directory: string) {
  const [latest] = await listReports(directory);
  if (!latest) return;
  const suite = await projectSuite(await realpath(directory));
  const report = await json(join(directory, "reports", latest.name));
  if (!report || typeof report !== "object" || !("formatVersion" in report) || report.formatVersion !== 1 ||
      !("source" in report) || !isDeepStrictEqual(report.source, suite.source) ||
      !("versions" in report) || !isDeepStrictEqual(report.versions, suite.versions) ||
      !("result" in report) || !report.result || typeof report.result !== "object" ||
      !("ok" in report.result) || typeof report.result.ok !== "boolean") return;
  const fingerprint = createHash("sha256").update(JSON.stringify([suite.source, suite.versions])).digest("hex");
  return { ...latest, ok: report.result.ok, fingerprint };
}

export async function testProject(directory: string, out?: string) {
  const root = await realpath(directory);
  const suite = await projectSuite(root);
  const result = await suite.execute();
  const report = {
    formatVersion: 1, createdAt: new Date().toISOString(), node: process.version,
    versions: suite.versions, source: suite.source, result,
  };
  let path: string;
  if (out) {
    path = resolve(out);
  } else {
    const folder = join(root, "reports");
    await mkdir(folder).catch(error => { if (error.code !== "EEXIST") throw error; });
    if (!(await lstat(folder)).isDirectory()) throw Error("reports 必须是普通目录，不能使用链接");
    path = join(folder, `tester-${randomUUID()}.json`);
  }
  await writeFile(path, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
  return { path, result };
}

/** 只重放报告内的输入，不依赖原目录，也不覆盖上一次的结果。 */
export async function replayReport(path: string) {
  const report = await json(path);
  if (!report || typeof report !== "object" || !("formatVersion" in report) || report.formatVersion !== 1 ||
      !("versions" in report) || !("source" in report) || !("result" in report)) {
    throw Error("Tester 报告格式无效或版本不支持");
  }
  const suite = await prepare(report.source);
  if (!isDeepStrictEqual(report.versions, suite.versions)) throw Error("Tester、Runtime 或玩法模型版本不匹配，不能直接复现");
  const result = await suite.execute();
  return { path: resolve(path), result, reproduced: isDeepStrictEqual(result, report.result) };
}

/** 工作台只接受当前项目下由 Tester 命名的报告，不接受客户端提供的文件路径。 */
export async function listReports(directory: string) {
  const folder = join(directory, "reports");
  const info = await lstat(folder).catch(error => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (!info) return [];
  if (!info.isDirectory()) throw Error("reports 必须是普通目录，不能使用链接");
  const files = await readdir(folder, { withFileTypes: true });
  const reports = await Promise.all(files.filter(file => file.isFile() &&
    /^tester-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.json$/.test(file.name)).map(async file => ({
      name: file.name, time: (await lstat(join(folder, file.name))).mtimeMs,
    })));
  return reports.sort((a, b) => b.time - a.time);
}

export async function replayProjectReport(directory: string, name: string) {
  if (!(await listReports(directory)).some(file => file.name === name)) throw Error("未找到此项目的测试报告");
  return replayReport(join(directory, "reports", name));
}
