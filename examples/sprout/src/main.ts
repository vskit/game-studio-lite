import { saveSlot } from "game-framework-lite";
import { attachCanvas } from "game-framework-lite/web";
import { browserStorage, chimes, pageLifetime } from "game-framework-lite/web/platform";
import { HEIGHT, WIDTH, result, type Direction } from "./model.ts";
import { createSession } from "./session.ts";
import { loadScene } from "./scene.ts";

const ui = (id: string) => document.getElementById(id)!;
const board = ui("board");
const start = ui("start") as HTMLButtonElement;
const audio = chimes({ jump: [440], star: [660, 880], fall: [330, 247, 165] });
const record = saveSlot(browserStorage, "sprout:best:1", raw =>
  typeof raw === "number" && Number.isSafeInteger(raw) && raw >= 0 ? raw : undefined);
let best = record.load(0);
let muted = false;
let seed = 2026;
let session = createSession(seed);
let idle = 0;
const held = new Map<string | number, Direction>();
type Mode = "intro" | "ready" | "playing" | "paused" | "end";
let mode: Mode = "intro";

function steer() {
  const direction = [...held.values()].at(-1) ?? 0;
  board.dataset.dir = String(direction);
  session.steer(direction);
}

function show(next: Mode) {
  mode = next;
  board.dataset.mode = mode;
  held.clear();
  steer();
  const intro = mode === "intro", ready = mode === "ready", playing = mode === "playing";
  const end = mode === "end";
  ui("cover").hidden = ui("hint").hidden = !intro;
  ui("record").hidden = ready || playing;
  ui("best").textContent = String(best);
  ui("score").hidden = !ready && !playing;
  ui("pause").hidden = !playing;
  ui("directions").hidden = !(ready || playing) || session.replaying;
  ui("guide").hidden = !ready && !(playing && session.replaying);
  ui("guide").textContent = ready ? "按住右侧起跳，对准星星松开" : "本局回放";
  ui("actions").hidden = ready || playing;
  ui("replay").hidden = !end;
  start.textContent = intro ? "开始跳跃" : end ? "再跳一次" : "继续跳跃";
  ui("panel").hidden = !end && mode !== "paused";
  if (!ui("panel").hidden) {
    const { height, stars, islands } = result(session.state);
    ui("title").textContent = !end ? "已暂停" : session.replaying ? "回放结束" : `飞到了 ${height} 米！`;
    const altitude = end && !session.replaying ? "" : `${height} 米 · `;
    ui("detail").textContent = `${altitude}${islands} 座浮岛 · ${stars} 颗星星`;
  }
}

function suspend() {
  if (mode !== "playing") return;
  session.pause(true);
  show("paused");
}

function toggle() {
  if (start.disabled) return;
  if (!muted) audio.unlock();
  if (mode === "intro" || mode === "end") {
    if (mode === "end") session = createSession(++seed);
    show("ready");
  } else if (mode === "paused") {
    session.pause(false);
    show("playing");
  } else suspend();
}

function press(id: string | number, direction: Direction) {
  if (start.disabled || session.replaying || mode === "paused" || mode === "end") return;
  if (mode !== "playing") {
    if (!muted) audio.unlock();
    show("playing");
  }
  held.set(id, direction);
  steer();
}

start.onclick = ui("pause").onclick = toggle;
ui("replay").onclick = () => {
  session = createSession(seed, session.recording());
  show("playing");
};
ui("sound").onclick = () => {
  muted = !muted;
  ui("sound").setAttribute("aria-pressed", String(!muted));
  if (!muted) {
    audio.unlock();
    audio.play("jump");
  }
};

window.addEventListener("keydown", event => {
  if (event.altKey || event.metaKey || event.ctrlKey) return;
  const key = event.code;
  if (key === "Space" || key === "Escape" || key === "KeyP") {
    event.preventDefault();
    if (!event.repeat && (key === "Space" || mode === "playing" || mode === "paused")) toggle();
  } else if (["ArrowLeft", "KeyA", "ArrowRight", "KeyD"].includes(key)) {
    event.preventDefault();
    if (!event.repeat) press(key, key === "ArrowLeft" || key === "KeyA" ? -1 : 1);
  }
});
window.addEventListener("keyup", e => { if (held.delete(e.code)) steer(); });
window.addEventListener("blur", suspend);
const side = (e: PointerEvent) => e.clientX < board.clientWidth / 2 ? -1 : 1;
board.onpointerdown = e => {
  if (e.button !== 0 || mode === "intro" || (e.target as Element).closest("button")) return;
  board.setPointerCapture(e.pointerId);
  press(e.pointerId, side(e));
};
board.onpointermove = e => {
  if (held.has(e.pointerId) && held.get(e.pointerId) !== side(e)) press(e.pointerId, side(e));
};
board.onlostpointercapture = e => { if (held.delete(e.pointerId)) steer(); };

function advance(dt: number) {
  const { state } = session;
  const { landed, stars } = state;
  session.frame(dt);
  if (!muted) {
    if (state.over) audio.play("fall");
    else if (landed !== state.landed) audio.play(stars !== state.stars ? "star" : "jump");
  }
  if (!session.done()) return;
  const { height } = result(state);
  if (!session.replaying && height > best) {
    best = height;
    record.save(best);
  }
  show("end");
}

async function mount() {
  const draw = await loadScene();
  const meters = ui("meters"), stars = ui("stars");
  const detach = attachCanvas(document.querySelector("canvas")!, {
    width: WIDTH, height: HEIGHT, suspend,
    frame(ctx, dt) {
      if (mode === "intro") idle += dt;
      if (mode === "playing") advance(dt);
      const { state } = session;
      const altitude = String(Math.floor(state.peak / 10));
      if (meters.textContent !== altitude) meters.textContent = altitude;
      if (stars.textContent !== String(state.stars)) stars.textContent = String(state.stars);
      draw(ctx, state, mode === "intro" ? idle : undefined);
    },
  });
  pageLifetime(suspend, () => { detach(); audio.dispose(); });
  start.disabled = false;
  show("intro");
}

mount().catch(error => {
  start.textContent = "加载失败";
  ui("hint").textContent = "请检查游戏素材并刷新页面";
  console.error(error);
});
