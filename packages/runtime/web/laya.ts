import type { Backend } from "./sprites.ts";
import { textureCache } from "./regions.ts";
import { cleanup } from "./cleanup.ts";

// 官方 3.3 脚本通过全局变量提供 API。只在适配器内声明用到的部分，不向玩法暴露引擎类型。
interface Texture { destroy(): void }
interface Bitmap extends Texture {
  setImageData(image: HTMLCanvasElement, premultiply: boolean, flip: boolean): void;
}
interface Sprite {
  texture: Texture;
  alpha: number;
  visible: boolean;
  rotation: number;
  size(width: number, height: number): void;
  pivot(x: number, y: number): void;
  pos(x: number, y: number): void;
  destroy(): void;
}
interface LayaRuntime {
  init(config: { designWidth: number; designHeight: number; scaleMode: string }): Promise<void>;
  stage: {
    addChild(sprite: Sprite): void;
    setScreenSize(width: number, height: number): void;
    screenAdaptationEnabled: boolean;
  };
  Browser: { mainCanvas: { source: HTMLCanvasElement } };
  TextureFormat: { R8G8B8A8: number };
  Texture2D: new (width: number, height: number, format: number, mipmap: boolean, read: boolean,
    sRGB: boolean, premultiplyAlpha: boolean) => Bitmap;
  Texture: {
    new (bitmap: Bitmap): Texture;
    create(source: Texture, x: number, y: number, width: number, height: number): Texture;
  };
  Sprite: new () => Sprite;
}

function load(doc: Document, name: string) {
  return new Promise<void>((resolve, reject) => {
    const script = doc.createElement("script");
    script.src = new URL(`./laya-engine/${name}`, document.baseURI).href;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Cannot load ${name}`));
    doc.head.append(script);
  });
}

export const backend: Backend = {
  name: "LayaAir",
  async mount(root, stage) {
    // Laya 为当前窗口维护全局舞台、视口、事件和渲染循环。用同源 iframe 隔离它们，
    // 让外层容器统一接收输入，并在卸载时通过移除 iframe 一起释放。
    const frame = document.createElement("iframe");
    frame.title = "LayaAir 3.3";
    frame.tabIndex = -1;
    frame.style.cssText = "display:block;width:100%;height:100%;border:0;pointer-events:none";
    // 即使创建到一半也要按节点、纹理、位图、窗口的顺序释放。
    const sprites: Array<() => void> = [], bitmaps: Array<() => void> = [];
    const releases = [cleanup(sprites).dispose, cleanup(bitmaps).dispose, () => frame.remove()];
    const { dispose, rollback } = cleanup(releases);
    try {
      root.append(frame);
      const doc = frame.contentDocument!;
      await load(doc, "laya.core.js");
      await load(doc, "laya.webgl_2D.js");
      const { Laya } = frame.contentWindow as Window & { Laya: LayaRuntime };
      await Laya.init({ designWidth: stage.width, designHeight: stage.height, scaleMode: "showall" });
      Laya.stage.screenAdaptationEnabled = false;
      const canvas = Laya.Browser.mainCanvas.source;
      const textures = textureCache<Texture>(image => {
        // 画布颜色已是 sRGB。创建纹理和上传像素都声明预乘透明度，
        // 否则半透明边缘会被再次做伽马转换，出现发白的光晕。
        const bitmap = new Laya.Texture2D(image.width, image.height, Laya.TextureFormat.R8G8B8A8, false, false, true, true);
        bitmaps.push(() => bitmap.destroy());
        bitmap.setImageData(image, true, false);
        return new Laya.Texture(bitmap);
      }, (sheet, r) => Laya.Texture.create(sheet, r.x, r.y, r.width, r.height), texture => texture.destroy());
      releases.splice(1, 0, textures.dispose);
      const nodes = stage.sprites.map(item => {
        const node = new Laya.Sprite();
        sprites.push(() => node.destroy());
        node.texture = textures.get(item.image, item.region);
        node.size(item.width, item.height);
        node.pivot(item.width / 2, item.height / 2);
        Laya.stage.addChild(node);
        return { node, region: item.region };
      });
      return {
        canvas,
        resize(width, height) {
          Laya.stage.setScreenSize(width, height);
          canvas.style.cssText = "display:block;width:100vw;height:100vh;transform:none";
        },
        present() {
          stage.sprites.forEach((item, index) => {
            const binding = nodes[index]!;
            const { node } = binding;
            if (binding.region !== item.region) {
              node.texture = textures.get(item.image, item.region);
              node.size(item.width, item.height);
              binding.region = item.region;
            }
            node.alpha = item.opacity ?? 1;
            node.visible = item.visible;
            node.pos(item.x, item.y);
            // 框架与 Canvas 使用弧度，只有 Laya 节点使用角度。
            node.rotation = item.rotation * 180 / Math.PI;
          });
        },
        dispose,
      };
    } catch (error) {
      return rollback(error);
    }
  },
};
