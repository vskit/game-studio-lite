import { createHash, randomUUID } from "node:crypto";
import { copyFile, cp, lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { build, preview } from "vite";
import { openProject } from "@game-studio-lite/core";
import { createAssistant, type Assistant } from "@game-studio-lite/ai";
import { editable, markdown } from "@game-studio-lite/designer/document";
import { checkPlan, parsePlan } from "./plan.js";

export { checkPlan, parsePlan };

export async function handoff(directory: string) {
  const root = await realpath(directory);
  const project = await openProject(root);
  const { design, manifest: { name } } = project;
  if (!design || (!design.notes.trim() && !design.sketch?.items.length)) throw Error("请先在 Designer 保存设计说明或草图");
  const revision = createHash("sha256").update(JSON.stringify([name, design])).digest("hex");
  const description = markdown({ name, notes: design.notes, assets: design.assets, sketch: editable(design.sketch) }, false);
  const brief = `请依据文末设计编写可试玩的点击或分支游戏方案。只输出以下结构的 JSON，示例内容全部替换为实际规则：
${JSON.stringify({
    version: 1, revision,
    actions: [{ id: "choose", label: "选择", color: "#168477" }],
    states: [{ id: "start", prompt: "选一个目标", on: { choose: "end" } },
      { id: "end", prompt: "已完成", on: { choose: null }, light: "choose", after: { ticks: 60, to: "start" } }],
    spec: { version: 1, title: "游戏名", goal: "目标", controls: "操作说明", rules: ["规则"],
      cases: [{ name: "选择后完成", tape: { seed: 1, ticks: 1, commands: [{ tick: 0, input: "choose" }] },
        checkpoints: [{ at: 1, expect: { state: "end" } }] }] },
  })}
最多 12 个操作、128 个状态，id 以小写英文字母开头，只用小写字母、数字、下划线和连字符。第一个状态为起点。
on 列出显示的操作，值为目标状态，null 表示仅展示。light 可选，用于高亮。after 可选，无有效操作时经过指定帧数后跳转。每秒 60 步，每步最多跳转一次。
验收输入 tick 从 0 开始；at 为已完成步数，最后一个 at 必须等于 ticks。快照可检查 state、light（无高亮为 null）、elapsed（计时状态已等待的步数）。覆盖成功与失败或重试。
不把图形自动当作规则。若关键规则不清楚或不能用这些操作表达，只返回 {"question":"待确认问题"}。

${description}`;
  return { root, project, revision, brief };
}

async function folder(root: string, name: string, create = false) {
  const path = join(root, name);
  if (create) await mkdir(path).catch(error => { if (error.code !== "EEXIST") throw error; });
  if (!(await lstat(path)).isDirectory()) throw Error(`${name} 必须是普通目录，不能是链接`);
  return path;
}

export async function suggest(directory: string, assistant: Assistant | undefined = createAssistant(), expectedRevision?: string) {
  if (!assistant) throw Error("请配置 OPENAI_API_KEY，或用 brief 离线交接");
  const { root, brief, revision } = await handoff(directory);
  if (expectedRevision !== undefined && expectedRevision !== revision) throw Error("设计已变更，请重新打开后再请求方案");
  const response = await assistant({ task: "prototype", brief }, AbortSignal.timeout(180000));
  if (!("text" in response)) throw Error("模型没有返回开发方案");
  const raw = JSON.parse(response.text);
  if (typeof raw?.question === "string") throw Error(`需要确认：${raw.question}`);
  await checkPlan(raw, revision);
  return { root, text: JSON.stringify(raw, null, 2) + "\n" };
}

export async function propose(directory: string, assistant?: Assistant) {
  const { root, text } = await suggest(directory, assistant);
  const path = join(await folder(root, "development", true), `proposal-${randomUUID()}.json`);
  await writeFile(path, text, { flag: "wx" });
  return path;
}

async function planText(root: string) {
  const path = join(await folder(root, "development"), "plan.json");
  if (!(await lstat(path)).isFile()) throw Error("development/plan.json 必须是普通文件");
  return readFile(path, "utf8");
}

export async function inspectPlan(directory: string) {
  const { root, brief, revision } = await handoff(directory);
  const text = await planText(root).catch(error => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  const etag = text === null ? null : createHash("sha256").update(text).digest("hex");
  let problem = "";
  if (text !== null) {
    try { parsePlan(JSON.parse(text), revision); }
    catch (error) { problem = error instanceof Error ? error.message : "方案无效"; }
  }
  return { brief, revision, text, etag, problem };
}

/** 确认前离线回放验收用例；写入前重新读取设计和方案，拒绝旧窗口覆盖后续编辑。 */
export async function confirmPlan(directory: string, text: string, etag: string | null) {
  const { root, revision } = await handoff(directory);
  const raw: unknown = JSON.parse(text);
  await checkPlan(raw, revision);
  const path = join(await folder(root, "development", true), "plan.json");
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(raw, null, 2) + "\n", { flag: "wx" });
    const latest = await inspectPlan(root);
    if (latest.etag !== etag || latest.revision !== revision) throw Error("设计或方案已变更，请复制草稿后重新打开");
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
  return inspectPlan(root);
}

/** 读取确认版但不提前执行用例，让 Tester 能保留失败现场。 */
export async function readPlan(directory: string) {
  const { root, project, revision } = await handoff(directory);
  const raw: unknown = JSON.parse(await planText(root));
  return { root, project, revision, raw };
}

export async function verify(directory: string) {
  const { root, project, revision, raw } = await readPlan(directory);
  const plan = await checkPlan(raw, revision);
  await project.assertAssets();
  return { root, ...plan };
}

/** 在工具自己的目录编译固定模板，不加载项目的 Vite 配置、插件或源码。 */
export async function generate(directory: string) {
  const { root, game, spec, report } = await verify(directory);
  const stage = await mkdtemp(join(import.meta.dirname, "build-"));
  try {
    const src = join(stage, "src");
    await mkdir(src);
    for (const file of ["model.ts", "player.ts"]) await copyFile(join(import.meta.dirname, "../src", file), join(src, file));
    for (const file of ["index.html", "style.css"]) await copyFile(join(import.meta.dirname, "../template", file), join(src, file));
    await writeFile(join(src, "main.ts"), `import { mount } from "./player.ts";\n\nmount(${JSON.stringify(game, null, 2)});\n`);
    await writeFile(join(stage, "game.spec.json"), JSON.stringify(spec, null, 2) + "\n");
    await build({
      root: src, configFile: false, envDir: false, publicDir: false, base: "./", logLevel: "error",
      build: { outDir: join(stage, "web") },
    });
    const output = await mkdtemp(join(await folder(root, "dist", true), "developer-"));
    try {
      for (const file of ["src", "web", "game.spec.json"]) {
        await cp(join(stage, file), join(output, file), { recursive: true, force: false, errorOnExist: true });
      }
    } catch (error) {
      await rm(output, { recursive: true, force: true });
      throw error;
    }
    return { output, report };
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

/** 只预览本次生成的静态网站，不读取游戏项目自身的配置。 */
export function previewPrototype(output: string) {
  return preview({
    root: output, configFile: false, envDir: false, publicDir: false,
    build: { outDir: "web" }, preview: { host: "127.0.0.1", port: 0, cors: false },
  });
}
