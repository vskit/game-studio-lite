import { seededRandom } from "./simulation.ts";

/** 相对发射点的初始状态。速度为像素/帧，gravity 为 Y 轴加速度，spin 为弧度/帧。 */
export interface ParticleSpec {
  x?: number;
  y?: number;
  vx: number;
  vy: number;
  gravity?: number;
  angle?: number;
  spin?: number;
}

export interface Particle {
  x: number;
  y: number;
  rotation: number;
  /** 已消耗的寿命比例，达到 1 表示过期，由场景决定是否隐藏。 */
  progress: number;
}

/**
 * 每个粒子只初始化一次，使用传入的随机函数可按种子复现。采样按初始状态直接计算，
 * 不依赖上一帧的位置。burst 同时出发，stream 将粒子均匀错开并循环播放。
 */
export function particleTrack(options: {
  count: number;
  seed: number;
  lifetime: number;
  mode: "burst" | "stream";
  initialize(index: number, random: () => number): ParticleSpec;
}) {
  const { count, seed, lifetime, mode, initialize } = options;
  if (![count, lifetime].every(n => Number.isSafeInteger(n) && n > 0)) throw new RangeError("Invalid particle track");
  const random = seededRandom(seed);
  const sources = Array.from({ length: count }, (_, i) => {
    const { x = 0, y = 0, vx, vy, gravity = 0, angle = 0, spin = 0 } = initialize(i, random);
    if (![x, y, vx, vy, gravity, angle, spin].every(Number.isFinite)) throw new RangeError("Invalid particle");
    return { x, y, vx, vy, gravity, angle, spin, offset: Math.floor(i * lifetime / count) };
  });
  const slots = sources.map(() => ({ x: 0, y: 0, rotation: 0, progress: 0 }));
  return {
    count,
    /** 每次覆盖同一数组和其中的对象；需要跨帧保存时，须复制各粒子的数值。 */
    sample(tick: number): readonly Readonly<Particle>[] {
      if (!Number.isSafeInteger(tick) || tick < 0) throw new RangeError("Invalid particle tick");
      for (let i = 0; i < count; i++) {
        const s = sources[i]!, p = slots[i]!;
        const t = mode === "stream" ? (tick % lifetime + s.offset) % lifetime : Math.min(tick, lifetime);
        p.x = s.x + s.vx * t;
        p.y = s.y + s.vy * t + s.gravity * t * t / 2;
        p.rotation = s.angle + s.spin * t;
        p.progress = t / lifetime;
      }
      return slots;
    },
  };
}
