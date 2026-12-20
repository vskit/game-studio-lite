# 灯塔信号：多场景草图

运行 `npm run designer -- examples/scene-flow`，在「开始页」和「信号挑战」间切换。保存会改写示例，试画时建议使用副本。

## 在新场景试验局部擦除

新建一个场景，先画绿色斜线，再画一条紫色横线与它交叉。按 `E` 在交点点擦一次，紫线应只在交点处断开，露出下方的绿线。拖动紫线时缺口随它移动。保存重开、导出 PNG，检查缺口仍在。

以下是对应的 `sketch.items` 片段（单页示例，省略场景归属）。上层笔迹长 360、线宽 12，中心被半径 9 的橡皮擦点擦过一次。

```json
[
  {
    "kind": "stroke", "color": "#168477",
    "points": [{ "x": -75, "y": 88 }, { "x": 75, "y": -88 }],
    "designer": { "id": "bottom", "weight": 13 }
  },
  {
    "kind": "stroke", "color": "#6554df",
    "points": [{ "x": -180, "y": 0 }, { "x": 180, "y": 0 }],
    "designer": {
      "id": "top", "weight": 12,
      "erasures": [{ "width": 360, "height": 1, "radius": 9, "points": [{ "x": 0, "y": 0 }] }]
    }
  }
]
```
