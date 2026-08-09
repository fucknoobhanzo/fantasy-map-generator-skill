# Azgaar v1.124 编辑命令目录（M1 实验记录）

> 状态：M1 调研与模块边界评审已完成；Keep、Erase、Biome/Relief Icons 和标签边界已有真实页面证据，Risk 为 `reported_upstream / waiting_for_maintainer`
>
> 验证日期：2026-08-03 至 2026-08-07
>
> Release 基线：`v1.124` / commit `15853d2ab92aa1f3caf7ee65bfd6d9f90bdce18e`
>
> 页面显示版本：`1.125.0`。这是该 Release 标签的应用版本，不是另一个未经确认的上游版本。

工件哈希和证据边界见 [editing-evidence-index.md](editing-evidence-index.md)。大型 `.map`、SVG 和 PNG 只保留为外部实验工件，不提交到 Skill 仓库。

## 目录

- [结论](#结论)
- [运行时暴露结果](#运行时暴露结果)
- [命令目录](#命令目录)
- [失败与回滚记录](#失败与回滚记录)
- [M1 门槛判断](#m1-门槛判断)

## 结论

v1.124 的编辑能力可以通过可重复的页面 UI 流程完成，但不能把 `pack`、`grid`、保存函数或编辑控制器当作稳定的页面级 JS API。源码中存在部分全局对象和旧式脚本入口，真实页面测试却没有得到可依赖的 `window.pack`、`window.grid`、`window.Services` 或 `window.Controllers`。

因此，v0.3.0 首版应采用：

- 宿主智能体负责操作同一个 Azgaar 页面；
- Skill 提供稳定的 UI-assisted 操作契约和验证步骤；
- 高度图稳定编辑必须显式选择 `Keep` 或 `Erase`，不能把两种模式的副作用混为一谈；`Risk` 只保留 v0.4.0 预留的解析和失败检测契约；
- 正式脚本不得猜测或直接调用未验证的闭包函数；
- 后续若要支持页面 JS 命令，必须另做运行时注入实验并记录版本边界。

## 运行时暴露结果

| 检查项 | 页面结果 | 结论 |
| --- | --- | --- |
| `window.pack` | `undefined` | 不能作为稳定命令输入 |
| `window.grid` | `undefined` | 不能作为稳定命令输入 |
| `window.HeightmapGenerator` | `undefined` | 源码存在赋值，但页面调用通道不可依赖 |
| `window.saveMap` / `window.uploadMap` | `undefined` | 使用 UI 保存/加载流程 |
| `window.mapId` | 页面自动化读取未得到稳定值 | 不作为唯一快照标识 |
| `Tools > Heightmap` | 可打开 | UI-assisted 入口通过 |
| `Tools > Burgs` | 可打开，显示 `753 of 753` | UI-assisted 入口通过 |

## 命令目录

### 1. 加载已有 `.map`

- 页面入口：`Tools` 面板 → `Load` → `machine` → 选择 `.map` 文件。
- 源码证据：`public/modules/io/load.js:40`、`public/modules/io/load.js:113`。
- 页面证据：加载外部 M1 基线 `.map` 后出现 `Map is successfully loaded`，地图重新渲染并显示地点列表。该大型基线不在仓库内；逻辑工件名和哈希记录在证据索引中。
- 可重复性：通过页面文件选择器可重复执行。
- 失败行为：选择非地图文件时出现 `Invalid file`，提示 `The file does not look like a valid save file`；当前页面状态保持不变。
- 状态：`pass`（UI-assisted）。

### 2. 有限区域高度图编辑

- 页面入口：`Tools` → `Heightmap` → `Keep` → `Paint Brushes`。
- 画笔：选择 `brushRaise`，`Cells to change` 设为 `only land cells`。
- 源码证据：
  - `public/modules/ui/heightmap-editor.js:3`：`editHeightmap`；
  - `public/modules/ui/heightmap-editor.js:53`：进入编辑模式；
  - `public/modules/ui/heightmap-editor.js:854`：按选中单元调整高度；
  - `public/modules/ui/heightmap-editor.js:167`：完成编辑；
  - `public/modules/ui/heightmap-editor.js:286`：`Keep` 模式恢复派生数据。
- 页面证据：单元 `3566` 在编辑前显示高度 `30`，一次小范围笔刷拖动后显示 `35`；撤销按钮变为可用；退出编辑后重新打开并定位该单元，仍显示 `35`。
- 安全观察：Keep 默认使用 land filter，但页面不会可靠禁止切换为 `all`。反例实验把 8 个水域 cell 从 `17–19` 改为 `20`，land count `2919→2927`。Skill 必须强制 land filter、拒绝 `all`/`water`，并在完成后比较 land count 和 coastline signature。
- before/after 快照：10,011 个高度单元仅 `3566: 30→35`，其余 10,010 个不变；陆地单元数前后均为 3,960；33 个海岸线 feature 和 8 个湖泊 feature 引用保持；河流、湖泊、生物群系、文化、国家、地点 ID/名称/坐标数组保持。
- 副作用：states 的税收/国库、burgs 的经济字段、markets/deals 出现加载/保存时的经济变化，不能宣称所有字段完全 preserve，必须写入 `manual_review` 或 side-effect 记录。
- `flatten` 映射：Azgaar 没有名为 Flatten 的局部工具；Skill 的 `flatten` 必须映射为 `Align` brush。实测 10 个 cell 收敛到 anchor 高度，Undo/Redo hash 可恢复，且 storage 保存重载后 grid/pack hash 和实体计数恢复。
- `smooth`：局部 Smooth 实测使相邻高度平均绝对差和区域高度范围下降，Undo/Redo 可恢复。拖动事件受时间戳节流影响，验收检查编辑范围、粗糙度下降和陆海阈值，不要求跨运行逐 cell hash 完全相同。
- no-op：页面显示 `Cells changed: 0` 时记录为 `no-op/review`，不能标记为成功编辑。
- 状态：`pass`（Keep 下的最小 `adjust_height`、Align/flatten 和局部 Smooth 页面流程）；只支持 land filter，经济字段仍需显式 side-effect 记录。

### 3. 高度图 `Erase` 模式

- 页面入口：`Tools` → `Heightmap` → `Erase` → 高度图编辑工具。
- 源码证据：`public/modules/ui/heightmap-editor.js:26-49` 的模式说明和按钮；`:192-194` 的 finalize 分支；`:216-282` 的 `regenerateErasedData()`。
- 源码语义：页面会清除并重新生成 OceanLayers、温度/降水、河流、生物群系、文化、聚落、国家、省、宗教、路线、市场和冰等派生模块。
- 页面证据：同一 Release 的 before/after 实验已完成。两份 `.map` 都是页面版本 `1.125.0`、seed `135111970`，并使用同一 map ID。`regenerateErasedData()` 清理并重新生成大量派生模块；after 文件可重新加载，页面显示 563 个 burg labels 和 373 条 river paths，无控制台错误，并成功导出有效 SVG/PNG。
- 回滚：重新加载同 Release 的 before 工件后，数据数组和 370 条 river paths 恢复，结论为 `data-pass / visual-partial`。before 工件本身的 `burgLabels` 组为空，因此不能用它证明完整视觉回滚。
- `allowErosion` 边界：该控制值不写入 `.map`，且实验未在 finalize 前记录历史值；不得从重载后的 checkbox 或一格高度差推断当时设置。
- 正式快照契约：after 必须写入 `execution_evidence[operation_id]`，包含实际 filter、finalize 前捕获的 `allow_erosion`、finalize/reload、四件套导出和 data/visual rollback 状态；缺少历史值或失败的结构检查不得进入 `final`。
- 状态：`pass_with_limitations`（同 Release 重建、保存、重载、SVG/PNG 导出和数据回滚通过；完整视觉回滚与 `allowErosion` 历史值仍需后续工件验证）。

### 4. 高度图 `Risk` 模式

- 页面入口：`Tools` → `Heightmap` → `Risk` → 高度图编辑工具。
- 源码证据：`public/modules/ui/heightmap-editor.js:27-47` 的风险提示；`:167-205` 的 finalize 分支；`:293-494` 的 `restoreRiskedData()`。
- 页面执行证据：入口、单 cell 编辑、finalize、保存和失败后重载源地图都可重复执行；页面无报错和文件可保存不代表结构完整。
- 同一 Chanland 基线的四轮验证均失败：跨海岸 cell `776: 22→17`，以及 cell `3133: 26→16`、cell `3275: 22→12`、内陆 cell `4161: 100→99`。后三轮都会把 burg `169` 和 `567` 映射到同一个新 pack cell，并由后写入的 `567` 覆盖反向引用。
- 独立基线验证仍失败：Armantvil 使用 `allowErosion: true` 做内陆 cell `4194: 51→49` 后，burg `16` 和 `517` 冲突；较低聚落密度的 Bolsbach 做内陆 cell `3540: 71→70` 后，burg `26` 和 `76` 冲突。两轮河流引用检查通过，但聚落双向引用失败。
- 聚落源码原因：`:361` 的 `reGraph()` 会重建 pack cells；`:374` 清空 `pack.cells.burg`；`:425-430` 逐 burg 按坐标选择最近陆地 cell 后直接写入，未检查 cell 已占用，也没有次近可用 cell fallback。结果是后写入者覆盖 `pack.cells.burg[cell]`，先写入 burg 的 `burg.cell` 成为悬空反向引用。
- 河流源码原因：`allowErosion: false` 时只把旧 `r/fl/conf` 按 grid 映射回新 pack cells，没有同步重映射 `pack.rivers[*].cells`。至少一轮 finalize 在 `drawRivers()` → `Rivers.addMeandering()` 中读取无效 pack cell point，出现 `TypeError: undefined is not iterable`。`allowErosion: true` 会重新生成河流，可避开该错误，但不能解决聚落冲突。
- 判定规则：重复 burg cell、反向引用覆盖或其他悬空引用属于结构失败，必须 `failed` 并回滚；页面无报错和文件可导出不能把结果升级为 `review` 或 `pass`。
- 上游状态：缺陷已提交为 [Azgaar Issue #1565](https://github.com/Azgaar/Fantasy-Map-Generator/issues/1565)，最小复现地图和哈希见[附件评论](https://github.com/Azgaar/Fantasy-Map-Generator/issues/1565#issuecomment-5217509231)。截至 2026-08-07，Issue 仍为 Open。
- `master` 复核：截至 2026-08-07，GitHub `master` commit `918c65227dd409b7f7687c969b4c15adccf3e609` 的实现已迁移到 `src/controllers/heightmap-editor.ts`，但 `findBurgCell()` 只选择最近陆地 cell，随后仍直接执行 `pack.cells.burg[b.cell] = b.i`，没有占用检查；不能把未发布的 `master` 视为已修复。
- 当前支持边界：只把 Risk 记录为可进入、可执行、可检测失败并可回滚的实验路径；不把它声明为稳定编辑能力。本项目不采用本地 Azgaar 源码补丁，等待上游维护者处理；不再通过更换普通地图或 cell 盲试。
- 状态：`failed_case_recorded` / `reported_upstream` / `waiting_for_maintainer` / `local_patch_not_selected`。Risk 不属于 v0.3.0 发布条件，稳定能力转入 v0.4.0。

### 5. 地点改名

- 页面入口：`Tools` → `Burgs` → 目标行的编辑图标 → `Edit Burg` → `#burgName`。
- 稳定定位：实验使用 `#burgsBody > div[data-id="2"]`，不是名称模糊搜索。
- 源码证据：`public/modules/ui/burg-editor.js:2`、`:122`。
- 页面证据：地点 ID `2` 从 `Krar` 改为 `Krar M1 Edited`；原生标签 `#burgLabel2` 同步更新。
- 状态：`pass`（UI-assisted）。

### 6. 地点移动及标签位置同步

- 页面入口：`Edit Burg` → `#burgRelocate` → 点击地图目标位置。
- 源码证据：`public/modules/ui/burg-editor.js:348`、`:368`。
- 页面证据：
  - 首都 ID `2` 移动到其他国家单元时被页面拒绝，并显示 `Capital cannot be relocated into another state!`；
  - 非首都地点 ID `276` 移动成功，`#burg276` 和 `#burgLabel276` 的 `x/y` 均更新为目标位置 `500/300`。
- 安全观察：首都保护规则是页面自身的高风险约束，Skill 仍需在执行前进行计划确认。
- 状态：`pass`（非首都；UI-assisted，作为 M1 实验事实保留）。按需求基线，地点坐标移动暂不纳入 v0.3.0 首版验收。

### 7. 原生标签、`addedLabels` 与导出叠加标签

- 源码入口：`public/modules/ui/labels-editor.js:2` 的 `editLabel`。
- 源码支持：文本修改、标签偏移、相对字号、字距和拖动标签均有函数实现。
- 页面实验：真实 `stateLabel1` 的 `<text><textPath><tspan>` 点击后稳定打开 `#labelEditor`；文字、换行、offset、相对字号和组级样式均可修改。
- 页面新增标签实验：`Tools → Add → Label` 创建 `addedLabels` 后，点击其 `tspan` 可稳定修改文字、拖动路径和组级样式。`addedLabels` 会进入 `.map` 内嵌 SVG，并可由 Azgaar 继续编辑。
- 源码证据：`public/modules/ui/editors.js:15-27` 只对 labels 组内的 `tspan` 触发编辑；`public/modules/ui/labels-editor.js:2-23, 87-95, 184-196, 299-305, 381-407`；`public/modules/ui/tools.js:642-707`。
- Burg 语义边界：Burg 改名同时更新 `pack.burgs` 和 burg label。直接修改 State label 文案只改变视觉层；重新生成 State Labels 后会被 `pack.states` 中的名称覆盖。
- Skill 边界：导出后脚本创建的 `customLabels` 只存在于 `labeled.svg`，不进入 `.map`，也不能由 Azgaar Label Editor 继续编辑。它与页面内 `addedLabels` 不是同一种对象。
- 碰撞边界：Azgaar 原生 State/Burg/added labels 没有全局碰撞避让；Skill 现有碰撞脚本也只处理本次输入的 `customLabels`，不能宣称覆盖原生标签。
- 限制：点击普通 `<text>`、路径或空白区域不保证打开编辑器；样式入口是 `states`/`addedLabels` 组级，不是单标签级。
- 状态：`pass`（语义 Burg、原生 State/Burg labels 和 `addedLabels` 的边界已验证）；普通 `<text>` 直点击为 `partial`，`customLabels` 保持导出后处理能力。

### 8. 生物群系编辑与原生 Relief Icons

- 页面入口：`Tools` → `Biomes` → `Manual`；选择目标 biome 后在陆地 cell 上绘制并点击 Apply。
- 源码证据：`public/modules/ui/biomes-editor.js:31-37` 注册 Manual、Apply 和 `Regenerate Relief Icons` 入口；`:348-367` 进入手动编辑；`:376-389` 拒绝水域；`:405-429` 生成待应用的 biome 选择；`:438-450` 将选择写入 `pack.cells.biome`；`:325-328` 调用 `drawReliefIcons()` 重绘。
- biome 与图标族证据：`src/modules/biomes.ts:11-59` 定义森林、雨林、针叶林和湿地的默认 ID、密度和图标族；`src/renderers/draw-relief-icons.ts:27-39,41-73,94-99,141-146` 根据高度、河流、biome 和 terrain 图层样式生成原生图标。
- 已知语义：森林类 biome 使用 `acacia`/`deciduous`/`palm`，Taiga 使用 `conifer`，Wetland 使用 `swamp`；Marine 不生成 Relief Icons。
- 水域行为：页面显示 `You cannot reassign water via biomes. Please edit the Heightmap to change water`，因此不能用 biome 编辑器改变海洋或水陆边界。
- 随机性：重绘会清空 terrain 图层并使用 Poisson 采样，图标精确位置、数量和变体不是稳定不变量；验证应比较图标族、覆盖区域和视觉结果。
- 海洋边界：`src/modules/ocean-layers.ts:67-100` 的 OceanLayers 负责海洋深度层/纹理路径，不属于 Relief Icons。
- 页面实测：同一 v1.124 页面把 Temperate deciduous forest 从 `678` 个 cell 增加到 `695` 个，变更 17 个陆地 cell；水域修改被页面拒绝。保存并重载 `.map` 后，页面和导出 SVG 都包含 5006 个 Relief Icons：grass 2787、deciduous 1821、swamp 254、hill 121、dune 23。
- 输出验证：`.map`、SVG 和 PNG 均通过现有 `validate-output.mjs`；SVG XML 可解析，PNG 非空。精确图标坐标和变体仍是允许差异。
- 状态：`pass`（UI-assisted；语义修改、原生重绘、水域拒绝、保存/重载和 SVG/PNG 导出闭环）。英文/中文本地化 SVG 仍在后续端到端案例中验证，不影响 biome 页面命令本身的 M1 结论。

### 9. 保存 `.map`

- 页面入口：`Tools` → `Save` → `machine`。
- 源码证据：`public/modules/io/save.js:4`。
- 页面证据：生成文件写入默认下载目录，实验文件名为 `Chanland 2026-08-03-20-05.map`，大小约 `6.87 MB`。
- 状态：`pass`。
- 限制：浏览器自动化层没有返回可用的 download path；以文件系统中出现的实际文件作为证据。

### 10. 重新加载保存结果

- 页面入口：`Tools` → `Load` → `machine`。
- 页面证据：重新加载上一步保存的文件后出现 `Map is successfully loaded`，`Krar M1 Edited` 和地点 `276` 的 `x/y=500/300` 均保留。
- 状态：`pass`。

### 11. 导出 SVG / PNG

- 页面入口：`Tools` → `Export` → `.svg` 或 `.png`。
- 源码证据：`public/modules/io/export.js:4`、`:23`。
- 页面证据：
  - `Chanland 2026-08-03-20-07.svg`，约 `3.63 MB`；
  - `Chanland 2026-08-03-20-07.png`，约 `650 KB`。
- 状态：`pass`。
- 限制：该 Release 使用弹窗/下载流程，Skill 必须保留人工保存路径 fallback。

## 失败与回滚记录

### 无效文件加载

1. 记录编辑后页面状态：`Krar M1 Edited`、地点 `276` 位于 `500/300`；
2. 将非地图文件提交到 `.map` 加载入口；
3. 页面返回 `Invalid file`，并在控制台报告压缩数据/`atob` 解析错误；
4. 编辑后页面状态保持不变；
5. 重新加载原始 `demo.map`，地点列表恢复原始名称 `Krar`，证明源工件未被覆盖。

结论：源文件隔离和失败后重新加载源地图的方向可行。正式实现仍必须把失败产物放入 `failed/`，不能把页面状态不变误记为 `pass` 的完整事务实现。

## M1 门槛判断

| 编辑族 | 页面入口 | 保存/重载 | 失败隔离 | 当前判断 |
| --- | --- | --- | --- | --- |
| 高度图 `Keep` | 可重复 UI 流程 | 已通过 | 失败加载已通过 | 可进入 M2 数据契约；经济副作用需显式记录 |
| Heightmap Align/flatten、Smooth | 可重复 UI 流程 | 日本 8-cell 案例的物理 `.map`、PNG、双语 SVG 和比较报告均通过 | Undo/Redo 通过 | 可进入 M2 数据契约；Smooth 使用效果验收，不承诺逐 cell 重放一致 |
| 高度图 `Erase` | 同 Release UI 重建流程通过 | `.map` 重载与 SVG/PNG 通过 | data-pass / visual-partial | 可进入 M2 数据契约；完整视觉回滚和 `allowErosion` 记录仍是限制 |
| 高度图 `Risk` | 入口和 finalize 可重复；同一基线 4 轮、独立基线 2 轮均出现 burg 引用冲突 | `.map` 可保存不代表完整性通过；`allowErosion: false` 还可触发旧 river cell 索引错误 | 结构失败检测和源地图重载回滚通过 | `reported_upstream / waiting_for_maintainer`；不采用本地源码补丁 |
| 生物群系/Relief Icons | Manual/Apply/Regenerate 可重复 | `.map` 重载与 SVG/PNG 通过 | 水域拒绝通过 | 可进入 M2 数据契约；随机图标坐标作为允许差异 |
| 地点改名 | 稳定 `data-id` + 编辑表单 | 已通过 | 已通过 | 可进入 M2 |
| 非首都地点移动 | `data-id` + `burgRelocate` | 已通过 | 已通过 | M1 事实记录；不纳入 v0.3.0 首版验收 |
| 原生标签与 `addedLabels` | `tspan/textPath` UI 入口已确认 | `.map` 重载与 SVG/PNG 通过 | 已通过 | 可进入 M2；必须与导出后 `customLabels` 分开建模 |

模块边界评审见 [editing-module-boundary-review.md](editing-module-boundary-review.md)。Keep、Erase、生物群系/Relief Icons、地点/标签和共享验证职责可以独立进入 M2；Risk 恢复冲突得到官方修复并通过真实页面复验前，不创建包含 Risk 稳定执行能力的实现，不修改正式 `SKILL.md` 的 Risk 能力声明。Risk 属于 v0.4.0 发布条件，不影响 v0.3.0 其他模块的发布。
