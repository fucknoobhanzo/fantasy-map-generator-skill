# Fantasy Map Generator Skill 技术方案

> 状态：v0.1.0 历史基线，已完成
> 日期：2026-08-01  
> 项目：`fantasy-map-generator-skill`

## 版本导航

- 本文件：v0.1.0 基线方案与历史验证记录；
- [v0.2.0 独立技术方案](technical-design-v0.2.0.md)：现实国家参考、YAML/JSON、标签碰撞处理和字体测量的实施方案。
- [v0.3.0 需求基线](requirements-v0.3.0.md)：已有地图的受控编辑需求和发布范围；
- [v0.3.0 技术方案](technical-design-v0.3.0.md)：Keep、Erase、生物群系/Relief Icons、地点/标签编辑和 Risk 边界；
- [v0.4.0 Risk 方案](technical-design-v0.4.0-risk.md)：等待上游修复后的 Risk 稳定实现方案。

v0.2.0 和 v0.3.0 的新增功能分别以独立方案为准；本文件中的 v0.1.0 流程、测试结果和 Release 记录保持不变。

## 1. 目标

构建一个可复用的 Azgaar Fantasy Map Generator Skill。`v0.1.0` 先让智能体能够处理原创世界设定，在 Azgaar 网页的 JavaScript 环境中执行已验证的命令，生成、检查并导出奇幻地图；`v0.2.0` 再增加现实国家参考模式。

Skill 的目标用户是具备以下任一能力的智能体：

- 可在浏览器开发者工具控制台执行 JavaScript；
- 可通过浏览器控制工具在页面上下文执行 JavaScript；
- 可由用户手动协助把 Skill 提供的 JavaScript 粘贴到页面中执行。

Skill 不绑定 Playwright、Chrome DevTools Protocol、Selenium 或任何单一自动化框架。它提供的是“在 Azgaar 页面中该执行什么”的知识，而不是“必须用什么工具点击网页”。

## 2. 已确认的决策

| 项目 | 决策 |
| --- | --- |
| 上游版本 | 使用 Azgaar 当前正式 Release，不使用开发分支；记录 Release 标签、commit 与验证日期 |
| 上游源码 | 使用独立的 Azgaar checkout 仅作参考与运行环境，不修改、不向本项目复制 Azgaar 源码 |
| 第一版定位 | `v0.1.0` 先稳定原创世界地图流程；不为某一本小说或某个特定地图特调 |
| 示例主题 | 使用通用 `wuxia-world`，不以“清衍大陆”为公开默认示例 |
| 输入方式 | 用户用自然语言描述；智能体自动生成并保存结构化 `map-brief` |
| 现实国家模式 | 作为 `v0.2.0` 扩展；研究公开资料并提炼地理特征，生成受其启发的奇幻地图；不精确复刻真实国界或 GIS 地图 |
| 输出 | `.map`、SVG、PNG；JSON 仅按调试或数据分析需要保留 |
| 脚本 | 提供 SVG 地名叠加与结果检查脚本；不交付浏览器自动化脚本 |
| 文档语言 | 英文 `SKILL.md` 为正式操作说明；提供中文使用指南 |
| 发布 | 准备 GitHub 发布材料；未经项目所有者明确确认，不推送、不公开发布 |

## 3. 非目标

第一版明确不做以下工作：

- 修改、fork 或重新发布 Azgaar 源码；
- 将 Azgaar 封装成 CLI、REST API 或 MCP Server；
- 承诺控制 Azgaar 中每一个国家、宗教、城市、道路等高级对象；
- 以 GIS 精度还原真实国家的边界、地形或城市数据；
- 在 `v0.1.0` 中实现现实国家资料研究和参考地图流程；
- 依赖某一个浏览器自动化插件；
- 自动替用户决定文学审美或世界观中的关键创作选择。

## 4. 交付结构

本仓库是发布项目，Skill 本体位于独立子目录。这样仓库可以保留面向人类的发布材料，而 Skill 目录本身保持简洁、可安装。

```text
fantasy-map-generator-skill/
├─ README.md
├─ LICENSE
├─ docs/
│  └─ technical-design.md
├─ skill/
│  └─ fantasy-map-generator-skill/
│     ├─ SKILL.md
│     ├─ agents/
│     │  └─ openai.yaml
│     ├─ references/
│     │  ├─ zh-CN-guide.md
│     │  ├─ release-baseline.md
│     │  ├─ js-command-catalog.md
│     │  ├─ file-size-baseline.md
│     │  ├─ svg-structure-baseline.md
│     │  ├─ map-brief-schema.md
│     │  └─ country-reference.md      (v0.2.0)
│     ├─ scripts/
│     │  ├─ add-svg-labels.mjs
│     │  └─ validate-output.mjs
│     └─ assets/
│        └─ map-brief.template.yaml
├─ examples/
│  ├─ wuxia-world/
│  ├─ contrast-map/
│  └─ country-reference/              (v0.2.0)
└─ tests/
   └─ fixtures/
```

`SKILL.md` 只保留触发条件、主流程、关键判断和对参考资料的索引。细节命令、数据格式和中文说明放入 `references/`，避免每次使用时加载过多上下文。

## 5. 输入与输出契约

### 5.1 输入：自然语言到 `map-brief`

用户不需要手写 YAML 或 JSON。例如，用户可以说：

> 北部冰原和高山，中部多丘陵与宗门，南部是王朝农耕平原，两条河从北向南，整体南北狭长。

智能体应将其转化为 `map-brief`，并与成图一起保存。最小字段包括：

```yaml
title: Wuxia World
mode: original # 或 country-reference
seed: optional
shape:
  orientation: north-south
  aspect: tall-and-narrow
terrain:
  north: mountains-and-icefields
  middle: hills
  south: open-plains
water:
  major_rivers:
    count: 2
    direction: north-to-south
places: []
labels:
  language: zh-CN
```

如果关键条件不足以生成地图，Skill 应只询问会实质影响地图结果的问题，例如“大陆还是群岛”“希望偏温带还是偏寒带”。

### 5.2 现实国家参考模式（v0.2.0）

现实国家参考模式不属于 `v0.1.0` 的可验收功能。第一版只在 `map-brief` 中预留 `country-reference` 枚举值和必要的扩展位置，不执行自动资料研究，也不要求完成现实国家案例。

在 `v0.2.0` 中再实现以下流程：

现实国家名称不是对真实地图的复制请求，而是地理特征的资料输入。流程为：

```text
国家名
→ 查找可公开引用的资料
→ 提炼海岸走向、纬度、气候、山脉、河流、聚落特征
→ 保存来源与不确定项
→ 形成 map-brief
→ 生成具有相似特征的奇幻地图
```

`map-brief` 应保存资料 URL、访问日期、提炼出的事实和不确定项。生成结果应避免暗示自己是权威地理图或精确边界图。

### 5.3 输出

每次成功生成至少保留：

| 文件 | 用途 |
| --- | --- |
| `*.map` | Azgaar 原始工程文件，可重新打开继续编辑 |
| `*.svg` | 可编辑的矢量成图，地名标注以此为主 |
| `*.png` | 方便查看、分享、用于小说或文档的成图 |
| `map-brief.yaml` | 这张地图的结构化需求记录 |
| `generation-record.*` | 版本、seed、关键命令、检查结果与资料来源 |

Azgaar 也可导出 JPEG、PNG 切片 ZIP 和多种 JSON 数据。它们不作为第一版的每图必交付物，但可在调试、超大图或外部数据处理时使用。

## 6. Azgaar 版本与命令发现策略

### 6.1 版本基线

实施开始时执行以下步骤：

1. 确认 Azgaar 的最新正式 Release；
2. 获取 Release tag、commit SHA、发布日期和本地启动命令；
3. 在 `release-baseline.md` 中记录这些信息；
4. 后续所有命令验证只针对该版本；
5. 将来升级时通过单独分支重新验证，而不是静默替换版本。

#### 6.1.1 Release 定位与启动记录

验证使用的是“正式 Release 源码的固定 checkout”，而不是当前开发分支的任意状态。开始验证前应记录：

1. `git describe --tags --abbrev=0` 得到的 Release tag；
2. `git rev-parse HEAD` 得到的 commit SHA；
3. `git status --short` 是否干净；
4. `VERSION` 常量的实际源码位置和内容（不能假定固定文件路径）；
5. `npm run dev` 的启动命令和实际监听地址。

如果使用 `npm run dev`，必须先确保本地 checkout 已切换到目标 Release；开发服务器只是运行该 checkout，不等于自动运行官方预构建包。若 Release 是预构建 ZIP，则记录 ZIP 版本和来源，不与开发 checkout 混用。

### 6.2 命令发现原则

不根据旧博客、猜测或函数名称直接编写 API 手册。每个命令都需要两类证据：

1. **源码证据**：说明函数、全局对象或导出服务在哪个源码文件中定义、如何暴露；
2. **页面证据**：在实际运行中的 Azgaar 页面执行后，确认它产生预期效果。

待验证的命令族包括：

- 当前版本、seed 和地图状态检查；
- 新地图与高度图/地形生成；
- 气候、生物群系、河流等自然地理生成或重建；
- 已生成地图的截图和视觉检查；
- `.map`、SVG、PNG 和 JSON 的保存/导出；
- 读取必要状态以生成 `generation-record`。

命令手册对每个条目应写明前置状态、完整命令、参数、预期结果、验证方法、失败表现和版本适用范围。

### 6.3 页面运行时验证

候选入口必须在真实浏览器页面上下文中验证。Node 终端没有 Azgaar 页面，也没有页面的 `window`，不能用 `node -e` 检查 `window.pack` 或执行页面命令。

每个候选命令至少记录：

1. 页面启动方式和目标 Release；
2. `typeof window.<name>` 的运行时结果；
3. 执行前后的状态变化或 DOM/下载副作用；
4. 成功判据、失败表现和是否需要用户手动操作。

`window.pack`、`window.grid`、`window.exportToJson` 等只能作为候选检查项，不能在未验证前写成正式 API。F12 控制台和其他浏览器页面执行通道都必须使用同一个页面上下文；如果入口不存在，换执行通道不会自动解决问题，应继续寻找实际入口或记录为 UI 手动流程。

## 7. 主工作流

```text
读取用户需求
→ 生成或补全 map-brief
→ 检查 Azgaar Release
→ 启动本地 Azgaar 并进入页面上下文
→ 设置 seed 与生成参数
→ 调用已验证的页面 JS 生成地图
→ 截图检查形状、地形、水系和可读性
→ 必要时调整参数并重新生成
→ 导出 .map / SVG / PNG
→ 使用脚本叠加地点与地名
→ 使用检查脚本验证交付物
→ 保存生成记录
```

导出步骤需要有结果分支：如果 `.map`、SVG 或 PNG 未能自动得到文件，记录具体原因，并回退到“用户手动保存后继续检查”的流程；不能假定浏览器下载目录或文件选择行为在所有环境中一致。

浏览器控制方式是可替换的。F12 控制台、Playwright 的 `page.evaluate`、Chrome DevTools Protocol 等只是把同一段页面 JavaScript 送进 Azgaar 的不同通道；它们不是 Skill 的核心知识，也不是交付依赖。

## 8. 辅助脚本与测试策略

### 8.0 SVG 坐标系统验证原则

`add-svg-labels.mjs` 的坐标格式必须以真实导出 SVG 的 `width`、`height`、可选 `viewBox` 和标签分组结构为依据，不能先假定坐标一定是百分比或像素。

第一版可以选择百分比坐标作为对外输入格式，但实现前必须验证：

- 百分比到 SVG 用户坐标的转换公式；
- 根 SVG 的 `viewBox` 是否存在；若不存在，则使用根元素 `width`/`height` 作为用户坐标范围；
- 自定义标签应插入的独立分组；
- Azgaar 原生标签的实际分组和命名模式。

如果导出结构不稳定，优先采用“独立 `customLabels` 分组 + 基于根 SVG 用户坐标的最小插入”，不覆盖 Azgaar 原生标签，也不实现自动碰撞检测。

### 8.1 `add-svg-labels.mjs`

职责：读取地点和标签清单，向 Azgaar 导出的 SVG 添加中文或英文地名、区域名和其他文字标注。

要求：

- 不依赖浏览器或 Azgaar 页面；
- 保留原 SVG 的有效性和已有图层；
- 支持中文文本、可配置位置与基础样式；坐标格式以 8.0 的实测结果为准；
- 对重复标签、缺少坐标和重名给出清晰错误。

### 8.2 `validate-output.mjs`

职责：检查一次生成是否交付完整。

至少检查：

- `.map`、SVG、PNG、`map-brief` 是否存在且非空；
- SVG 是否可解析；
- 指定标签是否出现在 SVG 中；
- 生成记录的 Azgaar 版本和文件清单是否完整。

检查结果分为三类：

- **通过**：必需文件存在、SVG 可解析、必需标签和版本记录齐全，返回 exit code 0；
- **警告**：可选字段缺失或标签数量异常，但不影响文件完整性，返回 exit code 0 并输出警告；
- **失败**：必需文件不存在、为空、无法解析或版本记录缺失，返回非零 exit code，并指出应先完成哪一步。

文件路径由调用者明确传入或由生成记录提供，脚本不假定浏览器的默认 Downloads 目录。

文件大小只能作为启发式信号，不能作为唯一有效性判据。`.map` 和 PNG 的典型大小、异常下限应在真实案例实验中收集，并记录到 `references/file-size-baseline.md`；SVG 主要依据 XML 解析和必要元素检查，不使用固定大小阈值。

### 8.3 三层验证

| 类型 | 目标 | 方法 |
| --- | --- | --- |
| 脚本测试 | 证明标注和检查脚本稳定 | 使用固定 SVG 和标签 fixture 自动运行 |
| 页面集成验证 | 证明命令在真实 Azgaar Release 中可用 | 在真实页面执行、记录结果与截图 |
| 视觉检查 | 判断海岸、河流、地形、标签是否自然且可读 | 截图后由人或智能体检查 |

浏览器自动化不作为发布内容。开发期间若使用浏览器工具来重复验证命令，也只是一种内部执行手段。

### 8.4 文件导出行为研究

`.map`、SVG、PNG 的触发方式和下载行为必须在目标 Release 中实测后记录。每个导出命令至少记录：

- 是直接调用页面函数、触发 UI，还是需要用户手动操作；
- 是否自动下载或弹出保存/权限提示；
- 文件命名规则；
- 调用者如何把实际输出路径提供给 `validate-output.mjs`；
- 自动下载不可用时的用户协助步骤。

不得假定 Windows、macOS 或不同浏览器的 Downloads 路径一致，也不得把未经验证的 `canvas.toDataURL` 或 Blob 捕获方案写成默认回退实现。

#### 手动保存场景

如果导出触发文件保存对话框或无法自动确定路径，记录为需要用户协助：

1. 在 `generation-record.json` 中记录 `manual_export: true` 和期望的文件名模式；
2. 用户手动保存后，将实际路径作为命令行参数或环境变量传给 `validate-output.mjs`；
3. 检查脚本只验证调用者明确提供的路径，不猜测浏览器下载目录。

## 9. 示例与验收

`v0.1.0` 至少验证两个差异显著的原创案例：

| 案例 | 用途 |
| --- | --- |
| `wuxia-world` | 验证山门、王朝平原、江湖城镇、边境荒原、河流和中文地名 |
| `contrast-map` | 例如群岛或沙漠，防止 Skill 只适用于武侠大陆 |
`v0.2.0` 再增加一个 `country-reference` 案例，验证从现实国家公开资料提炼特征并转为奇幻地图的流程。

`v0.1.0` 完成标准：

- 两个原创案例均有完整 `map-brief`、版本和生成记录；
- 两个案例都产出可打开的 `.map`、SVG 和 PNG；
- SVG 标签脚本和结果检查脚本有自动化 fixture 测试；
- SVG 标签脚本完成基础叠加功能；标签碰撞检测需求已调研，并列入 `v0.2.0` 规划；
- 命令手册中使用的关键命令均有源码与页面实测证据；
- 同一份 Skill 可面对新的合理地图需求，而不只适用于一个案例；
- 使用陌生需求进行一次盲测，记录并修复流程中的歧义。

`v0.2.0` 的新增完成标准：

- 现实国家参考资料有公开来源 URL、访问日期和事实/推断区分；
- `country-reference` 模式可从资料摘要生成 `map-brief`；
- 至少一个现实国家参考案例完成生成、导出和视觉检查；
- 结果明确标注为受现实国家特征启发的奇幻地图，而不是精确地理复刻。

## 10. 协作与审查策略

一个主开发者承担唯一的交付责任，其他参与者只提供独立审查、测试输入或建议；禁止多个参与者同时修改同一份 Skill 或脚本。

审查结论发生冲突时，以目标 Release 的真实页面执行结果和可复现的测试证据为准。静态源码判断必须通过运行时验证或明确记录为待验证假设；事实性资料必须核验公开来源。

现实国家资料研究和来源核验工作推迟到 `v0.2.0`，避免干扰第一版的核心可行性验证。

### 10.1 主开发者交接规范

主开发者切换时，先完成本地 commit，再交接以下信息：

- 当前分支、最新 commit SHA 和未提交文件；
- 已验证通过的命令、待验证命令及失败原因；
- 当前 Release、启动方式和已知环境问题；
- 已完成的 `map-brief`、案例文件和测试结果；
- 下一步建议、未合并分支和冲突说明。

接手者必须先阅读交接记录，并复现至少一个已有验证实验后再继续。推送远程仓库不是交接的必要条件，只有在远程仓库已配置且获得授权时才执行 push。

## 11. Git 与发布流程

本项目使用自己的 Git 历史；上游 Azgaar checkout 始终保持在项目范围之外，不对其提交任何改动。

建议分支：

```text
main
feat/release-baseline
feat/js-command-catalog
feat/map-brief
feat/svg-labels
feat/output-validation
docs/examples
chore/update-azgaar-<release>
```

规则：

- `main` 始终保持可发布；
- 一个分支只处理一个主题；
- 完成验证后才合并；
- 上游 Release 升级必须走独立分支；
- 只有正式发布时才创建版本标签，例如 `v0.1.0`；
- 每个正式版本记录对应的 Azgaar Release tag、commit、验证日期和已验证命令范围。

GitHub 发布材料包括 MIT `LICENSE`、README、Azgaar MIT 项目的致谢与链接、已验证的上游版本、示例和本项目的版本说明。发布前不得包含 Azgaar 源码。

## 12. 风险与应对

| 风险 | 应对 |
| --- | --- |
| Azgaar 内部 API 随 Release 变化 | 锁定版本、记录 commit、升级时独立复验 |
| 源码函数未暴露到页面上下文 | 同时查源码和实际页面；未实测不写入正式手册 |
| 地图视觉质量无法自动量化 | 保留截图检查与迭代环节 |
| 需求太抽象 | 将缺失的关键创作选择转为少量澄清问题 |
| 现实国家资料不准确或受限 | 使用公开可引用资料、记录来源、不承诺精确复刻 |
| 双语文档漂移 | 英文 `SKILL.md` 为规范来源；中文指南解释概念，不逐行复制命令 |
| 审查或测试结论互相矛盾 | 只有主开发者可改文件；以真实页面结果裁决 |

## 13. 实施里程碑

### v0.1.0：通用原创地图 Skill

1. 初始化本项目 Git 仓库，建立基础目录和 Release 基线记录；
2. 启动指定 Azgaar Release，完成候选命令的源码定位与页面验证；
3. 编写命令手册、`map-brief` 格式和英文 `SKILL.md`；
4. 实现 SVG 标注与结果检查脚本，并建立 fixture 测试；
5. 完成 `wuxia-world` 和对比地图两个案例；
6. 完成独立盲测与发布前审查，修复发现的问题；
7. 整理 README、许可证、版本说明和 `v0.1.0` GitHub Release 草稿；
8. 由项目所有者决定是否推送和公开发布。

### v0.2.0：现实国家参考扩展

1. 完善 `country-reference` 的资料来源、事实提取和合规说明；
2. 实现从现实国家资料摘要到 `map-brief` 的转换流程；
3. 完成至少一个现实国家参考案例；
4. 增加来源记录、访问日期和事实/推断检查；
5. 重新执行输出、视觉和通用性验证；
6. 整理 `v0.2.0` 的兼容性说明和发布材料。

## 14. 第一阶段最小验证实验

开始编写正式命令手册前，必须完成以下实验：

### 实验 1：Release 与页面运行时确认

- 将 Azgaar 本地 checkout 固定到目标正式 Release；
- 启动该 checkout 的开发服务器并记录地址；
- 在浏览器控制台检查候选对象，例如 `typeof window.pack`、`typeof window.grid`；
- 记录 `pack`、`grid` 是否已初始化，以及版本信息是否匹配。

这些检查必须在浏览器页面上下文中执行。Node 终端只能检查源码或文件，不能代替页面运行时检查。

### 实验 2：最小生成入口

- 从目标 Release 的源码定位一个候选生成入口；
- 在页面控制台执行该候选命令，不使用未经源码证实的函数名；
- 记录执行前后高度图、SVG 或地图状态的变化；
- 若不存在可直接调用入口，记录为 UI 手动流程或重新评估可控范围。

### 实验 3：导出行为

分别验证 `.map`、SVG、PNG 的触发方式、下载行为、命名和用户干预要求。不能假定浏览器下载目录固定，也不能把某个 Blob 或 Canvas 方案当作未经验证的默认替代方案。

### 实验 4：SVG 结构与坐标

导出一张实际 SVG，确认根元素的 `width`、`height`、可选 `viewBox`、原生标签分组和坐标系统，再决定 `add-svg-labels.mjs` 的输入格式和插入位置。v1.124 的实测结果见 `skill/fantasy-map-generator-skill/references/svg-structure-baseline.md`：根元素有 `width`/`height` 但没有 `viewBox`，因此 v0.1.0 使用根 SVG 用户坐标。

### 实验 5：原创案例端到端验证

使用一个最小 `mode: original` 的 `map-brief`，完成生成、截图检查、`.map`/SVG/PNG 导出、地名叠加和输出检查。该实验通过后，才开始制作 `wuxia-world` 和对比地图的完整案例。

## 14.1 第一阶段源码探索结果（2026-08-01）

已在独立 worktree `.runtime/azgaar-v1.124` 中完成 Release、页面运行时和核心导出验证。原始 Azgaar 开发 checkout 未被修改。

- Release 基线：`v1.124` / `15853d2ab92aa1f3caf7ee65bfd6d9f90bdce18e`，应用版本 `1.125.0`。
- 页面地址：`http://127.0.0.1:5173/Fantasy-Map-Generator/`。
- 真实页面上下文中存在 `window.pack`、`window.grid`、`window.mapId`、`window.exportToJson`、`window.exportToSvg`、`window.exportToPng`、`window.saveMap`。
- `regenerateMap("...")` 可在页面词法作用域中调用；它不是 `window` 属性。调用后观察到 `map:generated` 事件、seed 和 `mapId` 均发生变化。
- 已验证 `exportToJson("Minimal")`、`exportToSvg()`、`exportToPng()` 和 `saveMap("machine")` 均能生成相应 Blob 和下载链接。
- 只读 Playwright 页面评估运行在隔离 realm，不能用来判断 Azgaar 页面全局变量；正式命令手册必须明确“同页上下文”要求。

详细命令证据见 `skill/fantasy-map-generator-skill/references/js-command-catalog.md`，导出大小仅作为启发式基线见 `skill/fantasy-map-generator-skill/references/file-size-baseline.md`。
