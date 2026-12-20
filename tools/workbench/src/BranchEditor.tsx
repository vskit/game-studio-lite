import { useState } from "react";
import { createBranchPlan, maxBranches, type BranchScene } from "@game-studio-lite/developer/branches";
import "./branch.css";

interface Props {
  title: string;
  notes: string;
  initial: BranchScene[] | undefined;
  revision: string;
  onCreate: (text: string) => void;
  onCancel: () => void;
}

const blankChoice = () => ({ label: "", to: null, result: "" });

export function BranchEditor({ title, notes, revision, initial, onCreate, onCancel }: Props) {
  const [name, setName] = useState(title);
  const [scenes, setScenes] = useState<BranchScene[]>(() => initial ?? [
    { prompt: notes.trim().split(/\r?\n/, 1)[0]!, choices: [blankChoice(), blankChoice()] },
  ]);
  const [error, setError] = useState("");
  const count = scenes.reduce((sum, s) => sum + s.choices.length, 0);

  function edit(change: (draft: BranchScene[]) => void) {
    const draft = structuredClone(scenes);
    change(draft);
    setScenes(draft);
    setError("");
  }

  function destination(i: number, j: number, value: string) {
    edit(draft => {
      const choice = draft[i]!.choices[j]!;
      if (value === "new") {
        choice.to = draft.length;
        draft.push({ prompt: choice.result, choices: [blankChoice()] });
      } else {
        choice.to = value === "" ? null : Number(value);
      }
    });
  }

  function removeScene(i: number) {
    edit(draft => {
      const removed = draft.splice(i, 1)[0]!;
      for (const scene of draft) for (const choice of scene.choices) {
        if (choice.to === i) {
          choice.to = null;
          choice.result = removed.prompt;
        } else if (choice.to !== null && choice.to > i) choice.to--;
      }
    });
  }

  function create() {
    let candidate: string;
    try { candidate = createBranchPlan(name, scenes, revision); }
    catch (e) { setError(e instanceof Error ? e.message : "请检查分支内容。"); return; }
    onCreate(candidate);
  }

  return <div className="branch-editor">
    <label>游戏标题
      <input value={name} placeholder="给游戏起个名字" onChange={e => { setName(e.target.value); setError(""); }} />
    </label>
    <p>{!initial && notes.trim() && "开场已带入设计说明首行，可改写。"}每个操作可以直接显示结果，也可以在「去向」中新建场景，继续选择。</p>
    {scenes.map((scene, i) => <div key={i} className="branch-scene">
      <div className="branch-row">
        <strong>场景 {i + 1}{i === 0 && " · 开场"}</strong>
        {i > 0 && <button type="button" onClick={() => removeScene(i)}
          aria-label={`删除场景 ${i + 1}`} title="原有跳转将改为显示该场景的文字">删除场景</button>}
      </div>
      <label>场景文字
        <textarea rows={2} value={scene.prompt} placeholder="玩家看到了什么？需要做什么决定？"
          onChange={e => edit(d => { d[i]!.prompt = e.target.value; })} />
      </label>
      {scene.choices.map((choice, j) => <div className="branch-choice" key={j}>
        <label>操作 {j + 1}
          <input value={choice.label} placeholder="按钮文字"
            onChange={e => edit(d => { d[i]!.choices[j]!.label = e.target.value; })} />
        </label>
        <label>去向
          <select value={choice.to ?? ""} onChange={e => destination(i, j, e.target.value)}>
            <option value="">显示结果</option>
            {scenes.map((s, k) => k !== i && <option key={k} value={k}>场景 {k + 1} · {s.prompt.trim().slice(0, 14) || "待填写"}</option>)}
            <option value="new" disabled={count >= maxBranches}>＋ 新建场景</option>
          </select>
        </label>
        {choice.to === null && <label className="branch-result">结果
          <input value={choice.result} placeholder="选择后发生了什么？"
            onChange={e => edit(d => { d[i]!.choices[j]!.result = e.target.value; })} />
        </label>}
        {scene.choices.length > 1 && <button type="button" aria-label={`删除场景 ${i + 1} 的分支 ${j + 1}`}
          onClick={() => edit(d => d[i]!.choices.splice(j, 1))}>删除</button>}
      </div>)}
      <div className="branch-row">
        <button type="button" disabled={count >= maxBranches} onClick={() => edit(d => d[i]!.choices.push(blankChoice()))}>＋ 添加分支</button>
        <span>共 {count} / {maxBranches} 个分支</span>
      </div>
    </div>)}
    {error && <p role="alert">{error}</p>}
    <div className="branch-row">
      <button type="button" onClick={onCancel}>取消</button>
      <button type="button" className="primary" onClick={create}>生成候选方案</button>
    </div>
  </div>;
}
