import type { FrameClock, Ink, MiniAPI, MiniImage, TouchHandler, WindowInfo } from "./api.ts";

/**
 * 在安全区和菜单下方等比居中游戏画面。返回的 left、top、scale 直接用于画布变换；
 * point 做相反映射，返回游戏逻辑坐标，触摸留白时返回 undefined。
 */
export function viewport(info: WindowInfo, width: number, height: number, menuBottom = 0) {
  const { windowWidth: w, windowHeight: h, safeArea: safe } = info;
  if (![w, h, width, height].every(n => Number.isFinite(n) && n > 0)) throw new Error("Invalid viewport");
  const left = Math.max(0, safe?.left ?? 0);
  const top = Math.max(0, safe?.top ?? 0, info.statusBarHeight ?? 0, menuBottom);
  const right = Math.min(w, safe?.right ?? w);
  const bottom = Math.min(h, safe?.bottom ?? h);
  const scale = Math.min((right - left) / width, (bottom - top) / height);
  // 部分设备启动时会给出空安全区。此时退回整个窗口，避免零缩放导致画面和点击失效。
  if (!(scale > 0)) return viewport({ windowWidth: w, windowHeight: h, pixelRatio: info.pixelRatio }, width, height);
  const x = (left + right - width * scale) / 2;
  const y = (top + bottom - height * scale) / 2;
  const dpr = Math.min(3, Math.max(1, info.pixelRatio || 1));
  return {
    pixelWidth: Math.round(w * dpr), pixelHeight: Math.round(h * dpr),
    left: x * dpr, top: y * dpr, scale: scale * dpr,
    point(px: number, py: number) {
      // 触摸事件使用屏幕逻辑像素，反算时不再乘设备像素比。
      const u = (px - x) / scale, v = (py - y) / scale;
      if (u >= 0 && u < width && v >= 0 && v < height) return { x: u, y: v };
    },
  };
}

export interface MiniApp {
  width: number;
  height: number;
  frame(ctx: Ink, elapsed: number): void;
  pointer(x: number, y: number): void;
  suspend(): void;
}

/**
 * 原生平台把首次创建的画布作为上屏画布，因此应在离屏绘制或加载素材前调用。
 * 隐藏时停帧，恢复时重新计算安全区。返回的清理函数负责取消帧请求和平台监听。
 */
export function attachMini(api: MiniAPI, clock: FrameClock, app: MiniApp) {
  const canvas = api.createCanvas();
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D unavailable");
  let view: ReturnType<typeof viewport>;
  let hidden = false, closed = false;
  let handle: number | undefined;
  let last: number | undefined;

  function resize() {
    if (closed) return;
    const info = api.getWindowInfo?.() ?? api.getSystemInfoSync();
    let menu = 0;
    try { menu = api.getMenuButtonBoundingClientRect?.()?.bottom ?? 0; } catch { /* Optional capsule. */ }
    view = viewport(info, app.width, app.height, menu ? menu + 4 : (info.statusBarHeight ?? 0) + 44);
    canvas.width = view.pixelWidth;
    canvas.height = view.pixelHeight;
  }

  const touch: TouchHandler = event => {
    if (closed || hidden || event.touches.length > 1) return;
    const p = event.changedTouches?.[0] ?? event.touches[0];
    if (!p) return;
    const hit = view.point(p.clientX ?? p.screenX ?? NaN, p.clientY ?? p.screenY ?? NaN);
    if (hit) app.pointer(hit.x, hit.y);
  };
  const frame = (ms: number) => {
    handle = undefined;
    if (closed || hidden) return;
    const now = Number.isFinite(ms) ? ms : Date.now();
    const dt = last === undefined ? 0 : Math.max(0, (now - last) / 1000);
    last = now;
    ctx.fillStyle = "#082e35";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(view.left, view.top);
    ctx.scale(view.scale, view.scale);
    ctx.beginPath();
    ctx.rect(0, 0, app.width, app.height);
    ctx.clip();
    try { app.frame(ctx, dt); } finally { ctx.restore(); }
    if (!closed && !hidden) handle = clock.request(frame);
  };
  function stop() {
    if (handle !== undefined) clock.cancel(handle);
    // 清掉上一次时间戳，使恢复首帧 dt 为零，防止后台时间触发连续补帧。
    handle = last = undefined;
  }
  function hide() {
    if (closed || hidden) return;
    hidden = true;
    stop();
    app.suspend();
  }
  function show() {
    if (closed || !hidden) return;
    hidden = false;
    resize();
    handle = clock.request(frame);
  }
  function dispose() {
    if (closed) return;
    closed = true;
    // 平台解绑可能抛错。先让残留回调失效，再逐一尝试解绑，不能漏掉其余监听。
    const errors: unknown[] = [];
    for (const release of [stop, () => api.offTouchStart(touch), () => api.offHide(hide),
      () => api.offShow(show), () => api.offWindowResize?.(resize)]) {
      try { release(); } catch (error) { errors.push(error); }
    }
    if (errors.length) throw new AggregateError(errors, "Mini host cleanup failed");
  }
  resize();
  try {
    api.onTouchStart(touch);
    api.onHide(hide);
    api.onShow(show);
    api.onWindowResize?.(resize);
    if (!hidden) handle = clock.request(frame);
  } catch (error) {
    try { dispose(); } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], "Mini host setup and cleanup failed");
    }
    throw error;
  }
  return dispose;
}

interface Sprite {
  image: MiniImage;
  region?: Readonly<{ x: number; y: number; width: number; height: number }>;
  opacity?: number;
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
  rotation: number;
}

/** 按传入顺序绘制。位置代表中心，region 使用原图像素；旋转、透明度只影响当前精灵。 */
export function drawSprites(ctx: Ink, sprites: readonly Sprite[]) {
  for (const s of sprites) {
    if (!s.visible) continue;
    // 普通整图无需修改绘制状态，直接绘制可减少高频的 save/restore 调用。
    if (!s.rotation && !s.region && s.opacity === undefined) {
      ctx.drawImage(s.image, s.x - s.width / 2, s.y - s.height / 2, s.width, s.height);
      continue;
    }
    ctx.save();
    try {
      ctx.globalAlpha = s.opacity ?? 1;
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rotation);
      const r = s.region;
      if (r) ctx.drawImage(s.image, r.x, r.y, r.width, r.height, -s.width / 2, -s.height / 2, s.width, s.height);
      else ctx.drawImage(s.image, -s.width / 2, -s.height / 2, s.width, s.height);
    } finally { ctx.restore(); }
  }
}
