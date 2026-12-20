import type { Rect } from "game-framework-lite";
import type { createMotion, World } from "./motion.js";

type Snapshot = ReturnType<ReturnType<typeof createMotion>["snapshot"]>;

/** 背景单独绘制一次；星点和装饰不参与碰撞或消耗玩法随机数。 */
function sky(width: number, height: number, sideView: boolean) {
  const layer = document.createElement("canvas");
  layer.width = width;
  layer.height = height;
  const c = layer.getContext("2d")!;
  c.scale(width / 640, height / 360);
  const gradient = c.createLinearGradient(0, 0, 0, 360);
  gradient.addColorStop(0, "#10163b");
  gradient.addColorStop(.48, "#34367e");
  gradient.addColorStop(1, sideView ? "#cf8db8" : "#273159");
  c.fillStyle = gradient;
  c.fillRect(0, 0, 640, 360);
  for (let i = 1; i < 145; i++) {
    const x = i * 193 % 640, y = (i * i * 17 + i * 47) % 351;
    c.fillStyle = i % 4 ? "#d8dcff80" : "#fffce0";
    c.fillRect(x, y, 1.5, 1.5);
    if (i % 13 === 0) {
      c.fillRect(x - 2, y, 6, 1.4);
      c.fillRect(x, y - 2, 1.4, 6);
    }
  }
  if (!sideView) return layer;
  c.save();
  c.translate(456, 93);
  c.rotate(-.3);
  c.strokeStyle = "#ffceb2a6";
  c.lineWidth = 6;
  c.beginPath(); c.ellipse(0, 0, 94, 15, 0, 0, Math.PI * 2); c.stroke();
  const planet = c.createLinearGradient(0, -58, 0, 58);
  planet.addColorStop(0, "#ffdab6");
  planet.addColorStop(.55, "#f58baa");
  planet.addColorStop(1, "#7550ac");
  c.fillStyle = planet;
  c.beginPath(); c.arc(0, 0, 58, 0, Math.PI * 2); c.fill();
  c.fillStyle = "#fff0cf44";
  c.fillRect(-44, -37, 73, 5); c.fillRect(-12, -26, 63, 2);
  c.beginPath(); c.ellipse(0, 0, 94, 15, 0, 0, Math.PI); c.stroke();
  c.restore();
  for (let i = 0; i < 2; i++) {
    for (let x = 0; x < 640; x += 22) {
      const y = 204 + i * 42 + Math.sin(x * .026) * 17 + (x * 7 % 37);
      c.fillStyle = i ? "#262a59" : "#474584";
      c.fillRect(x, y, 23, 360 - y);
      c.fillRect(x + 5, y - 7, 11, 7);
      if (x % 110 === 0) c.fillRect(x + 9, y - 34, 2, 32);
      c.fillStyle = "#fed8ba66";
      for (let j = 0; j < 3; j++) c.fillRect(x + 4, y + 8 + j * 7, 5, 2);
    }
  }
  return layer;
}

export function createView(canvas: HTMLCanvasElement, world: World) {
  const { width, height } = world;
  const scale = Math.min(3, 2400 / Math.max(width, height));
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const c = canvas.getContext("2d")!;
  c.scale(canvas.width / width, canvas.height / height);
  const background = sky(canvas.width, canvas.height, !!world.gravity);
  function box(x: number, y: number, w: number, h: number, color: string, radius: number | number[] = 0) {
    c.fillStyle = color;
    c.beginPath(); c.roundRect(x, y, w, h, radius); c.fill();
  }
  function panel(r: Rect, danger: boolean) {
    c.save();
    c.translate(r.x, r.y);
    const { width: w, height: h } = r;
    box(0, 0, w, h, danger ? "#d53866" : "#141f45", 2);
    c.clip();
    if (danger) {
      c.fillStyle = "#ff785d";
      c.transform(1, 0, -.55, 1, 0, 0);
      for (let x = 0; x < w + h; x += 13) c.fillRect(x, 0, 6, h);
      c.fillStyle = "#ffd0bf"; c.fillRect(0, 0, w + h, 3);
    } else {
      box(0, 0, w, 9, "#337a9a");
      box(0, 0, w, 3, "#7decde");
      for (let x = 0; x < w; x += 52) {
        box(x + 2, 12, 48, h, "#25365b", 4);
        box(x + 8, 19, 12, 3, "#48658a", 1);
        box(x + 36, 19, 7, 3, "#6dcdd9", 1);
      }
    }
    c.restore();
  }
  function sprite(r: Rect, draw: () => void) {
    c.save();
    c.translate(r.x, r.y);
    c.scale(r.width / 32, r.height / 32);
    draw();
    c.restore();
  }
  return (s: Snapshot) => {
    c.drawImage(background, 0, 0, width, height);
    world.walls.forEach(r => panel(r, false));
    world.hazards.forEach(r => panel(r, true));
    sprite(world.exit, () => {
      const open = s.count === world.pickups.length;
      const color = open ? "#70ffcb" : "#babcef";
      c.shadowColor = color; c.shadowBlur = open ? 20 : 0;
      box(0, 0, 32, 32, color, [8, 8, 0, 0]);
      box(2, 2, 28, 30, "#172950", [7, 7, 0, 0]);
      if (open) {
        box(5, 4, 22, 28, "#44cbbf", [6, 6, 0, 0]);
        box(9, 6, 14, 26, "#acffe4", [5, 5, 0, 0]);
      } else {
        box(11, 10, 10, 9, color, 4); box(13, 12, 6, 5, "#172950", 3);
        box(9, 15, 14, 7, color, 2); box(15, 17, 2, 3, "#172950", 1);
      }
    });
    world.pickups.forEach((r, i) => {
      if (s.collected[i] === "1") return;
      sprite(r, () => {
        c.translate(16, 16); c.rotate(Math.PI / 4);
        c.shadowColor = "#ffba38"; c.shadowBlur = 15;
        box(-11, -11, 22, 22, "#ffae36", 2);
        box(-10, -10, 16, 16, "#fff59b", 2);
        box(-5, -5, 10, 10, "#ffcf42", 1);
      });
    });
    sprite({ ...world.player, x: s.x, y: s.y }, () => {
      if (s.vx < 0) { c.translate(32, 0); c.scale(-1, 1); }
      box(4, 23, 9, 9, "#79e9ed", 2); box(19, 23, 9, 9, "#79e9ed", 2);
      box(4, 9, 24, 19, "#377799", 5);
      box(0, 2, 32, 22, "#ecffff", 7);
      box(5, 6, 26, 13, "#10274b", 5);
      box(12, 9, 4, 7, "#74ffe7", 2); box(23, 9, 4, 7, "#74ffe7", 2);
      box(0, 12, 4, 8, "#fa914f", 2);
    });
  };
}
