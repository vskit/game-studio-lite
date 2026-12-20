import assert from "node:assert/strict";
import test from "node:test";
import { createCanvas } from "@napi-rs/canvas";
import { defineAtlas } from "../runtime/index.ts";
import { backend } from "../renderers/canvas-view.ts";
import { cleanup } from "../renderers/cleanup.ts";
import { textureCache } from "../renderers/regions.ts";
import { drawSprites } from "../platforms/mini/host.ts";
import type { Ink, MiniImage } from "../platforms/mini/api.ts";

const { frames } = defineAtlas(16, 8, { red: [0, 0, 8, 8], blue: [8, 0, 8, 8] });

test("renderer rollback preserves the upload error, tolerates reentry and removes the surface last", () => {
  const freed: string[] = [];
  const failed = Error("upload");
  const renderer = cleanup([
    () => { freed.push("node"); renderer.dispose(); },
    () => { throw Error("texture"); },
    () => freed.push("surface"),
  ]);
  assert.throws(() => renderer.rollback(failed), (error: unknown) =>
    error instanceof AggregateError && error.errors[0] === failed && error.errors[1] instanceof AggregateError);
  renderer.dispose();
  assert.deepEqual(freed, ["node", "surface"]);
});

test("GPU views share a sheet, keep distinct image identities and release before the root", () => {
  let uploads = 0;
  const released: string[] = [];
  const cache = textureCache(() => `root${++uploads}`, (root, r) => `${root}:${r.x}`,
    (texture, owns) => released.push(`${texture}/${owns}`));
  const a = {} as HTMLCanvasElement, b = {} as HTMLCanvasElement;
  assert.equal(cache.get(a, frames.red), cache.get(a, frames.red));
  assert.notEqual(cache.get(a, frames.blue), cache.get(b, frames.blue));
  assert.equal(uploads, 2);
  cache.dispose();
  cache.dispose();
  assert.deepEqual(released, ["root1:0/false", "root1:8/false", "root1/true", "root2:8/false", "root2/true"]);
});

test("one failing GPU release does not strand other textures or allow a second release", () => {
  const freed: string[] = [];
  const cache = textureCache(() => "root", (_, r) => String(r.x), texture => {
    freed.push(texture);
    if (texture === "0") throw Error("lost context");
  });
  const image = {} as HTMLCanvasElement;
  cache.get(image, frames.red);
  cache.get(image, frames.blue);
  cache.get({} as HTMLCanvasElement);
  assert.throws(() => cache.dispose(), AggregateError);
  cache.dispose();
  assert.deepEqual(freed, ["0", "8", "root", "root"]);
  assert.throws(() => cache.get(image), /disposed/);
});

test("web and mini Canvas crop the same frame, honor opacity and leave the context clean", async () => {
  const sheet = createCanvas(16, 8);
  const paint = sheet.getContext("2d");
  paint.fillStyle = "red";
  paint.fillRect(0, 0, 8, 8);
  paint.fillStyle = "blue";
  paint.fillRect(8, 0, 8, 8);
  const canvas = createCanvas(8, 8);
  const root = { ownerDocument: { createElement: () => canvas }, append() {} } as unknown as HTMLElement;
  const sprite = { image: sheet as unknown as HTMLCanvasElement, x: 4, y: 4, width: 8, height: 8,
    visible: true, rotation: 0, opacity: 0.5, region: frames.red };
  const renderer = await backend.mount(root, { width: 8, height: 8, sprites: [sprite] });
  const ctx = canvas.getContext("2d");
  renderer.present();
  assert.equal(ctx.getImageData(4, 4, 1, 1).data[0], 255);
  sprite.region = frames.blue;
  renderer.present();
  const web = ctx.getImageData(4, 4, 1, 1).data;
  assert.equal(web[2], 255);
  assert.ok(Math.abs(web[3]! - 128) <= 1);
  ctx.clearRect(0, 0, 8, 8);
  drawSprites(ctx as unknown as Ink, [{ ...sprite, image: sheet as unknown as MiniImage }]);
  assert.deepEqual(ctx.getImageData(4, 4, 1, 1).data, web);
  assert.equal(ctx.globalAlpha, 1);
  ctx.drawImage = () => { throw Error("draw"); };
  assert.throws(() => renderer.present(), /draw/);
  assert.equal(ctx.globalAlpha, 1);
  assert.throws(() => drawSprites(ctx as unknown as Ink, [{ ...sprite, image: sheet as unknown as MiniImage }]), /draw/);
  assert.equal(ctx.globalAlpha, 1);
});
