# v0.3.0 编辑模块边界评审

> 状态：`reviewed`
>
> 评审日期：2026-08-07
>
> 运行基线：Azgaar Release `v1.124` / commit `15853d2ab92aa1f3caf7ee65bfd6d9f90bdce18e` / 页面版本 `1.125.0`

## 目录

- [结论](#结论)
- [评审依据](#评审依据)
- [模块职责](#模块职责)
- [依赖方向](#依赖方向)
- [M2 入口决定](#m2-入口决定)

## 结论

v0.3.0 采用五个职责模块：

1. 共享编辑基础；
2. 高度图编辑；
3. 生物群系与 Relief Icons；
4. 地点与标签；
5. 验证与恢复。

模块按 Azgaar 的真实编辑器入口、共享数据、派生副作用和失败事务边界划分，不按每个自然语言动作机械拆成独立脚本。浏览器页面执行继续使用 UI-assisted 契约，不新增绑定 Playwright、CDP 或 Selenium 的控制器。

Risk 属于高度图模块，但必须与 Keep、Erase 使用独立策略。Risk 已报告到上游 [Issue #1565](https://github.com/Azgaar/Fantasy-Map-Generator/issues/1565)，当前等待维护者处理且不采用本地源码补丁。这个阻塞不妨碍其他模块进入 M2；Risk 稳定执行和发布门槛转入 v0.4.0，不阻止 v0.3.0 其他模块发布。

## 评审依据

### Azgaar 模块对应关系

| 领域 | Release v1.124 主要源码 | 未发布 master 对应模块 | 边界结论 |
| --- | --- | --- | --- |
| 高度图 | `public/modules/ui/heightmap-editor.js` | `src/controllers/heightmap-editor.ts` | Keep、Erase、Risk 共用 UI 生命周期，但 finalize 和派生数据策略必须分开；v0.3.0 稳定执行仅覆盖 Keep/Erase |
| 生物群系 | `public/modules/ui/biomes-editor.js` | `src/controllers/biomes-editor.ts` | `pack.cells.biome` 的语义修改是独立领域 |
| Relief Icons | `src/renderers/draw-relief-icons.ts` | 同模块 | 是 biome 修改后的渲染步骤，不属于 Heightmap 或 OceanLayers |
| 地点 | `public/modules/ui/burg-editor.js` | `src/controllers/burg-editor.ts` | Burg 语义数据使用稳定 ID，和纯视觉标签不同 |
| 标签 | `public/modules/ui/labels-editor.js`、`public/modules/ui/tools.js` | `src/controllers/labels-editor.ts`、`src/controllers/label-creator.ts` | 原生 labels、`addedLabels` 和导出后 `customLabels` 需要分别建模 |
| 保存与恢复 | `public/modules/io/load.js`、`save.js`、`export.js` | 对应 IO 模块 | 属于跨领域事务边界，不复制到每个领域模块 |

未发布 master 只用于确认源码组织和缺陷是否仍存在，不是本 Skill 的运行支持基线。

### 划分标准

- 页面入口和编辑生命周期是否相同；
- 是否写入同一组 Azgaar 语义数据；
- 是否触发相同的派生数据重算；
- 是否需要独立的确认、后置条件和失败回滚；
- 是否能复用同一 edit-plan、selector、snapshot 和 record 契约。

## 模块职责

### 1. 共享编辑基础

负责：

- 解析 JSON/YAML edit-plan；
- 绑定用户确认和 plan hash；
- 解析 cell、burg、native label、added label 和 custom label selector；
- 定义 before/after snapshot 和 edit-record 公共字段；
- 校验 source、staging、final、review、failed 的路径隔离。

不负责：

- 操作浏览器；
- 实现 Heightmap 恢复算法；
- 判断某个领域允许哪些派生数据变化。

### 2. 高度图编辑

负责 `adjust_height`、`flatten`/Align 和 `smooth`，并在同一领域内保留三套策略：

| 模式 | 当前状态 | 独立要求 |
| --- | --- | --- |
| Keep | 可进入 M2 | 强制 land filter；验证 land count、coastline signature 和掩膜外高度 |
| Erase | 可进入 M2 | 记录派生数据重建和实体差异；不把旧 ID/名称/数量当作不变量 |
| Risk | 等待上游 | 检查 burg cell 唯一性和双向引用；冲突立即 failed 并回滚；不进入稳定执行 |

三种模式共享 UI 入口不代表共享验收。v0.3.0 稳定验收只覆盖 Keep 和 Erase；不得用 Keep 的 preserve 规则验证 Erase，也不得用文件可保存替代 Risk 的结构完整性检查。Risk 的稳定验收属于 v0.4.0。

### 3. 生物群系与 Relief Icons

负责：

- `paint_biome` 写入批准的陆地 cell；
- 拒绝水域目标；
- `regenerate_relief_icons` 重绘 Azgaar 原生 terrain 图标；
- 比较 biome ID、图标族和覆盖区域；
- 把 Poisson 采样导致的精确坐标和变体差异记为允许差异。

海洋深度层、海面纹理和水陆边界分别属于 OceanLayers 与 Heightmap，不并入本模块。

### 4. 地点与标签

负责：

- 通过稳定 burg ID 执行地点语义改名；
- 编辑 Azgaar 原生 labels 和 `addedLabels`；
- 调用现有 SVG 后处理处理 `customLabels`；
- 分别记录 `.map` 持久化、重新生成覆盖和碰撞检查边界。

`pack.burgs`、原生 label、`addedLabels` 和 `customLabels` 不是同一种数据。共享模块只能复用 selector 和 record 结构，不能把它们合并成一个页面对象。非首都地点移动保留为实验事实，不进入 v0.3.0 首版验收。

### 5. 验证与恢复

负责：

- 比较 before/after snapshot 和编辑掩膜外不变量；
- 验证 `.map`、PNG、英文 SVG 和中文 SVG；
- 写入 `pass`、`failed`、`unresolved` 或 `cancelled`；
- 失败时隔离产物并重新加载只读源 `.map`；
- 为 Risk 执行重复 burg cell、反向引用和悬空引用检查。

领域模块提交预期变化和允许差异，验证模块统一决定状态。领域模块不能自行把结构失败降级为 `review`。

## 依赖方向

```text
共享编辑基础
    |
    +--> 高度图编辑 --------+
    +--> 生物群系/Relief ---+--> 验证与恢复 --> edit-record / outputs
    +--> 地点与标签 --------+
```

领域模块之间不互相调用。公共 schema 或验证规则只在共享模块修改一次，领域特有规则保留在对应 reference 和测试中。

## M2 入口决定

| 工作项 | 是否可进入 M2 | 说明 |
| --- | --- | --- |
| edit-plan、确认 hash、selector、snapshot、record | 是 | 所有领域共用，且不依赖 Risk 修复 |
| Keep / Erase | 是 | 页面证据足够；按独立策略实现 |
| Risk 稳定执行 | 否 | `reported_upstream / waiting_for_maintainer` |
| Biome / Relief Icons | 是 | 页面、保存/重载和导出已通过 |
| Place / labels | 是 | 语义与视觉边界已验证 |
| Validation / recovery | 是 | Risk 失败检测可先作为负向测试保留 |

下一阶段先实现共享编辑基础和验证恢复，再分别开发 Keep/Erase、生物群系/Relief Icons、地点/标签。Risk 只保留 schema、风险提示、负向测试和上游跟踪，不实现本地恢复补丁。
