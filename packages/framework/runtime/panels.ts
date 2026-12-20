import type { Scope } from "./scope.ts";

export interface Panel<Key> {
  readonly scope: Scope;
  readonly children: Panels<Key>;
  close(): void;
}

/** 只管理面板层级和生命周期，实际控件由宿主挂载。相同键在不同父面板下互不影响。 */
export class Panels<Key> {
  #owner: Scope;
  #open = new Map<Key, Panel<Key>>();

  constructor(owner: Scope) {
    this.#owner = owner;
  }

  get size(): number { return this.#open.size; }

  /** 同级重复打开直接返回已有面板。mount 失败会回收已登记的控件和子面板。 */
  open(key: Key, mount: (panel: Panel<Key>) => void): Panel<Key> {
    if (this.#owner.closed) throw new Error("Panel owner disposed");
    const existing = this.#open.get(key);
    if (existing) return existing;
    const scope = this.#owner.child();
    const panel = { scope, children: new Panels<Key>(scope), close: () => scope.dispose() };
    this.#open.set(key, panel);
    scope.defer(() => this.#open.delete(key));
    try {
      mount(panel);
      return panel;
    } catch (error) {
      scope.dispose();
      throw error;
    }
  }

  /** 关闭当前键对应的面板及其子树；异步回调宜使用具体句柄的 close，避免关闭重开的面板。 */
  close(key: Key): void {
    this.#open.get(key)?.close();
  }
}
