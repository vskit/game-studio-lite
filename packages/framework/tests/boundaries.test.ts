import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

// 既检查运行时导入，也检查类型引用和再导出，防止类型声明把引擎带给无 DOM 消费端。
for (const layer of ["runtime", "renderers", "platforms/web", "platforms/mini", "acceptance"]) {
  test(`${layer} imports only its allowed dependencies`, async () => {
    const root = new URL(`../${layer}/`, import.meta.url);
    for (const file of await readdir(root)) {
      if (!file.endsWith(".ts")) continue;
      const source = await readFile(new URL(file, root), "utf8");
      for (const { fileName } of ts.preProcessFile(source, true, true).importedFiles) {
        if (layer === "renderers" && file === "pixi.ts" && fileName === "pixi.js") continue;
        if (layer === "acceptance" && fileName === "../runtime/index.ts") continue;
        assert.match(fileName, /^\.\/[\w-]+\.ts$/, `${layer}/${file} -> ${fileName}`);
      }
    }
  });
}
