import { once } from "node:events";
import { createServer } from "node:http";
import { extname } from "node:path";
import { inspectArchive, readArchive, type Site } from "./web.js";

const mime: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".woff": "font/woff", ".woff2": "font/woff2",
  ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".m4a": "audio/mp4",
  ".oga": "audio/ogg", ".opus": "audio/ogg", ".aac": "audio/aac", ".flac": "audio/flac",
  ".mp4": "video/mp4", ".webm": "video/webm", ".mjs": "text/javascript", ".json": "application/json",
  ".wasm": "application/wasm", ".gif": "image/gif", ".ico": "image/x-icon", ".avif": "image/avif",
  ".apng": "image/apng", ".ttf": "font/ttf", ".otf": "font/otf", ".webmanifest": "application/manifest+json",
};

export async function previewPackage(path: string) {
  const { files, info } = inspectArchive(await readArchive(path));
  return { info, ...await serveSite(files, false) };
}

/** 只从已校验的内存快照响应；请求路径绝不用于读取磁盘。 */
export async function serveSite(files: Site, embedded: boolean) {
  const host = "127.0.0.1";
  const policy = [
    "default-src 'self'", "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'", "worker-src 'self' blob:",
    "img-src 'self' data: blob:", "media-src 'self' data: blob:", "font-src 'self' data:",
    "style-src 'self' 'unsafe-inline'", "connect-src 'self'", "object-src 'none'", "base-uri 'none'",
    "form-action 'none'", "frame-src 'none'", `frame-ancestors ${embedded ? "http://127.0.0.1:*" : "'none'"}`,
  ].join("; ");
  const server = createServer((request, response) => {
    let name: string;
    try {
      name = decodeURIComponent(request.url?.split("?")[0]?.slice(1) || "index.html");
    } catch {
      response.writeHead(400).end();
      return;
    }
    if (request.headers.host !== `${host}:${request.socket.localPort}` ||
      !["GET", "HEAD"].includes(request.method ?? "") || !Object.hasOwn(files, name) ||
      request.headers["service-worker"] === "script") {
      response.writeHead(404).end();
      return;
    }
    const data = files[name]!;
    response.writeHead(200, {
      "Content-Type": mime[extname(name).toLowerCase()] ?? "application/octet-stream",
      "Content-Length": data.length, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": policy, "Referrer-Policy": "no-referrer",
    });
    response.end(request.method === "HEAD" ? undefined : data);
  });
  server.listen(0, host);
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error("无法启动本地发布包预览");
  return { url: `http://${host}:${address.port}/`, close: () => new Promise<void>(done => server.close(() => done())) };
}
