import { useEffect, useMemo, useRef, useState } from "react";
import { createLayoutView, resolveLayout, type Frames } from "@game-studio-lite/developer/layout";
import { readBranches } from "@game-studio-lite/developer/branches";
import { api } from "./api.js";
import { BranchEditor } from "./BranchEditor.js";
import type { History, Project, Review, Service, TestRun } from "./server.js";
import "./workflow.css";

interface Props {
  project: Project;
  service: Service | undefined;
  refresh(): Promise<void>;
  offline: boolean;
}

const stages = [
  ["design", "设计", "m4 16-1 5 5-1L21 7l-4-4ZM14 6l4 4"],
  ["develop", "开发", "m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16"],
  ["test", "测试", "M2 12h5l3-9 4 18 3-9h5"],
  ["publish", "发布", "M12 16V3m-6 6 6-6 6 6M4 15v5h16v-5"],
] as const;
type Stage = typeof stages[number][0];

export function progressLabel(p: Project) {
  if (p.release) return "已打包";
  if (p.check) return p.check.ok ? "测试通过" : "测试未通过";
  if (p.ready) return "可试玩";
  if (p.problem) return "方案待更新";
  return p.designed ? "待开发" : "待设计";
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

function Player({ url, name, close }: { url: string; name: string; close(): void }) {
  const player = useRef<HTMLDialogElement>(null);
  useEffect(() => { player.current!.showModal(); }, []);
  return <dialog className="player" ref={player} aria-label={`${name} 试玩`} onClose={close}>
    <div className="workflow-row"><h3>{name}</h3><button onClick={() => player.current?.close()}>结束试玩</button></div>
    <iframe src={url} title={`${name} 试玩`} onLoad={e => e.currentTarget.focus()} />
  </dialog>;
}

export function Workflow({ project, service, refresh, offline }: Props) {
  const [player, setPlayer] = useState("");
  const [stage, setStage] = useState<Stage>(() => stages.find(([key]) => `#${key}` === location.hash)?.[0] ?? "design");
  const [branching, setBranching] = useState(false);
  const [review, setReview] = useState<Review>();
  const [text, setText] = useState("");
  const [editing, setEditing] = useState(false);
  const [reports, setReports] = useState<History>([]);
  const [selected, setSelected] = useState("");
  const [run, setRun] = useState<TestRun>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const params = { project: project.id };
  const dirty = text !== (review?.text ?? "");
  const ready = project.ready && !dirty && !branching;
  const disabled = offline || !!busy;
  const statuses = [project.designed ? "已有设计" : "待设计",
    dirty || branching ? "草稿" : project.playable ? "源码项目" : project.ready ? "已确认" : project.problem ? "需更新" : "待开发",
    project.check ? project.check.ok ? "已通过" : "未通过" : "待测试", project.release ? "已打包" : "待发布"];
  const info = useMemo(() => summary(text, review?.frames ?? []), [text, review]);
  const branches = useMemo(() => readBranches(text), [text]);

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
    setReports(files);
    setSelected(files[0]?.name ?? "");
  }
  function showPlan(plan: Review) {
    setReview(plan);
    setText(plan.text ?? "");
    setEditing(false);
  }
  useEffect(() => {
    document.title = `${project.name} · Game Studio Lite`;
  }, [project.name]);
  useEffect(() => {
    if (!dirty && !branching && stage === "develop" && !project.playable && project.designed &&
      (!review || `${review.revision}:${review.etag}` !== project.version)) {
      void perform("正在读取方案…", async () => showPlan(await api<Review>("plan", params)));
    }
    if (stage === "test") void perform("正在读取报告…", loadHistory);
  }, [stage, project.version, branching]);
  useEffect(() => {
    if (!dirty && !branching) return;
    const guard = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true; };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty, branching]);

  function switchTab(next: Stage) {
    if (next === stage) return;
    if (branching && !confirm("离开后将丢弃未生成的分支，确定离开？")) return;
    setBranching(false);
    setStage(next);
    history.replaceState(null, "", `#${next}`);
    setNotice("");
    setError("");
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
  function launch(design: boolean) {
    const tool = design ? "designer" : project.playable ? "play" : "prototype";
    void perform(design ? "正在打开 Designer…" : "正在准备试玩…", async () => {
      const result = await api<Service>("launch", { ...params, tool });
      if (design) location.assign(result.url);
      else setPlayer(result.url);
      await refresh();
    });
  }
  function test(replay: boolean) {
    void perform(replay ? "正在复现历史报告…" : "正在重复运行用例…", async () => {
      setRun(undefined);
      const report = replay ? await api<TestRun>("replay", { ...params, report: selected })
        : await api<TestRun>("test", params);
      setRun(report);
      if (!replay) await Promise.all([loadHistory(), refresh()]);
      setSelected(report.name);
    });
  }

  function publish() {
    void perform("正在重新测试并打包网页…", async () => {
      try {
        const result = await api<{ passed: number; files: string[] }>("publish", params);
        setNotice(`${result.passed} 条测试通过，已校验包内 ${result.files.length} 个文件。解压后可部署到静态网站。`);
      } finally {
        setRun(undefined);
        await refresh();
      }
    });
  }

  return <section className="workflow">
    <a className="crumb" href="/">← 项目库</a>
    <div className="workflow-head">
      <div><h1>{project.name}</h1><details><summary>项目目录</summary><p>{project.id}</p></details></div>
      <button className="primary" disabled={disabled || !ready}
        title={ready ? "试玩当前版本" : "先在开发阶段确认方案"} onClick={() => launch(false)}>
        <svg width="16" height="16" aria-hidden="true" viewBox="0 0 16 16"><path d="M3 1 15 8 3 15Z" fill="currentColor" /></svg>试玩
      </button>
    </div>
    {player && <Player url={player} name={project.name} close={() => setPlayer("")} />}
    <div className="pipeline" role="group" aria-label="项目阶段">
      {stages.map(([key, name, path], i) => <button key={key} aria-pressed={stage === key}
        disabled={!!busy} onClick={() => switchTab(key)}>
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>
        <span>{name}<small>{statuses[i]}</small></span>
      </button>)}
    </div>
    <div className="workflow-body">
      {error && <p role="alert" className="warning">{error}</p>}
      {(notice || busy) && <p className="progress" role="status">{busy || notice}</p>}
      {dirty && stage !== "develop" && <p className="warning">开发方案尚未确认，返回「开发」确认或放弃更改。</p>}
      {stage === "design" && <>
        <div className="workflow-row">
          <h3>游戏设计</h3>
          <button className={project.designed ? "" : "primary"} disabled={disabled || dirty} onClick={() => launch(true)}>
            打开 Designer</button>
        </div>
        <div className="design-brief">
          <strong>设计说明</strong>
          <p>{project.notes?.trim() || (project.objects ? "已有草图，可在 Designer 补充玩法说明。" :
            "从一句玩法描述或一张草图开始。保存后回到这里，就可以制作可试玩的版本。")}</p>
          <div>{project.objects} 个画布对象　·　{project.assets} 个素材引用</div>
        </div>
        <div className="workflow-row end">
          {project.id.startsWith("examples/") && <span className="muted">保存设计会直接修改此示例。</span>}
          {(project.designed || project.playable) && <button className="primary" disabled={!!busy}
            onClick={() => switchTab("develop")}>进入开发 →</button>}
        </div>
      </>}
      {stage === "develop" && project.playable && <>
        <h3>源码开发</h3>
        <p>这个项目使用独立游戏源码。修改 <code>{project.id}/src/</code> 后可直接试玩。设计稿不会自动改写源码。</p>
        <div className="workflow-row end"><button className="primary" onClick={() => switchTab("test")}>进入测试 →</button></div>
      </>}
      {stage === "develop" && !project.playable && !project.designed && !dirty && <>
        <h3>还没有设计内容</h3><p>先保存设计说明或草图，再制作游戏。</p>
        <div><button onClick={() => switchTab("design")}>返回设计</button></div>
      </>}
      {stage === "develop" && review && (project.designed || dirty) && <>
        {branching ? <BranchEditor title={branches?.title ?? project.name} notes={project.notes ?? ""} revision={review.revision}
          initial={branches?.scenes}
          onCancel={() => setBranching(false)} onCreate={value => {
            setText(value); setBranching(false); setEditing(false); setNotice("请核对下面的分支规则，然后验收并确认方案。");
          }} /> : <>
        <div className="workflow-row">
          <h3>开发方案</h3>
          <span className={ready ? "good" : "muted"}>{dirty ? "待确认" : ready ? "已确认" : review.problem ? "需更新" : "尚无方案"}</span>
        </div>
        {review.problem && !dirty && <p className="warning">{review.problem}</p>}
        {info?.problem !== undefined ? <p className="warning">{info.problem}</p> : info ? <div className="rules">
          <strong>{info.goal}</strong><p>{info.controls}</p>
          <ul>{info.rules.map((rule, i) => <li key={i}>{rule}</li>)}</ul>
          <p>{info.details} · {info.cases} 条验收用例</p>
        </div> : <p>{text ? "请检查 JSON 格式和方案字段。" : "用场景和选项制作分支游戏，或让 AI 根据设计编排玩法。确认方案后即可试玩。"}</p>}
        {info?.layout && <LayoutReview layout={info.layout} />}
        <div className="workflow-row actions-row">
          <button className={text ? "" : "primary"} disabled={disabled || (dirty && !branches)} onClick={() => {
            setNotice(""); setError(""); setBranching(true);
          }}>{branches ? "编辑分支" : text ? "新建分支方案" : "制作分支游戏"}</button>
          {review.online && <button disabled={disabled || dirty} onClick={propose}>AI 生成方案</button>}
          <button disabled={!!busy} onClick={() => perform("正在复制…", async () => {
            await navigator.clipboard.writeText(review.brief);
            setNotice("设计任务已复制，可交给编程助手。");
          })}>复制设计任务</button>
          <button disabled={!!busy} aria-expanded={editing} onClick={() => setEditing(!editing)}>
            {editing ? "收起 JSON" : text ? "查看或编辑 JSON" : "粘贴方案"}</button>
        </div>
        {!review.online && !text && <p className="muted">未配置模型。也可以把设计任务发给编程助手，再粘贴它返回的 JSON。</p>}
        {editing && <>
          <details><summary>设计任务与当前版本</summary><pre>{review.brief}</pre></details>
          <textarea className="plan-json" aria-label="开发方案 JSON" value={text} spellCheck={false} disabled={!!busy}
            onChange={e => setText(e.target.value)} placeholder="粘贴完整的开发方案 JSON" />
        </>}
        {dirty ? <div className="workflow-row end">
          <button disabled={!!busy} onClick={() => showPlan(review)}>放弃更改</button>
          <button className="primary" disabled={disabled || !text.trim()} onClick={save}>验收并确认方案</button>
        </div> : ready && <div className="workflow-row end">
          <button className="primary" disabled={!!busy} onClick={() => switchTab("test")}>进入测试 →</button>
        </div>}
        {service && <p className="location">试玩源码：{service.output}/src/</p>}
        </>}
      </>}
      {stage === "test" && <>
        <div className="workflow-row">
          <h3>固定输入回放</h3>
          <button className="primary" onClick={() => test(false)} disabled={disabled || !ready}>运行测试</button>
        </div>
        {!ready && !dirty && <p className="warning">请先确认当前设计的开发方案，再运行新测试。 <button onClick={() => switchTab("develop")}>返回开发</button></p>}
        {run && (run.reproduced !== undefined || project.check?.name !== run.name) && <strong>历史报告 · 不代表当前版本</strong>}
        {run && <Results run={run} />}
        {!run && !busy && <p className="empty">{project.check ? `最近一次测试${project.check.ok ? "通过" : "未通过"} · ${new Date(project.check.time).toLocaleString("zh-CN")}` :
          "当前版本暂无报告。运行测试后可查看每条用例的检查点。"}</p>}
        {!!reports.length && <div className="report-picker">
          <label htmlFor="history">历史报告</label>
          <select id="history" value={selected} disabled={!!busy} onChange={e => setSelected(e.target.value)}>
            {reports.map(file => <option key={file.name} value={file.name}>
              {new Date(file.time).toLocaleString("zh-CN", { hour12: false })} · {file.name.slice(7, 15)}
            </option>)}
          </select>
          <button onClick={() => test(true)} disabled={!!busy || !selected}>复现并查看</button>
        </div>}
        {project.check?.ok && ready && <div className="workflow-row end">
          <button disabled={!!busy} onClick={() => switchTab("publish")}>进入发布 →</button></div>}
      </>}
      {stage === "publish" && <>
        <h3>Web 发布包</h3>
        <p>Publisher 将检查素材、重新运行测试，再构建并校验静态网站。ZIP 保存在本地，不会自动上传。</p>
        {!ready && !dirty && <div><button onClick={() => switchTab("develop")}>先完成开发</button></div>}
        {project.archive && <div className="rules">
          <strong>{project.archive.legacy ? "旧版发布包" : "最近一次打包"} · {(project.archive.bytes / 1024).toFixed(1)} KiB</strong>
          <p>{new Date(project.archive.createdAt).toLocaleString("zh-CN", { hour12: false })}</p>
          <details><summary>文件位置与校验值</summary>
            <p className="location">{project.id}/{project.archive.output}</p>
            <p className="location">SHA-256：{project.archive.sha256}</p>
          </details>
        </div>}
        <div className="workflow-row end">
          <button className={project.release ? "" : "primary"} disabled={disabled || !ready} onClick={publish}>
            {project.release ? "重新测试并打包" : "测试并生成发布包"}</button>
          {project.release && <a className="primary" download href={`/api/download?${new URLSearchParams({ ...params, file: project.release })}`}>下载 ZIP</a>}
        </div>
      </>}
    </div>
  </section>;
}
