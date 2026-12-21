import { build } from "vite";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// 单文件离线交付；不经 file:// 加载模块、字体或其他外部文件。
const root = fileURLToPath(new URL("./", import.meta.url));
const bundle = await build({
  root, configFile: false, base: "./",
  build: { write: false, assetsInlineLimit: 1024 * 1024, modulePreload: false },
});
const output = bundle.output;
const page = output.find(f => f.fileName === "index.html");
const scripts = output.filter(f => f.type === "chunk");
const styles = output.filter(f => f.fileName.endsWith(".css"));
if (!page || scripts.length !== 1 || styles.length !== 1 || output.length !== 3) {
  throw new Error("产物结构已改变，请检查离线资源引用。");
}
const license = await readFile(new URL("./assets/OFL.txt", import.meta.url), "utf8");
const html = page.source
  .replace(/<script [^>]*src="[^"]+"[^>]*><\/script>/, "")
  .replace(/<link [^>]*href="[^"]+\.css"[^>]*>/, () => `<style>${styles[0].source}</style>`)
  .replace("</body>", () => `<!-- 字体：Ma Shan Zheng 子集\n${license} -->\n<script type="module">${scripts[0].code}</script>\n</body>`);
if (!html.includes("data:font/woff2") || (html.match(/data:image\/webp;base64,/g) ?? []).length < 2 ||
    /<(script|link) [^>]*(src|href)=/.test(html)) {
  throw new Error("存在未内联的资源。");
}
await mkdir(new URL("./dist/", import.meta.url), { recursive: true });
await writeFile(new URL("./dist/index.html", import.meta.url), html);
console.log(`离线版 dist/index.html · ${Buffer.byteLength(html)} 字节`);
