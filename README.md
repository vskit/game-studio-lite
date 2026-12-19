# Game Studio Lite

面向轻量级 2D 游戏的本地工具链。目标是让创作者用文字和草图描述玩法，AI 根据可审阅的设计资料实现游戏，再通过可重复的试玩验证结果。

目前可离线读写项目、编辑设计概要和检查素材引用。已接入 `game-framework-lite` 1.0.0，可在浏览器中试玩官方示例[云芽跳跳](examples/sprout/)并在 Node.js 中验证固定输入回放。Designer 和 Tester 尚未实现。

## 开始开发

使用 Node.js 24+ 和 npm 11+，在仓库根目录运行：

```sh
npm ci
npm run check
```

`npm run check` 执行类型检查、公共包构建、集成测试和示例游戏构建。`npm test` 只构建公共包并运行测试。读写测试使用临时副本，不需要外部 AI 服务。框架安装包已随仓库提供；首次安装其他 npm 依赖可能需要联网。

## 试玩云芽跳跳

在根目录运行 `npm run dev`，打开终端显示的本地地址。点击「开始跳跃」后，按住 `→` 或画面右半边起跳，移到第一颗星上方时松开。落地自动弹起，踩中岛心可摘星。用 `←` / `→`、`A` / `D` 或按住画面左右两侧移动，穿过侧边会从另一侧出现。

空格或 `Esc` 暂停和继续。跌落后可回放本局或重新开始。前两座目标岛位置固定，之后随每局种子变化。最佳高度保存在本机，回放不更新纪录。

- `npm run build:game`：检查项目和素材，构建到 `examples/sprout/dist/`。用 `npm run preview` 预览，部署时只需这个目录的内容。
- `node --test tests/sprout.test.mjs`：无需浏览器，验证框架原示例的[玩法](examples/sprout/src/model.ts)与回放基准。种子 `2026` 连续 24 跳，1,154 帧达到 248 米，收集 24 颗星。

## 读写本地项目

构建后，可在仓库根目录的 Node.js ESM 脚本中使用 `core`。下面的示例把项目复制到临时目录再编辑，不会改动仓库中的示例：

```js
import { cp, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openProject } from "@game-studio-lite/core";

const directory = await mkdtemp(join(tmpdir(), "sprout-"));
await cp("examples/sprout", directory, { recursive: true });
const project = await openProject(directory);
project.design.notes += "\n观察玩家能否在第一跳学会对准岛心。";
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
