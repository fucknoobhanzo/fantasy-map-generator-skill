# Fantasy Map Generator Skill

[English](README.md) | 中文

这是一个面向智能体的通用 Azgaar Fantasy Map Generator Skill。它可以把自然语言描述的世界设定整理成结构化 `map-brief`，指导智能体在 Azgaar 页面自身的 JavaScript 上下文中执行已验证的生成与导出命令，并提供 SVG 自定义标签和输出检查脚本。

## v0.1.0 状态

- Azgaar 基线：正式 Release `v1.124`
- Azgaar commit：`15853d2ab92aa1f3caf7ee65bfd6d9f90bdce18e`
- 应用版本：`1.125.0`
- 已支持：原创奇幻世界地图，包括 `wuxia-world` 和 `contrast-map` 示例
- 推迟到 v0.2.0：现实国家参考模式、SVG 标签碰撞检测、复杂标签样式、自动化脚本的 YAML 解析

## 仓库结构

- [`skill/fantasy-map-generator-skill/`](skill/fantasy-map-generator-skill/)：可安装的 Skill 本体
- [`docs/technical-design.md`](docs/technical-design.md)：技术方案和发布设计
- [`CONTRIBUTING.md`](CONTRIBUTING.md)：分支、审查和发布流程
- [`skill/fantasy-map-generator-skill/examples/`](skill/fantasy-map-generator-skill/examples/)：示例 brief、地点和生成记录
- [`skill/fantasy-map-generator-skill/scripts/`](skill/fantasy-map-generator-skill/scripts/)：Node.js 辅助脚本

## Skill 的工作方式

1. 将用户的自然语言需求转换为 JSON 格式的 `map-brief`。
2. 打开固定版本的 Azgaar，并在页面自身的 JavaScript 上下文中执行命令。
3. 生成地图并导出 `.map`、SVG 和 PNG 文件。
4. 按需使用 `add-svg-labels.mjs` 添加自定义地点标签。
5. 使用 `validate-output.mjs` 检查输出文件和 SVG 结构。

Skill 不假设浏览器的 Downloads 目录。如果浏览器要求用户手动保存文件，应记录 `manual_export: true`，并将实际路径传给验证脚本。

## 本地检查

在 `skill/fantasy-map-generator-skill/` 目录下运行：

```powershell
node tests/test-scripts.mjs
```

辅助脚本要求 Node.js 18 或更高版本。本项目已使用 Node.js `v24.18.1` 和 npm `11.8.0` 完成验证。

Windows 下运行 Skill 静态校验时，建议显式指定 UTF-8：

```powershell
python -X utf8 <path-to-quick_validate.py> `
  <repository-root>\skill\fantasy-map-generator-skill
```

## 上游项目致谢与关系说明

本项目是独立开发的 Skill，运行目标是 [Azgaar's Fantasy Map Generator](https://github.com/Azgaar/Fantasy-Map-Generator)。感谢 Azgaar 项目及其贡献者提供的 MIT 许可开源项目。

本项目与 Azgaar 官方没有隶属、赞助或背书关系。本仓库不包含 Azgaar 源码，只记录 Skill 所需的 Release 基线和已验证命令。Azgaar 的许可证仅适用于上游项目及其源码；本仓库的 MIT 许可证仅适用于本仓库中的原创文件。

## 许可证

本仓库的原创文件采用 MIT License，详见 [`LICENSE`](LICENSE)。Azgaar 源码及其许可证仍归属于上游项目。
