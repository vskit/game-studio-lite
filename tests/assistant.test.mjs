import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createAssistant } from "@game-studio-lite/ai";
import { createDesignerServer } from "@game-studio-lite/designer/server";
import { exportScene, importScene } from "@game-studio-lite/designer/scene";
import { assertSketch } from "@game-studio-lite/protocol";
import { markdown } from "@game-studio-lite/designer/document";

const image = "data:image/png;base64,aW1hZ2U=";
const brief = "航线调度：绘制航线，避开风暴";
async function serve(t, assistant) {
  const server = createDesignerServer(undefined, undefined, assistant);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const url = `${origin}/api/assistant`;
  return {
    config: () => fetch(url).then(res => res.json()),
    send: (body, source = origin) => fetch(url, {
      method: "POST", headers: { origin: source, "Content-Type": "application/json" }, body: JSON.stringify(body),
    }),
  };
}

test("离线启动不调用模型；拒绝外站请求和非本地图片", async t => {
  const { config, send } = await serve(t, createAssistant({}) ?? null);
  assert.deepEqual(await config(), { enabled: false });
  assert.equal((await send({ task: "review", brief })).status, 503);
  const enabled = await serve(t, () => assert.fail("非法请求不能调用 AI"));
  assert.equal((await enabled.send({ task: "visual", brief }, "https://example.org")).status, 403);
  assert.equal((await enabled.send({ task: "review", brief, image: "https://example.org/a.png" })).status, 400);
  assert.equal((await enabled.send({ task: "unknown", brief })).status, 400);
});

test("模拟 Responses API：按需提交草图，返回可确认的策划文字或 PNG", async t => {
  const calls = [];
  const assistant = createAssistant({
    OPENAI_API_KEY: "test-only", GSL_AI_MODEL: "vision-test", GSL_IMAGE_MODEL: "image-test",
  }, async (url, init) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    assert.equal(init.headers.Authorization, "Bearer test-only");
    const body = JSON.parse(init.body);
    calls.push(body);
    assert.equal(body.model, "vision-test");
    assert.equal(body.store, false);
    return Response.json({ output: body.tools
      ? [{ type: "image_generation_call", result: "aW1hZ2U=" }]
      : [{ type: "message", content: [{ type: "output_text", text: "增加航线预览" }] }] });
  });
  const { config, send } = await serve(t, assistant);
  assert.deepEqual(await config(), { enabled: true });
  assert.equal(calls.length, 0);
  assert.deepEqual(await (await send({ task: "review", brief })).json(), { text: "增加航线预览" });
  assert.deepEqual(calls[0].input[0].content, [{ type: "input_text", text: brief }]);
  assert.equal(calls[0].text.format.type, "json_object");
  assert.match(calls[0].instructions, /不实现游戏/);
  assert.match(calls[0].instructions, /inference.*question.*suggestion/);
  assert.equal(calls[0].tools, undefined);
  assert.deepEqual(await (await send({ task: "visual", brief, image })).json(), { image });
  assert.equal(calls[1].input[0].content[1].image_url, image);
  assert.equal(calls[1].tools[0].model, "image-test");
  assert.equal(calls[1].tool_choice.type, "image_generation");
});

test("模型错误不会把上游原文发回客户端，失败后可重试", async t => {
  const assistant = createAssistant({ OPENAI_API_KEY: "test-only" }, async () => new Response("private", { status: 429 }));
  const { send } = await serve(t, assistant);
  for (let i = 0; i < 2; i++) {
    const res = await send({ task: "review", brief });
    assert.equal(res.status, 502);
    const message = await res.json();
    assert.match(message, /429/);
    assert.doesNotMatch(message, /private|test-only/);
  }
});

test("Excalidraw 场景往返保留分组、旋转、文字、图片、箭头绑定及游戏语义", () => {
  const sketch = { formatVersion: 2, extra: true, items: [
    { kind: "rect", x: -80, y: 90, width: 128, height: 60, name: "港口", behavior: "长按出航", extra: 1 },
    { kind: "image", x: 180, y: 20, width: 200, height: 90, src: image },
    { kind: "arrow", from: { x: 0, y: 80 }, to: { x: 220, y: 30 } },
    { kind: "text", x: 10, y: 30, width: 180, height: 30, text: "起点" },
  ] };
  const { elements, files, originals } = importScene(sketch);
  Object.assign(elements[0], { groupIds: ["route"], angle: 0.25, x: 35 });
  elements[2].startBinding = { elementId: elements[0].id, focus: 0, gap: 1 };
  elements[0].customData.gslBehavior = "点击出航";
  const next = exportScene(sketch, elements, files, originals);
  assertSketch(next);
  assert.equal(next.extra, true);
  assert.equal(next.items[0].extra, 1);
  assert.equal(next.items[0].x, 35);
  assert.equal(next.items[0].behavior, "点击出航");
  assert.equal(next.items[1].src, image);
  const restored = importScene(JSON.parse(JSON.stringify(next)));
  assert.deepEqual(restored.elements[0].groupIds, ["route"]);
  assert.equal(restored.elements[0].angle, .25);
  assert.equal(restored.elements[2].startBinding.elementId, restored.elements[0].id);
  assert.equal(restored.files[restored.elements[1].fileId].dataURL, image);
  const text = markdown({ name: "航线", notes: brief, sketch: next, assets: [] }, false);
  assert.match(text, /点击出航/);
  assert.doesNotMatch(text, /base64|给 AI 的任务/);
});
