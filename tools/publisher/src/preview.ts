import { once } from "node:events";
import { createServer } from "node:http";
import { extname } from "node:path";
import { inspectArchive, readArchive } from "./web.js";

const mime: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".woff": "font/woff", ".woff2": "font/woff2",
  ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav",
};

/** 仅从 ZIP 内存快照提供站点，不读取原项目，不解压到磁盘。 */
export async function previewPackage(path: string) {
  const { files, info } = inspectArchive(await readArchive(path));
  const host = "127.0.0.1";
  const server = createServer((request, response) => {
    const name = request.url?.split("?")[0]?.slice(1) || "index.html";
    if (request.headers.host !== `${host}:${request.socket.localPort}` ||
      !["GET", "HEAD"].includes(request.method ?? "") || !Object.hasOwn(files, name)) {
      response.writeHead(404).end();
      return;
    }
    const data = files[name]!;
    response.writeHead(200, {
      "Content-Type": mime[extname(name)] ?? "application/octet-stream",
      "Content-Length": data.length, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    });
    response.end(request.method === "HEAD" ? undefined : data);
  });
  server.listen(0, host);
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error("无法启动本地发布包预览");
  return { info, url: `http://${host}:${address.port}/`, close: () => new Promise<void>(done => server.close(() => done())) };
}
