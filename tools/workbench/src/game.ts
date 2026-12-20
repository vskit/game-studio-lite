import { parentPort, workerData } from "node:worker_threads";
import { basename, join } from "node:path";
import { lstat, mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { zipSync } from "fflate";
import { build, createServer, preview } from "vite";

const { root, production, prototype, release } = workerData as {
  root: string; production: boolean; prototype: boolean; release?: string;
};
const local = { host: "127.0.0.1", port: 0, cors: false };
const config = { root, logLevel: "warn" as const };
let output: string | undefined;

// 只归档本次构建的静态站点，不包含源码、设计稿、报告或其他版本。
async function publish(name: string) {
  const dist = join(root, "dist");
  await mkdir(dist, { recursive: true });
  if (!(await lstat(dist)).isDirectory()) throw Error("dist 必须是普通目录");
  let web: string;
  if (prototype) {
    const { generate } = await import("@game-studio-lite/developer");
    web = join((await generate(root)).output, "web");
  } else {
    web = await mkdtemp(join(dist, "web-"));
    await build({ ...config, build: { outDir: web } });
  }
  const files: Record<string, Uint8Array> = Object.create(null);
  async function collect(prefix: string) {
    for (const entry of await readdir(join(web, prefix), { withFileTypes: true })) {
      const path = prefix + entry.name;
      if (entry.isDirectory()) await collect(`${path}/`);
      else if (entry.isFile()) files[path] = await readFile(join(web, path));
      else throw Error("发布目录不能包含链接");
    }
  }
  await collect("");
  if (!files["index.html"]) throw Error("缺少 Web 入口");
  await writeFile(join(dist, name), zipSync(files), { flag: "wx" });
  parentPort!.postMessage({ output: `dist/${name}` });
}

async function serve() {
  if (prototype) {
    const { generate, previewPrototype } = await import("@game-studio-lite/developer");
    const built = await generate(root);
    output = `dist/${basename(built.output)}`;
    return previewPrototype(built.output);
  }
  if (production) {
    const buildOptions = { outDir: "dist/preview" };
    await build({ ...config, build: buildOptions, logLevel: "silent" });
    return preview({ ...config, build: buildOptions, preview: local });
  }
  const server = await createServer({ ...config, server: local });
  return server.listen();
}

if (release) await publish(release);
else {
  const server = await serve();
  const address = server.httpServer?.address();
  if (!address || typeof address === "string") throw new Error("无法取得游戏服务端口");
  parentPort!.once("message", async () => {
    await server.close();
    parentPort!.close();
  });
  parentPort!.postMessage({ url: `http://${local.host}:${address.port}/`, output });
}
