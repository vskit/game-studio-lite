/** 源图中的像素矩形，以左上角为原点，与精灵最终显示尺寸无关。 */
export type SpriteRegion = Readonly<{ x: number; y: number; width: number; height: number }>;

/** x、y 为中心的逻辑坐标；rotation 为顺时针弧度。挂载后保持源图和目标宽高不变。 */
export interface Sprite2D {
  readonly image: HTMLCanvasElement;
  /** 省略时绘制整图；帧动画应复用图集中的区域对象，便于命中子纹理缓存。 */
  region?: SpriteRegion;
  /** 透明度范围 0 到 1，省略时为完全不透明。 */
  opacity?: number;
  readonly width: number;
  readonly height: number;
  x: number;
  y: number;
  rotation: number;
  visible: boolean;
}

/** 挂载时按数组顺序建立绘制层级。之后修改精灵属性，用 visible 控制显隐而不替换数组项。 */
export interface Stage2D {
  readonly width: number;
  readonly height: number;
  readonly sprites: readonly Sprite2D[];
}

/** 渲染器不推进玩法时间。宿主负责尺寸同步、每帧提交画面和退出时销毁。 */
export interface Renderer2D {
  readonly canvas: HTMLCanvasElement;
  resize(pixelWidth: number, pixelHeight: number): void;
  present(): void;
  dispose(): void;
}

/** 引擎适配入口：在指定容器内创建画面，异步完成后才能调用 present。 */
export interface Backend {
  readonly name: string;
  mount(root: HTMLElement, stage: Stage2D): Promise<Renderer2D>;
}
