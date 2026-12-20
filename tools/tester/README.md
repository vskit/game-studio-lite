# Tester：固定输入回放与问题复现

在工作台点击项目卡片，进入「测试」→「运行测试」。新测试使用已确认方案或内置玩法，展开用例可查看检查点快照。历史报告默认按文件修改时间倒序列出，点击「复现并查看」用当时的输入重新运行；「已复现」不等于「全部通过」。工作台只列出本项目 `reports/` 中由 Tester 默认命名的报告，其他路径请用 CLI。发布前重新测试，不依赖已保存的通过记录。

也可以在 Studio 根目录运行以下命令，无需浏览器、工作台或模型密钥。测试只检查玩法逻辑，不判断画面、操作手感和真机性能。

```sh
npm run --silent tester -- run examples/sprout
npm run --silent tester -- run examples/scene-flow
npm run --silent tester -- run examples/star-port
```

第一条使用[云芽跳跳的规格](../../examples/sprout/game.spec.json)和[内置驱动](../../examples/sprout/src/acceptance.ts)，直接推进游戏模型。后两条分别验证 [Developer 方案](../../docs/specifications/development-plan.md)的 v1 状态转换和 v2 移动碰撞，调用与原型相同的逻辑，不要求先构建网页。只有设计稿时请先准备方案。Tester 不执行扫描目录中的脚本，也不加载用户提供的驱动路径。

## 交给其他人复现

`run` 输出 JSON 摘要，`report` 是新生成的报告路径。默认写入项目的 `reports/tester-*.json`，不入库、不受游戏重建影响。也可用 `--out` 指定新文件（上级目录须存在），不会覆盖旧文件。

```sh
npm run --silent tester -- run examples/scene-flow --out signal-report.json
npm run --silent tester -- replay signal-report.json
```

在另一份相同版本的 Studio 中，安装好依赖后只需报告即可重放，不用复制原型项目。报告包含规则、界面文案和完整用例，分享前请检查内容。`replay` 不改写报告，也不读取当初的项目配置。若要验证新版本，请改用 `run`。

## 怎样看结果

- 每条用例用同样的种子和指令创建两局，分别检查预期，并比较两次到达的检查点的所有快照字段。没有检查点的帧不作比较。每局在首个断言失败处停止；其他用例继续。
- `failures[].assertion`：第一局的首处预期差异或输入错误。例如 `at: 55, field: "light", expected: "middle", actual: "right"` 表示第 55 步结束时亮的是右灯。`difference`：两局之间的首处差异，即使该字段没有写在预期里也会报告。
- `ok` 表示本次玩法验收通过且两局一致。`reproduced` 单独表示本次结果和报告原记录完全一致。`ok: false` 且 `reproduced: true` 表示成功复现失败，并非测试通过。
- 退出码 `0`：全部通过且重放一致；`1`：验收失败、重复运行不一致或没有复现原记录；`2`：参数、文件、版本或方案无效等运行错误。失败时先保存报告，再判断是规则、实现还是用例有误，不自动更新预期。

详见[报告格式](../../docs/specifications/test-report.md)和[集成测试](../../tests/tester.test.mjs)。
