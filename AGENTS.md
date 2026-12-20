# Game Studio Lite 开发约定

适用于整个仓库。面向轻量级 2D 游戏，优先支持本地文件、离线使用和可重复验证。

- 新会话先读 [README](README.md)、[Studio 产品总纲](docs/product/README.md)和[架构边界](docs/architecture/README.md)。继续开发时对照[路线图](docs/roadmap/README.md)、现有代码和测试，区分产品目标、框架已有能力、Studio 已接入能力和未验收项。
- 涉及游戏开发、引擎、测试或发布，先读 [Framework 与 Runtime 设计沿革](docs/architecture/runtime.md)。玩法独立于渲染器和平台；用真实模型做固定输入回归。共享框架在 [packages/framework](packages/framework/README.md)，不属于 Developer。`runtime/` 是无平台依赖的逻辑核心，`renderers/` 与 `platforms/` 分别放后端和宿主；`acceptance/` 与 `build/` 不进入玩家端。
- Framework 保留 `game-framework-lite` 包名及公开入口，不能依赖 Studio 工具或其他工作区包。只在本仓库维护源码，不恢复旧 `.tgz` 依赖或同步修改原框架仓库。修改框架后额外运行 `npm run verify:framework` 验证独立使用。
- [公开示例只有云芽跳跳](docs/decisions/0002-example-policy.md)。`examples/` 只保留 `sprout/`，未经用户明确要求不新增、替换或注册示例。`games/` 是用户项目，不用于存放回归数据；不要随工具变更一起提交。
- 涉及创意与设计交接，先读 [Designer 设计与验收](docs/product/designer.md)。用空项目和非跳跃题材检查通用性。优先在测试中构造输入；复用工程放 [tests/fixtures/](tests/fixtures/README.md)，写入前复制到临时目录。
- 改变长期设计取舍时记录原因和适用范围，更新对应专题；实现进度和验证缺口更新到路线图。不要把讨论中的候选方案当作已批准的需求。
- 多会话并行时先检查 `git status`，明确本次负责的模块。共享配置、锁文件和文档按改动内容核对，只提交本次工作，不覆盖其他会话的修改。
- 生产工具放在 `tools/*`，共用能力放在 `packages/*`。Studio 是整个产品，`tools/workbench` 是可选入口，业务能力留在对应工具中。
- 使用 TypeScript、ESM 和 npm workspaces。只通过包的公开入口跨包引用，例如 `@game-studio-lite/protocol`。
- 不把编辑器、AI SDK 或开发工具引入游戏运行时。不直接依赖相邻仓库的本机路径。
- 修改项目文件格式时，同步更新 `docs/specifications/` 和 `tests/`，明确旧版本和未知字段的处理。保留云芽跳跳作为旧稿回归基准，不为演示新格式修改它。
- 不手改构建产物。新增依赖时同步更新根目录 `package-lock.json`。
- 提交代码前在根目录运行 `npm run check`，说明未验证的部分。文档与协作说明使用简体中文。
