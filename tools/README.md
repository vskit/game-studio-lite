# 生产工具

每个工具可以单独运行，使用同一个游戏项目目录交换文件，不要求启动统一工作台。

- [workbench/](workbench/)：双击根目录的 `Workbench.cmd` 或运行 `npm run workbench`。从项目库打开设计、审阅开发方案、生成并试玩原型、运行测试和复现报告，也可管理运行中的服务。[使用说明](../README.md#打开工作台)。
- [designer/](designer/README.md)：`npm run designer` 从空白画布开始，保存设计，导出 PNG、Markdown 和 JSON。
- [developer/](developer/README.md)：`npm run developer -- play "项目目录"` 从确认的分支或移动方案生成并试玩网页原型。
- [tester/](tester/README.md)：`npm run --silent tester -- run examples/sprout` 运行固定输入，生成可重放的测试报告。
- [publisher/](publisher/README.md)：`npm run --silent publisher -- build examples/sprout` 校验素材、重跑测试并交付 Web ZIP。

Artist 仍是规划中的素材制作环节。工具能否脱离示例工作、哪些操作还需人工完成，见[路线图](../docs/roadmap/README.md)。
