# 架构与模块边界

Game Studio Lite 是整个产品。根目录使用 npm workspaces 管理 `tools/*` 和 `packages/*`，游戏项目不需要成为工作区成员。

各角色为什么分开、如何交接，见 [Studio 产品总纲](../product/README.md)。本文描述代码边界；规划中的工具和包不要求提前建立。

## 依赖方向

`tools/` 中的[生产工具](../../tools/README.md)通过包的公开入口使用 `packages/`，不跨目录引用另一个工具的内部代码。工具通过项目文件协作，不要求同时运行。`packages/` 不依赖 `tools/`。

基础包按实际需求建立：

- `protocol`：校验已解析的项目清单、设计说明和素材路径，不访问文件系统。
- `core`：通过 `protocol` 的公开入口校验数据，使用 Node.js 文件系统打开、保存项目和定位素材，不依赖特定 UI。
- [framework](../../packages/framework/README.md)：共享游戏框架，保留包名 `game-framework-lite`。Runtime、渲染器和平台宿主与开发期验收、构建工具分开。框架不依赖任何 Studio 工具和项目管理包。
- `ai`：适配模型服务。离线编辑、校验和回放不以模型服务为前提。
- `ui`：多个工具实际复用的界面组件。
- `cli`：供人和自动化调用的命令行入口，调用已有能力，不复制业务逻辑。

## Workbench

[Workbench](../../tools/workbench/) 是可选的本机图形入口。服务通过 `core` 读取 `games/`、`examples/` 的直接子目录，创建项目与 Designer 共用 `createProject`。项目名可改，目录标识不变。工作台通过 `@game-studio-lite/designer/server` 绑定项目并提供返回链接。仅内置 `examples/sprout` 可使用自身的 Vite 配置和游戏入口。原型项目由独立工作线程调用 Developer 生成并试玩 `web/`，不执行扫描目录中的脚本。

项目页按设计、开发、测试、发布组织。分支编辑器调用 Developer 的 `branches` 入口生成候选；草稿不作为项目进度。进度来源是实际设计、方案校验、与测试来源和版本相符的最近报告及 `dist/` 下对应 ZIP，不另外保存阶段标记。报告只反映玩法验收，不验证美术或页面变化。发布总是重新测试和构建，只打包静态站点，不将项目文件上传到外部。

工作台通过 Developer 的公开入口取得交接文字、检查候选与确认方案。确认时同时比对设计指纹和原方案内容摘要，拒绝旧窗口写入；同一工作台串行保护同一项目的确认操作，不提供跨进程写锁。Tester 提供按项目运行、报告列表与重放入口；浏览器只传已发现的项目标识和报告文件名，不能指定任意输入脚本、报告路径或输出位置。

工作台和各工具分别监听 `127.0.0.1` 的动态端口。启动与停止要求同源请求，浏览器只能提交已知的项目标识和工具类型。工作台按工具和项目复用服务，关闭时释放服务，不管理从命令行独立启动的实例。

## Designer

[Designer](../../tools/designer/) 是独立的创意画布，不依赖 Runtime、具体游戏或 AI 服务。Vite 构建静态页面，由本机 Node.js 服务在 `127.0.0.1` 提供。默认从空白草稿开始，首次保存时由服务在 `games/` 下生成独立项目，按 ID 重开。显式传入项目目录时服务只读写指定项目。所有项目通过 `core` 打开和保存，保存时核对修订号，避免旧标签页覆盖后续修改；保存期间的磁盘变化仍由 `core` 检查。

画布使用原生 TypeScript 和 Canvas 2D，直接编辑[通用草图](../specifications/design-brief.md)。`model.ts` 处理几何、对象关系、历史和旧稿读取，可以脱离 DOM 测试；`board.ts` 处理指针、快捷键和视口；`paint.ts` 共用屏幕、PNG 和模型输入的绘制逻辑，网格和选区不进入导出。`main.ts` 连接项目、属性面板、导出和设计助手。原 `scene.ts` 仅保留旧版场景交换接口，新画布不依赖它或 Excalidraw。编辑器代码不进入游戏构建。

可选的 `packages/ai` 仅由服务端使用。`GET /api/assistant` 只返回是否已配置；用户点击生成后，`POST /api/assistant` 提交文字及可选 PNG，通过 Responses API 生成策划或视觉稿。模型服务不接收项目路径、密钥以外的进程配置或项目原始文件。结果由用户确认是否加入项目。没有密钥时不阻塞编辑、保存或导出。

## Developer

[Developer](../../tools/developer/README.md) 通过 `core` 读取本地项目，复用 Designer 公开的 `document` 入口生成交接文字。只有显式 `propose` 或工作台「AI 生成方案」请求 `packages/ai`，候选与人确认的[开发方案](../specifications/development-plan.md)分开。设计指纹用于检测过期方案，不从画框顺序或形状猜测规则。

Node 验收器与浏览器复用同一份玩法。v1 [状态模型](../../tools/developer/src/model.ts)描述离散事件，v2 [移动模型](../../tools/developer/src/motion.ts)按 60 Hz 处理整数位移、静态矩形和触发区。连续坐标不展开为大量离散状态，两版分开打包和计算模型指纹。碰撞顺序、落地和收集条件是该原型协议的规则，不修改 Runtime 通用相交语义。键盘、指针及 Canvas 绘制留在浏览器。

v2 的 `layout` 是交接方式，不是第三套玩法模型。Designer 通过公开的 `model` 入口提供已保存画框的可用对象、局部几何与样式。Developer 的 [resolveLayout](../../tools/developer/src/layout.ts) 按方案引用同时生成 `world` 和绘制图层，防止一份坐标写在草图、另一份写在方案。Tester 只依赖展开后的玩法，工作台预览与游戏共享[图层绘制](../../tools/developer/src/layout-view.ts)。对象绑定显式写在开发方案中，Designer 不添加玩家、障碍等预制工具。

通过校验后仅将规则与必要的画面数据填入工具控制的模板，在临时目录用 Vite 编译，不加载项目脚本、配置或插件。每次导出独立源码和 Web 包，避免覆盖作者代码。新题材应优先更改项目方案，不向通用工具添加示例分支。

## Tester

[Tester](../../tools/tester/README.md) 通过 `game-framework-lite/acceptance` 解析规格和执行断言。每条用例启动两个独立实例，记录检查点快照，用于区分「与预期不符」和「两次运行不一致」。Developer 的公开 `readPlan`、`parsePlan` 分开处理项目读取和规则校验，因此即使验收失败也能取得可复现输入。

云芽跳跳使用仓库固定路径的薄驱动调用真实玩法，不将测试代码打入游戏。其他项目只接受已确认的声明式方案，报告不决定模块加载路径。[报告](../specifications/test-report.md)带有版本、输入和预期，重放不依赖原型目录。此能力只覆盖模型检查点，不包括渲染和真机验证。

## Publisher

[Publisher](../../tools/publisher/README.md) 负责 Web 发布，Workbench 只调用其公开入口并显示结果。发布先检查素材并通过 Tester 重新验收，再由生产工作线程构建。Developer 通过 `withWebBuild` 提供临时静态目录，不额外生成源码副本；只有内置云芽跳跳的真实目录使用其 Vite 配置。构建输入、验收记录变化或超过包体预算时拒绝交付。

发布 ZIP 只含 `index.html` 与 `assets/`。新包名称包含测试与构建输入指纹、包内容摘要前缀和时间戳；测试指纹不涵盖的原型图层绑定、内置游戏页面及源码也纳入判断。旧版工作台 ZIP 仅按测试指纹兼容识别。命令行的发布包预览从 ZIP 提供本机静态服务，不依赖项目路径，不在工作台另设第二个试玩入口。

## Framework 与 Runtime 接入

先读 [Runtime 设计沿革与接入范围](runtime.md)。注意两个「核心」：Studio 的 `@game-studio-lite/core` 用 Node.js 管理项目文件；原框架的 `game-framework-lite` 核心推进游戏逻辑，不读 Studio 项目目录。前者可以在构建阶段检查项目，后者随游戏运行。

[云芽跳跳](../../examples/sprout/) 沿用原框架的跳台示例玩法，通过 npm 工作区链接使用 [Runtime](../../packages/framework/runtime/) 和 [Web 宿主](../../packages/framework/platforms/web/)，不依赖相邻仓库或预制安装包。`src/model.ts` 只推进一帧玩法；`src/session.ts` 用 `FixedStep` 以 60 Hz 推进逻辑、记录方向变化并重放；`src/main.ts` 连接输入和 `attachCanvas`；`src/scene.ts` 根据状态绘制角色和浮岛。装饰动画不影响玩法。

`core` 只在游戏构建前检查项目和素材。浏览器运行时不加载设计概要、编辑工具、Vite 或 Node.js 模块。[固定输入测试](../../tests/sprout.test.mjs)使用框架的 `InputTape` 和 `playback` 比对同一版本的玩法状态，不承诺不同版本的录像兼容。

## 游戏项目与仓库

游戏以 `game.json` 标识。只要求[最小清单](../specifications/game-manifest.md)，可选的[设计说明](../specifications/design-brief.md)放在 `design/brief.json`，引用项目内 `assets/` 下的素材。后续按需增加 `src/` 和 `tests/`。测试报告和发布产物应可重新生成，不作为设计输入。

根目录通过 TypeScript 项目引用按依赖顺序构建。类型检查生成声明文件，使 `core` 在全新安装时也能解析 `protocol` 的公开类型。新增 TypeScript 工作区时，在根 `tsconfig.json` 和依赖方配置中登记引用。

仓库中的 `examples/` 保存可验证示例，`tests/` 验证跨包行为。`games/` 存放本地创作项目；后续按需用 `templates/` 存放新项目模板、`scripts/` 存放仓库维护脚本。独立游戏也应能保存在仓库之外。
