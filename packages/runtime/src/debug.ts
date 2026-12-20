import { playback, type Replay } from "./simulation.ts";

/**
 * 在创建世界前检查外部录像。limit 分别限制总帧数和指令数，防止意外的超长重放。
 * 框架允许同帧多条指令；具体输入格式由 decode 校验，玩法还需检查每帧的合法操作。
 */
export function parseReplay<I>(raw: unknown, decode: (value: unknown) => I, limit = 100_000): Replay<I> {
  if (!raw || typeof raw !== "object") throw new TypeError("Expected replay");
  const { seed, ticks, commands } = raw as Record<string, unknown>;
  if (typeof seed !== "number" || !Number.isSafeInteger(seed)) throw new RangeError("Invalid seed");
  if (!Number.isSafeInteger(limit) || limit < 1 || typeof ticks !== "number" ||
    !Number.isSafeInteger(ticks) || ticks < 0 || ticks > limit) throw new RangeError("Invalid replay ticks");
  if (!Array.isArray(commands) || commands.length > limit) throw new RangeError("Invalid commands");
  let previous = -1;
  const entries = Array.from(commands, (entry: unknown, index) => {
    if (!entry || typeof entry !== "object" || !("tick" in entry) || !("input" in entry)) {
      throw new TypeError(`Invalid command ${index}`);
    }
    const { tick, input } = entry;
    if (typeof tick !== "number" || !Number.isSafeInteger(tick) || tick < 0 || tick < previous || tick >= ticks) {
      throw new RangeError(`Invalid command tick at ${index}`);
    }
    previous = tick;
    return Object.freeze({ tick, input: decode(input) });
  });
  return Object.freeze({ seed, ticks, commands: Object.freeze(entries) });
}

export interface ReplayWorld<I, S> {
  readonly state: S;
  advance(inputs: readonly I[]): void;
  dispose(): void;
}

/**
 * 位置是已完成的逻辑帧数，seek(0) 对应尚未消费任何指令的初始状态。
 * 前进复用当前世界；倒退按种子重建并从头推进，因此返回的 state 不是持久快照。
 * 需要保存某帧时自行复制玩法数据。一次只能执行一个定位操作。
 */
export async function replayCursor<I, S>(
  tape: Replay<I>, create: (seed: number) => Promise<ReplayWorld<I, S>>,
) {
  let world = await create(tape.seed);
  let frames = playback(tape);
  let position = 0;
  let busy = false;
  let closed = false;

  function dispose() {
    if (closed) return;
    closed = true;
    world.dispose();
  }

  async function seek(target: number) {
    if (closed || busy) throw new Error(closed ? "Cursor disposed" : "Seek in progress");
    if (!Number.isSafeInteger(target) || target < 0 || target > tape.ticks) throw new RangeError("Invalid seek position");
    busy = true;
    try {
      if (target < position) {
        const next = await create(tape.seed);
        if (closed) {
          next.dispose();
          throw new Error("Cursor disposed");
        }
        const old = world;
        world = next;
        old.dispose();
        frames = playback(tape);
        position = 0;
      }
      while (position < target) {
        const frame = frames.next();
        if (frame.done) throw new Error("Unexpected end of replay");
        world.advance(frame.value);
        position++;
      }
      return world.state;
    } catch (error) {
      // 出错时迭代器可能已消费指令，世界也可能只更新了一半；关闭游标避免继续读错帧。
      dispose();
      throw error;
    } finally {
      busy = false;
    }
  }

  return {
    get position() { return position; },
    get state() { return world.state; },
    seek,
    step: () => seek(position + 1),
    dispose,
  };
}
