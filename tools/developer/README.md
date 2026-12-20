# Developer：把确认的玩法做成可试玩原型

第一版是本地命令行工具。适合记忆、分支、点击和定时切换等有限状态玩法。它不会从画框或箭头猜测规则，也不运行模型返回的代码。自由移动、物理碰撞、随机关卡、还原草图布局和编辑已有源码不属于这一版。

## 先试玩一个已确认的方案

在 Studio 根目录安装依赖后运行 `npm run developer -- play examples/scene-flow`。打开终端中的本机地址，点击「开始挑战」，观察灯光后按相同顺序点灯。可用数字键 1–3 或点按操作，Esc 重置，终端 `Ctrl+C` 停止服务。该[示例方案](../../examples/scene-flow/development/plan.json)由人编写，不需要密钥。

## 从自己的 Designer 项目开始

以下命令的最后一个参数换成含 `game.json` 的项目目录。

1. **交接**：`npm run --silent developer -- brief games/my-game` 读取已保存的文字、场景、对象、连线、行为及素材路径，打印任务、方案样例和当前设计指纹。可交给外部编程助手或自行填写方案。
2. **可选在线提案**：`npm run developer -- propose games/my-game` 使用 `OPENAI_API_KEY` 和可选 `GSL_AI_MODEL` 调用模型，可能产生费用。只发送上一步的文字任务，不上传参考图片字节、素材文件或游戏源码。模型提出问题时先回到设计确认。通过校验的候选保存在 `development/proposal-*.json`，不会启动游戏。
3. **确认**：核对目标、可操作对象、状态跳转和测试预期，尤其检查模型补充的规则。把确认的 JSON 保存为项目下的 `development/plan.json`。不要把未知规则当成已确认内容。设计变化后先重新核对，再使用新指纹。
4. **验证**：`npm run developer -- check games/my-game` 不生成文件。Runtime 重放用例，失败时报告用例、步骤和差异字段。检查点只验证已写下的预期，不能证明策划正确或游戏好玩。
5. **构建或试玩**：`npm run developer -- build games/my-game` 或把 `build` 换成 `play`。每次生成新的 `dist/developer-*/`，不覆盖旧输出。`src/` 是可编辑的 Vite 入口、样式、玩法与表现源码；`game.spec.json` 是验收规格；`web/` 可部署到静态站点。要继续开发请先把源码复制到受版本管理的目录，并确保项目可解析 `game-framework-lite` 和 Vite。`dist/` 不入库。

除 `propose` 外均可离线使用。构建前检查方案指纹、用例和素材引用。游戏只包含确认后的表现数据与逻辑，不捆绑设计稿或验收器。工具不加载项目目录中的 Vite 配置和脚本。Workbench 暂未提供此入口。
