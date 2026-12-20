# Framework · game-framework-lite

轻量级 2D 游戏框架，包名仍为 `game-framework-lite`。源码基于原仓库 `7fc3b573e883c9ecab8b952af7a10998e3729643`，后续在本目录维护。框架不依赖 Studio、相邻仓库或具体游戏。游戏始终从[公开入口](build/package.md)导入，不直接引用源码或 `dist/` 路径。

## 随游戏按需运行

- [runtime/](runtime/README.md)：ES2022 逻辑核心、生命周期、资源、碰撞、固定步长、种子与录像。可在无 DOM 环境运行。
- [renderers/](renderers/README.md)：精灵接口和 Canvas 2D、PixiJS、LayaAir 渲染后端，只打包选中的实现。
- [platforms/web/](platforms/web/)：浏览器帧循环、画布挂载、输入、音效和存储。`game-framework-lite/web` 仍然指向浏览器宿主。
- [platforms/mini/](platforms/mini/README.md)：微信、抖音原生小游戏的触摸、安全区、Canvas、音效与存储适配。

## 仅用于开发与验证

- [acceptance/](acceptance/index.ts)：规格解析和固定输入验收。通过 `game-framework-lite/acceptance` 调用，不能打入玩家端。
- [build/](build/)：Vite 渲染配置、打包、体积预算、压力测试与离线安装验证。对外只提供 `game-framework-lite/vite` 构建入口。
- [tests/](tests/)：逻辑、浏览器及模拟小游戏宿主、依赖边界与验收器测试。具体游戏的测试归游戏或 Studio 集成测试。

## 开发与验证

Node.js 24+、npm 11+。在 Studio 根执行 `npm ci` 后运行：

- `npm run build:framework`：编译本工作区，修改源码后重新执行。`npm run dev` 和工作台启动时也会编译。
- `npm run check`：验证 Framework、Studio 工具、集成测试和示例构建。
- `npm run verify:framework`：额外验证千局资源释放、四项 gzip 预算、离线安装和外部项目的类型声明。此命令只验证框架，不启动 Studio。
- `npm run pack:framework`：从干净暂存目录打包到 `packages/framework/dist/packages/game-framework-lite-1.0.0.tgz`，不发布到注册表。

也可把本目录的源码单独取出（不含 `node_modules` 和 `dist`），在仓库外执行 `npm install`、`npm run verify` 或 `npm run pack:framework`。仓库内使用根锁文件，不另维护一份锁。独立编译和依赖边界测试沿用 TypeScript 5.9，Studio 工作区构建使用根编译器。PixiJS 和原生 Canvas 测试库只在开发时安装；外部游戏只有选择 PixiJS 才需另装该引擎。

## 给独立游戏使用

将生成的 `.tgz` 放入游戏自己的 `vendor/`，在游戏根目录执行 `npm install ./vendor/game-framework-lite-1.0.0.tgz`。将安装包和游戏锁文件一起提交，之后可脱离 Studio 安装、运行。不要把开发工具或压缩包本身部署给玩家。分发改版时同步更新包版本、Studio 根依赖与锁文件，不覆盖已分发的同版本包。
