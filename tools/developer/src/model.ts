/** 同一份纯逻辑供生成的游戏和 Node 验收器使用。 */
export interface Phase {
  id: string;
  prompt: string;
  on: Record<string, string | null>;
  light?: string;
  after?: { ticks: number; to: string };
}

export interface Game {
  title: string;
  goal: string;
  actions: { id: string; label: string; color: string }[];
  states: Phase[];
}

export function createGame(game: Game) {
  const states = new Map(game.states.map(s => [s.id, s]));
  let phase = game.states[0]!;
  let elapsed = 0;
  function enter(id: string) {
    phase = states.get(id)!;
    elapsed = 0;
  }
  return {
    get phase() { return phase; },
    reset() { enter(game.states[0]!.id); },
    advance(inputs: readonly string[]) {
      // 一步至多跳转一次。输入优先，进入新状态的这一步不消耗它的倒计时。
      for (const input of inputs) {
        if (Object.hasOwn(phase.on, input) && phase.on[input]) return enter(phase.on[input]);
      }
      if (phase.after && ++elapsed >= phase.after.ticks) enter(phase.after.to);
    },
    snapshot() { return { state: phase.id, light: phase.light ?? null, elapsed }; },
  };
}
