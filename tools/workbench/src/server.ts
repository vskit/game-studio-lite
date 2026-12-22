import { execFile } from "node:child_process";
import { once } from "node:events";
import { readdir, readFile } from "node:fs/promises";
import { createServer, type IncomingMessage } from "node:http";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { createProject, openProject } from "@game-studio-lite/core";
import { createDesignerServer, snapshot } from "@game-studio-lite/designer/server";
import { handoff, phase, reviewPrompt } from "@game-studio-lite/designer/alignment";
import { downloadRelease, hasStaticSite, inspectMini, latestRelease, previewSite, PublishError, publishProject } from "@game-studio-lite/publisher";

const host = "127.0.0.1";
const game = "examples/sprout";

export interface Project {
  id: string;
  name: string;
  playable: boolean;
  designed?: boolean;
  notes?: string;
  objects?: number;
  assets?: number;
  alignment?: ReturnType<typeof phase>;
  decisions?: number;
  archive?: Awaited<ReturnType<typeof latestRelease>>;
  error?: string;
}

export interface Service {
  id: string;
  tool: "designer" | "play" | "preview" | "site";
  project: string;
  url: string;
  output?: string;
}

export interface State {
  projects: Project[];
  services: Service[];
}

async function projectsIn(root: string, folder: string, only?: string) {
  const projects: Project[] = [];
  const entries = await readdir(join(root, folder), { withFileTypes: true }).catch(error => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const id = `${folder}/${entry.name}`;
    // examples 只注册公开基准，旧工作区残留的测试工程不进入项目库。
    if (folder === "examples" && id !== game) continue;
    if (only && only !== id) continue;
    try {
      const directory = join(root, id);
      const doc = snapshot(await openProject(directory));
      const item: Project = { id, name: doc.name, playable: id === game || await hasStaticSite(directory),
        notes: doc.notes, objects: doc.sketch.items.length, assets: doc.assets.length,
        alignment: phase(doc), decisions: doc.alignment?.items.length ?? 0,
        designed: !!(doc.notes.trim() || doc.sketch.items.length) };
      if (item.playable) item.archive = await latestRelease(directory).catch(() => undefined);
      projects.push(item);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      projects.push({ id, name: entry.name, playable: false,
        error: error instanceof Error ? error.message : "无法读取项目" });
    }
  }
  return projects.sort((a, b) => Number(b.playable) - Number(a.playable) || a.name.localeCompare(b.name, "zh"));
}

function address(server: { address(): string | { port: number } | null }) {
  const value = server.address();
  if (!value || typeof value === "string") throw new Error("未取得本机服务地址");
  return `http://${host}:${value.port}/`;
}

async function start(root: string, tool: Service["tool"], project: string, workbench: string) {
  if (tool === "site") return previewSite(join(root, project));
  if (tool === "designer") {
    const server = createDesignerServer(project ? join(root, project) : undefined, join(root, "games"),
      undefined, undefined, project ? `${workbench}?project=${encodeURIComponent(project)}` : workbench);
    server.listen(0, host);
    await once(server, "listening");
    return {
      url: address(server),
      close: () => new Promise<void>(done => server.close(() => done())),
    };
  }

  // Vite 会修改 NODE_ENV。分开运行，避免先启动的服务决定后续构建模式。
  const production = tool !== "play";
  const worker = new Worker(new URL("./game.js", import.meta.url), {
    workerData: { root: join(root, project), production },
    env: { ...process.env, NODE_ENV: production ? "production" : "development" },
  });
  const [started] = await once(worker, "message");
  worker.on("error", console.error);
  return {
    ...started as Pick<Service, "url" | "output">,
    async close() {
      if (worker.threadId === -1) return;
      worker.postMessage("stop");
      await once(worker, "exit");
    },
  };
}

async function body(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > 2 * 1024 * 1024) throw Error("提交内容不能超过 2 MiB");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export function createWorkbenchServer(root = resolve(".")) {
  const running = new Map<string, Promise<Service & { close(): Promise<void> }>>();
  const saving = new Set<string>();
  const projects = async (only?: string) => [
    ...await projectsIn(root, "games", only),
    ...await projectsIn(root, "examples", only),
  ];

  async function stop(id: string) {
    const pending = running.get(id);
    if (!pending) return;
    running.delete(id);
    const service = await pending;
    await service.close();
  }

  const server = createServer(async (request, response) => {
    const { method, headers, url = "/" } = request;
    const local = `${host}:${request.socket.localPort}`;
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; frame-src http://127.0.0.1:*; frame-ancestors 'none'; object-src 'none'; base-uri 'none'");
    function send(status: number, value: unknown) {
      response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify(value));
    }
    if (headers.host !== local || (method !== "GET" && headers.origin !== `http://${local}`)) {
      return send(403, "仅允许本机工作台访问");
    }
    try {
      const { pathname, searchParams } = new URL(url, `http://${local}`);
      if (method === "GET" && pathname === "/api/state") {
        const services = await Promise.all(running.values());
        return send(200, { services, projects: await projects() } satisfies State);
      }
      if (method === "POST" && pathname === "/api/create") {
        const value = await body(request);
        if (typeof value?.name !== "string" || !value.name.trim() || value.name.trim().length > 100 ||
            (value.notes !== undefined && (typeof value.notes !== "string" || value.notes.length > 10000))) {
          return send(400, "请输入项目名称（1–100 字）和可选的设计说明（最多 10000 字）");
        }
        const id = await createProject(join(root, "games"), value.name, value.notes);
        return send(201, { id: `games/${id}` });
      }
      if (method === "POST" && pathname === "/api/stop") {
        await stop(searchParams.get("id") ?? "");
        return send(200, null);
      }
      const project = searchParams.get("project") ?? "";
      const known = async () => (await projects(project)).find(p => p.id === project && !p.error);
      if (method === "GET" && pathname === "/api/download") {
        const item = await known();
        const output = item?.archive?.output;
        if (!output || output !== searchParams.get("file")) return send(404, "未找到当前发布包");
        const data = await downloadRelease(join(root, project), output);
        if (!data) return send(404, "发布包已变更，请刷新项目");
        response.writeHead(200, { "Content-Type": "application/zip",
          "Content-Disposition": `attachment; filename="${basename(output)}"` });
        return response.end(data);
      }
      if (method === "POST" && ["/api/handoff", "/api/review", "/api/publish", "/api/preflight"].includes(pathname)) {
        const item = await known();
        if (!item) return send(404, "项目不存在或无法打开，请刷新项目库");
        const directory = join(root, project);
        if (pathname === "/api/preflight") {
          try { return send(200, await inspectMini(directory, searchParams.get("target") ?? "")); }
          catch (error) { return send(400, error instanceof Error ? error.message : "小游戏预检失败"); }
        }
        if (pathname !== "/api/publish") {
          if (!item.designed) return send(400, "请先填写说明或绘制草图");
          const doc = snapshot(await openProject(directory));
          if (pathname === "/api/handoff" && phase(doc) !== "confirmed") return send(409, "请先确认当前版本的设计理解");
          const text = pathname === "/api/review" ? reviewPrompt(doc) : handoff(doc);
          return send(200, `项目目录：${project}\n\n` + text.replace("![设计草图](sketch.png)", "参考图见 design/brief.json 的 sketch 字段。"));
        }
        if (!item.playable) return send(400, "请先提供完整的 dist/site/index.html 和静态资源");
        if (saving.has(project)) return send(409, "正在打包，请稍后重试");
        saving.add(project);
        try {
          return send(200, await publishProject(directory));
        } catch (error) {
          if (error instanceof PublishError) return send(error.reason === "failed" ? 400 : 409, error.message);
          throw error;
        } finally {
          saving.delete(project);
        }
      }
      if (method === "POST" && pathname === "/api/launch") {
        const tool = searchParams.get("tool");
        if (tool !== "designer" && tool !== "play" && tool !== "preview" && tool !== "site") return send(400, "未知工具");
        if ((tool === "play" || tool === "preview") && project !== game) return send(400, "该项目没有接入游戏运行入口");
        const item = project ? await known() : undefined;
        if (project && !item) {
          return send(404, "项目不存在或无法打开，请刷新项目库");
        }
        if (tool === "site" && (!item?.playable || project === game)) return send(400, "请先提供独立静态站点");
        const id = `${tool}:${project}`;
        // 静态站使用内存快照，重新试玩时加载 Agent 刚刚构建的版本。
        if (tool === "site" && running.has(id)) await stop(id);
        let pending = running.get(id);
        if (!pending) {
          // 在监听端口前登记，避免多标签页同时启动同一个服务。
          pending = start(root, tool, project, address(server)).then(service => ({ id, tool, project, ...service }));
          running.set(id, pending);
          pending.catch(() => { if (running.get(id) === pending) running.delete(id); });
        }
        return send(200, await pending);
      }
      const file = pathname === "/" ? "/index.html" : pathname;
      if (method === "GET" && (file === "/index.html" || /^\/assets\/[\w.-]+\.(js|css|svg)$/.test(file))) {
        const content = await readFile(new URL(`./web${file}`, import.meta.url));
        const type = file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css"
          : file.endsWith(".svg") ? "image/svg+xml" : "text/html";
        response.writeHead(200, { "Content-Type": `${type}; charset=utf-8` });
        return response.end(content);
      }
      send(404, "未找到资源");
    } catch (error) {
      send(500, error instanceof Error ? error.message : "工作台操作失败");
    }
  });
  server.once("close", () => {
    for (const id of running.keys()) void stop(id).catch(console.error);
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createWorkbenchServer();
  server.listen(0, host, () => {
    const url = address(server);
    console.log(`Game Studio Lite · Workbench\n${url}\n保持此窗口打开，按 Ctrl+C 退出工作台和所有服务。`);
    if (process.argv.includes("--no-open")) return;
    const windows = process.platform === "win32";
    const command = windows ? "rundll32.exe" : process.platform === "darwin" ? "open" : "xdg-open";
    execFile(command, windows ? ["url.dll,FileProtocolHandler", url] : [url], error => {
      if (error) console.warn(`请在浏览器打开 ${url}`);
    });
  });
}
