import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createProject, openProject } from "@game-studio-lite/core";

async function copyExample(t, name = "sprout") {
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
  expected.manifest.name = project.manifest.name = "云芽跳跳 试玩版";
  expected.design.notes = project.design.notes = "从出生岛起跳。\n在右侧浮岛中心落地。";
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
  const library = await mkdtemp(join(tmpdir(), "gsl-library-"));
  t.after(() => rm(library, { recursive: true, force: true }));
  const root = join(library, await createProject(library, "最小项目"));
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

test("两份文档必须先通过校验，错误版本和非法路径均不写入", async (t) => {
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
  project.design.assets = ["assets/platforms"];
  await assert.rejects(project.save(), /普通文件/);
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

test("缺失素材可继续编辑，严格检查重新读取磁盘，补回素材后诊断消失", async (t) => {
  const root = await copyExample(t);
  const project = await openProject(root);
  const asset = project.design.assets[0];
  const file = await project.resolveAsset(asset);
  const bytes = await readFile(file);
  await assert.rejects(project.resolveAsset("assets/../game.json"), /素材路径/);
  await assert.rejects(project.resolveAsset("assets/platforms"), /普通文件/);
  assert.deepEqual(project.assetDiagnostics, []);
  await rm(file);
  await assert.rejects(project.assertAssets(), { code: "ENOENT" });
  await assert.rejects(project.resolveAsset(asset), { code: "ENOENT" });

  const editing = await openProject(root);
  assert.equal(editing.assetDiagnostics[0].path, asset);
  assert.equal(editing.assetDiagnostics[0].code, "ENOENT");
  editing.design.notes = "待补充素材";
  editing.design.assets.push("assets/new/hero.svg");
  await editing.save();
  assert.deepEqual(editing.assetDiagnostics.map(issue => issue.path), editing.design.assets);
  const reopened = await openProject(root);
  assert.deepEqual(reopened.design, editing.design);
  assert.equal(reopened.assetDiagnostics.length, 2);
  await assert.rejects(reopened.assertAssets(), { code: "ENOENT" });

  reopened.design.assets.pop();
  await writeFile(file, bytes);
  await reopened.assertAssets();
  await reopened.save();
  assert.deepEqual(reopened.assetDiagnostics, []);
});

test("素材目录和文件名都区分大小写，编辑时保留原引用，严格检查拒绝错拼", async (t) => {
  const root = await copyExample(t);
  const project = await openProject(root);
  const original = project.design.assets[0];
  const paths = ["assets/Platforms/island.svg", "assets/platforms/Island.svg"];
  project.design.assets = paths;
  await project.save();
  const reopened = await openProject(root);
  assert.deepEqual(reopened.design.assets, paths);
  assert.deepEqual(reopened.assetDiagnostics.map(issue => issue.path), paths);
  for (const issue of reopened.assetDiagnostics) {
    assert.equal(issue.code, "ASSET_CASE_MISMATCH");
    assert.match(issue.message, /大小写/);
    await assert.rejects(reopened.resolveAsset(issue.path), { code: issue.code });
  }
  await assert.rejects(reopened.assertAssets(), { code: "ASSET_CASE_MISMATCH" });
  reopened.design.assets = [original];
  await reopened.save();
  assert.deepEqual(reopened.assetDiagnostics, []);
  await reopened.assertAssets();

  await rename(join(root, "assets"), join(root, "renamed"));
  await rename(join(root, "renamed"), join(root, "Assets"));
  await assert.rejects(reopened.assertAssets(), { code: "ASSET_CASE_MISMATCH" });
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
