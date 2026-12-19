import { seededRandom } from "game-framework-lite";
import { BASE, HEIGHT, HZ, WIDTH, type Climb } from "./model.ts";

const glint = new Path2D("M0-12Q2-2 10 0Q2 2 0 12Q-2 2-10 0Q-2-2 0-12Z");
const random = seededRandom(17);
const lights = Array.from({ length: 48 }, () => ({
  x: random() * WIDTH, y: random() * HEIGHT, size: random() * .36 + .11,
}));

async function image(url: string) {
  const sprite = new Image();
  sprite.src = url;
  await sprite.decode();
  return sprite;
}

export async function loadScene() {
  const [hero, island] = await Promise.all([
    image(new URL("../assets/sprout.svg", import.meta.url).href),
    image(new URL("../assets/platforms/island.svg", import.meta.url).href),
  ]);

  return function draw(ctx: CanvasRenderingContext2D, state: Climb, introTime?: number) {
    const t = introTime ?? state.tick / HZ;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);

    function spark(x: number, y: number, scale: number, gold = false) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      if (gold) {
        ctx.strokeStyle = "#c16a24";
        ctx.lineWidth = 5;
        ctx.lineJoin = "round";
        ctx.stroke(glint);
        ctx.strokeStyle = "#fffea3";
        ctx.lineWidth = 2.6;
        ctx.stroke(glint);
      }
      ctx.fillStyle = gold ? "#ffba20" : "#fffdd5";
      ctx.fill(glint);
      ctx.restore();
    }

    for (const dot of lights) {
      const y = (dot.y + HEIGHT - (t * 9) % HEIGHT + state.camera * .4) % HEIGHT;
      spark(dot.x + 8 * Math.sin(t + dot.y), y, dot.size * (.75 + .45 * Math.sin(t * 2 + dot.x)));
    }

    if (introTime !== undefined) {
      const y = 397 + Math.sin(t * 1.7) * 4;
      ctx.drawImage(island, 84, y - 22, 232, 125);
      ctx.fillStyle = "#1469535e";
      ctx.beginPath();
      ctx.ellipse(200, y + 5, 41, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.drawImage(hero, 113, y - 171 - Math.sin(t * 3) * 6, 174, 174);
      spark(95, y - 76, .83);
      spark(111, y - 101, .43);
      spark(292, y - 113, 1);
      spark(309, y - 83, .42);
      return;
    }

    const floor = BASE + state.camera;
    const age = state.tick - state.launch;
    for (const [i, pad] of state.islands.entries()) {
      const y = floor - pad.y;
      if (y < -65 || y > HEIGHT + 10) continue;
      if (i === 0 && age > 0) {
        if (age >= 16) continue;
        ctx.save();
        ctx.globalAlpha = 1 - age / 16;
        for (let j = 0; j < 8; j++) {
          spark(pad.x + (j - 3.5) * (10 + age * .55), y + Math.sin(j * 4) * age, .65);
        }
        ctx.restore();
        continue;
      }
      ctx.drawImage(island, pad.x - 56, y - 11, 112, 60);
      if (i > 0) spark(pad.x, y - 22 + 3 * Math.sin(t * 4 + pad.id), .97, true);
    }

    // 跨屏时在对侧同时画出另一半，逻辑坐标本身仍只保留一份。
    for (const x of [state.x, state.x - WIDTH, state.x + WIDTH]) {
      if (x < -28 || x > WIDTH + 28) continue;
      ctx.save();
      ctx.translate(x, floor - state.y);
      ctx.rotate(state.direction * .11);
      ctx.scale(state.direction < 0 ? -1 : 1, 1);
      ctx.drawImage(hero, -26, -49, 52, 52);
      ctx.restore();
    }
  };
}
