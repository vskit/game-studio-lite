import type { Scope } from "./scope.ts";

export interface Entity<T> {
  readonly id: number;
  readonly data: T;
  readonly scope: Scope;
  remove(): void;
}

/** 同一集合内的 ID 递增且不复用；移除旧句柄不会误删后续创建的实体。 */
export class Entities<T> {
  #owner: Scope;
  #next = 1;
  #entries = new Map<number, Entity<T>>();

  constructor(owner: Scope) {
    this.#owner = owner;
  }

  get size(): number { return this.#entries.size; }
  get(id: number): Entity<T> | undefined { return this.#entries.get(id); }

  /** 为实体创建子作用域。把实体的计时器、订阅挂到该作用域，remove 时一并释放。 */
  spawn(data: T): Entity<T> {
    if (this.#owner.closed) throw new Error("Entity owner disposed");
    const id = this.#next++;
    const scope = this.#owner.child();
    const entity = { id, data, scope, remove: () => scope.dispose() };
    this.#entries.set(id, entity);
    scope.defer(() => this.#entries.delete(id));
    return entity;
  }

  /** 以遍历开始时的下一个 ID 为边界：删除即时生效，遍历期间生成的实体下轮才参与。 */
  forEach(visit: (entity: Entity<T>) => void): void {
    const end = this.#next;
    for (const entity of this.#entries.values()) {
      if (entity.id >= end) break;
      if (!entity.scope.closed) visit(entity);
    }
  }
}
