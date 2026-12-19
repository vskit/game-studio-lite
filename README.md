# Game Studio Lite

面向轻量级 2D 游戏的本地工具链。目标是让创作者用文字和草图描述玩法，AI 根据可审阅的设计资料实现游戏，再通过可重复的试玩验证结果。

目前可离线打开、校验和保存本地项目，支持文字设计说明和素材引用。Designer、Tester 和 Runtime 尚未接入，示例用于验证项目文件，不是可玩的游戏。

## 开始开发

使用 Node.js 24+ 和 npm 11+，在仓库根目录运行：

```sh
npm ci
npm run check
```

`npm run check` 依次执行类型检查、构建和集成测试。单独运行 `npm test` 也会先构建。测试通过公开包名验证[最小项目](examples/minimal/game.json)和[带设计说明的项目](examples/cloud-walk/)，读写测试使用临时副本，不需要外部 AI 服务。

## 读写本地项目

构建后，可在仓库根目录的 Node.js ESM 脚本中使用 `core`。下面的示例把项目复制到临时目录再编辑，不会改动仓库中的示例：

```js
import { cp, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openProject } from "@game-studio-lite/core";

const directory = await mkdtemp(join(tmpdir(), "cloud-walk-"));
await cp("examples/cloud-walk", directory, { recursive: true });
const project = await openProject(directory);
project.design.notes += "\n第二关增加一朵移动的云。";
await project.save();
console.log(directory, project.assetDiagnostics);
```

只有 `game.json` 的项目也可打开，此时 `project.design` 为 `undefined`。赋值 `{ formatVersion: 1, notes: "", assets: [] }` 后保存即可创建设计概要。它不定义游戏执行规则。项目移动后请从新目录重新打开。

素材缺失或路径大小写不一致时仍可编辑和保存，问题会列在 `project.assetDiagnostics`。`await project.resolveAsset(path)` 严格定位单个素材。游戏构建、发布工具应在执行前调用 `await project.assertAssets()` 重新校验全部引用。仓库的 `npm run build` 只编译工具包，不构建游戏。

## 导航

- [tools/](tools/README.md)：面向创作者的工具。优先实现 Designer 和 Tester。
- [packages/core/](packages/core/src/index.ts)：本地项目读写和素材定位。
- [packages/protocol/](packages/protocol/src/index.ts)：校验[项目清单](docs/specifications/game-manifest.md)、[设计说明和素材路径](docs/specifications/design-brief.md)。
- [架构与模块边界](docs/architecture/README.md) · [开发路线](docs/roadmap/README.md) · [仓库分层决策](docs/decisions/0001-workspaces.md)
- [AGENTS.md](AGENTS.md)：在本仓库协作时遵循的开发约定。
