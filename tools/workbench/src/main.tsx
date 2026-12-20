import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Project, Service, State } from "./server.js";
import { api } from "./api.js";
import { Workflow, progressLabel } from "./Workflow.js";
import "./style.css";

const paths = {
  plus: "M12 4v16M4 12h16",
  refresh: "M20 10a8 8 0 1 0-2 7M20 4v6h-6",
  search: "M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0ZM15.3 15.3 21 21",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  stop: "M6 6h12v12H6Z",
  close: "m6 6 12 12M6 18 18 6",
};

function Icon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"
    fill={name === "stop" ? "currentColor" : "none"}
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}

const tools = { designer: "Designer", play: "试玩", preview: "试玩", prototype: "试玩" };
const filters = ["全部项目", "我的项目", "示例项目"];
const covers: Record<string, string> = {
  "examples/sprout": "sprout", "examples/route-map": "routes", "examples/minimal": "minimal",
  "examples/scene-flow": "signals", "examples/mint-garden": "garden", "examples/star-port": "port",
};
const projectId = new URLSearchParams(location.search).get("project");
const projectUrl = (id: string) => `/?project=${encodeURIComponent(id)}`;

function NewProject({ close }: { close(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { dialog.current!.showModal(); }, []);
  async function create() {
    setBusy(true);
    try {
      const { id } = await api<{ id: string }>("create", {}, { name, notes });
      location.assign(projectUrl(id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "创建失败，请重试");
      setBusy(false);
    }
  }
  return <dialog ref={dialog} aria-labelledby="new-title" onCancel={e => busy ? e.preventDefault() : close()}>
    <form onSubmit={e => { e.preventDefault(); if (!busy && name.trim()) void create(); }}>
      <h2 id="new-title">新建项目</h2>
      <label>项目名称<input autoFocus required maxLength={100} placeholder="给游戏起个名字" value={name}
        onChange={e => setName(e.target.value)} /></label>
      <label>设计说明（选填）<textarea rows={4} maxLength={10000} placeholder="玩家要做什么？怎样算成功？也可以稍后在 Designer 里画出来。"
        value={notes} onChange={e => setNotes(e.target.value)} /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <footer><button type="button" disabled={busy} onClick={close}>取消</button>
        <button type="submit" className="primary" disabled={busy || !name.trim()}>{busy ? "创建中…" : "创建项目"}</button></footer>
    </form>
  </dialog>;
}

function App() {
  const [state, setState] = useState<State>();
  const [offline, setOffline] = useState(false);
  const [filter, setFilter] = useState(0);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [creating, setCreating] = useState(false);

  async function refresh() {
    try {
      setState(await api<State>("state"));
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }

  useEffect(() => {
    void refresh();
    const onFocus = () => { void refresh(); };
    window.addEventListener("focus", onFocus);
    window.addEventListener("pageshow", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pageshow", onFocus);
    };
  }, []);

  async function stop(service: Service) {
    if (service.tool === "designer" && !confirm("停止后，已打开的 Designer 将无法保存。确认已保存所有设计？")) return;
    setBusy(`正在停止 ${tools[service.tool]}…`);
    setMessage("");
    try {
      await api("stop", { id: service.id });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "停止失败");
    } finally {
      await refresh();
      setBusy("");
    }
  }

  const projects = state?.projects ?? [];
  const selected = projects.find(p => p.id === projectId);
  const services = (state?.services ?? []).filter(s => !projectId || s.project === projectId);
  const visible = projects.filter(p => (!filter || p.id.startsWith(filter === 1 ? "games/" : "examples/"))
    && `${p.name} ${p.id}`.toLowerCase().includes(query.trim().toLowerCase()));
  const disabled = !!busy || offline || !state;

  function card(p: Project) {
    return <a key={p.id} className="project-card" href={projectUrl(p.id)} title={p.id}>
      <div className={`cover ${covers[p.id] ?? "draft"}`} aria-hidden="true">
        {!covers[p.id] && <strong>{Array.from(p.name)[0]}</strong>}
      </div>
      <div className="details">
        <h3 title={p.name}>{p.name}</h3>
        <div className="path">{p.id.startsWith("examples/") ? "示例" : "我的项目"} · {p.error ? "读取失败" : progressLabel(p)}
          <Icon name="arrow" /></div>
      </div>
    </a>;
  }

  return <>
    <header><div className="wrap">
      <svg width="34" height="34" viewBox="0 0 36 36" aria-hidden="true">
        <rect width="36" height="36" rx="10" fill="#6554e7" />
        <path d="m7 14 11-7 11 7-11 7Z" fill="white" />
        <path d="m7 19 11 7 11-7M7 24l11 7 11-7" fill="none" stroke="#c6c1ff" strokeWidth="2" />
      </svg>
      <strong>Game Studio Lite</strong><span className="label">工作台</span>
      <span className={`status ${offline ? "offline" : ""}`} role="status">
        {offline ? "连接中断" : busy || (state ? "本地已连接" : "连接中…")}
      </span>
    </div></header>
    <main className="wrap">
      {offline && <div role="alert" className="notice">无法连接工作台，请确认启动窗口仍在运行。<button onClick={refresh}>重试</button></div>}
      {message && <div className="notice" role="alert">{message}
        <button aria-label="关闭提示" onClick={() => setMessage("")}><Icon name="close" /></button>
      </div>}
      {projectId ? <>
        {selected && !selected.error ? <Workflow project={selected} refresh={refresh} offline={offline}
          service={services.find(s => s.tool === (selected.playable ? "play" : "prototype"))} />
          : <div className="empty">{!state ? "正在读取项目…" : selected?.error ?? "找不到项目，可能已移动或删除。"} <a href="/">返回项目库</a></div>}
      </> : <>
      <div className="heading">
        <h1>项目库</h1>
        <label className="search"><Icon name="search" />
          <input type="search" aria-label="搜索项目" placeholder="搜索项目…" value={query}
            onChange={e => setQuery(e.target.value)} />
        </label>
        <button className="primary" disabled={disabled} onClick={() => setCreating(true)}>
          <Icon name="plus" />新建项目
        </button>
      </div>
      <nav aria-label="项目分类">
        {filters.map((name, index) => <button key={name} aria-pressed={filter === index}
          onClick={() => setFilter(index)}>{name}</button>)}
        <button className="refresh" aria-label="刷新项目和服务" title="刷新项目和服务"
          disabled={!!busy} onClick={refresh}><Icon name="refresh" /></button>
      </nav>
      {visible.length ? <section className="grid" aria-label="项目">{visible.map(card)}</section>
        : !offline && <p className="empty">{!state ? "正在读取项目…" : query.trim() ? "没有找到匹配的项目" :
          "暂无项目，点击「新建项目」开始创作。"}</p>}
      {creating && <NewProject close={() => setCreating(false)} />}
      </>}
      {!!services.length && <details className="services">
        <summary>管理本地服务（{services.length}）</summary>
        {services.map(s => <div className="service" key={s.id}>
          <strong>{tools[s.tool]}</strong>
          <span>{projects.find(p => p.id === s.project)?.name ?? (s.project || "我的设计")}</span>
          <code>{new URL(s.url).host}</code>
          <button disabled={disabled} onClick={() => stop(s)}><Icon name="stop" />停止</button>
        </div>)}
      </details>}
    </main>
  </>;
}

createRoot(document.getElementById("root")!).render(<App />);
