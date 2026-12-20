import assert from "node:assert/strict";
import test from "node:test";
import { clamp, distanceSquared, intersects, lerp } from "../runtime/index.ts";

test("math helpers preserve boundaries and allow interpolation", () => {
  assert.equal(clamp(-10, -1, 2), -1);
  assert.throws(() => clamp(0, 1, -1), RangeError);
  assert.equal(lerp(-10, 10, 0.25), -5);
  assert.equal(distanceSquared({ x: 1, y: 1 }, { x: 4, y: 5 }), 25);
});

test("circle and rectangle contact is symmetric, including corners", () => {
  const box = { x: 0, y: 0, width: 10, height: 10 };
  const ball = { x: 13, y: 14, radius: 5 };
  assert.ok(intersects(box, ball) && intersects(ball, box));
  assert.ok(!intersects(box, { ...ball, radius: 4 }));
  assert.ok(intersects(box, { ...box, x: 10 }));
  assert.ok(intersects(ball, { ...ball, x: 23 }));
});
