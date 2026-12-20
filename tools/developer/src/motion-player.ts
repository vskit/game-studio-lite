import { FixedStep } from "game-framework-lite";
import { createMotion, type MotionGame, type World } from "./motion.js";

type Snapshot = ReturnType<ReturnType<typeof createMotion>["snapshot"]>;
type View = (canvas: HTMLCanvasElement, world: World) => (state: Snapshot) => void;

export function mount(game: MotionGame, createView: View) {
  const { world } = game;
  const clock = new FixedStep(60);
  let model = createMotion(world);
  const canvas = document.querySelector("canvas")!;
  const draw = createView(canvas, world);
  const end = document.querySelector<HTMLElement>("#end")!;
  const score = document.querySelector<HTMLElement>("#score")!;
  const restart = document.querySelector<HTMLButtonElement>("#restart")!;
  const vertical = document.querySelector("#vertical")!;
  const main = document.querySelector("main")!;
  main.style.setProperty("--fit", `max(280px, (100svh - 220px) * ${world.width / world.height})`);
  document.title = document.querySelector("h1")!.textContent = game.title;
  document.querySelector("#goal")!.textContent = game.goal;
  document.querySelector("#hint")!.textContent = game.controls;
  canvas.setAttribute("aria-label", `${game.title}，${game.goal}`);
  score.hidden = !world.pickups.length;
  for (const [key, label, symbol] of (world.gravity
    ? [["jump", "跳跃", "跳跃"]]
    : [["up", "向上", "↑"], ["down", "向下", "↓"]]) as [string, string, string][]) {
    const button = document.createElement("button");
    button.dataset.key = key;
    button.setAttribute("aria-label", label);
    button.textContent = symbol;
    vertical.append(button);
  }
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-key]"));
  const bindings: Record<string, string> = {
    ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
    ...(world.gravity ? { Space: "jump", ArrowUp: "jump", KeyW: "jump" }
      : { ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down" }),
  };
  // 每个指针或按键独立持有，松开其中一个不会取消另一根手指的方向。
  const held = new Map<string, string>();
  const taps = new Set<string>();
  let horizontal = "stopX", verticalInput = "stopY";
  function showKeys() {
    const active = new Set(held.values());
    for (const button of buttons) button.classList.toggle("pressed", active.has(button.dataset.key!));
  }
  function press(id: string, command: string) {
    if (!end.hidden || held.has(id)) return;
    held.set(id, command);
    taps.add(command);
    showKeys();
  }
  function release(id: string) {
    if (held.delete(id)) showKeys();
  }
  function clear() {
    held.clear();
    taps.clear();
    showKeys();
    clock.reset();
  }
  for (const button of buttons) {
    const key = button.dataset.key!;
    button.onpointerdown = event => {
      if (event.button !== 0) return;
      button.setPointerCapture(event.pointerId);
      press(String(event.pointerId), key);
    };
    button.onlostpointercapture = button.onpointercancel = button.onpointerup =
      event => release(String(event.pointerId));
    button.oncontextmenu = event => event.preventDefault();
    button.onclick = event => { if (!event.detail) taps.add(key); };
  }
  window.addEventListener("keydown", event => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.code === "Escape") return restart.click();
    const input = bindings[event.code];
    if (!input) return;
    event.preventDefault();
    if (!event.repeat) press(event.code, input);
  });
  window.addEventListener("keyup", event => release(event.code));

  let previous: ReturnType<typeof model.snapshot> | undefined;
  function render() {
    const s = model.snapshot();
    if (previous?.x === s.x && previous.y === s.y && previous.vx === s.vx &&
        previous.count === s.count && previous.state === s.state) return;
    previous = s;
    draw(s);
    const count = `${s.count} / ${world.pickups.length}`;
    if (score.textContent !== count) score.textContent = count;
    if (s.state !== "playing") {
      end.hidden = false;
      end.querySelector("strong")!.textContent = s.state === "won" ? "成功抵达！" : "碰到危险区了";
      for (const button of buttons) button.disabled = true;
      clear();
    }
  }
  function advance() {
    if (!end.hidden) return;
    const active = new Set([...held.values(), ...taps]);
    const axis = (a: string, b: string, stop: string) =>
      active.has(a) === active.has(b) ? stop : active.has(a) ? a : b;
    const x = axis("left", "right", "stopX");
    const y = axis("up", "down", "stopY");
    const inputs = [];
    if (horizontal !== x) inputs.push(x);
    if (!world.gravity && verticalInput !== y) inputs.push(y);
    if (taps.has("jump")) inputs.push("jump");
    horizontal = x;
    verticalInput = y;
    taps.clear();
    model.advance(inputs);
  }
  let last = performance.now();
  restart.onclick = document.querySelector<HTMLButtonElement>("#retry")!.onclick = () => {
    clear();
    model = createMotion(world);
    horizontal = "stopX";
    verticalInput = "stopY";
    previous = undefined;
    end.hidden = true;
    for (const button of buttons) button.disabled = false;
    last = performance.now();
    render();
  };
  window.addEventListener("blur", clear);
  document.addEventListener("visibilitychange", () => {
    clear();
    last = performance.now();
  });
  function frame(time: number) {
    if (!document.hidden && end.hidden) {
      clock.advance(Math.max(0, time - last) / 1000, advance);
      render();
    }
    last = time;
    requestAnimationFrame(frame);
  }
  render();
  requestAnimationFrame(frame);
}
