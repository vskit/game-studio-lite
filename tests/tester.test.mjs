import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parseSpec } from "game-framework-lite/acceptance";
import { replayReport, runSuite, testProject } from "@game-studio-lite/tester";

const read = async path => JSON.parse(await readFile(path, "utf8"));
const write = (path, value) => writeFile(path, JSON.stringify(value));

async function temporary(t) {
  const root = await mkdtemp(join(tmpdir(), "gsl tester-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

async function prototype(t) {
  const root = await temporary(t);
  await mkdir(join(root, "design"));
  await mkdir(join(root, "development"));
  for (const file of ["game.json", "design/brief.json", "development/plan.json"]) {
    await copyFile(join("tests/fixtures/scene-flow", file), join(root, file));
  }
  return root;
}

test("云芽跳跳：两次运行均达到已知检查点，报告可独立重放且不覆盖", async t => {
  const path = join(await temporary(t), "sprout.json");
  const { result } = await testProject("examples/sprout", path);
  assert.equal(result.passed, 2);
  assert.ok(result.cases.every(c => c.deterministic));
  const end = result.cases[1].trace.at(-1);
  assert.deepEqual(end, { at: 98, state: { ticks: 98, height: 25, islands: 2, stars: 2, over: false, x: 185 } });
  const report = await read(path);
  assert.equal(report.source.spec.cases[1].tape.seed, 2026);
  assert.match(report.versions.model, /^[a-f0-9]{64}$/);
  assert.equal(report.versions.runtime, "1.0.0");
  await assert.rejects(testProject("examples/sprout", path), { code: "EEXIST" });
  assert.equal((await replayReport(path)).reproduced, true);
  assert.deepEqual(await read(path), report);
});

test("灯塔信号：确认方案独立双跑，不依赖项目脚本；报告与原始设计分离", async t => {
  const root = await prototype(t);
  await writeFile(join(root, "acceptance.ts"), 'throw Error("不能执行扫描项目中的代码")');
  const { path, result } = await testProject(root);
  assert.equal(result.passed, 2);
  assert.equal(result.cases[0].trace.at(-1).state.state, "win");
  assert.equal(result.cases[1].trace.at(-1).state.light, "left");
  const report = await read(path);
  assert.equal(report.source.kind, "prototype");
  assert.equal(report.source.plan.spec.cases[0].tape.ticks, 166);
  assert.ok(!JSON.stringify(report).includes("designerScenes"));
  await rm(join(root, "design"), { recursive: true });
  await rm(join(root, "development"), { recursive: true });
  assert.equal((await replayReport(path)).reproduced, true);
});

test("CLI：故意改错预期，保留第 55 帧的字段差异，移走原项目后仍可复现", async t => {
  const root = await prototype(t);
  const path = join(root, "development/plan.json");
  const plan = await read(path);
  plan.spec.cases[0].checkpoints.find(c => c.at === 55).expect.light = "middle";
  await write(path, plan);
  const output = join(await temporary(t), "故障 报告.json");
  const cli = (...args) => spawnSync(process.execPath, ["tools/tester/dist/cli.js", ...args], { encoding: "utf8" });
  const run = cli("run", root, "--out", output);
  assert.equal(run.status, 1, run.stderr);
  const { failures, passed } = JSON.parse(run.stdout);
  assert.equal(passed, 1);
  assert.deepEqual(failures[0].assertion, {
    name: plan.spec.cases[0].name, ok: false, at: 55, field: "light", expected: "middle", actual: "right",
  });
  assert.equal((await read(output)).result.cases[0].deterministic, true);
  await rm(root, { recursive: true });
  const replay = cli("replay", output);
  assert.equal(replay.status, 1, replay.stderr);
  assert.equal(JSON.parse(replay.stdout).reproduced, true);
  const report = await read(output);
  report.versions.runtime = "0.0.1";
  await write(output, report);
  const invalid = cli("replay", output);
  assert.equal(invalid.status, 2);
  assert.match(invalid.stderr, /版本不匹配/);
});

test("两遍断言均通过时也能定位未列入预期的字段漂移，并释放每个实例", async () => {
  let created = 0, disposed = 0;
  const spec = parseSpec({
    version: 1, title: "测量", goal: "稳定", controls: "无输入", rules: ["计数"],
    cases: [{ name: "漂移", tape: { seed: 7, ticks: 2, commands: [] },
      checkpoints: [{ at: 0, expect: { ticks: 0 } }, { at: 2, expect: { ticks: 2 } }] }],
  });
  const result = await runSuite(spec, {
    decode: input => input,
    async create(seed) {
      assert.equal(seed, 7);
      const counter = ++created;
      let ticks = 0;
      return {
        advance() { ticks++; },
        snapshot: () => ({ ticks, score: ticks ? counter : 0 }),
        dispose() { disposed++; },
      };
    },
  });
  assert.equal(disposed, 2);
  assert.equal(result.ok, false);
  assert.equal(result.cases[0].deterministic, false);
  assert.deepEqual(result.cases[0].difference, { at: 2, field: "score", first: 1, second: 2 });
});

test("不相信旧报告结论，拒绝未知驱动、非法输入时长与过期设计", async t => {
  const root = await prototype(t);
  const { path } = await testProject(root);
  const original = await read(path);
  original.result.cases[0].trace[0].state.state = "win";
  await write(path, original);
  assert.equal((await replayReport(path)).reproduced, false);
  original.source.plan.spec.cases[0].tape.ticks = 1_000_000;
  await write(path, original);
  await assert.rejects(replayReport(path), /Invalid replay ticks/);
  await write(path, { ...original, source: { kind: "external", entry: "game.js" } });
  await assert.rejects(replayReport(path), /不支持的测试来源/);
  await write(join(root, "design/brief.json"), { formatVersion: 1, notes: "新规则", assets: [] });
  await assert.rejects(testProject(root), /设计稿已变更/);
});
