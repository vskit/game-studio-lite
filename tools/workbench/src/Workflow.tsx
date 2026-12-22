import { useEffect, useRef, useState } from "react";
import { api } from "./api.js";
import type { Project, Service } from "./server.js";
import type { inspectMini, MiniPlatform } from "@game-studio-lite/publisher";
import "./workflow.css";

const labels = { unreviewed: "尚未核对", pending: "待确认", confirmed: "设计已确认", changed: "原稿已变更" };
const targets = { web: "Web", wechat: "微信小游戏", douyin: "抖音小游戏" };

export function progressLabel(project: Project) {
  if (project.archive) return "已有发布包";
  if (project.playable) return "可试玩";
  if (!project.designed) return "空白项目";
  return labels[project.alignment ?? "unreviewed"];
}

function Player({ url, close, name }: { url: string; close(): void; name: string }) {
  const modal = useRef<HTMLDialogElement>(null);
  useEffect(() => { modal.current?.showModal(); }, []);
  return <dialog className="player" ref={modal} onCancel={close} aria-label={`${name} 试玩`}>
    <div><strong>{name}</strong><button onClick={close}>结束试玩</button></div>
    <iframe title={`${name} 试玩`} src={url} sandbox="allow-scripts allow-same-origin allow-pointer-lock"
      onLoad={e => e.currentTarget.focus()} />
  </dialog>;
}

interface Props {
  project: Project;
  refresh(): Promise<void>;
  offline: boolean;
}

export function Workflow({ project, refresh, offline }: Props) {
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [player, setPlayer] = useState("");
  const [manual, setManual] = useState("");
  const [target, setTarget] = useState<"web" | MiniPlatform>("web");
  const [inspection, setInspection] = useState<Awaited<ReturnType<typeof inspectMini>>>();
  const disabled = !!busy || offline;
  const params = { project: project.id };
  const builtin = project.id === "examples/sprout";
  const confirmed = project.alignment === "confirmed";
  const archive = project.archive;

  async function run(title: string, task?: () => Promise<void>) {
    setBusy(title);
    setNotice("");
    setError("");
    setManual("");
    setInspection(undefined);
    try { await task?.(); }
    catch (err) { setError(err instanceof Error ? err.message : "操作失败，请刷新后重试"); }
    finally { await refresh(); setBusy(""); }
  }
  function launch(design: boolean) {
    return run(design ? "正在打开设计…" : "正在启动试玩…", async () => {
      const tool = design ? "designer" : builtin ? "play" : "site";
      const service = await api<Service>("launch", { ...params, tool });
      if (design) location.assign(service.url);
      else setPlayer(service.url);
    });
  }
  function copy() {
    return run("正在读取最新设计…", async () => {
      const text = await api<string>(confirmed ? "handoff" : "review", params);
      const task = confirmed && target !== "web"
        ? `本次交付目标为${targets[target]}，请适配平台并导出原生工程到 dist/${target}/，包含 project.config.json、game.js 和 game.json。无需上传。\n\n${text}`
        : text;
      try {
        await navigator.clipboard.writeText(task);
        setNotice(confirmed ? "已复制实现任务，可交给外部 Agent。" : "已复制提问。请将回复粘贴到 Designer 的「核对理解」。");
      } catch { setManual(task); }
    });
  }
  function publish() {
    return run("正在校验并打包…", async () => {
      await api("publish", params);
      setNotice("Web 包已生成，未上传到任何平台。");
    });
  }

  return <div className="project-home">
    <a href="/" className="back">← 项目库</a>
    <div className="heading">
      <h1>{project.name}</h1>
      <button disabled={disabled} onClick={() => run("刷新中…")}>刷新项目</button>
      {project.playable && <button disabled={disabled} className="primary" onClick={() => launch(false)}>试玩</button>}
    </div>
    <p className="directory">项目目录　<code>{project.id}/</code></p>
    {error && <p role="alert" className="notice">{error}</p>}
    {(busy || notice) && <p role="status" className="activity">{busy || notice}</p>}
    {manual && <textarea aria-label="手动复制给 Agent" rows={7} readOnly autoFocus onFocus={e => e.target.select()} value={manual} />}
    <div className="project-content">
      <section className="design-pane">
        <h2>设计稿 <span>{project.designed ? labels[project.alignment ?? "unreviewed"] : "空白"}</span></h2>
        <p className="original">{project.notes || (project.objects ? "玩法见画布中的对象与标注。" : "从一句话、一张参考图或一幅草图开始。")}</p>
        <p className="meta">{project.objects} 个画布对象　·　{project.assets} 个素材引用</p>
        <div className="actions">
          <button className="primary" disabled={disabled} onClick={() => launch(true)}>打开 Designer</button>
          {builtin && <small>保存会修改示例原稿</small>}
        </div>
        <div className="collaboration">
          <h2>与 Agent 协作</h2>
          <p>{!project.designed ? "写下创意后，可以先让 AI 复述你的想法。"
            : confirmed ? "只交接你确认的内容。由 Agent 选择引擎、实现游戏并验证玩法。"
            : project.alignment === "changed" ? "原稿已修改，上次确认不再适用。请在 Designer 复核变更。"
            : project.alignment === "pending" ? `已暂存 ${project.decisions} 条反馈。请在 Designer 回答问题并确认设计。`
            : "先让 AI 说说它的理解。把回复粘贴到 Designer，确认后再交给它实现。"}</p>
          {project.designed && <button disabled={disabled} onClick={copy}>{confirmed
            ? target === "web" ? "复制实现任务" : `复制${targets[target]}实现任务` : "复制核对提问"}</button>}
        </div>
      </section>
      <section className="delivery-pane">
        <h2>试玩与发布</h2>
        <div className="platforms" role="group" aria-label="交付平台">
          {(["web", "wechat", "douyin"] as const).map(key =>
            <button key={key} disabled={!!busy} aria-pressed={target === key} onClick={() => {
              setTarget(key); setError(""); setNotice(""); setManual(""); setInspection(undefined);
            }}>{targets[key]}</button>)}
        </div>
        {target !== "web" ? <>
          <p>请让 Agent 导出{targets[target]}工程。这里只检查入口和配置，不转换网页或上传代码。</p>
          <code className="entry">dist/{target}/</code>
          <button disabled={disabled} onClick={() => run("正在检查工程…", async () => {
            setInspection(await api("preflight", { ...params, target }));
          })}>检查小游戏工程</button>
          {inspection && <div className="mini-result" role="status">
            <p>入口检查通过 · {inspection.files} 个文件 · 目录 {(inspection.bytes / 1024).toFixed(1)} KB</p>
            {inspection.warnings.map(w => <p key={w}>{w}</p>)}
            <p>{inspection.next}</p>
          </div>}
        </> : <>
        <p>{builtin ? "云芽跳跳使用内置源码。打包会重新运行示例测试并构建游戏。"
          : project.playable ? "已找到可试玩的 Web 版本。每次试玩都会读取最新产物。"
          : "让 Agent 将游戏构建为独立静态站点，再刷新项目。无需指定引擎或导入开发方案。"}</p>
        {!builtin && <code className="entry">dist/site/index.html</code>}
        <p className="meta">发布只打包游戏文件，不包含设计稿，也不会自动上传。</p>
        <button disabled={disabled || !project.playable} onClick={publish}>{archive ? "重新打包" : "生成 Web 发布包"}</button>
        {archive && <div className="archive">
          <a href={`/api/download?${new URLSearchParams({ ...params, file: archive.output })}`}>下载 ZIP · {(archive.bytes / 1024).toFixed(1)} KB</a>
          <small>{new Date(archive.createdAt).toLocaleString("zh-CN")}</small>
        </div>}
        </>}
      </section>
    </div>
    {player && <Player name={project.name} url={player} close={() => setPlayer("")} />}
  </div>;
}
