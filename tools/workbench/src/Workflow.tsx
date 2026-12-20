import { useEffect, useMemo, useRef, useState } from "react";
import { createLayoutView, resolveLayout, type Frames } from "@game-studio-lite/developer/layout";
import { api } from "./api.js";
import type { History, Project, Review, Service, TestRun } from "./server.js";
import "./workflow.css";

interface Props {
  project: Project;
  service: Service | undefined;
  refresh(): Promise<void>;
  close(): void;
}

function summary(text: string, frames: Frames) {
  try {
    const plan = JSON.parse(text);
    const { version, spec, states } = plan;
    if (typeof spec?.goal !== "string" || typeof spec.controls !== "string" ||
      !Array.isArray(spec.rules) || !spec.rules.every((rule: unknown) => typeof rule === "string") ||
      !Array.isArray(spec.cases)) return;
    let details: string;
    let layout: ReturnType<typeof resolveLayout> | undefined;
    if (version === 2 && "layout" in plan) {
      if ("world" in plan) return { problem: "不能同时使用 layout 和 world。" };
      try { layout = resolveLayout(plan.layout, frames); }
      catch (error) { return { problem: error instanceof Error ? error.message : "无法读取画框" }; }
    }
    const world = layout?.world ?? plan.world;
    if (version === 1 && Array.isArray(states)) details = `${states.length} 个状态`;
    else if (version === 2 && [world.width, world.height, world.gravity, world.jump, world.speed].every(Number.isInteger)
      && [world.walls, world.hazards, world.pickups].every(Array.isArray)) {
      details = `${world.gravity ? `平台跳跃 · 重力 ${world.gravity} · 起跳 ${world.jump}` : "俯视移动"} · ${world.width} × ${world.height} · 速度 ${world.speed} · ${world.walls.length} 个障碍 · ${world.hazards.length} 个危险区 · ${world.pickups.length} 个收集物`;
    } else return;
    return { goal: spec.goal as string, controls: spec.controls as string, rules: spec.rules as string[],
      cases: spec.cases.length, details, layout };
  } catch { return; }
}

const roles = { player: "玩家", exit: "出口", walls: "障碍", hazards: "危险区", pickups: "收集物", decor: "装饰" };

function LayoutReview({ layout }: { layout: ReturnType<typeof resolveLayout> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [boxes, setBoxes] = useState(false);
  const [selected, setSelected] = useState("");
  const { frame, world, layers, bindings } = layout;
  useEffect(() => {
    const el = canvas.current!;
    const draw = createLayoutView(el, world, layers);
    draw({ ...world.player, count: 0, collected: "" });
    const c = el.getContext("2d")!;
    for (const { id, layer } of bindings) {
      if (id !== selected && (!boxes || layer.role === "decor")) continue;
      const { x, y, width, height } = layer.box;
      c.setLineDash(id === selected ? [] : [6, 4]);
      c.strokeStyle = "#fff"; c.lineWidth = 4; c.strokeRect(x, y, width, height);
      c.strokeStyle = "#5633df"; c.lineWidth = 2; c.strokeRect(x, y, width, height);
    }
  }, [layout, boxes, selected]);
  return <div className="layout-review">
    <div className="workflow-row">
      <strong>{frame.scene} / {frame.name}</strong>
      <label><input type="checkbox" checked={boxes} onChange={e => setBoxes(e.target.checked)} />显示碰撞框</label>
    </div>
    <canvas ref={canvas} role="img" aria-label={`${frame.name} 初始画面`} />
    <details onToggle={e => { if (!e.currentTarget.open) setSelected(""); }}>
      <summary>核对对象映射（{bindings.length}）</summary>
      <div className="bindings">{bindings.map(({ id, name, layer }) =>
        <button key={id} aria-pressed={id === selected} title={id} onClick={() => setSelected(id === selected ? "" : id)}>
          <span>{name}</span><small>{roles[layer.role]}{layer.role === "pickups" && ` ${layer.index + 1}`}</small>
        </button>)}</div>
      <p className="muted">点选对象定位。只有列出的对象会进入游戏，装饰不参与碰撞。</p>
    </details>
  </div>;
}

function Results({ run }: { run: TestRun }) {
  const { result, reproduced } = run;
  const ok = result.ok && reproduced !== false;
  return <div className="test-results">
    <div role="status" className={`test-summary ${ok ? "pass" : "fail"}`}>
      <strong>{result.passed} / {result.total} 通过</strong>
      {reproduced === undefined ? "每条用例独立运行两次" : reproduced ? "已复现原报告结果" : "与原报告结果不同"}
    </div>
    {result.cases.map(c => {
      const r = c.result;
      return <details key={c.name} open={!c.ok}>
        <summary><span className={c.ok ? "good" : "bad"}>{c.ok ? "通过" : "失败"}</span>
          {c.name}<small>{r.at} 步</small></summary>
        {!r.ok && <p className="bad">第 {r.at} 步 · {"field" in r && r.field}{" "}
          {"error" in r && r.error ? r.error : "actual" in r && `预期 ${JSON.stringify(r.expected)}，实际 ${JSON.stringify(r.actual)}`}</p>}
        {c.difference && <p className="bad">两次运行不一致：第 {c.difference.at} 步 · {c.difference.field}，
          首次 {JSON.stringify(c.difference.first)}，再次 {JSON.stringify(c.difference.second)}</p>}
        {c.trace.map(point => <div key={point.at} className="trace">
          <span>第 {point.at} 步</span><code>{JSON.stringify(point.state)}</code>
        </div>)}
      </details>;
    })}
    <p className="location">报告：reports/{run.name}</p>
  </div>;
}

export function Workflow({ project, service, refresh, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [testing, setTesting] = useState(project.playable);
  const [review, setReview] = useState<Review>();
  const [text, setText] = useState("");
  const [editing, setEditing] = useState(false);
  const [history, setHistory] = useState<History>([]);
  const [selected, setSelected] = useState("");
  const [run, setRun] = useState<TestRun>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const params = { project: project.id };
  const dirty = text !== (review?.text ?? "");
  const ready = project.playable || (!!review?.text && !review.problem && !dirty);
  const info = useMemo(() => summary(text, review?.frames ?? []), [text, review]);

  async function perform(label: string, task: () => Promise<void>) {
    setError("");
    setNotice("");
    setBusy(label);
    try { await task(); }
    catch (e) { setError(e instanceof Error ? e.message : "操作失败，请重试"); }
    finally { setBusy(""); }
  }
  async function loadHistory() {
    const files = await api<History>("history", params);
    setHistory(files);
    setSelected(files[0]?.name ?? "");
  }
  function showPlan(plan: Review) {
    setReview(plan);
    setText(plan.text ?? "");
    setEditing(!!plan.problem);
  }
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    void perform("正在读取项目…", async () => {
      if (!project.playable) showPlan(await api<Review>("plan", params));
      else await loadHistory();
    });
    return () => el.close();
  }, []);

  function dismiss() {
    if (!busy && (!dirty || confirm("未确认的方案不会保存，确定关闭？"))) close();
  }
  function switchTab(next: boolean) {
    setTesting(next);
    setNotice("");
    setError("");
    if (next) void perform("正在读取报告…", loadHistory);
  }
  function propose() {
    if (!review || !confirm("将向模型发送设计说明、对象和交互、画框与对象 ID、坐标、样式与素材路径，不上传图片或代码。可能产生费用，继续生成候选方案？")) return;
    void perform("正在生成候选方案…", async () => {
      const candidate = await api<string>("suggest", { ...params, revision: review.revision });
      setText(candidate);
      setEditing(true);
      setNotice("候选已生成，请核对规则与用例。尚未写入项目。");
    });
  }
  function save() {
    if (!review || (review.text !== null && !confirm("确认后将替换已有方案，并停止该项目的原型试玩。继续？"))) return;
    void perform("正在校验方案并回放用例…", async () => {
      showPlan(await api<Review>("confirm", params, { text, etag: review.etag }));
      setRun(undefined);
      setNotice("验收通过，已保存到 development/plan.json。");
      await refresh();
    });
  }
  function generate() {
    void perform("正在验收并构建原型…", async () => {
      try {
        if (service) await api("stop", { id: service.id });
        await api("launch", { ...params, tool: "prototype" });
      } finally { await refresh(); }
    });
  }
  function test(replay: boolean) {
    void perform(replay ? "正在复现历史报告…" : "正在重复运行用例…", async () => {
      setRun(undefined);
      const report = replay ? await api<TestRun>("replay", { ...params, report: selected })
        : await api<TestRun>("test", params);
      setRun(report);
      if (!replay) await loadHistory();
      setSelected(report.name);
    });
  }

  return <dialog ref={dialog} className="workflow" aria-labelledby="workflow-title"
    onCancel={e => { e.preventDefault(); dismiss(); }}>
    <div className="workflow-head">
      <div><h2 id="workflow-title">{project.name}</h2><p>{project.id}</p></div>
      <button disabled={!!busy} onClick={dismiss} aria-label="关闭面板">×</button>
    </div>
    {!project.playable && <div className="workflow-tabs">
      <button aria-pressed={!testing} disabled={!!busy} onClick={() => switchTab(false)}>开发原型</button>
      <button aria-pressed={testing} disabled={!!busy} onClick={() => switchTab(true)}>自动测试</button>
    </div>}
    <div className="workflow-body">
      {error && <p role="alert" className="warning">{error}</p>}
      {(notice || busy) && <p className="progress" role="status">{busy || notice}</p>}
      {!testing && review && <>
        <div className="workflow-row">
          <h3>开发方案</h3>
          <span className={ready ? "good" : "muted"}>{dirty ? "待确认" : ready ? "已确认" : review.problem ? "需更新" : "尚无方案"}</span>
        </div>
        {review.problem && !dirty && <p className="warning">{review.problem}</p>}
        {info?.problem !== undefined ? <p className="warning">{info.problem}</p> : info ? <div className="rules">
          <strong>{info.goal}</strong><p>{info.controls}</p>
          <ul>{info.rules.map((rule, i) => <li key={i}>{rule}</li>)}</ul>
          <p>{info.details} · {info.cases} 条验收用例</p>
        </div> : <p>{text ? "请检查 JSON 格式和方案字段。" : "将设计任务交给编程助手，把返回的 JSON 方案粘贴到下方，核对后再确认。"}</p>}
        {info?.layout && <LayoutReview layout={info.layout} />}
        <div className="workflow-row actions-row">
          <button disabled={!!busy} onClick={() => perform("正在复制…", async () => {
            await navigator.clipboard.writeText(review.brief);
            setNotice("设计任务已复制，可交给编程助手。");
          })}>复制设计任务</button>
          <button disabled={!!busy || dirty || !review.online} onClick={propose}>AI 生成方案</button>
          <button disabled={!!busy} aria-expanded={editing} onClick={() => setEditing(!editing)}>
            {editing ? "收起 JSON" : text ? "查看或编辑 JSON" : "粘贴方案"}</button>
        </div>
        {!review.online && <p className="muted">未配置模型，可使用离线交接。</p>}
        {editing && <>
          <details><summary>设计任务与当前版本</summary><pre>{review.brief}</pre></details>
          <textarea aria-label="开发方案 JSON" value={text} spellCheck={false} disabled={!!busy}
            onChange={e => setText(e.target.value)} placeholder="粘贴完整的开发方案 JSON" />
        </>}
        {dirty ? <div className="workflow-row end">
          <button disabled={!!busy} onClick={() => showPlan(review)}>放弃更改</button>
          <button className="primary" disabled={!!busy || !text.trim()} onClick={save}>验收并确认方案</button>
        </div> : ready && <div className="workflow-row end">
          <button className={service ? "" : "primary"} disabled={!!busy} onClick={generate}>{service ? "重新生成" : "生成原型"}</button>
          {service && <a className="primary" href={service.url} target="_blank" rel="noreferrer">打开试玩 ↗</a>}
        </div>}
        {service && <p className="location">当前试玩版本：{service.output} · src/ 源码，web/ 发布包</p>}
      </>}
      {testing && <>
        <div className="workflow-row">
          <h3>固定输入回放</h3>
          <button className="primary" onClick={() => test(false)} disabled={!!busy || !ready}>运行测试</button>
        </div>
        {!ready && <p className="warning">请先确认当前设计的开发方案，再运行新测试。</p>}
        {run && <Results run={run} />}
        {!run && !busy && !history.length && <p className="empty">暂无报告。运行测试后可查看每条用例的检查点。</p>}
        {!!history.length && <div className="report-picker">
          <label htmlFor="history">历史报告</label>
          <select id="history" value={selected} disabled={!!busy} onChange={e => setSelected(e.target.value)}>
            {history.map(file => <option key={file.name} value={file.name}>
              {new Date(file.time).toLocaleString("zh-CN", { hour12: false })} · {file.name.slice(7, 15)}
            </option>)}
          </select>
          <button onClick={() => test(true)} disabled={!!busy || !selected}>复现并查看</button>
        </div>}
      </>}
    </div>
  </dialog>;
}
