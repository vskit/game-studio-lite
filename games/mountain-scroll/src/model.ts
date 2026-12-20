import { route } from "./route.ts";

export const flightTicks = 42;
export const rise = 61;
export const landingTicks = 36;
export const last = route.length - 1;
export const peaks = route.map((p, i) => ({
  ...p, x: route.slice(0, i + 1).reduce((x, step) => x + step.gap, 0), y: -i * rise,
}));

export type Command = "press" | "release" | "cancel";
type Phase = "ready" | "charging" | "flying" | "missed" | "landing" | "won";
export interface State {
  index: number;
  phase: Phase;
  age: number;
  distance: number;
  misses: number;
}
export function start(): State {
  return { index: 0, phase: "ready", age: 0, distance: 0, misses: 0 };
}

// 一秒到满，继续按住会反向收力。预览与真实落点使用同一个函数。
export const reach = (ticks: number) => 100 + 6 * (60 - Math.abs(ticks % 120 - 60));
export function arc(distance: number, t: number) {
  return { x: distance * t, y: -rise * t - (390 + distance * .58) * t * (1 - t) };
}
export function missBy(state: State) {
  return state.distance - peaks[state.index + 1]!.gap;
}

export function step(s: State, commands: readonly Command[] = []) {
  for (const command of commands) {
    if (command === "press" && s.phase === "ready") {
      s.phase = "charging";
      s.age = 0;
      s.distance = reach(0);
    } else if (s.phase === "charging" && command !== "press") {
      s.phase = command === "cancel" ? "ready" : "flying";
      s.age = 0;
    }
  }
  s.age++;
  if (s.phase === "charging") s.distance = reach(s.age);
  if (s.phase === "flying" && s.age === flightTicks) {
    // 所有弧线在此步从上向下穿过下一简的水平面，只检查脚尖。
    if (Math.abs(missBy(s)) <= peaks[s.index + 1]!.width / 2) {
      s.index++;
      s.phase = "landing";
    } else {
      s.misses++;
      s.phase = "missed";
    }
    s.age = 0;
  } else if (s.phase === "missed" && s.age >= 54) {
    s.phase = "ready";
    s.age = 0;
  } else if (s.phase === "landing" && s.age >= landingTicks) {
    s.phase = s.index === last ? "won" : "ready";
    s.age = 0;
  }
}
