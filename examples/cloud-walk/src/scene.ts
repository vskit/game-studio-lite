import { seededRandom } from "game-framework-lite";
import { platforms, stars, width, height, type GameState } from "./model.ts";

type Context = CanvasRenderingContext2D;
const random = seededRandom(27);
const lights = Array.from({ length: 87 }, () => ({
  x: random() * width, y: random() * 195, size: random() * 1.5 + 0.5,
}));
const star = new Path2D("M0-21 6-7 21-6 10 5 13 20 0 13-13 20-10 5-21-6-6-7Z");
const sparkle = new Path2D("M0-7Q1 0 5 0Q1 0 0 7Q-1 0-5 0Q-1 0 0-7");
const body = new Path2D("M-22-26Q-24-42-10-49Q-15-57-18-57Q-8-59-4-53Q-3-58 3-60L2-52C26-53 26-35 24-23Q27-5 4-5Q-23-3-22-26Z");
const wing = new Path2D("M-9-24Q-19-25-28-17Q-18-6-8-15");

function fill(ctx: Context, path: Path2D, color: string, stroke?: string) {
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.stroke(path);
  }
  ctx.fillStyle = color;
  ctx.fill(path);
}

function oval(ctx: Context, x: number, y: number, w: number, h: number, color: string) {
  ctx.beginPath();
  ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function drawBird(ctx: Context, game: GameState, t: number) {
  const bob = game.grounded ? Math.sin(t * (game.direction ? 19 : 4)) * 1.5 : 0;
  ctx.save();
  ctx.translate(game.x, game.y);
  ctx.scale(game.facing, 1);
  if (game.grounded) oval(ctx, 0, 1, 25, 5, "#4b60964d");
  oval(ctx, -9, -4, 7, 4, "#ff9a38");
  oval(ctx, 10, -4, 7, 4, "#ff9a38");
  ctx.translate(0, bob);
  ctx.rotate(game.grounded ? 0 : game.vy * 0.014);
  ctx.lineWidth = 5;
  fill(ctx, body, "#fffdf3", "#203058");
  oval(ctx, 13, -37, 3.4, 4.5, "#1a244d");
  oval(ctx, 14, -39, 1.2, 1.2, "white");
  oval(ctx, 5, -31, 5, 2.5, "#ffad97");
  fill(ctx, new Path2D("M23-36 32-32 23-29Z"), "#ffaf37", "#203058");
  ctx.save();
  ctx.rotate(Math.sin(t * 9) * 0.08);
  fill(ctx, new Path2D("M-14-27Q-33-38-46-27L-34-26-39-18Q-27-27-16-19Z"), "#f4534a");
  ctx.restore();
  fill(ctx, new Path2D("M-23-30Q-3-23 22-29L23-21Q0-15-23-22Z"), "#fa5446");
  ctx.lineWidth = 4;
  if (!game.grounded) ctx.rotate(0.5 + Math.sin(t * 21) * 0.35);
  fill(ctx, wing, "#d8eafa", "#29385f");
  ctx.restore();
}

function drawFlag(ctx: Context, t: number) {
  const goal = platforms.at(-1)!;
  ctx.save();
  ctx.translate(goal.x, goal.y);
  ctx.fillStyle = "#29385c";
  ctx.fillRect(-3, -96, 6, 97);
  oval(ctx, 0, -96, 6, 6, "#ffd56e");
  ctx.scale(1 + Math.sin(t * 4) * 0.05, 1);
  ctx.lineWidth = 4;
  fill(ctx, new Path2D("M2-87Q22-96 55-81L43-67 54-51Q22-64 2-54Z"), "#f45052", "#90394e");
  ctx.translate(23, -72);
  ctx.scale(0.46, 0.46);
  fill(ctx, star, "#fff3c3");
  ctx.restore();
}

export function draw(ctx: Context, game: GameState, cloud: HTMLImageElement, t: number) {
  ctx.clearRect(0, 0, width, height);
  ctx.lineJoin = "round";
  for (const [index, light] of lights.entries()) {
    ctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 1.5 + index);
    if (index % 8 === 0) {
      ctx.save();
      ctx.translate(light.x, light.y);
      fill(ctx, sparkle, "#fff9cb");
      ctx.restore();
    } else oval(ctx, light.x, light.y, light.size, light.size, "#fffce8");
  }
  ctx.globalAlpha = 1;
  drawFlag(ctx, t);
  for (const { x, y } of platforms) {
    if (cloud.naturalWidth) ctx.drawImage(cloud, x - 80, y - 8, 160, 60);
    else oval(ctx, x, y + 18, 70, 18, "#fff");
  }
  stars.forEach(({ x, y }, index) => {
    if (game.collected[index]) return;
    ctx.save();
    ctx.translate(x, y + Math.sin(t * 3 + index) * 4);
    ctx.shadowColor = "#ffe57b";
    ctx.shadowBlur = 14;
    ctx.lineWidth = 7;
    fill(ctx, star, "#ffce38", "#b76124");
    ctx.shadowBlur = 0;
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#fff6ad";
    ctx.stroke(star);
    ctx.translate(-20, -17);
    fill(ctx, sparkle, "#fffcea");
    ctx.restore();
  });
  drawBird(ctx, game, t);
}
