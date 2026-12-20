import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { copyFile, cp, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { zipSync } from "fflate";
import { downloadRelease, latestRelease, previewPackage, publishProject, verifyPackage } from "@game-studio-lite/publisher";
import { latestCheck } from "@game-studio-lite/tester";

async function fixture(t, sample = "mint-garden") {
  const parent = await mkdtemp(join(tmpdir(), "gsl publisher-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const root = join(parent, "发布测试");
  await cp(sample === "sprout" ? "examples/sprout" : `tests/fixtures/${sample}`, root, {
    recursive: true, filter: path => !["dist", "reports"].includes(basename(path)),
  });
  return { parent, root };
}

test("发布二维关卡，只交付新构建的站点；移除原工程后仍可校验和预览", async t => {
  const { parent, root } = await fixture(t);
  await writeFile(join(root, "vite.config.js"), 'throw Error("不要执行项目脚本")');
  const built = await publishProject(root);
  assert.equal(built.target, "web");
  assert.equal(built.passed, 3);
  assert.equal(JSON.parse(await readFile(join(root, built.report), "utf8")).result.ok, true);
  assert.equal((await latestRelease(root)).sha256, built.sha256);
  assert.deepEqual(await readdir(join(root, "dist")), [basename(built.output)]);
  assert.ok(built.files.every(path => path === "index.html" || path.startsWith("assets/")));
  assert.ok(built.bytes > 0 && built.bytes < built.unpackedBytes);
  const zip = join(parent, basename(built.output));
  await copyFile(join(root, built.output), zip);
  await rm(root, { recursive: true });
  assert.equal((await verifyPackage(zip)).sha256, built.sha256);
  const server = await previewPackage(zip);
  t.after(() => server.close());
  const home = await fetch(server.url);
  assert.match(await home.text(), /src="\.\/assets\/.*\.js"/);
  for (const path of built.files) {
    const response = await fetch(new URL(path, server.url));
    assert.equal(response.status, 200);
    assert.ok((await response.arrayBuffer()).byteLength);
  }
  for (const path of ["game.json", "src/main.ts", "toString", "development/plan.json"]) {
    assert.equal((await fetch(new URL(path, server.url))).status, 404);
  }
});

test("分支游戏 CLI 输出可复验；预算失败不覆盖旧包，文件损坏后禁止下载", async t => {
  const { root } = await fixture(t, "scene-flow");
  const cli = (...args) => promisify(execFile)(process.execPath, ["tools/publisher/dist/cli.js", ...args]);
  const result = JSON.parse((await cli("build", root, "--max-bytes", "100000")).stdout);
  const info = JSON.parse((await cli("verify", result.path)).stdout);
  assert.equal(info.bytes, result.bytes);
  assert.equal(info.sha256, result.sha256);
  await assert.rejects(publishProject(root, { maxBytes: 1 }), /超过预算/);
  await assert.rejects(cli("build", root, "--max-bytes", "-1"), /用法/);
  assert.deepEqual(await readdir(join(root, "dist")), [basename(result.path)]);
  assert.equal((await downloadRelease(root, result.output)).length, info.bytes);
  assert.equal(await downloadRelease(root, "../game.json"), undefined);
  await writeFile(result.path, "损坏");
  await assert.rejects(verifyPackage(result.path), /摘要/);
  await assert.rejects(downloadRelease(root, result.output), /摘要/);
});

test("缺失素材、过期设计、不受支持的源码工作区都不能发布", async t => {
  const { root } = await fixture(t);
  const brief = join(root, "design/brief.json");
  const design = JSON.parse(await readFile(brief, "utf8"));
  await writeFile(brief, JSON.stringify({ ...design, assets: ["assets/lost.png"] }));
  await assert.rejects(publishProject(root), /lost.png/);
  await writeFile(brief, JSON.stringify({ ...design, notes: "已经变更" }));
  await assert.rejects(publishProject(root), /设计稿已变更/);
  await assert.rejects(readdir(join(root, "dist")), { code: "ENOENT" });
  const copy = await fixture(t, "sprout");
  await writeFile(join(copy.root, "vite.config.mjs"), 'throw Error("不可运行")');
  await assert.rejects(publishProject(copy.root), /ENOENT|开发方案/);
});

test("保留旧工作台包的下载，重新发布后优先当前构建；绑定调整后不能复用新包", async t => {
  const { root } = await fixture(t);
  const first = await publishProject(root);
  const check = await latestCheck(root);
  const oldName = `dist/web-${check.fingerprint.slice(0, 20)}-${first.createdAt}.zip`;
  await rename(join(root, first.output), join(root, oldName));
  assert.equal((await latestRelease(root)).legacy, true);
  assert.equal((await downloadRelease(root, oldName)).length, first.bytes);
  const second = await publishProject(root);
  assert.equal((await latestRelease(root)).output, second.output);
  assert.equal(await downloadRelease(root, oldName), undefined);
  await rm(join(root, oldName));
  const path = join(root, "development/plan.json");
  const plan = JSON.parse(await readFile(path, "utf8"));
  plan.layout.decor.reverse();
  await writeFile(path, JSON.stringify(plan));
  assert.equal((await latestCheck(root)).ok, true);
  assert.equal(await latestRelease(root), undefined);
});

test("校验拒绝入口缺失、断开的引用、外部依赖和不属于静态站点的文件", async t => {
  const { parent } = await fixture(t);
  const zip = join(parent, "站点.zip");
  const html = Buffer.from('<script type="module" src="./assets/main.js"></script>');
  const js = Buffer.from("console.log('ok')");
  const valid = { "index.html": html, "assets/main.js": js };
  for (const [files, reason] of [
    [{ "assets/main.js": js }, /index.html/],
    [{ "index.html": html }, /main.js/],
    [{ ...valid, "assets/site.css": Buffer.from("a{background:url(./missing.png)}") }, /missing.png/],
    [{ "index.html": Buffer.from('<script src="https://example.org/play.js"></script>') }, /非相对资源/],
    [{ ...valid, "design/brief.json": js }, /非站点文件/],
    [{ ...valid, "assets/../private.js": js }, /非站点文件/],
  ]) {
    await writeFile(zip, zipSync(files));
    await assert.rejects(verifyPackage(zip), reason);
  }
});
