/** 按依赖顺序释放 GPU 资源。先取走队列，避免重复卸载或销毁回调重入时二次释放。 */
export function cleanup(actions: Array<() => void>) {
  const dispose = () => {
    const errors: unknown[] = [];
    for (const release of actions.splice(0)) {
      try { release(); } catch (error) { errors.push(error); }
    }
    if (errors.length) throw new AggregateError(errors, "Renderer cleanup failed");
  };
  function rollback(cause: unknown): never {
    try { dispose(); } catch (error) {
      throw new AggregateError([cause, error], "Renderer setup and cleanup failed");
    }
    throw cause;
  }
  return { dispose, rollback };
}
