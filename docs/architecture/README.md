# 架构与代码入口

Studio 通过项目目录交换文件。工作台可以启动其他工具，但不是游戏运行时。开发和测试使用游戏自己的工具链。

## 从哪里改

- 项目发现、服务启停和页面状态：[Workbench](../../tools/workbench/src/)。工作台只运行已知服务，不执行清单里的任意命令。
- 画布编辑、核对反馈和交接：[Designer](../../tools/designer/src/)。模型调用在服务端通过 [AI 包](../../packages/ai/) 发起；手动交换提问与回复不需要密钥。
- 文件结构和读写：[protocol](../../packages/protocol/) 定义格式，[core](../../packages/core/) 处理项目文件。修改格式先核对[项目文件协议](../specifications/README.md)。
- Web 打包、校验与平台预检：[Publisher](../../tools/publisher/src/)。普通项目只提供构建产物。唯一的内置示例由[示例构建配置](../../examples/sprout/vite.config.mjs)负责玩法验收。
- 可选的玩法逻辑、渲染和宿主：[Framework 与 Runtime](runtime.md)。不使用它的项目也能交接和发布。

## 如何验证改动

根目录执行 `npm ci`，提交前执行 `npm run check`。它检查类型，运行框架和 Studio 测试，构建编辑器、工作台与云芽跳跳。改动框架还需执行 `npm run verify:framework`。

手工回归用临时项目分别验证两条路径：从空白设计核对到交接，以及从已有静态站点试玩到下载。不要拿作者的项目做测试。小游戏预检不替代官方工具及真机验证。
