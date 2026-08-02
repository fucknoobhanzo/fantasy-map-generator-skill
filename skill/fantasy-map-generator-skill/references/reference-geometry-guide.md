# 现实国家参考轮廓指南

## 目标

`country-reference` 必须保留参考国家的宏观外轮廓、主要岛屿数量和相对方位，再对海岸线、地形、名称和内部政权进行艺术化处理。随机 `archipelago`、`continents` 等模板不能替代参考轮廓。

## 输入

推荐使用经过简化的 GeoJSON `Feature` 或 `FeatureCollection`：

- 只保留国家外轮廓和主要岛屿；
- 删除行政区、城市、道路、军事设施和精细基础设施；
- 保留来源 URL、访问日期、许可证或使用条件；
- 坐标应使用经度/纬度顺序，几何必须是 `Polygon` 或 `MultiPolygon`。

## 转换

```powershell
node scripts/reference-geometry.mjs `
  --input examples/japan-reference/reference-geometry.geojson `
  --output .runtime/reference-mask.svg `
  --report .runtime/reference-geometry-report.json `
  --width 1280 `
  --height 720 `
  --jitter 0.015 `
  --seed japan-reference-001
```

脚本保持坐标纵横比，将轮廓居中，并生成可被 Azgaar Image Converter 读取的灰度 SVG。`--jitter` 是相对于画布短边的扰动比例，范围为 `0` 到 `0.08`；第一版建议不超过 `0.02`。脚本输出的是中间高度图掩膜，不是最终地图。

## Azgaar 导入流程

1. 在目标 Azgaar Release 页面生成一个临时地图并进入 Heightmap 编辑的 Erase 模式。
2. 打开 Image Converter，上传脚本生成的 SVG。
3. 使用亮度自动分配，确认深色海域低于海平面、浅色陆地高于海平面；必要时手动校正三种灰度。
4. 完成转换并退出 Heightmap 编辑，让 Azgaar 重新生成河流、湖泊、文化、聚落和标签。
5. 不要重新选择随机 `archipelago` 模板覆盖导入的轮廓。

## 验收

- 缩小到远景时，参考国家的主要岛屿和整体方向仍可辨认；
- 允许海岸线有小幅艺术化变化，但不能变成另一种大陆/群岛形状；
- 内部地名、政权、行政边界和设施不直接复制现实数据；
- `generation-record.json` 记录几何来源、转换参数、Azgaar 导入方式和免责声明；
- 最终地图仍明确标注“艺术化参考图，不是 GIS 或权威现实地图”。

## 来源边界

示例使用 Natural Earth 的简化国家轮廓。Natural Earth 数据为公共领域项目，但每次发布仍应记录实际下载版本、来源 URL 和访问日期。不要把未经核验的在线数据或受限商业地理数据直接打包进 Skill。
