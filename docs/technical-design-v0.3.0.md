# Fantasy Map Generator Skill v0.3.0 技术方案

> 状态：Implemented release baseline；M1、M2 已完成，M3 Keep 的 `adjust_height`、Align/flatten、Smooth 日本真实案例和 Erase 正式闭环已通过；Risk 为 `reported_upstream / waiting_for_maintainer`
> 版本：`v0.3.0`  
> 项目：`fantasy-map-generator-skill`  
> 需求基线：[`requirements-v0.3.0.md`](requirements-v0.3.0.md)  
> Azgaar 基线：Release `v1.124`，commit `15853d2ab92aa1f3caf7ee65bfd6d9f90bdce18e`
> 页面应用版本：`1.125.0`（属于上述 Release checkout，不是另一个 Release 标签）
> 公开案例：[`examples/japan-edit/`](../skill/fantasy-map-generator-skill/examples/japan-edit/)、[`examples/wuxia-edit/`](../skill/fantasy-map-generator-skill/examples/wuxia-edit/)

## 1. 文档定位

本文件描述已发布的 v0.3.0 高级地图编辑方案与验收边界。v0.1.0 和 v0.2.0 的生成、现实国家参考、双语 SVG、字体测量和标签碰撞能力继续有效；v0.3.0 增加“基于已有 `.map` 进行受控局部编辑”的能力。

本方案不假设 Azgaar 已暴露稳定编辑 API。所有页面编辑入口必须满足：

1. 能在锁定的 Release 源码中定位；
2. 能在真实 Release 页面中调用或通过 UI 闭环完成；
3. 能保存、重新加载和导出；
4. 能记录副作用和失败回滚方式。

## 2. 已确认范围

v0.3.0 首版实现三个编辑族；Heightmap 的稳定模式为 `Keep` 和 `Erase`，`Risk` 仅保留 schema、失败检测和回滚契约，稳定执行转入 v0.4.0：

1. 地形/高度图编辑：每次稳定操作显式选择 `Keep` 或 `Erase`；`Risk` 的计划格式和负向校验继续保留；
2. 陆地生物群系编辑与原生 Relief Icons 重绘；
3. 地点语义与标签视觉编辑。

高度图模式属于 terrain 编辑族内部的派生数据策略，不作为顶层模块。v0.3.0 稳定执行只覆盖 `Keep` 和 `Erase`；`Risk` 的策略、负向校验和回滚契约保留到 v0.4.0。`Keep` 只表示“以保留为目标”，实际是否保岸和保留派生数据必须由 filter 约束和 before/after 快照证明。

首版不承诺：

- 自由绘制或无界重塑海岸线；
- 直接编辑河流和湖泊；
- 直接给水域分配陆地 biome 或把装饰性 SVG 图标当作语义编辑；
- 调整国家、文化或区域范围；
- 多步撤销/重做；
- 复杂文字 shaping、旋转文字和曲线文字；
- 一次编辑多张地图。

CLI、MCP、REST API、在线托管、批量引擎和多人协作继续属于永久非目标。

## 3. 设计原则

### 3.1 自然语言是用户入口

用户只描述想修改什么。宿主智能体负责生成结构化 `edit-plan`，不要求用户手工填写 JSON 或 YAML。

### 3.2 Skill 不绑定浏览器执行工具

Skill 只定义页面中应执行的操作、输入输出契约和验证方法。宿主智能体可以使用任意能够操作同一 Azgaar 页面上下文的执行通道。

### 3.3 原始地图不可覆盖

每次编辑从只读源工件开始，输出到新目录。失败时重新加载源 `.map`，禁止把部分修改后的页面状态当作成功结果。

### 3.4 高风险操作先确认

地形/高度图修改、地点删除或移动等可能影响大量派生数据的操作，必须先向用户展示目标、变更、保留项、可能副作用和输出位置。只有确认状态为 `approved` 才能执行。

- `Keep` 也必须经过确认，但可在摘要中列出较窄的预期影响范围；
- `Erase` 必须明确说明派生数据会重建，旧地点、国家、文化和经济字段不保证保留；
- `Risk` 必须明确说明当前锁定 Release 存在上游恢复冲突，不能作为稳定能力执行；问题已报告到 Azgaar [Issue #1565](https://github.com/Azgaar/Fantasy-Map-Generator/issues/1565)，本项目不采用本地源码补丁。只有官方修复经过真实页面复验后，结构和引用完整但映射证据不足的结果才可进入 `review/unresolved`；任何引用冲突都必须 `failed` 并回滚。

单纯改名或调整自定义标签样式可作为低风险操作执行，但仍须记录。

### 3.5 不猜测页面 API

技术探索结果必须写入编辑命令目录。找不到稳定页面入口时，使用经过验证的 UI-assisted/manual fallback，或缩减 v0.3.0 范围。

## 4. 总体流程

```text
用户自然语言编辑请求
        |
        v
读取 source.map、source.svg 和生成记录
        |
        v
生成并校验 edit-plan
        |
        v
解析 selector + 生成 before snapshot
        |
        v
风险分级和用户确认
        |
        v
加载 Azgaar v1.124 页面和 source.map
        |
        v
执行经过验证的编辑操作
        |
        v
处理派生数据 + 生成 after snapshot
        |
        v
导出 .map / PNG / SVG
        |
        v
生成英文、中文 SVG + 碰撞检查
        |
        v
比较不变量 + 写入 edit-record
```

## 5. 第一阶段：页面编辑可行性实验

在实现脚本前必须完成以下实验。必做能力实验失败时按第 5.6 节保持阻塞并请求项目所有者重新确认范围，不能直接进入正式开发或由实现者自行缩减范围。

### 5.1 实验 A：加载与状态快照

目标：验证已有 `.map` 能在 Azgaar Release `v1.124` 中加载，并取得用于定位和比较的运行时状态。

检查项：

- 加载前后 `mapId`、seed、`pack.cells`、`pack.burgs` 等候选状态；
- 当前地图尺寸、SVG viewBox 和原生标签分组；
- 保存并重新加载后标识符是否稳定；
- 页面加载失败时能否安全回到初始页面。

成功标准：能形成 `before-snapshot.json`，至少记录 mapId、seed、目标 selector 所需标识符、地形摘要、地点摘要和 SVG 结构摘要。

### 5.2 实验 B：Keep/Erase 页面闭环与 Risk 失败记录

目标：记录 `Keep`、`Erase` 和 `Risk` 的页面入口、派生数据策略、保存重载和失败回滚。v0.3.0 只把 `Keep` 与 `Erase` 纳入稳定闭环；`Risk` 的实验和发布门槛转入 v0.4.0，三种模式不能共用同一套不变量假设。

#### 5.2.1 `Keep`

- 通过 `Tools > Heightmap > Keep` 在陆地区域做最小高度调整；
- 分别验证有限范围的 `adjust_height`、`flatten` 和 `smooth`；其中 `flatten` 映射为页面的 `Align` brush，三者都只允许 land filter 且不得跨越陆海阈值；
- 验证陆海阈值、海岸线拓扑和编辑掩膜外高度保持；
- 记录河流、湖泊、生物群系、文化、国家、地点、路线和经济字段；
- `adjust_height` 实测：单元 `3566` 从 `30` 变为 `35`，10,010 个非目标高度不变，海岸线和主要派生数组保持；经济字段出现加载/保存副作用，必须单独记录；
- `Align` 实测：10 个 cell 收敛到 anchor 高度，Undo/Redo hash 可恢复；保存后通过 storage 重载，grid/pack hash 和实体计数恢复；
- 局部 `Smooth` 实测：邻接高度平均绝对差和高度范围均下降，Undo/Redo 可恢复；拖动事件受时间戳节流影响，验收只能检查效果和范围，不能要求跨运行逐 cell hash 完全相同；
- 重要反例：Keep 页面允许切换为 `all` filter，实测把 8 个水域 cell 从 `17–19` 改为 `20`，land count `2919→2927`。因此 Skill 必须强制 land filter，拒绝 `all`/`water`，并比较 land count 与 coastline signature；不能只凭 Keep 模式宣称海岸线不变。

#### 5.2.2 `Erase`

- 通过 `Tools > Heightmap > Erase` 做最小高度调整；
- 验证页面清除并重新生成河流、气候、生物群系、文化、国家、地点、路线和经济数据的实际范围；
- 记录旧实体与新实体的数量、ID、名称、坐标和引用完整性；
- 任何未完成的重建、悬空引用或导出失败都必须进入 `failed`，不能复用 `Keep` 的 preserve 结论。

同 Release 实验已完成保存、重载和 SVG/PNG 导出，证明 `regenerateErasedData()` 会清理并重新生成大量派生模块。早期实验因缺少 finalize 前的 `allowErosion.checked` 和完整视觉源工件，只保留为历史 `pass_with_limitations`。随后完成的 `erase-visual-001` 使用带有原生 burg labels 的同 Release 源地图，记录了 filter、finalize 前的 `allowErosion.checked`、重载、四件套导出和源地图回滚；修复本地化脚本后，36 项比较检查全部通过，并已生成正式 `pass` edit-record。大型运行时工件仍保留在本地受忽略目录，不进入仓库。

#### 5.2.3 `Risk`

- 通过 `Tools > Heightmap > Risk` 做最小内陆编辑，并另行尝试受控跨阈值编辑；
- 验证 `restoreRiskedData()` 的恢复范围、海岸线变化、实体移动/删除/重映射和经济副作用；
- 页面入口、单 cell 编辑、finalize、保存和失败后重载源地图均可重复执行，但 6 轮含聚落地图实验全部出现 burg 双向引用冲突：同一 Chanland 基线 4 轮（含内陆 `100→99`）、Armantvil 内陆 1 轮、低聚落密度 Bolsbach 内陆 1 轮；
- 源码已定位到 `restoreRiskedData()`：`:361` 执行 `reGraph()`，`:374` 重建空的 `pack.cells.burg`，`:425-430` 按 burg 坐标选择最近陆地 cell 后直接覆盖写入，没有占用检查或次近可用 cell fallback；
- `allowErosion: false` 还有独立河流索引风险：旧 `pack.rivers[*].cells` 不会随新 pack cell 索引重映射，至少一轮 finalize 在 `drawRivers()` → `Rivers.addMeandering()` 中读取不存在的 cell point；`allowErosion: true` 可重建河流，但不能解决 burg 冲突；
- 页面无报错、文件可保存/重载和河流引用通过都不能替代 burg 引用完整性检查；任何重复 burg cell 或反向引用覆盖必须判定为 `failed` 并回滚；
- 当前结论为 `failed_case_recorded` / `reported_upstream` / `waiting_for_maintainer`。不再通过普通换图或换 cell 盲试，也不修改本地 Azgaar 源码。上游 Issue #1565 已包含最小复现附件；截至 2026-08-07 复核的 GitHub `master` commit `918c65227dd409b7f7687c969b4c15adccf3e609`，`src/controllers/heightmap-editor.ts` 仍保留未检查占用的 `pack.cells.burg[b.cell] = b.i` 写入。下一次 Risk 实验只在官方修复进入可锁定版本后执行，或由项目所有者重新确认版本范围。

### 5.3 实验 C：地点/标签编辑

首版优先验证安全、可定位的现有对象编辑，并明确分开三层：

- Burg 等语义地点数据；
- Azgaar 页面内的原生标签，包括 state labels、burg labels 和 `addedLabels`；
- Skill 在导出 SVG 后添加的 `customLabels` overlay。

新增、删除地点和改变地点所属国家等能力不作为首版验收项。

页面闭环已证明：Burg 改名同步写入 `pack.burgs` 和 burg label；`addedLabels` 随 `.map` 内嵌 SVG 保存、重载和导出；直接修改 State label 文字只改变视觉层，执行 Regenerate State Labels 后会被 `pack.states` 名称覆盖。Skill `customLabels` 只存在于后处理的 `labeled.svg`，不会自动回写 `.map`，也不能由 Azgaar 标签编辑器处理。

成功标准：目标通过稳定 ID 唯一定位；语义编辑和视觉编辑分别记录；修改后原生标签结构未损坏；英文和中文映射可重新生成。原生标签没有全局碰撞避让，Skill 的 custom-label 碰撞报告也不得宣称覆盖 State/Burg/added labels。

### 5.3.1 实验 C2：生物群系与 Relief Icons

目标：验证把一组陆地 cell 改为内置 biome 后，Azgaar 能在同一页面中重绘对应的原生 Relief Icons，并完成保存、重载和导出闭环。

实验步骤：

1. 在 `before-snapshot` 中记录目标 cell 的高度、是否为河流、before biome ID 和目标数量；
2. 打开 `Tools > Biomes > Manual`，选择一个内置陆地 biome（至少覆盖森林、针叶林或湿地中的一种），用画笔只覆盖解析后的陆地 cell；
3. 点击 Apply，确认 `pack.cells.biome` 只改变批准的目标集合；
4. 点击 `Regenerate Relief Icons`，记录 `terrain` 图层的图标族、数量摘要和重绘前后随机位置差异；
5. 尝试把水域作为目标，确认页面拒绝并提示使用 Heightmap，且源页面状态不被破坏；
6. 保存 `.map`，重新加载，导出 PNG、原始 SVG、英文 SVG 和中文 SVG；
7. 检查 biome 语义数据、原生图标族、源文件隔离和双语几何一致性。

源码门槛：`public/modules/ui/biomes-editor.js` 的 Manual/Apply/Regenerate 入口、`src/modules/biomes.ts` 的 biome 图标族和 `src/renderers/draw-relief-icons.ts` 的水域/河流过滤与随机采样必须写入命令目录。

页面闭环已通过：Temperate deciduous forest cell 数 `678→695`；水域目标被页面拒绝；重绘后、保存并重载后以及导出 SVG 中均有 5006 个 Relief Icons（grass 2787、deciduous 1821、swamp 254、hill 121、dune 23）；`.map`、SVG、PNG 均通过结构校验，PNG 视觉检查非空。图标的精确坐标、变体和单次数量只作为本次证据记录，不作为跨运行唯一不变量。

### 5.4 实验 D：保存、重载和四件套导出

每个实验结果必须完成：

- 保存新的 `.map`；
- 重新加载新 `.map`；
- 导出 PNG；
- 导出原始 SVG；
- 生成英文 SVG；
- 生成中文 SVG。

如果浏览器保存流程需要人工参与，继续使用 v0.2.0 的 `manual_export` 和实际路径输入规则。

### 5.5 实验 E：失败回滚

至少模拟以下失败：

- selector 找不到或命中多个对象；
- 页面编辑中途抛错；
- 页面保存失败；
- 导出后结构验证失败。

成功标准：源文件未被覆盖，页面能够重新加载源 `.map`。执行、保存、安全验证或结构验证失败时状态必须是 `failed`；只有结构和安全验证通过、但允许人工处理的视觉或标签问题才使用 `unresolved`。没有半成品被标记为成功。

### 5.6 实验门槛决策

| 实验结果 | 处理方式 |
| --- | --- |
| 页面入口稳定、可保存和重载 | 进入正式实现 |
| 只能通过可重复 UI 流程完成 | 写入 UI-assisted/manual fallback |
| 入口不稳定或副作用不可控 | 阻塞对应能力和所属版本发布，并请求项目所有者重新确认范围 |
| 编辑会破坏源文件或无法回滚 | 阻塞该编辑族发布 |

### 5.7 事务式输出和失败隔离

每次编辑使用独立 session 目录：

```text
edit-session/<plan-id>/
  source/       # 只读输入引用或副本
  staging/      # 页面导出和后处理的临时结果
  final/        # 全部验证通过后才出现
  review/       # 结构有效但仍有 unresolved 项，等待人工处理
  failed/       # 验证失败的隔离产物和诊断记录
  edit-plan.yaml
  edit-record.json
```

实现要求：

- 在执行前使用规范化绝对路径和 `realpath` 对 source、staging、final、review、failed 做两两比较；解析符号链接或 Windows junction 后任意两者相同则拒绝执行；
- 页面导出、SVG 本地化和验证全部先写入 staging；
- 只有所有必需验证通过后，才在同一磁盘卷内将 staging 结果提升为 final；
- 结构和安全验证通过、但存在允许人工处理的标签冲突或视觉警告时，将结果提升到 review，状态为 `unresolved`；
- 提升失败时状态为 `failed`，不得同时存在一个看似成功的 final；
- 校验失败的半成品移动到 failed，并附带错误记录，不能混入正常输出；
- 源 `.map` 和源 SVG 永远不作为写入目标。

## 6. `edit-plan` 数据契约

v0.3.0 新增 JSON/YAML 共用的 `edit-plan`。解析器复用 `js-yaml`，但采用独立校验模块，避免把 map-brief 和 edit-plan 混成同一 schema。

建议结构：

```yaml
schema_version: "0.3"
plan_id: "japan-kanto-height-001"
requested_at: "2026-08-02T20:00:00+08:00"
request:
  user_text: "把关东区域调整为更宽的平原"
  agent_inferences:
    - "不改变四大岛海岸线"
source:
  map: "before/source.map"
  svg: "before/source.svg"
  generation_record: "before/generation-record.json"
  svg_policy: reexport_if_missing
  expected_seed: 123456
  expected_map_id: 1785562074540
mode: country-reference
operations:
  - id: "terrain-001"
    family: terrain
    action: adjust_height
    target:
      selector: bbox_percent
      subtype: terrain_region
      value: [58.0, 45.0, 70.0, 62.0]
      min_cells: 1
      max_cells: 500
    parameters:
      delta: -4
      heightmap_mode: keep
      allow_erosion: false
      coastline_policy: preserve
      derived_data_expectation: preserve
      expected_affected_domains: [height]
    preserve:
      - macro_outline
      - major_island_layout
      - outside_edit_mask
    risk: high
  - id: "biome-001"
    family: biome
    action: paint_biome
    target:
      selector: cell_ids
      subtype: biome_region
      value: [3566, 3567]
      min_cells: 1
      max_cells: 50
    parameters:
      biome_id: 6
      biome_name: "Temperate deciduous forest"
      derived_data_expectation: edited
      relief_icons: regenerate
      expected_affected_domains: [biome, relief_icons]
    preserve:
      - coastline
      - outside_edit_mask
    risk: medium
confirmation:
  required: true
  status: approved
  user_acknowledged_at: "2026-08-02T20:02:00+08:00"
  user_confirmation_text: "已确认目标、保留项、风险、输出位置和计划 hash"
  plan_hash: "sha256:..."
outputs:
  staging_directory: "edit-session/japan-kanto-height-001/staging/"
  final_directory: "edit-session/japan-kanto-height-001/final/"
  review_directory: "edit-session/japan-kanto-height-001/review/"
  failed_directory: "edit-session/japan-kanto-height-001/failed/"
  map: "edited.map"
  png: "edited.png"
  svg_en: "edited.en-US.svg"
  svg_zh: "edited.zh-CN.svg"
```

### 6.1 校验要求

- `schema_version`、`plan_id`、`requested_at`、`request.user_text`、`source.map`、`source.svg_policy`、`operations`、四类输出文件名和 staging/final/review/failed 目录必填；
- 每个 terrain operation 必须显式声明 `heightmap_mode: keep|erase|risk`，不能默认推断；
- `allow_erosion`、`coastline_policy`、`derived_data_expectation` 必须与模式组合一致：`Keep` 禁止跨陆海阈值，`Erase` 要求 `regenerate`，`Risk` 只能使用 `restore_best_effort` 或 `manual_review`；
- `Erase` 和 `Risk` 强制 `risk: high` 与 `confirmation.status: approved`，并记录受影响派生域和用户确认文本；
- 首版只接受 `terrain`、`biome`、`place`、`label`；
- `biome` operation 必须使用 `paint_biome` 或 `regenerate_relief_icons`；`paint_biome` 必须声明 `target.subtype: biome_region`、目标 biome ID/名称和陆地 cell 约束；`regenerate_relief_icons` 必须引用同一编辑计划中的 biome 目标或明确说明是重绘现有 biome；
- `paint_biome` 不得命中水域 cell；海洋形状和水陆边界必须改走 Heightmap 操作；
- 一个 plan 只允许一个源地图；
- selector 必须有类型、target subtype 和值；区域 selector 必须声明允许的 cell 数量范围，实体 selector 必须声明预期实体数量；
- `risk: high` 时确认状态必须是 `approved`；
- 高风险确认必须包含确认时间和 plan hash，拒绝或取消必须进入记录；
- source、staging、final、review 和 failed 经规范化与 realpath 解析后必须两两不同；
- `source.svg` 缺失时只能按 `reexport_if_missing` 在修改前重新导出，或按 `reject_if_missing` 拒绝；
- `country-reference` 必须继承来源、风险和非 GIS 记录；
- 解析失败必须带字段路径，YAML 语法失败继续显示行列号。

### 6.2 确认绑定与 plan hash

`plan_hash` 不是装饰字段，而是用户批准的可执行计划指纹。实现必须：

1. 对 `schema_version`、`plan_id`、源文件 hash、mode、operations、selector、参数、preserve、风险等级、staging/final/review/failed 目录和四类最终输出路径做规范化序列化；
2. 排序对象键、固定数组顺序、统一数字和 Unicode 表示后计算 SHA-256；
3. 将规范化结果和 hash 写入 edit-plan/edit-record；
4. 用户批准时绑定当时的 hash；
5. 执行前重新计算 hash，若与批准值不一致，立即拒绝执行并将状态记为 `cancelled` 或 `failed`；
6. 任何 selector、参数、输出路径或源文件变化都必须重新请求确认。

确认时间、用户确认文本和 hash 必须同时保存，不能只保存 `approved: true`。

## 7. selector 设计

### 7.1 地形 selector

候选类型：

- `cell_ids`：已知 Azgaar cell ID 集合；
- `bbox_percent`：相对于地图 viewBox 的百分比矩形；
- `polygon_percent`：后续候选，首版可不实现。

百分比矩形必须先解析成实际 cell ID 集合，并写入 `resolved-target.json`。一个逻辑区域可以正常包含多个 cell；只有空集合、超过约束范围或区域无法唯一解释时才算解析失败。执行编辑时使用解析后的稳定集合，不能在操作期间重新猜测目标。

### 7.2 地点/标签 selector

候选类型：

- `burg_id` 或实验确认后的稳定地点 ID；
- 原生标签 DOM ID；
- `added_label_id`；
- `custom_label_id`；
- 名称只用于辅助搜索，不能单独作为最终 selector。

地点/标签 selector 必须同时声明 target subtype：`place`、`native_label`、`added_label` 或 `custom_label`。同一个 action 在不同 subtype 上必须分别记录页面入口和副作用，不能共用未经验证的派生数据结论。

### 7.3 解析结果

selector 解析器输出：

```json
{
  "status": "resolved",
  "selector": "burg_id",
  "requested": 42,
  "matched_ids": [42],
  "confidence": "high",
  "warnings": []
}
```

状态枚举：`resolved`、`ambiguous`、`not_found`、`unsupported`。只有 `resolved` 可以继续执行。`ambiguous` 主要用于实体名称或标签查询命中多个候选；区域 selector 返回多个 cell 是正常结果。

## 8. 编辑操作抽象

页面实际命令在实验后确定；脚本和 Skill 只暴露稳定的抽象操作。

### 8.1 地形/高度图

v0.3.0 首版动作：

- `adjust_height`：按有限 delta 调整解析后的目标 cell；
- `flatten`：映射为 Azgaar 的 `Align` brush，把 brush 覆盖区收敛到拖动起点 anchor cell 的高度；
- `smooth`：把目标区域向相邻高度的局部平均值收敛，降低尖峰和突兀过渡。

`flatten` 和 `smooth` 首版只允许 `Keep + land filter + allow_erosion: false + coastline_policy: preserve`，并且解析后的目标必须全部为陆地且调整后仍为陆地。`Erase` 组合不在 v0.3.0 的这两个动作范围内；`Risk` 组合转入 v0.4.0，除非届时另行完成组合实验并更新对应方案。

限制：

- Skill 在 `Keep` 下必须强制 land filter 并拒绝 `all`/`water`；页面本身不会可靠阻止 Keep 改变海岸线；
- `flatten` 必须记录 anchor cell、anchor height 和 radius；它不接受任意目标高度参数；
- `smooth` 必须记录 radius、power、changed cells 和局部粗糙度变化；事件节流使其不具备跨运行逐 cell 确定性；
- `Cells changed: 0` 记录为 no-op/review，不能当作成功编辑；
- `Erase` 允许页面按真实 Azgaar 流程重建派生数据，不能承诺旧实体保持；
- `Risk` 只有在 v0.4.0 的 `coastline_policy: allow_bounded_change` 且用户批准后才允许跨阈值尝试；
- `Keep`、`Erase` 操作前后都必须记录目标 cell 的高度摘要和 hash；Risk 的对应记录要求由 v0.4.0 方案定义；
- 如果必须重算派生数据，按第 9 节模式专属策略执行。

### 8.2 地点/标签

首版候选动作：

- `rename_place`；
- `move_label`；
- `update_label_text`；
- `update_label_style`。

新增、删除和移动地点坐标属于高风险扩展，只有实验充分且用户再次确认范围时才进入 v0.3.x。

对象边界：

- `rename_place` 在 v0.3.0 首版只修改经过页面验证的 Burg 语义数据，并同步到原生 burg label；State 语义改名需要独立的 State Editor 实验，不纳入当前动作；
- `native_label` 包含 State/Burg labels；State label 的手工文字和路径属于派生视觉层，重新生成时会被 State 数据覆盖；
- Azgaar `addedLabels` 是页面内可编辑、可随 `.map` 保存的 SVG textPath 标签；
- Skill `customLabels` 是导出后的 `<text x/y>` overlay，只存在于后处理 SVG。`addedLabels` 与 `customLabels` 不能共用持久化或编辑器假设。

### 8.3 生物群系与 Relief Icons

首版动作：

- `paint_biome`：把解析后的陆地 cell 集合赋予批准的内置 biome ID；至少覆盖森林、针叶林或湿地中的一种真实页面案例；
- `regenerate_relief_icons`：调用页面的 `Regenerate Relief Icons` 流程，根据当前 biome、海拔和地形图标样式重新生成原生图标。

`paint_biome` 是语义编辑，必须写入 before/after `pack.cells.biome` 摘要；`regenerate_relief_icons` 是派生视觉重绘，必须写入图标族、数量摘要和随机位置允许差异。两者不能合并成“直接修改 SVG”。

水域 cell 不能通过 Biomes Editor 分配陆地 biome；如果用户要改变海洋形状或水陆边界，必须创建 Heightmap 操作并重新走海岸线风险确认。直接追加树木、棕榈或沼泽 `<use>` 元素只可记录为 `visual-only`，不属于本编辑动作。

## 9. 派生数据策略

每项实际页面命令必须记录以下策略之一：

- `edited`：该字段就是本次操作的目标，按 before/after 记录变化；
- `preserve`：页面和输出中保持原值；
- `regenerate`：由真实 Azgaar 流程重新生成；
- `invalidate`：当前结果不能继续使用，必须停止；
- `manual_review`：自动验证不足，需要用户或多模态宿主检查；
- `restore_best_effort`：页面尝试恢复原有实体和派生数据，但必须通过引用完整性和允许差异检查；
- `experiment_required`：仅允许出现在 M1 实验矩阵中，不能进入正式实现。
- `blocked_by_upstream_restore_conflict`：真实页面入口可执行，但锁定 Release 的恢复算法持续破坏结构引用；在修复或范围调整前不能进入稳定实现或发布声明。

当前 M1 证据矩阵如下。`experiment_required` 表示该项仍只能在 M1 中验证，不能进入 M2 正式实现：

| 编辑操作 | 高度 | 海岸线 | 河流/湖泊 | 温度/降水/冰 | 生物群系 | 文化/国家/省/宗教 | 聚落/地点 | 路线/经济 | 原生标签 | 自定义标签 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `adjust_height` / `Keep` + land filter | edited | preserve（必须后验验证） | preserve | preserve | preserve | preserve | preserve | manual_review | manual_review | manual_review |
| `adjust_height` / `Erase` | edited | preserve/edited（按批准的海岸线策略后验验证） | regenerate | regenerate | regenerate | regenerate | regenerate | regenerate | manual_review | manual_review |
| `adjust_height` / `Risk` | edited | blocked_by_upstream_restore_conflict | blocked_by_upstream_restore_conflict | restore_best_effort | restore_best_effort | restore_best_effort | blocked_by_upstream_restore_conflict | manual_review | manual_review | manual_review |
| `flatten` (`Align`) / `Keep` + land filter | edited | preserve（land count/coastline signature） | preserve | preserve | preserve | preserve | preserve | manual_review | manual_review | manual_review |
| `smooth` / `Keep` + land filter | edited | preserve（land count/coastline signature） | preserve | preserve | preserve | preserve | preserve | manual_review | manual_review | manual_review |
| `rename_place` / target=`place` | preserve | preserve | preserve | preserve | preserve | preserve | edited | preserve | edited | preserve |
| `move_label` / target=`native_label` | preserve | preserve | preserve | preserve | preserve | preserve | preserve | preserve | edited | preserve |
| `move_label` / target=`added_label` | preserve | preserve | preserve | preserve | preserve | preserve | preserve | preserve | edited | preserve |
| `move_label` / target=`custom_label` | preserve | preserve | preserve | preserve | preserve | preserve | preserve | preserve | preserve | edited |
| `update_label_text` / target=`native_label` | preserve | preserve | preserve | preserve | preserve | preserve | preserve | preserve | edited | preserve |
| `update_label_text` / target=`added_label` | preserve | preserve | preserve | preserve | preserve | preserve | preserve | preserve | edited | preserve |
| `update_label_text` / target=`custom_label` | preserve | preserve | preserve | preserve | preserve | preserve | preserve | preserve | preserve | edited |
| `update_label_style` / target=`native_label` | preserve | preserve | preserve | preserve | preserve | preserve | preserve | preserve | edited | preserve |
| `update_label_style` / target=`added_label` | preserve | preserve | preserve | preserve | preserve | preserve | preserve | preserve | edited | preserve |
| `update_label_style` / target=`custom_label` | preserve | preserve | preserve | preserve | preserve | preserve | preserve | preserve | preserve | edited |

M1 完成时必须用真实策略替换所有 `experiment_required`。Risk 的 6 轮失败已把问题从“待实验”收敛为 `blocked_by_upstream_restore_conflict`，不能以 `review/unresolved` 代替引用完整性通过。经项目所有者确认，Risk 不再是 v0.3.0 的发布范围，保留到 v0.4.0 的官方修复复验；在此之前不得进入稳定实现或发布声明。本地源码补丁路线已明确不采用。模块边界评审允许 Keep、Erase、生物群系/Relief Icons、地点/标签和共享验证模块独立进入 M2，不要求它们等待 Risk 上游修复。

生物群系专属矩阵：

| 编辑操作 | 高度/海岸线 | 生物群系 | Relief Icons | 水域行为 | 保存/重载 |
| --- | --- | --- | --- | --- | --- |
| `paint_biome` / 陆地目标 | preserve | edited | regenerate | 拒绝水域（页面已验证） | pass（`.map` + SVG/PNG） |
| `regenerate_relief_icons` | preserve | preserve | edited（随机位置） | 水域/河流不绘制 | pass（保存/重载/导出） |

本次 `pass` 只适用于锁定的 v1.124 Release / 页面 1.125.0。升级上游版本时必须重新验证；图标精确坐标和变体仍是允许差异。

## 10. 快照与不变量比较

新增页面快照契约，不要求直接解析完整 `.map` 二进制/文本格式。宿主智能体在同一页面上下文提取必要状态，保存为 JSON。

### 10.1 before/after snapshot

至少包含：

- Azgaar Release、commit、应用版本；
- seed、编辑前/后 mapId；
- 地图尺寸和 viewBox；
- 目标 selector 和 resolved IDs；
- 目标 cell 高度摘要；
- 目标 cell 的 before/after biome ID 和数量摘要（涉及 biome 编辑时）；
- 编辑掩膜外的采样或完整 hash；
- 地点 ID、名称、坐标摘要；
- SVG 原生分组和自定义标签分组摘要。

Erase 的 after snapshot 还必须包含 `execution_evidence[operation_id]`：实际页面 filter、finalize 前捕获的 `allowErosion` 布尔值、finalize/reload 状态、`.map`/PNG/英文 SVG/中文 SVG 四件套导出状态，以及 data/visual rollback 状态。缺少这些字段不能标记为 `pass`。

涉及 Relief Icons 时，快照还应包含 terrain 图层样式、图标族/数量摘要和“位置随机、不可作为精确不变量”的说明。

### 10.2 不变量

首版按模式检查：

- `Keep`：海岸线拓扑、主要岛屿数量、编辑掩膜外高度和非目标实体保持；
- `paint_biome`：目标外 biome 保持，目标 cell 只出现批准的 biome ID；原生 Relief Icons 只按图标族和覆盖区域检查，精确坐标作为允许差异；
- `regenerate_relief_icons`：biome 数据保持，terrain 图标层可重绘；水域和河流不生成 Relief Icons；
- `Erase`：允许实体 ID、名称和数量变化，但必须有重建报告、引用完整性检查、执行/重载/导出证据和变化记录；缺少 `allowErosion` 历史快照或出现结构引用错误时为 `failed`，仅视觉回滚 partial 时为 `review/unresolved`；
- `Risk`：必须有海岸线变化报告、old→new 实体映射或删除记录；映射信息不足但引用仍完整时只能 `review/unresolved`；
- 活动聚落必须各自占用唯一的 pack cell，且 `burg.cell -> pack.cells.burg[cell] -> burg.i` 往返一致；重复占用、反向引用覆盖或其他悬空引用一律 `failed` 并回滚，不能降级为 `unresolved`；
- 原生 SVG 关键分组仍存在；Erase 允许页面重建显示分组，但 `labels`、`states`、`burgLabels` 等声明的 required groups 必须存在；
- 英文和中文 SVG 使用相同的编辑后地图几何和标签坐标；
- 输出文件存在、非空且通过现有结构校验。

如果页面自身重算导致某类数据必然变化，应在 edit-plan 中显式声明并在 edit-record 中记录，不能继续声称该数据保持不变。

## 11. `edit-record` 设计

`edit-record.json` 是一次编辑的最终事实记录，至少包含：

```json
{
  "schema_version": "0.3",
  "plan_id": "japan-kanto-height-001",
  "requested_at": "2026-08-02T20:00:00+08:00",
  "completed_at": "2026-08-02T20:08:00+08:00",
  "status": "pass",
  "request": {
    "user_text": "...",
    "agent_inferences": [],
    "page_evidence": []
  },
  "source": {
    "map": "...",
    "svg": "...",
    "svg_resolution": "provided|reexported|unavailable",
    "seed": 123456,
    "map_id_before": 1785562074540
  },
  "confirmation": {
    "required": true,
    "status": "approved",
    "user_acknowledged_at": "...",
    "user_confirmation_text": "...",
    "plan_hash": "sha256:..."
  },
  "resolved_targets": [],
  "operations": [],
  "derived_data_policy": {},
  "before_snapshot": "before/snapshot.json",
  "after_snapshot": "after/snapshot.json",
  "map_id_after": 1785562074541,
  "invariants": [],
  "outputs": {
    "staging_directory": "staging/",
    "final_directory": "final/",
    "review_directory": "review/",
    "failed_directory": "failed/",
    "map": "final/edited.map",
    "png": "final/edited.png",
    "svg_en": "final/edited.en-US.svg",
    "svg_zh": "final/edited.zh-CN.svg"
  },
  "warnings": [],
  "unresolved": []
}
```

状态枚举：

- `pass`：操作和验收全部通过；
- `failed`：执行失败并已回滚；
- `unresolved`：结构和安全验证通过，但仍有必须人工处理的冲突或视觉警告；产物位于 `review/`，不位于 `final/`；
- `cancelled`：用户未批准或取消操作。

如果 seed、mapId 或页面证据无法取得，对应字段必须使用 `unavailable` 并附带 `unavailable_reason`；不得省略字段或静默写入空值。`request.user_text`、`agent_inferences` 和 `page_evidence` 必须分层保存，避免把推断写成用户要求或页面事实。

## 12. M1 模块边界评审结论

M1 已根据 Azgaar 的真实编辑器模块、共享状态、派生副作用、回滚边界和 Skill 自然语言工作流完成模块边界评审，详细证据见 [`editing-module-boundary-review.md`](../skill/fantasy-map-generator-skill/references/editing-module-boundary-review.md)。最终采用五个职责模块：

1. 共享编辑基础；
2. 高度图编辑；
3. 生物群系与 Relief Icons；
4. 地点与标签；
5. 验证与恢复。

这五项是职责边界，不要求一项对应一个脚本。页面执行继续采用 UI-assisted 契约，不新增绑定特定浏览器工具的控制器。Keep、Erase 和 Risk 共用 Heightmap UI 入口，但必须保留独立策略和验收；Risk 的上游阻塞不能污染其他模块，也不能被共享入口掩盖。

评审后的仓库规划：

```text
docs/
  requirements-v0.3.0.md
  technical-design-v0.3.0.md

skill/fantasy-map-generator-skill/
  references/
    edit-plan-schema.md
    editing-command-catalog.md
    editing-evidence-index.md
    editing-module-boundary-review.md
    biome-relief-guide.md
    editing-safety-and-recovery.md
    map-state-snapshot.md
  scripts/
    edit-plan-parser.mjs
    selector-resolver.mjs
    compare-map-snapshots.mjs
    write-edit-record.mjs
  tests/
    test-edit-plan.mjs
    test-selectors.mjs
    test-map-snapshots.mjs
    test-edit-record.mjs
  examples/
    wuxia-edit/
    japan-edit/
```

正式功能分支中的 `SKILL.md` 只增加核心编辑流程和何时读取最终确认的 references；详细 schema、页面命令、模块策略和恢复步骤放在 references 中。M1 探索分支不修改正式 `SKILL.md` 的触发描述、能力范围或执行流程。

## 13. 评审后的模块职责

### 13.1 共享编辑基础

- `edit-plan-parser.mjs` 读取 JSON/YAML，校验 operation family、风险确认、计划 hash 和输出隔离；
- `selector-resolver.mjs` 解析 cell、burg、native label、added label 和 custom label 的稳定 selector；
- 快照与 edit-record 共用状态枚举和证据字段；
- 不操作浏览器，不包含任何 Azgaar 模式特有的恢复算法。

### 13.2 高度图编辑

- 统一承载 `adjust_height`、`flatten`/Align 和 `smooth` 的页面契约；
- Keep、Erase、Risk 使用同一 Heightmap UI 入口，但分别定义 filter、派生数据、确认、后置条件和回滚；
- Keep 和 Erase 可以进入后续开发；Risk 保留 schema 和失败校验，但在官方修复复验前不得进入稳定执行路径；
- 不修改或分发 Azgaar 源码补丁。

### 13.3 生物群系与 Relief Icons

- 承载 `paint_biome` 和 `regenerate_relief_icons`；
- 只接受已解析的陆地 cell，并拒绝通过 Biomes Editor 修改水域；
- 验证 biome 语义变化、图标族和覆盖区域，把随机图标坐标记为允许差异；
- 不与 Heightmap 的 OceanLayers 或水陆边界逻辑合并。

### 13.4 地点与标签

- 地点语义编辑通过稳定 burg ID 更新 Azgaar 数据；
- 原生 labels 和 `addedLabels` 属于页面内标签；导出后的 `customLabels` 属于 Skill SVG 后处理；
- 三类对象共享 selector/record 基础，但各自保留持久化、重新生成和碰撞边界；
- 首版不把非首都地点移动或地点增删升级为验收项。

### 13.5 验证与恢复

- `compare-map-snapshots.mjs` 比较 before/after 快照、编辑掩膜外不变量和派生数据差异；
- `write-edit-record.mjs` 汇总计划、确认、页面证据、验证和输出，不把 `unresolved` 写成 `pass`；
- 统一管理 `staging/`、`final/`、`review/`、`failed/`，失败时重新加载只读源 `.map`；
- Risk 必须额外检查活动 burg 的 cell 唯一性和双向引用，发现冲突立即 `failed` 并回滚。

模块依赖方向固定为“领域模块依赖共享基础和验证恢复”；领域模块之间不互相调用。这样 Risk 等待上游时，Keep/Erase、生物群系/Relief Icons 和地点/标签仍可独立开发、测试、合并和构成 v0.3.0 Release；Risk 的稳定实现转入 v0.4.0。

## 14. 测试策略

### 14.1 静态和单元测试

- JSON/YAML edit-plan 正常输入；
- 缺字段、错误操作族、相同输入输出目录；
- 高风险操作未确认；
- selector 唯一命中、零命中、多命中；
- bbox 百分比边界、非空多 cell 集合和 cell 集合确定性；
- `flatten` 目标高度/区间和 `smooth` 次数/强度越界时拒绝，二者出现陆海阈值变化时拒绝；
- 实体 selector 多命中必须停止，但区域 selector 多 cell 必须允许；
- native_label、added_label、custom_label 和 place 四种 target subtype 的矩阵分支；
- 计划在批准后修改 selector、参数、源文件或输出路径时 hash 不匹配并拒绝执行；
- `source.svg` 缺失时的重新导出和拒绝两种路径；
- source/staging/final/review/failed 任意两者经 realpath 解析为同一路径时拒绝；
- staging 验证失败后不得生成 final，失败产物进入隔离目录；
- 派生数据矩阵仍有 `experiment_required` 时阻止对应能力进入 M2；存在 `blocked_by_upstream_restore_conflict` 时只阻止 Risk 稳定实现和 v0.4.0 Release，不阻止模块边界评审已放行的 v0.3.0 工作；
- seed/mapId unavailable 时必须包含原因；
- 用户请求、智能体推断和页面证据分层记录；
- before/after 不变量 pass/fail；
- `Keep`、`Erase` 分别覆盖成功、重算副作用和回滚场景；Risk 仅覆盖阻塞、负向完整性检查和回滚场景，稳定复验属于 v0.4.0；
- `paint_biome` 覆盖陆地目标、水域拒绝、森林/针叶林/湿地图标族和保存/重载场景；
- `regenerate_relief_icons` 覆盖随机位置差异、河流/水域不绘制和双语 SVG 输出；
- `Risk` 后置快照出现重复 burg cell 或 `burg.cell` 反向引用不一致时必须判为 `failed` 并触发回滚；
- edit-record 四种状态；
- Windows 路径、空格和 UTF-8 中文。

### 14.2 真实页面集成测试

必须在 Azgaar Release `v1.124` 页面验证：

- 加载现有 `.map`；
- 提取 before snapshot；
- 执行有限地形编辑；
- v0.3.0 分别执行 `Keep`、`Erase` 高度图模式；Risk 复验列入 v0.4.0；
- 在 `Keep` 中分别执行 `adjust_height`、`flatten` 和 `smooth`；
- 执行至少一种陆地 biome 编辑并重绘原生 Relief Icons；
- 执行地点或标签编辑；
- 保存、重新加载和导出；
- 保存后重新加载时验证 selector 所需 ID 的稳定性或记录映射变化；
- 提取 after snapshot；
- 验证失败回滚。

### 14.3 端到端案例

#### 原创武侠案例

- 从已验证的原创地图创建只读源工件；
- 在指定陆地区域增加或削弱一段山地；
- 在另一块陆地区域改为森林、针叶林或湿地，并验证原生 Relief Icons；
- 修改一个宗门或城市名称/标签；
- 验证未修改区域、双语输出和记录。

#### 日本参考案例

- 继续使用日本宏观轮廓和四大岛布局；
- 在不改变海岸线的前提下调整一个陆地区域的高度；
- 默认使用 `Keep`；`Erase` 只有在 edit-plan 明确允许放宽宏观轮廓政策并再次确认时才可用于 v0.3.0 案例；Risk 案例转入 v0.4.0；
- 修改一个幻想地点或标签；
- 验证 country-reference 风险记录和双语一致性。

### 14.4 回归测试

继续执行：

```powershell
npm run check
npm test
python -X utf8 <installed-skill-creator>/scripts/quick_validate.py `
  skill/fantasy-map-generator-skill
```

`quick_validate.py` 来自宿主环境中已安装的 Codex `skill-creator`。仓库不提交个人绝对路径；验收记录必须写明本次实际使用的校验器绝对路径、版本和输出结果。如果宿主没有该校验器，静态 Skill 校验不得记录为已完成。

现有 v0.1.0/v0.2.0 案例、YAML、字体、碰撞、参考几何和本地化测试不得回退。

## 15. 实施里程碑

### M0：需求和方案确认

- 项目所有者确认需求；
- 独立审查技术方案；
- 不创建开发分支前完成范围冻结。

### M1：页面编辑探索

- 完成第 5 节实验；
- 建立 `editing-command-catalog.md`；
- 建立 `editing-evidence-index.md`，归档逻辑工件名、大小、SHA-256 和证据边界，不提交大型地图产物；
- 建立 `biome-relief-guide.md`；
- 建立 `risk-restore-compatibility-assessment.md`，记录六案例失败、上游报告、等待维护者和不采用本地补丁的决定；
- 明确每个编辑族的稳定入口、fallback 和派生数据策略。
- Risk 当前 6 轮含聚落地图实验均为结构失败；Issue #1565 和复现附件已提交，上游 `master` 复核仍有相同覆盖写入。M1 不再做普通换图实验或本地源码补丁。
- 建立 `editing-module-boundary-review.md`，并按第 12、13 节锁定五个职责模块。

M1 调研与模块边界评审已完成。其输出允许不依赖 Risk 的模块进入 M2；Risk 保持 `reported_upstream / waiting_for_maintainer`，不视为 M1 未完成的重复实验任务，并转入 v0.4.0 范围，不阻止 v0.3.0 发布。

### M2：数据契约和纯脚本

- [x] 实现 edit-plan parser，包括 JSON/YAML、源文件 hash、确认绑定、Risk 执行门槛和 realpath 输出隔离；
- [x] 实现 selector resolver，包括 cell/bbox、burg、native label、added label 和 custom label；
- [x] 实现 snapshot comparison、burg 双向引用检查、edit-record 和 staging 提升门槛；
- [x] 完成 Node 18.19.0 与当前 Node 的单元/回归测试。

M2 只提供纯数据和文件事务契约，不操作浏览器，也不代表 M3 页面编辑闭环已经实现。`pass`/`unresolved` 的 staging 提升必须携带已验证的 edit-record，并在提升前重新核对计划与源文件指纹；Risk 仍只能解析、记录阻塞和执行负向完整性检查。

### M3：Keep/Erase 地形/高度图编辑闭环

- [x] 增加锁定 Release 的 Heightmap snapshot extractor，覆盖网格高度、land mask、掩膜外 hash、burg 双向引用和双语 SVG 几何 hash；
- [x] 建立日本参考地图的 Keep 计划、before snapshot 和 resolved target，并绑定项目所有者批准的 plan hash；
- [x] 在 Azgaar Release `v1.124` 真实页面执行日本 Keep 编辑：grid cell `5933` 高度 `50 -> 45`，land filter、掩膜外高度、海岸线、宏观轮廓、主要岛屿布局和 burg 引用均通过；
- [x] 保存并重载 `.map` 后确认高度 `45` 持久化，导出 `.map`、PNG 及同图英文/中文 SVG；两份 SVG 几何 hash 一致且碰撞报告均为 `pass`；
- [x] 生成 `edit-record.json` 并在提升前重新核对计划与源文件指纹；四个非空 staging 工件已原子提升到 `examples/japan-edit/session/final/`；
- [x] 完成日本 Keep + Align/flatten 8-cell 案例：anchor cell `5933`、radius `12`，目标高度 `50 -> 45`，比较报告和 edit-record 均为 `pass`；
- [x] 完成日本 Keep + Smooth 8-cell 案例：radius `12`、归一化 power `0.5`（页面 Power `5`）、iterations `1`，局部粗糙度下降，比较报告和 edit-record 均为 `pass`；
- [x] 完成 Erase 的正式 edit-plan、edit-record、保存/重载、派生数据报告和回滚闭环；
- [ ] Risk 转入 v0.4.0：等待官方修复进入可锁定 Release 后完成真实页面复验和回滚闭环；
- [x] 完成原创武侠案例：Keep 高度编辑、Taiga biome/Relief Icons 重绘和 Burg 改名均通过真实页面闭环；英文/中文 SVG 几何一致，比较报告和 edit-record 均为 `pass`。

日本 Keep 的三个案例计划、页面证据、before/after snapshot、比较结果、双语碰撞报告和最终记录均位于 `skill/fantasy-map-generator-skill/examples/japan-edit/`。Align 和 Smooth 已完成物理 `.map`、PNG 及双语 SVG 的隔离归档；Smooth 的跨运行逐 cell 结果不作为确定性不变量。上述案例仍不把结论外推到 Erase、Risk、跨陆海阈值或任意 filter。

原创武侠案例 `wuxia-edit-20260809` 的运行时证据保留在本地忽略目录；逻辑工件和哈希见 `editing-evidence-index.md`。该案例覆盖 7 个陆地 grid cell 的 `Keep + Raise`（每格 `+7`）、9 个陆地 pack cell 的 Taiga 重绘（`368 -> 377`）、原生 Relief Icons 重绘和 Burg ID `14` 改名；不把本地大型地图和图像工件提交到仓库。

Keep 和 Erase 可先实现并分别验收。Risk 只保留计划解析、失败检测和回滚契约；官方修复通过真实页面复验前，不接入稳定执行路径，但不阻塞 v0.3.0 的 M3 完成状态。

### M3.1：生物群系和 Relief Icons 闭环

- 完成至少一个森林、针叶林或湿地的真实页面案例；
- 验证 `paint_biome`、`regenerate_relief_icons`、水域拒绝和保存/重载；
- 记录随机图标位置差异，不把精确坐标当作不变量。

### M4：地点/标签编辑闭环

- 稳定 ID 定位；
- 改名、标签位置或样式编辑；
- 双语 SVG 和碰撞报告；
- 完成日本案例。

### M5：整体验收

- 两个案例端到端通过；
- v0.2.0 回归通过；
- Skill 静态校验通过；
- README、中文指南、Release baseline 和已知限制同步。

## 16. 分支策略

技术方案通过评审并经项目所有者确认后，先从干净 `main` 创建仅用于 M1 的探索分支：

```text
chore/v0.3.0-editing-discovery
```

该分支只允许提交源码定位、真实页面实验、命令目录、派生数据矩阵、模块边界评审和验证证据，不实现正式功能，也不得修改正式 `SKILL.md` 的触发描述、能力范围或执行流程。M1 文档经项目所有者确认并合并回 `main` 后，已验证且不依赖 Risk 的职责可以从最新 `main` 创建：

```text
feat/v0.3.0-editing-foundation
feat/heightmap-editing
feat/biome-relief-editing
feat/place-label-editing
feat/edit-validation
docs/v0.3.0
```

所有 topic branch 都从当时最新的 `main` 创建并逐个通过 PR 合并，不从长期 foundation 分支继续分叉。`feat/v0.3.0-editing-foundation` 只负责已验证后的数据契约和公共脚本骨架，合并后立即结束。

`feat/heightmap-editing` 先实现 Keep 和 Erase；Risk 稳定执行属于 v0.4.0，必须等待官方修复进入可锁定基线并通过独立复验，不能把本地 Azgaar 源码补丁混入该分支。其他 topic branch 不因 Risk 等待上游而暂停。

一个分支只处理一个主题。中国参考案例继续保持本地验证状态，不进入 v0.3.0 Git 提交或 Release。

## 17. 风险与应对

| 风险 | 应对 |
| --- | --- |
| Azgaar 编辑函数不是稳定全局入口 | 第一阶段源码定位和页面实测；必要时使用 UI-assisted fallback |
| 高度修改触发大范围派生数据重算 | 限制编辑掩膜和高度范围；建立 preserve/regenerate/invalidate 矩阵 |
| `Keep` 编辑跨越陆海阈值 | 拒绝执行；`Risk` 只有显式 `allow_bounded_change` + 用户批准才允许尝试 |
| `Erase` 派生数据重建产生实体变化 | 记录 rebuild/entity diff；旧实体不作为不变量 |
| `Risk` 恢复结果破坏引用 | Issue #1565 已报告并附复现；等待官方修复，不采用本地源码补丁；修复复验前阻止 v0.4.0 的稳定执行和 Release，引用不完整时 failed 并回滚 |
| biome 编辑只改变批准的陆地 cell | 解析前后 land/water，水域目标直接拒绝并回滚 |
| Relief Icons 重绘具有随机性 | 记录图标族/覆盖区域和允许差异，不比较精确坐标 |
| 海洋被误当成 biome 图标编辑 | 使用 Heightmap/OceanLayers，明确 Marine 不生成 Relief Icons |
| selector 命中错误对象 | 使用稳定 ID/解析后的 cell 集合；实体 selector 多命中立即停止，区域 selector 校验 cell 数量范围 |
| 保存失败留下半修改页面 | 只读源工件 + staging/final/review/failed 隔离 + 失败后重新加载源 `.map` |
| before/after 安全或结构不变量差异超限 | 状态写为 failed；只有结构和安全验证通过但存在允许人工处理的视觉/标签问题时才写 unresolved |
| 字体或标签测量变化 | 复用 v0.2.0 字体测量和碰撞报告 |
| Azgaar 上游 Release 更新 | 独立 `chore/update-azgaar-*` 分支重新验证，不静默升级 |

## 18. 完成标准

只有同时满足以下条件，v0.3.0 才可进入发布准备：

- Keep、Erase 两种高度图模式和地点/标签编辑均通过真实 Release 页面闭环；Risk 属于 v0.4.0，不是 v0.3.0 发布条件；
- 至少一种陆地 biome 编辑和原生 Relief Icons 重绘通过真实 Release 页面闭环；
- 页面入口、fallback 和源码证据写入编辑命令目录；
- v0.3.0 范围内的派生数据矩阵不再包含 `experiment_required`；Risk 保持 `blocked_by_upstream_restore_conflict` 并在 v0.4.0 单独追踪；
- edit-plan、selector、snapshot 和 edit-record 脚本及测试完成；
- `Keep` 的海岸线和编辑掩膜外不变量通过；`Erase` 的重建报告通过；Risk 的恢复/海岸线报告作为 v0.4.0 的发布条件；
- 地点/标签编辑使用稳定 ID，非目标对象不变；
- 高风险操作有用户确认记录；
- 失败场景能够恢复源地图；
- 武侠和日本两个案例端到端通过；
- 英文、中文输出共享同一编辑后地图；
- v0.1.0/v0.2.0 全部回归测试通过；
- 没有引入永久非目标；
- 项目所有者明确授权后才创建 Tag 和 GitHub Release。

## 19. 后续 v0.3.x 候选

只有在 v0.3.0 稳定后，再单独评估：

- 河流和湖泊直接编辑；
- 国家、文化和区域边界编辑；
- 自由海岸线和岛屿编辑；
- 多步撤销/重做；
- 复杂标签布局、旋转文字和曲线文字；
- HarfBuzz WASM 等复杂文字 shaping。

这些候选不能自动视为已承诺功能，必须重新形成需求、技术实验和验收标准。
