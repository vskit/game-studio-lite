import { execFile } from "node:child_process";
import { once } from "node:events";
import { readdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { openProject } from "@game-studio-lite/core";
import { createDesignerServer } from "@game-studio-lite/designer/server";

const host = "127.0.0.1";
const game = "examples/sprout";

export interface Project {
  id: string;
  name: string;
  playable: boolean;
  error?: string;
}

export interface Service {
  id: string;
  tool: "designer" | "play" | "preview";
  project: string;
  url: string;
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
      const { manifest } = await openProject(join(root, id));
      projects.push({ id, name: manifest.name, playable: id === game });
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
  const production = tool === "preview";
  const worker = new Worker(new URL("./game.js", import.meta.url), {
    workerData: { root: join(root, game), production },
    env: { ...process.env, NODE_ENV: production ? "production" : "development" },
  });
  const [url] = await once(worker, "message");
  worker.on("error", console.error);
  return {
    url: url as string,
    async close() {
      if (worker.threadId === -1) return;
      worker.postMessage("stop");
      await once(worker, "exit");
    },
  };
}

export function createWorkbenchServer(root = resolve(".")) {
  const running = new Map<string, Promise<Service & { close(): Promise<void> }>>();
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
      if (method === "POST" && pathname === "/api/launch") {
        const tool = searchParams.get("tool");
        const project = searchParams.get("project") ?? "";
        if (tool !== "designer" && tool !== "play" && tool !== "preview") return send(400, "未知工具");
        if (tool !== "designer" && project !== game) return send(400, "该项目没有接入游戏运行入口");
        if (project && !(await projects()).some(p => p.id === project && !p.error)) {
          return send(404, "项目不存在或无法打开，请刷新项目库");
        }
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
