import type { Backend } from "./sprites.ts";

/** 无额外引擎的精灵后端。每帧按舞台顺序重绘，不持有独立的动画时钟。 */
export const backend: Backend = {
  name: "Canvas 2D",
  async mount(root, stage) {
    const canvas = root.ownerDocument.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D unavailable");
    root.append(canvas);
    return {
      canvas,
      resize(width, height) {
        canvas.width = width;
        canvas.height = height;
        ctx.setTransform(width / stage.width, 0, 0, height / stage.height, 0, 0);
      },
      present() {
        ctx.clearRect(0, 0, stage.width, stage.height);
        for (const sprite of stage.sprites) {
          if (!sprite.visible) continue;
          ctx.save();
          try {
            ctx.translate(sprite.x, sprite.y);
            ctx.rotate(sprite.rotation);
            const { image, width, height, region } = sprite;
            ctx.globalAlpha = sprite.opacity ?? 1;
            // 旋转中心已移到精灵中心；裁切区域仍用源图坐标。
            if (region) {
              ctx.drawImage(image, region.x, region.y, region.width, region.height, -width / 2, -height / 2, width, height);
            } else ctx.drawImage(image, -width / 2, -height / 2, width, height);
          } finally { ctx.restore(); }
        }
      },
      dispose() { canvas.remove(); },
    };
  },
};
