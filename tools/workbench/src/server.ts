import { execFile } from "node:child_process";
import { once } from "node:events";
import { readdir, readFile } from "node:fs/promises";
import { createServer, type IncomingMessage } from "node:http";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { createAssistant } from "@game-studio-lite/ai";
import { openProject } from "@game-studio-lite/core";
import { createDesignerServer } from "@game-studio-lite/designer/server";
import { confirmPlan, inspectPlan, suggest } from "@game-studio-lite/developer";
import { listReports, replayProjectReport, testProject } from "@game-studio-lite/tester";

const host = "127.0.0.1";
const game = "examples/sprout";

export interface Project {
  id: string;
  name: string;
  playable: boolean;
  designed?: boolean;
  error?: string;
}

export interface Service {
  id: string;
  tool: "designer" | "play" | "preview" | "prototype";
  project: string;
  url: string;
  output?: string;
}

export type Review = Awaited<ReturnType<typeof inspectPlan>> & { online: boolean };
export type History = Awaited<ReturnType<typeof listReports>>;
export interface TestRun {
  name: string;
  result: Awaited<ReturnType<typeof testProject>>["result"];
  reproduced?: boolean;
}

export interface State {
  projects: Project[];
  services: Service[];
}

async function projectsIn(root: string, folder: string) {
  const projects: Project[] = [];
  const entries = await readdir(join(root, folder), { withFileTypes: true }).catch(error => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const id = `${folder}/${entry.name}`;
    try {
      const { manifest, design } = await openProject(join(root, id));
      projects.push({ id, name: manifest.name, playable: id === game,
        designed: !!(design?.notes.trim() || design?.sketch?.items.length) });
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

async function start(root: string, tool: Service["tool"], project: string) {
  if (tool === "designer") {
    const server = createDesignerServer(project ? join(root, project) : undefined, join(root, "games"));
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
    workerData: { root: join(root, project), production, prototype: tool === "prototype" },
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

async function confirmation(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > 2 * 1024 * 1024) throw Error("确认方案不能超过 2 MiB");
    chunks.push(chunk);
  }
  const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (typeof value?.text !== "string" || !(value.etag === null || typeof value.etag === "string")) {
    throw Error("请提供待确认的方案与原版本");
  }
  return { text: value.text as string, etag: value.etag as string | null };
}

export function createWorkbenchServer(root = resolve("."), assistant = createAssistant()) {
  const running = new Map<string, Promise<Service & { close(): Promise<void> }>>();
  const saving = new Set<string>();
  const projects = async () => [
    ...await projectsIn(root, "games"),
    ...await projectsIn(root, "examples"),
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
    response.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'");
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
      if (method === "POST" && pathname === "/api/stop") {
        await stop(searchParams.get("id") ?? "");
        return send(200, null);
      }
      const project = searchParams.get("project") ?? "";
      const known = async () => (await projects()).find(p => p.id === project && !p.error);
      if (method === "POST" && ["/api/plan", "/api/suggest", "/api/confirm",
        "/api/history", "/api/test", "/api/replay"].includes(pathname)) {
        const item = await known();
        if (!item) return send(404, "项目不存在或无法打开，请刷新项目库");
        const directory = join(root, project);
        if (pathname === "/api/history") return send(200, await listReports(directory));
        if (pathname === "/api/test" || pathname === "/api/replay") {
          const run = pathname === "/api/test" ? await testProject(directory)
            : await replayProjectReport(directory, searchParams.get("report") ?? "");
          return send(200, { name: basename(run.path), result: run.result,
            ...("reproduced" in run ? { reproduced: run.reproduced } : {}) });
        }
        if (item.playable || !item.designed) return send(400, "请选择有设计内容的原型项目");
        if (pathname === "/api/plan") {
          return send(200, { ...await inspectPlan(directory), online: !!assistant } satisfies Review);
        }
        if (pathname === "/api/suggest") {
          if (!assistant) return send(400, "尚未配置模型，请使用离线交接");
          const { text } = await suggest(directory, assistant, searchParams.get("revision") ?? "");
          return send(200, text);
        }
        const { text, etag } = await confirmation(request);
        if (saving.has(project)) return send(409, "另一窗口正在确认方案，请稍后刷新");
        saving.add(project);
        try {
          const review = await confirmPlan(directory, text, etag);
          await stop(`prototype:${project}`);
          return send(200, { ...review, online: !!assistant } satisfies Review);
        } finally {
          saving.delete(project);
        }
      }
      if (method === "POST" && pathname === "/api/launch") {
        const tool = searchParams.get("tool");
        if (tool !== "designer" && tool !== "play" && tool !== "preview" && tool !== "prototype") return send(400, "未知工具");
        if ((tool === "play" || tool === "preview") && project !== game) return send(400, "该项目没有接入游戏运行入口");
        const item = project ? await known() : undefined;
        if (project && !item) {
          return send(404, "项目不存在或无法打开，请刷新项目库");
        }
        if (tool === "prototype" && (!item?.designed || item.playable)) return send(400, "请选择有设计内容的原型项目");
        if (tool === "prototype" && saving.has(project)) return send(409, "方案正在更新，请稍后重试");
        const id = `${tool}:${project}`;
        let pending = running.get(id);
        if (!pending) {
          // 在监听端口前登记，避免多标签页同时启动同一个服务。
          pending = start(root, tool, project).then(service => ({ id, tool, project, ...service }));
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
