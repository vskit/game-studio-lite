# Game Studio Lite 开发约定

适用于整个仓库。Studio 帮助创作者表达想法、核对理解和交付游戏，不规定开发流程。优先支持本地文件、离线使用和可重复验证。

## 接手一个游戏项目

- 只拿到创意、参考图或设计稿，先复述理解，不写游戏代码。用 `npm run --silent handoff -- "项目目录" --review` 读取提问，按[确认协议](docs/specifications/alignment.md)返回本版 `source` 和 `items`。区分原意、推断、待澄清和建议，优先问影响玩法的少量关键问题。停下来让作者核对。
- 作者确认并要求实现后，用 `npm run --silent handoff -- "项目目录"` 读取本版任务。未确认或原稿变化时先复核，不替用户写 `studioAlignment` 或代为确认。不得把建议、拒绝项或旧任务当需求。不需要为了实现技术细节打断创作。
- 自行选择引擎、框架和测试方法，先看现有代码，保护已有成果。遵循[交付约定](docs/specifications/delivery.md)输出静态站点或原生小游戏工程。没有明确授权不得上传、提审或上线。
- 这些约束适用于从设计稿生成游戏，不限制按明确指令维护 Studio 自身、修复已有代码或交付已有构建。

## 维护 Studio 本身

- 新会话先读 [README](README.md) 和[当前产品边界与路线图](docs/decisions/0003-creator-workspace.md)。旧文档若与本决策冲突，以新决策为准。不要恢复强制的开发、测试阶段或默认套用旧模板。区分已接入能力、可选框架能力和未验收项。
- 涉及游戏开发、引擎、测试或发布，先读 [Framework 与 Runtime 设计沿革](docs/architecture/runtime.md)。玩法独立于渲染器和平台；用真实模型做固定输入回归。共享框架在 [packages/framework](packages/framework/README.md)，不属于 Developer。`runtime/` 是无平台依赖的逻辑核心，`renderers/` 与 `platforms/` 分别放后端和宿主；`acceptance/` 与 `build/` 不进入玩家端。
- Framework 保留 `game-framework-lite` 包名及公开入口，不能依赖 Studio 工具或其他工作区包。只在本仓库维护源码，不恢复旧 `.tgz` 依赖或同步修改原框架仓库。修改框架后额外运行 `npm run verify:framework` 验证独立使用。
- [公开示例只有云芽跳跳](docs/decisions/0002-example-policy.md)。`examples/` 只保留 `sprout/`，未经用户明确要求不新增、替换或注册示例。`games/` 是用户项目，不用于存放回归数据；不要随工具变更一起提交。
- 涉及创意与设计交接，先读[确认协议](docs/specifications/alignment.md)和[可编辑草图规范](docs/specifications/design-brief.md)。用空项目和非跳跃题材检查通用性。优先在测试中构造输入；复用工程放 [tests/fixtures/](tests/fixtures/README.md)，写入前复制到临时目录。
- 改变长期设计取舍时记录原因和适用范围，更新对应专题；实现进度和验证缺口更新到路线图。不要把讨论中的候选方案当作已批准的需求。
- 多会话并行时先检查 `git status`，明确本次负责的模块。共享配置、锁文件和文档按改动内容核对，只提交本次工作，不覆盖其他会话的修改。
- 生产工具放在 `tools/*`，共用能力放在 `packages/*`。Studio 是整个产品，`tools/workbench` 是可选入口，业务能力留在对应工具中。
- 使用 TypeScript、ESM 和 npm workspaces。只通过包的公开入口跨包引用，例如 `@game-studio-lite/protocol`。
- 不把编辑器、AI SDK 或开发工具引入游戏运行时。不直接依赖相邻仓库的本机路径。
- 修改项目文件格式时，同步更新 `docs/specifications/` 和 `tests/`，明确旧版本和未知字段的处理。保留云芽跳跳作为旧稿回归基准，不为演示新格式修改它。
- 不手改构建产物。新增依赖时同步更新根目录 `package-lock.json`。
- 提交代码前在根目录运行 `npm run check`，说明未验证的部分。文档与协作说明使用简体中文。
