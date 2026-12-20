import { clamp, lerp, type Vector2 } from "./math.ts";

/** 相机以中心定位。yAxis 指定世界的正 Y 方向，屏幕始终以左上为原点、向下为正。 */
export class Camera2D {
  readonly width: number;
  readonly height: number;
  readonly center: Vector2 = { x: 0, y: 0 };
  #direction: number;

  constructor(width: number, height: number, yAxis: "up" | "down" = "down") {
    if (![width, height].every(n => Number.isFinite(n) && n > 0)) {
      throw new RangeError("Invalid viewport");
    }
    this.width = width;
    this.height = height;
    this.#direction = yAxis === "up" ? -1 : 1;
  }

  /** 每次调用移动剩余距离的指定比例，限制在 0 到 1；要保持一致的跟随速度，请按逻辑帧调用。 */
  follow(target: Vector2, fraction = 1): void {
    const t = clamp(fraction, 0, 1);
    this.center.x = lerp(this.center.x, target.x, t);
    this.center.y = lerp(this.center.y, target.y, t);
  }

  /** 世界坐标转屏幕逻辑坐标。直接传入精灵作为 out 可避免每帧分配临时对象。 */
  project(point: Vector2, out: Vector2 = { x: 0, y: 0 }): Vector2 {
    out.x = this.width / 2 + point.x - this.center.x;
    out.y = this.height / 2 + (point.y - this.center.y) * this.#direction;
    return out;
  }

  /** 将宿主已去除缩放和留白的触摸坐标还原到世界空间，用于命中检测。 */
  unproject(point: Vector2): Vector2 {
    return {
      x: this.center.x + point.x - this.width / 2,
      y: this.center.y + (point.y - this.height / 2) * this.#direction,
    };
  }
}
