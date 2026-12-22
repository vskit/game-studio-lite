# 生产工具

每个工具可以单独运行，使用同一个游戏项目目录交换文件，不要求启动统一工作台。

- [Workbench](workbench/README.md)：`npm start` 管理项目、复制交接任务、试玩与交付。
- [Designer](designer/README.md)：`npm run designer` 编辑设计稿、核对 AI 的理解、确认设计。
- [Publisher](publisher/README.md)：`npm run --silent publisher -- build games/my-game` 打包 Web 站点；用 `preflight` 预检微信、抖音小游戏工程。
