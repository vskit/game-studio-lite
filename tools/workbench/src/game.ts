import { parentPort, workerData } from "node:worker_threads";
import { createServer } from "vite";

const host = "127.0.0.1";
const server = await createServer({
  root: workerData.root, logLevel: "warn", server: { host, port: 0, cors: false },
});
await server.listen();
const address = server.httpServer?.address();
if (!address || typeof address === "string") throw new Error("无法取得游戏服务端口");
parentPort!.once("message", async () => {
  await server.close();
  parentPort!.close();
});
parentPort!.postMessage({ url: `http://${host}:${address.port}/` });
