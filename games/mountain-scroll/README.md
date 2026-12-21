# 世界名山录 · 一跃千山

双击 `dist/index.html` 打开游戏。鼠标或手指按住画面，也可按住空格；落点变红时松开。按过头可继续等力度回落。泰山算第一峰，连续登上其余十一峰后封卷。失足保留已登山峰；重开或刷新清空本局。

工作台可打开本项目的 Designer 三页设计稿。蓄力、连续卷轴和朱笔动画超出 Developer 单屏方案的范围，实际游戏使用 `src/` 中的独立源码，工作台的「试玩」与「发布」不加载这套源码。另一项目「世界名山录 · 十二峰行记」只做逐峰关卡设计。

## 接手开发
仓库根目录安装依赖后运行 `npm run build:framework`。以下命令也在仓库根目录执行：

- `npx vite games/mountain-scroll`：本机热更新试玩。
- `npx tsc -p games/mountain-scroll`：单独检查游戏类型。
- `node --test games/mountain-scroll/model.test.mjs`：固定输入回放，覆盖十一跳通关、失败回退、取消蓄力和边缘命中。
- `node games/mountain-scroll/build.mjs`：重新生成可单独拷走的 `dist/index.html`，包含样式、游戏、字体和授权。`dist/` 不随 Git 保存。

`src/route.ts` 定义按海拔排序的路线、简色、跳距和宽度。`src/model.ts` 按 60 Hz 处理输入和判定；`src/main.ts` 对接浏览器，`scene.ts`、`landscape.ts` 和 `figure.ts` 负责画面。海拔用于展示，画面高差与距离不按地理比例绘制。设计稿和源码不会自动同步。

`assets/ink-slip.webp` 取自作者提供的水墨竹简图中的单片，绘制时保留上下编绳，只拉伸简身。`assets/athlete.webp` 沿用原瑜伽动作表的体型，只把人物改成墨色，发带保留朱红。更换动作表需同步核对 `src/figure.ts` 的取图范围与脚底位置。

题字使用 [Ma Shan Zheng](https://github.com/google/fonts/tree/main/ofl/mashanzheng) 的本地字形子集，授权见 `assets/OFL.txt`。新增山名时需补充字形或使用系统字体。
