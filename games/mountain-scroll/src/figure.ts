import { dot } from "./landscape.ts";

// 以髋为局部原点，脚尖为世界坐标锚点。发尾和红绫只跟表现时钟走。
export function figure(c: CanvasRenderingContext2D, time: number, crouch: number, airborne: boolean) {
  const ink = "#14252b", jade = "#28494b", skin = "#e4aa83", light = "#ffdbb3";
  function paint(color: string, path: string) {
    c.fillStyle = color;
    c.fill(new Path2D(path));
  }
  c.save();
  c.translate(0, airborne ? -60 : -84 + 30 * crouch);
  if (airborne) {
    paint(skin,"M-68 27l-8 9 -13 2q-2 -1 0 -3l10 -6 3 -9Z M33 42l3 13 10 6q2 3 -4 2l-14 -4 -3 -14Z");
    paint(ink,"M1 -12Q-18 -10 -44 12L-75 19L-71 30Q-43 28 -32 22L10 8Z");
    paint(jade,"M-9 -6Q-6 19 33 -5L24 46L34 48Q38 33 48 -5Q51 -23 33 -20L8 -15Z");
    paint("#508181","M8 -10L33 -19Q44 -22 47 -14L40 -16L10 -5Z");
  } else {
    const k = 24 * crouch, foot = 84 - 30 * crouch;
    paint(skin,`M-7 ${foot-15}l-2 13q4 4 21 1l-1 -3 -9 -4 2 -9Z`);
    paint(ink,`M-11 -7Q-18 4 ${k-6} ${foot*.5}Q${k-8} ${foot*.66} -8 ${foot-11}L3 ${foot-10}Q${k+10} ${foot*.59} ${k+7} ${foot*.48}L11 -4Z`);
    paint("#3b6161",`M3 8L${k+5} ${foot*.48}L1 ${foot-17}L${k} ${foot*.5}Z`);
    c.save();
    c.rotate(crouch * 1.29 + Math.sin(time*1.9)*.025);
    paint(skin,"M7 16L1 24Q0 28 8 37L10 38L10 27L16 20Z");
    paint(jade,"M-11 -8Q-13 13 10 6L27 -3Q15 4 6 18L14 24Q32 10 41 -7Q46 -21 29 -18L8 -14Z");
    paint("#4c7371","M1 -12L33 -18Q39 -19 41 -14L33 -15L6 -8Z");
    paint(ink,"M9 5L30 -6Q25 4 16 10L26 -2Z");
    c.restore();
  }
  c.rotate(.46 * crouch + (airborne ? .48 : .04 + Math.sin(time*2)*.025));
  c.save();
  c.translate(4,-46);
  c.rotate(crouch * 2.6 - (airborne ? 1.15 : .42));
  paint(skin,"M-1 -5Q14 -7 29 -3L54 -6L65 -11L60 -5L69 -5L55 -1L28 3L0 6Z");
  paint(light,"M7 -5L29 -3L54 -6L32 -1Z");
  paint("#af3822","M48 -6L50 -6L51 0L49 0Z");
  c.restore();
  paint(skin,"M-9 -34L-10 -9L11 -9L10 -32Z");
  paint(light,"M2 -27L9 -26L10 -13L0 -15Z");
  paint(ink,"M-11 -17Q-3 -14 10 -17L13 -8Q2 -4 -13 -7Z");
  paint("#b03724","M-12 -16L11 -17L11 -14L-12 -11Z");
  paint(skin,"M-6 -68L-5 -54L-12 -48L8 -39L10 -52L5 -54L6 -65Z");
  paint("#f9f4e2","M-6 -55Q3 -52 10 -50L16 -39Q18 -34 13 -30L10 -22Q1 -20 -10 -25L-13 -44Z");
  paint("#99b4ad","M-6 -54Q-12 -38 12 -29L10 -22L-10 -25L-13 -44Z");
  paint("#496565","M-11 -28L11 -25L11 -22L-10 -24Z");
  c.save();
  c.translate(-7,-47);
  c.rotate(-.29 - crouch*.57 - (airborne ? .04 : 0));
  paint(skin,"M2 -5Q-16 -7 -29 -2L-49 -4L-60 -8L-56 -4L-68 -4Q-61 0 -50 1L-28 5Q-9 3 2 5Z");
  paint(light,"M-6 -5L-29 -2L-52 -4L-28 0L-9 -1Z");
  paint("#f8efe0","M4 -5Q-5 -12 -15 -5L-12 5L2 6Z");
  c.restore();
  c.save();
  c.translate(1,-68);
  c.rotate(-.24*crouch);
  const flutter = Math.sin(time*4)*5;
  paint(ink,`M-6 -4Q-16 -24 -31 -9Q-47 ${13+flutter} -63 ${6+flutter}Q-44 ${25+flutter} -27 3Q-21 -5 -12 0Z`);
  paint(ink,`M-19 -8Q-35 ${18+flutter} -72 ${13+flutter}Q-42 ${22+flutter} -19 -4Z`);
  paint("#b52719",`M-16 -10C-42 -28 -53 ${4+flutter} -92 ${-3+flutter}C-52 ${14+flutter} -43 -17 -15 -6Z`);
  paint("#d34225",`M-14 -9C-32 -4 -35 ${29+flutter} -67 ${26+flutter}Q-39 ${35+flutter} -14 -5Z`);
  paint(light,"M-4 -9Q9 -13 10 -2L13 3L10 4L8 11Q6 13 0 9L-7 4Z");
  paint(ink,"M-6 11Q-17 2 -11 -9Q-3 -19 8 -11L12 -4Q4 -7 0 -3L-2 2L-1 7L-5 2Z");
  paint(ink,"M-5 -7Q4 -12 9 -4L8 -7Q4 -15 -5 -7M5 0L10 -1L6 1Z");
  paint("#b43c24","M7 6L11 5L9 7Z");
  c.fillStyle = ink;
  dot(c,-14,-9,6);
  paint("#c83722","M-16 -4L-12 -15L-9 -13L-13 -3Z");
  c.fillStyle="#f8c66f";
  dot(c,-3,4,1.6);
  c.restore();
  c.restore();
}
