import assert from "node:assert/strict";
import test from "node:test";
import { assertAssetPath, assertDesignBrief } from "@game-studio-lite/protocol";
import example from "../examples/cloud-walk/design/brief.json" with { type: "json" };

test("设计说明保留工具扩展，允许空草稿", () => {
  const before = structuredClone(example);
  assertDesignBrief(example);
  assert.deepEqual(example, before);
  assertDesignBrief({ formatVersion: 1, notes: "", assets: [] });
});

test("设计说明独立校验版本、文字和素材列表", () => {
  for (const value of [null, [], "草图"]) {
    assert.throws(() => assertDesignBrief(value), /JSON 对象/);
  }
  for (const formatVersion of [undefined, 0, "1", 2]) {
    assert.throws(() => assertDesignBrief({ ...example, formatVersion }), /formatVersion/);
  }
  for (const notes of [undefined, null, 42]) {
    assert.throws(() => assertDesignBrief({ ...example, notes }), /notes/);
  }
  for (const assets of [undefined, {}, "assets/cloud.svg", [null], ["../cloud.svg"]]) {
    assert.throws(() => assertDesignBrief({ ...example, assets }), /assets|素材路径/);
  }
});

test("素材引用只能使用 assets/ 下的可移植文件路径", () => {
  assertAssetPath("assets/美术/云朵 01.svg");
  for (const path of [
    "", "assets", "assets/", "assets//cloud", "assets/./cloud", "assets/../cloud",
    "assets/.. /cloud", "assets/dir\\cloud", "assets/a\0b", "assets/cloud:stream",
    "assets/CON.txt", "assets/cloud.", "assets/a?b", "assets/cloud /a",
    "/assets/cloud", "C:/assets/cloud", "\\\\server\\cloud", "https://example.com/cloud",
  ]) {
    assert.throws(() => assertAssetPath(path), /素材路径/, path);
  }
});
