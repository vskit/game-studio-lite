import { flightTicks, type State } from "./model.ts";

const ink = "#141c1e";

function paint(c: CanvasRenderingContext2D, color: string, path: string) {
  c.fillStyle = color;
  c.fill(new Path2D(path));
}

function limb(c: CanvasRenderingContext2D, width: number, path: string) {
  c.strokeStyle = ink;
  c.lineWidth = width;
  c.lineCap = "round";
  c.lineJoin = "round";
  c.stroke(new Path2D(path));
}

function ribbon(c: CanvasRenderingContext2D, time: number, x: number, y: number) {
  const flutter = Math.sin(time * 4.2) * 5;
  paint(c, "#b43322", `M${x} ${y}c-18-6-34 8-54 ${4 + flutter}c20 8 32-10 54-2Z`);
}

function hair(c: CanvasRenderingContext2D, x: number, y: number) {
  paint(c, ink, `M${x} ${y + 6}c-10 8-16 20-14 32c8-10 16-14 24-12c-2-8-4-14-10-20Z`);
}

export function figure(c: CanvasRenderingContext2D, time: number, s: State) {
  const inAir = s.phase === "flying" || s.phase === "missed";
  const bending = s.phase === "charging" || (s.phase === "landing" && s.age < 13);
  const depth = s.phase === "charging" ? Math.min(1, s.distance / 460) : s.phase === "landing" ? 1 - s.age / 13 : 0;
  c.save();
  c.scale(1.22, 1.22);
  if (inAir) {
    const t = s.phase === "missed" ? 1 : s.age / flightTicks;
    c.translate(0, -86);
    c.rotate((t - .5) * .24);
    c.translate(0, 86);
    limb(c, 9, "M-4 -28 L-28 -8 L-46 10");
    limb(c, 9, "M6 -26 L22 -8 L18 18");
    limb(c, 7, "M2 -62 L28 -78");
    limb(c, 7, "M-2 -60 L-28 -48");
    paint(c, ink, "M-10 -70c0-8 8-14 16-12c8 2 12 10 10 18l-4 28c-2 8-12 12-20 8c-6-4-8-12-6-20Z");
    c.beginPath();
    c.ellipse(4, -86, 10, 12, .18, 0, Math.PI * 2);
    c.fillStyle = ink;
    c.fill();
    hair(c, -4, -92);
    ribbon(c, time, -6, -90);
  } else if (bending) {
    const k = 14 + 16 * depth;
    limb(c, 10, `M-6 ${-34} L${-10} ${-16} L-8 0`);
    limb(c, 10, `M8 ${-34} L${18} ${-18} L16 0`);
    limb(c, 7, `M4 ${-58 + k * .2} L28 ${-46}`);
    limb(c, 7, `M-4 ${-56 + k * .2} L-26 ${-42}`);
    paint(c, ink, `M-12 ${-68 + k * .25}c2-10 12-16 22-12c8 4 10 14 6 22l-6 22c-2 8-12 10-18 6c-6-4-8-12-6-20Z`);
    c.beginPath();
    c.ellipse(4, -82 + k * .28, 10, 12, .2, 0, Math.PI * 2);
    c.fillStyle = ink;
    c.fill();
    hair(c, -4, -88 + k * .28);
    ribbon(c, time, -6, -86 + k * .28);
  } else {
    limb(c, 10, "M-4 -46 L-8 -22 L-6 0");
    limb(c, 10, "M8 -46 L12 -22 L14 0");
    limb(c, 7, "M6 -78 L22 -62");
    limb(c, 7, "M-4 -78 L-20 -64");
    paint(c, ink, "M-12 -86c2-10 12-16 22-12c8 4 10 14 6 22l-4 28c-2 8-12 12-20 8c-6-4-8-12-6-20Z");
    c.beginPath();
    c.ellipse(3, -102, 10, 12, .1, 0, Math.PI * 2);
    c.fillStyle = ink;
    c.fill();
    hair(c, -5, -108);
    ribbon(c, time, -7, -106);
  }
  c.restore();
}
