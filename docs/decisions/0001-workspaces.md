# 0001：区分生产工具和基础包

状态：已采用。

Designer 和 Publisher 可以独立打开同一个项目。游戏运行时不应携带编辑器、发布工具或 AI 客户端的依赖。

## 决定

采用一个 npm workspaces 仓库。`tools/*` 放可独立运行的生产工具，`packages/*` 放可复用的基础能力。Studio 指整个产品，不创建 `tools/studio`。`tools/workbench` 是图形入口，不是其他工具的运行前提。

框架以 `game-framework-lite` 包名独立提供公开入口，只有选择使用它的游戏才需要接入。游戏项目不必注册成 npm 工作区。

## 维护成本

每个包维护自己的公开导出，TypeScript 项目引用表达构建顺序。用根目录的 `npm run check` 做集成验证；框架还需要验证仓库外安装。工具之间共享逻辑，不依赖某一个图形界面常驻。
