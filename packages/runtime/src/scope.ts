export type Cleanup = () => void;

/** 一组具有相同生命周期的同步清理动作，例如取消定时器、解绑事件或释放纹理。 */
export class Scope {
  #closed = false;
  #actions = new Set<Cleanup>();

  get closed(): boolean {
    return this.#closed;
  }

  /**
   * 登记清理动作并返回可提前执行的释放函数；重复释放只执行一次。
   * 如果异步资源到达时作用域已关闭，立即清理，避免资源无人接管。
   */
  defer(action: Cleanup): Cleanup {
    if (this.#closed) {
      action();
      return () => {};
    }
    const release = () => {
      if (this.#actions.delete(release)) action();
    };
    this.#actions.add(release);
    return release;
  }

  /** 父级退出会关闭子级。子级也能独立退出，并从父级注销，避免长期持有旧对象。 */
  child(): Scope {
    const child = new Scope();
    const detach = this.defer(() => child.dispose());
    child.defer(detach);
    return child;
  }

  /** 先标记关闭以防重入，再按注册的逆序清理；所有动作执行后统一报告异常。 */
  dispose(): void {
    if (this.#closed) return;
    this.#closed = true;
    const errors: unknown[] = [];
    for (const release of [...this.#actions].reverse()) {
      try {
        release();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length) throw new AggregateError(errors, "Scope cleanup failed");
  }
}
