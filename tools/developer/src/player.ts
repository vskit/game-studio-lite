import { FixedStep } from "game-framework-lite";
import { createGame, type Game } from "./model.js";

export function mount(game: Game) {
  const model = createGame(game);
  const clock = new FixedStep(60);
  const prompt = document.querySelector("#prompt")!;
  const keys = document.querySelector<HTMLElement>("#keys")!;
  const restart = document.querySelector<HTMLButtonElement>("#restart")!;
  document.title = document.querySelector("h1")!.textContent = game.title;
  document.querySelector("#goal")!.textContent = game.goal;

  let inputs: string[] = [];
  const buttons = game.actions.map(action => {
    const button = document.createElement("button");
    button.style.setProperty("--tone", action.color);
    button.textContent = action.label;
    button.onclick = () => inputs.push(action.id);
    keys.append(button);
    return { button, id: action.id, label: action.label };
  });
  function render() {
    const { on, light, prompt: message } = model.phase;
    prompt.textContent = message;
    const visible = buttons.filter(({ id }) => Object.hasOwn(on, id));
    keys.dataset.count = String(visible.length);
    for (const { button, id, label } of buttons) {
      button.hidden = !Object.hasOwn(on, id);
      button.disabled = !on[id];
      button.classList.toggle("lit", light === id);
      button.setAttribute("aria-label", label + (light === id ? "，已点亮" : ""));
    }
  }
  restart.onclick = () => {
    inputs = [];
    clock.reset();
    model.reset();
    render();
  };
  window.addEventListener("keydown", event => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "Escape") restart.click();
    if (/^[1-9]$/.test(event.key)) buttons.filter(b => !b.button.hidden)[Number(event.key) - 1]?.button.click();
  });
  let last = performance.now();
  document.addEventListener("visibilitychange", () => {
    inputs = [];
    last = performance.now();
    clock.reset();
  });
  function frame(time: number) {
    if (!document.hidden) clock.advance(Math.max(0, time - last) / 1000, () => {
      const previous = model.phase;
      model.advance(inputs);
      inputs = [];
      if (previous !== model.phase) render();
    });
    last = time;
    requestAnimationFrame(frame);
  }
  render();
  requestAnimationFrame(frame);
}
