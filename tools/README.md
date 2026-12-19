# 生产工具

每个工具可以单独运行，使用同一个游戏项目目录交换文件，不要求启动统一工作台。

- [workbench/](workbench/)：双击根目录的 `Workbench.cmd` 或运行 `npm run workbench`，从项目库打开设计、试玩和构建预览，管理已启动的服务。[使用说明](../README.md#打开工作台)。
- [designer/](designer/)：在根目录运行 `npm run designer`，从空白画布离线创作，导出 PNG、Markdown 和 JSON。[使用说明](../README.md#用-designer-绘制玩法草图)。

以下为规划，按需创建 workspace，不预装前端框架或 AI SDK：

- `developer/`：读取已确认的设计与素材，生成或更新游戏源码。初期由编程助手承担。
- `tester/`：运行游戏，按输入记录回放，输出可复现的问题和截图。
- `artist/`：根据设计生成独立素材和资源清单。
- `publisher/`：检查构建产物并按目标平台打包。

Designer 验收：无需示例游戏或代码即可新建设计；靠文字、草图和对象行为表达任意玩法；保存后可重开编辑。弹跳、航线规划等题材共用同一套工具，不得把某个示例的角色、道具或动作做成默认工具。AI 可脱离 Designer 阅读导出资料。
