# 架构与模块边界

Game Studio Lite 是整个产品。根目录使用 npm workspaces 管理 `tools/*` 和 `packages/*`，游戏项目不需要成为工作区成员。

## 依赖方向

`tools/` 中的[生产工具](../../tools/README.md)通过包的公开入口使用 `packages/`，不跨目录引用另一个工具的内部代码。工具通过项目文件协作，不要求同时运行。`packages/` 不依赖 `tools/`。

基础包按实际需求建立：

- `protocol`：校验已解析的项目清单、设计说明和素材路径，不访问文件系统。
- `core`：通过 `protocol` 的公开入口校验数据，使用 Node.js 文件系统打开、保存项目和定位素材，不依赖特定 UI。
- Runtime：游戏直接使用 `game-framework-lite` 的公开入口。暂不创建仅转发接口的 `packages/runtime`，不迁入框架源码。
- `ai`：适配模型服务。离线编辑、校验和回放不以模型服务为前提。
- `ui`：多个工具实际复用的界面组件。
- `cli`：供人和自动化调用的命令行入口，调用已有能力，不复制业务逻辑。

## Runtime 接入

[云芽跳跳](../../examples/sprout/) 沿用 `game-framework-lite` 的 `examples/sprout` 示例玩法，使用[仓库内的框架安装包](../../vendor/README.md)和根锁文件，不依赖相邻仓库。`src/model.ts` 只推进一帧玩法；`src/session.ts` 用 `FixedStep` 以 60 Hz 推进逻辑、记录方向变化并重放；`src/main.ts` 连接输入和 `attachCanvas`；`src/scene.ts` 根据状态绘制角色和浮岛。装饰动画不影响玩法。

`core` 只在游戏构建前检查项目和素材。浏览器运行时不加载设计概要、编辑工具、Vite 或 Node.js 模块。[固定输入测试](../../tests/sprout.test.mjs)使用框架的 `InputTape` 和 `playback` 比对同一版本的玩法状态，不承诺不同版本的录像兼容。

## 游戏项目与仓库

游戏以 `game.json` 标识。只要求[最小清单](../specifications/game-manifest.md)，可选的[设计说明](../specifications/design-brief.md)放在 `design/brief.json`，引用项目内 `assets/` 下的素材。后续按需增加 `src/` 和 `tests/`。测试报告和发布产物应可重新生成，不作为设计输入。

根目录通过 TypeScript 项目引用按依赖顺序构建。类型检查生成声明文件，使 `core` 在全新安装时也能解析 `protocol` 的公开类型。新增 TypeScript 工作区时，在根 `tsconfig.json` 和依赖方配置中登记引用。

仓库中的 `examples/` 保存可验证示例，`tests/` 验证跨包行为。后续 `games/` 存放仓库内游戏，`templates/` 存放新项目模板，`scripts/` 存放仓库维护脚本。独立游戏也应能保存在仓库之外。
