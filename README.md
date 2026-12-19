# Game Studio Lite

面向轻量级 2D 游戏的本地工具链。目标是让创作者用文字和草图描述玩法，AI 根据可审阅的设计资料实现游戏，再通过可重复的试玩验证结果。

目前是工程骨架，已提供 `game.json` 的最小校验和集成测试。Designer、Tester 和 Runtime 尚未接入，示例是项目清单，不是可玩的游戏。

## 开始开发

使用 Node.js 24+ 和 npm 11+，在仓库根目录运行：

```sh
npm ci
npm run check
```

`npm run check` 依次执行类型检查、构建和集成测试。单独运行 `npm test` 也会先构建。测试通过公开包名读取[最小项目](examples/minimal/game.json)，不需要外部 AI 服务。

## 导航

- [tools/](tools/README.md)：面向创作者的工具。优先实现 Designer 和 Tester。
- [packages/protocol/](packages/protocol/src/index.ts)：各工具共用的项目清单校验。参考[格式草案](docs/specifications/game-manifest.md)。
- [架构与模块边界](docs/architecture/README.md) · [开发路线](docs/roadmap/README.md) · [仓库分层决策](docs/decisions/0001-workspaces.md)
- [AGENTS.md](AGENTS.md)：在本仓库协作时遵循的开发约定。
