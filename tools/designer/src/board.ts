import type { Point, Sketch, SketchItem } from "@game-studio-lite/protocol";
import { bounds, label, shapes } from "./document.js";
import { InlineText } from "./inline.js";
import {
  SceneBook, attachFrame, center, copySelection, create, detail, distance, duplicate, erase, groupItems, groupMembers,
  handleCursor, handles, hit, idOf, inside, pasteSelection, reconnect, rectangle, removeItems, resizeBox,
  snapMove, translate, visualBox, type Brush, type Grid, type Shape, type Item,
} from "./model.js";
import { area, ink, Painter } from "./paint.js";
import { regularize } from "./regularize.js";
import "./inline.css";

const get = (id: string) => document.getElementById(id)!;
const button = (id: string) => get(id) as HTMLButtonElement;
const modal = (id: string) => get(id) as HTMLDialogElement;
const keys: Record<string, string> = { v: "select", h: "pan", r: "rect", o: "ellipse", a: "arrow", p: "stroke", t: "text", l: "line", e: "erase", s: "smart" };
const isField = (el: EventTarget | null) => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ||
  el instanceof HTMLSelectElement || el instanceof HTMLElement && el.isContentEditable;
const clipType = "application/x-game-studio-lite-selection";

interface Gesture {
  pointer: number;
  mode: "pan" | "move" | "resize" | "select" | "draw" | "erase" | "smart";
  last?: Point;
  guide?: Point;
  start: Point;
  screen: Point;
  offset: Point;
  selection: Set<string>;
  handle: number;
  preview?: Item[];
  draft?: Item;
}

export class Board {
  private canvas = get("board") as HTMLCanvasElement;
  private eraserSize = get("eraser-size") as HTMLInputElement;
  private painter: Painter;
  readonly book: SceneBook;
  private views = new Map<string, { offset: Point; zoom: number }>();
  private offset = { x: 0, y: 0 };
  private zoom = 1;
  private tool = "select";
  private drawingColor?: string;
  private hintTimer = 0;
  private space = false;
  private drag: Gesture | undefined;
  private editor: InlineText | undefined;
  private clipboard?: { token: string; text: string; contents: ReturnType<typeof copySelection> };
  private background: string;
  selection = new Set<string>();
  get editing() { return !!this.editor; }
  get items() { return this.book.page.items; }
  get selected() { return this.selection.size === 1 ? this.items.find(i => this.selection.has(idOf(i))) : undefined; }
  get color() {
    if (this.selected) return this.selected.color ?? ink;
    return this.drawingColor ?? (this.tool === "arrow" || this.tool === "line" ? "#6554df" : ink);
  }
  setColor(color: string) {
    if (this.selection.size) {
      const next = this.items.map(i => this.selection.has(idOf(i)) && i.kind !== "image" && i.color !== color ? { ...i, color } : i);
      if (next.some((i, index) => i !== this.items[index])) this.commit(next);
    } else {
      this.drawingColor = color;
      this.changed();
    }
    this.canvas.focus({ preventScroll: true });
  }

  constructor(sketch: Sketch, private changed: () => void, report: (error: unknown) => void) {
    this.book = new SceneBook(sketch);
    this.painter = new Painter(() => this.paint(), report);
    const grid = get("grid") as HTMLSelectElement;
    grid.onchange = () => {
      this.painter.gridStyle = grid.value as Grid;
      this.canvas.focus({ preventScroll: true });
      this.paint();
    };
    this.background = typeof sketch.background === "string" ? sketch.background : "#ffffff";
    if (sketch.background) this.canvas.style.backgroundColor = this.background;
    this.canvas.onpointerdown = e => this.down(e);
    this.canvas.onpointermove = e => this.move(e);
    this.canvas.onpointerup = e => this.up(e);
    this.canvas.onpointercancel = () => this.cancel();
    this.canvas.ondblclick = e => {
      if (this.tool !== "select") return;
      const p = this.world(this.screen(e));
      const item = this.pick(p);
      const target = item && (this.items.find(i => i.designer.parent === idOf(item) && i.kind === "text") ?? item);
      if (!target || ["rect", "ellipse", "text"].includes(target.kind)) this.editText(p, target);
    };
    this.canvas.onwheel = e => {
      e.preventDefault();
      if (!this.drag) this.scale(Math.exp(-e.deltaY * .0015), this.screen(e));
    };
    // 浏览器派发 Ctrl/⌘ + C、X、V；到 paste 事件才能区分画布对象和系统图片。
    for (const type of ["copy", "cut", "paste"] as const) {
      document.addEventListener(type, e => this.transfer(e));
    }
    document.addEventListener("keydown", e => this.key(e));
    document.addEventListener("keyup", e => {
      this.modifier(e);
      if (e.code === "Space") { this.space = false; this.cursor(); }
    });
    window.addEventListener("blur", () => { this.space = false; this.cancel(); });
    for (const el of document.querySelectorAll<HTMLButtonElement>("[data-tool]")) {
      el.onclick = () => this.activate(el.dataset.tool!);
    }
    const brush = get("brush") as HTMLSelectElement, weight = get("weight") as HTMLInputElement;
    this.eraserSize.oninput = () => {
      get("eraser-value").textContent = `${this.eraserSize.value} px`;
      this.cursor();
    };
    weight.oninput = () => { get("weight-value").textContent = `${weight.value} px`; };
    brush.onchange = () => {
      weight.value = brush.value === "marker" ? "16" : "3";
      get("weight-value").textContent = `${weight.value} px`;
    };
    button("fit").onclick = () => this.fit(this.items);
    button("zoom-in").onclick = () => this.scale(1.25);
    button("zoom-out").onclick = () => this.scale(.8);
    button("undo").onclick = () => this.step(false);
    button("redo").onclick = () => this.step(true);
    button("help").onclick = () => modal("shortcuts").showModal();
    button("duplicate").onclick = () => this.duplicate();
    button("remove").onclick = () => this.remove();
    button("group").onclick = () => this.group(false);
    button("ungroup").onclick = () => this.group(true);
    button("front").onclick = () => this.order(true);
    button("back").onclick = () => this.order(false);
    button("new-scene").onclick = () => this.sceneAction(() => this.book.add("empty", this.selection));
    button("split-scene").onclick = () => this.sceneAction(() => this.book.add("split", this.selection));
    button("manage-scene").onclick = () => {
      const dialog = modal("scene-settings"), name = get("scene-name") as HTMLInputElement;
      name.value = this.book.page.info.name;
      const order = get("scene-order") as HTMLSelectElement;
      order.replaceChildren(...this.book.pages.map((_, i) => new Option(`第 ${i + 1} 个`, String(i))));
      order.selectedIndex = this.book.active;
      button("delete-scene").disabled = this.book.pages.length === 1;
      get("scene-form").onsubmit = e => {
        e.preventDefault();
        if (!name.value.trim()) return name.focus();
        const page = this.book.page;
        this.book.change({ ...page, info: { ...page.info, name: name.value.trim() } }, order.selectedIndex);
        dialog.close();
        this.refresh();
      };
      button("copy-scene").onclick = () => {
        dialog.close();
        this.sceneAction(() => this.book.add("copy", this.selection));
      };
      button("delete-scene").onclick = () => {
        if (!confirm(`删除「${this.book.page.info.name}」及其中的全部对象？`)) return;
        dialog.close();
        this.sceneAction(() => this.book.remove());
      };
      dialog.showModal();
      name.select();
    };
    this.fit(this.items);
    let previous = this.middle();
    new ResizeObserver(() => {
      const next = this.middle();
      this.offset.x += next.x - previous.x;
      this.offset.y += next.y - previous.y;
      previous = next;
      this.paint();
    }).observe(this.canvas);
  }

  png(limit: number) { return this.painter.png(this.book.pages, limit, this.background); }

  private sceneAction(action: () => void) {
    this.finishEditing();
    this.cancel();
    const id = this.book.page.info.id;
    this.views.set(id, { offset: { ...this.offset }, zoom: this.zoom });
    action();
    this.selection.clear();
    if (id !== this.book.page.info.id) {
      const view = this.views.get(this.book.page.info.id);
      if (view) { this.offset = { ...view.offset }; this.zoom = view.zoom; }
      else this.fit(this.items);
    }
    this.activate("select");
    this.refresh();
  }

  private renderTabs() {
    const tabs = get("scene-tabs");
    const current = tabs.querySelector<HTMLElement>('[aria-current="page"]');
    if (tabs.children.length === this.book.pages.length && current?.dataset.id === this.book.page.info.id &&
      current.textContent === this.book.page.info.name && tabs.children[this.book.active] === current) return;
    tabs.replaceChildren(...this.book.pages.map(({ info }, index) => {
      const tab = document.createElement("button");
      tab.textContent = tab.title = info.name;
      tab.dataset.id = info.id;
      if (index === this.book.active) tab.setAttribute("aria-current", "page");
      tab.onclick = () => this.sceneAction(() => this.book.switchTo(index));
      tab.ondblclick = () => button("manage-scene").click();
      return tab;
    }));
    const tab = tabs.children[this.book.active] as HTMLElement;
    tabs.scrollLeft = tab.offsetLeft - tabs.clientWidth / 2 + tab.offsetWidth / 2;
  }

  private middle() { return { x: this.canvas.clientWidth / 2, y: this.canvas.clientHeight / 2 + 12 }; }
  private screen(e: MouseEvent) {
    const box = this.canvas.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  }
  private world(p: Point) { return { x: (p.x - this.offset.x) / this.zoom, y: (p.y - this.offset.y) / this.zoom }; }
  private scale(factor: number, focus = this.middle()) {
    const p = this.world(focus);
    this.zoom = Math.max(.005, Math.min(12, this.zoom * factor));
    this.offset = { x: focus.x - p.x * this.zoom, y: focus.y - p.y * this.zoom };
    this.paint();
  }
  private fit(items: Item[]) {
    const box = area(items), c = center(box), m = this.middle();
    this.zoom = items.length ? Math.max(.005, Math.min(1, (this.canvas.clientWidth - 32) / box.width,
      (this.canvas.clientHeight - 144) / box.height)) : 1;
    this.offset = { x: m.x - c.x * this.zoom, y: m.y - c.y * this.zoom };
    this.paint();
  }
  private paint(marquee?: ReturnType<typeof rectangle>) {
    button("fit").textContent = `${Math.round(this.zoom * 100)}%`;
    get("empty").hidden = !!this.items.length || this.tool !== "select" || !!this.drag || this.editing;
    this.editor?.position(this.offset, this.zoom);
    const items = this.editor?.preview(this.items) ?? this.drag?.preview ?? this.items;
    this.painter.screen(this.canvas, items, this.editor ? new Set() : this.selection, this.offset, this.zoom, marquee, this.drag?.guide);
  }
  private cursor() {
    if (this.drag?.mode === "resize" && this.selected) {
      this.canvas.style.cursor = handleCursor(this.selected, this.drag.handle);
      return;
    }
    if (this.tool === "erase" && !this.space && this.drag?.mode !== "pan") {
      const r = this.eraserSize.valueAsNumber / 2, c = r + 2;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${2 * c}" height="${2 * c}">
        <circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="white" stroke-width="3"/>
        <circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="#494e66" stroke-width="1.5"/></svg>`;
      this.canvas.style.cursor = `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${c} ${c}, crosshair`;
      return;
    }
    this.canvas.style.cursor = this.drag?.mode === "pan" ? "grabbing" : this.space || this.tool === "pan" ? "grab" :
      this.tool === "select" ? "default" : this.tool === "text" ? "text" : "crosshair";
  }
  private hint(text: string) {
    const el = get("canvas-hint");
    window.clearTimeout(this.hintTimer);
    el.hidden = !text;
    el.textContent = text;
    if (text) this.hintTimer = window.setTimeout(() => { el.hidden = true; }, 3200);
  }
  private activate(tool: string) {
    this.finishEditing();
    if (this.drag) this.cancel();
    this.tool = tool;
    this.hint(tool === "smart" ? "拖框包住完整笔画，松开自动规整" : "");
    get("brush-settings").hidden = tool !== "stroke";
    get("eraser-settings").hidden = tool !== "erase";
    if (tool !== "select") this.selection.clear();
    for (const el of document.querySelectorAll<HTMLElement>("[data-tool]")) {
      el.setAttribute("aria-pressed", String(el.dataset.tool === tool));
    }
    this.canvas.focus({ preventScroll: true });
    this.cursor();
    this.refresh();
  }

  refresh() {
    this.renderTabs();
    button("undo").disabled = !this.book.history.canUndo;
    button("redo").disabled = !this.book.history.canRedo;
    get("actions").hidden = !this.selection.size;
    button("group").hidden = this.selection.size < 2;
    button("ungroup").hidden = !this.items.some(i => this.selection.has(idOf(i)) && i.designer.groups?.length);
    this.paint();
    this.changed();
  }
  select(item?: Item) {
    this.selection = new Set(item ? [idOf(item)] : []);
    if (item) {
      const p = center(visualBox(item)), m = this.middle();
      this.offset = { x: m.x - p.x * this.zoom, y: m.y - p.y * this.zoom };
    }
    this.activate("select");
    this.refresh();
  }
  private commit(next: Item[], selection = this.selection) {
    if (next !== this.items) this.book.change({ ...this.book.page, items: next });
    this.selection = selection;
    this.refresh();
  }
  update(item: Item) {
    const previous = this.selected;
    if (!previous || idOf(previous) !== idOf(item)) return;
    const a = bounds(previous), b = bounds(item);
    const geometryChanged = a.width !== b.width || a.height !== b.height ||
      previous.designer.angle !== item.designer.angle;
    const next = this.items.map(i => i !== previous ? i : geometryChanged ? attachFrame(item, this.items) : item);
    this.commit(geometryChanged ? reconnect(next, this.selection) : next);
  }
  insert(value: SketchItem, fit = true) {
    this.finishEditing();
    const item = attachFrame(create(value), this.items);
    const items = item.kind === "frame" ? [item, ...this.items] : [...this.items, item];
    this.activate("select");
    this.commit(items, new Set([idOf(item)]));
    if (fit) this.fit([item]);
  }
  nextPosition() {
    if (!this.items.length) return { x: 0, y: 0 };
    const b = area(this.items);
    return { x: b.x + b.width + 48, y: b.y + 40 };
  }
  private step(redo: boolean) {
    this.sceneAction(() => this.book.history.step(redo));
  }
  private remove() {
    if (this.selection.size) this.commit(removeItems(this.items, this.selection), new Set());
  }
  private duplicate() {
    if (!this.selection.size) return;
    const { items, selection } = duplicate(this.items, copySelection(this.items, this.selection).selection);
    this.commit(items, selection);
  }
  private transfer(e: ClipboardEvent) {
    const data = e.clipboardData;
    if (!data || e.defaultPrevented || this.drag || this.editing || isField(e.target) || document.querySelector("dialog[open]")) return;
    if (e.type === "paste") {
      const clip = this.clipboard;
      if (!clip || data.files.length || data.types.some(type => type.startsWith("image/"))) return;
      const token = data.getData(clipType);
      if (token ? token !== clip.token : data.getData("text/plain") !== clip.text) return;
      e.preventDefault();
      this.activate("select");
      const { items, selection } = pasteSelection(this.book.page, clip.contents);
      const copies = items.slice(this.items.length);
      this.commit(items, selection);
      const b = area(copies), w = this.canvas.clientWidth, h = this.canvas.clientHeight;
      const x = b.x * this.zoom + this.offset.x, y = b.y * this.zoom + this.offset.y;
      const width = b.width * this.zoom, height = b.height * this.zoom;
      if (width > w || height > h) this.fit(copies);
      else if (x < 0 || y < 0 || x + width > w || y + height > h) {
        this.offset.x += Math.max(0, -x) + Math.min(0, w - x - width);
        this.offset.y += Math.max(0, -y) + Math.min(0, h - y - height);
        this.paint();
      }
      return;
    }
    if (!this.selection.size || document.getSelection()?.isCollapsed === false) return;
    const contents = copySelection(this.items, this.selection);
    const text = contents.items.filter(i => contents.selection.has(idOf(i))).map(label).join("\n");
    const token = crypto.randomUUID();
    // 系统剪贴板只放名称和本页标记，不读入外部对象数据或写出图片、行为等扩展。
    data.setData("text/plain", text);
    data.setData(clipType, token);
    e.preventDefault();
    this.clipboard = { token, text, contents };
    if (e.type === "cut") this.commit(removeItems(this.items, contents.selection), new Set());
    this.hint(`${e.type === "cut" ? "已剪切" : "已复制"} ${contents.selection.size} 个对象`);
  }
  private group(ungroup: boolean) {
    if (this.selection.size >= (ungroup ? 1 : 2)) this.commit(groupItems(this.items, this.selection, ungroup));
  }
  private order(front: boolean) {
    const selected = (i: Item) => Number(this.selection.has(i.designer.parent || idOf(i)) === front);
    this.commit([...this.items].sort((a, b) => selected(a) - selected(b)));
  }
  private pick(p: Point, target = false) {
    const item = this.items.findLast(i => i.kind !== "frame" && (!target || ["rect", "ellipse", "image"].includes(i.kind))
      && hit(i, p, 7 / this.zoom));
    if (item?.designer.parent) return this.items.find(i => idOf(i) === item.designer.parent) ?? item;
    return item ?? (target ? undefined : this.items.findLast(i => i.kind === "frame" && hit(i, p, 7 / this.zoom)));
  }
  private handle(p: Point) {
    if (!this.selected) return -1;
    let nearest = -1, radius = 9 / this.zoom;
    for (const [index, point] of handles(this.selected).entries()) {
      const d = distance(p, point);
      if (d <= radius) { nearest = index; radius = d; }
    }
    return nearest;
  }
  private down(e: PointerEvent) {
    if (this.drag || e.button > 1) return;
    this.canvas.focus({ preventScroll: true });
    const screen = this.screen(e), start = this.world(screen);
    const pan = this.space || e.button === 1 || this.tool === "pan";
    if (!pan && this.tool === "text") {
      e.preventDefault();
      return this.editText(start);
    }
    this.canvas.setPointerCapture(e.pointerId);
    const g: Gesture = this.drag = { pointer: e.pointerId, mode: "pan", start, screen, offset: this.offset,
      handle: this.handle(start), selection: new Set(this.selection) };
    if (!pan && this.tool === "smart") {
      g.mode = "smart";
    } else if (!pan && this.tool === "erase") {
      g.mode = "erase";
      g.preview = erase(this.items, start, start, this.eraserSize.valueAsNumber / (2 * this.zoom));
      g.last = start;
    } else if (!pan && this.tool !== "select") {
      g.mode = "draw";
      this.selection.clear();
      if (this.tool === "arrow" || this.tool === "line") {
        g.draft = detail(create({ kind: "arrow", from: start, to: start, color: this.color }), { line: this.tool === "line" });
      } else if (this.tool === "stroke") {
        g.draft = detail(create({ kind: "stroke", points: [start], color: this.color }), {
          brush: (get("brush") as HTMLSelectElement).value as Brush,
          weight: Number((get("weight") as HTMLInputElement).value),
        });
      } else {
        g.draft = create({ kind: this.tool === "ellipse" ? "ellipse" : "rect", ...start, width: 1, height: 1, color: this.color });
        if (Object.hasOwn(shapes, this.tool)) g.draft = detail(g.draft, { shape: this.tool as Shape });
      }
    } else if (!pan && g.handle >= 0) g.mode = "resize";
    else if (!pan) {
      const item = this.pick(start);
      if (item) {
        g.mode = "move";
        const has = this.selection.has(idOf(item));
        if (!has && !e.shiftKey) this.selection.clear();
        for (const member of groupMembers(this.items, item)) {
          if (has && e.shiftKey) this.selection.delete(idOf(member));
          else this.selection.add(idOf(member));
        }
      } else {
        g.mode = "select";
        if (!e.shiftKey) this.selection.clear();
      }
    }
    this.cursor();
    this.refresh();
  }

  private resize(item: Item, g: Gesture, p: Point): Item {
    if (item.kind === "arrow") {
      const target = this.pick(p, true)?.designer.id ?? "";
      return g.handle === 0 ? detail({ ...item, from: { ...item.from, ...p } }, { start: target }) :
        detail({ ...item, to: { ...item.to, ...p } }, { end: target });
    }
    return resizeBox(item, g.handle, g.start, p);
  }
  private draw(draft: Item, start: Point, p: Point): Item {
    if (draft.kind === "stroke") return { ...draft, points: [...draft.points, p] };
    if (draft.kind === "arrow") {
      const a = this.pick(start, true), b = this.pick(p, true);
      return detail({ ...draft, to: p }, { start: a?.designer.id ?? "", end: a !== b ? b?.designer.id ?? "" : "" });
    }
    const b = rectangle(start, p);
    return { ...draft, ...b, width: Math.max(1, b.width), height: Math.max(1, b.height) };
  }
  private moveSelection(g: Gesture, p: Point, snap: boolean) {
    g.last = p;
    delete g.guide;
    let delta = { x: p.x - g.start.x, y: p.y - g.start.y };
    if (snap) {
      const result = snapMove(this.items, this.selection, delta, this.zoom);
      delta = result.delta;
      if (result.guide) g.guide = result.guide;
    }
    g.preview = delta.x || delta.y ? translate(this.items, this.selection, delta.x, delta.y) : this.items;
  }
  private modifier(e: KeyboardEvent) {
    const g = this.drag;
    if (g?.mode === "move" && g.last && (e.key === "Control" || e.key === "Meta")) {
      this.moveSelection(g, g.last, e.ctrlKey || e.metaKey);
      this.paint();
    }
  }
  private move(e: PointerEvent) {
    const g = this.drag, screen = this.screen(e), p = this.world(screen);
    if (!g) {
      if (!this.space && this.tool === "select") {
        const handle = this.handle(p);
        this.canvas.style.cursor = handle >= 0 ? handleCursor(this.selected!, handle) : this.pick(p) ? "move" : "default";
      }
      return;
    }
    if (g.pointer !== e.pointerId) return;
    if (g.mode === "pan") {
      this.offset = { x: g.offset.x + screen.x - g.screen.x, y: g.offset.y + screen.y - g.screen.y };
    } else if (g.mode === "erase") {
      if (g.last && distance(g.last, p) > 0) {
        g.preview = erase(g.preview ?? this.items, g.last, p, this.eraserSize.valueAsNumber / (2 * this.zoom), this.items);
      }
      g.last = p;
    } else if (g.mode === "smart") {
      return this.paint(rectangle(g.start, p));
    } else if (g.mode === "select") {
      const box = rectangle(g.start, p);
      this.selection = e.shiftKey ? new Set(g.selection) : new Set();
      for (const i of this.items) if (!i.designer.parent && inside(box, center(visualBox(i)))) {
        for (const member of groupMembers(this.items, i)) this.selection.add(idOf(member));
      }
      return this.paint(box);
    } else if (g.mode === "draw" && g.draft) {
      g.draft = attachFrame(this.draw(g.draft, g.start, p), this.items);
      g.preview = reconnect([...this.items, g.draft], new Set([idOf(g.draft)]));
    } else if (g.mode === "resize" && this.selected) {
      const selected = this.selected;
      const item = attachFrame(this.resize(selected, g, p), this.items);
      g.preview = reconnect(this.items.map(i => i === selected ? item : i), this.selection);
    } else if (g.mode === "move" && this.selection.size && (g.last || distance(g.screen, screen) > 2)) {
      this.moveSelection(g, p, e.ctrlKey || e.metaKey);
    }
    this.paint();
  }
  private up(e: PointerEvent) {
    const g = this.drag;
    if (!g || g.pointer !== e.pointerId) return;
    if (distance(g.screen, this.screen(e)) > 2 || g.last) this.move(e);
    this.drag = undefined;
    if (g.mode === "smart") {
      const result = regularize(this.items, rectangle(g.start, this.world(this.screen(e))));
      this.activate("select");
      this.commit(result.items, result.selection);
      this.hint(result.selection.size ? `已规整 ${result.selection.size} 笔 · Ctrl+Z 撤销` : "未识别到完整的规则笔画，原稿未变");
      return;
    }
    if (g.draft && (!g.preview || distance(g.screen, this.screen(e)) <= 2 && g.draft.kind !== "stroke")) {
      const p = { x: g.start.x + 144, y: g.start.y + (g.draft.kind === "arrow" ? 0 : 84) };
      const item = g.draft.kind === "stroke" ? g.draft : this.draw(g.draft, g.start, p);
      g.preview = reconnect([...this.items, attachFrame(item, this.items)], new Set([idOf(item)]));
    }
    if (g.draft && this.tool !== "stroke") {
      this.selection = new Set([idOf(g.draft)]);
      this.activate("select");
    }
    this.cursor();
    if (g.preview) this.commit(g.preview);
    else this.refresh();
  }
  private cancel() {
    if (this.drag) {
      this.offset = this.drag.offset;
      this.selection = this.drag.selection;
      this.drag = undefined;
      this.refresh();
    }
    this.cursor();
  }

  private editText(p: Point, target?: Item) {
    this.activate("select");
    const editor = this.editor = new InlineText(this.canvas, p, target, this.color);
    const input = editor.input;
    let composing = false;
    input.addEventListener("compositionstart", () => { composing = true; });
    input.addEventListener("compositionend", () => { composing = false; });
    input.oninput = () => editor.position(this.offset, this.zoom);
    input.onblur = () => this.finishEditing();
    input.onkeydown = e => {
      if (composing || e.isComposing || e.keyCode === 229) return;
      if (e.key !== "Escape" && (e.key !== "Enter" || e.shiftKey)) return;
      e.preventDefault();
      e.stopPropagation();
      this.finishEditing(e.key === "Escape");
      this.canvas.focus({ preventScroll: true });
    };
    this.refresh();
    input.focus({ preventScroll: true });
    input.select();
  }
  finishEditing(cancel = false) {
    const editor = this.editor;
    if (!editor) return;
    const result = cancel ? undefined : editor.result();
    this.editor = undefined;
    editor.input.onblur = null;
    editor.input.remove();
    if (!result) return this.refresh();
    const existing = this.items.find(i => idOf(i) === idOf(result));
    const item = result.kind === "text" ? attachFrame(result, this.items) : result;
    if (existing) this.commit(this.items.map(i => i === existing ? item : i));
    else this.commit([...this.items, item], new Set([idOf(item)]));
  }
  private key(e: KeyboardEvent) {
    if (e.isComposing || isField(e.target) || document.querySelector("dialog[open]")) return;
    const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
    if (k === "escape") {
      if (this.drag) this.cancel();
      else this.select();
    } else if (this.drag) return this.modifier(e);
    else if (ctrl && (k === "z" || k === "y")) this.step(e.shiftKey || k === "y");
    else if (ctrl && k === "a") {
      this.selection = new Set(this.items.filter(i => !i.designer.parent).map(idOf));
      this.refresh();
    } else if (ctrl && k === "d") this.duplicate();
    else if (ctrl && k === "g") this.group(e.shiftKey);
    else if (ctrl || e.altKey) return;
    else if (k === "delete" || k === "backspace") this.remove();
    else if (k === " " && !(e.target instanceof HTMLButtonElement)) { this.space = true; this.cursor(); }
    else if (k === "?") modal("shortcuts").showModal();
    else if (k === "0") this.fit(this.items);
    else if (keys[k]) this.activate(keys[k]);
    else if (k.startsWith("arrow") && this.selection.size) {
      const step = e.shiftKey ? 10 : 1;
      this.commit(translate(this.items, this.selection, k === "arrowleft" ? -step : k === "arrowright" ? step : 0,
        k === "arrowup" ? -step : k === "arrowdown" ? step : 0));
    } else return;
    e.preventDefault();
  }
}
