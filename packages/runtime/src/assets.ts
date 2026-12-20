import type { Cleanup, Scope } from "./scope.ts";

interface Entry<T> {
  refs: number;
  ready: Promise<T>;
  free?: Cleanup;
}

/**
 * 同一管理器内按键共享加载任务和结果。对象键按引用比较，跨模块复用时可选稳定的字符串键。
 * 持有者通过 Scope 归还引用；最后一个持有者退出后才调用 destroy。
 */
export class AssetManager<Key, T> {
  #entries = new Map<Key, Entry<T>>();
  #load: (key: Key) => T | Promise<T>;
  #destroy: (value: T) => void;

  constructor(load: (key: Key) => T | Promise<T>, destroy: (value: T) => void) {
    this.#load = load;
    this.#destroy = destroy;
  }

  /** 正在加载或仍被持有的不同资源数，不是引用总数。 */
  get size(): number { return this.#entries.size; }

  /**
   * 去重后并行申请。progress 按成功完成顺序通知，结果 Map 按首次出现的键排序。
   * 任一加载失败、进度回调抛错或持有者退出时，本组整体释放，不撤销其他组的引用。
   */
  async acquireGroup(scope: Scope, keys: Iterable<Key>,
    progress?: (loaded: number, total: number, key: Key) => void): Promise<ReadonlyMap<Key, T>> {
    const unique = [...new Set(keys)];
    if (scope.closed) throw new Error("Asset owner disposed");
    if (!unique.length) return new Map();
    const group = scope.child();
    let loaded = 0;
    try {
      const tasks = unique.map(async key => {
        const value = await this.acquire(group, key);
        if (!group.closed) progress?.(++loaded, unique.length, key);
        return [key, value] as const;
      });
      // 每个 acquire 都能独立取消，组无需额外的取消信号。
      const entries = await Promise.all(tasks);
      if (group.closed) throw new Error("Asset owner disposed");
      return new Map(entries);
    } catch (error) {
      try { group.dispose(); } catch (cleanup) {
        throw new AggregateError([error, cleanup], "Asset group load and cleanup failed");
      }
      throw error;
    }
  }

  #create(key: Key): Entry<T> {
    const entry: Entry<T> = {
      refs: 0,
      ready: Promise.resolve().then(() => this.#load(key)).then(value => {
        // 全部引用都可能在加载完成前归还；迟到的结果不能重新放回缓存。
        if (entry.refs === 0) this.#destroy(value);
        else entry.free = () => this.#destroy(value);
        return value;
      }, error => {
        // 同一个键可能已开始新一轮加载，旧请求的失败不能删除新条目。
        if (this.#entries.get(key) === entry) this.#entries.delete(key);
        throw error;
      }),
    };
    this.#entries.set(key, entry);
    return entry;
  }

  /** 申请一次引用。作用域退出立即结束本次等待，不取消其他持有者的加载。失败后允许同键重试。 */
  async acquire(scope: Scope, key: Key): Promise<T> {
    if (scope.closed) throw new Error("Asset owner disposed");
    const entry = this.#entries.get(key) ?? this.#create(key);
    entry.refs++;
    // 只让本次申请提前失败，不改变共享的 ready。已完成的申请释放时不再创建取消异常。
    let cancel: Cleanup | undefined;
    const pending = new Promise<T>((resolve, reject) => {
      cancel = () => reject(new Error("Asset owner disposed"));
      entry.ready.then(resolve, reject);
    });
    const release = scope.defer(() => {
      cancel?.();
      if (--entry.refs !== 0) return;
      if (this.#entries.get(key) === entry) this.#entries.delete(key);
      entry.free?.();
    });
    try {
      const asset = await pending;
      if (scope.closed) throw new Error("Asset owner disposed");
      return asset;
    } catch (error) {
      release();
      throw error;
    } finally {
      cancel = undefined;
    }
  }
}
