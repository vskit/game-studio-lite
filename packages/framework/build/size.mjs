import { gzipSync } from "node:zlib";
import { build } from "vite";

// 独立入口保留全部导出。预算不包含游戏素材和第三方引擎。
async function report(name, entry) {
  const result = await build({
    configFile: false,
    base: "./",
    logLevel: "error",
    build: {
      write: false,
      rolldownOptions: { input: entry, preserveEntrySignatures: "strict" },
    },
  });
  const outputs = Array.isArray(result) ? result : [result];
  let raw = 0;
  let gzip = 0;
  for (const { output } of outputs) {
    for (const file of output) {
      if (file.type === "chunk" && file.isEntry && !file.exports.length) {
        throw new Error(`Missing public exports for ${entry}`);
      }
      const content = file.type === "chunk" ? file.code : file.source;
      raw += Buffer.byteLength(content);
      gzip += gzipSync(content).byteLength;
    }
  }
  console.log(`${name}: ${raw} bytes / ${gzip} bytes gzip`);
  return gzip;
}

for (const [name, entry, limit] of [
  ["Core (all exports)", "runtime/index.ts", 5120],
  ["Web clock and input", "platforms/web/canvas.ts", 1024],
  ["Canvas sprite adapter", "renderers/canvas-view.ts", 640],
  ["Mini host", "platforms/mini/host.ts", 2048],
]) {
  const gzip = await report(name, entry);
  if (gzip > limit) {
    console.error(`${entry} 超过 gzip 预算：${gzip} > ${limit} 字节`);
    process.exitCode = 1;
  }
}
