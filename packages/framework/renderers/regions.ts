import type { SpriteRegion } from "./sprites.ts";
import { cleanup } from "./cleanup.ts";

/**
 * 同一张源图只上传一次，每个区域共享源纹理。两层 Map 都按对象引用查找，
 * 每帧新建坐标相同的矩形会持续分配子纹理，应复用图集定义中的对象。
 */
export function textureCache<T>(upload: (image: HTMLCanvasElement) => T,
  slice: (sheet: T, region: SpriteRegion) => T,
  destroy: (texture: T, ownsSource: boolean) => void) {
  const sheets = new Map<HTMLCanvasElement, { root: T; views: Map<SpriteRegion, T> }>();
  let closed = false;
  return {
    get(image: HTMLCanvasElement, region?: SpriteRegion): T {
      if (closed) throw new Error("Texture cache disposed");
      let sheet = sheets.get(image);
      if (!sheet) {
        sheet = { root: upload(image), views: new Map() };
        sheets.set(image, sheet);
      }
      if (!region) return sheet.root;
      if (!sheet.views.has(region)) sheet.views.set(region, slice(sheet.root, region));
      return sheet.views.get(region)!;
    },
    dispose() {
      if (closed) return;
      closed = true;
      const releases: Array<() => void> = [];
      // 子纹理只是视图。先释放全部视图，再让唯一拥有底层像素的根纹理销毁数据。
      for (const { root, views } of sheets.values()) {
        for (const view of views.values()) releases.push(() => destroy(view, false));
        releases.push(() => destroy(root, true));
      }
      sheets.clear();
      cleanup(releases).dispose();
    },
  };
}
