import { preview } from "vite";
import { generate, handoff, propose, verify } from "./index.js";

async function run() {
  const [command, directory, ...extra] = process.argv.slice(2);
  if (!directory || extra.length || !["brief", "propose", "check", "build", "play"].includes(command ?? "")) {
    throw Error("用法：npm run developer -- <brief|propose|check|build|play> <项目目录>。仅 propose 调用在线模型。");
  }
  if (command === "brief") return console.log((await handoff(directory)).brief);
  if (command === "propose") {
    const path = await propose(directory);
    return console.log(`候选方案：${path}\n核对规则和用例后，将确认版保存为项目下的 development/plan.json。`);
  }
  if (command === "check") return console.log(JSON.stringify((await verify(directory)).report, null, 2));
  const { output, report } = await generate(directory);
  console.log(`验收通过 ${report.passed}/${report.total}，源码和发布包：${output}`);
  if (command === "play") {
    const server = await preview({
      root: output, configFile: false, envDir: false, publicDir: false,
      build: { outDir: "web" }, preview: { host: "127.0.0.1", port: 0, cors: false },
    });
    server.printUrls();
  }
}

run().catch(error => {
  console.error(error instanceof Error && "code" in error && error.code === "ENOENT"
    ? `文件不存在：${error.message}。请确认项目已保存，构建前需准备 development/plan.json。`
    : error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
