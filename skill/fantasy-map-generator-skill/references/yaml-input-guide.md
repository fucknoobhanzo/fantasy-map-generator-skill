# YAML 输入指南

YAML 支持在 v0.2.0 引入，v0.3.0 继续使用成熟的 `js-yaml` 库读取 `map-brief`。JSON 继续兼容；两种格式进入同一个结构校验流程。v0.3.0 的 `edit-plan` 也支持 JSON/YAML，但使用独立的 [edit-plan schema](edit-plan-schema.md)，不要与 `map-brief` 混用。

## 支持的文件名

- `.json`：按 JSON 解析；
- `.yaml` 或 `.yml`：按 YAML 解析；
- 其他扩展名：先尝试 JSON，失败后尝试 YAML。

## 支持的 YAML 结构

- 对象；
- 数组；
- 字符串、数字、布尔值和空值；
- 嵌套对象和数组；
- `#` 单行注释；
- `|` 或 `>` 块标量。

项目只使用 `map-brief` 所需的 YAML 子集。锚点、别名和自定义标签是否开放给用户输入，必须经过单独兼容性测试后再决定。

## 最小示例

```yaml
title: Wuxia World
mode: original
terrain:
  north: mountains-and-icefields
  south: open-plains
places:
  - name: 华山派
    type: monastery
labels:
  language: zh-CN
```

## 基础校验

解析器要求：

- `title` 是非空字符串；
- `mode` 是 `original` 或 `country-reference`；
- `country-reference` 模式必须提供 `reference_country`；
- `country-reference` 模式必须提供 `reference_geometry`，且包含 `format: geojson`、本地 `path` 和 `preservation: macro-outline`；
- `reference_geometry.path` 必须指向随 brief 提供的本地 GeoJSON 文件；解析器不会替用户联网下载几何数据；
- `country-reference` 的几何必须先转换为掩膜并导入 Azgaar Heightmap Image Converter，不能只选择随机 `archipelago` 模板来代替真实国家的宏观轮廓；
- `country-reference` 还必须记录来源、事实与推断、风险提示、用户确认和非 GIS 免责声明；
- `places`（如果提供）必须是数组；
- `labels`（如果提供）必须是对象。

解析错误会包含来源文件、行号和列号（如果解析库提供）。不要在业务代码中手写 YAML 解析器，也不要把解析库的默认导出形式假设为固定接口。
