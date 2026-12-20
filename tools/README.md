# 生产工具

每个工具可以单独运行，使用同一个游戏项目目录交换文件，不要求启动统一工作台。

- [workbench/](workbench/)：双击根目录的 `Workbench.cmd` 或运行 `npm run workbench`。从项目库打开设计、审阅开发方案、生成并试玩原型、运行测试和复现报告，也可管理运行中的服务。[使用说明](../README.md#打开工作台)。
- [designer/](designer/)：在根目录运行 `npm run designer`，从空白画布离线创作，导出 PNG、Markdown 和 JSON。[使用说明](../README.md#用-designer-绘制玩法草图)。
- [developer/](developer/README.md)：从已确认的方案生成点击分支、俯视移动或平台跳跃原型，执行回放验收并输出可编辑源码和网页。运行 `npm run developer -- play examples/star-port` 试玩。
- [tester/](tester/README.md)：为云芽跳跳和 Developer 方案重复运行固定输入，记录预期差异和检查点快照。运行 `npm run --silent tester -- run examples/scene-flow` 生成可重放的报告。
- [publisher/](publisher/README.md)：校验素材、重跑测试、构建并交付独立 Web ZIP。运行 `npm run --silent publisher -- build examples/mint-garden`，也可独立校验和预览 ZIP。

以下为规划，按需创建 workspace，不预装前端框架或 AI SDK：

- `artist/`：根据设计生成独立素材和资源清单。

Designer 验收：无需示例游戏或代码即可新建设计；靠文字、草图和对象行为表达任意玩法；保存后可重开编辑。弹跳、航线规划等题材共用同一套工具，不得把某个示例的角色、道具或动作做成默认工具。AI 可脱离 Designer 阅读导出资料。
