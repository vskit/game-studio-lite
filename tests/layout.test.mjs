import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { designFrames } from "@game-studio-lite/designer/model";
import { checkPlan, confirmPlan, generate, handoff, inspectPlan, parsePlan, suggest } from "@game-studio-lite/developer";
import { resolveLayout } from "@game-studio-lite/developer/layout";
import { replayReport, testProject } from "@game-studio-lite/tester";

const example = "tests/fixtures/mint-garden";
const json = async path => JSON.parse(await readFile(path, "utf8"));
const design = await json(`${example}/design/brief.json`);
const plan = await json(`${example}/development/plan.json`);

async function temporary(t) {
  const root = await mkdtemp(join(tmpdir(), "gsl layout-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test("有偏移的画框：共边取整、分场景引用和图层顺序与收集顺序独立", () => {
  const sketch = structuredClone(design.sketch);
  for (const item of sketch.items) { item.x -= 810.5; item.y += 13.25; }
  sketch.designerScenes.push({ id: "second", name: "另一页" });
  sketch.items.push({ kind: "rect", x: -800, y: 15, width: 30, height: 30,
    designer: { id: "other", sceneId: "second", frameId: "map" } });
  const frames = designFrames(sketch);
  assert.equal(frames.length, 1);
  assert.equal(frames[0].items.length, 21);
  const { world, layers } = resolveLayout({ ...plan.layout, pickups: ["east", "west", "north"] }, frames);
  assert.deepEqual(world.player, { x: 48, y: 248, width: 32, height: 32 });
  assert.equal(world.pickups[0].x, 462);
  assert.deepEqual(layers.filter(layer => layer.role === "pickups").map(l => l.index), [1, 2, 0]);
  assert.equal(layers.find(l => l.role === "pickups").style.path.length, 10);
  assert.equal(layers.at(-1).style.fill, "#56e3b5");
  const hedge = sketch.items.find(item => item.designer.id === "hedge");
  hedge.x += .4;
  hedge.width += .4;
  assert.equal(designFrames(sketch)[0].items.find(i => i.id === "hedge").box.width, 97);
  assert.throws(() => resolveLayout({ ...plan.layout, player: "other" }, frames), /不可用/);
});

test("只允许显式映射：不绑定参考图、笔迹、局部擦除、旋转、越界和无稳定 ID 的对象", () => {
  const sketch = structuredClone(design.sketch);
  const shape = { kind: "rect", x: 1, y: 1, width: 24, height: 24 };
  const meta = (id, rest) => ({ id, frameId: "map", ...rest });
  sketch.items.push(
    { ...shape, kind: "image", src: "data:image/png;base64,AAAA", designer: meta("photo") },
    { kind: "stroke", points: [{ x: 2, y: 2 }], designer: meta("pen") },
    { ...shape, designer: meta("cut", { erasures: [{ width: 1, height: 1, radius: 3, points: [{ x: 0, y: 0 }] }] }) },
    { ...shape, designer: meta("rotated", { angle: 1 }) },
    { ...shape, x: -30, designer: meta("outside") }, shape);
  const frames = designFrames(sketch);
  assert.equal(frames[0].items.length, 21);
  assert.equal(JSON.stringify(frames).includes("base64"), false);
  assert.deepEqual(designFrames(sketch), frames);
  for (const [patch, pattern] of [
    [{ player: "photo" }, /不可用/], [{ exit: "mint" }, /重复/],
    [{ frame: "other" }, /画框/], [{ player: "flower" }, /文字/],
    [{ script: "run" }, /不支持字段/], [{ gravity: 9 }, /gravity/],
  ]) {
    assert.throws(() => parsePlan({ ...plan, layout: { ...plan.layout, ...patch } }, plan.revision, frames), pattern);
  }
  assert.throws(() => parsePlan({ ...plan, world: {} }, plan.revision, frames), /只能选择/);
  assert.throws(() => parsePlan(plan, plan.revision), /画框/);
});

test("草图交接、候选确认、构建、迁移报告与设计过期保护", async t => {
  const root = await temporary(t);
  await mkdir(join(root, "design"));
  await copyFile(`${example}/game.json`, join(root, "game.json"));
  const path = join(root, "design/brief.json");
  await copyFile(`${example}/design/brief.json`, path);
  const { frames, revision } = await handoff(root);
  assert.equal(revision, plan.revision);
  const { text } = await suggest(root, async ({ brief }) => {
    assert.match(brief, /"id":"mint"/);
    assert.match(brief, /"fill":"#56e3b5"/);
    return { text: JSON.stringify(plan) };
  }, revision);
  assert.equal((await inspectPlan(root)).text, null);
  const review = await confirmPlan(root, text, null);
  assert.equal(review.problem, "");
  assert.deepEqual(review.frames, frames);
  const { output, report } = await generate(root);
  assert.equal(report.passed, 3);
  const files = await readdir(join(output, "src"));
  assert.ok(files.includes("layout-view.ts") && !files.includes("motion-view.ts"));
  const main = await readFile(join(output, "src/main.ts"), "utf8");
  assert.match(main, /#56e3b5/);
  assert.doesNotMatch(main, /designerScenes|thorn1|树篱挡住|frameId|玩家控制|薄荷团子沿小径/);
  const run = await testProject(root, join(await temporary(t), "garden.json"));
  assert.equal(run.result.passed, 3);
  const saved = await json(run.path);
  assert.deepEqual(saved.source.plan.world, resolveLayout(plan.layout, frames).world);
  assert.ok(!("layout" in saved.source.plan));
  assert.doesNotMatch(JSON.stringify(saved), /#56e3b5|designerScenes/);
  const changed = structuredClone(design);
  changed.sketch.items.find(i => i.designer.id === "mint").x += 4;
  await writeFile(path, JSON.stringify(changed));
  await assert.rejects(generate(root), /设计稿已变更/);
  const next = await handoff(root);
  await assert.rejects(checkPlan({ ...plan, revision: next.revision }, next.revision, next.frames), /"field":"x","expected":48,"actual":52/);
  await rm(root, { recursive: true });
  assert.equal((await replayReport(run.path)).reproduced, true);
});
