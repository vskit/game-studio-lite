export interface PoolOptions<T> {
  /** 只限制空闲缓存，不限制同时借出的数量。设为 0 时，归还即销毁。 */
  capacity: number;
  create(): T;
  /** 入空闲队列前清除上一轮状态。重置失败时销毁对象，不让下个借用者拿到脏数据。 */
  reset?(item: T): void;
  destroy?(item: T): void;
}

/** 复用创建成本较高的对象。借用者负责归还，池统一决定缓存或销毁。 */
export class Pool<T extends object> {
  #idle: T[] = [];
  #active = new Set<T>();
  #closed = false;
  #options: PoolOptions<T>;

  constructor(options: PoolOptions<T>) {
    if (!Number.isSafeInteger(options.capacity) || options.capacity < 0) {
      throw new RangeError("Invalid pool capacity");
    }
    this.#options = options;
  }

  get active(): number { return this.#active.size; }
  get idle(): number { return this.#idle.length; }

  acquire(): T {
    if (this.#closed) throw new Error("Pool disposed");
    const item = this.#idle.pop() ?? this.#options.create();
    if (this.#active.has(item)) throw new Error("Factory returned an active object");
    this.#active.add(item);
    return item;
  }

  /** 只接收当前池仍在借出的对象；重复归还或归还外部对象返回 false。 */
  release(item: T): boolean {
    if (!this.#active.delete(item)) return false;
    if (this.#idle.length >= this.#options.capacity) {
      this.#options.destroy?.(item);
    } else {
      try {
        this.#options.reset?.(item);
      } catch (error) {
        this.#options.destroy?.(item);
        throw error;
      }
      if (this.#closed) this.#options.destroy?.(item);
      else this.#idle.push(item);
    }
    return true;
  }

  /** 释放空闲项和仍借出的项，调用方不得再使用未归还的引用。 */
  dispose(): void {
    if (this.#closed) return;
    this.#closed = true;
    const all = [...this.#active, ...this.#idle];
    this.#active.clear();
    this.#idle.length = 0;
    const errors: unknown[] = [];
    for (const item of all) {
      try { this.#options.destroy?.(item); }
      catch (error) { errors.push(error); }
    }
    if (errors.length) throw new AggregateError(errors, "Pool cleanup failed");
  }
}
