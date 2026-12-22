import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { zipSync } from "fflate";
import { downloadRelease, publishProject, verifyPackage } from "@game-studio-lite/publisher";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "gsl 发布-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, "game.json"), JSON.stringify({ formatVersion: 1, name: "航线" }));
  return root;
}

test("独立站点 CLI 输出可复验；预算失败不覆盖旧包，文件损坏后禁止下载", async t => {
  const root = await fixture(t);
  await mkdir(join(root, "dist/site"), { recursive: true });
  await writeFile(join(root, "dist/site/index.html"), "<title>航线</title>");
  const cli = (...args) => promisify(execFile)(process.execPath, ["tools/publisher/dist/cli.js", ...args]);
  const result = JSON.parse((await cli("build", root, "--max-bytes", "100000")).stdout);
  const info = JSON.parse((await cli("verify", result.path)).stdout);
  assert.equal(info.bytes, result.bytes);
  assert.equal(info.sha256, result.sha256);
  await assert.rejects(publishProject(root, { maxBytes: 1 }), /超过预算/);
  await assert.rejects(cli("build", root, "--max-bytes", "-1"), /用法/);
  assert.deepEqual((await readdir(join(root, "dist"))).sort(), ["site", basename(result.path)]);
  assert.equal((await downloadRelease(root, result.output)).length, info.bytes);
  assert.equal(await downloadRelease(root, "../game.json"), undefined);
  await writeFile(result.path, "损坏");
  await assert.rejects(verifyPackage(result.path), /摘要/);
  await assert.rejects(downloadRelease(root, result.output), /摘要/);
});

test("没有静态产物时不执行项目脚本，也不根据目录中的其他文件生成游戏", async t => {
  const root = await fixture(t);
  await writeFile(join(root, "vite.config.mjs"), 'throw Error("不可运行")');
  await mkdir(join(root, "development"));
  await writeFile(join(root, "development/plan.json"), "{}");
  await assert.rejects(publishProject(root), /dist\/site\/index.html/);
  await assert.rejects(readdir(join(root, "dist")), { code: "ENOENT" });
});

test("校验拒绝入口缺失、断开的引用、外部依赖和不属于静态站点的文件", async t => {
  const zip = join(await fixture(t), "站点.zip");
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
