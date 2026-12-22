import { parentPort, workerData } from "node:worker_threads";
import { build, createServer, preview } from "vite";

const { root, production } = workerData as {
  root: string; production: boolean;
};
const local = { host: "127.0.0.1", port: 0, cors: false };
const config = { root, logLevel: "warn" as const };

async function serve() {
  if (production) {
    const buildOptions = { outDir: "dist/preview" };
    await build({ ...config, build: buildOptions, logLevel: "silent" });
    return preview({ ...config, build: buildOptions, preview: local });
  }
  const server = await createServer({ ...config, server: local });
  return server.listen();
}

const server = await serve();
const address = server.httpServer?.address();
if (!address || typeof address === "string") throw new Error("无法取得游戏服务端口");
parentPort!.once("message", async () => {
  await server.close();
  parentPort!.close();
});
parentPort!.postMessage({ url: `http://${local.host}:${address.port}/` });
