import { intersects } from "game-framework-lite";

export const width = 1000;
export const height = 520;
const start = { x: 100, y: 370 };
export const platforms = [
  start,
  { x: 300, y: 315 },
  { x: 500, y: 365 },
  { x: 700, y: 290 },
  { x: 900, y: 340 },
] as const;
export const stars = platforms.slice(1, -1).map(({ x, y }) => ({ x, y: y - 62, radius: 18 }));

export type Command = "left" | "right" | "stop" | "jump";

export function newGame() {
  return {
    ...start, vy: 0,
    direction: 0, facing: 1, grounded: true,
    collected: stars.map(() => false),
    status: "playing" as "playing" | "won" | "lost",
  };
}

export type GameState = ReturnType<typeof newGame>;

/** 一次调用只推进一个 60 Hz 逻辑帧。坐标取脚底中心，向下为正。 */
export function step(game: GameState, inputs: readonly Command[]) {
  if (game.status !== "playing") return;
  for (const input of inputs) {
    if (input === "jump") {
      if (game.grounded) {
        game.vy = -12.5;
        game.grounded = false;
      }
    } else {
      game.direction = input === "left" ? -1 : input === "right" ? 1 : 0;
      if (game.direction) game.facing = game.direction;
    }
  }

  const previousY = game.y;
  game.x = Math.max(24, Math.min(width - 24, game.x + game.direction * 4));
  game.vy += 0.5;
  game.y += game.vy;
  game.grounded = false;
  for (const cloud of platforms) {
    // 仅从上向下穿过云面时落地，起跳时可从下方穿过。
    if (previousY <= cloud.y && game.y >= cloud.y && Math.abs(game.x - cloud.x) <= 70) {
      game.y = cloud.y;
      game.vy = 0;
      game.grounded = true;
      if (cloud === platforms.at(-1)) game.status = "won";
      break;
    }
  }
  const player = { x: game.x - 22, y: game.y - 48, width: 44, height: 48 };
  stars.forEach((star, index) => {
    if (intersects(player, star)) game.collected[index] = true;
  });
  if (game.y > height + 52) game.status = "lost";
}
