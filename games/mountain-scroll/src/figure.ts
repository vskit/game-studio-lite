import { flightTicks, type State } from "./model.ts";

export const athlete = new Image();
athlete.src = new URL("../assets/athlete.webp", import.meta.url).href;

// 1024 × 576 透明动作表。体型沿用原瑜伽姿势，只改成墨色。
const rest = { x: 92, width: 205, footX: 190, footY: 515 };
const coil = { x: 354, width: 226, footX: 491, footY: 501 };
const leap = { x: 654, width: 346, footX: 809, footY: 487 };

export function figure(c: CanvasRenderingContext2D, time: number, s: State) {
  const inAir = s.phase === "flying" || s.phase === "missed";
  const bending = s.phase === "charging" || (s.phase === "landing" && s.age < 13);
  const pose = inAir ? leap : bending ? coil : rest;
  c.save();
  c.scale(.43, .43);
  if (inAir) {
    const t = s.phase === "missed" ? 1 : s.age / flightTicks;
    c.translate(0, -225);
    c.rotate((t - .5) * .32);
    c.translate(0, 225);
  } else if (bending) {
    const depth = s.phase === "charging" ? s.distance / 460 : 1 - s.age / 13;
    c.scale(1, 1.03 - .12 * depth);
  } else {
    c.scale(1, 1 + .006 * Math.sin(time * 2.5));
  }
  c.drawImage(athlete, pose.x, 0, pose.width, 530, pose.x - pose.footX, -pose.footY, pose.width, 530);
  c.restore();
}
