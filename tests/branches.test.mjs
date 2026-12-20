import assert from "node:assert/strict";
import test from "node:test";
import { checkPlan } from "@game-studio-lite/developer";
import { createBranchPlan, readBranches } from "@game-studio-lite/developer/branches";

const revision = "my-design";
const end = (label, result) => ({ label, result, to: null });
const jump = (label, to) => ({ label, to, result: "" });

test("重开分支方案可继续编辑，手写扩展和额外用例不被降级", () => {
  const scenes = [
    { prompt: "起点", choices: [jump("继续", 1)] },
    { prompt: "渡口", choices: [jump("回家", 0), end("上船", "抵达小岛")] },
  ];
  const raw = createBranchPlan("渡船", scenes, revision);
  assert.deepEqual(readBranches(raw + "\n"), { title: "渡船", scenes });
  const edited = JSON.parse(raw);
  edited.spec.rules.push("附加规则");
  assert.equal(readBranches(JSON.stringify(edited)), undefined);
  assert.equal(readBranches("{"), undefined);
});

test("只用自填文字生成 v1 候选，结局无操作且绑定设计版本", async () => {
  const scenes = [{ prompt: "  如何回应「你好」？ ", choices: [
    end("  招手 ", "对方也挥了挥手。"), end("微笑", "收到了一个笑脸。"),
  ] }];
  const text = createBranchPlan(" 问候 ", scenes, revision);
  assert.equal(text, createBranchPlan("问候", scenes, revision));
  const plan = JSON.parse(text);
  assert.equal(plan.version, 1);
  const { game, report } = await checkPlan(plan, revision);
  assert.equal(game.title, "问候");
  assert.deepEqual(game.actions.map(a => a.label), ["招手", "微笑"]);
  assert.deepEqual(game.states.map(s => s.prompt), ["如何回应「你好」？", "对方也挥了挥手。", "收到了一个笑脸。"]);
  assert.deepEqual(game.states.slice(1).map(s => s.on), [{}, {}]);
  assert.equal(report.passed, 2);
  await assert.rejects(checkPlan(plan, "changed"), /设计稿已变更/);

  // 两个结局仍然可达，但对调跳转后，创作者原本指定的预期必须能查出差异。
  const on = plan.states[0].on;
  [on.action1, on.action2] = [on.action2, on.action1];
  await assert.rejects(checkPlan(plan, revision), /"at":1.*"expected":"result1".*"actual":"result2"/);
});

test("从开场编排每条分支，覆盖多步、汇合、跨场景同名操作与回环", async () => {
  const plan = JSON.parse(createBranchPlan("排练", [
    { prompt: "开始吗？", choices: [jump("开始", 2), jump("跳过准备", 1)] },
    { prompt: "准备演出", choices: [jump("开始", 3)] },
    { prompt: "选择曲目", choices: [jump("确定", 1)] },
    { prompt: "演出结束", choices: [jump("重新排练", 0), end("谢幕", "掌声响起")] },
  ], revision));
  const { spec, report } = await checkPlan(plan, revision);
  assert.equal(report.passed, 6);
  const retry = spec.cases.find(c => c.name.includes("重新排练"));
  assert.deepEqual(retry.tape.commands, [
    { tick: 0, input: "action2" }, { tick: 1, input: "action3" }, { tick: 2, input: "action5" },
  ]);
  assert.deepEqual(retry.checkpoints, ["scene1", "scene2", "scene4", "scene1"].map((state, at) => ({ at, expect: { state } })));
});

test("拒绝未填写的内容、歧义操作、无效或不可达的跳转和超额分支", async () => {
  const make = choices => createBranchPlan("标题", [{ prompt: "开场", choices }], revision);
  const scene = { prompt: "开场", choices: [end("继续", "结束")] };
  assert.throws(() => createBranchPlan(" ", [scene], revision), /游戏标题/);
  assert.throws(() => createBranchPlan("标题", [], revision), /开场/);
  assert.throws(() => createBranchPlan("标题", [{ ...scene, prompt: " " }], revision), /场景 1 的文字/);
  assert.throws(() => make([]), /添加分支/);
  assert.throws(() => make([end(" ", "结果")]), /操作/);
  assert.throws(() => make([end("继续", "\n")]), /结果/);
  assert.throws(() => make([end("继续", "甲"), end(" 继续", "乙")]), /重复/);
  for (const to of [0, 1, -1, 0.5]) assert.throws(() => make([jump("继续", to)]), /选择其他场景/);
  assert.throws(() => createBranchPlan("标题", [scene, scene], revision), /无法到达场景 2/);
  const choices = Array.from({ length: 12 }, (_, i) => end(`选择 ${i}`, `结局 ${i}`));
  assert.equal((await checkPlan(JSON.parse(make(choices)), revision)).report.passed, 12);
  assert.throws(() => make([...choices, end("超额", "结果")]), /最多 12/);
});
