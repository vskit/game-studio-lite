/** 平台原生图片，在设置 src 前登记事件，解码成功后才可读取实际宽高。 */
export interface MiniImage {
  width: number;
  height: number;
  src: string;
  onload: (() => void) | null;
  onerror: (() => void) | null;
}

/** 原生 Canvas 2D 所需的绘制子集。显式声明而不引入 DOM 类型，避免误用浏览器专有 API。 */
export interface Ink {
  fillStyle: string;
  globalAlpha: number;
  font: string;
  textAlign: string;
  textBaseline: string;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(radians: number): void;
  scale(x: number, y: number): void;
  beginPath(): void;
  rect(x: number, y: number, w: number, h: number): void;
  clip(): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number): void;
  drawImage(image: MiniImage, x: number, y: number, w: number, h: number): void;
  drawImage(image: MiniImage, sx: number, sy: number, sw: number, sh: number,
    x: number, y: number, w: number, h: number): void;
}

export interface MiniCanvas {
  width: number;
  height: number;
  getContext(kind: "2d"): Ink | null;
}

export interface MiniSound {
  src: string;
  play(): void;
  stop(): void;
  destroy(): void;
}

/** 窗口和安全区均使用屏幕逻辑像素；仅分配绘制缓冲区时才需要乘 pixelRatio。 */
export interface WindowInfo {
  windowWidth: number;
  windowHeight: number;
  pixelRatio: number;
  statusBarHeight?: number;
  safeArea?: { left: number; top: number; right: number; bottom: number };
}

interface Touch {
  clientX?: number;
  clientY?: number;
  screenX?: number;
  screenY?: number;
}
export type TouchHandler = (event: { touches: Touch[]; changedTouches?: Touch[] }) => void;

/** 微信 wx 和抖音 tt 的公共能力。平台差异在宿主中处理，玩法不直接读取平台全局变量。 */
export interface MiniAPI {
  createCanvas(): MiniCanvas;
  createImage(): MiniImage;
  createInnerAudioContext?(): MiniSound;
  getWindowInfo?(): WindowInfo;
  getSystemInfoSync(): WindowInfo;
  getMenuButtonBoundingClientRect?(): { bottom: number };
  getStorageSync(key: string): unknown;
  setStorageSync(key: string, value: string): void;
  onTouchStart(handler: TouchHandler): void;
  offTouchStart(handler: TouchHandler): void;
  onShow(handler: () => void): void;
  offShow(handler: () => void): void;
  onHide(handler: () => void): void;
  offHide(handler: () => void): void;
  onWindowResize?(handler: () => void): void;
  offWindowResize?(handler: () => void): void;
}

/** 平台帧回调传入毫秒时间戳，宿主负责转换为游戏帧之间经过的秒数。 */
export interface FrameClock {
  request(callback: (ms: number) => void): number;
  cancel(id: number): void;
}
