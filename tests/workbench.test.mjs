import assert from "node:assert/strict";
import { once } from "node:events";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createWorkbenchServer } from "@game-studio-lite/workbench/server";

async function workbench(t, assistant) {
  const root = await mkdtemp(join(tmpdir(), "workbench-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const server = createWorkbenchServer(root, assistant);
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
  return { add, state, post };
}

async function prototype(t, assistant) {
  const wb = await workbench(t, assistant);
  const project = "games/灯塔 试玩";
  const root = await wb.add(project, "灯塔信号 · 多场景设计");
  await mkdir(join(root, "design"));
  await copyFile("examples/scene-flow/design/brief.json", join(root, "design/brief.json"));
  const text = await readFile("examples/scene-flow/development/plan.json", "utf8");
  const confirm = (text, etag = null) => wb.post("confirm", { project }, undefined, { text, etag });
  return { ...wb, project, root, text, confirm };
}

test("工作台提案只供审阅，确认前验收并拒绝旧窗口覆盖", async t => {
  let requests = 0;
  const { post, root, project, text, confirm } = await prototype(t, async input => {
    requests++;
    assert.equal(input.task, "prototype");
    assert.match(input.brief, /信号挑战/);
    return { text };
  });
  const info = await (await post("plan", { project })).json();
  assert.equal(info.text, null);
  assert.equal(info.online, true);
  assert.equal(requests, 0);
  assert.equal((await post("suggest", { project, revision: "stale" })).ok, false);
  const proposal = await (await post("suggest", { project, revision: info.revision })).json();
  assert.equal(requests, 1);
  const path = join(root, "development/plan.json");
  await assert.rejects(readFile(path), { code: "ENOENT" });
  const wrong = JSON.parse(text);
  wrong.spec.cases[0].checkpoints[0].expect.state = "win";
  assert.match(await (await confirm(JSON.stringify(wrong))).json(), /验收未通过/);
  await assert.rejects(readFile(path), { code: "ENOENT" });
  const saved = await (await confirm(proposal)).json();
  assert.ok(saved.etag);
  assert.equal(saved.problem, "");
  assert.equal((await confirm(text)).ok, false);
  await writeFile(path, text + "\n");
  assert.match(await (await confirm(text, saved.etag)).json(), /方案已变更/);
  assert.equal(await readFile(path, "utf8"), text + "\n");
  await writeFile(join(root, "design/brief.json"), JSON.stringify({ formatVersion: 1, notes: "已改", assets: [] }));
  assert.match((await (await post("plan", { project })).json()).problem, /设计稿已变更/);
  assert.equal((await post("launch", { tool: "prototype", project })).ok, false);
});

test("工作台离线生成、复用与停止原型服务，不加载项目脚本，重新确认后释放旧版本", async t => {
  const { state, post, root, project, text, confirm } = await prototype(t);
  await writeFile(join(root, "vite.config.js"), 'throw Error("不得读取项目配置")');
  const launch = () => post("launch", { tool: "prototype", project }).then(r => r.json());
  const saved = await (await confirm(text)).json();
  const [a, b] = await Promise.all([launch(), launch()]);
  assert.match(a.output, /^dist\/developer-[\w-]+$/);
  assert.deepEqual(a, b);
  assert.deepEqual((await state()).services, [a]);
  assert.match(await (await fetch(a.url)).text(), /assets\/index-/);
  assert.ok((await confirm(text, saved.etag)).ok);
  assert.deepEqual((await state()).services, []);
  await assert.rejects(fetch(a.url));
  const rebuilt = await launch();
  assert.notEqual(rebuilt.output, a.output);
  assert.ok((await post("stop", { id: rebuilt.id })).ok);
  await assert.rejects(fetch(rebuilt.url));
});

test("工作台展示断言失败并复现历史报告，只允许当前项目和同源请求", async t => {
  const { post, project, root, text, confirm } = await prototype(t);
  for (const cmd of ["history", "replay", "test", "confirm", "suggest", "plan"]) {
    assert.equal((await post(cmd, { project }, "https://example.org")).status, 403);
    assert.equal((await post(cmd, { project: "games/../" + project })).status, 404);
  }
  assert.ok((await confirm(text)).ok);
  const plan = JSON.parse(text);
  plan.spec.cases[0].checkpoints[2].expect.light = "middle";
  await writeFile(join(root, "development/plan.json"), JSON.stringify(plan));
  const run = await (await post("test", { project })).json();
  assert.equal(run.result.passed, 1);
  assert.equal(run.result.cases[0].result.at, 55);
  assert.equal(run.result.cases[0].result.actual, "right");
  const files = await (await post("history", { project })).json();
  assert.equal(files.length, 1);
  assert.equal(files[0].name, run.name);
  assert.equal((await post("replay", { project, report: "../development/plan.json" })).ok, false);
  await rm(join(root, "development"), { recursive: true });
  const replay = await (await post("replay", { project, report: run.name })).json();
  assert.equal(replay.result.ok, false);
  assert.equal(replay.reproduced, true);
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
  await add("examples/broken", null);
  const { projects } = await state();
  assert.equal(projects[0].id, `games/${saved.id}`);
  assert.equal(projects[0].name, "我的游戏");
  assert.ok(projects[1].error);
  const { url } = await (await post("launch", { tool: "designer", project: projects[0].id })).json();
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
  for (const tool of ["play", "preview", "other"]) {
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
