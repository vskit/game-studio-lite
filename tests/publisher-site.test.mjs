import assert from "node:assert/strict";
import { link, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { zipSync } from "fflate";

// 在独立测试进程内模拟未安装旧工具链的环境，覆盖导入 Publisher 本身和后续动态加载。
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (/^(?:@game-studio-lite\/(?:developer|tester)|game-framework-lite|vite)(?:\/|$)/.test(specifier)) {
      throw Error(`静态发布不应加载 ${specifier}`);
    }
    return next(specifier, context);
  },
});
test.after(() => hooks.deregister());
const { downloadRelease, hasStaticSite, latestRelease, previewPackage, previewSite, publishProject, verifyPackage } =
  await import("@game-studio-lite/publisher");

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "gsl 静态交付-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const site = join(root, "dist/site");
  await mkdir(site, { recursive: true });
  await writeFile(join(root, "game.json"), JSON.stringify({ formatVersion: 1, name: "星图" }));
  await writeFile(join(site, "index.html"), "<canvas></canvas><script>console.log('星图')</script>");
  return { root, site };
}

test("静态站独立发布、下载、预览：不运行工程代码，不依赖设计、方案或测试记录", async t => {
  const { root, site } = await fixture(t);
  await writeFile(join(root, "vite.config.mjs"), 'throw Error("不允许读取 Vite 配置")');
  await mkdir(join(root, "development"));
  await writeFile(join(root, "development/plan.json"), "未确认");
  await mkdir(join(root, "design"));
  await writeFile(join(root, "design/brief.json"), JSON.stringify({ formatVersion: 1, notes: "", assets: ["assets/草稿.png"] }));
  await mkdir(join(site, "资源"));
  await writeFile(join(site, "index.html"),
    '<link href="/game.css" rel="stylesheet"><script type="module" src = "./entry.mjs?v=2"></script>');
  await writeFile(join(site, "game.css"), 'body { background: url("./资源/星%20空.webp") }');
  await writeFile(join(site, "资源/星 空.webp"), "图片");
  await writeFile(join(site, "entry.mjs"), 'fetch("./资源/scene.json")');
  await writeFile(join(site, "资源/scene.json"), "{}");
  await writeFile(join(site, "engine.wasm"), Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]));
  assert.equal(await hasStaticSite(root), true);
  const release = await publishProject(root);
  assert.equal(release.report, undefined);
  assert.equal(release.passed, undefined);
  await assert.rejects(readdir(join(root, "reports")), { code: "ENOENT" });
  assert.deepEqual(release.files, ["engine.wasm", "entry.mjs", "game.css", "index.html", "资源/scene.json", "资源/星 空.webp"]);
  const zip = join(root, release.output);
  assert.equal((await verifyPackage(zip)).sha256, release.sha256);
  assert.equal((await latestRelease(root)).output, release.output);
  assert.deepEqual(await downloadRelease(root, release.output), await readFile(zip));
  const local = await previewSite(root);
  t.after(() => local.close());
  const packaged = await previewPackage(zip);
  t.after(() => packaged.close());
  assert.notEqual(local.url, packaged.url);
  await rm(site, { recursive: true });
  for (const server of [local, packaged]) {
    assert.match(server.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
    const home = await fetch(server.url);
    assert.match(await home.text(), /entry\.mjs/);
    const csp = home.headers.get("content-security-policy");
    assert.match(csp, server === local ? /frame-ancestors http:\/\/127\.0\.0\.1:\*/ : /frame-ancestors 'none'/);
    assert.match(csp, /connect-src 'self'/);
    assert.equal((await fetch(server.url + "engine.wasm")).headers.get("content-type"), "application/wasm");
    assert.equal(await (await fetch(server.url + "资源/星 空.webp")).text(), "图片");
    assert.equal((await fetch(server.url + "entry.mjs?v=2", { method: "HEAD" })).status, 200);
    assert.equal((await fetch(server.url, { method: "POST" })).status, 404);
    assert.equal((await fetch(server.url + "%GG")).status, 400);
    for (const name of ["game.json", "..%2Fgame.json", "toString", "vite.config.mjs", "development/plan.json"]) {
      assert.equal((await fetch(server.url + name)).status, 404);
    }
  }
});

test("单文件游戏也可交付；路径、内容、清单或包摘要变化后旧包不能冒充当前包", async t => {
  const { root, site } = await fixture(t);
  const first = await publishProject(root);
  assert.deepEqual(first.files, ["index.html"]);
  await assert.rejects(publishProject(root, { maxBytes: 1 }), /超过预算/);
  assert.equal((await latestRelease(root)).output, first.output);
  await writeFile(join(site, "a.json"), "{}");
  assert.equal(await latestRelease(root), undefined);
  assert.equal(await downloadRelease(root, first.output), undefined);
  const second = await publishProject(root);
  await rename(join(site, "a.json"), join(site, "b.json"));
  assert.equal(await latestRelease(root), undefined);
  await rename(join(site, "b.json"), join(site, "a.json"));
  await writeFile(join(site, "a.json"), "[]");
  assert.equal(await latestRelease(root), undefined);
  await writeFile(join(site, "a.json"), "{}");
  await writeFile(join(root, "game.json"), JSON.stringify({ formatVersion: 1, name: "新星图" }));
  assert.equal(await latestRelease(root), undefined);
  await writeFile(join(root, "game.json"), JSON.stringify({ formatVersion: 1, name: "星图" }));
  assert.equal((await latestRelease(root)).output, second.output);
  const fake = first.output.replace(/web-[a-f0-9]{20}/, second.output.match(/web-[a-f0-9]{20}/)[0]);
  await rm(join(root, second.output));
  await rename(join(root, first.output), join(root, fake));
  await assert.rejects(downloadRelease(root, fake), /静态站点不一致/);
  await writeFile(join(root, fake), "损坏");
  await assert.rejects(downloadRelease(root, fake), /摘要/);
  await rm(join(site, "index.html"));
  assert.equal(await latestRelease(root), undefined);
  assert.equal(await hasStaticSite(root), false);
  await assert.rejects(publishProject(root), /index\.html/);
});

test("拒绝站点内外各层目录链接、硬链接、无效清单与断开引用", async t => {
  const { root, site } = await fixture(t);
  const outside = join(root, "outside");
  await mkdir(outside);
  await writeFile(join(outside, "index.html"), "不可交付");
  async function rejected(reason) {
    assert.equal(await hasStaticSite(root), false);
    await assert.rejects(previewSite(root), reason);
    await assert.rejects(publishProject(root), reason);
  }
  await link(join(outside, "index.html"), join(site, "copy.js"));
  await rejected(/链接/);
  await rm(join(site, "copy.js"));
  for (const path of [join(site, "images"), site, join(root, "dist")]) {
    await rm(path, { recursive: true, force: true });
    await symlink(outside, path, "junction");
    await rejected(/链接/);
    await rm(path, { recursive: true });
  }
  assert.deepEqual(await readdir(outside), ["index.html"]);
  await mkdir(site, { recursive: true });
  await writeFile(join(site, "index.html"), "<script src=missing.js></script>");
  await rejected(/missing\.js/);
  await writeFile(join(site, "index.html"), '<img src="//example.org/image.png">');
  await rejected(/非相对资源/);
  await writeFile(join(site, "index.html"), "<canvas></canvas>");
  await writeFile(join(root, "game.json"), "{}");
  await rejected(/game\.json/);
});

test("本地站点与独立 ZIP 使用相同文件限制，拒绝混入工程文件", async t => {
  const { root, site } = await fixture(t);
  const zip = join(root, "bad.zip");
  for (const name of [".env.js", "app.js.map", "game.json", "package.json", "vite.config.mjs", "design/brief.json",
    "src/main.js", "reports/tester-a.json", "node_modules/module/main.js", "assets/.private/data.json", "deploy.cmd"]) {
    const file = join(site, name);
    await mkdir(join(file, ".."), { recursive: true });
    await writeFile(file, "不属于站点");
    await assert.rejects(publishProject(root), /非站点文件/);
    await rm(file);
    await writeFile(zip, zipSync({ "index.html": Buffer.from("<canvas></canvas>"), [name]: Buffer.from("x") }));
    await assert.rejects(verifyPackage(zip), /非站点文件/);
  }
});
