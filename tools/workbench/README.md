# Workbench 操作手册

在根目录运行 `npm start`，或在 Windows 双击 `Workbench.cmd`。首次使用见[安装说明](../../README.md#打开工作台)。

1. 新建项目，或打开项目库中已有项目。要导入现有游戏，把含 [game.json](../../docs/specifications/game-manifest.md) 的目录放到 `games/` 下一级，刷新项目库。
2. 点「打开 Designer」，保存原稿，在「核对理解」中处理 AI 的回复。未确认时项目页只提供核对提问。确认后，选择平台并复制实现任务给能访问该目录的 Agent。
3. Agent 交付后点「刷新项目」。Web 需要 `dist/site/index.html`，点击「试玩」打开当前构建。替换产物后结束试玩再打开。
4. 选择「生成 Web 发布包」下载 ZIP。微信和抖音则选择「检查小游戏工程」，按提示在官方工具继续。[发布器手册](../publisher/README.md)列出对应命令。

已有构建可直接从第 3 步开始。云芽跳跳是内置源码示例，保存设计会修改示例本身。退出工作台时在启动终端按 `Ctrl+C`。
