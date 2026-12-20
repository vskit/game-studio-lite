import type { Cleanup, Scope } from "./scope.ts";

/** 按逻辑帧计时，暂停推进时任务也会暂停。所有任务随所属作用域退出而取消。 */
export class Scheduler {
  #tick = 0;
  #tasks = new Set<Cleanup>();

  get tick(): number {
    return this.#tick;
  }

  /** 再推进 steps 帧后执行一次。返回提前取消的函数，steps 必须是正整数。 */
  after(scope: Scope, steps: number, run: Cleanup): Cleanup {
    return this.#schedule(scope, steps, false, run);
  }

  /** 每隔 steps 帧执行；首次执行同样要等满一个间隔，不在注册时调用。 */
  every(scope: Scope, steps: number, run: Cleanup): Cleanup {
    return this.#schedule(scope, steps, true, run);
  }

  #schedule(scope: Scope, steps: number, repeat: boolean, run: Cleanup): Cleanup {
    if (!Number.isSafeInteger(steps) || steps < 1) {
      throw new RangeError("steps must be a positive integer");
    }
    let due = this.#tick + steps;
    const task = () => {
      if (this.#tick < due) return;
      if (repeat) due += steps;
      else cancel();
      run();
    };
    this.#tasks.add(task);
    const cancel = scope.defer(() => this.#tasks.delete(task));
    return cancel;
  }

  step(): void {
    this.#tick++;
    // Set 迭代会跳过本帧已取消的任务。新加入的任务最早下一帧到期。
    for (const task of this.#tasks) task();
  }
}
