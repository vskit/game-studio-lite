import { openProject } from "@game-studio-lite/core";
import { handoff, reviewPrompt } from "./alignment.js";
import { snapshot } from "./server.js";

// 每次从原稿计算，不在项目中残留可能过期的「已确认」副本。
try {
  const [, , path, mode] = process.argv;
  if (!path || (mode && mode !== "--review")) throw Error("用法：npm run --silent handoff -- 项目目录 [--review]");
  const doc = snapshot(await openProject(path));
  console.log((mode ? reviewPrompt(doc) : handoff(doc))
    .replace("![设计草图](sketch.png)", "草图和参考图见项目内 design/brief.json 的 sketch 字段。"));
} catch (error) {
  console.error(error instanceof Error ? error.message : "读取设计失败");
  process.exitCode = 1;
}
