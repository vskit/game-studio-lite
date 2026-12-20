import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Project, Service, State } from "./server.js";
import { api } from "./api.js";
import { Workflow } from "./Workflow.js";
import "./style.css";

const paths = {
  plus: "M12 4v16M4 12h16",
  refresh: "M20 10a8 8 0 1 0-2 7M20 4v6h-6",
  search: "M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0ZM15.3 15.3 21 21",
  folder: "M3 6a2 2 0 0 1 2-2h4l3 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM3 10h18",
  pen: "m4 16-1 5 5-1L21 7l-4-4ZM14 6l4 4",
  play: "M6 4.6a1 1 0 0 1 1.5-.9l12 7.4a1 1 0 0 1 0 1.8l-12 7.4a1 1 0 0 1-1.5-.9Z",
  cube: "m12 2 9 5v10l-9 5-9-5V7ZM3 7l9 5 9-5m-9 5v10M8 4.5l9 5",
  activity: "M2 12h5l3-9 4 18 3-9h5",
  code: "m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16",
  open: "M14 4h6v6m0-6-9 9m-1-8H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5",
  stop: "M6 6h12v12H6Z",
  close: "m6 6 12 12M6 18 18 6",
};

function Icon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"
    fill={name === "play" || name === "stop" ? "currentColor" : "none"}
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}

const tools = { designer: "Designer", play: "游戏试玩", preview: "构建预览", prototype: "原型试玩" };
const filters = ["全部项目", "我的项目", "示例项目"];
const covers: Record<string, string> = {
  "examples/sprout": "sprout", "examples/route-map": "routes", "examples/minimal": "minimal",
  "examples/scene-flow": "signals",
};

function App() {
  const [state, setState] = useState<State>();
  const [offline, setOffline] = useState(false);
  const [filter, setFilter] = useState(0);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [selected, setSelected] = useState<Project>();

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
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  async function launch(tool: Service["tool"], project = "") {
    setBusy(tool === "preview" ? "正在准备构建预览…" : `正在启动 ${tools[tool]}…`);
    setMessage("");
    try {
      const service = await api<Service>("launch", { tool, project });
      window.open(service.url, "_blank", "noopener,noreferrer");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "启动失败");
    } finally {
      await refresh();
      setBusy("");
    }
  }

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
  const services = state?.services ?? [];
  const visible = projects.filter(p => (!filter || p.id.startsWith(filter === 1 ? "games/" : "examples/"))
    && `${p.name} ${p.id}`.toLowerCase().includes(query.trim().toLowerCase()));
  const disabled = !!busy || offline || !state;

  function card(p: Project) {
    const preview = services.some(s => s.project === p.id && s.tool === "preview");
    return <article key={p.id}>
      <div className={`cover ${covers[p.id] ?? "draft"}`} aria-hidden="true" />
      <div className="details">
        <h3 title={p.name}>{p.name}</h3>
        <div className="path"><Icon name="folder" /><span title={p.id}>{p.id}</span></div>
        {p.error ? <p className="error">{p.error}</p> : <div className={`actions${p.playable ? " game-actions" : ""}`}>
          <button disabled={disabled} onClick={() => launch("designer", p.id)}>
            <Icon name="pen" />打开设计
          </button>
          {!p.playable && p.designed && <button className="primary" disabled={disabled} onClick={() => setSelected(p)}>
            <Icon name="code" />开发与测试
          </button>}
          {p.playable && <>
            <button disabled={disabled} onClick={() => launch("preview", p.id)}
              title={preview ? "打开已构建的版本，停止服务后可重新构建" : "校验素材并构建到 dist，打开预览"}>
              <Icon name="cube" />预览
            </button>
            <button disabled={disabled} onClick={() => setSelected(p)}>
              <Icon name="activity" />测试
            </button>
            <button disabled={disabled} className="primary" onClick={() => launch("play", p.id)}>
              <Icon name="play" />试玩
            </button>
          </>}
        </div>}
      </div>
    </article>;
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
      <div className="heading">
        <h1>项目库</h1>
        <label className="search"><Icon name="search" />
          <input type="search" aria-label="搜索项目" placeholder="搜索项目…" value={query}
            onChange={e => setQuery(e.target.value)} />
        </label>
        <button className="primary" disabled={disabled} onClick={() => launch("designer")}>
          <Icon name="plus" />新建设计
        </button>
      </div>
      <nav aria-label="项目分类">
        {filters.map((name, index) => <button key={name} aria-pressed={filter === index}
          onClick={() => setFilter(index)}>{name}</button>)}
        <button className="refresh" aria-label="刷新项目和服务" title="刷新项目和服务"
          disabled={!!busy} onClick={refresh}><Icon name="refresh" /></button>
      </nav>
      {offline && <p role="alert" className="error">无法连接工作台，请确认启动窗口仍在运行，然后点击刷新。</p>}
      {message && <div className="notice" role="alert">{message}
        <button aria-label="关闭提示" onClick={() => setMessage("")}><Icon name="close" /></button>
      </div>}
      {visible.length ? <section className="grid" aria-label="项目">{visible.map(card)}</section>
        : !offline && <p className="empty">{!state ? "正在读取项目…" : query.trim() ? "没有找到匹配的项目" :
          "暂无项目，点击「新建设计」开始创作，保存后会显示在这里。"}</p>}
      <section className="services">
        <h2><Icon name="activity" />运行中的服务<span>{services.length}</span></h2>
        {services.length === 0 && <p className="empty">暂无运行中的服务，启动设计或试玩后可在这里管理。</p>}
        {services.map(s => <div className="service" key={s.id}>
          <strong>{tools[s.tool]}</strong>
          <span>{projects.find(p => p.id === s.project)?.name ?? (s.project || "我的设计")}</span>
          <code>{new URL(s.url).host}</code>
          <a href={s.url} target="_blank" rel="noreferrer"><Icon name="open" />打开</a>
          <button disabled={disabled} onClick={() => stop(s)}><Icon name="stop" />停止</button>
        </div>)}
      </section>
    </main>
    {selected && <Workflow project={selected} refresh={refresh} close={() => setSelected(undefined)}
      service={services.find(s => s.project === selected.id && s.tool === "prototype")} />}
  </>;
}

createRoot(document.getElementById("root")!).render(<App />);
