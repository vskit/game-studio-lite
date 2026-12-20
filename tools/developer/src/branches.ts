import type { Game } from "./model.js";

export interface BranchScene {
  prompt: string;
  /** to 是从 0 开始的场景下标；null 表示显示 result 并结束。 */
  choices: { label: string; to: number | null; result: string }[];
}

// 每个分支独占一个操作，以保留各场景的按钮顺序。
export const maxBranches = 12;
const colors = ["#5746c6", "#127966", "#a84338", "#335cad"];
const sceneId = (i: number) => `scene${i + 1}`;

function text(value: string, field: string, limit: number) {
  const clean = value.trim();
  if (!clean) throw Error(`请填写${field}。`);
  if (clean.length > limit) throw Error(`${field}不能超过 ${limit} 个字符。`);
  return clean;
}

/** 只生成候选文本；确认时仍由 Developer 校验版本并用真实模型回放。 */
export function createBranchPlan(title: string, scenes: readonly BranchScene[], revision: string): string {
  title = text(title, "游戏标题", 80);
  if (!revision.trim()) throw Error("缺少设计版本，请重新打开项目。");
  if (!scenes.length) throw Error("请添加开场场景。");
  if (scenes.reduce((sum, scene) => sum + scene.choices.length, 0) > maxBranches) {
    throw Error(`所有场景合计最多 ${maxBranches} 个分支。`);
  }

  const prompts = scenes.map((scene, i) => text(scene.prompt, `场景 ${i + 1} 的文字`, 500));
  const actions: Game["actions"] = [];
  const endings: Game["states"] = [];
  const rules: string[] = [];
  const routes = scenes.map(({ choices }, i) => {
    const source = `场景 ${i + 1}`;
    if (!choices.length) throw Error(`请为${source}添加分支。`);
    const labels = new Set<string>();
    return choices.map((choice, j) => {
      const field = `${source} 分支 ${j + 1}`;
      const label = text(choice.label, `${field} 的操作`, 12);
      if (labels.has(label)) throw Error(`${source} 的操作「${label}」重复，请换个名称。`);
      labels.add(label);
      const number = actions.length + 1;
      const input = `action${number}`;
      actions.push({ id: input, label, color: colors[j % colors.length]! });
      const name = `${source} · ${label}`;
      const { to } = choice;
      if (to === null) {
        const target = `result${number}`;
        const prompt = text(choice.result, `${field} 的结果`, 500);
        endings.push({ id: target, prompt, on: {} });
        rules.push(`${name} → 结局「${prompt}」`);
        return { name, input, target, to };
      }
      if (!Number.isInteger(to) || !scenes[to] || to === i) throw Error(`请为${field}选择其他场景。`);
      rules.push(`${name} → 场景 ${to + 1}「${prompts[to]}」`);
      return { name, input, target: sceneId(to), to };
    });
  });
  const states = routes.map((choices, i) => ({
    id: sceneId(i), prompt: prompts[i]!, on: Object.fromEntries(choices.map(c => [c.input, c.target])),
  }));

  // 从作者指定的跳转中找出到各场景的最短路径。回环只测一次，不从模型快照取预期。
  const paths = new Map<number, typeof routes[number]>([[0, []]]);
  for (const [i, path] of paths) {
    for (const edge of routes[i]!) {
      if (edge.to !== null && !paths.has(edge.to)) paths.set(edge.to, [...path, edge]);
    }
  }
  const cases = routes.flatMap((choices, i) => {
    const path = paths.get(i);
    if (!path) throw Error(`从开场无法到达场景 ${i + 1}，请添加跳转或删除该场景。`);
    return choices.map(edge => {
      const steps = [...path, edge];
      const commands = steps.map(({ input }, tick) => ({ tick, input }));
      const checkpoints = [sceneId(0), ...steps.map(step => step.target)].map((state, at) => ({ at, expect: { state } }));
      return { name: edge.name, tape: { seed: 1, ticks: steps.length, commands }, checkpoints };
    });
  });
  const spec = { version: 1, title, goal: "根据场景提示做出选择，看看结果。", controls: "点击选项，按 Esc 重新开始。", rules, cases };
  return JSON.stringify({ version: 1, revision, actions, states: [...states, ...endings], spec }, null, 2);
}

/** 只重开可无损往返的分支方案，不把手写规则、额外字段或自定义用例静默丢掉。 */
export function readBranches(raw: string) {
  if (!raw) return;
  try {
    const plan = JSON.parse(raw);
    if (plan.version !== 1 || plan.actions.length > maxBranches || plan.states.length > 2 * maxBranches) return;
    const { states, actions }: Game = plan;
    const prompts = states.filter(s => s.id.startsWith("scene"));
    const scenes: BranchScene[] = prompts.map(s => ({
      prompt: s.prompt,
      choices: Object.entries(s.on).map(([key, id]) => {
        const index = prompts.findIndex(p => p.id === id);
        const label = actions.find(a => a.id === key)!.label;
        return index < 0 ? { label, to: null, result: states.find(p => p.id === id)!.prompt }
          : { label, to: index, result: "" };
      }),
    }));
    const title: string = plan.spec.title;
    const rebuilt = createBranchPlan(title, scenes, plan.revision);
    if (JSON.stringify(plan, null, 2) === rebuilt) return { title, scenes };
  } catch { /* JSON 编辑中或不是分支编辑器生成的方案。 */ }
}
