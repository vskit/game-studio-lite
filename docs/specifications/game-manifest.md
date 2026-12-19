# game.json 最小草案

游戏目录中的 `game.json` 是一个 UTF-8 JSON 对象。示例见 [examples/minimal/game.json](../../examples/minimal/game.json)。

- `formatVersion`：必填，当前只接受数字 `1`，表示清单格式版本，与游戏发布版本无关。
- `name`：必填，去掉首尾空白后至少包含一个字符。它是显示名称，不用于拼接文件路径。

调用方负责读取和解析 JSON，再调用 `@game-studio-lite/protocol` 的 `assertGameManifest`。校验失败时抛出 `TypeError`，成功时不改写输入。工具保存时须保留不认识的字段，遇到不支持的格式版本应停止写入。

可选的[设计说明与素材引用](design-brief.md)保存在独立文件 `design/brief.json`，不增加清单必填字段。已有清单无需迁移。

本草案不定义场景、物理、脚本或渲染后端。待 Designer 和 Runtime 有共同样例后，再确定哪些字段需要共享。
