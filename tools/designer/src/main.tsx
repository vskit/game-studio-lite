import { createRoot } from "react-dom/client";
import {
  CaptureUpdateAction, Excalidraw, convertToExcalidrawElements, exportToCanvas, getCommonBounds,
  hashElementsVersion, newElementWith, restoreElements,
} from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI, ExcalidrawProps } from "@excalidraw/excalidraw/types";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { DesignResult } from "@game-studio-lite/ai";
import { assertSketch } from "@game-studio-lite/protocol";
import { markdown, names, type DocumentState } from "./document.js";
import { binary, exportScene, importScene, kind, metadata } from "./scene.js";
import { icon } from "./icons.js";
import "@excalidraw/excalidraw/index.css";
import "../style.css";

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const field = (id: string) => get<HTMLInputElement | HTMLTextAreaElement>(id);
const button = (id: string) => get<HTMLButtonElement>(id);
const dialog = (id: string) => get<HTMLDialogElement>(id);
const title = field("title"), notes = field("notes");
const endpoint = (id?: string) => `/api/design${id ? "/" + encodeURIComponent(id) : ""}`;
const immediately = CaptureUpdateAction.IMMEDIATELY;
let api: ExcalidrawImperativeAPI;
let project: DocumentState;
let originals: ReturnType<typeof importScene>["originals"];
let saving = false;
let saved = "", current = "", lastSelection = "";
let selected: ExcalidrawElement | undefined;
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
  return JSON.stringify([title.value, notes.value, current]);
}

function status() {
  const dirty = ready && saved !== signature();
  get("status").textContent = saving ? "保存中…" : dirty ? "未保存" : project.id === "" ? "新草稿" : "已保存";
  get("status").classList.toggle("dirty", dirty);
  get("status").title = project.id ? `games/${project.id}/design/brief.json` : "";
  button("save").disabled = saving || !dirty;
  document.title = `${title.value} · Designer`;
}

function select(el?: ExcalidrawElement) {
  api.updateScene({ appState: { selectedElementIds: el ? { [el.id]: true } : {} } });
  if (el) api.scrollToContent(el);
}

function renderLayers(elements: readonly ExcalidrawElement[]) {
  const objects = elements.filter(el => el.type !== "text" || !el.containerId);
  const list = get("layers");
  list.replaceChildren();
  get("count").textContent = String(objects.length);
  if (!objects.length) list.textContent = "选中画布上的对象，为它命名并描述交互。";
  for (const el of objects) {
    const row = document.createElement("button");
    const caption = document.createElement("span");
    caption.textContent = metadata(el).name || (el.type === "text" && el.text) || names[kind(el)];
    row.append(icon(kind(el)), caption);
    row.setAttribute("aria-pressed", String(selected?.id === el.id));
    row.onclick = () => select(el);
    list.prepend(row);
  }
}

const onChange: NonNullable<ExcalidrawProps["onChange"]> = (all, state) => {
  if (state.isLoading) return;
  const elements = all.filter(el => !el.isDeleted);
  const selection = elements.filter(el => state.selectedElementIds[el.id]);
  const next = `${elements.length}:${hashElementsVersion(elements)}:${state.viewBackgroundColor}`;
  const id = selection.length === 1 ? selection[0]!.id : "";
  get("empty").hidden = elements.length > 0 || state.activeTool.type !== "selection" || !!state.openMenu;
  if (ready && current === next && lastSelection === id) return;
  current = next;
  lastSelection = id;
  selected = id ? selection[0] : undefined;
  get("inspector").hidden = !selected;
  if (selected) {
    const info = metadata(selected);
    get("kind").textContent = names[kind(selected)];
    for (const key of ["name", "behavior"] as const) {
      if (field(key) !== document.activeElement) field(key).value = info[key];
    }
  }
  if (!ready) {
    ready = true;
    saved = signature();
    button("export").disabled = false;
  }
  status();
  renderLayers(elements);
};

function boot() {
  const scene = importScene(project.sketch);
  originals = scene.originals;
  const restored = restoreElements(scene.elements, null, { repairBindings: true });
  if (restored.length !== scene.elements.length) throw new Error("部分对象无法载入，已停止编辑以保护原稿");
  // 旧白板在形状内绘制对象名；转换成可独立编辑的绑定文字，仅迁移一次。
  const elements = restored.flatMap(el => {
    const item = originals.get(el.id);
    if (!item?.excalidraw && item?.name && (el.type === "ellipse" || el.type === "rectangle")) {
      return convertToExcalidrawElements([{
        type: el.type, id: el.id, x: el.x, y: el.y, width: el.width, height: el.height, roughness: 0,
        strokeColor: el.strokeColor, customData: el.customData ?? {},
        label: { text: item.name, fontSize: 18, fontFamily: 2, strokeColor: el.strokeColor },
      }], { regenerateIds: false });
    }
    return [el];
  });
  const background = project.sketch.background;
  const viewBackgroundColor = typeof background === "string" ? background : "#ffffff";
  createRoot(get("board")).render(
    <Excalidraw langCode="zh-CN" aiEnabled={false} handleKeyboardGlobally={false} validateEmbeddable={false}
      excalidrawAPI={instance => { api = instance; }}
      initialData={{ elements, files: scene.files, scrollToContent: true, appState: { viewBackgroundColor } }}
      UIOptions={{ canvasActions: { saveToActiveFile: false, loadScene: false, toggleTheme: false, export: false } }}
      onChange={onChange} />,
  );
}

function snapshot() {
  const sketch = exportScene(project.sketch, api.getSceneElements(), api.getFiles(), originals);
  sketch.background = api.getAppState().viewBackgroundColor;
  assertSketch(sketch);
  return { name: title.value, notes: notes.value, sketch };
}

async function png(limit: number) {
  const elements = api.getSceneElements();
  if (!elements.length) return undefined;
  const canvas = await exportToCanvas({
    elements, files: api.getFiles(), maxWidthOrHeight: limit, exportPadding: 24,
    appState: { viewBackgroundColor: api.getAppState().viewBackgroundColor, exportBackground: true },
  });
  return canvas.toDataURL("image/png");
}

function resources() {
  const lines = [...project.assets, ...project.warnings];
  get("resources").hidden = !lines.length;
  get("assets").textContent = lines.join("\n");
}

for (const el of document.querySelectorAll<HTMLElement>("[data-icon]")) el.prepend(icon(el.dataset.icon!));
title.oninput = notes.oninput = status;
button("deselect").onclick = () => select();
for (const key of ["name", "behavior"] as const) {
  field(key).oninput = () => {
    if (!selected) return;
    const id = selected.id, value = field(key).value;
    api.updateScene({
      elements: api.getSceneElements().map(el => {
        if (el.id !== id) return el;
        if (el.type === "frame" && key === "name") return newElementWith(el, { name: value });
        const prop = key === "name" ? "gslName" : "gslBehavior";
        return newElementWith(el, { customData: { ...el.customData, [prop]: value } });
      }),
      captureUpdate: immediately,
    });
  };
}

function nextPosition() {
  const elements = api.getSceneElements();
  if (!elements.length) return { x: 0, y: 0 };
  const [, y, right] = getCommonBounds(elements);
  return { x: right + 80, y };
}
function insert(el: ExcalidrawElement) {
  api.updateScene({
    elements: [...api.getSceneElements(), el], appState: { selectedElementIds: { [el.id]: true } },
    captureUpdate: immediately,
  });
  api.scrollToContent(el, { fitToContent: true });
}

button("frame").onclick = button("add-frame").onclick = () => dialog("frames").showModal();
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-size]")) {
  button.onclick = () => {
    const [w, h] = button.dataset.size!.split(",");
    field("width").value = w!;
    field("height").value = h!;
  };
}
get("create-frame").onsubmit = event => {
  event.preventDefault();
  const width = Number(field("width").value), height = Number(field("height").value);
  const [frame] = convertToExcalidrawElements([{ type: "frame", children: [], name: `游戏画框 ${width} × ${height}`,
    ...nextPosition(), width, height }]);
  dialog("frames").close();
  insert(frame!);
};

async function placeImage(src: string, name: string) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const file = binary(src);
  const scale = Math.min(1, 960 / Math.max(img.width, img.height));
  const [el] = convertToExcalidrawElements([{ type: "image", ...nextPosition(), fileId: file.id,
    width: img.width * scale, height: img.height * scale, status: "saved", customData: { gslName: name } }]);
  api.addFiles([file]);
  insert(el!);
}
const file = get<HTMLInputElement>("file");
button("add-image").onclick = () => file.click();
file.onchange = () => {
  const value = file.files?.[0];
  file.value = "";
  if (!value) return;
  const reader = new FileReader();
  reader.onload = () => void placeImage(String(reader.result), value.name).catch(report);
  reader.readAsDataURL(value);
};

button("library").onclick = async () => {
  try {
    const list = await request<{ id: string; name: string }[]>("/api/projects");
    get("list").replaceChildren();
    for (const doc of list) {
      const link = document.createElement("a");
      link.href = `/?id=${encodeURIComponent(doc.id)}`;
      link.title = `games/${doc.id}`;
      link.append(icon("board"), doc.name);
      get("list").append(link);
    }
    dialog("projects").showModal();
  } catch (reason) { report(reason); }
};

button("save").onclick = async () => {
  if (!title.value.trim()) return report("请输入设计名称");
  const revision = signature();
  saving = true;
  status();
  try {
    project = await request<DocumentState>(endpoint(project.id), {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...snapshot(), revision: project.revision }),
    });
    if (project.id) history.replaceState(null, "", `/?id=${project.id}`);
    saved = revision;
    resources();
    report("");
  } catch (reason) { report(reason); }
  finally { saving = false; status(); }
};

button("export").onclick = async () => {
  button("export").disabled = true;
  try {
    const { name, ...draft } = snapshot();
    const md = markdown({ name, ...draft, assets: project.assets });
    const json = JSON.stringify({ ...project.extensions, formatVersion: 1, assets: project.assets, ...draft }, null, 2);
    const image = await png(4096);
    const link = (name: string) => document.querySelector<HTMLAnchorElement>(`[download="${name}"]`)!;
    link("sketch.png").hidden = !image;
    link("sketch.png").href = image ?? "";
    link("design.md").href = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" }));
    link("brief.json").href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    dialog("outputs").onclose = () => {
      for (const name of ["design.md", "brief.json"]) URL.revokeObjectURL(link(name).href);
    };
    button("copy").replaceChildren(icon("copy"), "复制 AI 设计说明");
    button("copy").onclick = async () => {
      try {
        await navigator.clipboard.writeText(md);
        button("copy").textContent = "已复制";
      } catch { button("copy").textContent = "复制失败，请下载 design.md"; }
    };
    dialog("outputs").showModal();
  } catch (reason) { report(reason); }
  finally { button("export").disabled = false; }
};

async function generate(task: "review" | "visual") {
  const progress = get("progress");
  const abort = new AbortController();
  button("review").disabled = button("visual").disabled = true;
  button("cancel").hidden = false;
  button("cancel").onclick = () => abort.abort();
  progress.textContent = task === "visual" ? "正在生成视觉稿…" : "正在分析设计…";
  try {
    const draft = snapshot();
    const extra = field("instruction").value.trim();
    if (!draft.sketch.items.length && !draft.notes.trim() && !extra) throw new Error("请先填写设计说明或绘制草图");
    const brief = markdown({ ...draft, assets: [] }, false) + `\n本次要求：${extra}`;
    const image = await png(1536);
    const result = await request<DesignResult>("/api/assistant", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ task, brief, image }), signal: abort.signal,
    });
    if ("text" in result) {
      get("answer").textContent = result.text;
      get("suggestion").hidden = false;
    } else {
      get<HTMLImageElement>("result").src = result.image;
      get<HTMLAnchorElement>("download").href = result.image;
      get("preview").hidden = false;
    }
    progress.textContent = "生成完成。采纳或放入画布后，请保存项目。";
  } catch (err) {
    progress.textContent = abort.signal.aborted ? "已停止等待，已发送的请求仍可能计费。" : String(err);
  } finally {
    button("cancel").hidden = true;
    button("review").disabled = button("visual").disabled = false;
  }
}
button("review").onclick = () => generate("review");
button("visual").onclick = () => generate("visual");
button("accept").onclick = () => {
  notes.value = [notes.value, get("answer").textContent].filter(Boolean).join("\n\n");
  get("suggestion").hidden = true;
  status();
};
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
    button("save").click();
  }
}, true);
window.onbeforeunload = event => {
  if (ready && (saved !== signature() || saving)) {
    event.preventDefault();
    event.returnValue = true;
  }
};
try {
  project = await request<DocumentState>(endpoint(new URLSearchParams(location.search).get("id") ?? ""));
  title.value = project.name;
  notes.value = project.notes;
  title.disabled = false;
  title.readOnly = project.id === undefined;
  button("library").hidden = title.readOnly;
  get("workspace").hidden = false;
  resources();
  boot();
  const { enabled } = await request<{ enabled: boolean }>("/api/assistant").catch(() => ({ enabled: false }));
  get("connection").textContent = enabled ? "OpenAI" : "离线";
  button("review").disabled = button("visual").disabled = !enabled;
  get("notice").textContent = enabled
    ? "点击生成会向 OpenAI 发送完整画布截图、设计说明、对象语义和本次要求，可能产生费用。"
    : "启动前设置 OPENAI_API_KEY 可启用生成。也可以导出设计，交给外部 AI。";
} catch (reason) {
  title.value = "无法打开项目";
  report(reason);
}
