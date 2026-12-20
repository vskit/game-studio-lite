import { clamp, type Rect } from "game-framework-lite";

export interface World {
  width: number;
  height: number;
  player: Rect;
  speed: number;
  gravity: number;
  jump: number;
  walls: Rect[];
  hazards: Rect[];
  pickups: Rect[];
  exit: Rect;
}

export interface MotionGame {
  title: string;
  goal: string;
  controls: string;
  world: World;
}

export function commands(world: World) {
  return ["left", "right", "stopX", ...(world.gravity ? ["jump"] : ["up", "down", "stopY"])];
}

// 相邻矩形可以贴边行走，只有内部相交才触发事件。
export function overlaps(a: Rect, b: Rect) {
  return a.x < b.x + b.width && b.x < a.x + a.width &&
    a.y < b.y + b.height && b.y < a.y + a.height;
}

export function createMotion(world: World) {
  const body = { ...world.player };
  const collected = new Set<number>();
  let vx = 0, vy = 0;
  let state: "playing" | "won" | "lost" = "playing";

  // 对每个轴求到最近障碍面的可用位移，速度大于墙厚时也不会穿透。
  function travel(axis: "x" | "y", amount: number) {
    if (!amount) return 0;
    const cross = axis === "x" ? "y" : "x";
    const size = axis === "x" ? "width" : "height";
    const span = axis === "x" ? "height" : "width";
    let delta = clamp(amount, -body[axis], world[size] - body[size] - body[axis]);
    for (const wall of world.walls) {
      if (body[cross] >= wall[cross] + wall[span] || wall[cross] >= body[cross] + body[span]) continue;
      const ahead = wall[axis] - body[axis] - body[size];
      const behind = wall[axis] + wall[size] - body[axis];
      if (delta > 0 && ahead >= 0) delta = Math.min(delta, ahead);
      if (delta < 0 && behind <= 0) delta = Math.max(delta, behind);
    }
    return delta;
  }

  const onFloor = () => world.gravity > 0 && travel("y", 1) === 0;
  let grounded = onFloor();
  function advance(inputs: readonly string[]) {
    if (state !== "playing") return;
    for (const input of inputs) {
      switch (input) {
        case "left": vx = -world.speed; break;
        case "right": vx = world.speed; break;
        case "stopX": vx = 0; break;
        case "up": vy = -world.speed; break;
        case "down": vy = world.speed; break;
        case "stopY": vy = 0; break;
        case "jump": if (grounded) vy = -world.jump; break;
      }
    }
    const dx = travel("x", vx);
    const horizontal = { ...body, x: body.x + Math.min(0, dx), width: body.width + Math.abs(dx) };
    body.x += dx;
    vy += world.gravity;
    const dy = travel("y", vy);
    const vertical = { ...body, y: body.y + Math.min(0, dy), height: body.height + Math.abs(dy) };
    body.y += dy;
    grounded = onFloor();
    if (world.gravity && (dy !== vy || grounded)) vy = 0;

    const hit = (rect: Rect) => overlaps(horizontal, rect) || overlaps(vertical, rect);
    if (world.hazards.some(hit)) {
      state = "lost";
      return;
    }
    world.pickups.forEach((pickup, i) => { if (hit(pickup)) collected.add(i); });
    if (collected.size === world.pickups.length && hit(world.exit)) state = "won";
  }
  return {
    advance,
    snapshot() {
      return {
        state, x: body.x, y: body.y, vx, vy, grounded, count: collected.size,
        collected: world.pickups.map((_, i) => collected.has(i) ? "1" : "0").join(""),
      };
    },
  };
}
