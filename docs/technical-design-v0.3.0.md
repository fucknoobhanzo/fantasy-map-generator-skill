# Fantasy Map Generator Skill v0.3.0 技术方案

> 状态：Draft，等待独立评审和项目所有者确认  
> 版本：`v0.3.0`  
> 项目：`fantasy-map-generator-skill`  
> 需求基线：[`requirements-v0.3.0.md`](requirements-v0.3.0.md)  
> Azgaar 基线：Release `v1.124`，commit `15853d2ab92aa1f3caf7ee65bfd6d9f90bdce18e`

## 1. 文档定位

本文件描述 v0.3.0 的高级地图编辑方案。v0.1.0 和 v0.2.0 的生成、现实国家参考、双语 SVG、字体测量和标签碰撞能力继续有效；v0.3.0 只增加“基于已有 `.map` 进行受控局部编辑”的能力。

本方案不假设 Azgaar 已暴露稳定编辑 API。所有页面编辑入口必须满足：

1. 能在锁定的 Release 源码中定位；
2. 能在真实 Release 页面中调用或通过 UI 闭环完成；
3. 能保存、重新加载和导出；
4. 能记录副作用和失败回滚方式。

## 2. 已确认范围

v0.3.0 首版只实现两个编辑族：

1. 地形/高度图局部编辑；
2. 地点/标签编辑。

首版不承诺：

- 自由绘制或重塑海岸线；
- 直接编辑河流和湖泊；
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

在实现脚本前必须完成以下实验。实验失败时按第 5.6 节缩减范围，不能直接进入正式开发。

### 5.1 实验 A：加载与状态快照

目标：验证已有 `.map` 能在 Azgaar Release `v1.124` 中加载，并取得用于定位和比较的运行时状态。

检查项：

- 加载前后 `mapId`、seed、`pack.cells`、`pack.burgs` 等候选状态；
- 当前地图尺寸、SVG viewBox 和原生标签分组；
- 保存并重新加载后标识符是否稳定；
- 页面加载失败时能否安全回到初始页面。

成功标准：能形成 `before-snapshot.json`，至少记录 mapId、seed、目标 selector 所需标识符、地形摘要、地点摘要和 SVG 结构摘要。

### 5.2 实验 B：有限区域地形/高度图编辑

目标：验证只在指定陆地区域内调整高度，不跨越陆海阈值，不改变海岸线拓扑。

候选入口包括 Heightmap Editor 的 UI 流程及其源码中实际调用的函数。候选函数名称不能直接写入正式目录，必须经过页面实测。

最小实验：

1. 用 `cell_ids` 或百分比矩形定位一小块陆地区域；
2. 对目标区域执行有限高度增减、平滑或平整；
3. 禁止目标单元跨越陆海阈值；
4. 完成页面要求的确认或退出流程；
5. 记录河流、湖泊、生物群系、聚落和标签是否发生变化；
6. 保存并重新加载结果。

成功标准：目标区域高度发生预期变化，编辑掩膜之外的高度值符合允许差异，地图可重新加载并导出。

### 5.3 实验 C：地点/标签编辑

首版优先验证安全、可定位的现有对象编辑：

- 修改已有地点名称；
- 修改地点标签位置；
- 修改自定义标签文本、语言或样式。

新增、删除地点和改变地点所属国家等能力不作为首版验收项。

成功标准：目标通过稳定 ID 唯一定位，修改后原生标签结构未损坏，英文和中文映射均可重新生成。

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
| 入口不稳定或副作用不可控 | 从 v0.3.0 必须范围降级 |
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
      smoothing: conservative
      forbid_land_water_transition: true
    preserve:
      - macro_outline
      - major_island_layout
      - outside_edit_mask
    risk: high
confirmation:
  required: true
  status: approved
  user_acknowledged_at: "2026-08-02T20:02:00+08:00"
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
- 首版只接受 `terrain`、`place`、`label`；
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

1. 对 `schema_version`、源文件 hash、mode、operations、selector、参数、preserve、风险等级、staging/final/review/failed 目录和四类最终输出路径做规范化序列化；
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
- `custom_label_id`；
- 名称只用于辅助搜索，不能单独作为最终 selector。

地点/标签 selector 必须同时声明 target subtype：`place`、`native_label` 或 `custom_label`。同一个 action 在不同 subtype 上必须分别记录页面入口和副作用，不能共用未经验证的派生数据结论。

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

首版候选动作：

- `adjust_height`：按有限 delta 调整目标 cell；
- `flatten`：将目标区域收敛到指定高度区间；
- `smooth`：对目标区域执行保守平滑。

限制：

- 默认禁止陆地单元变成水域或水域变成陆地；
- 默认禁止改变宏观轮廓和岛屿数量；
- 操作前后必须记录目标 cell 的高度摘要和 hash；
- 如果必须重算派生数据，按第 9 节策略执行。

### 8.2 地点/标签

首版候选动作：

- `rename_place`；
- `move_label`；
- `update_label_text`；
- `update_label_style`。

新增、删除和移动地点坐标属于高风险扩展，只有实验充分且用户再次确认范围时才进入 v0.3.x。

## 9. 派生数据策略

每项实际页面命令必须记录以下策略之一：

- `edited`：该字段就是本次操作的目标，按 before/after 记录变化；
- `preserve`：页面和输出中保持原值；
- `regenerate`：由真实 Azgaar 流程重新生成；
- `invalidate`：当前结果不能继续使用，必须停止；
- `manual_review`：自动验证不足，需要用户或多模态宿主检查；
- `experiment_required`：仅允许出现在 M1 实验矩阵中，不能进入正式实现。

M1 实验前的门槛矩阵如下。`experiment_required` 表示该项只能在 M1 中验证，不能进入 M2 正式实现：

| 编辑操作 | 高度 | 海岸线 | 河流/湖泊 | 生物群系 | 文化/国家 | 地点 | 原生标签 | 自定义标签 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `adjust_height` | edited | preserve | experiment_required | experiment_required | experiment_required | experiment_required | experiment_required | experiment_required |
| `flatten` | edited | preserve | experiment_required | experiment_required | experiment_required | experiment_required | experiment_required | experiment_required |
| `smooth` | edited | preserve | experiment_required | experiment_required | experiment_required | experiment_required | experiment_required | experiment_required |
| `rename_place` / target=`place` | preserve | preserve | preserve | preserve | preserve | edited | experiment_required | experiment_required |
| `move_label` / target=`native_label` | preserve | preserve | preserve | preserve | preserve | preserve | edited | experiment_required |
| `move_label` / target=`custom_label` | preserve | preserve | preserve | preserve | preserve | preserve | preserve | edited |
| `update_label_text` / target=`native_label` | preserve | preserve | preserve | preserve | preserve | preserve | edited | experiment_required |
| `update_label_text` / target=`custom_label` | preserve | preserve | preserve | preserve | preserve | preserve | preserve | edited |
| `update_label_style` / target=`native_label` | preserve | preserve | preserve | preserve | preserve | preserve | edited | experiment_required |
| `update_label_style` / target=`custom_label` | preserve | preserve | preserve | preserve | preserve | preserve | preserve | edited |

M1 完成时必须用真实策略替换所有 `experiment_required`。只要仍有 `experiment_required`，M2-M4 就不得开始，Release 也不得创建。

## 10. 快照与不变量比较

新增页面快照契约，不要求直接解析完整 `.map` 二进制/文本格式。宿主智能体在同一页面上下文提取必要状态，保存为 JSON。

### 10.1 before/after snapshot

至少包含：

- Azgaar Release、commit、应用版本；
- seed、编辑前/后 mapId；
- 地图尺寸和 viewBox；
- 目标 selector 和 resolved IDs；
- 目标 cell 高度摘要；
- 编辑掩膜外的采样或完整 hash；
- 地点 ID、名称、坐标摘要；
- SVG 原生分组和自定义标签分组摘要。

### 10.2 不变量

首版至少检查：

- 海岸线拓扑和主要岛屿数量不变；
- 地形编辑掩膜外高度差异在实验确定的容差内；
- 非目标地点的 ID、名称和坐标不变；
- 原生 SVG 关键分组仍存在；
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

## 12. 仓库结构调整

候选新增文件：

```text
docs/
  requirements-v0.3.0.md
  technical-design-v0.3.0.md

skill/fantasy-map-generator-skill/
  references/
    edit-plan-schema.md
    editing-command-catalog.md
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

`SKILL.md` 只增加核心编辑流程和何时读取上述 references；详细 schema、命令和恢复步骤放在 references 中，避免主 Skill 过长。

## 13. 脚本职责

### 13.1 `edit-plan-parser.mjs`

- 读取 JSON/YAML；
- 校验首版操作族、风险确认和输出目录；
- 输出统一对象；
- 不操作浏览器或地图。

### 13.2 `selector-resolver.mjs`

- 解析由页面快照提供的 cell、地点和标签索引；
- 将百分比区域转换为稳定 ID 集合；
- 输出 `resolved`/`ambiguous`/`not_found`/`unsupported`；
- 不允许名称模糊匹配直接进入执行。

### 13.3 `compare-map-snapshots.mjs`

- 比较 before/after 快照；
- 检查编辑掩膜外不变量；
- 生成机器可读差异和人工摘要；
- 不尝试完整解析或修改 `.map`。

### 13.4 `write-edit-record.mjs`

- 汇总计划、确认、执行、快照、验证和输出；
- 使用固定状态枚举；
- 不把 unresolved 结果写成 pass。

## 14. 测试策略

### 14.1 静态和单元测试

- JSON/YAML edit-plan 正常输入；
- 缺字段、错误操作族、相同输入输出目录；
- 高风险操作未确认；
- selector 唯一命中、零命中、多命中；
- bbox 百分比边界、非空多 cell 集合和 cell 集合确定性；
- 实体 selector 多命中必须停止，但区域 selector 多 cell 必须允许；
- native_label、custom_label 和 place 三种 target subtype 的矩阵分支；
- 计划在批准后修改 selector、参数、源文件或输出路径时 hash 不匹配并拒绝执行；
- `source.svg` 缺失时的重新导出和拒绝两种路径；
- source/staging/final/review/failed 任意两者经 realpath 解析为同一路径时拒绝；
- staging 验证失败后不得生成 final，失败产物进入隔离目录；
- 派生数据矩阵仍有 `experiment_required` 时阻止 M2；
- seed/mapId unavailable 时必须包含原因；
- 用户请求、智能体推断和页面证据分层记录；
- before/after 不变量 pass/fail；
- edit-record 四种状态；
- Windows 路径、空格和 UTF-8 中文。

### 14.2 真实页面集成测试

必须在 Azgaar Release `v1.124` 页面验证：

- 加载现有 `.map`；
- 提取 before snapshot；
- 执行有限地形编辑；
- 执行地点或标签编辑；
- 保存、重新加载和导出；
- 保存后重新加载时验证 selector 所需 ID 的稳定性或记录映射变化；
- 提取 after snapshot；
- 验证失败回滚。

### 14.3 端到端案例

#### 原创武侠案例

- 从已验证的原创地图创建只读源工件；
- 在指定陆地区域增加或削弱一段山地；
- 修改一个宗门或城市名称/标签；
- 验证未修改区域、双语输出和记录。

#### 日本参考案例

- 继续使用日本宏观轮廓和四大岛布局；
- 在不改变海岸线的前提下调整一个陆地区域的高度；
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
- 明确每个编辑族的稳定入口、fallback 和派生数据策略。

### M2：数据契约和纯脚本

- 实现 edit-plan parser；
- 实现 selector resolver；
- 实现 snapshot comparison 和 edit-record；
- 完成单元测试。

### M3：地形/高度图编辑闭环

- 真实页面执行；
- 高风险确认；
- 保存、重载、导出和回滚；
- 完成武侠案例的地形编辑。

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

该分支只允许提交源码定位、真实页面实验、命令目录、派生数据矩阵和验证证据，不实现正式功能。M1 通过并合并回 `main` 后，才能从最新 `main` 创建：

```text
feat/v0.3.0-editing-foundation
feat/heightmap-editing
feat/place-label-editing
feat/edit-validation
docs/v0.3.0
```

所有 topic branch 都从当时最新的 `main` 创建并逐个通过 PR 合并，不从长期 foundation 分支继续分叉。`feat/v0.3.0-editing-foundation` 只负责已验证后的数据契约和公共脚本骨架，合并后立即结束。

一个分支只处理一个主题。中国参考案例继续保持本地验证状态，不进入 v0.3.0 Git 提交或 Release。

## 17. 风险与应对

| 风险 | 应对 |
| --- | --- |
| Azgaar 编辑函数不是稳定全局入口 | 第一阶段源码定位和页面实测；必要时使用 UI-assisted fallback |
| 高度修改触发大范围派生数据重算 | 限制编辑掩膜和高度范围；建立 preserve/regenerate/invalidate 矩阵 |
| 编辑跨越陆海阈值改变海岸线 | 首版默认禁止，检测到后拒绝执行 |
| selector 命中错误对象 | 使用稳定 ID/解析后的 cell 集合；实体 selector 多命中立即停止，区域 selector 校验 cell 数量范围 |
| 保存失败留下半修改页面 | 只读源工件 + staging/final/review/failed 隔离 + 失败后重新加载源 `.map` |
| before/after 安全或结构不变量差异超限 | 状态写为 failed；只有结构和安全验证通过但存在允许人工处理的视觉/标签问题时才写 unresolved |
| 字体或标签测量变化 | 复用 v0.2.0 字体测量和碰撞报告 |
| Azgaar 上游 Release 更新 | 独立 `chore/update-azgaar-*` 分支重新验证，不静默升级 |

## 18. 完成标准

只有同时满足以下条件，v0.3.0 才可进入发布准备：

- 两个首版编辑族均通过真实 Release 页面闭环；
- 页面入口、fallback 和源码证据写入编辑命令目录；
- 派生数据矩阵不再包含 `experiment_required`；
- edit-plan、selector、snapshot 和 edit-record 脚本及测试完成；
- 地形编辑不改变海岸线拓扑，编辑掩膜外不变量通过；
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
