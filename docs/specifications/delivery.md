# Agent 交付约定

无论用什么引擎，`game.json` 都是 Studio 项目清单。引擎导出放在项目自己的 `dist/` 下。工作台不会安装项目依赖、执行用户脚本或读取任意命令。编译、玩法测试和平台 API 适配由 Agent 负责。

## Web

将可独立运行的静态站点放到 `dist/site/`，入口 `index.html`，建议使用相对地址。目录只放给玩家的公开文件，不要放源码工程、私有配置、密钥或设计稿。工作台刷新后选择「试玩」或「生成 Web 发布包」。试玩每次读取一份新的内存快照，不支持热更新。

```sh
npm run --silent publisher -- build games/my-game
npm run --silent publisher -- verify "发布结果中的 ZIP 路径"
npm run --silent publisher -- preview "发布结果中的 ZIP 路径"
```

Publisher 限制文件类型、重复文件名、特殊文件、文件数量（1024）与总大小（64 MiB）。检查 HTML 与 CSS 的常见直接引用，无法推断脚本运行时加载的所有资源。预览只允许本机资源。ZIP 在站点目录之外，下载时重新核对清单、静态文件和包内容；设计更新不会自动改变已构建的游戏。打包成功不等于游戏已按最新设计实现。

内置示例使用已知源码构建。旧版 `development/plan.json` 工程可继续通过发布 CLI 兼容构建；普通项目存在 `dist/site/` 时优先检查该目录，失败不回退到旧方案。

## 微信、抖音小游戏

在项目页选择平台，复制实现任务时会附上目标平台和导出目录。请交付已适配的原生小游戏工程，不能把网页 ZIP 改名。选择「检查小游戏工程」或运行：

```sh
npm run --silent publisher -- preflight games/my-game wechat
npm run --silent publisher -- preflight games/my-game douyin
```

- [微信](https://developers.weixin.qq.com/minigame/dev/guide/develop/start.html)：`dist/wechat/project.config.json`，以及 `game.js` 和 `game.json`。支持 `miniprogramRoot` 指向工程内的子目录。
- [抖音](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/guide/dev-guide/bytedance-mini-game)：`dist/douyin/` 下放置 `project.config.json`、`game.js`、`game.json`。

预检只读，不执行工程脚本，不连接平台。检查必要文件、JSON 结构、方向和 AppID 前缀等，输出目录原始字节数和警告。没有验证 AppID 所有权、SDK 调用、分包和真机表现。确认来源可信后，在官方开发者工具导入对应目录，由其计算实际包体并完成真机验证、上传与审核。
