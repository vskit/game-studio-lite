import type { FrameClock, Ink, MiniAPI, MiniCanvas, MiniImage, TouchHandler, WindowInfo } from "../platforms/mini/api.ts";

export function device() {
  const events: { hide?: () => void; show?: () => void; resize?: () => void; touch?: TouchHandler } = {};
  const frames = new Map<number, (ms: number) => void>();
  const store = new Map<string, string>();
  const labels: string[] = [];
  const effects: string[] = [];
  let id = 0;
  const info: WindowInfo = { windowWidth: 400, windowHeight: 844, pixelRatio: 2 };
  const ctx: Ink = {
    fillStyle: "", globalAlpha: 1, font: "", textAlign: "", textBaseline: "",
    save() {}, restore() {}, translate() {}, scale() {}, rotate() {}, beginPath() {}, rect() {}, clip() {},
    fillRect() {}, drawImage() {}, fillText(text) { labels.push(text); },
  };
  const canvas: MiniCanvas = { width: 0, height: 0, getContext: () => ctx };
  const clock: FrameClock = {
    request(callback) { frames.set(++id, callback); return id; },
    cancel(token) { frames.delete(token); },
  };
  const api: MiniAPI = {
    createCanvas: () => canvas,
    createImage() {
      const image: MiniImage = { src: "", width: 40, height: 40, onload: null, onerror: null };
      queueMicrotask(() => image.onload?.());
      return image;
    },
    createInnerAudioContext() {
      return {
        src: "", play() { effects.push(this.src); },
        stop() { effects.push("stop"); }, destroy() { effects.push("destroy"); },
      };
    },
    getSystemInfoSync: () => info,
    getStorageSync: key => store.get(key),
    setStorageSync: (key, value) => { store.set(key, value); },
    onTouchStart: fn => { events.touch = fn; },
    offTouchStart: fn => { if (events.touch === fn) delete events.touch; },
    onShow: fn => { events.show = fn; },
    offShow: fn => { if (events.show === fn) delete events.show; },
    onHide: fn => { events.hide = fn; },
    offHide: fn => { if (events.hide === fn) delete events.hide; },
    onWindowResize: fn => { events.resize = fn; },
    offWindowResize: fn => { if (events.resize === fn) delete events.resize; },
  };
  function frame(ms: number) {
    labels.length = 0;
    for (const [token, fn] of [...frames]) {
      frames.delete(token);
      fn(ms);
    }
  }
  const tap = (x: number, y: number) => events.touch?.({ touches: [{ clientX: x / 2, clientY: y / 2 + 44 }] });
  return { events, frames, store, labels, effects, info, canvas, clock, api, frame, tap };
}
