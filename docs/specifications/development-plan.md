# Developer 开发方案 v1 与 v2

`development/plan.json` 是由创作者确认的玩法与预期，不是 Designer 的源文件或项目清单的必填部分。没有它时仍可设计、导出和交接。见[命令说明](../../tools/developer/README.md)。

两种版本并行使用，无需升级旧方案。顶层共有 `version`、`revision` 和 `spec`，每秒 60 步。`revision` 使用 `brief` 输出的指纹：对 `JSON.stringify([manifest.name, design])` 的 UTF-8 字节计算 SHA-256，转为小写十六进制。它用于发现过期设计，不是权限证明。包含设计扩展和对象字段顺序，不含外部素材文件内容。

两种方案的 `spec.version` 都是 `1`，沿用 [Runtime 验收规格](../../packages/runtime/scripts/acceptance.ts)。`tick: 0` 作用于第一步，`at: 0` 是执行前，最后一个检查点必须覆盖 `tape.ticks`。重新开始是宿主操作。两版均保留录像的 `seed`，目前没有随机行为。

## version 1：点击与状态转换

见[灯塔信号](../../examples/scene-flow/development/plan.json)。在共有字段外定义 `actions` 和 `states`。

- `actions`：1–12 个操作，按数组顺序显示，每项为 `id`、`label`、`color`（`#RRGGBB`）。状态和操作的 ID 分别唯一，满足 `^[a-z][a-z0-9_-]{0,47}$`。
- `states`：1–128 个状态，第一项为起点，所有状态应可达。每项包含 `id`、`prompt` 和 `on`。`on` 将操作 ID 映射到目标状态 ID；值为 `null` 表示只展示，不列出的操作隐藏。可选 `light` 高亮一个已展示操作；可选 `after` 指定无有效输入时经过 `ticks`（1–36000）步后进入 `to`。
- `spec`：沿用 [Runtime 验收器](../../packages/runtime/scripts/acceptance.ts)的 v1 规格，含 `version`、`title`、`goal`、`controls`、`rules`、`cases`。`tape` 使用逻辑操作 ID 作为 `input`，`checkpoints[].expect` 可检查 `state`、`light`（未高亮为 `null`）、`elapsed`（计时状态已等待步数）。本版无随机行为，保留录像的 `seed`。

同一步只执行第一条有效指令，优先于计时切换；进入任何状态后计时从零开始。

## version 2：单屏移动与碰撞

见[星港快递](../../examples/star-port/development/plan.json)与[俯视绕墙测试](../../tests/motion.test.mjs)。在共有字段外只定义 `world`，不能混入 `actions` 或 `states`。所有数值为整数，坐标按逻辑像素计算，不随画面缩放。

- `width` 为 160–1920，`height` 为 120–1080。左上角为原点，向右、向下为正，四边阻挡移动。`player` 和 `exit` 各为一个矩形，`walls`、`hazards`、`pickups` 各为 0–64 个矩形的数组。矩形字段为 `x`、`y`、`width`、`height`，宽高为正且不越界。出生处不得与任何物体重叠，触发区不得嵌入墙体。
- `speed` 为 1–32 像素/步。`left`、`right`、`stopX` 分别设置水平速度为负、正、零。方向持续生效，直到同轴新指令覆盖。俯视模式 `gravity` 和 `jump` 均为 0，用 `up`、`down`、`stopY` 控制纵向，支持两轴同时移动。
- 平台模式 `gravity` 为 1–8 像素/步²，`jump` 大于 `gravity` 且不大于 48。仅落地时接受 `jump` 指令，设置 `vy = -jump`；每步先更新水平位置，再给 `vy` 加重力并更新纵向位置。被地面或墙体截断的纵向物理速度归零。水平方向和俯视方向在贴墙时保留。
- 每步按先横后纵的实际路径检测，矩形边界相切不算触发。碰到危险区即 `lost`；否则拾取沿途所有未拿的收集物，集齐并在该步经过出口即 `won`。不需要收集时可直接到达出口。终局冻结直到重开。
- 快照含 `state`（`playing`、`won`、`lost`）、`x`、`y`、`vx`、`vy`、`grounded`（俯视始终为 `false`）、`count` 和 `collected`（按收集物顺序排列的 `0`/`1` 字符串）。至少有一条用例的最终检查点断言 `state: "won"`，用真实输入验证关卡可通关。建议另测失败与出口未解锁。

## 兼容性

未知版本、未定义字段、缺失引用、过期指纹或验收失败时停止构建，不迁移、删除或重写原文件。旧项目无需修改。新增玩法能力时同步维护离线交接提示、模型校验与[回归测试](../../tests/developer.test.mjs)。
