# Publisher 操作手册

在 Studio 根目录执行以下命令。把 `games/my-game` 替换成含有 `game.json` 的项目目录。

## 交付网页

先让 Agent 导出只含公开文件的静态站点到 `dist/site/`，入口为 `index.html`。发布器不安装游戏依赖或运行项目脚本。

```sh
npm run --silent publisher -- build games/my-game
npm run --silent publisher -- verify "生成的 ZIP 路径"
npm run --silent publisher -- preview "生成的 ZIP 路径"
```

按 `build` 输出找到发布包。`verify` 检查包内容，`preview` 在本机打开包内站点供检查，按 `Ctrl+C` 停止服务。站点更新后请重新打包。若要验证内置示例，可运行 `npm run --silent publisher -- build examples/sprout`，它会先运行示例自身的验收和构建。

## 预检原生小游戏

```sh
npm run --silent publisher -- preflight games/my-game wechat
npm run --silent publisher -- preflight games/my-game douyin
```

分别检查 `dist/wechat/` 或 `dist/douyin/`。按[交付约定](../../docs/specifications/delivery.md)修正入口和配置，再用对应平台的官方工具导入、真机测试和上传。预检不转换 Web 游戏，不进行联网发布。
