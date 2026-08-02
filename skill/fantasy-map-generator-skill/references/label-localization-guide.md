# 同图多语言标签指南

当同一张地图需要中文和英文两个版本时，保持同一份 `.map`、同一份原始 SVG、同一组坐标，只替换标签文本和字体。

## 推荐文件关系

```text
source.svg
  ├─ localize-svg-labels.mjs + label-map.en-US.json → 英文原生标签
  │    └─ add-svg-labels.mjs + locations.en-US.json → labeled.svg
  └─ localize-svg-labels.mjs + label-map.zh-CN.json → 中文原生标签
       └─ add-svg-labels.mjs + locations.zh-CN.json → labeled.zh-CN.svg
```

两份输出必须使用同一个 `.map` 和同一个 `source.svg`，不能分别重新生成地图，否则无法证明只是语言变体。

## 原生标签映射

`localize-svg-labels.mjs` 只接受显式映射，不联网、不自动翻译、不猜测名称：

```json
{
  "locale": "zh-CN",
  "font_family": "Noto Sans SC, Microsoft YaHei, sans-serif",
  "native_text_shadow": "none",
  "state_labels": {
    "stateLabel1": "海陵"
  },
  "burg_labels": {
    "burgLabel1": "澜汶堡"
  }
}
```

映射中的每个 ID 都必须在输入 SVG 中存在。州名使用 `stateLabelN`，城市名使用 `burgLabelN`。缺少 ID 时脚本失败，避免生成半中文、半英文的结果。

## 自定义标签

原生标签和自定义标签分别维护语言文件：

- `locations.en-US.json`：英文自定义名称和英文字体；
- `locations.zh-CN.json`：中文自定义名称和中文字体。

中文案例应使用明确的中文幻想名，而不是把英文名和中文名写在同一个标签中。字体测量时通过 `--font` 提供本机字体文件；SVG 中的 `font_family` 只是渲染提示，不会把用户的系统字体复制进仓库。

## 验收要求

- 两个输出的 `.map`、地形、岛屿、坐标和 `mapId` 相同；
- 中文输出不残留原生英文州名或城市名；
- 英文输出保留英文原名；
- 两个输出都保留 Azgaar 原生标签组结构；
- 两个输出都通过 `validate-output.mjs` 和碰撞报告检查；
- 记录映射文件、字体名称、标签数量和输出文件大小；
- 不把系统字体路径、账号、Token 或其他本机隐私信息写入记录。
