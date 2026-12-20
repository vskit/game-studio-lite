import { fileURLToPath } from "node:url";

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
  }
  // 常规构建只能清空本站点，不能清空 Publisher 保留在 dist/ 的交付包。
  return { base: "./", build: { outDir: "dist/site" } };
}
