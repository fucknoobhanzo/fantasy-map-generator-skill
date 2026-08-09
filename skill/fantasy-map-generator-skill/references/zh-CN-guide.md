# 中文使用指南

这个 Skill 负责告诉智能体：在 Azgaar 页面中应当执行什么 JavaScript、如何导出结果、如何给 SVG 增加自定义地名，以及如何检查交付物。它不绑定某一种浏览器插件。

使用流程：

1. 把自然语言需求整理成 `map-brief`。
2. 确认页面是目标 Release，并在同一页面上下文检查 `pack`、`grid` 等对象。
3. 调用已验证的生成命令，记录 seed 或 `mapId` 的变化。
4. 分别导出 `.map`、SVG 和 PNG。
5. 使用 `add-svg-labels.mjs` 叠加原创地点名。
6. v0.2.0 引入并在 v0.3.0 继续使用 `--collision` 启用自定义标签碰撞处理，并保存碰撞报告。
7. 如果需要同一张地图的多语言版本，先使用 `localize-svg-labels.mjs` 和显式标签映射，再分别添加中文或英文自定义标签。
8. 使用 `validate-output.mjs` 检查文件、SVG 结构和碰撞报告。
9. 如果要修改已有地图，v0.3.0 使用 `edit-plan` 组织受控编辑；先阅读
[edit-plan-schema.md](edit-plan-schema.md)、[heightmap-editing-guide.md](heightmap-editing-guide.md) 和
[editing-safety-and-recovery.md](editing-safety-and-recovery.md)，再执行页面操作。

不要假设浏览器的 Downloads 路径。若浏览器要求手动保存，应记录
`manual_export: true`，并让用户提供实际文件路径。

v0.1.0 只处理原创世界地图。v0.2.0 引入的现实国家参考、YAML、字体测量、碰撞和双语 SVG 能力在 v0.3.0 继续有效。现实国家参考模式必须先阅读
[country-reference-policy.md](country-reference-policy.md)，确认来源、风险提示、免责声明和参考轮廓文件。

v0.3.0 在已有 `.map` 基础上增加受控的 Keep/Erase 高度图编辑、生物群系/Relief Icons 编辑以及地点/标签编辑。Risk 的稳定执行转入 v0.4.0。

现实国家参考模式不是“生成一张相似风格的随机地图”：必须保留参考国家的宏观外轮廓和主要岛屿布局，再进行小幅艺术化微调。使用
`scripts/reference-geometry.mjs` 将 GeoJSON 轮廓转换为高度图掩膜，并通过 Azgaar 的 Image Converter 导入；不要使用随机 `archipelago` 模板替代参考轮廓。

同图多语言版本必须共享同一个 `.map`、原始 SVG、seed、mapId 和坐标。中文和英文名称分别写入显式映射文件，不自动联网翻译，也不要把中英文写在同一个最终标签中。详细格式见
[label-localization-guide.md](label-localization-guide.md)。
