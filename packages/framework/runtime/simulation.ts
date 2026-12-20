import type { Update } from "./game.ts";

/** 将不均匀的显示帧间隔转换为固定长度的逻辑帧。回放可直接按录像推进，无需经过此时钟。 */
export class FixedStep {
  readonly hz: number;
  readonly maxSteps: number;
  #fraction = 0;

  constructor(hz = 60, maxSteps = 8) {
    if (![hz, maxSteps].every(n => Number.isSafeInteger(n) && n > 0)) {
      throw new RangeError("hz and maxSteps must be positive integers");
    }
    this.hz = hz;
    this.maxSteps = maxSteps;
  }

  /**
   * 传入本次经过的秒数，返回实际执行的逻辑帧数；每次回调固定传入 1 / hz 秒。
   * 不足一帧的部分留到下次。单次最多追赶 maxSteps 帧，丢弃长时间卡顿的多余时间。
   */
  advance(seconds: number, step: Update): number {
    if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError("Invalid duration");
    const ticks = this.#fraction + Math.min(seconds * this.hz, this.maxSteps);
    // 抵消秒与帧反复换算时，恰好一帧被表示为略小于 1 的浮点误差。
    const count = Math.floor(ticks + 1e-10);
    this.#fraction = Math.max(0, ticks - count);
    for (let i = 0; i < count; i++) step(1 / this.hz);
    return count;
  }

  /** 换局或恢复前清掉不足一帧的余量；不会重置游戏状态。 */
  reset(): void {
    this.#fraction = 0;
  }
}

/** 用种子的低 32 位生成可复现的 [0, 1) 序列。玩法与装饰特效应使用独立序列，不能用于安全用途。 */
export function seededRandom(seed: number): () => number {
  if (!Number.isSafeInteger(seed)) throw new RangeError("Invalid seed");
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let n = Math.imul(state ^ (state >>> 15), state | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

/** ticks 包含没有输入的空帧；commands 只保存实际指令，帧号从 0 开始。 */
export interface Replay<Input> {
  readonly seed: number;
  readonly ticks: number;
  readonly commands: readonly { readonly tick: number; readonly input: Input }[];
}

/** 每个逻辑帧调用一次 record，无输入时也传入 []，否则重放时指令会提前。 */
export class InputTape<Input> {
  #seed: number;
  #tick = 0;
  #commands: { tick: number; input: Input }[] = [];

  constructor(seed: number) {
    this.#seed = seed;
  }

  record(inputs: readonly Input[]): void {
    for (const input of inputs) this.#commands.push({ tick: this.#tick, input });
    this.#tick++;
  }

  /** 复制指令列表而非深拷贝输入对象，调用方必须保持已记录的输入不可变。 */
  snapshot(): Replay<Input> {
    return { seed: this.#seed, ticks: this.#tick, commands: this.#commands.slice() };
  }
}

/** 每次迭代返回一帧的全部输入，保留同帧顺序并补齐空帧。 */
export function* playback<Input>(tape: Replay<Input>): Generator<readonly Input[]> {
  if (!Number.isSafeInteger(tape.ticks) || tape.ticks < 0) throw new RangeError("Invalid duration");
  let previous = -1;
  for (const { tick } of tape.commands) {
    if (!Number.isSafeInteger(tick) || tick < 0 || tick < previous || tick >= tape.ticks) {
      throw new RangeError("Invalid command tick");
    }
    previous = tick;
  }
  let index = 0;
  for (let tick = 0; tick < tape.ticks; tick++) {
    const inputs: Input[] = [];
    while (tape.commands[index]?.tick === tick) inputs.push(tape.commands[index++]!.input);
    yield inputs;
  }
}
