# 字体测量指南

`scripts/font-measurer.mjs` 为自定义 SVG 标签提供统一的文本尺寸测量接口。它只接收字体文件路径和标签样式，不要求浏览器或特定自动化工具。

## 基本用法

字体文件必须由宿主环境提供，支持 `.ttf` 和 `.otf`。项目不分发 Windows、macOS、Linux 系统字体，也不自动从网络下载字体。

```js
import {measureLabel} from "../scripts/font-measurer.mjs";

const result = await measureLabel(
  "华山派",
  {fontSize: 16, lineHeight: 24},
  "C:/Windows/Fonts/NotoSansSC-VF.ttf"
);

console.log(result);
```

也可以把字体路径放进样式对象的 `fontSource` 或 `fontPath` 字段。字号和行高可以是数字，也可以是带 `px` 后缀的字符串。

精确测量由 `fontSource` 指向的实际字体文件决定；`fontWeight` 等 SVG 样式不会自动替换或合成字体变体。需要粗体或其他字重时，应提供对应字重的字体文件路径。

## 返回结果

```json
{
  "text": "华山派",
  "lines": 1,
  "lineWidths": [48],
  "width": 48,
  "height": 24,
  "ascent": 16,
  "descent": 3.2,
  "fontSize": 16,
  "lineHeight": 24,
  "fontSource": "C:/Windows/Fonts/NotoSansSC-VF.ttf",
  "measurement": "measured"
}
```

- `width` 是各行 advance width 的最大值，适合用于标签布局和碰撞检测。
- `height` 是 `lineHeight × 行数`。
- `ascent` 和 `descent` 均以正数表示相对基线的距离。
- `lineWidths` 保留每一行的宽度，便于后续多行布局。
- `measurement: "measured"` 表示使用字体文件的真实字形度量。

## 缺少字体时的回退

字体路径未提供、文件不存在、格式无法解析时，接口不会伪装成精确结果，而是返回：

```json
{
  "measurement": "estimated",
  "fallbackReason": "font source was not provided"
}
```

估算使用保守的中英文宽度启发式，仅用于继续生成或报告风险。碰撞检测或最终导出前，如果布局精度重要，应让宿主智能体提供与目标环境一致的字体文件路径，并确认结果为 `measured`。

格式错误的 `file://` 字符串、非 `file:` URL 和空白路径也会进入同一估算回退，不会让 `measureLabel()` 直接中止。

## 多行文本

文本中的 `\n` 会被视为换行，`\r\n` 会统一为 `\n`。通过 `add-svg-labels.mjs --collision` 输出时，多行文本会转换为 SVG `<tspan>`，使实际渲染高度与测量高度一致。未显式提供 `lineHeight` 时，实测模式优先使用字体的 ascender、descender 和 line gap；估算模式使用 `fontSize × 1.2`。

## SVG 标签样式

`locations.json` 中每个地点可以在 `style` 对象中使用以下字段。脚本同时接受
snake_case、camelCase 和 SVG kebab-case 写法；推荐在可复用输入中使用 snake_case。

```json
{
  "name": "华山派\n外门",
  "x": 420,
  "y": 260,
  "style": {
    "font_family": "Noto Serif SC",
    "font_size": 16,
    "font_weight": 700,
    "font_style": "italic",
    "fill": "#ffffff",
    "text_anchor": "middle",
    "stroke": "#222222",
    "stroke_width": 1,
    "line_height": 20,
    "max_lines": 2,
    "shadow_color": "#000000",
    "shadow_offset": [2, 3]
  }
}
```

`max_lines` 只限制显式换行后的行数，不负责自动换行。超过限制时保留前几行，最后一行追加 `...`，并在 SVG `<text>` 上写入 `data-truncated="true"`。
`shadow_offset` 可以是一个数字（同时作为 x/y 偏移）、`[x, y]` 数组或 `{x, y}` 对象；提供 `shadow_color` 后才会生成 SVG filter。样式只作用于
`customLabels`，不会修改 Azgaar 原生标签。

## 缓存和许可证

同一字体路径在当前进程中只解析一次。`loadFont()` 可用于显式加载，`clearFontCache()` 可在测试或切换字体环境时清空缓存。

字体文件的版权和许可证由字体提供者决定。使用者必须自行确认字体允许在其输出中使用；不要把商业字体或系统字体复制进本仓库或随 Skill 分发。
