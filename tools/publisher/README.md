# Publisher：本地 Web 交付

工作台的「发布」和独立 CLI 共用 `@game-studio-lite/publisher`。支持已确认的 Developer v1、v2 原型和仓库内置的 `examples/sprout` 源码项目。只生成静态站点，不上传文件，不创建远程版本，也不打包小游戏或原生应用。

在 Studio 根目录安装依赖后运行：

```sh
npm run --silent publisher -- build examples/mint-garden
npm run --silent publisher -- build examples/sprout --max-bytes 1048576
```

`build` 先检查项目素材，调用 Tester 重新运行全部用例，再在隔离的生产环境构建、检查站点引用并压缩。原型使用 Developer 固定模板，不运行项目内的脚本。返回 JSON 中 `path` 是实际 ZIP 路径，`report` 相对项目目录；`bytes` 是 ZIP 体积，`unpackedBytes` 是站点文件总大小，`files` 是文件清单。`--max-bytes` 限制 ZIP 字节数，超出后不写新包。工具上限为 1024 个文件，压缩前后分别不超过 64 MiB。

把下列命令中的路径替换为 `path`，可将 ZIP 复制到项目以外再检查：

```sh
npm run --silent publisher -- verify "发布包路径.zip"
npm run --silent publisher -- preview "发布包路径.zip"
```

- `verify` 检查包结构、入口脚本、模板中 HTML 与 CSS 的本地引用，输出文件清单和 SHA-256。保留原文件名时还会比对其中的摘要前缀。改名后请手动与 `build` 输出的完整 SHA-256 比对。摘要用于发现内容变化，不是来源签名；仅预览可信包。
- `preview` 在 `127.0.0.1` 随机端口直接读取 ZIP 内存快照，不解压、不访问原项目。用浏览器检查实际交付版本，按 `Ctrl+C` 停止。静态检查不能代替实际试玩和真机测试。
- 将 ZIP 解压到静态网站根目录（保留 `index.html` 与 `assets/` 相对位置），经 HTTP(S) 访问。玩家不需要 Studio 或 Node.js。不要把整个项目、`dist/` 或测试报告发给玩家。

构建和校验成功退出码为 0，失败为 1。发布结果位于项目 `dist/web-*.zip`，保留历史版本，属于可清理的构建产物；需要长期保存时请将 ZIP 和完整摘要另行归档。工作台只提供与当前通过的测试及构建输入匹配的最新包。旧版工作台的包只记录测试指纹，显示为「旧版发布包」，建议重新打包。

程序入口：`publishProject(directory, { maxBytes? })`、`latestRelease(directory)`、`downloadRelease(directory, output)`、`verifyPackage(path)`、`previewPackage(path)`。最后一项返回 `{ url, info, close }`，调用方负责停止服务。
