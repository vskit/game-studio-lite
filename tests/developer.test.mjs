import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createAssistant } from "@game-studio-lite/ai";
import { checkPlan, generate, handoff, propose, verify } from "@game-studio-lite/developer";

const example = "tests/fixtures/scene-flow";
const read = path => readFile(path, "utf8");
const plan = JSON.parse(await read(`${example}/development/plan.json`));

async function project(t, design) {
  const root = await mkdtemp(join(tmpdir(), "gsl dev-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "design"));
  await writeFile(join(root, "game.json"), JSON.stringify({ formatVersion: 1, name: "过桥" }));
  await writeFile(join(root, "design/brief.json"), JSON.stringify({ formatVersion: 1, assets: [], ...design }));
  return root;
}

function crossing(revision) {
  return {
    version: 1, revision,
    actions: [{ id: "cross", label: "过桥", color: "#128899" }],
    states: [{ id: "here", prompt: "出发", on: { cross: "there" } }, { id: "there", prompt: "到达", on: {} }],
    spec: { version: 1, title: "桥", goal: "到达对岸", controls: "点按", rules: ["点击即可过桥"], cases: [
      { name: "到达", tape: { seed: 1, ticks: 1, commands: [{ tick: 0, input: "cross" }] },
        checkpoints: [{ at: 1, expect: { state: "there" } }] },
    ] },
  };
}

test("Designer 多场景交接：使用真实模型验证演示、胜利、失败和重试", async () => {
  const { brief } = await handoff(example);
  assert.match(brief, /开始页、信号挑战/);
  assert.match(brief, /切换到信号挑战/);
  const result = await verify(example);
  assert.equal(result.report.passed, 2);
  const broken = structuredClone(plan);
  broken.states.find(s => s.id === "two").on.middle = "miss";
  // 保持胜利状态可达，只改变回放的结果。
  broken.states.find(s => s.id === "two").on.left = "win";
  await assert.rejects(checkPlan(broken, plan.revision), /"at":166.*"expected":"win".*"actual":"miss"/);
});

test("模型只收到交接文字，候选方案不自动生效，草稿修改使确认失效", async t => {
  const root = await project(t, { notes: "单击过桥", sketch: { formatVersion: 2, items: [
    { kind: "image", x: 0, y: 0, width: 1, height: 1, src: "data:image/png;base64,AAAA" },
  ] } });
  const { revision } = await handoff(root);
  const fake = createAssistant({ OPENAI_API_KEY: "test" }, async (_, init) => {
    const request = JSON.parse(init.body);
    assert.equal(request.text.format.type, "json_object");
    assert.match(request.input[0].content[0].text, /单击过桥/);
    assert.ok(!init.body.includes("data:image"));
    return Response.json({ output: [{ content: [{ type: "output_text", text: JSON.stringify(crossing(revision)) }] }] });
  });
  const candidate = await propose(root, fake);
  await assert.rejects(verify(root), { code: "ENOENT" });
  await copyFile(candidate, join(root, "development/plan.json"));
  assert.equal((await verify(root)).report.passed, 1);
  await writeFile(join(root, "design/brief.json"), '{"formatVersion":1,"assets":[],"notes":"更改操作"}');
  await assert.rejects(generate(root), /设计稿已变更/);
  await assert.rejects(propose(root, async () => ({ text: '{"question":"如何过桥？"}' })), /如何过桥/);
});

test("非示例项目离线构建，不执行项目脚本、不覆盖原稿、源码或旧产物", async t => {
  const root = await project(t, { notes: "单击过桥" });
  const { revision } = await handoff(root);
  await mkdir(join(root, "development"));
  await writeFile(join(root, "development/plan.json"), JSON.stringify(crossing(revision)));
  await writeFile(join(root, "vite.config.js"), 'throw Error("不得加载项目配置")');
  await writeFile(join(root, "index.html"), "用户已有入口");
  const { output } = await generate(root);
  assert.match(await read(join(output, "src/main.ts")), /过桥/);
  assert.match(await read(join(output, "web/index.html")), /\.\/assets\//);
  assert.equal(JSON.parse(await read(join(output, "game.spec.json"))).cases.length, 1);
  const assets = join(output, "web/assets");
  const js = (await readdir(assets)).find(file => file.endsWith(".js"));
  assert.doesNotMatch(await read(join(assets, js)), /OPENAI_API_KEY|game\.spec|单击过桥|灯塔信号/);
  assert.notEqual((await generate(root)).output, output);
  assert.equal(await read(join(root, "index.html")), "用户已有入口");
  assert.equal((await handoff(root)).revision, revision);
});

test("拒绝非法引用、不可达状态、脚本字段和无效计时", async () => {
  for (const [change, pattern] of [
    [{ on: { unknown: "there" } }, /未知操作/],
    [{ on: { cross: "nowhere" } }, /未知目标/],
    [{ on: { cross: "here" } }, /无法到达/],
    [{ script: "noop" }, /不支持字段/],
    [{ after: { ticks: -1, to: "here" } }, /计时/],
  ]) {
    const raw = crossing("r");
    Object.assign(raw.states[0], change);
    await assert.rejects(checkPlan(raw, "r"), pattern);
  }
});
