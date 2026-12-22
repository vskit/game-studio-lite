import { resolve } from "node:path";
import { inspectMini, previewPackage, publishProject, verifyPackage } from "./index.js";

const usage = `用法：npm run publisher -- <命令>
  build <项目目录> [--max-bytes <ZIP 字节预算>]
  preflight <项目目录> <wechat|douyin>
  verify <Web 包.zip>
  preview <Web 包.zip>`;

async function main() {
  const [command, input, ...args] = process.argv.slice(2);
  if (command === "--help" || command === "-h") return console.log(usage);
  if (!input) throw Error(usage);
  if (command === "preflight" && args.length === 1) {
    console.log(JSON.stringify(await inspectMini(input, args[0]!), null, 2));
    return;
  }
  if (command === "build") {
    if (args.length && (args.length !== 2 || args[0] !== "--max-bytes" || !/^\d+$/.test(args[1]!))) throw Error(usage);
    const release = await publishProject(input, args.length ? { maxBytes: Number(args[1]) } : {});
    console.log(JSON.stringify({ ...release, path: resolve(input, release.output) }, null, 2));
    return;
  }
  if (args.length) throw Error(usage);
  if (command === "verify") console.log(JSON.stringify(await verifyPackage(input), null, 2));
  else if (command === "preview") {
    const server = await previewPackage(input);
    console.log(`发布包预览：${server.url}\n按 Ctrl+C 停止。`);
  } else throw Error(usage);
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
