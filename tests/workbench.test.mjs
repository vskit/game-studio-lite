import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createWorkbenchServer } from "@game-studio-lite/workbench/server";
import { unzipSync } from "fflate";

async function workbench(t) {
  const root = await mkdtemp(join(tmpdir(), "workbench-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const server = createWorkbenchServer(root);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(done => server.close(done)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const state = async () => (await fetch(`${origin}/api/state`)).json();
  const post = (action, params, source = origin, data) => fetch(`${origin}/api/${action}?${new URLSearchParams(params)}`, {
    method: "POST", headers: { origin: source },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  async function add(id, name) {
    const directory = join(root, id);
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, "game.json"), JSON.stringify({ formatVersion: 1, name }));
    return directory;
  }
  return { add, state, post, origin, root };
}

test("新建、改名、核对、确认与外部 Agent 交接；原稿变化后不能复制旧任务", async t => {
  const { post, state, origin, root } = await workbench(t);
  const create = (name, source) => post("create", { project: "../" }, source, { name, notes: "走哪边？" });
  assert.equal((await create("测试", "https://example.org")).status, 403);
  assert.equal((await create("  ")).status, 400);
  assert.equal((await create("a".repeat(101))).status, 400);
  const { id: project } = await (await create("../ 测试")).json();
  assert.match(project, /^games\/draft-[a-f0-9-]{36}$/);
  const current = async () => (await state()).projects[0];
  assert.equal((await current()).name, "../ 测试");
  assert.equal((await current()).alignment, "unreviewed");
  assert.equal((await post("handoff", { project })).status, 409);
  assert.match(await (await post("review", { project })).json(), /不要写代码/);
  assert.equal((await post("publish", { project })).status, 400);
  const service = await (await post("launch", { project, tool: "designer" })).json();
  const url = new URL("api/design", service.url);
  const design = await (await fetch(url)).json();
  assert.equal(design.notes, "走哪边？");
  assert.equal(design.workbenchUrl, `${origin}/?project=${encodeURIComponent(project)}`);
  const save = async (draft, method = "PUT") => (await fetch(url, {
    method, headers: { origin: url.origin, "content-type": "application/json" }, body: JSON.stringify(draft),
  })).json();
  const renamed = await save({ ...design, name: "迷路" });
  assert.equal((await current()).name, "迷路");
  const items = [{ kind: "fact", text: "往左找到出口" }];
  const review = await save({ ...renamed, action: "review", items }, "POST");
  assert.equal((await current()).alignment, "pending");
  assert.equal((await post("handoff", { project })).status, 409);
  const confirmed = await save({ ...review, action: "confirm", items }, "POST");
  assert.equal((await current()).alignment, "confirmed");
  const task = await (await post("handoff", { project })).json();
  assert.ok(task.includes(project));
  assert.match(task, /往左找到出口/);
  assert.equal((await current()).playable, false);
  await assert.rejects(readFile(join(root, project, "development/plan.json")), { code: "ENOENT" });
  await save({ ...confirmed, notes: "新的路线" });
  assert.equal((await current()).alignment, "changed");
  assert.equal((await post("handoff", { project })).status, 409);
  await post("stop", { id: service.id });
});

test("不限定引擎、无需方案或测试报告，独立站点可试玩、发布和下载", async t => {
  const { add, state, post, origin } = await workbench(t);
  const project = "games/山谷";
  const root = await add(project, "山谷");
  await writeFile(join(root, "vite.config.js"), 'throw Error("不得读取项目配置")');
  const site = join(root, "dist/site");
  await mkdir(site, { recursive: true });
  const html = join(site, "index.html");
  await writeFile(html, "<title>第一版</title>");
  const launch = async () => (await post("launch", { project, tool: "site" })).json();
  const first = await launch();
  assert.match(await (await fetch(first.url)).text(), /第一版/);
  const current = async () => (await state()).projects[0];
  assert.equal((await current()).playable, true);
  const { output } = await (await post("publish", { project })).json();
  assert.match(output, /^dist\/web-[a-f0-9]+-\d+\.zip$/);
  const download = file => fetch(`${origin}/api/download?${new URLSearchParams({ project, file })}`);
  assert.equal((await download("game.json")).status, 404);
  const response = await download(output);
  assert.equal(response.headers.get("content-type"), "application/zip");
  const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
  assert.deepEqual(Object.keys(files), ["index.html"]);
  assert.equal((await current()).archive.output, output);
  await writeFile(html, "<title>第二版</title>");
  assert.equal((await current()).archive, undefined);
  assert.equal((await download(output)).status, 404);
  const latest = await launch();
  assert.match(await (await fetch(latest.url)).text(), /第二版/);
  await post("stop", { id: latest.id });
  await assert.rejects(fetch(latest.url));
});

for (const target of ["wechat", "douyin"]) {
  test(`${target} 直接检查已有小游戏工程，不运行脚本、不需要 Web 站点`, async t => {
    const { post, add } = await workbench(t);
    const project = "games/货运";
    const root = await add(project, "货运");
    const folder = join(root, "dist", target);
    const preflight = () => post("preflight", { project, target });
    assert.equal((await preflight()).status, 400);
    const wechat = target === "wechat";
    const sub = wechat ? join(folder, "mini") : folder;
    await mkdir(sub, { recursive: true });
    const config = join(folder, "project.config.json");
    await writeFile(config, JSON.stringify(wechat ? { appid: "wxtest", miniprogramRoot: "mini/", compileType: "game" }
      : { appid: "tttest" }));
    await writeFile(join(sub, "game.js"), 'throw Error("不应运行游戏")');
    assert.match(await (await preflight()).json(), /game.json/);
    await writeFile(join(sub, "game.json"), JSON.stringify({ deviceOrientation: "portrait" }));
    const result = await (await preflight()).json();
    assert.equal(result.files, 3);
    assert.equal(result.folder, `dist/${target}`);
    assert.deepEqual(result.warnings, []);
    await writeFile(config, JSON.stringify({ appid: wechat ? "tttest" : "wxtest" }));
    assert.match(await (await preflight()).json(), /AppID/);
    if (wechat) {
      await writeFile(config, '{"miniprogramRoot":"../"}');
      assert.match(await (await preflight()).json(), /相对目录/);
    }
    assert.equal((await post("preflight", { project, target: "../" })).status, 400);
  });
}

test("工作台不再提供生成、测试或方案确认 API，交接限当前项目和同源请求", async t => {
  const { post, add } = await workbench(t);
  const project = "games/航线";
  await add(project, "航线");
  for (const cmd of ["history", "replay", "test", "confirm", "suggest", "plan"]) {
    assert.equal((await post(cmd, { project })).status, 404);
  }
  assert.equal((await post("launch", { tool: "prototype", project })).status, 400);
  for (const cmd of ["handoff", "review", "publish", "preflight"]) {
    assert.equal((await post(cmd, { project }, "https://example.org")).status, 403);
    assert.equal((await post(cmd, { project: "games/../" + project })).status, 404);
  }
});

test("仅云芽跳跳作为内置示例开放，测试工程和旧示例不能通过链接打开", async t => {
  const { state, post, add } = await workbench(t);
  await add("examples/sprout", "云芽跳跳");
  await add("games/my-game", "我的项目");
  for (const project of ["examples/other", "tests/fixtures/scene-flow"]) {
    await add(project, "不应显示");
    assert.equal((await post("launch", { tool: "designer", project })).status, 404);
  }
  assert.deepEqual((await state()).projects.map(p => p.id), ["games/my-game", "examples/sprout"]);
});

test("空库可以新建设计，保存后按目录发现；无效清单不阻断其他项目", async t => {
  const { state, post, add } = await workbench(t);
  assert.deepEqual(await state(), { projects: [], services: [] });
  const launch = () => post("launch", { tool: "designer" }).then(r => r.json());
  const [a, b] = await Promise.all([launch(), launch()]);
  assert.equal(a.url, b.url);
  assert.deepEqual((await state()).services, [a]);
  const api = `${a.url}api/design`;
  const blank = await (await fetch(api)).json();
  assert.equal(blank.id, "");
  const saved = await (await fetch(api, {
    method: "PUT", headers: { origin: new URL(a.url).origin, "content-type": "application/json" },
    body: JSON.stringify({ ...blank, name: "我的游戏", notes: "第一关" }),
  })).json();
  await add("games/broken", null);
  const { projects } = await state();
  const project = `games/${saved.id}`;
  assert.equal(projects.find(p => p.id === project).name, "我的游戏");
  assert.ok(projects.find(p => p.id === "games/broken").error);
  const { url, id } = await (await post("launch", { tool: "designer", project })).json();
  assert.equal((await (await fetch(`${url}api/design`)).json()).notes, "第一关");
  for (const { id } of (await state()).services) assert.ok((await post("stop", { id })).ok);
  assert.deepEqual((await state()).services, []);
  await assert.rejects(fetch(api));
});

test("只允许同源操作、已发现的目录及固定工具，不以项目文件名推断执行权限", async t => {
  const { state, post, add } = await workbench(t);
  const project = "games/航线 调度";
  await add(project, "航线调度");
  const args = { tool: "designer", project };
  assert.equal((await post("launch", args, "https://example.org")).status, 403);
  assert.equal((await post("launch", { ...args, project: "games/../" + project })).status, 404);
  for (const tool of ["play", "preview", "site", "other"]) {
    assert.equal((await post("launch", { tool, project })).status, 400);
  }
  assert.deepEqual((await state()).services, []);
  const { url, id } = await (await post("launch", args)).json();
  assert.equal((await (await fetch(`${url}api/design`)).json()).name, "航线调度");
  assert.equal((await post("stop", { id }, "https://example.org")).status, 403);
  assert.equal((await state()).services.length, 1);
  await post("stop", { id });
});

test("试玩与构建预览使用独立服务，构建失败后可重试，停止后释放端口", async t => {
  const { state, post, add } = await workbench(t);
  const project = "examples/sprout";
  const directory = await add(project, "测试游戏");
  const launch = tool => post("launch", { project, tool });
  assert.equal((await launch("preview")).status, 500);
  assert.deepEqual((await state()).services, []);
  await writeFile(join(directory, "index.html"), "<!doctype html><title>测试游戏</title>生产模式：%PROD%");
  const dev = await (await launch("play")).json();
  const built = await (await launch("preview")).json();
  assert.notEqual(dev.url, built.url);
  const development = await (await fetch(dev.url)).text();
  assert.match(development, /@vite\/client/);
  assert.match(development, /生产模式：false/);
  const html = await (await fetch(built.url)).text();
  assert.match(html, /生产模式：true/);
  assert.doesNotMatch(html, /@vite\/client/);
  for (const { id, url } of [dev, built]) {
    assert.ok((await post("stop", { id })).ok);
    await assert.rejects(fetch(url));
  }
});
