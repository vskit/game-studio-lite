import assert from "node:assert/strict";
import { once } from "node:events";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { openProject } from "@game-studio-lite/core";
import { assertDesignBrief } from "@game-studio-lite/protocol";
import { editable, extent, markdown, moveItem } from "@game-studio-lite/designer/document";
import { createDesignerServer } from "@game-studio-lite/designer/server";
import example from "../examples/sprout/design/brief.json" with { type: "json" };

async function editor(t, name, workbenchUrl) {
  const directory = await mkdtemp(join(tmpdir(), "designer-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const source = new URL(`../examples/${name}/`, import.meta.url);
  if (name === "minimal") await cp(new URL("game.json", source), join(directory, "game.json"));
  else await cp(source, directory, { recursive: true });
  const server = createDesignerServer(directory, directory, null, undefined, workbenchUrl);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const url = `${origin}/api/design`;
  return {
    directory, origin,
    read: async () => (await fetch(url)).json(),
    save: (draft, source = origin) => fetch(url, {
      method: "PUT", headers: { origin: source, "content-type": "application/json" },
      body: JSON.stringify(draft),
    }),
  };
}

test("常用色记忆跨本机端口按最近使用去重，最多八色且不写项目", async t => {
  const root = await mkdtemp(join(tmpdir(), "designer-colors-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  async function start() {
    const server = createDesignerServer(undefined, join(root, "games"), null, join(root, "preferences"));
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => new Promise(resolve => server.close(resolve)));
    const origin = `http://127.0.0.1:${server.address().port}`;
    return {
      read: () => fetch(`${origin}/api/colors`).then(r => r.json()),
      put: (color, source = origin) => fetch(`${origin}/api/colors`, {
        method: "PUT", headers: { origin: source }, body: JSON.stringify(color),
      }),
      projects: () => fetch(`${origin}/api/projects`).then(r => r.json()),
    };
  }
  const first = await start();
  assert.deepEqual(await first.read(), []);
  for (let i = 0; i < 10; i++) assert.ok((await first.put(`#ABCD0${i}`)).ok);
  const next = await start();
  assert.ok((await next.put("#abcd04")).ok);
  assert.equal((await first.put("red")).status, 400);
  assert.equal((await next.put("#ffffff", "https://example.org")).status, 403);
  assert.deepEqual(await first.read(), [4, 9, 8, 7, 6, 5, 3, 2].map(i => `#abcd0${i}`));
  assert.deepEqual(await first.projects(), []);
});

test("保留旧草图校验，拒绝未知版本和无效图元", () => {
  for (const sketch of [null, [], {}, { formatVersion: 3, items: [] }, { formatVersion: 1, items: {} }]) {
    assert.throws(() => assertDesignBrief({ ...example, sketch }), /sketch/);
  }
  for (const item of [
    null, { kind: "unknown" }, { kind: "hero", x: NaN, y: 300 }, { kind: "star", x: 1201, y: 2 },
    { kind: "jump", from: { x: 0, y: 0 }, to: { x: 10, y: -1 } },
    { kind: "stroke", points: [] }, { kind: "stroke", points: [{ x: 0, y: 721 }] },
    ...[" ", "两\n行", "字".repeat(25), 123].map(text => ({ kind: "annotation", x: 0, y: 0, text })),
  ]) {
    assert.throws(() => assertDesignBrief({ ...example, sketch: { formatVersion: 1, items: [item] } }), /sketch.items/);
  }
});

test("不指定项目时打开空白画布，保存为独立项目并按 ID 重开", async t => {
  const library = await mkdtemp(join(tmpdir(), "designer-library-"));
  t.after(() => rm(library, { recursive: true, force: true }));
  const server = createDesignerServer(undefined, library);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const api = `${origin}/api/design`;
  const read = async url => (await fetch(url)).json();
  const save = (url, value) => fetch(url, {
    method: "PUT", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(value),
  });
  const blank = await read(api);
  assert.equal(blank.id, "");
  assert.deepEqual(blank.sketch, { formatVersion: 2, items: [] });
  assert.deepEqual(await read(`${origin}/api/projects`), []);
  const draft = { ...blank, name: "航线调度", notes: "避开风暴", sketch: {
    formatVersion: 2, items: [
      { kind: "frame", x: -500, y: 0, width: 720, height: 1280 },
      { kind: "ellipse", x: -430, y: 800, width: 120, height: 80, name: "港口", behavior: "拖动创建航线" },
      { kind: "arrow", from: { x: -370, y: 840 }, to: { x: 20, y: 40 } },
      { kind: "rect", x: 2000, y: -50, width: 200, height: 100, color: "#3276ab" },
      { kind: "text", x: 0, y: 0, width: 100, height: 70, text: "无行数限制\n随时修改" },
      { kind: "image", x: 0, y: 10, width: 160, height: 90, src: "data:image/png;base64,AA==" },
    ],
  } };
  const first = await (await save(api, draft)).json();
  assert.ok(first.id.startsWith("draft-"));
  const url = `${api}/${first.id}`;
  assert.deepEqual(await read(url), first);
  assert.deepEqual(first.sketch, draft.sketch);
  assert.deepEqual(await read(api), blank);
  assert.deepEqual(await read(`${origin}/api/projects`), [{ id: first.id, name: draft.name }]);
  assert.equal((await save(url, { ...first, name: "海运" })).status, 200);
  assert.equal((await save(url, first)).status, 409);
  assert.equal((await read(url)).name, "海运");
  assert.deepEqual(await read(`${origin}/api/projects`), [{ id: first.id, name: "海运" }]);
  const second = await (await save(api, { ...blank, name: "第二个设计" })).json();
  assert.notEqual(second.id, first.id);
  assert.deepEqual((await read(url)).sketch, draft.sketch);
  const md = markdown(first);
  assert.match(md, /港口.*椭圆/);
  assert.match(md, /拖动创建航线/);
  assert.match(md, /\(-370, 840\) → \(20, 40\)/);
  assert.doesNotMatch(md, /base64|跳跃/);
  assert.deepEqual(extent(first.sketch.items), { x: -532, y: -90, width: 2764, height: 1402 });
});

test("工作台固定项目可改名，兼容旧请求，拒绝过期修订和访问项目库", async t => {
  const workbenchUrl = "http://127.0.0.1:4321/?project=examples%2Fminimal";
  const { directory, origin, read, save } = await editor(t, "minimal", workbenchUrl);
  const draft = await read();
  assert.equal(draft.workbenchUrl, workbenchUrl);
  assert.equal(draft.id, undefined);
  for (const name of ["  ", null, 42]) assert.equal((await save({ ...draft, name })).status, 400);
  const result = await save({ ...draft, name: "  岛屿运输  ", workbenchUrl: "https://example.org" });
  assert.equal(result.status, 200);
  const renamed = await result.json();
  assert.equal(renamed.name, "岛屿运输");
  assert.equal(renamed.workbenchUrl, workbenchUrl);
  assert.deepEqual(await read(), renamed);
  assert.equal((await save(draft)).status, 409);
  const { revision, sketch } = renamed;
  assert.equal((await save({ revision, sketch, notes: "避开暗礁" })).status, 200);
  const project = await openProject(directory);
  assert.equal(project.manifest.name, "岛屿运输");
  assert.equal(project.design.notes, "避开暗礁");
  assert.equal(project.design.workbenchUrl, undefined);

  const id = `draft-${"a".repeat(36)}`;
  await cp(join(directory, "game.json"), join(directory, id, "game.json"));
  assert.equal((await fetch(`${origin}/api/projects`)).status, 404);
  const other = `${origin}/api/design/${id}`;
  assert.equal((await fetch(other)).status, 404);
  assert.equal((await fetch(other, { method: "PUT", headers: { origin }, body: JSON.stringify(draft) })).status, 404);
});

test("通用草图不接受预制游戏对象、非法尺寸、非本地参考图或无效行为", () => {
  const box = { x: 10, y: -40, width: 10, height: 50, kind: "rect" };
  for (const item of [
    { ...box, kind: "hero" }, { ...box, kind: "image", src: "https://example.org/1.png" },
    { ...box, width: 0 }, { ...box, x: Infinity }, { ...box, behavior: 10 }, { ...box, color: "blue" },
    { kind: "arrow", from: { x: 1, y: 2 } }, { kind: "stroke", points: [] },
  ]) {
    assert.throws(() => assertDesignBrief({ ...example, sketch: { formatVersion: 2, items: [item] } }), /sketch.items/);
  }
});

test("只有清单的旧项目可创建草图，重开后移动不受画幅限制，保留扩展字段", async t => {
  const { directory, read, save } = await editor(t, "minimal");
  const draft = await read();
  assert.deepEqual(draft.sketch, { formatVersion: 2, items: [] });
  assert.equal((await openProject(directory)).design, undefined);
  draft.notes = "第一跳";
  draft.sketch.extra = { grid: false };
  draft.sketch.items.push(
    { kind: "stroke", points: [{ x: 10, y: 10, pressure: 0.4 }, { x: 30, y: 80 }] },
    { kind: "text", x: 100, y: 200, width: 100, height: 30, text: "起点", color: "#123456" },
  );
  assert.equal((await save(draft)).status, 200);
  const reopened = await read();
  assert.deepEqual(reopened.sketch, draft.sketch);
  const items = reopened.sketch.items;
  items[0] = moveItem(items[0], -500, 700);
  items[1].text = "出发";
  assert.equal((await save(reopened)).status, 200);
  const { design } = await openProject(directory);
  assert.deepEqual(design.sketch.extra, { grid: false });
  assert.deepEqual(design.sketch.items[0].points, [{ x: -490, y: 710, pressure: 0.4 }, { x: -470, y: 780 }]);
  assert.deepEqual(design.sketch.items[1], { ...draft.sketch.items[1], text: "出发" });
});

test("独立的航线设计可修改画幅与对象行为，不需要游戏代码", async t => {
  const { read, save } = await editor(t, "route-map");
  const draft = await read();
  assert.equal(draft.id, undefined);
  const frame = draft.sketch.items.find(item => item.kind === "frame");
  frame.width = 720;
  frame.height = 1280;
  draft.sketch.items.find(item => item.name === "风暴区").behavior = "进入时降低航速";
  assert.equal((await save(draft)).status, 200);
  assert.deepEqual((await read()).sketch, draft.sketch);
  assert.match(markdown(draft), /进入时降低航速/);
});

test("示例仅更新设计说明与草图，拒绝无效图元、跨来源保存和过期修订", async t => {
  const { directory, read, save } = await editor(t, "sprout");
  const file = join(directory, "design/brief.json");
  const original = await readFile(file, "utf8");
  const draft = await read();
  assert.equal(draft.sketch.formatVersion, 2);
  assert.equal(draft.sketch.items[0].kind, "rect");
  assert.equal((await save({ ...draft, sketch: { formatVersion: 3, items: [] } })).status, 400);
  assert.equal((await save(draft, "https://example.org")).status, 403);
  assert.equal(await readFile(file, "utf8"), original);
  draft.notes = "向右移动";
  draft.assets = [];
  draft.sketch.items[0] = moveItem(draft.sketch.items[0], 20, 10);
  assert.equal((await save(draft)).status, 200);
  assert.equal((await save({ ...draft, notes: "旧标签页" })).status, 409);
  const project = await openProject(directory);
  assert.deepEqual(project.design, { ...example, notes: draft.notes, sketch: draft.sketch });
  project.manifest.name = "外部修改";
  const before = await read();
  await project.save();
  assert.equal((await save(before)).status, 409);
  assert.equal((await read()).name, "外部修改");
});

test("旧图元转换为通用图形、箭头和文字，Markdown 保留说明和素材", () => {
  const sketch = editable(example.sketch);
  const text = markdown({ ...example, sketch, name: "云芽跳跳", notes: "向右移动\n<img>" });
  assert.match(text, /!\[设计草图\]\(sketch\.png\)/);
  assert.match(text, /向右移动/);
  assert.ok(!text.includes("<img>"));
  assert.match(text, /箭头.*\(257, 462\) → \(538, 335\)/);
  assert.match(text, /瞄准岛心摘星/);
  assert.ok(text.includes(example.assets[0]));
});
