# 架构与代码入口

Studio 用本地项目文件连接多个工具。Workbench 提供界面和本机服务，命令行直接调用各工具公开入口；两种入口读写同一份项目。玩家运行的是构建后的游戏，不需要工作台常驻。

## 先认清三种目录

- `games/<项目>/`：作者的工作目录。项目名在 `game.json`，不是目录名。工作台发现直接子目录；独立工具也可以接收仓库外的项目路径。
- `examples/sprout/`：唯一公开示例，包含真实游戏源码。工作台不注册其他 `examples/` 子目录。
- `tests/fixtures/`：测试输入，不在项目库中出现。要写入时先复制到临时目录。见[目录边界](../decisions/0002-example-policy.md)。

## 沿一次项目修改跟踪代码

### 1. 创建与保存

[Workbench 服务](../../tools/workbench/src/server.ts) 通过 [core](../../packages/core/src/index.ts) 创建、打开项目，读取[清单](../specifications/game-manifest.md)与可选的[设计概要](../specifications/design-brief.md)。`protocol` 只校验数据；文件访问、路径与保存冲突由 `core` 处理。没有设计稿的项目仍可打开。

[Designer](../../tools/designer/src/main.ts) 通过本机服务保存名称、说明、草图和引用。工作台启动时绑定当前项目；独立启动时可新建或指定目录。编辑状态与磁盘修订不一致时拒绝覆盖。保存按文件替换，不提供跨文件事务和跨进程锁。

### 2. 交接与确认

[Developer](../../tools/developer/src/index.ts) 使用 Designer 公开的 `document` 和 `model` 入口生成任务、画框列表和设计指纹。离线分支编辑器、外部助手和模型提案都产生候选。工作台确认时检查设计指纹与旧方案摘要，运行用例，通过后才替换 `development/plan.json` 并停止旧原型服务。

两种[方案](../specifications/development-plan.md)分别调用[状态转换模型](../../tools/developer/src/model.ts)和[移动模型](../../tools/developer/src/motion.ts)。`layout` 是移动模型的一种输入；[布局解析器](../../tools/developer/src/layout.ts)从对象绑定同时生成世界坐标和绘制图层。Tester 使用展开后的规则，工作台与游戏共用布局绘制逻辑。

### 3. 试玩与测试

这里有两条实现路径，不能把它们混为一谈：

- **作者的声明式项目**：Developer 在临时目录编译自己的模板。试玩时输出 `dist/developer-*/`，包括可编辑源码、验收规格和网页。不会执行用户目录下的 Vite 配置、插件或源码。改动生成目录不会反向更新方案。
- **内置源码示例**：云芽跳跳直接运行仓库内的游戏入口。它通过 [session.ts](../../examples/sprout/src/session.ts) 推进模型，由固定的[验收驱动](../../examples/sprout/src/acceptance.ts)连接测试。复制到 `games/` 不会获得执行任意源码的权限。

[Tester](../../tools/tester/src/index.ts) 使用 `game-framework-lite/acceptance` 校验规格，分别运行两局，检查预期并比较快照。结果写入 [reports/tester-*.json](../specifications/test-report.md)。报告可独立复现；项目页只采纳来源、模型和工具版本相符的最近记录。

### 4. 发布

[Publisher](../../tools/publisher/src/index.ts) 检查素材、重新测试，在独立线程做生产构建。普通项目由 `withWebBuild` 提供临时站点；内置示例使用自身构建配置。打包时只收集静态网页和资源，校验入口、直接引用与体积。检测到输入或验收记录变更时中止。

新包名关联测试、构建输入、内容摘要和时间。旧包只有测试指纹，按兼容路径识别。`dist/web-*.zip` 是交付物；常规示例构建只清空 `dist/site/`。命令行可直接[预览发布包](../../tools/publisher/README.md)，项目页不另设第二个试玩入口。

## 修改应该落在哪一层

- **项目页、阶段状态、服务生命周期**：`tools/workbench`。本机服务监听 `127.0.0.1` 动态端口，写操作要求同源。按项目复用服务；关闭试玩只关闭视图，停止服务由工作台管理。
- **编辑、方案、验收、发布行为**：放进对应的 `tools/*`，供工作台和独立入口复用。跨包只引用公开导出，不导入相邻工具的 `src/`。
- **共享基础能力**：`packages/protocol` 校验格式；`packages/core` 管理本地项目；`packages/ai` 在服务端适配模型；`packages/framework` 提供游戏框架。基础包不依赖工具。没有单独的 `packages/ui` 或 `packages/cli`。
- **游戏逻辑与宿主**：见 [Framework 与 Runtime](runtime.md)。Studio 的 `core` 管项目文件，Framework 的 `runtime/` 推进游戏，两者不能混用。

## 如何验证改动

在仓库根目录安装依赖 `npm ci`，再运行 `npm run check`。此命令检查 TypeScript、Framework 与 Studio 测试、Designer、Workbench 和示例游戏生产构建，不调用付费模型。

- 新增工作区时同步 `package.json`、锁文件、根和调用方的 TypeScript 项目引用。原始决策见[工作区分层](../decisions/0001-workspaces.md)。
- 修改 Framework 时另跑 `npm run verify:framework`，覆盖独立分发、资源释放和体积预算。
- 改界面时用空项目走通实际操作，再用云芽跳跳验证源码路径；不要把手工验收工程提交为新示例。
