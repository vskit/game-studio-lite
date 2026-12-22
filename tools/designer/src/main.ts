import type { DesignResult } from "@game-studio-lite/ai";
import { assertSketch } from "@game-studio-lite/protocol";
import { kindName, label, markdown, type DocumentState } from "./document.js";
import { handoff, phase, reviewPrompt, type ReviewState } from "./alignment.js";
import { openReview } from "./review.js";
import { Board } from "./board.js";
import { detail, idOf, savePages, visualBox, type Page } from "./model.js";
import { ink } from "./paint.js";
import { icon } from "./icons.js";
import "../style.css";

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const field = (id: string) => get<HTMLInputElement | HTMLTextAreaElement>(id);
const button = (id: string) => get<HTMLButtonElement>(id);
const dialog = (id: string) => get<HTMLDialogElement>(id);
const title = field("title"), notes = field("notes");
const files = get<HTMLDetailsElement>("files");
const endpoint = (id?: string) => `/api/design${id ? "/" + encodeURIComponent(id) : ""}`;
let board: Board;
type Project = DocumentState & ReviewState & { workbenchUrl?: string };
let project: Project;
let online = false;
let saving = false;
let saved: { title: string; notes: string; pages: Page[] };
let ready = false;

function report(reason: unknown) {
  const el = get("error");
  el.textContent = reason instanceof Error ? reason.message : String(reason);
  el.hidden = !el.textContent;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data);
  return data;
}

function signature() {
  return { title: title.value, notes: notes.value, pages: board.book.pages };
}

function dirty() {
  return ready && (saved.title !== title.value || saved.notes !== notes.value || saved.pages !== board.book.pages);
}

function status() {
  const changed = dirty() || board.editing;
  get("status").textContent = saving ? "保存中…" : changed ? "未保存" : project.id === "" ? "新草稿" : "已保存";
  get("status").classList.toggle("dirty", changed);
  get("status").title = project.id ? `games/${project.id}` : "";
  button("save-project").disabled = button("save").disabled = saving || (!changed && project.id !== "");
  button("align").disabled = saving || !ready;
  get("align-label").textContent = !changed && phase(project) === "confirmed" ? "已确认 · 交接"
    : project.alignment && (changed || phase(project) === "changed") ? "复核变更" : "核对理解";
  document.title = `${title.value.trim() || "未命名设计"} · Designer`;
}

function renderLayers() {
  const objects = board.items.filter(el => !el.designer.parent);
  const list = get("layers");
  list.replaceChildren();
  get("count").textContent = String(objects.length);
  if (!objects.length) list.textContent = "选中画布上的对象，为它命名并描述交互。";
  for (const el of objects) {
    const row = document.createElement("button");
    const caption = document.createElement("span");
    caption.textContent = label(el);
    const glyph = icon(el.designer.shape ?? (el.designer.line ? "line" : el.kind));
    glyph.style.color = el.color ?? ink;
    row.append(glyph, caption);
    row.setAttribute("aria-pressed", String(board.selection.has(idOf(el))));
    row.onclick = () => board.select(el);
    if (el.behavior?.trim()) {
      row.append(icon("notes"));
      row.title = el.behavior;
    }
    list.prepend(row);
  }
}

function onChange() {
  const selected = board.selected;
  get("palette").hidden = selected?.kind === "image";
  get("color-title").textContent = board.selection.size ? "对象颜色" : "绘制颜色";
  const color = board.color.toLowerCase();
  get("hex").textContent = color.toUpperCase();
  field("color").value = color;
  for (const swatch of document.querySelectorAll<HTMLButtonElement>("[data-color]")) {
    swatch.setAttribute("aria-pressed", String(swatch.dataset.color === color));
  }
  get("inspector").hidden = !selected;
  if (selected) {
    get("kind").textContent = kindName(selected);
    const box = selected.kind !== "arrow" && selected.kind !== "stroke" ? selected : undefined;
    get("dimensions").hidden = !box;
    get("angle-field").hidden = !box || box.kind === "frame";
    get("frame-options").hidden = selected.kind !== "frame";
    for (const [key, id] of [["w", "width"], ["h", "height"]] as const) {
      const input = get<HTMLInputElement>(key), limit = get<HTMLInputElement>(id);
      input.min = selected.kind === "frame" ? limit.min : "1";
      input.max = selected.kind === "frame" ? limit.max : "";
    }
    if (selected.kind === "frame") showDirections();
    const values = { name: selected.name ?? "", behavior: selected.behavior ?? "",
      angle: Math.round((selected.designer.angle ?? 0) * 180 / Math.PI),
      w: box && Math.round(box.width), h: box && Math.round(box.height) };
    for (const [key, value] of Object.entries(values)) {
      if (field(key) !== document.activeElement) field(key).value = String(value ?? "");
    }
  }
  status();
  renderLayers();
}

function boot() {
  board = new Board(project.sketch, onChange, report);
  swatches("common-colors", [ink, "#6554df", "#3779d1", "#168477", "#70a43b", "#e29a22", "#e76332", "#cf4563",
    "#151821", "#64748b", "#ac58be", "#49b3ee", "#42cda5", "#f8d864", "#ff96aa", "#ffffff"]);
  colorRequests = request<string[]>("/api/colors").then(colors => {
    if (!recent.length) showRecent(colors);
  }).catch(() => { get("color-warning").textContent = "最近颜色仅在本页保留"; });
  saved = signature();
  ready = true;
  files.hidden = button("rename").disabled = button("export").disabled = false;
  board.refresh();
}

function snapshot() {
  const sketch = savePages(project.sketch, board.book.pages);
  assertSketch(sketch);
  return { name: title.value, notes: notes.value, sketch };
}

function resources() {
  const lines = [...project.assets, ...project.warnings];
  get("resources").hidden = !lines.length;
  get("assets").textContent = lines.join("\n");
}

for (const el of document.querySelectorAll<HTMLElement>("[data-icon]")) el.prepend(icon(el.dataset.icon!));
notes.oninput = status;
title.oninput = () => { title.setCustomValidity(""); status(); };
title.onkeydown = event => {
  if (event.isComposing) return;
  if (event.key === "Enter") { title.blur(); void save(); }
  if (event.key === "Escape") { title.value = saved.title; title.setCustomValidity(""); title.blur(); status(); }
};
button("rename").onclick = button("rename-project").onclick = () => { title.focus(); title.select(); };
files.addEventListener("click", event => {
  if (event.target instanceof Element && event.target.closest("button, a")) files.open = false;
});
files.onkeydown = event => {
  if (!files.open && event.key !== " ") return;
  event.stopPropagation();
  if (event.key === "Escape") { files.open = false; files.querySelector("summary")!.focus(); }
};
for (const type of ["pointerdown", "focusin"]) {
  document.addEventListener(type, event => {
    if (files.open && event.target instanceof Node && !files.contains(event.target)) files.open = false;
  });
}
button("deselect").onclick = () => board.select();
for (const key of ["name", "behavior"] as const) {
  field(key).oninput = () => {
    if (board.selected) board.update({ ...board.selected, [key]: field(key).value });
  };
}
let recent: string[] = [];
let colorRequests = Promise.resolve();

function swatches(id: string, colors: string[]) {
  get(id).replaceChildren(...colors.map(color => {
    const swatch = document.createElement("button");
    swatch.dataset.color = color;
    swatch.style.setProperty("--swatch", color);
    swatch.title = color.toUpperCase();
    swatch.setAttribute("aria-label", swatch.title);
    swatch.setAttribute("aria-pressed", String(color === board.color.toLowerCase()));
    swatch.onclick = () => chooseColor(color);
    return swatch;
  }));
}

function showRecent(colors: string[]) {
  recent = colors;
  get("recent").hidden = !colors.length;
  swatches("recent-colors", colors);
}

function chooseColor(color: string) {
  board.setColor(color);
  const next = [color, ...recent.filter(c => c !== color)].slice(0, 8);
  showRecent(next);
  colorRequests = colorRequests.then(async () => {
    const saved = await request<string[]>("/api/colors", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(color),
    });
    if (recent === next) showRecent(saved);
    get("color-warning").textContent = "";
  }).catch(() => { get("color-warning").textContent = "最近颜色仅在本页保留"; });
}
field("color").onchange = () => chooseColor(field("color").value);

const frameWidth = get<HTMLInputElement>("width"), frameHeight = get<HTMLInputElement>("height");
const presets = document.querySelectorAll<HTMLButtonElement>("[data-size]");
const directions = document.querySelectorAll<HTMLButtonElement>("[data-direction]");
const limits = `宽 ${frameWidth.min}–${frameWidth.max}、高 ${frameHeight.min}–${frameHeight.max} 像素`;
function validSize(w: number, h: number) {
  return Number.isInteger(w) && Number.isInteger(h) && w >= +frameWidth.min && w <= +frameWidth.max &&
    h >= +frameHeight.min && h <= +frameHeight.max;
}
function direction(w: number, h: number) {
  return w === h ? "square" : w > h ? "landscape" : "portrait";
}

function resizeFrame(width: number, height: number) {
  const frame = board.selected;
  if (frame?.kind !== "frame") return;
  const name = frame.name === `游戏画框 ${frame.width} × ${frame.height}` ? { name: `游戏画框 ${width} × ${height}` } : {};
  board.update({ ...frame, ...name, width, height });
}

function showDirections() {
  const frame = board.selected;
  if (frame?.kind !== "frame") return;
  const { width, height } = frame;
  const w = Math.round(width), h = Math.round(height);
  for (const option of directions) {
    const target = option.dataset.direction, current = target === direction(w, h);
    // 优先保留自定义比例；旧稿或交换后超出 Developer 范围时，明确显示将采用的预设。
    let [x, y] = [w, h];
    if (!current || !validSize(w, h)) {
      if (target === direction(h, w) && validSize(h, w)) [x, y] = [h, w];
      else if (target === "square") x = y = Math.min(+frameHeight.max, Math.max(+frameWidth.min, w, h));
      else [x, y] = target === "landscape" ? [960, 540] : [540, 960];
    }
    option.setAttribute("aria-pressed", String(current));
    option.disabled = x === w && y === h;
    option.querySelector("small")!.textContent = `${x} × ${y}`;
    option.onclick = () => resizeFrame(x, y);
  }
  const outside = board.items.filter(item => {
    if (item.designer.frameId !== idOf(frame)) return false;
    const b = visualBox(item);
    return b.x < frame.x || b.y < frame.y || b.x + b.width > frame.x + width || b.y + b.height > frame.y + height;
  }).length;
  const hint = get("frame-hint");
  hint.classList.toggle("warning", !!outside || !validSize(w, h));
  hint.textContent = !validSize(w, h) ? `当前尺寸不适用于开发，请调整为${limits}。` :
    outside ? `${outside} 个对象超出画框，已保留在画布上，开发时不会导入。` : "切换方向只改画框尺寸，框内对象保持原位。";
}

for (const key of ["w", "h", "angle"]) {
  field(key).onchange = () => {
    const item = board.selected, value = Number(field(key).value);
    if (!item) return;
    if (!field(key).reportValidity() || !Number.isFinite(value)) {
      if (item.kind === "frame") field(key).value = String(Math.round(key === "w" ? item.width : item.height));
      return;
    }
    if (key === "angle") board.update(detail(item, { angle: value * Math.PI / 180 }));
    else if (item.kind === "frame") resizeFrame(key === "w" ? value : item.width, key === "h" ? value : item.height);
    else if (item.kind !== "arrow" && item.kind !== "stroke") {
      board.update({ ...item, [key === "w" ? "width" : "height"]: value });
    }
  };
}

function syncPreset(custom = false) {
  const w = frameWidth.valueAsNumber, h = frameHeight.valueAsNumber;
  const size = `${w},${h}`;
  const preset = !custom && [...presets].some(el => el.dataset.size === size) ? size : "";
  for (const el of presets) el.setAttribute("aria-pressed", String(el.dataset.size === preset));
  const canSwap = validSize(h, w) && h !== w;
  button("swap").disabled = !canSwap;
  get("size-hint").textContent = validSize(w, h) && w !== h && !canSwap ? `交换后超出范围。${limits}。` : `${limits}。`;
}
button("frame").onclick = button("add-frame").onclick = () => { syncPreset(); dialog("frames").showModal(); };
frameWidth.oninput = frameHeight.oninput = () => syncPreset();
button("swap").onclick = () => {
  [frameWidth.value, frameHeight.value] = [frameHeight.value, frameWidth.value];
  syncPreset();
};
for (const option of presets) {
  option.onclick = () => {
    if (option.dataset.size) {
      const [w, h] = option.dataset.size.split(",");
      frameWidth.value = w!;
      frameHeight.value = h!;
    } else { frameWidth.focus(); frameWidth.select(); }
    syncPreset(!option.dataset.size);
  };
}
get("create-frame").onsubmit = event => {
  event.preventDefault();
  const width = frameWidth.valueAsNumber, height = frameHeight.valueAsNumber;
  dialog("frames").close();
  board.insert({ kind: "frame", name: `游戏画框 ${width} × ${height}`, ...board.nextPosition(), width, height });
};

async function placeImage(src: string, name: string) {
  if (!/^data:image\/(png|jpeg|webp);base64,/.test(src)) throw new Error("参考图请使用 PNG、JPEG 或 WebP");
  const img = new Image();
  img.src = src;
  await img.decode();
  const scale = Math.min(1, 960 / Math.max(img.width, img.height));
  board.insert({ kind: "image", ...board.nextPosition(), src, name, width: img.width * scale, height: img.height * scale });
}
const file = get<HTMLInputElement>("file");
button("image").onclick = button("add-image").onclick = () => file.click();
function readImage(value?: File) {
  if (!ready || !value) return;
  const reader = new FileReader();
  reader.onload = () => void placeImage(String(reader.result), value.name).catch(report);
  reader.onerror = () => report("无法读取参考图");
  reader.readAsDataURL(value);
}
file.onchange = () => { readImage(file.files?.[0]); file.value = ""; };
get("board").ondragover = event => event.preventDefault();
get("board").ondrop = event => {
  event.preventDefault();
  readImage(event.dataTransfer?.files[0]);
};
document.addEventListener("paste", event => {
  if (!ready || event.defaultPrevented || board.editing || document.querySelector("dialog[open]") ||
    event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
  const image = [...(event.clipboardData?.files ?? [])].find(file => file.type.startsWith("image/"));
  if (image) { event.preventDefault(); readImage(image); }
});

const search = field("search"), list = get("list");
button("library").onclick = async () => {
  search.value = "";
  search.oninput = null;
  list.replaceChildren();
  get("matches").textContent = "正在读取项目…";
  dialog("projects").showModal();
  try {
    const projects = await request<{ id: string; name: string }[]>("/api/projects");
    projects.sort((a, b) => a.name.localeCompare(b.name, "zh-CN", { numeric: true }));
    function filter() {
      const query = search.value.trim().toLowerCase();
      const matches = projects.filter(doc => `${doc.name} games/${doc.id}`.toLowerCase().includes(query));
      get("matches").textContent = !projects.length ? "还没有项目，保存后会显示在这里。" :
        !matches.length ? "没有匹配的项目，试试其他名称或目录。" : `${matches.length} 个项目`;
      list.replaceChildren(...matches.map(doc => {
        const link = document.createElement("a"), caption = document.createElement("div");
        const path = document.createElement("small");
        path.textContent = `games/${doc.id}`;
        caption.append(doc.name, path);
        link.append(icon("board"), caption);
        if (doc.id === project.id) {
          link.setAttribute("aria-current", "page");
          const current = document.createElement("span");
          current.textContent = "当前";
          link.append(current);
        } else link.href = `/?id=${encodeURIComponent(doc.id)}`;
        return link;
      }));
    }
    search.oninput = filter;
    filter();
  } catch (reason) { get("matches").textContent = `读取失败：${String(reason)}`; }
};

async function save() {
  if (!ready || saving) return;
  board.finishEditing();
  if (!title.value.trim()) { title.setCustomValidity("请输入项目名称"); title.reportValidity(); return; }
  if (!dirty() && project.id !== "") return;
  const revision = signature();
  saving = true;
  status();
  try {
    project = await request<Project>(endpoint(project.id), {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...snapshot(), revision: project.revision }),
    });
    if (project.id) history.replaceState(null, "", `/?id=${project.id}`);
    if (title.value === revision.title) title.value = project.name;
    saved = { ...revision, title: project.name };
    resources();
    report("");
  } catch (reason) { report(reason); }
  finally { saving = false; status(); }
}
button("save").onclick = button("save-project").onclick = save;

button("align").onclick = async () => {
  board.finishEditing();
  if (!notes.value.trim() && !board.book.pages.some(page => page.items.length)) {
    notes.focus();
    report("请先写下创意或绘制草图");
    return;
  }
  if (dirty() || project.id === "") {
    if (!confirm("核对需要绑定当前原稿，先保存项目吗？")) return;
    await save();
    if (dirty() || project.id === "") return;
  }
  report("");
  openReview(project, online, {
    current: () => request<Project>(endpoint(project.id)),
    async ask(brief, signal) {
      const image = await board.png(1536);
      const result = await request<DesignResult>("/api/assistant", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ task: "review", brief, image }), signal,
      });
      if (!("text" in result)) throw Error("未收到文字反馈");
      return result.text;
    },
    async save(action, items) {
      project = await request<Project>(endpoint(project.id), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, items, source: project.source, revision: project.revision }),
      });
      status();
      return project;
    },
  });
};

button("export").onclick = button("export-project").onclick = async () => {
  board.finishEditing();
  button("export").disabled = button("export-project").disabled = true;
  try {
    const current = !dirty() && project.id !== "";
    const { name, notes, sketch } = current ? project : snapshot();
    const confirmed = current && phase(project) === "confirmed";
    if (confirmed) {
      const latest = await request<Project>(endpoint(project.id));
      if (latest.revision !== project.revision || dirty()) throw Error("设计已变更，请核对最新版本后交接");
    }
    const md = confirmed ? handoff(project) : current ? reviewPrompt(project)
      : markdown({ name, notes, sketch, assets: project.assets });
    const json = JSON.stringify({ ...project.extensions, formatVersion: 1, assets: project.assets, notes, sketch,
      ...(current && project.alignment && { studioAlignment: project.alignment }) }, null, 2);
    get("export-note").textContent = confirmed ? "已确认的实现任务。交给 Agent 时请附上草图。"
      : "仅供核对，不授权实现。请在「核对理解」中确认后再交接。";
    const image = await board.png(4096);
    const link = (name: string) => document.querySelector<HTMLAnchorElement>(`[download="${name}"]`)!;
    link("sketch.png").hidden = !image;
    link("sketch.png").href = image ?? "";
    link("design.md").href = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" }));
    link("brief.json").href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    dialog("outputs").onclose = () => {
      for (const name of ["design.md", "brief.json"]) URL.revokeObjectURL(link(name).href);
    };
    button("copy").replaceChildren(icon("copy"), confirmed ? "复制实现任务" : "复制设计说明");
    button("copy").onclick = async () => {
      try {
        await navigator.clipboard.writeText(md);
        button("copy").textContent = "已复制";
      } catch { button("copy").textContent = "复制失败，请下载 design.md"; }
    };
    dialog("outputs").showModal();
  } catch (reason) { report(reason); }
  finally { button("export").disabled = button("export-project").disabled = false; }
};

async function generateVisual() {
  const progress = get("progress");
  const abort = new AbortController();
  button("visual").disabled = true;
  button("cancel").hidden = false;
  button("cancel").onclick = () => abort.abort();
  progress.textContent = "正在生成视觉稿…";
  try {
    const draft = snapshot();
    const extra = field("instruction").value.trim();
    if (!draft.sketch.items.length && !draft.notes.trim() && !extra) throw new Error("请先填写设计说明或绘制草图");
    const brief = markdown({ ...draft, assets: [] }, false) + `\n本次要求：${extra}`;
    const image = await board.png(1536);
    const result = await request<DesignResult>("/api/assistant", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ task: "visual", brief, image }), signal: abort.signal,
    });
    if (!("image" in result)) throw Error("未收到视觉参考");
    get<HTMLImageElement>("result").src = result.image;
    get<HTMLAnchorElement>("download").href = result.image;
    get("preview").hidden = false;
    progress.textContent = "生成完成。放入画布后，请保存项目。";
  } catch (err) {
    progress.textContent = abort.signal.aborted ? "已停止等待，已发送的请求仍可能计费。" : String(err);
  } finally {
    button("cancel").hidden = true;
    button("visual").disabled = false;
  }
}
button("visual").onclick = generateVisual;
button("insert").onclick = async () => {
  try {
    await placeImage(get<HTMLImageElement>("result").src, "AI 视觉稿");
    get("preview").hidden = true;
  } catch (err) { get("progress").textContent = String(err); }
};

document.addEventListener("keydown", event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s" && !document.querySelector("dialog[open]")) {
    event.preventDefault();
    event.stopPropagation();
    files.open = false;
    void save();
  }
}, true);
window.onbeforeunload = event => {
  if (dirty() || saving || (ready && board.editing)) {
    event.preventDefault();
    event.returnValue = true;
  }
};
try {
  project = await request<Project>(endpoint(new URLSearchParams(location.search).get("id") ?? ""));
  title.value = project.name;
  notes.value = project.notes;
  title.disabled = false;
  get("library-actions").hidden = project.id === undefined;
  if (project.workbenchUrl) {
    const back = get<HTMLAnchorElement>("workbench");
    back.href = project.workbenchUrl;
    back.hidden = false;
  }
  get("workspace").hidden = false;
  resources();
  boot();
  const { enabled } = await request<{ enabled: boolean }>("/api/assistant").catch(() => ({ enabled: false }));
  get("connection").textContent = enabled ? "OpenAI" : "离线";
  online = enabled;
  button("visual").disabled = !enabled;
  get("notice").textContent = enabled
    ? "点击生成会向 OpenAI 发送全部场景截图、设计说明、对象语义和本次要求，可能产生费用。"
    : "启动前设置 OPENAI_API_KEY 可启用生成。也可以导出设计，交给外部 AI。";
} catch (reason) {
  title.value = "无法打开项目";
  get("workspace").hidden = true;
  report(reason);
}
