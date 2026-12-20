import { Container, Rectangle, Sprite, Texture, WebGLRenderer } from "pixi.js";
import type { Backend, SpriteRegion } from "./sprites.ts";
import { textureCache } from "./regions.ts";
import { cleanup } from "./cleanup.ts";

/** 只创建 WebGLRenderer，不另启 Pixi Ticker，以免同一局被两个时钟重复推进。 */
export const backend: Backend = {
  name: "PixiJS",
  async mount(root, stage) {
    const canvas = document.createElement("canvas");
    const renderer = new WebGLRenderer();
    const layer = new Container();
    // 子纹理只选择源图矩形，销毁单个视图时不能连同其他精灵共享的 source 一起销毁。
    const textures = textureCache<Texture>(
      image => Texture.from(image, true),
      (sheet, r) => new Texture({ source: sheet.source, frame: new Rectangle(r.x, r.y, r.width, r.height) }),
      (texture, ownsSource) => texture.destroy(ownsSource),
    );
    const { dispose, rollback } = cleanup([
      () => layer.destroy({ children: true }), textures.dispose, () => renderer.destroy(), () => canvas.remove(),
    ]);
    const nodes: Array<{ node: Sprite; region: SpriteRegion | undefined }> = [];
    try {
      await renderer.init({ canvas, width: stage.width, height: stage.height, resolution: 1 });
      for (const item of stage.sprites) {
        const node = layer.addChild(new Sprite(textures.get(item.image, item.region)));
        node.anchor.set(0.5);
        node.width = item.width;
        node.height = item.height;
        nodes.push({ node, region: item.region });
      }
      root.append(canvas);
    } catch (error) {
      rollback(error);
    }
    return {
      canvas,
      resize(width, height) {
        renderer.resize(width, height);
        layer.scale.set(width / stage.width, height / stage.height);
      },
      present() {
        stage.sprites.forEach((item, index) => {
          const binding = nodes[index]!;
          const { node } = binding;
          if (binding.region !== item.region) {
            node.texture = textures.get(item.image, item.region);
            // Pixi 根据纹理原始尺寸计算缩放；换帧后重新应用目标尺寸，避免精灵跳变。
            node.width = item.width;
            node.height = item.height;
            binding.region = item.region;
          }
          node.alpha = item.opacity ?? 1;
          node.visible = item.visible;
          node.position.set(item.x, item.y);
          node.rotation = item.rotation;
        });
        renderer.render(layer);
      },
      dispose,
    };
  },
};
