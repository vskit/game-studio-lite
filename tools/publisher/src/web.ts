import { createHash } from "node:crypto";
import { lstat, readdir, readFile } from "node:fs/promises";
import { basename, join, posix } from "node:path";
import { unzipSync, zipSync } from "fflate";

const limit = 64 * 1024 * 1024;
const maxFiles = 1024;
export const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

// 仅接受 Studio 当前 Web 构建器的输出结构。ZIP 内路径绝不用于访问本地文件。
function validateName(name: string) {
  if (name !== "index.html" && !/^assets\/(?:[\w-]+\/)*[\w-][\w.-]*\.(?:js|css|svg|png|jpe?g|webp|woff2?|mp3|ogg|wav)$/.test(name)) {
    throw Error(`发布包包含非站点文件：${name}`);
  }
}

function validateSite(files: Record<string, Uint8Array>) {
  if (!files["index.html"]?.length) throw Error("缺少 Web 入口 index.html");
  const html = new TextDecoder().decode(files["index.html"]);
  function check(from: string, value: string) {
    if (value.startsWith("data:") || value.startsWith("#")) return;
    const path = posix.join(posix.dirname(from), value.split(/[?#]/)[0]!);
    if (value.startsWith("/") || !files[path]?.length) throw Error(`${from} 引用了缺失或非相对资源：${value}`);
  }
  // 校验两个固定模板和内置示例经 Vite 生成的直接引用，不执行包内脚本。
  if (!/<script\b[^>]*\bsrc=["'][^"']+\.js["']/i.test(html)) throw Error("缺少游戏入口脚本");
  for (const match of html.matchAll(/\b(?:src|href)=["']([^"']+)["']/gi)) check("index.html", match[1]!);
  for (const [name, data] of Object.entries(files)) {
    if (!name.endsWith(".css")) continue;
    const css = new TextDecoder().decode(data);
    for (const match of css.matchAll(/url\(\s*["']?([^'")\s]+)["']?\s*\)/gi)) check(name, match[1]!);
  }
}

export async function packSite(web: string, maxBytes: number) {
  const files: Record<string, Uint8Array> = Object.create(null);
  let size = 0, count = 0;
  async function collect(prefix: string) {
    for (const entry of await readdir(join(web, prefix), { withFileTypes: true })) {
      const name = prefix + entry.name;
      if (entry.isDirectory()) {
        await collect(`${name}/`);
        continue;
      }
      if (!entry.isFile()) throw Error("发布目录不能包含链接");
      validateName(name);
      const path = join(web, name);
      size += (await lstat(path)).size;
      if (++count > maxFiles || size > limit) throw Error("静态站点超过 1024 个文件或 64 MiB");
      files[name] = await readFile(path);
    }
  }
  await collect("");
  validateSite(files);
  const bytes = zipSync(files, { mtime: new Date(2000, 0, 1) });
  if (bytes.length > Math.min(maxBytes, limit)) throw Error(`ZIP 为 ${bytes.length} 字节，超过预算 ${Math.min(maxBytes, limit)} 字节`);
  return bytes;
}

export async function readArchive(path: string) {
  const stat = await lstat(path);
  if (!stat.isFile() || stat.size > limit) throw Error("发布包必须是不超过 64 MiB 的普通文件");
  const bytes = await readFile(path);
  const sha256 = digest(bytes);
  // 新文件名附带内容摘要；此前 Workbench 的 20 位旧文件名没有摘要。
  const expected = /^web-[a-f0-9]{20}([a-f0-9]{16})-\d{13}\.zip$/.exec(basename(path))?.[1];
  if (expected && !sha256.startsWith(expected)) throw Error("发布包摘要不一致，请重新打包");
  return { bytes, sha256 };
}

export function inspectArchive(archive: { bytes: Uint8Array; sha256: string }) {
  const names = new Set<string>();
  let unpackedBytes = 0;
  const files = unzipSync(archive.bytes, {
    filter(file) {
      validateName(file.name);
      if (names.has(file.name)) throw Error(`重复的发布文件：${file.name}`);
      names.add(file.name);
      unpackedBytes += file.originalSize;
      if (names.size > maxFiles || unpackedBytes > limit) throw Error("解压后超过 1024 个文件或 64 MiB");
      return true;
    },
  });
  validateSite(files);
  const info = { target: "web" as const, bytes: archive.bytes.length, sha256: archive.sha256,
    unpackedBytes, files: [...names].sort() };
  return { info, files };
}
