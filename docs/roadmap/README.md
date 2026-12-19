# 开发路线

每一步以可验证的结果为完成标准。

1. **工程骨架（已完成）**：从锁文件安装依赖，构建公共包，通过公开入口校验最小项目和错误输入。
2. **项目读写（已完成）**：确定[设计文件、素材引用和路径规则](../specifications/design-brief.md)。[集成测试](../../tests/project.test.mjs)验证打开并保存示例项目，移动目录后能再次打开，未知字段不丢失。
3. **Runtime 接入（已完成）**：使用 `game-framework-lite` 1.0.0 构建 [Canvas 示例云芽跳跳](../../examples/sprout/)，以[固定输入回放](../../tests/sprout.test.mjs)验证不同显示刷新率下的结果。保留原仓库，迁移源码单独决策。
4. **Designer（Excalidraw 与可选 AI 助手已接入）**：从空白无限画布开始，用画框、手绘、图形、箭头、文字和参考图描述游戏，自定义对象语义和行为。离线可重开编辑并导出 PNG、Markdown 与 JSON。配置模型后可完善策划、生成视觉稿，用户确认后追加到项目。[项目测试](../../tests/designer.test.mjs)覆盖旧稿转换和冲突处理；[场景与模型测试](../../tests/assistant.test.mjs)使用模拟响应。真实模型出图质量和与编程助手自动交接尚未验收。
5. **Workbench（已实现）**：通过[本地工作台](../../tools/workbench/)打开项目和设计、试玩和预览云芽跳跳，管理运行中的服务。[集成测试](../../tests/workbench.test.mjs)验证服务复用、停止和失败重试。
6. **Tester**：对同一示例重复执行固定输入，比较结果，出现差异时保留输入、运行版本和报告。
7. **自动化与发布**：根据实际重复工作引入 Artist、Developer、Publisher。
