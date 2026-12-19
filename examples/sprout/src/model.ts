import { clamp, seededRandom } from "game-framework-lite";

// 与 game-framework-lite 的 examples/sprout 保持相同的坐标、随机序列与判定。
export const WIDTH = 400, HEIGHT = 680, BASE = 520, HZ = 60;
export const SLOTS = 10;
export type Direction = -1 | 0 | 1;
export interface Island { id: number; x: number; y: number }

export function createClimb(seed: number) {
  const random = seededRandom(seed);
  const islands: Island[] = [{ id: 0, x: WIDTH / 2, y: 0 }];
  const state = {
    tick: 0, x: WIDTH / 2, y: 0, vy: 11.25, direction: 0 as Direction,
    camera: 0, peak: 0, landed: 0, stars: 0, launch: 0, over: false, islands,
  };

  function extend() {
    const last = islands.at(-1)!;
    const id = last.id + 1;
    const delta = 84 + Math.floor(random() * Math.min(73, 25 + id * 2));
    const sign = random() < 0.5 ? 1 : -1;
    const candidate = last.x + sign * delta;
    const x = candidate < 56 || candidate > WIDTH - 56 ? last.x - sign * delta : candidate;
    islands.push({
      id, x: id === 1 ? 308 : id === 2 ? 184 : clamp(x, 56, WIDTH - 56),
      y: last.y + (id <= 2 ? 92 : 88 + Math.floor(random() * 26)),
    });
  }
  while (islands.length < SLOTS) extend();

  function step(inputs: readonly Direction[]) {
    if (state.over) return;
    for (const input of inputs) state.direction = input;
    state.tick++;
    state.x = (state.x + state.direction * 5 + WIDTH) % WIDTH;
    const previous = state.y;
    state.vy -= 0.375;
    state.y += state.vy;
    state.peak = Math.max(state.peak, state.y);
    state.camera = Math.max(0, state.peak - 205);

    // y 为向上的脚底高度。一跳低于两层间距，只检测下降时穿过的下一座岛。
    const next = islands[1]!;
    const offset = Math.abs(state.x - next.x);
    if (previous >= next.y && state.y <= next.y && state.vy < 0 && offset <= 51) {
      state.y = next.y;
      state.vy = 11.25;
      state.landed++;
      if (offset <= 20) state.stars++;
      state.launch = state.tick;
      islands.shift();
      extend();
    }
    if (BASE + state.camera - state.y > HEIGHT + 54) state.over = true;
  }
  return { state, step };
}

export type Climb = ReturnType<typeof createClimb>["state"];
export function result(state: Climb) {
  return {
    ticks: state.tick, height: Math.floor(state.peak / 10), islands: state.landed,
    stars: state.stars, over: state.over, x: state.x,
  };
}
