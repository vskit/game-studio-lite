# 开发路线

每一步以可验证的结果为完成标准。

1. **工程骨架（已完成）**：从锁文件安装依赖，构建公共包，通过公开入口校验最小项目和错误输入。
2. **项目读写（已完成）**：确定[设计文件、素材引用和路径规则](../specifications/design-brief.md)。[集成测试](../../tests/project.test.mjs)验证打开并保存示例项目，移动目录后能再次打开，未知字段不丢失。
3. **Runtime 接入（已完成）**：使用 `game-framework-lite` 1.0.0 构建 [Canvas 示例](../../examples/cloud-walk/)，以[固定输入回放](../../tests/cloud-walk.test.mjs)验证不同显示刷新率下的逐帧结果。保留原仓库，迁移源码单独决策。
4. **Designer**：离线完成带标注的草图，保存后可编辑，导出 PNG 与 Markdown 交给编程助手。
5. **Tester**：对同一示例重复执行固定输入，比较结果，出现差异时保留输入、运行版本和报告。
6. **自动化与发布**：根据实际重复工作引入 Artist、Developer、Publisher 和可选的 Workbench。
