import assert from "node:assert/strict";
import test from "node:test";
import { attachMini, viewport } from "../platforms/mini/host.ts";
import { miniAudio, miniImage, miniStorage } from "../platforms/mini/services.ts";
import { device } from "./mini-device.ts";

test("mini viewport respects safe area, capsule, letterbox and pixel ratio", () => {
  const v = viewport({
    windowWidth: 500, windowHeight: 900, pixelRatio: 4,
    safeArea: { left: 10, top: 30, right: 490, bottom: 860 },
  }, 800, 1600, 60);
  assert.equal(v.pixelWidth, 1500);
  assert.equal(v.pixelHeight, 2700);
  assert.deepEqual(v.point(250, 460), { x: 400, y: 800 });
  assert.equal(v.point(49, 400), undefined);
  assert.equal(v.point(200, 59), undefined);
  assert.equal(v.point(200, 860), undefined);
});

test("mini host maps both touch shapes, suspends exactly once and never catches up hidden time", () => {
  const d = device();
  const points: number[][] = [], times: number[] = [];
  let pauses = 0;
  const off = attachMini(d.api, d.clock, {
    width: 800, height: 1600, frame: (_, dt) => times.push(dt),
    pointer: (x, y) => points.push([x, y]), suspend: () => pauses++,
  });
  d.tap(20, 40);
  d.events.touch!({ touches: [{ screenX: 300, screenY: 144 }] });
  d.events.touch!({ touches: [{ clientX: 10, clientY: 100 }, {}] });
  d.frame(0);
  d.frame(20);
  d.events.hide!();
  d.events.hide!();
  d.tap(20, 40);
  assert.equal(d.frames.size, 0);
  d.events.show!();
  d.events.show!();
  assert.equal(d.frames.size, 1);
  d.frame(9000);
  d.info.windowWidth = 500;
  d.events.resize!();
  assert.equal(d.canvas.width, 1000);
  off();
  off();
  assert.equal(pauses, 1);
  assert.deepEqual(times, [0, 0.02, 0]);
  assert.deepEqual(points, [[20, 40], [600, 200]]);
  assert.equal(d.frames.size, 0);
  assert.deepEqual(d.events, {});
});

test("mini registration errors survive failed cleanup and other listeners still detach", () => {
  const d = device();
  const failed = Error("request");
  d.clock.request = () => { throw failed; };
  d.api.offTouchStart = () => { throw Error("unbind"); };
  assert.throws(() => attachMini(d.api, d.clock, {
    width: 800, height: 1600, frame() {}, pointer() {}, suspend() {},
  }), (error: unknown) => error instanceof AggregateError && error.errors[0] === failed);
  assert.deepEqual(Object.keys(d.events), ["touch"]);
});

test("native services handle missing saves, image failure, context reuse and cleanup", async () => {
  const d = device();
  const store = miniStorage(d.api);
  assert.equal(store.getItem("x"), null);
  store.setItem("x", "0");
  assert.equal(store.getItem("x"), "0");
  const image = d.api.createImage();
  d.api.createImage = () => image;
  const pending = miniImage(d.api, "missing.png");
  image.onerror!();
  await assert.rejects(pending, /missing.png/);
  assert.equal(image.onload, null);
  const audio = miniAudio(d.api, cue => `${cue}.wav`);
  audio.play("jump");
  audio.play("jump");
  audio.dispose();
  audio.play("jump");
  assert.deepEqual(d.effects, ["jump.wav", "stop", "jump.wav", "stop", "destroy"]);
});
