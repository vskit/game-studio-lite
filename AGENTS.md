# Game Studio Lite 开发约定

适用于整个仓库。面向轻量级 2D 游戏，优先支持本地文件、离线使用和可重复验证。

- 先读 `README.md` 和 `docs/architecture/README.md`。`docs/roadmap/` 中的规划不代表已经实现。
- 生产工具放在 `tools/*`，共用能力放在 `packages/*`。Studio 是整个产品，统一图形入口如有需要叫 `workbench`。
- 使用 TypeScript、ESM 和 npm workspaces。只通过包的公开入口跨包引用，例如 `@game-studio-lite/protocol`。
- 不把编辑器、AI SDK 或开发工具引入游戏运行时。不直接依赖相邻仓库的本机路径。
- 修改项目文件格式时，同步更新 `docs/specifications/`、`examples/` 和 `tests/`，明确旧版本和未知字段的处理。
- 不手改构建产物。新增依赖时同步更新根目录 `package-lock.json`。
- 提交代码前在根目录运行 `npm run check`，说明未验证的部分。文档与协作说明使用简体中文。
