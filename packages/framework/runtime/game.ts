import { Scheduler } from "./scheduler.ts";
import { Scope } from "./scope.ts";

/** 同一局共享 services 和 clock；scope 只管理当前世界、模块或控制器自己的资源。 */
export interface Context<Services> {
  readonly services: Services;
  readonly scope: Scope;
  readonly clock: Scheduler;
}

export type Update = (seconds: number) => void;
/** 同步挂载一次。只有需要逐帧工作的控制器才返回 Update，清理动作交给 scope。 */
export type Controller<S> = (context: Context<S>) => Update | void;
/** 模块可以异步准备数据。等待结束后先检查 scope.closed，再修改外部状态。 */
export type Module<S> = (context: Context<S>) =>
  readonly Controller<S>[] | void | Promise<readonly Controller<S>[] | void>;

/** 模块按数组顺序加载并挂载各自的控制器，全部就绪后才执行 enter。 */
export interface World<S> {
  readonly modules: readonly Module<S>[];
  enter?(context: Context<S>): void | Promise<void>;
}

interface Session {
  scope: Scope;
  clock: Scheduler;
  updates: Set<Update>;
  running: boolean;
}

/** 管理一个活动世界。宿主负责注入跨局服务、提供时间，并在退出时调用 dispose。 */
export class Game<S> {
  #root = new Scope();
  #current?: Session;
  readonly services: S;

  constructor(services: S) {
    this.services = services;
  }

  /** 启动前同步安装跨局能力。安装失败只释放本次安装所登记的资源。 */
  use(install: (services: S, scope: Scope) => void): this {
    if (this.#root.closed || this.#current) throw new Error("Install plugins before starting");
    const scope = this.#root.child();
    try {
      install(this.services, scope);
    } catch (error) {
      try { scope.dispose(); } catch (cleanupError) {
        throw new AggregateError([error, cleanupError], "Plugin setup and cleanup failed");
      }
      throw error;
    }
    return this;
  }

  /**
   * 先退出旧世界，再建立新世界，不保留可回滚的旧场景。
   * 返回 true 表示已进入；被另一轮切换或销毁打断时返回 false。
   * 当前请求加载失败会释放本轮资源并抛错，由宿主决定重试还是返回菜单。
   */
  async replace(world: World<S>): Promise<boolean> {
    if (this.#root.closed) throw new Error("Game disposed");
    const previous = this.#current;
    const session: Session = {
      scope: this.#root.child(), clock: new Scheduler(), updates: new Set(), running: false,
    };
    this.#current = session;
    const { scope, clock } = session;
    try {
      previous?.scope.dispose();
      // 旧请求不必等外部加载完成才返回。race 只停止等待，不会中断底层 I/O。
      const cancelled = new Promise<false>(resolve => scope.defer(() => resolve(false)));
      for (const load of world.modules) {
        if (scope.closed) return false;
        const moduleScope = scope.child();
        const context = { services: this.services, clock, scope: moduleScope };
        const controllers = await Promise.race([load(context), cancelled]);
        if (scope.closed || controllers === false) return false;
        for (const mount of controllers ?? []) {
          if (moduleScope.closed) break;
          const owner = moduleScope.child();
          const update = mount({ ...context, scope: owner });
          if (update) {
            // 每次挂载独占一个条目，即使复用同一个函数也能单独卸载。
            // Set 在遍历中跳过已删除项，长驻世界不再逐帧扫描已关闭控制器。
            const tick: Update = dt => update(dt);
            session.updates.add(tick);
            owner.defer(() => session.updates.delete(tick));
          }
        }
      }
      if (scope.closed) return false;
      if (world.enter) {
        await Promise.race([world.enter({ services: this.services, clock, scope }), cancelled]);
      }
      session.running = !scope.closed;
      return session.running;
    } catch (error) {
      if (scope.closed) return false;
      this.#current = undefined;
      try {
        scope.dispose();
      } catch (cleanupError) {
        throw new AggregateError([error, cleanupError], "World setup and cleanup failed");
      }
      throw error;
    }
  }

  /** 推进一个逻辑帧，先运行到期任务，再按挂载顺序更新。加载中调用不会累积时间。 */
  step(seconds: number): void {
    const active = this.#current;
    if (!active?.running || active.scope.closed) return;
    if (!Number.isFinite(seconds) || seconds <= 0) throw new RangeError("Invalid step");
    active.clock.step();
    for (const update of active.updates) update(seconds);
  }

  /** 释放当前世界和跨局服务。销毁后的实例不能重新启动。 */
  dispose(): void {
    this.#current = undefined;
    this.#root.dispose();
  }
}
