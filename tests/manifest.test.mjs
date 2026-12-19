import assert from "node:assert/strict";
import test from "node:test";
import { assertGameManifest } from "@game-studio-lite/protocol";
import example from "../examples/minimal/game.json" with { type: "json" };

test("公共入口接受最小示例，保留扩展字段", () => {
  const manifest = { ...example, design: { file: "sketch.png" } };
  const before = structuredClone(manifest);
  assertGameManifest(example);
  assertGameManifest(manifest);
  assert.deepEqual(manifest, before);
});

test("明确拒绝错误类型和不支持的格式版本", () => {
  for (const value of [null, [], "game"]) {
    assert.throws(() => assertGameManifest(value), /JSON 对象/);
  }
  for (const formatVersion of [undefined, "1", 2]) {
    assert.throws(() => assertGameManifest({ ...example, formatVersion }), /formatVersion/);
  }
});

test("项目名不能缺失、留空或使用非字符串", () => {
  assert.throws(() => assertGameManifest({ formatVersion: 1 }), /name/);
  for (const name of [null, 42, "", "   "]) {
    assert.throws(() => assertGameManifest({ ...example, name }), /name/);
  }
});
