# 项目清单 `game.json` · v1

项目根目录只需要一个 UTF-8 编码的 `game.json`。下面就是可以打开的完整项目清单：

```json
{
  "formatVersion": 1,
  "name": "我的游戏"
}
```

## 字段与读写

- `formatVersion`：必填，当前只接受数字 `1`，表示清单格式版本，与游戏发布版本无关。
- `name`：必填，去掉首尾空白后至少包含一个字符。它是显示名称，不用于拼接文件路径。

调用方负责读取和解析 JSON，再调用 `@game-studio-lite/protocol` 的 `assertGameManifest`。校验失败时抛出 `TypeError`，成功时不改写输入。工具保存时须保留不认识的字段，遇到不支持的格式版本应停止写入。

可选的[设计说明与素材引用](design-brief.md)保存在独立文件 `design/brief.json`，不增加清单必填字段。已有清单无需迁移。

## 不在清单中声明的内容

- 清单没有启动脚本、渲染器、目标平台等必填字段。能打开项目不代表有可执行的玩法。
- `design/brief.json` 保存设计意图；[开发方案](development-plan.md)保存确认过的运行规则与用例。改名不会移动项目目录，但名称参与方案指纹，改名后要重新核对旧方案。
- [测试报告](test-report.md)和发布 ZIP 是产物，不需要在清单里登记。`game.spec.json` 是源码游戏的验收规格，不是第二份项目清单。

验证入口：[清单测试](../../tests/manifest.test.mjs) · [项目读写测试](../../tests/project.test.mjs)。
