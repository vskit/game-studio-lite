# 开发方案 `development/plan.json` · v1 与 v2

`development/plan.json` 是由创作者确认的玩法与预期，不是 Designer 的源文件或项目清单的必填部分。没有它时仍可设计、导出和交接。见[命令说明](../../tools/developer/README.md)。

## 如何选择版本

- 玩家选择、点击或等候一段时间后切换状态：用 v1 的 `actions` 与 `states`。
- 玩家在单屏内移动、跳跃或收集：用 v2。直接填写整数坐标时用 `world`，复用画框对象时用 `layout`，两者互斥。
- 两类规则都无法表达时，先保留设计和待确认问题。不要以删掉关键规则的方式强行通过验收。

## 共有字段

两种版本并行使用，无需升级旧方案。顶层共有 `version`、`revision` 和 `spec`，每秒 60 步。`revision` 使用 `brief` 输出的指纹：对 `JSON.stringify([manifest.name, design])` 的 UTF-8 字节计算 SHA-256，转为小写十六进制。它用于发现过期设计，不是权限证明。包含设计扩展和对象字段顺序，不含外部素材文件内容。

两种方案的 `spec.version` 都是 `1`，沿用 [Framework 验收规格](../../packages/framework/acceptance/index.ts)。`tick: 0` 作用于第一步，`at: 0` 是执行前，最后一个检查点必须覆盖 `tape.ticks`。重新开始是宿主操作。两版均保留录像的 `seed`，目前没有随机行为。

## version 1：点击与状态转换

完整输入见[状态转换回归方案](../../tests/fixtures/scene-flow/development/plan.json)。在共有字段外定义 `actions` 和 `states`。

- `actions`：1–12 个操作，按数组顺序显示，每项为 `id`、`label`、`color`（`#RRGGBB`）。状态和操作的 ID 分别唯一，满足 `^[a-z][a-z0-9_-]{0,47}$`。
- `states`：1–128 个状态，第一项为起点，所有状态应可达。每项包含 `id`、`prompt` 和 `on`。`on` 将操作 ID 映射到目标状态 ID；值为 `null` 表示只展示，不列出的操作隐藏。可选 `light` 高亮一个已展示操作；可选 `after` 指定无有效输入时经过 `ticks`（1–36000）步后进入 `to`。
- `spec`：沿用 [Framework 验收器](../../packages/framework/acceptance/index.ts)的 v1 规格，含 `version`、`title`、`goal`、`controls`、`rules`、`cases`。`tape` 使用逻辑操作 ID 作为 `input`，`checkpoints[].expect` 可检查 `state`、`light`（未高亮为 `null`）、`elapsed`（计时状态已等待步数）。本版无随机行为，保留录像的 `seed`。

同一步只执行第一条有效指令，优先于计时切换；进入任何状态后计时从零开始。

## version 2：单屏移动与碰撞

见[平台跳跃回归方案](../../tests/fixtures/star-port/development/plan.json)与[俯视绕墙测试](../../tests/motion.test.mjs)。不能混入 `actions` 或 `states`。世界参数使用整数，坐标按逻辑像素计算，不随画面缩放。

### 用 world 定义世界坐标

- `width` 为 160–1920，`height` 为 120–1080。左上角为原点，向右、向下为正，四边阻挡移动。`player` 和 `exit` 各为一个矩形，`walls`、`hazards`、`pickups` 各为 0–64 个矩形的数组。矩形字段为 `x`、`y`、`width`、`height`，宽高为正且不越界。出生处不得与任何物体重叠，触发区不得嵌入墙体。
- `speed` 为 1–32 像素/步。`left`、`right`、`stopX` 分别设置水平速度为负、正、零。方向持续生效，直到同轴新指令覆盖。俯视模式 `gravity` 和 `jump` 均为 0，用 `up`、`down`、`stopY` 控制纵向，支持两轴同时移动。
- 平台模式 `gravity` 为 1–8 像素/步²，`jump` 大于 `gravity` 且不大于 48。仅落地时接受 `jump` 指令，设置 `vy = -jump`；每步先更新水平位置，再给 `vy` 加重力并更新纵向位置。被地面或墙体截断的纵向物理速度归零。水平方向和俯视方向在贴墙时保留。
- 每步按先横后纵的实际路径检测，矩形边界相切不算触发。碰到危险区即 `lost`；否则拾取沿途所有未拿的收集物，集齐并在该步经过出口即 `won`。不需要收集时可直接到达出口。终局冻结直到重开。
- 快照含 `state`（`playing`、`won`、`lost`）、`x`、`y`、`vx`、`vy`、`grounded`（俯视始终为 `false`）、`count` 和 `collected`（按收集物顺序排列的 `0`/`1` 字符串）。至少有一条用例的最终检查点断言 `state: "won"`，用真实输入验证关卡可通关。建议另测失败与出口未解锁。

### 用 layout 引用一个画框

对照画框回归数据的[设计稿](../../tests/fixtures/mint-garden/design/brief.json)和[确认方案](../../tests/fixtures/mint-garden/development/plan.json)。此写法与直接定义 `world` 共享输入、碰撞、通关验收和快照格式，不改变设计文件版本。

- `layout.frame` 指定画框的 `designer.id`。`player`、`exit` 各为一个图元 ID，`walls`、`hazards`、`pickups` 为 ID 数组，可选的 `decor` 为纯装饰 ID 数组。每组至多 64 项，同一对象只能出现一次。`speed`、`gravity`、`jump` 仍由方案指定。名称和形状没有默认角色。
- 只接受同场景、显式指向该画框 `frameId`、有稳定 ID 的矩形、椭圆和文字；文字只能作为装饰。支持矩形扩展的三角形、菱形、六边形、星形。旋转、带擦痕、参考图、笔迹、连线和未持久化 ID 的图元不提供绑定。画框自身也不能旋转。以交接任务中列出的 ID 为准。
- 以画框左上角为原点，宽高以及相对坐标的左右、上下端点分别用 `Math.round` 取整。取整后必须有正面积且在框内，画框和障碍仍受上述 `world` 约束。碰撞使用外接矩形，与轮廓、线宽和透明度无关。收集位序取 `pickups` 的排列顺序。
- 绘制按设计层叠顺序，只导出已绑定对象的几何、描边、填色及画面文字。默认白底，可用底层 `decor` 铺色。未设置 `caption` 时图形默认显示名称，设为空串可隐藏。填色支持 `#RRGGBB`、`#RRGGBBAA` 和 `transparent`，其他填色回退为半透明描边色。出口解锁后加外框，拾取后的对象不再绘制。
- 设计变化后须重新核对 `revision`、映射和检查点。Tester 报告写入展开后的 `world`，不带 `layout`、样式、图元 ID 或设计文件；报告验证玩法，不验证画面。

## 兼容性

未知版本、未定义字段、缺失引用、过期指纹或验收失败时停止构建，不迁移、删除或重写原文件。旧项目无需修改。新增玩法能力时同步维护离线交接提示、模型校验与[回归测试](../../tests/developer.test.mjs)。
