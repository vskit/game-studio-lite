# 文档导航

第一次使用，从[新建项目到下载游戏](../README.md#做出第一个可玩的项目)开始。想了解这个产品为什么这样设计，读[产品设计](product/README.md)。想知道哪些能力已经可以依赖，读[路线图](roadmap/README.md)。

## 做游戏

- [Designer 操作手册](../tools/designer/README.md)：项目文件、画布操作、快捷键、AI 输入与导出。
- [Developer 操作手册](../tools/developer/README.md)：把选项、规则或画框编排成可玩的方案。先读[画面和玩法的区别](product/designer.md)可避免把示意图误当成可执行场景。
- [Tester 操作手册](../tools/tester/README.md)：读懂失败步骤，用同一份报告在别处复现。
- [Publisher 操作手册](../tools/publisher/README.md)：设置 ZIP 预算、校验文件、脱离项目运行发布包。

## 接手工程

1. 读[产品设计](product/README.md)和[路线图](roadmap/README.md)，明确用户目标、已有能力与未验证项。
2. 从[架构与代码入口](architecture/README.md)定位修改范围。改玩法、引擎或平台前，再读 [Framework 与 Runtime](architecture/runtime.md)。
3. 改文件格式前读对应契约：[项目清单](specifications/game-manifest.md)、[设计概要](specifications/design-brief.md)、[开发方案](specifications/development-plan.md)、[测试报告](specifications/test-report.md)。
4. 对照[协作约定](../AGENTS.md)验证变更。长期边界见[工作区分层决策](decisions/0001-workspaces.md)和[示例与测试隔离决策](decisions/0002-example-policy.md)。

## 文档放在哪里

根 README 只保留第一次成功所需的信息。操作步骤跟随各工具；`product/` 解释目标与交互原则，`architecture/` 解释实现边界，`specifications/` 定义兼容契约，`decisions/` 记录重要取舍。进展和未验收项集中在 `roadmap/`，不在每篇文档里重复维护。
