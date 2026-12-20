export type Transitions<State extends string, Action extends string> = {
  readonly [S in State]: Readonly<Partial<Record<Action, State>>>;
};

/** 由“当前状态 → 动作 → 下一状态”的表驱动。只负责状态转移，副作用由调用者处理。 */
export class StateMachine<State extends string, Action extends string> {
  #state: State;
  #transitions: Transitions<State, Action>;

  constructor(initial: State, transitions: Transitions<State, Action>) {
    this.#state = initial;
    this.#transitions = transitions;
  }

  get state(): State { return this.#state; }

  /** 返回动作是否被接受。未声明的动作保持原状态，显式转向自身也算接受。 */
  send(action: Action): boolean {
    const row = this.#transitions[this.#state];
    const next = row[action];
    if (!Object.hasOwn(row, action) || next === undefined) return false;
    this.#state = next;
    return true;
  }
}
