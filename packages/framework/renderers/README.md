# Web 渲染后端

[返回框架首页](../README.md) · [精灵与后端接口](sprites.ts) · [输入与帧时钟](../platforms/web/canvas.ts)

## 选择渲染后端

使用 `game-framework-lite/vite` 的项目可以从 `@renderer` 导入 `backend`。开发或构建时指定 `canvas`、`pixi`、`laya` 之一，Vite 只打包对应的实现。Canvas 2D 不需要额外渲染库；PixiJS 8 使用 WebGLRenderer；LayaAir 3.3 需要下方两份引擎脚本。

[渲染配置](../build/render.mjs) 将 `@renderer` 静态解析到唯一实现，生产构建会检查后端、引擎依赖和验收代码隔离，参见 [npm 包接入说明](../build/package.md)。Studio 的云芽跳跳直接通过 `attachCanvas` 手绘，不使用此别名。

也可以直接从 `game-framework-lite/web/canvas-view`、`game-framework-lite/web/pixi` 或 `game-framework-lite/web/laya` 导入 `backend`。只用 Canvas 时无需安装 PixiJS；选用 PixiJS 时由游戏项目安装 `pixi.js@8.23.0`。

## LayaAir 首次构建和离线使用

`build/laya.mjs` 从 [官方 3.3 Web 示例](https://layaair.com/3.3/demo/) 下载 `laya.core.js`、`laya.webgl_2D.js`，校验 SHA-256 后缓存至 `.tools/laya33/`。不使用 npm 上的旧版 `layaair` 包。只有实际选择 LayaAir 开发或构建时才需要这些库，生产页面没有外部 CDN 请求。

离线可提前将相同文件放到缓存目录，或用环境变量 `LAYA_LIBS` 指向包含两份文件的本地目录。指定目录时不会联网。若官方更新文件，校验失败会停止该目标，需核实兼容性后再更新哈希。外部项目可复用 `layaLibraries()` Vite 插件，或自己将校验过的文件复制进网页旁的 `laya-engine/`。部署前按引擎授权保留所需许可证及声明。

这是 Web 运行时接入，不是 LayaAir IDE 工程或微信、抖音原生发布包。LayaAir 使用独立同源 iframe 隔离其全局舞台、视口和事件，外层页面驱动唯一的玩法时钟。宿主需允许加载同源脚本及内嵌页面。

## 对接新的后端

扩展新的 Web 后端时，实现 `renderers/sprites.ts` 的 `Backend.mount`，提供 `resize`、`present`、`dispose`，在 `build/render.mjs` 的 `adapters` 里登记入口，检查构建和基准结果。精灵中心为原点、位置为逻辑像素、旋转为顺时针弧度。创建后保持顺序、源图和目标尺寸不变，可更新位置、显隐、旋转、`opacity`（默认 1）和 `region`（默认整图）。复用图集中的区域对象，便于 PixiJS 和 LayaAir 按源图与区域缓存子纹理。LayaAir 上传画布时需声明 sRGB 和预乘透明度，避免半透明光晕过曝。

## 挂载与卸载

`attachCanvas` 适用于自行绘制；`attachSurface` 统一管理指针、可见性和帧循环。页面在后台挂载时不会请求帧，恢复后的第一帧时间差为零。首次 `resize` 抛错时，宿主会断开尺寸观察。

宿主和渲染器分别拥有不同资源。`await backend.mount(...)` 成功后，先用 `scope.defer(() => renderer.dispose())` 登记渲染器，再用 `scope.defer(attachSurface(...))` 登记宿主。作用域逆序清理，先停帧和解绑，再释放渲染资源。若挂载中途退出，等 `mount` 返回后先登记销毁，再检查 `scope.closed`，避免给已退出的世界重新启动帧循环。

PixiJS、LayaAir 挂载失败时会尝试回收已经创建的资源。已销毁的纹理缓存不能再调用 `get`；需要重开时重新挂载。出现清理异常时查看 `AggregateError.errors`，不要重试销毁同一个资源。
