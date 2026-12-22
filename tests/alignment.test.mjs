import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createProject, openProject } from "@game-studio-lite/core";
import { createDesignerServer, snapshot } from "@game-studio-lite/designer/server";
import { blocker, handoff, parseFeedback, phase, reviewPrompt } from "@game-studio-lite/designer/alignment";

const notes = "拖动货船到港口";
const items = [
  { kind: "fact", text: notes },
  { kind: "inference", text: "按距离消耗燃油" },
  { kind: "question", text: "燃油耗尽怎么办？" },
  { kind: "suggestion", text: "增加风暴" },
];

test("外部回复只能提出理解，拒绝过期回复、虚构对象和自动确认", () => {
  const reply = { source: "v1", items: items.map(i => ({ ...i, decision: "accept", answer: "自动" })) };
  const text = "```json\n" + JSON.stringify(reply) + "\n```";
  assert.deepEqual(parseFeedback(text, "v1", 0), items);
  assert.throws(() => parseFeedback(text, "v2", 0), /版本/);
  assert.throws(() => parseFeedback(JSON.stringify({ ...reply, items: [{ ...items[0], object: 1 }] }), "v1", 0), /序号/);
  assert.throws(() => parseFeedback("已确认", "v1", 0), /JSON/);
  assert.ok(blocker([items[3]]));
  assert.ok(blocker([items[0], items[1]]));
});

test("离线项目可暂存、重开、明确确认并跨会话交接，原稿变化或旧窗口不能绕过核对", async t => {
  const root = await mkdtemp(join(tmpdir(), "alignment-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, await createProject(root, "货运", notes));
  const server = createDesignerServer(dir, root, null);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(done => server.close(done)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const api = `${origin}/api/design`;
  const read = () => fetch(api).then(res => res.json());
  const write = (doc, action, feedback) => fetch(api, {
    method: "POST", headers: { origin },
    body: JSON.stringify({ action, items: feedback, source: doc.source, revision: doc.revision }),
  });
  const draft = await read();
  assert.equal(phase(draft), "unreviewed");
  assert.match(reviewPrompt(draft), /不要写代码/);
  assert.throws(() => handoff(draft), /先确认/);
  assert.equal((await write(draft, "confirm", items)).status, 400);
  assert.ok((await write(draft, "review", items)).ok);
  const pending = await read();
  assert.equal(phase(pending), "pending");
  assert.equal((await write(draft, "confirm", [items[0]])).status, 409);
  const reviewed = [items[0], { ...items[1], decision: "reject" }, { ...items[2], answer: "等待救援" }, items[3]];
  assert.ok((await write(pending, "confirm", reviewed)).ok);
  const reopened = snapshot(await openProject(dir));
  assert.equal(phase(reopened), "confirmed");
  assert.equal(reopened.notes, notes);
  assert.match(handoff(reopened), /等待救援/);
  assert.doesNotMatch(handoff(reopened), /风暴|按距离消耗燃油/);
  const project = await openProject(dir);
  project.manifest.name = "海岛货运";
  await project.save();
  assert.equal(phase(await read()), "confirmed");
  project.design.notes = "只能靠风力前进";
  await project.save();
  const stale = await read();
  assert.equal(phase(stale), "changed");
  assert.match(reviewPrompt(stale), /等待救援/);
  assert.throws(() => handoff(stale), /先确认/);
  assert.equal((await write({ ...reopened, revision: stale.revision }, "confirm", reviewed)).status, 409);
  project.design.studioAlignment.formatVersion = 9;
  await project.save();
  assert.equal((await fetch(api)).status, 400);
});
