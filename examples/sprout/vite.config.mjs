import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";

export default async function config({ command }) {
  if (command === "build") {
    // 仅构建期读取项目文件。开发预览仍可在素材尚未补齐时启动。
    const { openProject } = await import("@game-studio-lite/core");
    const project = await openProject(fileURLToPath(new URL(".", import.meta.url)));
    await project.assertAssets();
    // 设计概要不是运行时素材清单，游戏自身使用的文件也必须存在。
    for (const file of ["platforms/island.svg", "sprout.svg", "valley.svg"]) {
      await project.resolveAsset(`assets/${file}`);
    }
    // 示例自己负责玩法验收，发布器无需知道输入格式、引擎或测试驱动。
    const { parseSpec, evaluate } = await import("game-framework-lite/acceptance");
    const { driver } = await import("./src/acceptance.ts");
    const spec = parseSpec(JSON.parse(await readFile(new URL("./game.spec.json", import.meta.url), "utf8")));
    const result = await evaluate(spec, driver);
    const failure = result.cases.find(item => !item.ok);
    if (failure) throw Error(`云芽跳跳验收失败：${failure.name}，第 ${failure.at} 帧`);
  }
  // 常规构建只能清空本站点，不能清空 Publisher 保留在 dist/ 的交付包。
  return { base: "./", build: { outDir: "dist/site" } };
}
