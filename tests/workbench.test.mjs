import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createWorkbenchServer } from "@game-studio-lite/workbench/server";

async function workbench(t) {
  const root = await mkdtemp(join(tmpdir(), "workbench-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const server = createWorkbenchServer(root);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(done => server.close(done)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const state = async () => (await fetch(`${origin}/api/state`)).json();
  const post = (action, params, source = origin) => fetch(`${origin}/api/${action}?${new URLSearchParams(params)}`, {
    method: "POST", headers: { origin: source },
  });
  async function add(id, name) {
    const directory = join(root, id);
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, "game.json"), JSON.stringify({ formatVersion: 1, name }));
    return directory;
  }
  return { add, state, post };
}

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
