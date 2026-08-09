# Fantasy Map Generator Skill v0.3.0 需求基线

> 状态：Approved baseline；M1 页面调研和模块边界评审已完成，Risk 为 `reported_upstream / waiting_for_maintainer`，稳定能力转入 v0.4.0
> 本文只定义需求范围，不定义具体实现方案、依赖库或 Azgaar 页面命令。

## 1. 版本定位

v0.3.0 面向“生成地图之后继续修改地图”的场景。

v0.2.0 已经能够根据自然语言需求生成原创地图或现实国家参考地图，并输出 `.map`、PNG、英文 SVG 和中文 SVG。v0.3.0 不改变这条主流程，而是在已有地图基础上增加受控的高级编辑能力。

本版本首版范围已确定为三个编辑族：

- 地形/高度图编辑，其中每次操作必须显式选择 `Keep` 或 `Erase`；局部 `flatten` 映射为 Azgaar 的 `Align` brush；
- 陆地生物群系编辑与原生 Relief Icons 重绘；
- 地点语义与标签视觉编辑。

`Keep` 和 `Erase` 是 v0.3.0 的稳定地形处理模式；`Risk` 保留为 v0.4.0 的预留策略、解析字段和失败检测路径，不是独立的顶层模块。`place` 和 `label` 可以在 `edit-plan` 中作为不同 operation family 表达，但在产品范围中属于同一个“地点/标签”编辑族。

Risk 保留为已确认需求，但经项目所有者确认转入 v0.4.0。当前锁定 Release 的恢复算法会破坏聚落引用完整性，问题已报告给 Azgaar 上游 [Issue #1565](https://github.com/Azgaar/Fantasy-Map-Generator/issues/1565)，本项目选择等待官方修复，不修改或分发 Azgaar 本地源码补丁。Keep、Erase、生物群系/Relief Icons 和地点/标签构成 v0.3.0；Risk 的稳定实现和发布门槛属于 v0.4.0，直到官方修复进入可锁定的 Release 并通过真实页面复验。

自由绘制或无界重塑宏观海岸线、直接编辑河流湖泊、国家/文化范围等能力仍保留为后续 `v0.3.x` 候选。`Risk` 允许的受控海岸线变化转入 v0.4.0，必须由编辑计划明确声明，不能默认为无限制轮廓编辑。

核心目标是：

> 用户用自然语言描述想修改的区域，宿主智能体将需求转换为可检查的编辑计划，在同一张地图上执行局部修改，并输出修改前后记录和新的地图文件。

## 2. 典型使用场景

以下场景用于说明可能的方向。第 2.2 节中的两种稳定地形/高度图模式、生物群系/Relief Icons 编辑和第 2.3 节中的地点/标签编辑进入 v0.3.0 首版；Risk 的受控恢复策略转入 v0.4.0，其他场景先作为后续候选。

### 2.1 宏观轮廓编辑

> 后续候选，不属于 v0.3.0 首版必须范围。

- 把某个半岛拉长、缩短或改变弯曲方向；
- 调整岛屿之间的相对位置；
- 扩大或缩小一个指定区域，同时尽量保持其他区域不变；
- 在指定位置增加、删除或合并岛屿。

### 2.2 自然地理编辑

> v0.3.0 首版范围：支持可验证的地形/高度图局部编辑，并显式区分两种派生数据策略：`Keep` 以保留海岸线和既有数据为目标，`Erase` 清除并重新生成派生数据；同时支持陆地生物群系编辑和原生 Relief Icons 重绘。`Risk` 的受控恢复策略转入 v0.4.0。直接编辑河流、湖泊和气候字段仍不在范围内。

- 在指定区域增加或削弱山脉、丘陵、平原或盆地；
- 使用 `Keep` 模式进行保守局部编辑；
- 使用 `Erase` 模式允许派生数据重建，并记录地点、国家、文化等实体变化；
- `Risk` 模式的受控高风险编辑转入 v0.4.0；
- 调整河流的起点、流向或汇入的湖泊/海域（后续候选）；
- 增加、删除或调整湖泊（后续候选）；
- 修改一个区域的气候或地貌分布（后续候选）；
- 在可验证的 Heightmap 编辑入口中调整山脉、丘陵、平原或盆地等高程地形。
- 将指定陆地 cell 改为森林、针叶林、棕榈相关森林或沼泽等内置 biome，并重绘 Azgaar 原生 Relief Icons；水域不能通过 Biomes Editor 重新分配。
- 海洋形状和水陆边界继续由 Heightmap 控制；海洋深度层、底色和纹理属于 OceanLayers 显示机制，不把水域 Relief Icons 作为生物群系编辑目标。

`Keep` 不能仅凭模式名称宣称海岸线安全。真实页面允许把 cell filter 切换为 `all`，并可在 `Keep` 中把水域抬升为陆地。Skill 必须强制 `land` filter，拒绝 `all`/`water`，并在完成后比较 land count 和 coastline signature。

### 2.3 地图内容编辑

> v0.3.0 首版范围：地点和标签编辑。

- 调整指定国家、文化或区域的范围（后续候选）；
- 修改已有城市、港口、要塞、宗门等地点的名称；
- 新增、删除或移动地点坐标属于后续 `v0.3.x` 候选；
- 修改地点名称、标签语言和标签样式；
- 重新生成受影响区域的标签和验证报告。

### 2.4 现实国家参考地图的局部修改

在 `country-reference` 模式下，允许用户在保留宏观轮廓和主要岛屿布局的前提下提出局部艺术化修改。

默认只允许 `Keep`；`Erase` 必须在编辑计划中明确写出宏观轮廓政策并再次确认。若无法证明参考轮廓仍满足要求，结果只能进入 `review`，不能标记为通过。`Risk` 的对应规则转入 v0.4.0。

例如：

> 参考日本的主要岛屿布局，把关东区域改造成更宽的平原，并在北部增加一条山脉；不要改变四大岛的总体相对位置。

这类输出仍然是艺术化奇幻地图，不是 GIS 地图，也不代表现实政治边界。

## 3. 统一编辑工作流

宿主智能体应遵循以下流程：

1. 读取现有 `.map`、原始 SVG、生成记录和当前地图状态；
2. 将自然语言请求转换为结构化 `edit-plan`；
3. 解析 `heightmap_mode`、侵蚀开关、海岸线政策和预计受影响的派生域，并标记高风险操作；
4. 对有歧义或可能破坏大量内容的操作先向用户确认；
5. 在经过验证的 Azgaar Release 页面上下文中执行编辑；
6. 导出新的 `.map`、PNG、英文 SVG 和中文 SVG；
7. 运行结构、标签、字体和碰撞检查；
8. 输出修改摘要、受影响区域、未解决问题和修改前后文件路径。

Skill 不绑定 Playwright、Chrome DevTools Protocol、Selenium 或其他具体浏览器工具。宿主智能体负责提供执行通道；所有页面命令仍必须遵循“源码证据 + Release 页面实测”原则。

## 3.1 实现前可行性门槛

技术方案的第一阶段必须先验证真实 Azgaar Release `v1.124` 中的编辑闭环，而不是直接假设存在可调用的页面 API：

1. 加载已有 `.map`；
2. 定位一个明确的编辑目标；
3. 分别验证所选 `Keep` 或 `Erase` 模式的一项地形/高度图编辑，或执行地点/标签编辑；Risk 只验证其失败检测和回滚契约；
4. 让页面完成必要的派生数据重算；
5. 保存并导出 `.map`、PNG、英文 SVG 和中文 SVG；
6. 检查编辑前后不变量和输出结构。

如果某一必做编辑族没有稳定的页面入口，必须先使用有源码证据和页面实测证据的 UI-assisted/manual fallback。若 fallback 仍无法满足验收，则该能力和 v0.3.0 发布保持阻塞，并请求项目所有者重新确认范围；实现者不得自行将已确认的必做能力静默降级为后续候选。

当前 Release 明确不支持的行为必须记录为不支持；只有项目所有者重新确认范围后，才能调整版本边界。

不得使用未经验证的 `generateMap()`、`editMap()` 或其他猜测 API 作为验收依据。

## 4. 编辑计划的最小字段（候选）

具体 schema 在技术方案阶段确定，初版至少应能表达一个源地图上的、可定位且可审查的编辑计划：

```yaml
schema_version: "0.3"
plan_id: example-edit-001
requested_at: 2026-08-04T12:00:00+08:00
request:
  user_text: "用户的自然语言编辑要求"
  agent_inferences: []
source:
  map: path/to/input.map
  svg: path/to/input.svg # 缺失时必须在修改前重新导出或明确拒绝
  svg_policy: reexport_if_missing | reject_if_missing
mode: original | country-reference
operations:
  - id: operation-001
    family: terrain | biome | place | label
    action: adjust_height | flatten | smooth | paint_biome | regenerate_relief_icons | rename_place | move_label | update_label_text | update_label_style
    target:
      selector: cell_ids | bbox_percent | burg_id | native_label_id | added_label_id | custom_label_id
      subtype: terrain_region | biome_region | place | native_label | added_label | custom_label
      value: string | array
      min_cells: int # 区域 selector 使用
      max_cells: int # 区域 selector 使用
      expected_matches: int # 实体 selector 使用
    parameters:
      heightmap_mode: keep | erase | risk
      allow_erosion: boolean
      coastline_policy: preserve | allow_bounded_change
      derived_data_expectation: preserve | regenerate | restore_best_effort | manual_review
      expected_affected_domains: [string]
    preserve:
      - string
    risk: low | medium | high
confirmation:
  required: true
  status: pending | approved | rejected
  user_acknowledged_at: datetime | null
  plan_hash: sha256:...
outputs:
  staging_directory: path/to/staging
  final_directory: path/to/final
  review_directory: path/to/review
  failed_directory: path/to/failed
  map: output.map
  png: output.png
  svg_en: output.en-US.svg
  svg_zh: output.zh-CN.svg
```

v0.3.0 的一个 `edit-plan` 只针对一张源地图，不支持跨多个地图的批量处理。目标必须能通过稳定 selector 唯一定位；无法唯一定位时必须停止并向用户确认，禁止猜测或模糊命中。

自然语言仍然是用户入口；`edit-plan` 是宿主智能体内部使用的可审查中间表示，不要求普通用户手工编写。

## 5. 数据安全与可恢复性要求

- 编辑前必须保留原始 `.map` 和原始 SVG，不得覆盖唯一副本；
- 每次编辑必须记录输入文件、时间、seed/mapId（如可取得）、编辑操作和输出文件；
- 编辑失败时不得删除或破坏原始地图；
- 对高风险操作应先展示编辑摘要，并等待用户确认；
- 记录中应区分“用户明确要求”“智能体推断”和“页面实测结果”；
- 现实国家参考模式继续遵守 v0.2.0 的来源记录、风险提示和非 GIS 免责声明。
- 本地实验目录只能在证据报告和哈希已归档、项目文档不再依赖原目录、且项目所有者明确授权后删除；测试、清理脚本和里程碑不得自动删除实验目录。

### 5.1 输入与输出工件契约

- `source_map` 是必需输入；`source_svg` 如果缺失，必须在任何修改前从源地图重新导出，或明确拒绝本次编辑；
- 原始输入放在只读源目录，编辑结果放在新的输出目录，不覆盖源文件；
- 输出目录至少包含 `before/`、`after/` 或等价的可追溯结构，并包含 `edit-plan` 和 `edit-record`；
- `seed`、编辑前 `mapId` 和编辑后 `mapId` 必须记录；如果某个值在页面中不可取得，必须记录 `unavailable` 及原因；
- 英文和中文输出必须共享同一份编辑后地图几何、seed、编辑后 mapId 和坐标。

### 5.2 派生数据与失败回滚

技术方案必须为每一种 v0.3.0 首版编辑定义派生数据策略；v0.4.0 的 Risk 预留策略也在此记录，不能被误认为 v0.3.0 稳定能力：

| 编辑对象 | 可能受影响的派生数据 | 处理要求 |
| --- | --- | --- |
| `Keep` 高度图 | 海岸线、河流、湖泊、生物群系、文化、聚落和标签 | 以保留为目标；强制 land filter，并用快照验证海岸线、编辑掩膜外不变量和已知经济字段例外 |
| `Erase` 高度图 | 河流、湖泊、温度、降水、生物群系、文化、国家、聚落、路线和经济数据 | 清除并重建；旧实体 ID、名称和数量不视为不变量 |
| `Risk` 高度图（v0.4.0） | 海岸线、河流、湖泊、生物群系、文化、国家、聚落、路线和经济数据 | 等待官方修复；复验时尽力恢复，允许 `manual_review`，但实体引用冲突必须 `failed` 并回滚，不得把未确认结果标记为 `pass` |
| 生物群系/Relief Icons | `pack.cells.biome`、terrain 图标层、图标族和随机位置 | `paint_biome` 只作用于经解析的陆地 cell；`regenerate_relief_icons` 重新绘制原生图标；v1.124 页面已验证水域拒绝、保存/重载和 SVG/PNG 导出；图标精确坐标属于允许差异 |
| 地点/标签 | SVG 标签、标签碰撞报告和本地化映射 | 只更新受影响标签，并保留原生标签完整性 |

页面部分修改失败时，必须重新加载未修改的源 `.map` 或使用事务式临时副本恢复页面状态；不得把半成品当作成功输出。失败结果应明确标记为 `failed` 或 `unresolved`，并记录原因。

v0.4.0 `Risk` 的后置校验必须覆盖活动聚落的 cell 唯一性和 `burg.cell -> pack.cells.burg[cell] -> burg.i` 双向一致性。缺少 old→new 映射但结构和引用仍完整时可以进入 `unresolved`；重复占用、反向引用丢失或其他悬空引用属于结构失败，必须进入 `failed` 并重新加载源地图。

## 6. v0.3.0 初版建议范围

为了避免版本再次过度膨胀，建议第一版只承诺以下能力：

### 必须实现

- 基于已有 `.map` 的单次编辑流程；
- `Keep`、`Erase` 两种模式各至少有一项经过 Release 页面验证的地形/高度图局部编辑；`Risk` 转入 v0.4.0；
- `Keep` 模式下的 `adjust_height`、`flatten`（Azgaar `Align` brush）和局部 `smooth` 均经过 Release 页面验证；强制 land filter，且不得跨越陆海阈值；
- 至少一项森林、针叶林或沼泽等陆地 biome 编辑经过 Release 页面验证，并完成原生 Relief Icons 重绘、保存/重载和 SVG/PNG 导出；
- 至少一种经过 Release 页面验证的地点或标签编辑；
- 编辑计划和编辑记录；
- 原始文件保留和失败可恢复；
- 编辑后重新导出四类主要结果：`.map`、PNG、英文 SVG、中文 SVG；
- 至少两个案例：一个原创武侠地图，一个日本参考地图；
- 回归 v0.2.0 的 YAML、字体、碰撞和本地化测试。

上述“必须实现”不因上游缺陷自动降级。Risk 已经由项目所有者明确调整为 v0.4.0 外部阻塞项，不阻止 v0.3.0 的其余模块开发或发布。

### 可以暂缓到 v0.3.x

- 河流和湖泊的直接编辑；
- 国家、文化或区域范围编辑；
- 任意复杂的海岸线自由绘制或无界轮廓重塑；
- 多步撤销/重做历史；
- 自动识别用户自然语言中的地图坐标；
- 标签自动避让地形、河流和所有原生地图元素；
- 复杂文字 shaping、旋转文字和曲线文字；
- 一次请求同时编辑大量互相依赖的区域。

## 7. 明确不在任何版本范围内

以下内容继续保持永久非目标：

- CLI 封装；
- MCP 或 REST API；
- 在线地图托管；
- Skill 自带的批量处理引擎；
- 多人协作和在线协同编辑；
- GIS 级别的精确边界编辑或政治地图生产。

宿主智能体可以自行派发多个独立任务并行处理，但不由本 Skill 提供批处理或协作服务。

## 8. 验收标准草案

只有同时满足以下条件，v0.3.0 才算完成：

- 用户可以用自然语言提出一个局部地图编辑请求；
- 智能体能生成可审查的 `edit-plan`，并明确保留项和受影响范围；
- Keep、Erase 两种高度图模式、一项陆地 biome/Relief Icons 编辑和一种地点/标签编辑都能在真实 Azgaar Release 页面中完成；
- `Erase` 的派生数据重建结果有独立记录；Risk 的恢复/海岸线风险、引用冲突失败和 bounded-change 案例转入 v0.4.0 发布门槛；
- biome 编辑记录包含目标 cell、before/after biome ID、图标族摘要和随机重绘差异；水域拒绝和海洋 Heightmap/OceanLayers 边界有独立记录；
- 每个目标都能通过稳定 selector 唯一定位；无法定位时必须停止并请求确认；
- 编辑不会破坏编辑目标之外的已声明不变量；不变量和允许差异必须有自动检查记录；
- 原始 `.map`、原始 SVG 和编辑后文件均可追溯；
- 编辑记录包含操作、目标 selector、确认状态、结果、警告、失败原因和 unresolved 项；
- 中英文 SVG 共享同一张编辑后地图的几何、seed、编辑后 mapId 和坐标；
- 页面编辑失败时能恢复源地图，且不会把半成品标记为成功；
- v0.2.0 全部回归测试继续通过；
- 至少两个真实案例通过结构检查和人工视觉检查；
- 不引入 CLI、MCP、REST API、在线托管、批量引擎或多人协作功能。

## 9. 需要项目所有者确认的事项

请先确认以下方向，技术方案再据此展开：

1. ✅ v0.3.0 的核心是“对已经生成的地图进行局部修改”，而不是重新生成整张地图。
2. ✅ 第一优先级是“Keep/Erase 地形编辑 + 陆地 biome/Relief Icons 编辑 + 地点/标签编辑”；Risk 稳定编辑转入 v0.4.0，暂缓自由绘制或无界重塑海岸线。
3. ✅ 高风险编辑必须先展示摘要并等待用户确认。
4. ✅ 每次编辑都保留原始文件，并生成新的输出目录。
5. ✅ 日本参考案例继续作为现实国家参考案例，原创武侠地图作为原创案例。

需求方向已经确认。M1 已依据 Azgaar UI 工作流、共享数据、派生副作用和 Skill 自然语言流程完成模块边界评审，结论见 [`editing-module-boundary-review.md`](../skill/fantasy-map-generator-skill/references/editing-module-boundary-review.md)。`Erase` 和 `Risk` 的具体实体变化、跨海岸行为和 `allow_erosion` 组合继续以真实证据为准；Risk 的上游缺陷状态变化必须重新核验，不能根据 Issue 状态或源码提交记录直接宣称可用。
