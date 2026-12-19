import { randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  assertAssetPath,
  assertDesignBrief,
  assertGameManifest,
  type DesignBrief,
  type GameManifest,
} from "@game-studio-lite/protocol";

export interface GameProject {
  manifest: GameManifest;
  design?: DesignBrief;
  resolveAsset(path: string): Promise<string>;
  save(): Promise<void>;
}

const manifestFile = "game.json";
const designFile = "design/brief.json";

// 只接收固定的文档路径或已经过协议校验的素材路径。逐段检查，避免跟随中间目录的链接。
async function existingFile(root: string, relative: string): Promise<string> {
  const parts = relative.split("/");
  let path = root;
  for (const [index, part] of parts.entries()) {
    path = join(path, part);
    const info = await lstat(path);
    if (index === parts.length - 1 ? !info.isFile() : !info.isDirectory()) {
      throw new TypeError(`项目路径不是普通文件或目录，不能使用链接：${relative}`);
    }
  }
  return path;
}

async function readDocument(root: string, file: string): Promise<string> {
  const bytes = await readFile(await existingFile(root, file));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

async function readDocuments(root: string) {
  const manifest = await readDocument(root, manifestFile);
  let design: string | undefined;
  try {
    design = await readDocument(root, designFile);
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
  }
  return { manifest, design };
}

function parseDocument(text: string, file: string): unknown {
  try {
    return JSON.parse(text);
  } catch (cause) {
    throw new SyntaxError(`${file} 不是有效的 JSON`, { cause });
  }
}

async function replaceFile(path: string, text: string) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, text, { flag: "wx" });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

/** 在项目目录中打开现有项目。路径只在本次打开期间使用，不写入文档。 */
export async function openProject(directory: string): Promise<GameProject> {
  const root = await realpath(directory);
  let original = await readDocuments(root);
  const manifest = parseDocument(original.manifest, manifestFile);
  assertGameManifest(manifest);

  async function resolveAsset(path: string) {
    assertAssetPath(path);
    return existingFile(root, path);
  }

  async function checkAssets(assets: string[]) {
    for (const path of assets) await resolveAsset(path);
  }

  const project: GameProject = { manifest, resolveAsset, save };
  if (original.design !== undefined) {
    const design = parseDocument(original.design, designFile);
    assertDesignBrief(design);
    await checkAssets(design.assets);
    project.design = design;
  }
  return project;

  async function save() {
    const { manifest, design } = project;
    assertGameManifest(manifest);
    if (design !== undefined) assertDesignBrief(design);
    else if (original.design !== undefined) throw new TypeError("保存不能删除已有的设计说明");

    // 在第一次写入前完成整组校验，防止新版本或其他工具的改动被旧会话覆盖。
    const next = {
      manifest: JSON.stringify(manifest, null, 2) + "\n",
      design: design === undefined ? undefined : JSON.stringify(design, null, 2) + "\n",
    };
    if (design) await checkAssets([...design.assets]);
    const current = await readDocuments(root);
    if (current.manifest !== original.manifest || current.design !== original.design) {
      throw new Error("项目文件已被修改，请重新打开项目");
    }

    if (next.design !== undefined && next.design !== original.design) {
      await mkdir(join(root, "design"), { recursive: true });
      await replaceFile(join(root, designFile), next.design);
    }
    if (next.manifest !== original.manifest) {
      await replaceFile(join(root, manifestFile), next.manifest);
    }
    original = next;
  }
}
