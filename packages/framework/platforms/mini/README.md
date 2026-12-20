# 原生小游戏宿主

[返回框架首页](../../README.md) · [平台接口](api.ts) · [画布与输入](host.ts) · [平台服务](services.ts)

这里封装微信和抖音小游戏中用到的最小平台接口。它不是浏览器容器，不读取 DOM，也不负责某个游戏的关卡、资源清单或打包规则。

## 如何接入一个游戏

1. 在游戏入口注入满足 `MiniAPI` 的平台对象和 `FrameClock` 帧时钟。宿主只依赖这些接口，不在玩法里读取 `wx` 或 `tt`。
2. 先调用 `attachMini(api, clock, app)` 创建上屏画布，再加载素材或创建离屏画布。把返回的清理函数交给游戏生命周期，例如 `scope.defer(detach)`。
3. 在 `app.pointer(x, y)` 中把逻辑坐标转成玩法指令。`viewport` 已处理像素比、安全区、菜单按钮和等比缩放，留白触摸不会传入。
4. 在 `app.frame(ctx, elapsed)` 中按秒推进 `FixedStep`，同步精灵，调用 `drawSprites`，最后绘制 HUD。可与 Web 共用精灵布局，但图片对象必须由当前宿主创建。
5. 在 `app.suspend()` 暂停本局并停止音效。返回前台后宿主重算视口，首帧时间差为零。是否自动继续由游戏决定。

`detach()` 可以重复调用。卸载会先让回调失效，再尝试停帧并解绑所有监听。平台的某个 `off` 抛错不会中断其他解绑，最后通过 `AggregateError` 报告；这不代表平台已成功移除报错的监听。注册失败且回滚也失败时，`errors[0]` 保留原始注册错误。

## 服务与验证

- `miniImage` 把平台图片事件转成 Promise，可作为 `AssetManager` 的加载函数。素材路径以发布包为准。
- `miniStorage` 提供 `saveSlot` 所需的同步字符串存储。`miniAudio` 按音效名复用原生音频对象，退出时调用 `dispose()`。
- Framework 的 `npm run build` 把适配器编译到 `dist/platforms/mini/`，不会生成可交给平台的游戏项目。`npm test` 包含[模拟宿主测试](../../tests/mini-host.test.ts)，不依赖原仓库的具体游戏。
- [模拟设备](../../tests/mini-device.ts) 用于离线验证触控、窗口和生命周期；真机仍需确认平台 API、音效、字体和屏幕适配。
