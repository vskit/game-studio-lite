# Game Studio Lite

用文字、草图和参考图表达游戏创意。先让 AI 复述它的理解，你核对后再交给编程 Agent 实现。回来试玩，发现哪里不对，就从那里继续改。

Studio 不要求你选择玩法模板、学习引擎或编写验收方案。它负责设计沟通、项目管理与成果交付；Agent 自行选择引擎、编写代码和测试。

## 打开工作台

安装 **Node.js 24+ 和 npm 11+**。在 Windows 上双击 [Workbench.cmd](Workbench.cmd)，或在仓库根目录运行：

```sh
npm ci
npm start
```

首次安装依赖需要联网。浏览器会打开本机工作台，使用期间保持终端运行，按 `Ctrl+C` 退出。已有编程助手就能工作，不必额外配置模型密钥。

## 做出第一个可玩的项目

1. **表达想法**。新建项目，写一句「拖动货船避开礁石，把物资送到港口」。打开 Designer，画出航线、标注对象或贴上参考图，按 `Ctrl+S` 保存。只写文字也可以。
2. **让 AI 先复述**。在 Designer 点「核对理解」→「复制提问」，交给外部 Agent。可附上导出的草图。回到面板点「粘贴 AI 回复」→「读取回复」。配置模型后也可以直接点「请 AI 复述」。
3. **纠正和确认**。例如「松手会停船」是 AI 的推断，不是你的要求。选择是否接受，回答「撞礁怎么办」，不需要的建议不采纳。可以暂存反馈，想清楚后再点「确认设计」。确认不会自动启动开发。
4. **交给 Agent**。回到项目页，选择交付平台，点「复制实现任务」，在能访问该项目目录的编程助手中执行。换会话可以重新复制，原稿变化后先复核。
5. **试玩与交付**。Web 游戏构建到 `dist/site/` 后刷新项目，点击「试玩」。满意后生成并下载 ZIP。微信和抖音小游戏须先导出原生工程，Studio 提供本地预检，实际上传、真机验证与审核在官方工具完成。

已有游戏？只要有项目清单和对应构建产物，即可直接进入[试玩与交付](docs/specifications/delivery.md)，不用补做设计审批。需要单独使用画布时运行 `npm run designer`。配置 `OPENAI_API_KEY` 后，主动请求模型会发送设计资料并可能产生费用。

## 项目保存在哪里

- [games/](games/README.md) 是你的项目库。项目名下显示相对路径。备份请复制整个项目目录，导出图片不能替代保存。
- [云芽跳跳](examples/sprout/) 是唯一内置示例。它直接运行已有源码，不是新项目模板。修改并保存它会写回仓库中的示例文件。只想试玩可运行 `npm run dev`。

## 继续阅读

[文档导航](docs/README.md) · [产品边界](docs/decisions/0003-creator-workspace.md) · [路线图](docs/roadmap/README.md) · [理解与确认协议](docs/specifications/alignment.md) · [多平台交付](docs/specifications/delivery.md)

参与开发前请读 [AGENTS.md](AGENTS.md)。根目录执行 `npm run check` 验证类型、测试和生产构建。[Framework](packages/framework/README.md) 是云芽跳跳使用的独立包，其他游戏可自行选择引擎。
