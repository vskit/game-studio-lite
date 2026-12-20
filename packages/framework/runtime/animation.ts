import type { Rect } from "./math.ts";

export type Region = Readonly<Rect>;

/**
 * 用源图像素定义具名区域，格式为 [左边距, 上边距, 宽, 高]。这里只校验布局，不加载图片。
 * 返回的区域对象已冻结，可直接用作 GPU 子纹理的缓存键，不要逐帧重新创建。
 */
export function defineAtlas<K extends string>(width: number, height: number,
  layout: Record<K, readonly [number, number, number, number]>) {
  if (![width, height].every(n => Number.isSafeInteger(n) && n > 0)) throw new RangeError("Invalid atlas size");
  const frames = Object.create(null) as Record<K, Region>;
  for (const key of Object.keys(layout) as K[]) {
    const rect = layout[key];
    if (!Array.isArray(rect) || rect.length !== 4 || !rect.every(Number.isSafeInteger)) {
      throw new TypeError(`Invalid atlas frame: ${key}`);
    }
    const [x, y, w, h] = rect;
    if (x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > width || y + h > height) {
      throw new RangeError(`Out of bounds atlas frame: ${key}`);
    }
    frames[key] = Object.freeze({ x, y, width: w, height: h });
  }
  return Object.freeze({ width, height, frames: Object.freeze(frames) });
}

/**
 * at(tick) 按从动画起点经过的逻辑帧数直接取样，支持跳帧和倒退。
 * 每张图停留 ticksPerFrame 帧。once 停在最后一张；pingpong 往返时不重复端点。
 */
export function frameClip<T>(frames: readonly T[], ticksPerFrame: number, mode: "once" | "loop" | "pingpong" = "loop") {
  if (!frames.length || !Number.isSafeInteger(ticksPerFrame) || ticksPerFrame < 1) {
    throw new RangeError("Invalid animation clip");
  }
  const sequence = frames.slice();
  if (mode === "pingpong") sequence.push(...frames.slice(1, -1).reverse());
  const duration = sequence.length * ticksPerFrame;
  return {
    duration,
    at(tick: number): T {
      if (!Number.isSafeInteger(tick) || tick < 0) throw new RangeError("Invalid animation tick");
      const t = mode === "once" ? Math.min(tick, duration - 1) : tick % duration;
      return sequence[Math.floor(t / ticksPerFrame)]!;
    },
  };
}
