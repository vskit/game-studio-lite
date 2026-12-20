# Game Studio Lite

面向轻量级 2D 游戏的本地工具链。目标是让创作者用文字和草图描述玩法，AI 根据可审阅的设计资料实现游戏，再通过可重复的试玩验证结果。

接手开发时，先读 [Studio 产品总纲](docs/product/README.md)，了解工具分工和交接方式，再对照[开发路线](docs/roadmap/README.md)确认当前进度。[Runtime 设计沿革](docs/architecture/runtime.md)解释原框架如何解耦引擎、控制包体和验证玩法；[Designer 设计](docs/product/designer.md)解释如何从空白画布交接设计稿。

目前可用 [Designer](tools/designer/) 离线编辑设计稿，用 [Developer](tools/developer/) 生成可玩原型，用 [Tester](tools/tester/) 重放固定输入并定位差异。[Framework 源码](packages/framework/)在本仓库维护，保留包名 `game-framework-lite` 和 1.0.0 公开接口。

## 打开工作台

Windows 安装 Node.js 24+ 和 npm 11+ 后，双击根目录的 [Workbench.cmd](Workbench.cmd)。首次缺少工作区依赖时会自动安装，可能需要联网。工作台会在默认浏览器打开，使用期间请保留启动窗口。其他系统在根目录执行 `npm ci` 后运行 `npm start` 或 `npm run workbench`。

点击「新建项目」输入名称，可以顺便写一句玩法。创建时立即在 `games/` 下建立独立目录，不要求先画图。项目库也会发现 `examples/` 下的项目；保存示例会修改示例本身。点击整张卡片进入项目页。

1. **设计**：打开 Designer，写说明或画草图。保存后点「返回项目」。
2. **开发**：有设计内容后，可点「制作分支游戏」，填入场景、选项和结果，不需要密钥或手写 JSON。也可复制设计任务给编程助手再粘贴方案，或配置模型后点「AI 生成方案」。核对规则后「验收并确认方案」才写入 `development/plan.json`。详见 [Developer](tools/developer/README.md)。
3. **测试**：运行固定输入回放，展开用例查看检查点。历史报告可「复现并查看」，不代表当前版本通过。
4. **发布**：重新测试并生成本地 Web ZIP，下载后解压部署到静态站点。不会自动上传或上架。

项目页只有一个「试玩」入口，结束试玩后保留所在阶段。可体验「星港快递」的平台跳跃或「灯塔信号」的点击玩法。「云芽跳跳」直接运行已有源码。关闭试玩不停止服务；可展开「管理本地服务」单独停止，或在启动窗口按 `Ctrl+C` 全部退出。

## 开始开发

使用 Node.js 24+ 和 npm 11+，在仓库根目录运行：

```sh
npm ci
npm run check
```

`npm run check` 执行类型检查、工作区编译、Framework 和 Studio 测试、Workbench、Designer 和示例游戏构建。读写测试使用临时副本，不需要外部 AI 服务。首次安装 npm 依赖可能需要联网。由旧版本升级时请重新执行 `npm ci`，刷新框架工作区链接。

## 开发 Framework

在 [packages/framework/](packages/framework/README.md) 维护框架。`runtime/` 放独立逻辑核心，`renderers/` 和 `platforms/` 分别负责绘制和平台接入；`acceptance/`、`build/` 只用于开发期。Developer、Tester 和游戏都通过包的公开入口使用框架。

根目录执行 `npm run build:framework` 编译，`npm run verify:framework` 验证独立打包、离线安装、资源释放和包体预算，`npm run pack:framework` 生成供其他游戏安装的 `.tgz`。Studio 自身不依赖此压缩包。旧命令 `build:runtime`、`verify:runtime`、`pack:runtime` 作为兼容别名保留。

## 用 Designer 绘制玩法草图

运行 `npm run designer`，打开终端显示的本机地址。默认进入空白画布，不加载任何游戏，也不改动示例。安装依赖后可断网使用。

1. 点击顶部名称重命名，在「设计说明」写下玩法、目标、操作和画风。既可以只写文字，也可以先画草图。
2. 用 Designer 自研画布绘制矩形、椭圆、箭头、笔画和文字。顶部「添加画框」支持横屏、竖屏、方形和自定义尺寸。空格拖动平移，滚轮缩放，按 `0` 显示全部，按 `?` 查看快捷键。
3. 用「插入图片」、拖入或粘贴添加 PNG、JPEG、WebP。图片随设计稿保存，不会写入游戏资源目录。保存请求含编码后图片共限 16 MiB。
4. 双击图形原位编辑文字，`Enter` 确认、`Shift+Enter` 换行、`Esc` 取消。拖动四角或四边中点调整大小，选中画框可切换横屏、竖屏或方形。`Ctrl+C/X/V` 可在同一设计器内跨场景复制、剪切和粘贴，`Ctrl+G` 组合，`Ctrl+Z` 撤销。macOS 可用 `⌘`。
5. `Ctrl+S` 保存项目名称与设计。独立启动时可从「文件」新建、搜索和打开本工具创建的项目。工作台启动时绑定当前项目，切换项目请返回项目库。若其他工具已修改项目，请先导出草稿再刷新。
6. 「导出设计」提供 `sketch.png`（有画布内容时）、`design.md`（玩法、对象行为与 AI 设计任务）和 `brief.json`（可编辑的结构化概要）。可以离线导出交给外部 AI，也可以使用内置设计助手。导出不代替保存。

要编辑已有项目，用 `npm run designer -- "项目目录"` 指定含 `game.json` 的目录。此时仅打开该项目，保存写回该项目的设计概要。可用 `npm run designer -- examples/route-map` 查看[航线调度草图](examples/route-map/design/brief.json)，它没有运行时代码。`npm run dev` 仍单独启动游戏示例。

场景栏用 `+` 新建独立画布，「管理」可改名、排序、复制和删除。选中对象后点「移到新场景」即可拆分旧稿。设计说明由所有场景共用，导出和 AI 助手包含全部场景。运行 `npm run designer -- examples/scene-flow` 可查看[多场景示例](examples/scene-flow/design/brief.json)。

按 `P` 选择签字笔、荧光笔或虚线笔并调节粗细。按 `E` 使用局部橡皮擦，调节圆形光标直径（4–64 px）后点按或拖动。擦痕随对象移动，保留画框和下层对象，`Ctrl+Z` 可撤销整次擦除。整件删除请选中后按 `Delete`。擦除只影响显示和 PNG，原始文字、笔迹或图片仍在设计文件中，不可用作隐私遮盖。

按 `S` 用「智能框选」完整框住笔画，松开后在本地将近似直线、单笔闭合的矩形、椭圆、三角形、菱形、六边形和五角星转为可编辑图形。跨框、已局部擦除或无法匹配的笔画保持原样，`Ctrl+Z` 可整次撤销。不会向 AI 服务发送笔迹。

在右侧选择常用色或自定义颜色。未选对象时设置后续绘制颜色，选中时修改对象颜色。最近使用的 8 种颜色保存在本机用户目录的 `.game-studio-lite/designer-colors.json`，供不同端口和项目共用，不随草图导出。

场景栏右侧可切换点阵、方格线、十字、坐标纸和无网格。移动对象时按住 `Ctrl`（Mac 用 `⌘`），选区外接框左上角会对齐最近的网格交点，并显示两条辅助线。松开后恢复自由拖动。多选时保持相对位置；隐藏网格时仍可按键吸附。背景网格和辅助线都不会导出。

旧版 Designer 保存的 Excalidraw 草图可以打开，原始扩展会保留；手绘风格、特殊字体和多段箭头采用近似显示。新编辑以通用几何和 `designer` 扩展为准，不建议再用旧版 Designer 回写同一份草稿。

### 可选：AI 设计助手

在启动 Designer 或工作台的进程环境中设置 `OPENAI_API_KEY` 后重新启动。不要把密钥写入设计文件、前端环境变量或仓库。默认通过 OpenAI Responses API 调用 `gpt-5.2`；`GSL_AI_MODEL` 可改为账户支持的多模态模型。视觉稿还要求该模型支持 `image_generation`，可用 `GSL_IMAGE_MODEL` 指定图像模型，默认由服务提供方选择。

- 「完善策划」：根据当前草图、说明和本次要求给出建议。确认后点击「追加到设计说明」。
- 「生成视觉稿」：预览 PNG，下载或放入画布作为新参考图。可修改要求后重新生成。未采纳的结果和本次要求不会随项目保存。
- 只有点击上述生成按钮才会发送设计名称、说明、对象语义、本次要求及完整画布截图（含参考图，长边最多 1536 像素）。纯文字草稿不附图。调用可能产生费用，取消等待不保证撤回已发出的请求。模型结果不会自动覆盖草稿或执行代码。

## 用 Developer 生成可玩原型

要看草图如何变成游戏，在工作台打开「薄荷迷径」→「开发」。核对画框、对象用途和碰撞框，再点「试玩」。也可运行 `npm run developer -- play examples/mint-garden`。该示例的[开发方案](examples/mint-garden/development/plan.json)直接引用[草图](examples/mint-garden/design/brief.json)中的对象 ID，不重复填写坐标。详见[按设计稿制作关卡](tools/developer/README.md#按设计稿制作关卡)。

运行 `npm run developer -- play examples/scene-flow`，打开终端中的本机地址即可试玩「灯塔信号」。工具读取多场景设计对应的确认方案，先用 Runtime 回放成功和失败用例，再生成 TypeScript 源码与可单独部署的 `web/`。示例离线可用，不改变云芽跳跳的启动入口。

运行 `npm run developer -- play examples/star-port` 试玩[星港快递](examples/star-port/development/plan.json)。按住 `→` 或 `D`，拿到第一枚晶片后按空格跳过电网，落地后再跳上货台。收齐三枚后抵达右侧传送门。也可用屏幕按键，按 Esc 重开。

自己的项目从 `npm run --silent developer -- brief "项目目录"` 开始。可以自行编写方案，也可显式运行 `propose` 请求模型生成候选。确认后保存到 `development/plan.json`，再用 `check`、`build` 或 `play`。v1 支持点击、分支与定时切换，v2 支持单屏俯视移动或平台跳跃；详见 [Developer 使用说明](tools/developer/README.md)。

## 用 Tester 复现玩法问题

在根目录执行 `npm run --silent tester -- run examples/scene-flow` 验证灯塔信号，或将目录换为 `examples/sprout` 验证云芽跳跳。每条用例运行两次，对照预期并比较完整检查点快照。输出的 `report` 路径可交给另一台同版本 Studio：`npm run --silent tester -- replay "报告路径"`。

Tester 可从工作台运行，也可独立离线使用。详见[报告解读与退出码](tools/tester/README.md)。

## 用 Publisher 发布网页

在项目页进入「发布」→「测试并生成发布包」，或独立执行 `npm run --silent publisher -- build examples/mint-garden`。通过后可下载 ZIP，查看压缩体积和 SHA-256。使用 `npm run publisher -- verify "ZIP 路径"` 校验交付文件，或 `npm run publisher -- preview "ZIP 路径"` 直接运行包内站点。详见 [Publisher 使用说明](tools/publisher/README.md)。

## 试玩云芽跳跳

在根目录运行 `npm run dev`，打开终端显示的本地地址。点击「开始跳跃」后，按住 `→` 或画面右半边起跳，移到第一颗星上方时松开。落地自动弹起，踩中岛心可摘星。用 `←` / `→`、`A` / `D` 或按住画面左右两侧移动，穿过侧边会从另一侧出现。

空格或 `Esc` 暂停和继续。跌落后可回放本局或重新开始。前两座目标岛位置固定，之后随每局种子变化。最佳高度保存在本机，回放不更新纪录。

- `npm run build:game`：检查项目和素材，构建到 `examples/sprout/dist/site/`。用 `npm run preview` 预览，部署时只需 `site/` 的内容。常规构建不清空同级的发布包。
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

素材缺失或路径大小写不一致时仍可编辑和保存，问题会列在 `project.assetDiagnostics`。`await project.resolveAsset(path)` 严格定位单个素材。游戏构建、发布工具应在执行前调用 `await project.assertAssets()` 重新校验全部引用。仓库的 `npm run build` 编译工作区（含 Runtime），不构建游戏。

## 导航

- [tools/](tools/README.md)：Workbench、Designer、Developer、Tester、Publisher 与后续工具。
- [packages/framework/](packages/framework/README.md)：运行时核心、渲染后端、平台宿主、玩法验收和构建工具。
- [packages/core/](packages/core/src/index.ts)：本地项目读写和素材定位。
- [packages/protocol/](packages/protocol/src/index.ts)：校验[项目清单](docs/specifications/game-manifest.md)、[设计说明和素材路径](docs/specifications/design-brief.md)。
- [架构与模块边界](docs/architecture/README.md) · [开发路线](docs/roadmap/README.md) · [仓库分层决策](docs/decisions/0001-workspaces.md)
- [AGENTS.md](AGENTS.md)：在本仓库协作时遵循的开发约定。
