import { lstat, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { openProject } from "@game-studio-lite/core";
import { projectRoot } from "./site.js";

const platforms = { wechat: "微信", douyin: "抖音" };
export type MiniPlatform = keyof typeof platforms;

async function config(path: string, name: string) {
  const info = await lstat(path);
  if (info.size > 1024 * 1024) throw Error(`${name} 超过 1 MiB，请检查工程目录`);
  try {
    const value: unknown = JSON.parse(await readFile(path, "utf8"));
    if (value && !Array.isArray(value) && typeof value === "object") return value as Record<string, unknown>;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  throw Error(`${name} 应为有效 JSON 对象`);
}

/** 检查已由引擎或 Agent 导出的小游戏目录。不执行工程脚本，也不尝试将网页转换成小游戏。 */
export async function inspectMini(directory: string, target: string) {
  if (target !== "wechat" && target !== "douyin") throw Error("请选择 wechat 或 douyin");
  const root = await projectRoot(directory);
  await openProject(root);
  const folder = `dist/${target}`;
  for (const part of ["dist", folder]) {
    const stat = await lstat(join(root, part)).catch(error => {
      if (error.code !== "ENOENT") throw error;
    });
    if (!stat?.isDirectory()) throw Error(`请先把${platforms[target]}小游戏工程导出到 ${folder}/，不能使用链接`);
  }
  const path = join(root, folder);
  const files = new Map<string, number>();
  let bytes = 0;
  async function visit(sub: string) {
    for (const entry of await readdir(join(path, sub))) {
      const name = sub + entry;
      const info = await lstat(join(path, name));
      if (info.isDirectory()) await visit(`${name}/`);
      else {
        if (!info.isFile() || info.nlink !== 1) throw Error(`小游戏目录不能包含链接或特殊文件：${name}`);
        files.set(name, info.size);
        bytes += info.size;
      }
    }
  }
  await visit("");
  function requireFile(name: string) {
    if (!files.get(name)) throw Error(`${folder}/${name} 缺失或为空`);
    return join(path, name);
  }
  const project = await config(requireFile("project.config.json"), "project.config.json");
  const warnings: string[] = [];
  const appid = typeof project.appid === "string" ? project.appid.trim() : "";
  if (!appid || appid === "touristappid") warnings.push("请在开发者工具中确认正式 AppID");
  else if (!appid.startsWith(target === "wechat" ? "wx" : "tt")) throw Error(`AppID 与${platforms[target]}平台不符`);
  if (project.scripts) warnings.push("工程含自定义构建命令，导入前请人工核对");
  if (files.has("project.private.config.json")) warnings.push("存在本机私有配置，请检查是否覆盖公共设置");
  let base = "";
  if (target === "wechat") {
    if (project.compileType !== undefined && !["game", "minigame"].includes(String(project.compileType))) {
      throw Error("请提供微信小游戏工程，而非小程序");
    }
    const sub = project.miniprogramRoot;
    if (sub !== undefined) {
      if (typeof sub !== "string" || /[\\:]|^\/|(^|\/)\.\.(\/|$)/.test(sub)) throw Error("miniprogramRoot 必须指向工程内的相对目录");
      const parts = sub.split("/").filter(p => p && p !== ".");
      if (parts.length) base = `${parts.join("/")}/`;
    }
  }
  requireFile(`${base}game.js`);
  const game = await config(requireFile(`${base}game.json`), "game.json");
  if (game.deviceOrientation !== undefined && game.deviceOrientation !== "portrait" && game.deviceOrientation !== "landscape") {
    throw Error("game.json 的 deviceOrientation 应为 portrait 或 landscape");
  }
  return { target, folder, files: files.size, bytes, warnings,
    next: `在${platforms[target]}开发者工具中导入 ${folder}/，检查实际包体、真机运行和上传配置。` };
}
