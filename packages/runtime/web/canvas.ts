/** width、height 是游戏的逻辑尺寸，pointer 收到的是同一坐标系中的位置。 */
export interface SurfaceHost {
  width: number;
  height: number;
  pointer?(x: number, y: number): void;
  suspend?(): void;
}

export interface CanvasHost extends SurfaceHost {
  frame(context: CanvasRenderingContext2D, elapsed: number): void;
}

/** 适用于直接用 Canvas API 绘制的游戏。重设画布尺寸后恢复从逻辑像素到物理像素的变换。 */
export function attachCanvas(canvas: HTMLCanvasElement, host: CanvasHost): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D unavailable");
  return attachSurface(canvas, {
    ...host,
    pointer: (x, y) => host.pointer?.(x, y),
    suspend: () => host.suspend?.(),
    frame: dt => host.frame(ctx, dt),
    resize(width, height) {
      canvas.width = width;
      canvas.height = height;
      ctx.setTransform(width / host.width, 0, 0, height / host.height, 0, 0);
    },
  });
}

/**
 * 将可见容器接入浏览器的帧循环。CSS 决定显示大小，resize 接收绘制缓冲区的像素尺寸，
 * frame 接收经过的秒数。返回值用于解绑输入、尺寸观察和帧循环，不负责销毁渲染器。
 */
export function attachSurface(canvas: HTMLElement, host: SurfaceHost & {
  resize(width: number, height: number): void;
  frame(elapsed: number): void;
}): () => void {
  const window = canvas.ownerDocument.defaultView;
  if (!window) throw new Error("Canvas requires an attached document");
  const doc = canvas.ownerDocument;
  const events = new AbortController();
  const signal = events.signal;

  const resize = () => {
    if (signal.aborted) return;
    const bounds = canvas.getBoundingClientRect();
    const scale = Math.min(window.devicePixelRatio || 1, 3);
    host.resize(Math.max(1, Math.round(bounds.width * scale)), Math.max(1, Math.round(bounds.height * scale)));
  };
  const observer = new ResizeObserver(resize);
  const pointer = (e: PointerEvent) => {
    if (doc.hidden || !e.isPrimary || e.button !== 0) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width && rect.height) {
      // clientX/Y 和布局矩形都使用 CSS 像素，按比例映射即可，不能再乘设备像素比。
      host.pointer?.(
        (e.clientX - rect.left) * host.width / rect.width,
        (e.clientY - rect.top) * host.height / rect.height,
      );
    }
  };

  let last: number | undefined;
  let handle: number | undefined;
  const frame = (timestamp: number) => {
    if (signal.aborted || doc.hidden) return;
    handle = undefined;
    const dt = last === undefined ? 0 : Math.max(0, (timestamp - last) / 1000);
    last = timestamp;
    host.frame(dt);
    if (!signal.aborted && !doc.hidden) handle = window.requestAnimationFrame(frame);
  };
  const visibility = () => {
    if (handle !== undefined) window.cancelAnimationFrame(handle);
    handle = undefined;
    // 恢复后第一帧的 dt 为零，避免把用户停留在后台的时间补算进玩法。
    last = undefined;
    if (doc.hidden) host.suspend?.();
    else handle = window.requestAnimationFrame(frame);
  };
  const detach = () => {
    if (signal.aborted) return;
    events.abort();
    observer.disconnect();
    if (handle !== undefined) window.cancelAnimationFrame(handle);
  };
  // 首次 resize 也会执行外部代码；挂载失败时调用方尚未拿到 detach。
  try {
    observer.observe(canvas);
    resize();
    canvas.addEventListener("pointerdown", pointer, { signal });
    doc.addEventListener("visibilitychange", visibility, { signal });
    if (!doc.hidden) handle = window.requestAnimationFrame(frame);
    return detach;
  } catch (error) {
    detach();
    throw error;
  }
}
