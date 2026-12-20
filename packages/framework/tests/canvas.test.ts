import assert from "node:assert/strict";
import test from "node:test";
import { attachCanvas, attachSurface } from "../platforms/web/canvas.ts";

test("Canvas host maps high-DPI input, skips hidden time and detaches listeners", t => {
  let pending: FrameRequestCallback | undefined;
  let disconnected = false;
  const doc = Object.assign(new EventTarget(), {
    hidden: false,
    defaultView: {
      devicePixelRatio: 2,
      requestAnimationFrame(callback: FrameRequestCallback) { pending = callback; return 1; },
      cancelAnimationFrame() { pending = undefined; },
    },
  });
  const canvas = Object.assign(new EventTarget(), {
    ownerDocument: doc, width: 0, height: 0,
    getBoundingClientRect: () => ({ left: 10, top: 10, width: 200, height: 320 }),
    getContext: () => ({ setTransform() {} }),
  });
  const original = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() { disconnected = true; }
  };
  t.after(() => { globalThis.ResizeObserver = original; });
  const times: number[] = [];
  const positions: number[][] = [];
  const exit = attachCanvas(canvas as unknown as HTMLCanvasElement, {
    width: 400, height: 640,
    frame: (_, dt) => times.push(dt),
    pointer: (x, y) => positions.push([x, y]),
  });
  assert.equal(canvas.width, 400);
  assert.equal(canvas.height, 640);
  const tap = () => canvas.dispatchEvent(Object.assign(new Event("pointerdown"), {
    button: 0, isPrimary: true, clientX: 110, clientY: 50,
  }));
  tap();
  pending!(1000);
  pending!(1020);
  doc.hidden = true;
  doc.dispatchEvent(new Event("visibilitychange"));
  assert.equal(typeof pending, "undefined");
  doc.hidden = false;
  doc.dispatchEvent(new Event("visibilitychange"));
  pending!(9000);
  exit();
  tap();
  assert.deepEqual(times, [0, 0.02, 0]);
  assert.deepEqual(positions, [[200, 80]]);
  assert.equal(typeof pending, "undefined");
  assert.ok(disconnected);
});

test("a failed initial resize disconnects the observer; late callbacks after detach are inert", t => {
  const original = globalThis.ResizeObserver;
  t.after(() => { globalThis.ResizeObserver = original; });
  let resize!: () => void, frame!: FrameRequestCallback;
  let disconnected = 0, draws = 0;
  globalThis.ResizeObserver = class {
    constructor(callback: ResizeObserverCallback) { resize = () => callback([], this); }
    observe() {}
    unobserve() {}
    disconnect() { disconnected++; }
  };
  const doc = Object.assign(new EventTarget(), {
    hidden: true,
    defaultView: {
      requestAnimationFrame(fn: FrameRequestCallback) { frame = fn; return 1; },
      cancelAnimationFrame() {},
    },
  });
  const canvas = Object.assign(new EventTarget(), {
    ownerDocument: doc, getBoundingClientRect: () => ({ width: 80, height: 80 }),
  }) as unknown as HTMLElement;
  const host = { width: 80, height: 80, frame() { draws++; }, resize() { draws++; } };
  assert.throws(() => attachSurface(canvas, { ...host, resize() { throw Error("resize"); } }), /resize/);
  assert.equal(disconnected, 1);
  const detach = attachSurface(canvas, host);
  assert.equal(typeof frame, "undefined");
  doc.hidden = false;
  doc.dispatchEvent(new Event("visibilitychange"));
  detach();
  detach();
  frame(42);
  resize();
  assert.equal(disconnected, 2);
  assert.equal(draws, 1);
});
