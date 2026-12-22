import { createHash } from "node:crypto";
import { lstat, readdir, readFile } from "node:fs/promises";
import { basename, extname, join, posix } from "node:path";
import { unzipSync, zipSync } from "fflate";

const limit = 64 * 1024 * 1024;
const maxFiles = 1024;
export const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

export type Site = Record<string, Uint8Array>;

// 本地站点和独立 ZIP 共用白名单。引擎可自行组织资源目录，但不能带入开发文件。
const extensions = /^\.(?:js|mjs|css|wasm|json|webmanifest|svg|ico|png|apng|jpe?g|gif|webp|avif|woff2?|ttf|otf|mp3|m4a|aac|ogg|oga|wav|flac|opus|mp4|webm|bin|data|pck|atlas|fnt|glb|gltf|ktx2?|basis|vert|frag|glsl|wgsl)$/i;
const reserved = /^(?:node_modules|src|tests?|tools|design|development|reports|coverage|dist|__MACOSX|con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i;
const privateFile = /^(?:(?:game(?:\.spec)?|package(?:-lock)?|npm-shrinkwrap|tsconfig(?:\..+)?|jsconfig|plan|brief|tester-.+|credentials|secrets?)\.json|.+\.config\.[cm]?js)$/i;

function validateName(name: string) {
  if (name === "index.html") return;
  const parts = name.split("/");
  if (!extensions.test(extname(name)) || privateFile.test(parts.at(-1)!) ||
    parts.some(part => !part || /^[. ]|[. ]$|[\u0000-\u001f<>:"\\|?*#%]/.test(part) || reserved.test(part))) {
    throw Error(`发布包包含非站点文件：${name}`);
  }
}

function validateSite(files: Site) {
  if (!files["index.html"]?.length) throw Error("缺少 Web 入口 index.html");
  const html = new TextDecoder("utf-8", { fatal: true }).decode(files["index.html"]);
  if (!html.trim()) throw Error("Web 入口 index.html 不能为空");
  function check(from: string, value: string) {
    value = value.trim();
    if (/^(?:data:|#)/i.test(value)) return;
    const target = decodeURIComponent(value.split(/[?#]/)[0]!);
    const path = target.startsWith("/") ? posix.normalize(target.slice(1)) : posix.join(posix.dirname(from), target);
    if (!target || /^(?:\/\/|[\w+.-]+:)|\\/.test(target) || !Object.hasOwn(files, path) || !files[path]?.length) {
      throw Error(`${from} 引用了缺失或非相对资源：${value}`);
    }
  }
  // 仅检查静态标签和样式的直接引用；单文件游戏可以使用内联脚本。
  const markup = html.replace(/<!--[\s\S]*?-->|(<script\b[^>]*>)[\s\S]*?<\/script\s*>/gi, "$1");
  for (const [tag] of markup.matchAll(/<[a-z][^>]*>/gi)) {
    for (const match of tag.matchAll(/\s(?:src|href|poster)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
      check("index.html", (match[1] ?? match[2] ?? match[3])!);
    }
  }
  for (const [name, data] of Object.entries(files)) {
    if (!name.toLowerCase().endsWith(".css")) continue;
    const css = new TextDecoder().decode(data).replace(/\/\*[\s\S]*?\*\//g, "");
    for (const match of css.matchAll(/(?:url\(\s*|@import\s+)(?:"([^"]+)"|'([^']+)'|([^'")\s]+))/gi)) {
      check(name, (match[1] ?? match[2] ?? match[3])!);
    }
  }
}

export async function readSite(web: string): Promise<Site> {
  const files: Site = Object.create(null);
  const names = new Set<string>();
  let size = 0, count = 0;
  async function collect(prefix: string) {
    for (const entry of (await readdir(join(web, prefix))).sort()) {
      const name = prefix + entry;
      const path = join(web, name);
      const stat = await lstat(path);
      if (stat.isDirectory()) {
        await collect(`${name}/`);
        continue;
      }
      if (!stat.isFile() || stat.nlink !== 1) throw Error(`发布目录不能包含链接或特殊文件：${name}`);
      validateName(name);
      if (names.has(name.toLowerCase())) throw Error(`重复的发布文件：${name}`);
      names.add(name.toLowerCase());
      size += stat.size;
      if (++count > maxFiles || size > limit) throw Error("静态站点超过 1024 个文件或 64 MiB");
      files[name] = await readFile(path);
      if (files[name].length !== stat.size) throw Error(`读取期间文件已变更：${name}`);
    }
  }
  if (!(await lstat(web)).isDirectory()) throw Error("站点必须是普通目录，不能使用链接");
  await collect("");
  validateSite(files);
  return files;
}

export function packFiles(files: Site, maxBytes: number) {
  const bytes = zipSync(files, { mtime: new Date(2000, 0, 1) });
  if (bytes.length > Math.min(maxBytes, limit)) throw Error(`ZIP 为 ${bytes.length} 字节，超过预算 ${Math.min(maxBytes, limit)} 字节`);
  return bytes;
}

export async function packSite(web: string, maxBytes: number) {
  return packFiles(await readSite(web), maxBytes);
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
      const key = file.name.toLowerCase();
      if (names.has(key)) throw Error(`重复的发布文件：${file.name}`);
      names.add(key);
      unpackedBytes += file.originalSize;
      if (names.size > maxFiles || unpackedBytes > limit) throw Error("解压后超过 1024 个文件或 64 MiB");
      return true;
    },
  });
  validateSite(files);
  const info = { target: "web" as const, bytes: archive.bytes.length, sha256: archive.sha256,
    unpackedBytes, files: Object.keys(files).sort() };
  return { info, files };
}
