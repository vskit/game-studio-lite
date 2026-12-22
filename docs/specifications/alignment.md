# 设计理解与确认 · v1

`design/brief.json` 的可选 `studioAlignment` 保存作者与 AI 的核对记录。没有它就是尚未核对，旧稿无需迁移。设计说明、草图和素材引用仍是[原稿](design-brief.md)，任何回复都不自动追加到原稿。

## 两种交接

在 Studio 根目录运行，替换项目路径：

```sh
npm run --silent handoff -- games/my-game --review
npm run --silent handoff -- games/my-game
```

第一条给任意 Agent 提供复述请求和当前版本，**只讨论，不实现**。第二条只在本版已确认时输出实现任务，否则报错退出。换会话时重新执行，不拿之前复制的快照当作当前授权。CLI 输出文字和几何信息；要看图片可随附 Designer 导出的 `sketch.png`。

## 记录与状态

- `formatVersion: 1`。`source` 为 Node 对 `JSON.stringify([notes ?? "", sketch, assets ?? []])` 的 UTF-8 字节计算的 SHA-256 十六进制值；项目改名不影响确认。没有草图的数组项序列化为 `null`。这是过期检测，不是签名。
- `items` 为 1–100 条理解。`kind` 为 `fact`（对原意的复述）、`inference`（推断）、`question`（问题）或 `suggestion`（建议）；`text` 非空；可选 `object` 是该版画布由下到上的对象序号，从 1 开始。外部回复只接收 `{source, items}` 及上述内容，不接收决定、答复或确认时间。
- 作者可编辑文字，设置 `decision: "accept" | "reject"` 或用 `answer` 回答问题。确认前每条推断都须处理，每个问题都须回答或排除。最终确认涵盖保留的复述、答复和明确采纳的推断与建议；未选择的建议不纳入任务。
- `confirmedAt` 只在明确确认时由本地服务写入 ISO 时间；暂存反馈会撤销当前确认。保存反馈和确认都必须匹配当前文档修订号与原稿版本。原稿变动使旧记录失效，旧答复可供复核，不能直接用于实现。未知版本或非法记录不自动转换。

这里只约束 Studio 输出的实现任务，不限制作者独立编辑文件、运行或打包已有游戏。Agent 自行决定引擎与测试方案，不能把模型的建议当成作者决定。
