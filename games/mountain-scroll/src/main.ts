import { FixedStep } from "game-framework-lite";
import { start, step, peaks, missBy, last, type Command } from "./model.ts";
import { createScene, loadArt } from "./scene.ts";

const el = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const canvas = el<HTMLCanvasElement>("canvas");
const scene = createScene(canvas);
const atlas = el<HTMLDialogElement>("#atlas");
const confirm = el<HTMLDialogElement>("#confirm");
const sound = el("#sound");
const tip = el("#tip");
const meter = el(".meter");
const fill = el(".meter i"), target = el(".meter b");
const clock = new FixedStep(60);
const inputs: Command[] = [];
let state = start(), held: number | "space" | null = null;
let audio: AudioContext | undefined;
let enabled = true;

function tone(hz: number, delay = 0) {
  if (!audio || !enabled) return;
  const when = audio.currentTime + delay;
  const note = audio.createOscillator(), envelope = audio.createGain();
  note.frequency.value = hz;
  envelope.gain.setValueAtTime(.001, when);
  envelope.gain.exponentialRampToValueAtTime(.095, when + .012);
  envelope.gain.exponentialRampToValueAtTime(.001, when + .78);
  note.connect(envelope).connect(audio.destination);
  note.start(when);
  note.stop(when + .8);
}
function activateSound() {
  if (!enabled || !window.AudioContext) return;
  audio ??= new AudioContext();
  if (audio.state === "suspended") void audio.resume();
}
sound.onclick = () => {
  enabled = !enabled;
  sound.setAttribute("aria-pressed", String(enabled));
  activateSound();
  tone(587);
  canvas.focus();
};

function cancel() {
  held = null;
  inputs.length = 0;
  inputs.push("cancel");
  clock.reset();
}
function restart() {
  cancel();
  state = start();
  refresh();
  canvas.focus();
}
el("#again").onclick = restart;
el("#restart").onclick = () => {
  cancel();
  confirm.returnValue = "";
  confirm.showModal();
};
confirm.onclose = () => {
  if (confirm.returnValue === "restart") restart();
  canvas.focus();
};
el("#book").onclick = () => {
  cancel();
  const list = el("ol");
  list.replaceChildren(...peaks.map((p,i) => {
    const row = document.createElement("li");
    const name = document.createElement("b"), height = document.createElement("span"), note = document.createElement("small");
    row.style.setProperty("--color", p.color);
    name.textContent = `${p.name}${i<=state.index ? " · 已登" : ""}`;
    height.textContent = `${p.height} m`;
    note.textContent = i<=state.index ? `${p.place}　${p.note}` : p.place;
    row.append(height,name,note);
    return row;
  }));
  atlas.showModal();
  atlas.scrollTop = 0;
};
atlas.onclose = () => canvas.focus();
const paused = () => atlas.open || confirm.open || document.hidden;
function press(id: number | "space") {
  if (paused() || held !== null || state.phase !== "ready") return;
  held = id;
  inputs.push("press");
  activateSound();
}
function release(id: number | "space") {
  if (held !== id) return;
  inputs.push("release");
  held = null;
}
canvas.onpointerdown = e => {
  if (e.button !== 0 || !e.isPrimary) return;
  canvas.focus();
  canvas.setPointerCapture(e.pointerId);
  press(e.pointerId);
};
canvas.onpointerup = e => release(e.pointerId);
canvas.onlostpointercapture = canvas.onpointercancel = e => { if (held === e.pointerId) cancel(); };
canvas.oncontextmenu = e => e.preventDefault();
window.onkeydown = e => {
  if (e.code !== "Space" || paused() || e.target instanceof HTMLButtonElement) return;
  e.preventDefault();
  if (!e.repeat) press("space");
};
window.onkeyup = e => { if (e.code === "Space") release("space"); };
window.onblur = cancel;
document.onvisibilitychange = cancel;

function refresh() {
  const won = state.phase === "won";
  el("#count").textContent = String(state.index + 1);
  el("#finish").hidden = !won;
  el("footer").hidden = won;
  meter.hidden = state.phase !== "charging";
  el(".hint svg").toggleAttribute("hidden", state.phase !== "ready");
  const next = peaks[state.index + 1];
  if (next) {
    target.style.left = `${(next.gap - next.width/2 - 100) / 3.6}%`;
    target.style.width = `${next.width / 3.6}%`;
  }
  switch (state.phase) {
    case "ready": tip.textContent = "按住蓄力　松开起跳"; break;
    case "charging": tip.textContent = "落点变红时松开"; break;
    case "flying": tip.textContent = `飞向${next!.name}`; break;
    case "landing": tip.textContent = `登上${peaks[state.index]!.name}`; break;
    case "missed": tip.textContent = missBy(state)<0 ? "差一点，再多蓄些力" : "跳远了，少蓄些力"; break;
    case "won": el("#record").textContent = `起跳 ${last+state.misses} 次　失足 ${state.misses} 次`;
  }
}
function tick() {
  const phase = state.phase;
  step(state, inputs);
  inputs.length = 0;
  if (phase !== state.phase) {
    refresh();
    if (state.phase === "flying") tone(330);
    if (state.phase === "missed") tone(165);
    if (state.phase === "landing") tone([392,440,523,587,659][state.index%5]!);
    if (state.phase === "won") [392,523,659,784].forEach((n,i)=>tone(n,i*.17));
  }
}
let previous = 0;
function frame(now: number) {
  if (!paused()) {
    clock.advance(Math.min(.1, (now-previous)/1000), tick);
    if (state.phase === "charging") fill.style.width = `${(state.distance-100)/3.6}%`;
    scene.draw(state, now/1000);
  }
  previous = now;
  requestAnimationFrame(frame);
}
refresh();
void loadArt().then(() => {
  window.onresize = scene.resize;
  scene.resize();
  requestAnimationFrame(frame);
}).catch(() => {
  tip.textContent = "画卷加载失败，请刷新重试";
});
