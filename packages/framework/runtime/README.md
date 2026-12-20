# 框架核心：时间、状态和生命周期

[返回框架首页](../README.md) · [公共导出](index.ts)

以下示例按 Framework 包根目录解析导入路径。核心不依赖 DOM、Node API 或渲染引擎；不需要场景切换的游戏可以只使用时钟、事件、数学或动画模块。

## 从一个逻辑世界开始

在 `packages/framework/` 下新建 `.ts` 文件可直接导入 `./runtime/index.ts`，用 Node.js 24 运行。游戏项目请从 `game-framework-lite` 导入：

```ts
import { Game, Signal, type World } from "./runtime/index.ts";

const services = { score: new Signal(0) };
const game = new Game(services);
const world: World<typeof services> = {
  modules: [
    ({ clock, scope, services }) => {
      clock.every(scope, 60, () => services.score.value++);
      return [
        ({ scope, services }) => {
          services.score.subscribe(scope, score => console.log(score));
        },
      ];
    },
  ],
};

await game.replace(world);
for (let tick = 0; tick < 120; tick++) game.step(1 / 60);
game.dispose(); // 输出 0、1、2；结束时自动解绑
```

## 管理归属和退出

- `Game` 持有当前 `World` 和显式注入的服务。在第一次进入前，用 `game.use((services, scope) => …)` 同步安装全局能力。不要把某一局的数据放进跨局服务，除非有意保留。
- `World.modules` 按序加载。每个 `Module` 是一个函数，可异步加载、返回一组 `Controller`。控制器同步挂载，只有返回更新函数的控制器才逐帧执行。控制器作用域关闭时立即移除对应更新，即使两个控制器返回同一函数，也能独立卸载。
- `await game.replace(world)` 会先释放旧世界，再初始化新世界。成功返回 `true`，被替换或销毁返回 `false`，当前请求失败则释放已创建的资源并抛错。**不会恢复旧世界**，调用方负责重试或回到菜单。只有 `enter` 完成才开始调度和更新。
- `scope.defer(cleanup)` 注册同步清理，返回提前释放函数。子作用域、定时器、监听均可提前销毁，重复释放安全。清理逆序执行，即使某项失败也继续，最后抛出 `AggregateError`。
- 插件或世界初始化失败且回滚也失败时，`AggregateError.errors[0]` 是原始错误，`errors[1]` 是清理错误。排查时先看前者。
- 取消世界不会自动终止任意外部 Promise。异步代码要先登记取消动作，等待后检查 `scope.closed` 再修改状态。已加载资源尽早登记释放函数；作用域已关闭时登记会立即释放。

## 资源和对象复用

- `Pool` 限制闲置数量，拒绝重复或外部归还，销毁时包括已借出的对象。
- `AssetManager.acquire(scope, key)` 为并发请求共用加载结果，最后一个拥有者退出时释放，加载失败可以重试。等待期间关闭 `scope` 会让本次申请立即拒绝，其他持有者继续等待。用 `await` 或 `catch` 处理拒绝；在异步模块中可以直接 `await`，由 `Game.replace` 处理被切场取消的请求。
- `await manager.acquireGroup(scope, keys, (loaded, total, key) => …)` 按键去重并行加载，进度按完成顺序报告，成功返回按输入顺序排列的 `ReadonlyMap`。加载失败、进度回调抛错或作用域提前退出时，整组释放自己的引用，不影响其他使用者。取消不会强制中止底层请求；无人使用的迟到结果由管理器销毁。

## 状态和交互

- `EventBus` 传递瞬时事件，`Signal` 为迟到的订阅者立即提供当前状态。快照建议使用普通数据，不直接序列化带私有字段的类实例。
- `StateMachine` 仅允许状态表中列出的动作。`Panels` 按父面板管理子面板，关闭父级时连带解绑子级。`tween` 使用传入的逻辑调度器，暂停面板可以使用独立 UI 时钟，不影响回放。
- `Vector2`、`Rect`、`Circle` 为普通结构类型。`intersects` 以左上为矩形原点，要求尺寸和半径非负，边界接触也算相交。
- `new Entities<T>(scope)` 创建一组归属明确的实体。`spawn(data)` 返回带有独立作用域的句柄；`remove()` 或父级退出都会清理。遍历时删除立即生效，新增实体从下一次遍历开始参与。
- `new Camera2D(width, height, "up")` 支持向上的世界坐标；默认 `"down"`。`follow` 以指定比例移动中心，`project` / `unproject` 在世界和屏幕逻辑坐标间转换。
- `saveSlot` 通过 `StoragePort` 读写 JSON，解码器负责检查数据。`platforms/web/platform.ts` 提供浏览器存储、实现 `AudioPort` 的合成音和页面退出处理。`platforms/web/controls.ts` 按声明创建按钮，调用 `update` 同步可见性、文案和禁用状态，退出时 `dispose`。

## 时间与回放

`FixedStep.advance` 接收秒，默认固定 60 Hz，每次最多追赶 8 帧，超出部分丢弃。`Scheduler.after/every` 使用正整数逻辑帧，先于控制器更新。暂停时停止推进游戏，恢复前重置累积时间。

每个逻辑帧调用一次 `InputTape.record`，没有指令时传 `[]`。输入对象由调用方保证不可变，`playback` 按原顺序读取。重放时重建初始状态，使用相同的规则版本、种子、时间步长和输入，不读取系统时间、平台随机数或渲染帧率。它不是跨版本或跨物理引擎的一致性保证。

从外部导入录像，先用 [parseReplay](debug.ts) 校验数据并解码指令。`replayCursor` 的位置是已完成的逻辑帧数：定位到 0 表示初始状态。向前定位复用当前世界，倒退会重建世界并重新推进，不要在两次定位之间缓存旧世界的实体引用。

## 图集、帧动画和粒子

```ts
import { defineAtlas, frameClip, particleTrack } from "./runtime/index.ts";

const { frames } = defineAtlas(64, 32, { a: [0, 0, 32, 32], b: [32, 0, 32, 32] });
const swim = frameClip([frames.a, frames.b], 3, "loop");
const splash = particleTrack({
  count: 12, seed: 42, lifetime: 30, mode: "burst",
  initialize: (_, random) => ({ vx: random() * 6 - 3, vy: -4, gravity: 0.3 }),
});
const region = swim.at(5);      // 第 5 个逻辑帧取 frames.b
const sparks = splash.sample(5); // 距触发时刻 5 帧的局部坐标
```

- `defineAtlas` 只定义源图像素矩形 `[x, y, width, height]`，检查越界并冻结区域，不负责加载图片。WebGL 线性采样时建议在相邻帧间留透明边距。`frameClip` 支持 `once`（停在末帧）、`loop`、`pingpong`（端点不重复）。
- `particleTrack` 按种子初始化固定数量的粒子。`burst` 同时出发，`progress === 1` 时隐藏；`stream` 错开相位循环。速度以像素/帧计，角速度以弧度/帧计。`sample` 复用数组和粒子对象，保存快照需复制数据。
- 两者都按非负整数帧直接采样，可跳帧、倒退。需要可回放的动效时，用逻辑帧减去事件触发帧来采样；纯装饰动画可以使用独立的表现时钟。
