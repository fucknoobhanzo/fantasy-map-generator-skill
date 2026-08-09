# 生物群系与 Relief Icons 指南

> 适用基线：Azgaar Release `v1.124` / commit `15853d2ab92aa1f3caf7ee65bfd6d9f90bdce18e`
>
> 当前状态：v1.124 的 UI-assisted 页面流程已通过语义编辑、Relief Icons 重绘、水域拒绝、保存/重载和 SVG/PNG 导出验证。它仍不是稳定的 `window` 自动化 API。

## 1. 两层机制必须分开

Azgaar 的“森林、针叶林、棕榈、沼泽”等效果由两层组成：

1. **生物群系语义数据**：写入 `pack.cells.biome`，表示某个陆地 cell 属于哪一种 biome；
2. **原生 Relief Icons**：`drawReliefIcons()` 根据 biome、海拔、河流和当前地形图标样式重新绘制树木、棕榈、沼泽、山地等 `<use>` 图标。

因此，用户提出“把这片区域改成森林”时，应先执行 `paint_biome`，再执行 `regenerate_relief_icons`。不要只在导出的 SVG 中追加树图标来冒充 biome 修改。

## 2. 已确认的内置 biome 与图标族

以下 ID 和图标族来自 `src/modules/biomes.ts` 的默认数据。名称可以在页面中被本地化或改写，但 ID 和语义必须以当前 Release 为准。

| biome ID | 默认名称 | 主要 Relief Icon 族 | 说明 |
| ---: | --- | --- | --- |
| `5` | Tropical seasonal forest | `acacia`, `palm` | 热带季节性森林 |
| `6` | Temperate deciduous forest | `deciduous` | 温带落叶林 |
| `7` | Tropical rainforest | `acacia`, `palm`, `deciduous`, `swamp` | 热带雨林，图标族混合 |
| `8` | Temperate rainforest | `deciduous`, `swamp` | 温带雨林，图标族混合 |
| `9` | Taiga | `conifer` | 针叶林/泰加林 |
| `12` | Wetland | `swamp` | 沼泽/湿地 |
| `0` | Marine | 无 Relief Icons | 水域不是陆地 biome 图标目标 |

实际 SVG 图标还受 `terrain` 图层的 `set` 属性影响（例如 simple、colored、gray），因此验收应记录图标族和样式集合，不应把某一个具体 SVG `<use>` 变体当作跨版本不变量。

## 3. 标准页面工作流

1. 先按普通 v0.3.0 编辑流程生成并确认 `edit-plan`，将操作写成 `family: biome`、`action: paint_biome`。
2. 解析目标为明确的 cell 集合，并确认所有目标都是陆地；目标不能只依赖模糊地名。
3. 在同一张 Azgaar 页面打开 `Tools > Biomes > Manual`。
4. 选择内置 biome（例如 `Temperate deciduous forest`、`Taiga` 或 `Wetland`），用画笔覆盖目标陆地 cell，点击 Apply。
5. 记录 `pack.cells.biome` 的 before/after ID 和数量摘要。
6. 点击 `Regenerate Relief Icons`，对应操作 `action: regenerate_relief_icons`，再检查 `terrain` 图层是否出现期望的图标族。
7. 保存、重新加载并导出 `.map`、PNG、英文 SVG 和中文 SVG；将图标结果写入 `edit-record`。

页面入口不是稳定的 `window` API。若当前宿主无法直接访问页面函数，使用 UI-assisted/manual fallback，并记录实际点击路径。

### 3.1 v1.124 实测基线

- Temperate deciduous forest：`678 → 695`，仅增加 17 个批准的陆地 cell；
- 水域目标：页面拒绝，并提示使用 Heightmap 改变水陆关系；
- 保存并重载后、以及导出 SVG 中，均有 5006 个 Relief Icons；
- 图标族摘要：grass 2787、deciduous 1821、swamp 254、hill 121、dune 23；
- `.map`、SVG 和 PNG 均通过结构校验，PNG 非空；
- 本次输出的逻辑工件名、大小和 SHA-256 见 [editing-evidence-index.md](editing-evidence-index.md)。

这些数值是本次锁定 Release 的实验事实，不是每次重绘必须得到的固定数量。验收应比较目标 biome、图标族和覆盖区域，允许 Poisson 采样造成的数量、变体和坐标差异。

## 4. 约束与边界

- Biomes Editor 会拒绝水域重新分配，并提示应使用 Heightmap 改变水陆关系。要改变海洋形状，使用 Heightmap；不要把 Marine 当作可绘制的森林/沼泽区域。
- Relief Icons 不会绘制在水域或河流 cell 上；即使 biome 数据改变，河流上的图标也不会出现。
- `drawReliefIcons()` 会清空并重新绘制 terrain 图层，位置由 Poisson 采样和随机选择决定。重绘后图标数量、变体和精确坐标可能变化，不能把精确坐标作为唯一不变量。
- 直接编辑 SVG 追加装饰性树、棕榈或沼泽图标属于 `visual-only`，不修改 `pack.cells.biome`，也不能在记录中声称改变了地图 biome。
- 自定义 biome、图标密度或图标样式的编辑需要单独实验；未验证前不能假设保存/重载、统计数据和跨 Release 行为稳定。

## 5. 页面验证清单

一次真实 Release 验证至少记录：

- [x] 目标陆地 cell 在编辑前的 biome ID；
- [x] `Tools > Biomes > Manual` 可打开并能唯一选择目标 biome；
- [x] Apply 后 `pack.cells.biome` 只改变批准的目标集合；
- [x] 水域目标被拒绝，且页面状态未被破坏；
- [x] `Regenerate Relief Icons` 后出现对应图标族（本次为 deciduous，并保留其他原生族）；
- [x] 重绘后的随机位置差异被记录为允许差异；
- [x] 保存、重载、SVG/PNG 导出成功；
- [x] 英文和中文 SVG 共享同一张编辑后地图几何和坐标；
- [x] 失败时源 `.map` 未被覆盖，并能重新加载恢复。

双语几何和坐标一致性已在原创武侠端到端案例中验证；本指南的页面命令结论仍不把随机 Relief Icons 坐标当作不变量。

## 6. 与海洋图层的关系

海洋由水域高度、深度层、底色和纹理等 `OceanLayers` 机制表现，不属于 Relief Icons。需求中如果同时出现“增加森林”和“调整海洋外观”，应拆成两个操作：

- 陆地植被/湿地：`paint_biome` + `regenerate_relief_icons`；
- 水陆边界或海洋形状：Heightmap 操作，并重新评估海岸线和派生数据风险。

不能通过给水域追加树木或沼泽 SVG 图标来实现海洋编辑。
