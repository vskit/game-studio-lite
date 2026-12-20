import type { Cleanup, Scope } from "./scope.ts";

type Listener<T> = (value: T) => void;

/** 按事件名约束载荷类型。适合碰撞、得分音效等瞬时通知，不向新监听者补发历史事件。 */
export class EventBus<Events extends object> {
  #channels: { [K in keyof Events]?: Set<Listener<Events[K]>> } = Object.create(null);

  on<K extends keyof Events>(scope: Scope, key: K, listener: Listener<Events[K]>): Cleanup {
    const channel = this.#channels[key] ??= new Set<Listener<Events[K]>>();
    // 每次订阅都包装出独立条目，两个作用域即使复用同一函数也能分别取消。
    const entry: Listener<Events[K]> = value => listener(value);
    channel.add(entry);
    return scope.defer(() => {
      channel.delete(entry);
      if (!channel.size) delete this.#channels[key];
    });
  }

  /** 同步派发。派发中新增的监听者等下一次，已被移除的监听者本次就会跳过。 */
  emit<K extends keyof Events>(key: K, value: Events[K]): void {
    const channel = this.#channels[key];
    if (!channel) return;
    for (const listener of [...channel]) {
      if (channel.has(listener)) listener(value);
    }
  }
}

/** 保存当前状态，适合分数、生命值等。使用 Object.is 去重，原地修改对象不会触发通知。 */
export class Signal<T> {
  #value: T;
  #events = new EventBus<{ change: T }>();

  constructor(initial: T) {
    this.#value = initial;
  }

  get value(): T {
    return this.#value;
  }

  set value(next: T) {
    if (Object.is(next, this.#value)) return;
    this.#value = next;
    this.#events.emit("change", next);
  }

  /** 在有效作用域内订阅时立即同步一次当前值；首次同步抛错会撤销本次订阅。 */
  subscribe(scope: Scope, listener: Listener<T>): Cleanup {
    const off = this.#events.on(scope, "change", listener);
    try {
      if (!scope.closed) listener(this.#value);
    } catch (error) {
      off();
      throw error;
    }
    return off;
  }
}
