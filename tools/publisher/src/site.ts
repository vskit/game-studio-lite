import { createHash } from "node:crypto";
import { lstat, realpath } from "node:fs/promises";
import { join } from "node:path";
import { openProject } from "@game-studio-lite/core";
import { serveSite } from "./preview.js";
import { digest, readSite, type Site } from "./web.js";

const sprout = new URL("../../../examples/sprout/", import.meta.url);

async function entry(path: string) {
  return lstat(path).catch(error => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  });
}

export async function projectRoot(directory: string) {
  if (!(await lstat(directory)).isDirectory()) throw Error("项目必须是普通目录，不能使用链接");
  return realpath(directory);
}

/** 只信任仓库内置示例的真实路径。普通项目不能指定构建器或站点路径。 */
export async function inputKind(root: string) {
  if (root === await realpath(sprout).catch(() => undefined)) return "builtin";
  const dist = await entry(join(root, "dist"));
  if (dist && !dist.isDirectory()) throw Error("dist 必须是普通目录，不能使用链接");
  if (dist && await entry(join(root, "dist/site"))) return "site";
  const development = await entry(join(root, "development"));
  if (development?.isDirectory() && await entry(join(root, "development/plan.json"))) return "plan";
  return undefined;
}

export function siteKey(manifest: string, files: Site) {
  const hash = createHash("sha256").update("site\0").update(manifest).update("\0");
  for (const name of Object.keys(files).sort()) hash.update(name).update("\0").update(digest(files[name]!));
  return hash.digest("hex").slice(0, 20);
}

export async function snapshot(root: string) {
  const dist = join(root, "dist");
  if (!(await lstat(dist)).isDirectory()) throw Error("dist 必须是普通目录，不能使用链接");
  const { manifest } = await openProject(root);
  const files = await readSite(join(dist, "site"));
  const identity = JSON.stringify(manifest);
  return { files, identity, key: siteKey(identity, files) };
}

async function localSite(directory: string) {
  const root = await projectRoot(directory);
  if (await inputKind(root) !== "site") throw Error("请先构建 dist/site/index.html");
  return snapshot(root);
}

export async function hasStaticSite(directory: string): Promise<boolean> {
  return localSite(directory).then(() => true, () => false);
}

export async function previewSite(directory: string) {
  return serveSite((await localSite(directory)).files, true);
}
