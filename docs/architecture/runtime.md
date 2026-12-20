# Framework 与 Runtime：一份玩法如何运行和验收

[Studio 产品总纲](../product/README.md) · [架构与模块边界](README.md) · [Framework 源码、构建与分发](../../packages/framework/README.md)

找源码从 [packages/framework](../../packages/framework/) 进入。**Framework 是独立包 `game-framework-lite`，Runtime 只是其中的逻辑核心。** Studio 没有另一个 `tools/runtime`。`packages/core` 管项目文件，不推进游戏。

## 代码导航

- [runtime/](../../packages/framework/runtime/)：状态、时钟、逻辑输入和碰撞等，不依赖 DOM、Node.js 或具体引擎。
- [renderers/](../../packages/framework/renderers/) 与 [platforms/](../../packages/framework/platforms/)：画面后端和平台宿主。换后端应保留玩法，但仍须重新验证输入、资源与显示。
- [acceptance/](../../packages/framework/acceptance/) 与 [build/](../../packages/framework/build/)：开发期的规格回放与构建分发，不随游戏交付。

## 为什么不放进 Developer

Developer 把确认的设计做成游戏，Tester 也要能独立重放同一份玩法。若框架由 Developer 私有，游戏或测试工具就需要依赖生产工具才能使用这些能力。反过来，把整包都称为 Runtime 也会掩盖开发期代码的边界。

因此保留一个框架包，内部按职责分层。玩家端只带使用到的 `runtime/` 逻辑、`renderers/` 后端和 `platforms/` 宿主；`acceptance/` 供开发期验收，`build/` 处理构建与分发。分层不改变 `game-framework-lite/web`、`/mini/host`、`/acceptance` 和 `/vite` 等公开路径，也不要求使用 Studio。

## 为什么运行逻辑不绑引擎

**引擎更新很快，能不能换引擎而不重写玩法？** 如果碰撞依赖场景节点、得分依赖动画回调、输入直接修改引擎对象，换引擎时就得重写规则。我们选择保留一份玩法模型，把时间、输入和绘制接到模型外面。可移植的是规则、状态和逻辑指令；着色器、平台服务、资源格式和输入适配仍可能需要重做。

**轻量小游戏是否一定需要完整引擎？** 不需要。Canvas 2D 足以表达玩法时，可以只用平台绘图能力。需要更多精灵或特定引擎能力时再评估 PixiJS、LayaAir。AI 能帮忙写代码，不能消除下载、启动和渲染成本。比较包体时要用同一游戏和素材，区分框架核心、适配器及包含引擎的完整发布包，不能拿核心大小当作游戏大小。

因此原框架采用**同一工程、一份玩法、构建时选择后端**。不是为每个引擎养一套游戏，也不是让玩家下载所有引擎再运行时切换。

## 为什么从安装包接入改为统一源码

早期 Studio 使用固定版本的 `.tgz`，便于先验证游戏能否独立运行。但修改框架、设计回放用例和接入 Tester 时，开发者与编程助手需要在两个仓库之间切换，还要反复重新打包才能看到修改。因此将原仓库 `7fc3b57` 的运行时源码、测试和分发工具统一到 [packages/framework](../../packages/framework/)，原仓库保留历史，不再是 Studio 构建的前提。

统一维护不改变依赖边界。Studio 用 npm workspaces 解析包名，游戏仍按原有公开接口导入。外部游戏使用 `npm run pack:framework` 生成的独立安装包，不需要工作台或整个仓库。原仓库的游戏、项目管理 CLI 和脚手架没有一并迁入，避免和 Studio 的项目格式及工具重复。

## 一帧的职责边界

以 Studio 的「云芽跳跳」为例，文件名是分工示例，不是所有项目的必填结构。

1. [main.ts](../../examples/sprout/src/main.ts) 对接浏览器，把键盘和指针转换为方向，把经过的时间交给游戏。平台坐标、DOM 事件、存储和音效留在宿主侧。
2. [session.ts](../../examples/sprout/src/session.ts) 使用 `FixedStep` 按 60 Hz 推进逻辑。一次显示刷新可能对应零次或多次更新。每个逻辑步用 `InputTape` 记录指令，没有变化也推进空步；回放时改从 `playback` 取指令。暂停不推进，恢复前重置时钟。
3. [model.ts](../../examples/sprout/src/model.ts) 只根据初始状态、种子和每步指令更新移动、碰撞、得分与结束条件。不要从系统时间、渲染帧数或引擎节点反推玩法。纯装饰效果不得消耗玩法的随机序列。
4. [scene.ts](../../examples/sprout/src/scene.ts) 读取状态绘制画面。去掉显示和真实输入后，Node.js 仍能推进同一个模型，不需要写第二套模拟玩法。

## 框架能力与 Studio 接入范围

- **核心**：只依赖 ES2022，不引用 DOM、Node API 或具体引擎。按需使用时钟、事件与状态、碰撞、相机、动画、粒子和资源管理。小玩法直接调用 `step` 即可，不强制套场景系统或完整刚体引擎。
- **生命周期**：复杂游戏可用 `Game` 切换 `World`，模块和控制器按作用域管理。监听、定时器、实体和资源引用归属 `Scope`，退出时释放，异步返回后检查作用域是否已关闭。`AssetManager` 可共享加载结果，单个等待者退出不应取消其他持有者。不要把一局的状态留在全局服务里。
- **Web 宿主与渲染**：原框架通过 `Backend`、`Renderer2D`、`Stage2D` 隔离引擎。使用框架模板时，`@renderer` 在开发或构建时解析为 Canvas、PixiJS 或 LayaAir 的一个实现。玩法不判断引擎类型，发布一份产物只带选中的后端。
- **原生小游戏宿主**：微信和抖音走独立的 Canvas、触摸、安全区、存储与音效适配，不依赖浏览器 DOM。复用玩法不等于能把 Web 构建目录直接导入平台。模拟宿主通过也不代表真机验收通过。

### 实际用到的能力

根依赖和锁文件将 `game-framework-lite` 1.0.0 链接至本仓库工作区。Studio 示例使用 Canvas 和固定步长回放；[构建配置](../../examples/sprout/vite.config.mjs)在构建期用 `core` 校验素材。浏览器不加载 `core`、Designer、AI 服务或测试驱动。

Developer 的 [v1 播放器](../../tools/developer/src/player.ts)和 [v2 播放器](../../tools/developer/src/motion-player.ts)都用 `FixedStep` 驱动自己的玩法模型。模型规则属于 Developer 支持的方案，并没有塞进通用 Runtime。Tester 用框架验收入口推进同一模型，不依赖渲染层。

三套 Web 后端、Vite 渲染配置和小游戏宿主已随源码迁入；Workbench 尚未提供对应切换和真机发布入口。当前 [Publisher](../../tools/publisher/README.md) 只输出独立 Web ZIP。

## 如何让 AI 写的游戏可以验收

原框架把「说明规则」和「验证规则」分开。使用 Tester 时要区分以下文件，特别是两种同名清单：

- **Studio 的 [game.json](../specifications/game-manifest.md)** 标识项目，必填 `formatVersion` 和 `name`。原框架项目命令里的 `game.json` 可以配置 `renderer`、`acceptance`；这不是 Studio 的必填约定，不能直接用旧模板覆盖项目清单。
- **Studio 的 [design/brief.json](../specifications/design-brief.md)** 表达可编辑的设计意图。设计说明里的自然语言不会自动执行，画布坐标也不是物理参数。
- **原框架的 `game.spec.json`** 描述目标、操作、规则及固定输入用例。原框架的 `brief` 和 `accept` 不是 Studio 根目录命令。[Tester](../../tools/tester/README.md) 通过 `game-framework-lite/acceptance` 使用相同的规格，读取云芽跳跳的 `game.spec.json` 或 Developer 确认方案内的 `spec`，只运行内置驱动。

测试先明确版本、种子、步长、逻辑指令和预期状态。`tick: 0` 是第一次推进前的输入，`at: 0` 是初始状态，`at: 1` 才是第一步完成后的状态。遇到差异，应保留原输入和首个不符的步骤、字段、期望值与实际值。测试适配器只做输入解码和状态提取，不复制规则，不用实际结果生成预期。

当前 Studio 用[示例回归测试](../../tests/sprout.test.mjs)直接验证真实模型：种子 `2026` 的 24 跳基准在 1,154 个逻辑步后达到 248 米、收集 24 颗星；用 30、60、120 Hz 显示节奏重放同一录像并比较状态。该基准验证的是同一玩法版本下的逻辑，不保证跨版本录像兼容、画面一致或真机性能。

## 修改前先判断归属

- **具体游戏**：改规则、表现、关卡或专用脚本，在对应游戏内实现。Studio 只有云芽跳跳一个公开示例，跨题材回归使用[固定测试输入](../../tests/fixtures/README.md)。
- **Studio**：项目管理、设计交接、测试报告和构建入口留在生产工具与公共包。不要把项目扫描、模型请求或编辑器依赖加入游戏。
- **Framework**：跨游戏的核心、渲染、宿主、验收与构建能力在 `packages/framework/` 维护。修改后执行 `npm run check` 和 `npm run verify:framework`，检查公开入口、外部消费、资源释放和包体，按改动范围验证对应宿主。1.x 的兼容对象是公开调用方式，不是内部路径、示例源码或第三方引擎版本。
