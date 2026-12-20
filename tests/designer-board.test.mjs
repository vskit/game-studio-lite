import assert from "node:assert/strict";
import test from "node:test";
import { assertSketch } from "@game-studio-lite/protocol";
import { editable, markdown } from "@game-studio-lite/designer/document";
import {
  History, duplicate, groupItems, groupMembers, hit, idOf, loadItems, reconnect, removeItems, translate, visualBox,
} from "@game-studio-lite/designer/model";
import route from "../examples/route-map/design/brief.json" with { type: "json" };
import sprout from "../examples/sprout/design/brief.json" with { type: "json" };

const sketch = items => ({ formatVersion: 2, items });
const ids = (...values) => new Set(values);
const port = { kind: "rect", x: -100, y: 0, width: 80, height: 40, name: "起点" };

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
