import test from "node:test";
import assert from "node:assert/strict";
import { saveSlot, type AudioPort } from "../runtime/index.ts";
import { browserStorage, chimes } from "../platforms/web/platform.ts";
import { controls } from "../platforms/web/controls.ts";

test("save slot validates JSON and tolerates corrupt or restricted storage", () => {
  let raw: string | null = null;
  const store = { getItem: () => raw, setItem: (_: string, value: string) => { raw = value; } };
  const decode = (data: unknown) => typeof data === "number" ? data : undefined;
  const best = saveSlot(store, "best:v1", decode);
  assert.equal(best.load(0), 0);
  assert.equal(best.save(6), true);
  assert.equal(best.load(0), 6);
  for (raw of ["{", "false", "[]"]) assert.equal(best.load(1), 1);
  const unavailable = saveSlot(browserStorage, "best", decode);
  assert.equal(unavailable.load(0), 0);
  assert.equal(unavailable.save(5), false);
  const audio: AudioPort<"jump"> = chimes({ jump: [660] });
  audio.unlock();
  audio.play("jump");
  audio.dispose();
});

test("declarative buttons update without remounting and release handlers", () => {
  let clicks = 0;
  let removed = false;
  const node = { remove() { removed = true; } } as unknown as HTMLButtonElement;
  const parent = {
    ownerDocument: { createElement: () => node },
    append() {},
  } as unknown as HTMLElement;
  const view = controls<number>(parent, [{
    label: n => `${n}`, visible: n => n > 0, enabled: n => n > 1, run: () => clicks++,
  }]);
  view.update(0);
  assert.ok(node.hidden && node.disabled);
  view.update(2);
  assert.ok(!node.hidden && !node.disabled);
  assert.equal(node.textContent, "2");
  node.onclick!(new Event("click") as PointerEvent);
  assert.equal(clicks, 1);
  view.dispose();
  assert.ok(removed && node.onclick === null);
});
