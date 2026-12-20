# Developer 开发方案 v1

`development/plan.json` 是由创作者确认的玩法与预期，不是 Designer 的源文件或项目清单的必填部分。没有它时仍可设计、导出和交接。参见[完整样例](../../examples/scene-flow/development/plan.json)和[命令说明](../../tools/developer/README.md)。

- `version` 固定为 `1`。`revision` 使用 `brief` 输出的指纹：对 `JSON.stringify([manifest.name, design])` 的 UTF-8 字节计算 SHA-256，转为小写十六进制。它用于发现过期设计，不是权限证明。包含设计扩展和对象字段顺序，不含外部素材文件内容。
- `actions`：1–12 个操作，按数组顺序显示，每项为 `id`、`label`、`color`（`#RRGGBB`）。状态和操作的 ID 分别唯一，满足 `^[a-z][a-z0-9_-]{0,47}$`。
- `states`：1–128 个状态，第一项为起点，所有状态应可达。每项包含 `id`、`prompt` 和 `on`。`on` 将操作 ID 映射到目标状态 ID；值为 `null` 表示只展示，不列出的操作隐藏。可选 `light` 高亮一个已展示操作；可选 `after` 指定无有效输入时经过 `ticks`（1–36000）步后进入 `to`。
- `spec`：沿用 [Runtime 验收器](../../packages/runtime/scripts/acceptance.ts)的 v1 规格，含 `version`、`title`、`goal`、`controls`、`rules`、`cases`。`tape` 使用逻辑操作 ID 作为 `input`，`checkpoints[].expect` 可检查 `state`、`light`（未高亮为 `null`）、`elapsed`（计时状态已等待步数）。本版无随机行为，保留录像的 `seed`。

逻辑每秒 60 步。同一步只执行第一条有效指令，优先于计时切换；进入任何状态后计时从零开始。`tick: 0` 作用于第一步，`at: 0` 是执行前，最后一个检查点必须覆盖 `tape.ticks`。重新开始是宿主操作，每次回到初始状态。

未知版本、未定义字段、缺失引用、过期指纹或验收失败时停止构建，不迁移、删除或重写原文件。旧项目无需修改。新增玩法能力时同步维护离线交接提示、模型校验与[回归测试](../../tests/developer.test.mjs)。
