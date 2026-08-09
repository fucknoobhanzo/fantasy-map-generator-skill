# Fantasy Map Generator Skill

[English](README.md) | 中文

Fantasy Map Generator Skill 是一个面向智能体的通用 Skill，用于配合 [Azgaar's Fantasy Map Generator](https://github.com/Azgaar/Fantasy-Map-Generator) 创建原创奇幻地图。它不绑定 Playwright、Chrome DevTools Protocol、Selenium 或某一种浏览器自动化工具。

你只需要用自然语言描述想要的地图。宿主智能体会把需求整理成结构化 brief，在经过验证的 Azgaar Release 页面中执行操作，导出地图，按需生成多语言标签，并检查最终文件。

本 README 是给项目使用者看的简介。给智能体读取的执行规范位于 [`skill/fantasy-map-generator-skill/SKILL.md`](skill/fantasy-map-generator-skill/SKILL.md)。

## 项目状态

- 当前已发布版本：`v0.3.0`
- 兼容的 Azgaar Release：`v1.124`

## 兼容版本

当前已验证的基线是 Azgaar Fantasy Map Generator Release `v1.124`（应用版本 `1.125.0`，commit `15853d2ab92aa1f3caf7ee65bfd6d9f90bdce18e`）。详细的命令基线和重新验证记录见 [`release-baseline.md`](skill/fantasy-map-generator-skill/references/release-baseline.md)。

## 如何向智能体使用

直接用自然语言提出需求，例如：

> 请使用 Fantasy Map Generator Skill，参考日本主要岛屿的布局，生成一张原创武侠风格幻想地图。保留北海道、本州、四国、九州的相对位置，但将内部区域、名称、城镇和政权全部原创化。请基于同一张地图生成英文和中文两个 SVG，使用宿主环境提供的字体测量自定义标签，执行碰撞检查，并返回 `.map`、PNG、两个 SVG 和验证结果。

智能体会负责选择合适的浏览器执行渠道和运行辅助脚本。普通使用者通常不需要自己输入 `node scripts/...` 命令。

地图生成、JavaScript 执行、YAML/JSON 解析、字体测量和碰撞检查都不要求模型具备多模态能力。视觉验收最好由人或支持图像理解的智能体完成。如果宿主智能体不能联网，现实国家参考需求需要用户提供本地 GeoJSON 轮廓，或者使用仓库中已有的案例。

## 日本现实国家参考案例

日本案例是本项目的主要现实国家参考示例。它保留输入的宏观轮廓和主要岛屿布局，同时将内部细节艺术化、原创化。英文和中文输出共享同一个 `.map`、seed、地图几何和标签坐标：

- [英文 SVG](skill/fantasy-map-generator-skill/examples/japan-reference/labeled.svg)
- [中文 SVG](skill/fantasy-map-generator-skill/examples/japan-reference/labeled.zh-CN.svg)
- [生成记录](skill/fantasy-map-generator-skill/examples/japan-reference/generation-record.json)
- [基于 Natural Earth 提取的参考几何](skill/fantasy-map-generator-skill/examples/japan-reference/reference-geometry.geojson)

这个案例是艺术化的奇幻地图，不是 GIS 地图，也不是对日本现实政治边界的权威陈述。仓库在输出旁边记录了公开资料来源、风险确认、语言映射、字体测量状态和碰撞报告。

## 武侠编辑案例

原创模式的武侠案例展示了 v0.3.0 在同一张已保存地图上的受保护编辑：7 个陆地 grid cell 高度各增加 `+7`，9 个陆地 pack cell 改为 Taiga 并重新生成原生 Relief Icons，同时将 Burg `14` 改名为 `Huashan Sect`。这是虚构设定，不是现实国家参考地图。

- [完整 PNG（960×1280）](skill/fantasy-map-generator-skill/examples/wuxia-edit/session/final/wuxia-edit.png)
- [英文 SVG](skill/fantasy-map-generator-skill/examples/wuxia-edit/session/final/wuxia-edit.en-US.svg)
- [中文 SVG](skill/fantasy-map-generator-skill/examples/wuxia-edit/session/final/wuxia-edit.zh-CN.svg)
- [编辑后的 `.map`](skill/fantasy-map-generator-skill/examples/wuxia-edit/session/final/wuxia-edit.map)
- [编辑计划](skill/fantasy-map-generator-skill/examples/wuxia-edit/edit-plan.json)
- [编辑记录](skill/fantasy-map-generator-skill/examples/wuxia-edit/edit-record.json)
- [比较报告](skill/fantasy-map-generator-skill/examples/wuxia-edit/comparison.json)

## 宿主环境需要具备什么

- 一个经过验证的 Azgaar Release 页面，以及在同一页面上下文执行 JavaScript 的方式；
- Node.js 18 或更高版本，用于运行仓库内的辅助脚本；
- 如果需要精确测量自定义标签，需要宿主环境提供 `.ttf` 或 `.otf` 字体文件；
- 使用 `country-reference` 时，需要用户提供或合法获取的简化 GeoJSON 轮廓及其来源记录。

Skill 不要求绑定某个浏览器自动化产品。它提供的是智能体需要遵循的知识和输入输出约定，具体执行能力由宿主智能体提供。

## 仓库导航

- [`skill/fantasy-map-generator-skill/SKILL.md`](skill/fantasy-map-generator-skill/SKILL.md)：给智能体读取的规范和工作流；
- [`skill/fantasy-map-generator-skill/examples/`](skill/fantasy-map-generator-skill/examples/)：可复用的 brief、地图、SVG 变体和生成记录；
- [`skill/fantasy-map-generator-skill/scripts/`](skill/fantasy-map-generator-skill/scripts/)：确定性的 Node.js 辅助脚本；
- [`skill/fantasy-map-generator-skill/references/`](skill/fantasy-map-generator-skill/references/)：输入格式、现实国家参考政策、多语言标签、字体和验证说明；
- [`docs/technical-design.md`](docs/technical-design.md)：v0.1.0 历史基线和版本导航；
- [`docs/technical-design-v0.2.0.md`](docs/technical-design-v0.2.0.md)：历史 v0.2.0 实施范围和验收设计；
- [`docs/requirements-v0.3.0.md`](docs/requirements-v0.3.0.md)：当前 v0.3.0 需求基线；
- [`docs/technical-design-v0.3.0.md`](docs/technical-design-v0.3.0.md)：当前 v0.3.0 编辑方案和发布边界；
- [`docs/technical-design-v0.4.0-risk.md`](docs/technical-design-v0.4.0-risk.md)：后续 Risk 方案；
- [`CONTRIBUTING.md`](CONTRIBUTING.md)：分支、审查和发布规则；
- [`README.md`](README.md)：英文项目简介。

版本历史和每个版本的详细说明统一维护在 GitHub Releases 中，不在首页重复展开。

## 上游关系与许可证

本项目是独立开发的 Skill，运行目标是 [Azgaar's Fantasy Map Generator](https://github.com/Azgaar/Fantasy-Map-Generator)。感谢 Azgaar 项目及其贡献者提供的 MIT 许可开源软件。

本项目与 Azgaar 官方没有隶属、赞助或背书关系，仓库也不包含 Azgaar 源码。Azgaar 的许可证适用于上游项目及其源码；本仓库的 MIT License 仅适用于本仓库中的原创文件，详见 [`LICENSE`](LICENSE)。
