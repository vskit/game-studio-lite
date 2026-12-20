# Tester 报告 v1

运行 [Tester](../../tools/tester/README.md) 得到独立的 UTF-8 JSON 文件。报告属于验证产物，不是 `game.json` 的必填项，也不写入设计稿或发布包。

- `formatVersion: 1`。`createdAt` 为 ISO 时间，`node` 记录 Node.js 版本供排查。`versions` 包含 `tester`、`runtime` 版本和 `model` 指纹。指纹对模型文件统一换行后计算 SHA-256，云芽跳跳包含其固定驱动，Developer 使用公开模型入口。它用于检查兼容性，不验证报告的真实性。
- `source.kind` 只允许 `sprout` 和 `prototype`。前者携带 `spec`，后者携带设计指纹 `revision` 和规范化的 `plan`（含 `spec`）。`spec.cases` 保留种子、逻辑步数、按顺序记录的输入和预期检查点，遵循 [Framework 验收规格](../../packages/framework/acceptance/index.ts)。`tick: 0` 的输入在 `at: 0` 之后生效。
- `result` 包含 `ok`、`passed`、`total`、`cases`。每项用例有 `name`、`ok`、`deterministic`、`difference`、首局的 `result` 与 `trace`。`trace` 按检查点记录 `{ at, state }`。两局不一致时另存 `repeat` 的结果和快照。两局一致但都偏离预期时仍判失败。

重放只用内置驱动重新解析来源、重跑两局，并与报告的 `result` 比较。版本或模型指纹不匹配时拒绝直接比较。未知报告版本和驱动不自动转换，不导入报告指定的脚本，不写回原文件。
