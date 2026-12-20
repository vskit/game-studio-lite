import { randomUUID } from "node:crypto";
import { lstat, mkdir, readdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  assertAssetPath,
  assertDesignBrief,
  assertGameManifest,
  type DesignBrief,
  type GameManifest,
} from "@game-studio-lite/protocol";

export interface AssetDiagnostic {
  path: string;
  code: "ENOENT" | "ASSET_CASE_MISMATCH";
  message: string;
}

export interface GameProject {
  manifest: GameManifest;
  design?: DesignBrief;
  /** 最近一次打开或保存时的素材问题，不写入设计概要。 */
  readonly assetDiagnostics: readonly AssetDiagnostic[];
  resolveAsset(path: string): Promise<string>;
  /** 构建或发布前重新检查磁盘，失败时拒绝继续。 */
  assertAssets(): Promise<void>;
  save(): Promise<void>;
}

const manifestFile = "game.json";
const designFile = "design/brief.json";

/** 显示名称不参与路径拼接；沿用 Designer 能独立打开的项目目录格式。 */
export async function createProject(library: string, name: string, notes = "") {
  name = name.trim();
  if (!name || name.length > 100 || /[\u0000-\u001f]/.test(name)) throw Error("项目名称需要 1–100 个可显示字符");
  await mkdir(library, { recursive: true });
  if (!(await lstat(library)).isDirectory()) throw Error("项目库必须是普通目录");
  const id = `draft-${randomUUID()}`;
  const directory = join(library, id);
  await mkdir(directory);
  try {
    if (notes.trim()) {
      await mkdir(join(directory, "design"));
      await writeFile(join(directory, designFile),
        JSON.stringify({ formatVersion: 1, notes, assets: [] }, null, 2) + "\n", { flag: "wx" });
    }
    // 最后写入清单，避免工作台发现未完成的项目。
    await writeFile(join(directory, manifestFile), JSON.stringify({ formatVersion: 1, name }, null, 2) + "\n", { flag: "wx" });
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
  return id;
}

// 只接收固定的文档路径或已经过协议校验的素材路径。逐段检查，避免跟随中间目录的链接。
async function existingFile(root: string, relative: string): Promise<string> {
  const parts = relative.split("/");
  let path = root;
  for (const [index, part] of parts.entries()) {
    // 不依赖宿主文件系统是否区分大小写，逐段核对真实目录项。
    if (relative.startsWith("assets/")) {
      const names = await readdir(path);
      if (!names.includes(part)) {
        const actual = names.find(name => name.toLowerCase() === part.toLowerCase());
        if (actual) {
          throw Object.assign(new Error(`素材路径大小写不一致：${relative}（${part} 应为 ${actual}）`), {
            code: "ASSET_CASE_MISMATCH",
          });
        }
        throw Object.assign(new Error(`素材不存在：${relative}`), { code: "ENOENT" });
      }
    }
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

  async function inspectAssets(assets: string[]) {
    const issues: AssetDiagnostic[] = [];
    for (const path of new Set(assets)) {
      try {
        await resolveAsset(path);
      } catch (error) {
        if (!(error instanceof Error && "code" in error &&
          (error.code === "ENOENT" || error.code === "ASSET_CASE_MISMATCH"))) throw error;
        issues.push({ path, code: error.code, message: error.message });
      }
    }
    return issues;
  }

  let diagnostics: AssetDiagnostic[] = [];
  const project: GameProject = {
    manifest,
    get assetDiagnostics() { return diagnostics; },
    resolveAsset,
    async assertAssets() {
      for (const path of project.design?.assets ?? []) await resolveAsset(path);
    },
    save,
  };
  if (original.design !== undefined) {
    const design = parseDocument(original.design, designFile);
    assertDesignBrief(design);
    diagnostics = await inspectAssets(design.assets);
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
    const issues = await inspectAssets(design?.assets ?? []);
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
    diagnostics = issues;
  }
}
