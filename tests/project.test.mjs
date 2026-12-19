import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { openProject } from "@game-studio-lite/core";

async function copyExample(t, name = "cloud-walk") {
  const parent = await mkdtemp(join(tmpdir(), "game-studio-lite-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const root = join(parent, "项目 副本");
  await cp(new URL(`../examples/${name}/`, import.meta.url), root, { recursive: true });
  return root;
}

test("保存、移动并重开项目：保留扩展字段，按新目录查找素材", async (t) => {
  const root = await copyExample(t);
  const project = await openProject(root);
  const asset = project.design.assets[0];
  const bytes = await readFile(await project.resolveAsset(asset));
  const expected = structuredClone({ manifest: project.manifest, design: project.design });
  expected.manifest.name = project.manifest.name = "云端漫步 第二关";
  expected.design.notes = project.design.notes = "从左侧平台起跳。\n在右侧落地。";
  await project.save();

  const moved = `${root} 已移动`;
  await rename(root, moved);
  const reopened = await openProject(moved);
  assert.deepEqual(reopened.manifest, expected.manifest);
  assert.deepEqual(reopened.design, expected.design);
  assert.deepEqual(await readFile(await reopened.resolveAsset(asset)), bytes);
  assert.deepEqual(await readdir(join(moved, "design")), ["brief.json"]);
});

test("旧项目保存后仍只有清单，首次添加设计说明后可反复保存", async (t) => {
  const root = await copyExample(t, "minimal");
  const project = await openProject(root);
  assert.equal(project.design, undefined);
  project.manifest.design = { file: "sketch.png" };
  await project.save();
  assert.deepEqual(await readdir(root), ["game.json"]);
  project.design = { formatVersion: 1, notes: "", assets: [] };
  await project.save();
  project.design.notes = "按空格跳跃";
  await project.save();
  const reopened = await openProject(root);
  assert.deepEqual(reopened.manifest.design, { file: "sketch.png" });
  assert.deepEqual(reopened.design, project.design);
});

test("两份文档必须先通过校验，错误版本和失效引用均不写入", async (t) => {
  const root = await copyExample(t);
  const project = await openProject(root);
  const documents = () => Promise.all(
    ["game.json", "design/brief.json"].map((file) => readFile(join(root, file), "utf8")),
  );
  const before = await documents();
  project.design.notes = "尚未保存";
  project.manifest.formatVersion = 2;
  await assert.rejects(project.save(), /formatVersion/);
  project.manifest.formatVersion = 1;
  project.manifest.name = "尚未保存";
  project.design.formatVersion = 2;
  await assert.rejects(project.save(), /formatVersion/);
  project.design.formatVersion = 1;
  project.design.assets = ["assets/../game.json"];
  await assert.rejects(project.save(), /素材路径/);
  project.design.assets = ["assets/missing.svg"];
  await assert.rejects(project.save(), { code: "ENOENT" });
  delete project.design;
  await assert.rejects(project.save(), /不能删除/);
  assert.deepEqual(await documents(), before);
});

test("拒绝覆盖其他工具写入的新版本，重开时区分版本错误和 JSON 语法错误", async (t) => {
  const root = await copyExample(t);
  const file = join(root, "design/brief.json");
  const project = await openProject(root);
  project.manifest.name = "旧会话";
  const newer = JSON.stringify({ ...project.design, formatVersion: 2 });
  await writeFile(file, newer);
  await assert.rejects(project.save(), /重新打开/);
  assert.equal(await readFile(file, "utf8"), newer);
  assert.notEqual(JSON.parse(await readFile(join(root, "game.json"), "utf8")).name, "旧会话");
  await assert.rejects(openProject(root), /formatVersion/);
  await writeFile(file, "{");
  await assert.rejects(openProject(root), /brief\.json.*JSON/);
});

test("素材必须存在且为普通文件，独立定位时也校验路径", async (t) => {
  const root = await copyExample(t);
  const project = await openProject(root);
  await assert.rejects(project.resolveAsset("assets/../game.json"), /素材路径/);
  await assert.rejects(project.resolveAsset("assets/platforms"), /普通文件/);
  await rm(await project.resolveAsset(project.design.assets[0]));
  await assert.rejects(openProject(root), { code: "ENOENT" });
});

test("拒绝经由项目内的目录链接读取素材或写入设计说明", async (t) => {
  const root = await copyExample(t);
  const project = await openProject(root);
  const linkType = process.platform === "win32" ? "junction" : "dir";
  for (const folder of ["assets", "design"]) {
    const original = join(root, folder);
    const outside = `${root}-${folder}`;
    await rename(original, outside);
    await symlink(outside, original, linkType);
    await assert.rejects(openProject(root), /链接/);
    await assert.rejects(project.save(), /链接/);
    await rm(original, { recursive: true });
    await rename(outside, original);
  }
});
