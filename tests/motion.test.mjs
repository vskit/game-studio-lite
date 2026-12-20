import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { checkPlan, confirmPlan, generate, handoff, parsePlan, suggest, verify } from "@game-studio-lite/developer";
import { createMotion } from "@game-studio-lite/developer/motion";
import { replayReport, testProject } from "@game-studio-lite/tester";

const example = "tests/fixtures/star-port";
const rect = (x, y, width, height) => ({ x, y, width, height });
const read = async path => JSON.parse(await readFile(path, "utf8"));

async function temporary(t) {
  const root = await mkdtemp(join(tmpdir(), "gsl motion-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

function maze(revision = "r") {
  return {
    version: 2, revision,
    world: {
      width: 200, height: 160, gravity: 0, jump: 0, speed: 32, player: rect(0, 0, 8, 8),
      walls: [rect(48, 0, 1, 60)], pickups: [rect(18, 0, 1, 8)],
      hazards: [rect(100, 0, 1, 30)], exit: rect(142, 64, 8, 8),
    },
    spec: {
      version: 1, title: "绕行", goal: "取钥匙绕墙抵达出口", controls: "方向键",
      rules: ["贴墙下行，绕开闸门"], cases: [{
        name: "保持右行，沿墙绕行",
        tape: { seed: 1, ticks: 8, commands: [
          { tick: 0, input: "right" }, { tick: 2, input: "down" }, { tick: 4, input: "stopY" },
        ] },
        checkpoints: [
          { at: 1, expect: { x: 32, count: 1 } },
          { at: 2, expect: { x: 40, y: 0 } },
          { at: 4, expect: { x: 40, y: 64 } },
          { at: 8, expect: { state: "won", x: 136, y: 64 } },
        ],
      }],
    },
  };
}

test("俯视方案：文字设计、模拟提案、显式确认、独立构建和无项目重放", async t => {
  const root = await temporary(t);
  await mkdir(join(root, "design"));
  await writeFile(join(root, "game.json"), JSON.stringify({ formatVersion: 1, name: "绕行" }));
  await writeFile(join(root, "design/brief.json"), JSON.stringify({ formatVersion: 1, notes: "俯视绕墙", assets: [] }));
  const { revision } = await handoff(root);
  const { text } = await suggest(root, async request => {
    assert.match(request.brief, /俯视绕墙/);
    assert.match(request.brief, /stopY/);
    assert.match(request.brief, /version 1/);
    return { text: JSON.stringify(maze(revision)) };
  }, revision);
  assert.equal((await confirmPlan(root, text, null)).problem, "");
  const { output } = await generate(root);
  assert.equal((await read(join(output, "game.spec.json"))).version, 1);
  const assets = join(output, "web/assets");
  const bundle = await readFile(join(assets, (await readdir(assets)).find(name => name.endsWith(".js"))), "utf8");
  assert.doesNotMatch(bundle, /OPENAI_API_KEY|保持右行|星港快递|俯视绕墙/);
  const { path, result } = await testProject(root, join(await temporary(t), "maze.json"));
  assert.equal(result.passed, 1);
  assert.equal((await read(path)).source.plan.version, 2);
  await rm(root, { recursive: true });
  assert.equal((await replayReport(path)).reproduced, true);
});

test("星港快递：同一平台模型完成通关、触电和缺件三条回放", async t => {
  assert.equal((await verify(example)).report.passed, 3);
  const { path, result } = await testProject(example, join(await temporary(t), "port.json"));
  assert.equal(result.passed, 3);
  assert.deepEqual(result.cases.map(c => c.trace.at(-1).state.state), ["won", "lost", "playing"]);
  assert.equal((await replayReport(path)).reproduced, true);
  const plan = await read(`${example}/development/plan.json`);
  plan.spec.cases[0].tape.commands[2].tick++;
  await assert.rejects(checkPlan(plan, plan.revision), /"at":85,"field":"x","expected":376,"actual":374/);
});

test("平台：落地、跳跃、顶头和空中重复起跳都使用固定步长", () => {
  const game = createMotion({ ...maze().world, gravity: 2, jump: 14, player: rect(12, 152, 8, 8),
    walls: [rect(10, 125, 12, 1)], pickups: [], hazards: [] });
  game.advance(["jump"]);
  assert.equal(game.snapshot().y, 140);
  game.advance(["jump"]);
  assert.equal(game.snapshot().y, 130);
  game.advance([]);
  assert.equal(game.snapshot().y, 126);
  assert.equal(game.snapshot().vy, 0);
  for (let i = 0; i < 5; i++) game.advance([]);
  assert.equal(game.snapshot().grounded, true);
  assert.equal(game.snapshot().y, 152);
  game.advance(["jump"]);
  assert.equal(game.snapshot().vy, -12);
});

test("不穿透薄触发区，相切不触发，同一步危险优先，结算后忽略输入", () => {
  const world = { ...maze().world, walls: [], hazards: [rect(8, 8, 1, 1), rect(48, 0, 1, 1)],
    pickups: [rect(46, 0, 1, 1)], exit: rect(52, 0, 1, 1) };
  const game = createMotion(world);
  game.advance(["right"]);
  assert.equal(game.snapshot().state, "playing");
  game.advance([]);
  const lost = game.snapshot();
  assert.equal(lost.state, "lost");
  assert.equal(lost.count, 0);
  game.advance(["left"]);
  assert.deepEqual(game.snapshot(), lost);
  const retry = createMotion(world);
  retry.advance(["up", "left"]);
  assert.equal(retry.snapshot().x, 0);
  assert.equal(retry.snapshot().y, 0);
});

test("拒绝越界、重叠、混用版本、未知输入和没有通关预期的移动方案", async () => {
  for (const [change, pattern] of [
    [{ width: 5000 }, /width/], [{ speed: 0.2 }, /speed/], [{ gravity: 1 }, /jump/],
    [{ player: rect(199, 0, 2, 4) }, /player.width/],
    [{ hazards: [rect(0, 0, 4, 4)] }, /出生/],
    [{ exit: rect(48, 0, 4, 4) }, /墙体/],
    [{ walls: Array(65).fill(rect(90, 90, 1, 1)) }, /64/],
    [{ exit: { ...rect(90, 90, 2, 2), script: "run" } }, /不支持字段/],
  ]) {
    const plan = maze();
    Object.assign(plan.world, change);
    assert.throws(() => parsePlan(plan, "r"), pattern);
  }
  assert.throws(() => parsePlan({ ...maze(), states: [] }, "r"), /不支持字段/);
  assert.throws(() => parsePlan({ ...maze(), version: 3 }, "r"), /版本/);
  const plan = maze();
  plan.spec.cases[0].tape.commands[0].input = "jump";
  await assert.rejects(checkPlan(plan, "r"), /未知移动操作/);
  plan.spec.cases[0].checkpoints.at(-1).expect.state = "playing";
  assert.throws(() => parsePlan(plan, "r"), /通关/);
});
