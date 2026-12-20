import assert from "node:assert/strict";
import test from "node:test";
import { assertSketch } from "@game-studio-lite/protocol";
import { editable, markdown } from "@game-studio-lite/designer/document";
import { regularize } from "@game-studio-lite/designer/regularize";
import {
  History, SceneBook, duplicate, erase, gridStep, groupItems, groupMembers, hit, idOf, loadItems, polygon,
  reconnect, removeItems, savePages, snapMove, translate, visualBox,
} from "@game-studio-lite/designer/model";
import route from "../examples/route-map/design/brief.json" with { type: "json" };
import sprout from "../examples/sprout/design/brief.json" with { type: "json" };
import flow from "../examples/scene-flow/design/brief.json" with { type: "json" };

const sketch = items => ({ formatVersion: 2, items });
const ids = (...values) => new Set(values);
const port = { kind: "rect", x: -100, y: 0, width: 80, height: 40, name: "起点" };

test("Ctrl 拖动按当前网格吸附，覆盖负坐标、缩放、旋转选区和组内相对位置", () => {
  const items = loadItems(sketch([
    { ...port, designer: { id: "a", angle: Math.PI / 2 } },
    { ...port, x: 44, y: -50, designer: { id: "b" } },
  ]));
  const selection = ids("a", "b");
  const delta = { x: 15, y: 18 };
  const snap = snapMove(items, selection, delta, 1);
  assert.equal(gridStep(1), 24);
  assert.deepEqual(snap.guide, { x: -72, y: -24 });
  for (const zoom of [.125, .5, 1, 2, 6]) {
    const { delta: shift, guide } = snapMove(items, selection, delta, zoom);
    const moved = translate(items, selection, shift.x, shift.y);
    const step = gridStep(zoom);
    assert.equal(Math.abs(guide.x % step), 0);
    assert.equal(Math.abs(guide.y % step), 0);
    assert.ok(Math.abs(shift.x - delta.x) <= step / 2);
    assert.ok(Math.abs(shift.y - delta.y) <= step / 2);
    // 绕中心旋转后重新求外接框，cos(π/2) 的浮点误差会传递到边界。
    assert.ok(Math.abs(visualBox(moved[0]).x - guide.x) < 1e-9);
    assert.ok(Math.abs(moved[1].y - guide.y) < 1e-9);
    assert.equal(moved[1].x - moved[0].x, 144);
    assert.equal(moved[1].y - moved[0].y, -50);
  }
  assert.deepEqual(delta, { x: 15, y: 18 });
});

test("智能框选匹配抖动直线、反向椭圆、不均匀采样的矩形和三角形，仅处理完整笔画", () => {
  const pen = coords => ({ kind: "stroke", color: "#123456", behavior: "点击",
    points: coords.map(([x, y]) => ({ x, y })) });
  const items = loadItems(sketch([
    pen([[0, 3], [12, 1], [48, 4], [100, 2]]),
    pen(Array.from({ length: 40 }, (_, i) => [60 + 54 * Math.cos(i * -.16), 33 + 24 * Math.sin(i * -.16)])),
    pen([[48, 2], [50, 1], [52, 1], [102, 2], [99, 96], [2, 97], [1, 2], [47, 1]]),
    pen([[50, 1], [99, 98], [0, 98], [48, 3]]),
    pen([[0, 10], [60, 50], [40, 60], [75, 90], [12, 55]]),
    pen([[-20, 40], [32, 41], [80, 40]]), port,
  ]));
  const region = { x: 0, y: 0, width: 120, height: 100 };
  const result = regularize(items, region);
  assert.equal(result.selection.size, 4);
  assert.deepEqual(result.items.map(i => i.kind), ["arrow", "ellipse", "rect", "rect", "stroke", "stroke", "rect"]);
  assert.equal(result.items[0].designer.line, true);
  assert.equal(result.items[0].from.y, result.items[0].to.y);
  assert.equal(result.items[3].designer.shape, "triangle");
  assert.deepEqual(result.items.map(idOf), items.map(idOf));
  assert.equal(result.items[1].color, "#123456");
  assert.equal(result.items[2].behavior, "点击");
  assertSketch(sketch(result.items));
  for (const i of [4, 5, 6]) assert.equal(result.items[i], items[i]);
  assert.equal(regularize(result.items, region).items, result.items);
});

test("多边形显示、命中与连线使用同一边界，无向线在交接时不变成箭头", () => {
  for (const [shape, vertices] of [["triangle", 3], ["diamond", 4], ["hexagon", 6], ["star", 10]]) {
    const items = loadItems(sketch([{ ...port, designer: { id: "p", shape } },
      { kind: "arrow", from: { x: -60, y: 20 }, to: { x: 100, y: 20 }, designer: { id: "l", start: "p", line: true } }]));
    assert.equal(polygon(items[0]).length, vertices);
    assert.ok(hit(items[0], { x: -60, y: 20 }, 0));
    assert.ok(!hit(items[0], { x: -100, y: 0 }, 0));
    const linked = reconnect(items, ids("p"));
    assert.ok(hit(items[0], linked[1].from, 0));
    if (shape === "triangle") assert.equal(linked[1].from.x, -40);
    const text = markdown({ name: "几何", notes: "", assets: [], sketch: sketch(linked) });
    assert.match(text, /直线/);
    assert.doesNotMatch(text, /→/);
  }
});

test("快速扫过只擦除笔迹和图形的局部，保留对象与画框，一次撤销恢复", () => {
  const original = loadItems(sketch([
    { kind: "frame", x: -120, y: -10, width: 240, height: 100 },
    port, { kind: "stroke", points: [{ x: 40, y: 10 }, { x: 40, y: 50 }],
      designer: { id: "s", brush: "marker", weight: 16 } },
  ]));
  const h = new History(original);
  assert.ok(hit(original[2], { x: 47, y: 30 }, 0));
  h.commit(erase(original, { x: -180, y: 22 }, { x: 180, y: 22 }, 8));
  assert.deepEqual(h.items.map(idOf), original.map(idOf));
  assert.equal(h.items[0], original[0]);
  assert.equal(h.items[1].name, "起点");
  assert.equal(hit(h.items[1], { x: -60, y: 22 }, 0), false);
  assert.equal(hit(h.items[1], { x: -60, y: 8 }, 0), true);
  assert.equal(hit(h.items[2], { x: 40, y: 22 }, 0), false);
  assert.equal(hit(h.items[2], { x: 40, y: 45 }, 0), true);
  assert.equal(h.items[2].designer.brush, "marker");
  assert.deepEqual(h.items[2].points, original[2].points);
  h.step(false);
  assert.equal(h.items, original);
  h.step(true);
  assert.equal(hit(h.items[2], { x: 40, y: 22 }, 0), false);
});

test("点擦、连续拖动只作用于上层；擦痕跟随移动、旋转、缩放和复制，重开后仍有效", () => {
  const original = loadItems(sketch([port, { ...port, behavior: "出航", designer: { id: "top" } }]));
  const p = { x: -80, y: 20 }, q = { x: -60, y: 20 };
  const dot = erase(original, p, p, 4);
  assert.equal(dot[0], original[0]);
  assert.ok(!hit(dot[1], p, 0));
  assert.ok(hit(dot[1], q, 0));
  const moved = translate(dot, ids("top"), 10, 20);
  assert.ok(!hit(moved[1], { x: -70, y: 40 }, 0));
  const scaled = { ...dot[1], width: 160, designer: { ...dot[1].designer, angle: Math.PI / 2 } };
  assert.ok(!hit(scaled, { x: -20, y: -20 }, 0));
  assert.ok(hit(scaled, { x: -20, y: 20 }, 0));
  const drag = erase(dot, p, q, 4, original);
  assert.equal(drag[0], original[0]);
  assert.ok(!hit(drag[1], { x: -70, y: 20 }, 0));
  const copy = duplicate(drag, ids("top")).items.at(-1);
  assert.ok(!hit(copy, { x: -46, y: 44 }, 0));
  const restored = loadItems(JSON.parse(JSON.stringify(sketch(drag))));
  assert.deepEqual(restored, drag);
  assert.equal(restored[1].behavior, "出航");
  assert.ok(!hit(restored[1], p, 0));
  assert.throws(() => loadItems(sketch([{ ...port, designer: { id: "a", erasures: [{ radius: -1 }] } }])), /无效/);
});

test("擦断的笔画不会被规整接回，箭头转向后仍保留缺口和绑定", () => {
  const items = loadItems(sketch([
    { kind: "stroke", points: [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }] },
    { kind: "arrow", from: { x: 0, y: 40 }, to: { x: 100, y: 40 }, designer: { id: "a", start: "port" } },
  ]));
  const erased = erase(items, { x: 25, y: -10 }, { x: 25, y: 50 }, 5);
  assert.equal(regularize(erased, { x: -20, y: -20, width: 200, height: 200 }).items, erased);
  const arrow = { ...erased[1], to: { x: 0, y: 240 } };
  assert.equal(arrow.designer.start, "port");
  assert.ok(!hit(arrow, { x: 0, y: 90 }, 0));
  assert.ok(hit(arrow, { x: 0, y: 160 }, 0));
  assert.equal(erase(items, { x: -10, y: -10 }, { x: -10, y: 50 }, 2), items);
});

test("场景独立编辑、重排、复制、删除与空场景往返，切换不产生历史", () => {
  const book = new SceneBook(flow.sketch);
  const initial = book.pages;
  book.switchTo(1);
  assert.equal(book.history.canUndo, false);
  assert.equal(initial, book.pages);
  assert.equal(book.page.items[1].name, "左灯");
  book.add("copy", ids());
  assert.notEqual(idOf(book.page.items[0]), "game");
  assert.equal(book.page.items[1].designer.frameId, idOf(book.page.items[0]));
  book.change({ ...book.page, info: { ...book.page.info, name: "试练", extra: true } }, 0);
  book.add("empty", ids());
  const saved = savePages(flow.sketch, book.pages);
  assertSketch(saved);
  const restored = new SceneBook(JSON.parse(JSON.stringify(saved)));
  assert.equal(restored.page.info.extra, true);
  assert.equal(restored.pages.at(-1).items.length, 0);
  assert.deepEqual(savePages(saved, restored.pages), saved);
  assert.match(markdown({ ...flow, name: "灯塔", sketch: saved }), /### 试练[\s\S]*### 开始页[\s\S]*### 信号挑战/);
  book.remove();
  assert.equal(book.pages.length, 3);
  book.history.step(false);
  assert.equal(book.pages.length, 4);
  assert.throws(() => new SceneBook({ ...saved, designerScenes: [] }), /场景/);
  assert.throws(() => new SceneBook({ ...saved, designerScenes: saved.designerScenes.slice(1) }), /场景/);
});

test("旧单页拆分选区时携带子对象，解除跨页绑定，并能一起撤销", () => {
  const book = new SceneBook(route.sketch);
  const original = book.pages;
  book.remove();
  assert.equal(book.pages, original);
  book.add("split", ids("origin"));
  assert.equal(book.page.items.length, 1);
  assert.equal(book.page.items[0].designer.frameId, undefined);
  assert.equal(book.pages[0].items.find(i => idOf(i) === "departure").designer.start, "");
  book.history.step(false);
  assert.equal(book.pages, original);
  book.add("split", ids("map"));
  assert.equal(book.pages[0].items.length, 0);
  assert.equal(book.page.items.length, original[0].items.length);
});

test("空画布与两种题材都能直接编辑并重开，不生成旧白板数据", () => {
  for (const original of [undefined, route.sketch, sprout.sketch]) {
    const input = editable(original), before = structuredClone(input);
    const items = loadItems(input);
    assert.deepEqual(input, before);
    assert.ok(items.every(i => idOf(i) && !("excalidraw" in i)));
    const saved = JSON.parse(JSON.stringify(sketch(items)));
    assertSketch(saved);
    assert.deepEqual(loadItems(saved), items);
  }
  const items = loadItems(route.sketch);
  const moved = translate(items, ids("map"), -140, 250);
  assert.equal(moved[1].x, items[1].x - 140);
  assert.equal(moved.at(-1).y, items.at(-1).y + 250);
  assert.deepEqual(moved[5].from, { x: 100, y: 618 });
});

test("旧白板的旋转、组、绑定文字、图片和未知字段可重开，移动不被旧坐标覆盖", () => {
  const raw = { id: "a", groupIds: ["g"], angle: Math.PI / 2, x: -100, custom: { keep: true } };
  const items = loadItems(sketch([
    { ...port, excalidraw: raw, extra: true },
    { ...port, kind: "text", text: "出发", excalidraw: { id: "t", containerId: "a" } },
    { ...port, kind: "image", src: "data:image/png;base64,AA==", excalidraw: { id: "b", groupIds: ["g"] } },
    { kind: "arrow", from: { x: 0, y: 0 }, to: { x: 100, y: 20 },
      excalidraw: { id: "line", startBinding: { elementId: "a" } } },
  ]));
  assert.deepEqual(groupMembers(items, items[0]).map(idOf), ["a", "b"]);
  assert.equal(Math.round(visualBox(items[0]).height), 80);
  assert.equal(hit(items[0], { x: -60, y: 56 }, 0), true);
  assert.equal(hit(items[0], { x: -95, y: 20 }, 0), false);
  const moved = translate(items, ids("a"), 40, 0);
  const restored = loadItems(JSON.parse(JSON.stringify(sketch(moved))));
  assert.equal(restored[0].x, -60);
  assert.equal(restored[0].extra, true);
  assert.deepEqual(restored[0].excalidraw, raw);
  assert.equal(restored[1].x, -60);
  assert.equal(restored[2].src, items[2].src);
  assert.equal(restored[3].designer.start, "a");
  assert.equal(restored[3].from.x, 0);
  assert.throws(() => loadItems(sketch([items[0], items[0]])), /重复/);
  assert.throws(() => loadItems(sketch([{ ...port, designer: { id: "a", groups: 2 } }])), /无效/);
});

test("连线贴合对象边缘，移动后跟随，删除只解除对应绑定，交接说明包含对象关系", () => {
  const items = loadItems(sketch([
    { ...port, designer: { id: "a", caption: "出发", extra: 42 } },
    { ...port, kind: "ellipse", name: "终点", x: 100, designer: { id: "b" } },
    { kind: "arrow", from: { x: -60, y: 20, extra: true }, to: { x: 140, y: 20 },
      designer: { id: "line", start: "a", end: "b" } },
  ]));
  const connected = reconnect(items, ids("line"));
  assert.deepEqual(connected[2].from, { x: -20, y: 20, extra: true });
  assert.deepEqual(connected[2].to, { x: 100, y: 20 });
  const moved = translate(connected, ids("b"), 50, 0);
  assert.equal(moved[2].to.x, 150);
  assert.equal(connected[2].to.x, 100);
  assert.equal(moved[0].designer.extra, 42);
  const text = markdown({ name: "路线", notes: "", assets: [], sketch: sketch(moved) });
  assert.match(text, /连接：1\. 起点 → 2\. 终点/);
  assert.match(text, /画面文字：出发/);
  const deleted = removeItems(moved, ids("b"));
  assert.equal(deleted[1].designer.end, "");
  assert.equal(deleted[1].designer.start, "a");
  assert.equal(deleted[1].to.x, 150);
});

test("复制画框重映射组和连线，整次操作可撤销，分支编辑清空重做", () => {
  const initial = loadItems(route.sketch);
  const h = new History(initial);
  h.commit(groupItems(initial, ids("origin", "destination"), false));
  const grouped = h.items;
  const copy = duplicate(grouped, ids("map"));
  h.commit(copy.items);
  const second = h.items.slice(initial.length);
  assert.equal(second.length, initial.length);
  assert.equal(new Set(h.items.map(idOf)).size, h.items.length);
  assert.equal(second[2].designer.frameId, idOf(second[0]));
  assert.equal(second[5].designer.start, idOf(second[2]));
  assert.deepEqual(groupMembers(h.items, second[2]), [second[2], second[4]]);
  assert.deepEqual(removeItems(h.items, copy.selection), grouped);
  h.step(false);
  assert.equal(h.items, grouped);
  h.step(true);
  assert.equal(h.items, copy.items);
  h.step(false);
  h.commit(groupItems(h.items, ids("origin", "destination"), true));
  assert.equal(h.canRedo, false);
  assert.equal(groupMembers(h.items, h.items[2]).length, 1);
});
