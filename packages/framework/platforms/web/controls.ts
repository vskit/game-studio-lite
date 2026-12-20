export interface ActionButton<S> {
  label: string | ((state: S) => string);
  visible?: (state: S) => boolean;
  enabled?: (state: S) => boolean;
  className?: string;
  run(): void;
}

/**
 * 按声明一次性创建按钮，首次调用 update 后才显示。
 * 后续就地更新文案和可用状态以保留键盘焦点，退出页面时调用 dispose 解绑并移除节点。
 */
export function controls<S>(parent: HTMLElement, actions: readonly ActionButton<S>[]) {
  const bindings = actions.map(action => {
    const node = parent.ownerDocument.createElement("button");
    node.type = "button";
    node.className = action.className ?? "";
    node.onclick = () => action.run();
    node.hidden = true;
    parent.append(node);
    return { node, action };
  });
  return {
    update(state: S) {
      for (const { node, action } of bindings) {
        const text = typeof action.label === "string" ? action.label : action.label(state);
        if (node.textContent !== text) node.textContent = text;
        node.hidden = action.visible ? !action.visible(state) : false;
        node.disabled = action.enabled ? !action.enabled(state) : false;
      }
    },
    dispose() {
      for (const { node } of bindings) {
        node.onclick = null;
        node.remove();
      }
    },
  };
}
