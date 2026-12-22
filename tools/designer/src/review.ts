import { blocker, handoff, kinds, parseFeedback, phase, reviewPrompt, type Point, type ReviewState } from "./alignment.js";
import { label, type DocumentState } from "./document.js";

type Doc = DocumentState & ReviewState;
interface Actions {
  ask(prompt: string, signal: AbortSignal): Promise<string>;
  save(action: "review" | "confirm", items: Point[]): Promise<Doc>;
  current(): Promise<Doc>;
}

const modal = document.querySelector<HTMLDialogElement>("#alignment")!;
const element = (id: string) => document.getElementById(id)!;
const button = (id: string) => element(id) as HTMLButtonElement;
const rows = element("review-rows");
const message = element("review-status");
const feedback = element("feedback") as HTMLTextAreaElement;

export function openReview(doc: Doc, online: boolean, actions: Actions) {
  let items = structuredClone(doc.alignment?.items ?? []);
  let edited = false;
  let busy = false;
  // 旧序号不能指向新画布中的另一个对象。
  if (phase(doc) === "changed") for (const item of items) delete item.object;
  const pending = () => edited || !!feedback.value.trim();
  const saved = () => !edited && phase(doc) === "confirmed";
  const close = () => !busy && (!pending() || confirm("放弃尚未保存的核对修改？"));
  modal.oncancel = event => { if (!close()) event.preventDefault(); };
  button("review-close").onclick = event => { if (!close()) event.preventDefault(); };
  window.addEventListener("beforeunload", warn);
  function warn(event: BeforeUnloadEvent) {
    if (pending() || busy) { event.preventDefault(); event.returnValue = true; }
  }
  modal.onclose = () => window.removeEventListener("beforeunload", warn);
  feedback.value = "";
  element("paste-feedback").hidden = true;
  button("ask").hidden = !online;
  element("ask-notice").textContent = online
    ? "请 AI 复述会向 OpenAI 发送设计、素材路径、全部场景截图和上轮记录，可能计费。"
    : "无需密钥。复制提问给外部 Agent，可附上导出的草图，再粘贴回复逐条核对。";
  element("review-source").textContent = doc.notes || `已保存 ${doc.sketch.items.length} 个画布对象`;

  function update(note?: string) {
    const reason = blocker(items);
    button("review-confirm").hidden = button("review-save").hidden = saved() || !items.length;
    button("handoff").hidden = !saved();
    button("review-confirm").disabled = busy || !!reason || !!feedback.value.trim();
    button("review-save").disabled = busy || !edited || !!feedback.value.trim() || items.some(i => !i.text.trim());
    element("review-summary").textContent = saved() ? "已确认。复制任务交给 Agent，或继续修改理解。"
      : phase(doc) === "changed" ? "原稿有变。下方保留上版决定，请复核变化；旧对象编号已解除。"
      : "核对玩家要做什么、会得到什么反馈。确认前不会交给 AI 实现。";
    message.textContent = note ?? (feedback.value.trim() ? "请先读取或清空回复" :
      items.length && !saved() ? reason || "未采纳的建议不会进入实现任务" : "");
  }

  function change() { edited = true; update(); }
  function render() {
    rows.replaceChildren();
    for (const [index, item] of items.entries()) {
      const row = document.createElement("section");
      const head = document.createElement("div");
      head.className = "row";
      const kind = document.createElement("select");
      kind.ariaLabel = `第 ${index + 1} 条分类`;
      for (const [key, name] of Object.entries(kinds)) kind.add(new Option(name, key));
      kind.value = item.kind;
      kind.onchange = () => {
        item.kind = kind.value as Point["kind"];
        delete item.decision;
        delete item.answer;
        change();
        render();
      };
      head.append(kind);
      if (item.object) {
        const name = document.createElement("span");
        name.textContent = `${item.object} · ${label(doc.sketch.items[item.object - 1]!)}`;
        head.append(name);
      }
      const remove = document.createElement("button");
      remove.textContent = "移除";
      remove.onclick = () => { items.splice(index, 1); change(); render(); };
      head.append(remove);
      const text = document.createElement("textarea");
      text.rows = 2;
      text.maxLength = 4000;
      text.ariaLabel = `第 ${index + 1} 条理解`;
      text.placeholder = "写下要核对的内容…";
      text.value = item.text;
      text.oninput = () => {
        item.text = text.value;
        if (item.kind !== "fact") delete item.decision;
        if (item.kind === "question") {
          delete item.answer;
          row.querySelector("input")!.value = "";
        }
        refreshDecision();
        change();
      };
      row.append(head, text);
      const controls = document.createElement("div");
      controls.className = "row";
      function refreshDecision() {
        for (const el of controls.querySelectorAll("button")) el.ariaPressed = String(el.dataset.value === item.decision);
      }
      function choose(value: "accept" | "reject", title: string) {
        const el = document.createElement("button");
        el.dataset.value = value;
        el.textContent = title;
        el.onclick = () => {
          if (item.decision === value) delete item.decision;
          else item.decision = value;
          refreshDecision();
          change();
        };
        controls.append(el);
      }
      if (item.kind === "question") {
        const answer = document.createElement("input");
        answer.ariaLabel = `第 ${index + 1} 条答复`;
        answer.placeholder = "你的答复…";
        answer.maxLength = 4000;
        answer.value = item.answer ?? "";
        answer.oninput = () => {
          item.answer = answer.value;
          delete item.decision;
          refreshDecision();
          change();
        };
        controls.append(answer);
      } else if (item.kind !== "fact") choose("accept", item.kind === "suggestion" ? "采纳" : "理解正确");
      if (item.kind !== "fact") choose("reject", "不采用");
      refreshDecision();
      if (controls.childElementCount) row.append(controls);
      rows.append(row);
    }
    update();
  }

  async function run(task: () => Promise<string>) {
    if (busy) return;
    busy = true;
    rows.inert = true;
    for (const el of modal.querySelectorAll<HTMLButtonElement>("button:not(#ask-stop)")) el.disabled = true;
    feedback.disabled = true;
    let note: string;
    try { note = await task(); }
    catch (err) { note = err instanceof Error ? err.message : String(err); }
    finally {
      busy = false;
      rows.inert = false;
      feedback.disabled = false;
      for (const el of modal.querySelectorAll<HTMLButtonElement>("button")) el.disabled = false;
    }
    update(note);
  }
  function read(text: string) {
    const next = parseFeedback(text, doc.source, doc.sketch.items.length);
    if (items.length && !confirm("用新回复替换当前列表？保存前不会改动项目。")) return "保留了原列表";
    for (const item of next) {
      const prior = items.find(old => old.kind === item.kind && old.text === item.text && old.object === item.object);
      if (prior) Object.assign(item, prior);
    }
    items = next;
    feedback.value = "";
    element("paste-feedback").hidden = true;
    edited = true;
    render();
    return blocker(items) || "已读取，请核对后确认";
  }
  button("ask-copy").onclick = () => run(async () => {
    await navigator.clipboard.writeText(reviewPrompt(doc));
    return "已复制，请发给外部 Agent";
  });
  button("paste-toggle").onclick = () => {
    element("paste-feedback").hidden = false;
    feedback.focus();
  };
  feedback.oninput = () => update();
  button("import-points").onclick = () => run(async () => read(feedback.value));
  button("ask").onclick = () => run(async () => {
    const cancel = new AbortController();
    button("ask-stop").hidden = false;
    button("ask-stop").onclick = () => cancel.abort();
    message.textContent = "正在理解设计…";
    try { return read(await actions.ask(reviewPrompt(doc), cancel.signal)); }
    catch (err) { if (cancel.signal.aborted) return "已停止等待，已发出的请求仍可能计费"; throw err; }
    finally { button("ask-stop").hidden = true; }
  });
  button("add-point").onclick = () => {
    items.push({ kind: "fact", text: "" });
    change();
    render();
    rows.lastElementChild?.querySelector("textarea")?.focus();
  };
  for (const action of ["review", "confirm"] as const) {
    button(action === "review" ? "review-save" : "review-confirm").onclick = () => run(async () => {
      if (action === "review" && phase(doc) === "confirmed" && !confirm("暂存会撤销本版确认，继续吗？")) return "";
      doc = await actions.save(action, items);
      items = structuredClone(doc.alignment!.items);
      edited = false;
      render();
      return action === "confirm" ? "已确认，尚未启动开发" : "反馈已保存，可稍后继续";
    });
  }
  button("handoff").onclick = () => run(async () => {
    const current = await actions.current();
    if (current.revision !== doc.revision) throw Error("设计已变化，请刷新后核对");
    await navigator.clipboard.writeText(handoff(current));
    return "已复制实现任务";
  });
  render();
  modal.showModal();
}
