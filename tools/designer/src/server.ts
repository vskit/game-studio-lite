import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage } from "node:http";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createAssistant, type Assistant, type DesignInput } from "@game-studio-lite/ai";
import { openProject, type GameProject } from "@game-studio-lite/core";
import { assertSketch } from "@game-studio-lite/protocol";
import { editable, type DocumentState } from "./document.js";

function snapshot(project: GameProject): DocumentState {
  const { manifest, design } = project;
  const { formatVersion, sketch, notes, assets, ...extensions } = design ?? {};
  return {
    name: manifest.name,
    notes: notes ?? "",
    sketch: editable(sketch),
    assets: assets ?? [],
    extensions,
    warnings: project.assetDiagnostics.map(issue => issue.message),
    revision: createHash("sha256").update(JSON.stringify([manifest, design])).digest("hex"),
  };
}

async function readJSON(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 16 * 1024 * 1024) throw new RangeError("草图超过 16 MiB，请缩小参考图或减少笔画后保存");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

async function readDraft(request: IncomingMessage) {
  const draft = await readJSON(request);
  if (!draft || typeof draft !== "object" || !("notes" in draft) || typeof draft.notes !== "string" ||
    !("revision" in draft) || !("sketch" in draft)) throw new TypeError("缺少设计说明、草图或修订号");
  assertSketch(draft.sketch);
  const name = "name" in draft && typeof draft.name === "string" ? draft.name.trim() : "";
  return { name, notes: draft.notes, sketch: draft.sketch, revision: draft.revision };
}

async function readInput(request: IncomingMessage): Promise<DesignInput> {
  const body = await readJSON(request);
  if (!body || typeof body !== "object" || !("task" in body) ||
      (body.task !== "review" && body.task !== "visual") ||
      !("brief" in body) || typeof body.brief !== "string" || !body.brief.trim()) {
    throw new TypeError("请选择生成任务并提供设计说明");
  }
  const input: DesignInput = { task: body.task, brief: body.brief };
  if ("image" in body) {
    if (typeof body.image !== "string" || !/^data:image\/png;base64,[a-z0-9+/]+=*$/i.test(body.image)) {
      throw new TypeError("只接收画布导出的 PNG 快照");
    }
    input.image = body.image;
  }
  return input;
}

// 工作台每次启动的本地端口不同，不能用按来源隔离的 localStorage 保存跨项目偏好。
const colorPattern = /^#[0-9a-f]{6}$/i;
async function readColors(path: string): Promise<string[]> {
  try {
    const data: unknown = JSON.parse(await readFile(path, "utf8"));
    if (Array.isArray(data)) return data.filter(c => typeof c === "string" && colorPattern.test(c)).slice(0, 8);
  } catch (error) {
    if (!(error instanceof SyntaxError) && (error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  return [];
}

let colorQueue = Promise.resolve();
async function rememberColor(directory: string, path: string, color: string) {
  const colors = [color, ...(await readColors(path)).filter(c => c !== color)].slice(0, 8);
  await mkdir(directory, { recursive: true });
  const temp = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, JSON.stringify(colors), { flag: "wx" });
    await rename(temp, path);
  } finally { await rm(temp, { force: true }); }
  return colors;
}

/** 显式启动时只服务指定目录；默认模式只枚举本工具创建的项目。 */
export function createDesignerServer(directory?: string, library = resolve("games"),
  assistant: Assistant | null = createAssistant() ?? null, preferences = resolve(homedir(), ".game-studio-lite")) {
  const colorsFile = resolve(preferences, "designer-colors.json");
  async function entries() {
    try {
      const files = await readdir(library, { withFileTypes: true });
      return files.filter(f => f.isDirectory() && /^draft-[a-f0-9-]{36}$/.test(f.name)).map(f => f.name);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
  }
  let saving = false;
  let generating = false;
  return createServer(async (request, response) => {
    const host = `127.0.0.1:${request.socket.localPort}`;
    const { method, url, headers } = request;
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; worker-src 'self' blob:; frame-ancestors 'none'; object-src 'none'");
    function send(status: number, data: unknown) {
      response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify(data));
    }
    if (headers.host !== host || (method !== "GET" && headers.origin !== `http://${host}`)) {
      return send(403, "仅允许本机 Designer 访问");
    }
    try {
      if (url === "/api/colors" && method === "GET") return send(200, await readColors(colorsFile));
      if (url === "/api/colors" && method === "PUT") {
        const color = await readJSON(request);
        if (typeof color !== "string" || !colorPattern.test(color)) return send(400, "需要六位十六进制颜色");
        const result = colorQueue.then(() => rememberColor(preferences, colorsFile, color.toLowerCase()));
        colorQueue = result.then(() => {}, () => {});
        return send(200, await result);
      }
      if (url === "/api/assistant" && method === "GET") return send(200, { enabled: !!assistant });
      if (url === "/api/assistant" && method === "POST") {
        if (!assistant) return send(503, "尚未配置模型，可继续离线编辑和导出");
        const input = await readInput(request);
        if (generating) return send(409, "另一个生成任务正在进行");
        generating = true;
        const cancel = new AbortController();
        response.once("close", () => cancel.abort());
        try {
          return send(200, await assistant(input, AbortSignal.any([cancel.signal, AbortSignal.timeout(180000)])));
        } catch (reason) {
          return send(502, reason instanceof Error && !/^(fetch failed|TimeoutError)/.test(reason.message)
            ? reason.message : "请求模型失败，请检查网络或稍后再试");
        } finally {
          generating = false;
        }
      }
      if (!directory && url === "/api/projects" && method === "GET") {
        const list = [];
        for (const id of await entries()) {
          try {
            const project = await openProject(resolve(library, id));
            list.push({ id, name: project.manifest.name });
          } catch {
            list.push({ id, name: `无法读取 · ${id}` });
          }
        }
        return send(200, list);
      }
      const endpoint = /^\/api\/design(?:\/(draft-[a-f0-9-]{36}))?$/.exec(url ?? "");
      if (endpoint && (method === "GET" || method === "PUT")) {
        let id = endpoint[1];
        if (id && (directory || !(await entries()).includes(id))) return send(404, "项目不存在");
        let root = directory ?? (id ? resolve(library, id) : undefined);
        if (method === "GET") {
          if (!root) return send(200, {
            id: "", name: "未命名设计", revision: "", notes: "", sketch: editable(), assets: [], warnings: [],
          });
          return send(200, { ...snapshot(await openProject(root)), id });
        }
        const draft = await readDraft(request);
        if (saving) return send(409, "正在保存，请稍后重试");
        saving = true;
        try {
          if (!root) {
            if (draft.revision !== "" || !draft.name) return send(400, "请输入设计名称");
            id = `draft-${randomUUID()}`;
            root = resolve(library, id);
            await mkdir(library, { recursive: true });
            await mkdir(root);
            await writeFile(resolve(root, "game.json"), JSON.stringify({ formatVersion: 1, name: draft.name }), { flag: "wx" });
          }
          const project = await openProject(root);
          if ((directory || endpoint[1]) && snapshot(project).revision !== draft.revision) {
            return send(409, "项目文件已被修改，请先导出当前草稿，再刷新页面");
          }
          if (!directory && draft.name) project.manifest.name = draft.name;
          project.design ??= { formatVersion: 1, notes: "", assets: [] };
          project.design.notes = draft.notes;
          project.design.sketch = draft.sketch;
          await project.save();
          return send(200, { ...snapshot(project), id });
        } finally {
          saving = false;
        }
      }
      const path = url?.split("?")[0];
      const file = path === "/" ? "/index.html" : path;
      if (method === "GET" && file && (file === "/index.html" || /^\/assets\/[\w.-]+\.(js|css|woff2)$/.test(file))) {
        const content = await readFile(new URL(`./web${file}`, import.meta.url));
        const type = file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" : file.endsWith(".woff2") ? "font/woff2" : "text/html";
        response.writeHead(200, { "Content-Type": `${type}; charset=utf-8` });
        return response.end(content);
      }
      send(404, "未找到资源");
    } catch (error) {
      send(400, error instanceof Error ? error.message : "项目读写失败");
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const directory = process.argv[2] ? resolve(process.argv[2]) : undefined;
  const server = createDesignerServer(directory);
  server.listen(0, "127.0.0.1", () => {
    const address = server.address();
    if (address && typeof address !== "string") {
      console.log(`Designer · ${directory ?? resolve("games")}\nhttp://127.0.0.1:${address.port}/`);
    }
  });
}
