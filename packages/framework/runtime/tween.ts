import { lerp } from "./math.ts";
import type { Scheduler } from "./scheduler.ts";
import type { Cleanup, Scope } from "./scope.ts";

export interface Tween {
  from: number;
  to: number;
  steps: number;
  write(value: number): void;
  ease?(t: number): number;
  complete?(): void;
}

/**
 * 在有效作用域内立即写入起点，之后按调度器的逻辑帧插值，steps 帧后精确写入终点。
 * 手动取消或关闭作用域不触发 complete。若暂停期间仍需动画，请传入独立的 UI 调度器。
 */
export function tween(clock: Scheduler, scope: Scope, options: Tween): Cleanup {
  const { from, to, steps, ease, write, complete } = options;
  if (!Number.isSafeInteger(steps) || steps <= 0) throw new RangeError("Invalid tween duration");
  if (scope.closed) return () => {};
  write(from);
  let elapsed = 0;
  const cancel = clock.every(scope, 1, () => {
    try {
      if (++elapsed === steps) {
        cancel();
        write(to);
        if (!scope.closed) complete?.();
      } else {
        const t = elapsed / steps;
        write(lerp(from, to, ease ? ease(t) : t));
      }
    } catch (error) {
      cancel();
      throw error;
    }
  });
  return cancel;
}
