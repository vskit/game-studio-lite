import { FixedStep } from "game-framework-lite";
import { attachCanvas } from "game-framework-lite/web";
import { height, newGame, step, width, type Command } from "./model.ts";
import { draw } from "./scene.ts";

const cloud = new Image();
cloud.src = new URL("../assets/platforms/cloud.svg", import.meta.url).href;
const clock = new FixedStep(60);
const overlay = document.querySelector<HTMLElement>("#overlay")!;
const result = document.querySelector<HTMLElement>("#result")!;
const resume = document.querySelector<HTMLButtonElement>("#continue")!;
const pause = document.querySelector<HTMLButtonElement>("#pause")!;
const score = document.querySelector<HTMLElement>("#score")!;
const controls = document.querySelectorAll<HTMLButtonElement>("[data-input]");
const keys = new Map<string, Command>([
  ["ArrowLeft", "left"], ["ArrowRight", "right"], ["Space", "jump"],
]);
const held = new Map<string, Command>();
const pending: Command[] = [];
let game = newGame();
let paused = false;
let elapsed = 0;

function updateControls() {
  const active = [...held.values()];
  for (const button of controls) {
    button.classList.toggle("held", active.includes(button.dataset.input as Command));
  }
  pending.push(active.reverse().find(input => input !== "jump") ?? "stop");
}

function press(id: string, command: Command) {
  if (paused || game.status !== "playing" || held.has(id)) return;
  held.set(id, command);
  if (command === "jump") pending.push("jump");
  updateControls();
}

function release(id: string) {
  if (held.delete(id)) updateControls();
}

function showStatus() {
  clock.reset();
  pending.length = 0;
  held.clear();
  updateControls();
  const ended = game.status !== "playing";
  overlay.hidden = !paused && !ended;
  pause.disabled = !overlay.hidden;
  for (const button of controls) button.disabled = !overlay.hidden;
  if (overlay.hidden) {
    result.textContent = "";
    return;
  }
  result.textContent = paused ? "已暂停" : game.status === "won" ? "抵达终点！" : "落入云海";
  resume.textContent = paused ? "继续游戏" : "再玩一次";
  resume.focus({ preventScroll: true });
}

function restart() {
  game = newGame();
  paused = false;
  elapsed = 0;
  showStatus();
}

function togglePause() {
  if (game.status !== "playing") return;
  paused = !paused;
  showStatus();
}

pause.onclick = togglePause;
resume.onclick = () => paused ? togglePause() : restart();
document.querySelector<HTMLButtonElement>("#restart")!.onclick = restart;
window.addEventListener("keydown", event => {
  if (event.altKey || event.metaKey || event.ctrlKey) return;
  const command = keys.get(event.code);
  if (command && overlay.hidden) {
    event.preventDefault();
    press(event.code, command);
  } else if (!event.repeat) {
    if (event.code === "KeyR") restart();
    if (event.code === "KeyP" || event.code === "Escape") togglePause();
  }
});
window.addEventListener("keyup", event => release(event.code));
window.addEventListener("blur", () => {
  held.clear();
  updateControls();
});
for (const button of controls) {
  const input = button.dataset.input as Command;
  button.onpointerdown = event => {
    if (event.button !== 0) return;
    button.setPointerCapture(event.pointerId);
    press(String(event.pointerId), input);
  };
  button.onlostpointercapture = event => release(String(event.pointerId));
  button.onkeydown = event => {
    if (event.key === "Enter") press("Enter", input);
  };
}

const detach = attachCanvas(document.querySelector("canvas")!, {
  width, height,
  suspend() {
    if (!paused && game.status === "playing") togglePause();
  },
  frame(ctx, dt) {
    if (!paused && game.status === "playing") {
      clock.advance(dt, delta => {
        elapsed += delta;
        step(game, pending);
        pending.length = 0;
      });
      const count = String(game.collected.filter(Boolean).length);
      if (score.textContent !== count) score.textContent = count;
      if (game.status !== "playing") showStatus();
    }
    draw(ctx, game, cloud, elapsed);
  },
});
window.addEventListener("pagehide", event => {
  if (!event.persisted) detach();
});
