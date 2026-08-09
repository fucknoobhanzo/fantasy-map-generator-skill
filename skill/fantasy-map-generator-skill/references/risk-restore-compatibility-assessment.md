# Azgaar v1.124 Risk 恢复兼容性与上游跟踪

> 状态：`reported_upstream / waiting_for_maintainer / local_patch_not_selected`
>
> 适用基线：Release `v1.124` / commit `15853d2ab92aa1f3caf7ee65bfd6d9f90bdce18e` / 页面版本 `1.125.0`
>
> 目标源码：`public/modules/ui/heightmap-editor.js`
>
> 原始文件 SHA-256：`56562E2C65E41BB755D94345BD92DF1822AA1FAA2737C181B56BE3D227AC9329`

本文记录 Risk 恢复缺陷、上游报告、路线选择和未来官方修复的复验门槛。Risk 在当前 Release 中仍为 `blocked_by_upstream_restore_conflict`；本项目不修改或分发 Azgaar 本地源码补丁。

## 目录

- [问题边界](#问题边界)
- [上游报告与源码复核](#上游报告与源码复核)
- [路线评估](#路线评估)
- [当前决定](#当前决定)
- [历史候选算法](#历史候选算法)
- [河流策略](#河流策略)
- [失败与回滚](#失败与回滚)
- [官方修复复验矩阵](#官方修复复验矩阵)
- [进入稳定实现的门槛](#进入稳定实现的门槛)

## 问题边界

当前存在两个相互独立的恢复缺陷：

1. `restoreRiskedData()` 在 `reGraph()` 后清空 `pack.cells.burg`，再按每个 burg 的坐标选择最近陆地 cell 并直接写入。它不检查目标 cell 是否已占用，导致后写入者覆盖前一个 burg 的反向引用。
2. `allowErosion: false` 时只把旧 `r/fl/conf` 按 grid 映射回新 pack cells，没有同步重映射 `pack.rivers[*].cells`，后续绘制可能读取无效 pack cell。

页面无报错、文件可保存或 SVG/PNG 可导出都不能证明结构有效。当前六轮实验均出现聚落双向引用冲突，其中一轮同时触发河流绘制错误。

## 上游报告与源码复核

- Issue：[Risk heightmap restoration can assign multiple burgs to the same cell #1565](https://github.com/Azgaar/Fantasy-Map-Generator/issues/1565)
- 复现附件：[Bolsbach v1.124 reproducer](https://github.com/Azgaar/Fantasy-Map-Generator/issues/1565#issuecomment-5217509231)
- 源 `.map` SHA-256：`B99ADE3C60070C5412C938790FE549BF0986A7125E7EFB9CBBFCD4CCA52B2D5B`
- ZIP SHA-256：`D6B311C42D178ABB79E1632CC062AF4F4336C85A83B4C776A2E24E9F5DF87ADB`
- 2026-08-07 复核：Issue 为 Open；GitHub `master` commit `918c65227dd409b7f7687c969b4c15adccf3e609` 的代码已迁移到 `src/controllers/heightmap-editor.ts`。其中 `findBurgCell()` 只选择最近陆地 cell，随后仍直接写入 `pack.cells.burg[b.cell] = b.i`，没有 cell 占用检查。

`master` 是未发布开发分支，只用于确认缺陷是否仍存在，不能替代锁定 Release 的运行时验证，也不能作为本 Skill 的支持基线。

## 路线评估

| 路线 | 结论 | 原因 |
| --- | --- | --- |
| 只检测失败并回滚 | 保留 | 是必要安全网，但不能提供稳定 Risk 编辑能力 |
| 等待上游官方修复并复验 | 采用 | 不改变 Azgaar 官方源码，支持边界清晰，可复用现有失败工件做回归 |
| 导出后离线修复 `.map` | 不采用 | 修复发生得太晚，无法阻止 finalize 阶段的河流异常；还需重新实现 Azgaar 保存格式和跨实体恢复语义 |
| 对锁定 Release 应用最小源码兼容补丁 | 不采用 | 会使 Skill 依赖非官方源码，增加分发、维护和版本漂移风险 |
| 直接升级未经验证的 Azgaar 版本 | 不采用 | 会同时改变大量运行时和文件格式边界，不能证明原问题已修复 |

## 当前决定

- 保留 Risk 的需求和 edit-plan schema，不静默降级或删除；
- 保留进入 Risk、检测结构失败和重新加载源地图的安全契约；
- 不创建补丁文件、补丁应用脚本或修改后的 Azgaar 分发物；
- Keep、Erase、生物群系/Relief Icons、地点/标签和共享验证模块可独立开发；
- Risk 稳定执行和 v0.4.0 Release 等待官方修复复验；v0.3.0 已经由项目所有者确认不包含 Risk 稳定能力。

## 历史候选算法

以下唯一分配思路是提交 Issue 前形成的技术分析，用于说明缺陷可能的修复方向和帮助评审上游变更，不是本项目当前实现计划：

1. 在恢复后建立空的占用表，按“首都、锁定聚落、其他聚落”的优先级处理；同一优先级按 burg ID 升序，保证确定性。
2. 从 `findCell(b.x, b.y)` 开始搜索候选 cell；只接受陆地且尚未占用的 cell。
3. 首都必须留在原 state；普通聚落优先原 state、原 feature 和最短几何距离，再以 cell ID 打破平局。
4. port 聚落优先具有有效 haven 的候选；如果无法保持 port 语义，结果进入 `review`，不能静默保留错误 port。
5. 若改分配到不包含原坐标的 cell，坐标移动到候选 cell 中心；port 坐标使用与 Azgaar resample 逻辑等价的近海岸点。移动必须写入实体映射报告。
6. 无可用 cell 时，首都或锁定聚落直接使整个操作失败；普通聚落只有在 edit-plan 明确批准实体删除时才可删除，否则同样失败。
7. 分配后更新 `burg.cell`、`burg.feature`、必要的 `burg.state`、`pack.cells.burg[cell]` 和首都对应的 state center。

任何未来实现都必须检查每个活动聚落占用唯一 cell，并验证 `burg.cell -> pack.cells.burg[cell] -> burg.i` 往返一致。任何冲突或悬空引用都必须失败回滚。

## 河流策略

若官方修复只解决聚落冲突，首轮复验仍应使用 `allowErosion: true`，让 Azgaar 重新生成河流并运行 `Rivers.specify()`。这不代表 `allowErosion: false` 的旧河流索引缺陷已修复。

如果以后必须保留旧河流，上游还需要单独处理 old pack cell → grid cell → new pack cell 的连续路径映射，并验证相邻性、source/mouth、river ID、points 和 confluence。复验必须把河流索引和聚落占用视为两个独立缺陷，不能因为其中一个通过就宣称 Risk 整体修复。

## 失败与回滚

- 官方修复未进入可锁定版本：不启动 Risk 稳定能力实验。
- 页面 finalize 报错：标记 `failed`，保存控制台证据并重新加载源 `.map`。
- 聚落、河流、国家、省、路线或市场引用不完整：标记 `failed` 并回滚。
- 结构完整但存在经批准的实体移动、删除或 port 降级：进入 `review/unresolved`，等待人工确认。
- 只有结构、安全和用户批准的差异全部通过，才可标记 `pass`。

## 官方修复复验矩阵

官方修复进入可锁定版本后，至少复跑现有六类失败输入：Chanland 跨海岸、Chanland 两个非跨阈值 cell、Chanland 内陆高地、Armantvil 内陆和低密度 Bolsbach 内陆。首轮统一开启 erosion，并额外覆盖：

- 同一输入重复运行的分配结果一致；
- 首都、锁定聚落、普通聚落和 port 聚落的优先级；
- 无可用候选 cell 时的拒绝与显式删除策略；
- 聚落、state center、province center、route、market/deal 和河流引用完整性；
- 保存、重载、SVG/PNG 导出和失败后源地图回滚；
- Keep、Erase、Biome/Relief Icons 与标签已有测试不回归。

## 进入稳定实现的门槛

只有官方修复进入明确版本、六类失败输入全部不再出现结构冲突，且回归测试与真实页面闭环通过后，Risk 才能从 `blocked_by_upstream_restore_conflict` 调整为 `pass_after_upstream_fix_validation`。在此之前：

- 不修改正式 `SKILL.md` 的 Risk 能力声明；
- 不创建包含 Risk 稳定能力的发布；该能力仅可在 v0.4.0 官方修复复验通过后发布；
- 不删除失败工件的逻辑记录；
- 不根据 Issue 关闭、PR 合并或源码差异直接宣称修复通过；必须记录新的 Release、commit、页面版本和真实页面证据。
