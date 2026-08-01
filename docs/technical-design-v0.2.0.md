# Fantasy Map Generator Skill v0.2.0 技术方案

> 状态：已确认，待实施  
> 版本：`v0.2.0`  
> 项目：`fantasy-map-generator-skill`  
> 基线：Azgaar Release `v1.124`，commit `15853d2ab92aa1f3caf7ee65bfd6d9f90bdce18e`

## 1. 文档定位

本文件是 v0.2.0 的独立技术方案。v0.1.0 的设计和已验证结果仍以
[`technical-design.md`](technical-design.md) 为基线；本文件只描述 v0.2.0 的新增能力、兼容约束和实现验收标准。

v0.2.0 不是重新实现 Azgaar，也不是把 Skill 绑定到某一个浏览器自动化工具。Skill 继续提供“在 Azgaar 页面中应执行什么、如何组织输入和如何检查输出”的知识；宿主智能体负责提供页面执行通道、联网能力和用户交互。

## 2. v0.2.0 目标

v0.2.0 必须在保持 v0.1.0 可用的前提下增加四类能力：

1. 现实国家参考模式；
2. YAML 和 JSON 两种 `map-brief` 输入；
3. 自定义 SVG 标签碰撞检测和保守自动调整；
4. 完整标签样式配置与基于字体文件的宽高测量。

“现实国家参考”只用于提炼地理特征并生成受其启发的奇幻地图，不生成 GIS 产品，也不复制真实政治边界。

## 3. 兼容性和不变项

### 3.1 v0.1.0 必须保持不变

- `mode: original` 的输入和输出行为保持兼容；
- 辅助脚本和测试目标继续支持 Node.js 18 或更高版本；路径处理使用跨 Node.js 版本兼容的 URL 文件路径写法；
- `wuxia-world`、`contrast-map` 两个 v0.1.0 案例继续通过原有测试；
- Azgaar 页面命令仍以目标 Release 的源码证据和页面运行时证据为准；
- `.map`、SVG、PNG 导出流程继续使用已经验证的页面入口；
- `add-svg-labels.mjs` 继续只修改自定义标签分组，不修改 Azgaar 原生标签；
- `validate-output.mjs` 的已有参数继续有效；
- 不把 Playwright、Chrome DevTools Protocol、Selenium 或其他浏览器工具写入 Skill 的运行时依赖。

### 3.2 v0.2.0 的新增行为

- `mode: country-reference` 从保留枚举变为可执行流程；
- JSON 继续可用，YAML 增加成熟第三方解析器支持；
- 自定义标签在插入 SVG 前进行测量和碰撞处理；
- 生成记录增加现实国家资料来源、风险提示和免责声明字段。

## 4. 明确不做的功能

以下能力目前所有版本都不做，不仅仅是延期：

- CLI；
- MCP；
- REST API；
- 批量地图生成；
- 在线地图托管；
- 多人协作。

批量任务可以由宿主智能体派发多个独立智能体并行处理，但不由本 Skill 提供批处理引擎。

v0.3.0 只能做方向性讨论，例如高级全局布局、多语言排版和复杂地图编辑；不得把上述永久非目标重新列入 v0.3.0 计划。

## 5. 总体架构和边界

```text
用户自然语言
    |
    v
宿主智能体
  - 可联网查找公开资料
  - 负责风险提示和用户确认
  - 负责选择浏览器/控制台执行通道
    |
    v
结构化 map-brief（JSON 或 YAML）
    |
    +--> Azgaar 页面同页 JavaScript 命令
    |       - 生成或重新生成地图
    |       - 导出 .map / SVG / PNG
    |
    +--> 本地 Node 脚本
            - 解析输入
            - 测量自定义标签
            - 检测和调整碰撞
            - 写入 generation-record
            - 验证输出
```

Skill 本身不负责网页抓取或在线服务。现实国家模式所使用的 URL、标题、访问日期和摘要由宿主智能体提供，并由 Skill 约束其记录格式和风险边界。

## 6. 用户流程

### 6.1 原创模式

沿用 v0.1.0：

```text
自然语言需求
→ 生成 mode: original 的 map-brief
→ 进入目标 Azgaar Release 页面上下文
→ 执行已验证的生成命令
→ 导出 .map / SVG / PNG
→ 插入自定义标签
→ 测量、检查并处理自定义标签碰撞
→ 保存生成记录和验证结果
```

### 6.2 现实国家参考模式

```text
用户提供国家名称
→ 宿主智能体查找公开资料
→ 区分事实、推断和创作决定
→ 显示风险提示和免责声明
→ 用户确认继续
→ 生成 mode: country-reference 的 map-brief
→ 生成受其地理特征启发的奇幻地图
→ 导出、标注、碰撞处理和验证
→ 写入 generation-record.json
```

普通国家在生成前显示风险提示并请求用户确认。涉及敏感地区或争议叙事时，使用中性描述并加强确认。不得硬编码禁止国家或地区名单；风险处理通过提示、来源记录和“不精确边界、不声称 GIS、不表达政治立场”的约束完成。

## 7. `map-brief` 输入契约

### 7.1 共同字段

JSON 和 YAML 表达同一数据结构，至少支持：

```yaml
title: Wuxia World
mode: original
seed: optional-string-or-number
shape:
  orientation: north-south
  aspect_ratio: tall-and-narrow
terrain:
  north: mountains-and-icefields
  middle: hills-and-forests
  south: open-plains
  elevation_gain: steep
water:
  major_rivers:
    count: 2
    direction: north-to-south
  lakes: true
places:
  - name: Huashan Sect
    type: monastery
    region: western mountains
labels:
  language: zh-CN
notes: Original fantasy setting
```

### 7.2 `country-reference` 扩展字段

```yaml
title: Japan-inspired Fantasy Archipelago
mode: country-reference
reference_country: Japan
reference_summary:
  facts:
    - north-south island arc
    - mountainous interior
    - distinct regional climate bands
  inferences:
    - fantasy map uses a broken island chain rather than a real outline
sources:
  - url: https://example.invalid/source
    title: Public geography reference
    accessed_at: 2026-08-01
    facts:
      - north-south island arc
    notes: Public source supplied by the host agent
risk_notice_shown: true
user_acknowledged: true
data_disclaimer: Artistically inspired fantasy geography; not a GIS map.
```

`reference_summary.facts` 必须与 `inferences` 分开。来源 URL 和访问日期必须可追溯；示例中的 URL 仅为格式示意，真实案例必须使用实际来源。

### 7.3 标签样式字段

自定义标签支持以下字段，具体命名以最终 schema 为准：

- `font_family` 或 `font_path`；
- `font_size`；
- `font_weight`；
- `fill`；
- `stroke` 和 `stroke_width`；
- `shadow_color` 和 `shadow_offset`；
- `max_lines`；
- `line_height`；
- 中英文文本内容；
- 用户坐标或百分比坐标。

样式只作用于自定义标签，不覆盖 Azgaar 原生标签的样式。

## 8. 现实国家资料和风险政策

### 8.1 联网责任

- 宿主智能体可以联网查找公开资料；
- Skill 不实现网页抓取、搜索引擎接口或在线数据服务；
- Skill 不假定某个固定网站永远可访问；
- 生成记录必须保存实际使用的来源信息；
- 来源许可、访问限制和引用方式必须按具体来源核验，不使用未经核验的绝对白名单声明。

### 8.2 创作边界

现实国家名称只是参考输入。生成结果必须：

- 改变名称、边界形状或其他可识别细节；
- 将真实地理特征转化为奇幻世界设定；
- 不复制精确国界、军事设施或高精度 GIS 数据；
- 不声称是权威地理图；
- 不表达对现实政治边界的立场。

### 8.3 生成记录

`generation-record.json` 在 `country-reference` 模式下至少包含：

- `reference_country`；
- `sources[]`：URL、标题、访问日期；
- `facts[]`；
- `inferences[]`；
- `data_disclaimer`；
- `risk_notice_shown`；
- `user_acknowledged`；
- `not_gis: true`；
- `no_boundaries: true`。

不得把浏览器 Cookie、账号、Token、个人路径或其他隐私信息写入生成记录。

## 9. YAML 解析方案

### 9.1 约束

- 必须使用成熟第三方 YAML 库；
- 禁止手写 YAML 解析器；
- JSON 继续兼容；
- 至少支持对象、数组、标量、嵌套结构和注释；
- 解析错误要给出文件、行号或列号等可定位信息；
- 是否支持锚点、别名和自定义标签，应在兼容性实验后明确，不能悄悄宣称完整 YAML 支持。

### 9.2 候选库评估

首轮候选包括 `js-yaml` 和 `yaml`。技术方案不在兼容性实验前锁定最终库。

评估维度：

| 维度 | 需要确认的内容 |
| --- | --- |
| Node.js 兼容性 | 当前项目运行时和 Windows/Linux/macOS 的安装结果 |
| 模块方式 | ESM `import` 是否与现有脚本一致 |
| 解析能力 | 对象、数组、标量、嵌套、注释和错误输入 |
| 错误信息 | 是否能返回清晰的行号、列号和上下文 |
| 许可证 | 以实际包元数据和许可证文件为准 |
| 维护状态 | 以审核时可核验的仓库/npm 信息为准，不写死过时 Star 数 |
| 包体积和依赖 | 是否会给 Skill 带来不必要的安装负担 |

完成最小兼容性实验后，记录选择结果和版本锁定信息。解析器应集中在一个小模块中，避免业务代码直接依赖库的细节。

正式实现时不要假定 `js-yaml` 提供默认 ESM 导出。优先使用命名空间或命名导入，例如：

```js
import * as yaml from "js-yaml";

const brief = yaml.load(source);
```

### 9.3 本地兼容性实验结果

2026-08-01 已在 Windows `win32-x64` 上使用 Node.js `v18.19.0` 和 `v24.18.1` 对候选库进行隔离实验。实验覆盖对象、数组、嵌套结构、标量、`#` 注释、`|` 多行文本和非法输入错误定位。

结果：

- `js-yaml@5.2.3`：通过；
- `yaml@2.9.0`：通过；
- 两者都能返回可定位的解析错误；
- 100 个地点的 100 次解析循环中，`js-yaml` 在本次实验中更快；
- 选择 `js-yaml` 作为 v0.2.0 的 YAML 实现方案；
- 项目正式依赖和 lockfile 在实现阶段加入，加入后仍需重新运行回归测试。

实验使用合法的 YAML 块标量 `|`；不得把不存在的 `|||` 写成 YAML 语法示例。

## 10. 字体测量、碰撞检测与自动调整

### 10.1 字体库选择门槛

首轮候选包括：

- `opentype.js`；
- `fontkit`；
- HarfBuzz WASM（仅在复杂脚本支持确实需要时评估）。

不能仅凭 GitHub Stars、包体积或模型印象锁定库。最终选择必须通过本地实验确认：

1. 能加载至少一个 `.ttf` 或 `.otf` 字体；
2. 能测量中文、英文和中英混排文本；
3. 能获得文本宽度和高度或可靠包围盒；
4. 在项目支持的 Node.js 版本下可运行；
5. 不需要未声明的 native 构建步骤；
6. 许可证和分发方式可记录；
7. 字体不可用时能进入估算回退。

`opentype.js` 在上述实验完成前只能作为候选；实验完成后，v0.2.0 采用它作为当前字体测量实现方案。

### 10.1.1 本地兼容性实验结果

2026-08-01 已在 Windows `win32-x64`、Node.js `v18.19.0` 和 `v24.18.1` 下，用本机 Noto Sans SC OTF 字体完成中文、英文、中英混排、粗体和多行文本实验。

结果：

- `opentype.js@2.0.0`：加载字体并完成宽度、高度和包围盒测量；
- `fontkit@2.0.4`：加载字体并完成同类测量；
- 两个库对本次测试文本给出的 advance width 和包围盒尺寸一致；
- `fontkit` 的坐标结果需要在实现中统一字体坐标系的 Y 轴方向；
- 当前 Skill 只要求中文、英文和中英混排，不要求复杂脚本 shaping；
- 选择 `opentype.js` 作为 v0.2.0 的字体测量实现方案；
- HarfBuzz WASM 暂不引入，只有在未来支持复杂文字排版时再单独评估。

项目正式依赖和 lockfile 在实现阶段加入，加入后必须重新执行字体专项测试和 v0.1.0 回归测试。

### 10.2 测量接口

实现应隐藏具体字体库，提供稳定的内部接口，例如：

```text
measureLabel(text, style, fontSource)
→ {width, height, ascent, descent, measurement: "measured" | "estimated"}
```

字体库导入也应通过独立测量模块封装，不让其他业务代码直接依赖库的导出形态。

测量结果必须记录使用的字体来源、字号、行高和测量方法。字体不可用时，估算结果必须明确标记为 `measurement: estimated`，不能伪装成精确结果。

### 10.3 碰撞检测

- 只检测自定义标签；
- 使用测量后的包围盒进行 AABB 碰撞判断；
- 不修改 `labels`、`states`、`burgLabels` 等 Azgaar 原生分组；
- 不覆盖用户原始坐标；调整前保留原始位置；
- 对候选位置按固定顺序尝试：上、下、左、右、左上、右上、左下、右下；
- 每次移动使用保守偏移，不超过配置的最大调整半径；
- 候选位置仍与其他自定义标签或地图边界冲突时继续尝试；
- 所有候选位置都失败时保留标签，并在冲突报告中列为 unresolved。

### 10.4 SVG 插入规则

沿用 v0.1.0 的安全边界：

- 优先追加到真实 SVG 的 `#labels` 内部；
- 如果不存在，使用已验证的独立 `customLabels` 分组；
- 插入前读取真实 `width`、`height` 和可选 `viewBox`；
- 不根据假设覆盖原生文本；
- 在输出中保留坐标系统元数据，便于调试。

## 11. 计划新增和修改的文件

### 11.1 计划新增

- `skill/fantasy-map-generator-skill/references/country-reference-policy.md`：来源、风险提示、事实/推断和免责声明规则；
- `skill/fantasy-map-generator-skill/references/font-measurement-guide.md`：字体库评估、字体许可、测量和估算回退；
- `skill/fantasy-map-generator-skill/references/yaml-input-guide.md`：YAML 输入边界和错误处理；
- `skill/fantasy-map-generator-skill/scripts/map-brief-parser.mjs`：JSON/YAML 统一解析和基础 schema 校验；
- `skill/fantasy-map-generator-skill/tests/test-yaml-support.mjs`：YAML 解析测试；
- `skill/fantasy-map-generator-skill/tests/test-font-measurements.mjs`：字体测量测试；
- `skill/fantasy-map-generator-skill/tests/test-collision-detection.mjs`：碰撞与自动调整测试；
- `skill/fantasy-map-generator-skill/examples/japan-reference/`：日本参考案例及其来源记录。

这些文件在实现前不存在时，不得把它们写成“当前已经通过的测试”。

### 11.2 计划修改

- `skill/fantasy-map-generator-skill/SKILL.md`：加入 v0.2.0 模式、YAML、风险提示和碰撞处理入口；
- `skill/fantasy-map-generator-skill/references/map-brief-schema.md`：加入现实国家、来源、风险和样式字段；
- `skill/fantasy-map-generator-skill/scripts/add-svg-labels.mjs`：接入测量、样式和自定义标签碰撞处理；
- `skill/fantasy-map-generator-skill/scripts/validate-output.mjs`：检查新增记录字段和碰撞报告；
- `skill/fantasy-map-generator-skill/tests/test-scripts.mjs`：保留并扩展 v0.1.0 回归断言；
- `README.md`、`README.zh-CN.md`：同步 v0.2.0 功能、限制和上游致谢；
- `CONTRIBUTING.md`：统一使用 `vX.Y.Z` Tag，并说明 v0.2.0 分支规则。

## 12. 实施顺序

### 阶段 A：文档和契约

1. 定稿 `map-brief` JSON/YAML schema；
2. 定稿 `generation-record.json` 字段；
3. 编写现实国家参考政策和风险提示模板；
4. 编写字体测量和 YAML 库兼容性实验说明。

### 阶段 B：依赖和基础模块

1. ✅ 已将选定的 `js-yaml` 和 `opentype.js` 加入 `feat/v0.2.0-foundation` 的项目依赖；
2. 记录实际安装版本、许可证和依赖树；
3. 为依赖增加许可证记录和安装说明；
4. 保持现有 v0.1.0 脚本可独立运行。

### 阶段 C：标签处理

1. 抽取文本测量接口；
2. 增加完整样式的 SVG 输出；
3. 实现自定义标签包围盒计算；
4. 实现碰撞检测、八方向保守调整和 unresolved 报告；
5. 验证原生标签未被修改。

### 阶段 D：现实国家参考

1. 实现 `country-reference` 输入校验；
2. 实现来源、事实、推断和风险字段记录；
3. 使用日本完成第一个案例；
4. 完成生成、导出、标注、碰撞处理和视觉检查。

### 阶段 E：回归和发布准备

1. 重新运行全部 v0.1.0 测试；
2. 运行 YAML、字体和碰撞专项测试；
3. 完成日本案例和至少一个原创案例的端到端验证；
4. 更新中英文 README 和参考文档；
5. 由项目所有者决定是否创建 `v0.2.0` Tag 和 Release。

## 13. 测试和验收标准

### 13.1 当前已有回归测试

在 `skill/fantasy-map-generator-skill` 目录执行：

```powershell
node --check scripts/add-svg-labels.mjs
node --check scripts/validate-output.mjs
node --check scripts/map-brief-parser.mjs
node --check tests/test-yaml-support.mjs
node tests/test-scripts.mjs
node tests/test-yaml-support.mjs
```

这些命令必须在 v0.2.0 开发全过程中保持通过。

### 13.2 v0.2.0 新增测试

`test-yaml-support.mjs` 已创建并通过；字体测量和碰撞检测专项测试仍在后续实现阶段新增。已创建的测试必须通过后才能记录为 v0.2.0 验收证据：

```powershell
node tests/test-yaml-support.mjs
node tests/test-font-measurements.mjs
node tests/test-collision-detection.mjs
```

测试至少覆盖：

- JSON 与 YAML 等价输入；
- 嵌套对象、数组、标量和注释；
- 非法 YAML 的可定位错误；
- 中文、英文和中英混排的测量；
- 字体可用和字体不可用两种路径；
- 八个候选调整方向；
- 无法解决时的 `unresolved` 报告；
- 原生 Azgaar 标签保持不变；
- 描边、阴影、多行和行高输出；
- `generation-record.json` 字段完整。

### 13.3 真实页面端到端验证

端到端验证必须继续使用 `.runtime/azgaar-v1.124` 中已经验证的真实 Release 页面和同页 JavaScript 上下文。不得用不存在的 `generateMap()`、`detectCollisions()` 等伪 API 代替真实流程。

至少完成：

1. `wuxia-world` 回归案例；
2. `contrast-map` 回归案例；
3. 日本现实国家参考案例；
4. JSON 输入案例；
5. YAML 输入案例；
6. 中文、英文和混合标签案例；
7. 自动碰撞调整案例；
8. 无法调整时的冲突报告案例。

每个案例保存：`map-brief`、`generation-record.json`、`.map`、SVG、PNG、验证输出和必要截图。

### 13.4 通过条件

只有同时满足以下条件，才可称为 v0.2.0 实现完成：

- v0.1.0 回归测试通过；
- YAML 和 JSON 均可用；
- 日本案例完整生成并有风险确认和来源记录；
- 字体库经过本地兼容性验证并记录最终选择；
- 字体缺失时能明确进入估算模式；
- 自定义标签碰撞可检测、可保守调整或输出 unresolved 报告；
- 原生 Azgaar 标签未被修改；
- 完整标签样式在 SVG 中可复现；
- Skill 静态校验通过；
- README、中文指南和参考文档同步；
- 没有把 CLI、MCP、REST API、批量、托管或多人协作偷偷加入交付范围。

## 14. Git 分支和版本规则

### 14.1 分支

从干净的 `main` 创建 v0.2.0 功能分支，建议按主题拆分：

```text
feat/country-reference
feat/yaml-brief
feat/svg-collision
feat/font-measurement
docs/v0.2.0-design
```

一个分支只处理一个主题；主开发者负责合并，其他模型只提供独立审核或测试建议，避免同时修改同一文件。

### 14.2 Tag 和 Release

- 使用 `v0.2.0`，不使用 `skill-v0.2.0`；
- Release 标题可使用 `Fantasy Map Generator Skill v0.2.0`；
- Release notes 必须记录适用的 Azgaar Release、commit、验证日期、测试结果和已知限制；
- 不在技术方案中写死发布日期；
- 创建 Tag、推送和发布 GitHub Release 必须经过项目所有者明确授权。

## 15. 风险和应对

| 风险 | 应对 |
| --- | --- |
| YAML 库在不同平台行为不同 | 在目标 Node.js 版本和 Windows/Linux/macOS 上运行最小兼容性测试 |
| 字体库对中文或复杂字形支持不足 | 先做中文、英文和混排实测；必要时保留估算回退 |
| 字体文件无法分发 | 不捆绑受限系统字体；记录字体来源和许可证；允许用户提供字体路径 |
| 标签调整后仍然重叠 | 保留原始位置、输出 unresolved 报告，不无限移动标签 |
| 现实资料来源失效或许可证不清 | 保存来源元数据，按具体来源核验，不作绝对许可承诺 |
| 现实国家输入引发误解 | 生成前显示风险提示，使用中性描述，并写入 `not_gis`、`no_boundaries` |
| Azgaar Release 变化 | 锁定 Release 和 commit，升级走独立分支并重新做页面验证 |
| v0.2.0 破坏 v0.1.0 | 保留回归测试，新增能力默认不改变 `mode: original` 行为 |

## 16. 交付物清单

实现完成时应包含：

- 更新后的 `SKILL.md`；
- `skill/fantasy-map-generator-skill/package.json` 和 `package-lock.json`；
- 更新后的 `map-brief-schema.md`；
- `country-reference-policy.md`；
- `font-measurement-guide.md`；
- `yaml-input-guide.md`；
- YAML、字体、碰撞专项测试；
- 更新后的 SVG 标签和输出检查脚本；
- 日本现实国家参考案例；
- v0.1.0 回归案例；
- 中英文 README 和中文指南；
- 测试结果、版本基线和生成记录；
- 不包含凭据、个人隐私、浏览器配置或 Azgaar 源码。

本文件只定义 v0.2.0 的实现边界和验收方法。实际依赖版本、最终文件接口和碰撞参数，必须以实现阶段的本地测试结果为准，不能用未经验证的假设替代。
