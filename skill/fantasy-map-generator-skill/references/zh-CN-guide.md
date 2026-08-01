# 中文使用指南

这个 Skill 负责告诉智能体：在 Azgaar 页面中应当执行什么 JavaScript、如何导出结果、如何给 SVG 增加自定义地名，以及如何检查交付物。它不绑定某一种浏览器插件。

使用流程：

1. 把自然语言需求整理成 `map-brief`。
2. 确认页面是目标 Release，并在同一页面上下文检查 `pack`、`grid` 等对象。
3. 调用已验证的生成命令，记录 seed 或 `mapId` 的变化。
4. 分别导出 `.map`、SVG 和 PNG。
5. 使用 `add-svg-labels.mjs` 叠加原创地点名。
6. 使用 `validate-output.mjs` 检查文件和 SVG 结构。

不要假设浏览器的 Downloads 路径。若浏览器要求手动保存，应记录
`manual_export: true`，并让用户提供实际文件路径。

v0.1.0 只处理原创世界地图；现实国家参考模式推迟到 v0.2.0。
