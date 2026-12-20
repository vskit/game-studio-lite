import assert from "node:assert/strict";
import { access, readdir, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import test from "node:test";

test("公开示例仅包含云芽跳跳，测试工程不进入 examples", async () => {
  const entries = await readdir("examples", { withFileTypes: true });
  // 更新旧工作区后，原目录可能残留未跟踪的 dist/ 或 reports/。
  const projects = [];
  for (const entry of entries) {
    if (entry.isDirectory() && (await readdir(join("examples", entry.name))).includes("game.json")) {
      projects.push(entry.name);
    }
  }
  assert.deepEqual(projects, ["sprout"],
    "其他题材请放 tests/fixtures，作者项目请放 games");
});

test("文档导航、工具手册和契约引用的仓库路径与标题存在", async () => {
  const pages = ["README.md", "AGENTS.md", "games/README.md", "tools/README.md", "tests/fixtures/README.md"];
  for (const entry of await readdir("tools", { withFileTypes: true })) {
    if (entry.isDirectory() && (await readdir(join("tools", entry.name))).includes("README.md")) {
      pages.push(join("tools", entry.name, "README.md"));
    }
  }
  for (const file of await readdir("docs", { recursive: true })) {
    if (file.endsWith(".md")) pages.push(join("docs", file));
  }
  for (const page of pages) {
    const text = (await readFile(page, "utf8")).replace(/```[^]*?```/g, "");
    for (const [, href] of text.matchAll(/\[[^\]\n]+\]\(([^)\s]+)\)/g)) {
      if (/^[a-z]+:/i.test(href)) continue;
      const [file, anchor] = decodeURIComponent(href).split("#");
      const path = file ? resolve(dirname(page), file) : page;
      await assert.doesNotReject(access(path), `${page} → ${href}`);
      if (anchor) {
        const target = await readFile(path, "utf8");
        const ids = Array.from(target.matchAll(/^#+ (.+)$/gm), ([, title]) =>
          title.trim().toLowerCase().replace(/[^\p{L}\p{N}_ -]/gu, "").replaceAll(" ", "-"));
        assert.ok(ids.includes(anchor), `${page} → ${href}`);
      }
    }
  }
});
