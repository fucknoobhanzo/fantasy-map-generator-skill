# Fantasy Map Generator Skill v0.4.0 Risk 技术方案

> 状态：Planned
>
> 前置条件：Azgaar 官方修复进入可锁定的正式 Release，并通过新的页面入口验证。

## 范围

v0.4.0 只补齐 Heightmap `Risk` 模式，不重新定义 v0.3.0 已完成的 Keep、Erase、生物群系/Relief Icons 或地点/标签能力。

Risk 允许经明确批准的海岸线或水陆边界变化，并尝试恢复原有实体。它必须保留计划解析、目标选择、前后快照、失败回滚和隔离输出，不采用本地 Azgaar 源码补丁。

## 发布前提

1. 锁定包含官方修复的 Azgaar Release、commit 和页面版本。
2. 在真实页面复跑既有六类失败输入，并分别覆盖 `allow_erosion: true` 与 `allow_erosion: false`。
3. 验证所有活动 burg 的 cell 唯一性，以及 `burg.cell -> pack.cells.burg[cell] -> burg.i` 双向引用。
4. 验证河流 cell 映射、国家/省份/路线/市场引用、保存、重载、PNG/SVG 导出和源图回滚。
5. 每个通过案例都必须生成 edit-record；任何结构引用错误均为 `failed`，不得降级为 `unresolved`。

## 边界

- PR 合并、Issue 关闭或开发分支源码变化不能替代正式 Release 的页面复验。
- 在上述前提满足前，Risk 只能作为被阻止的 schema 与失败检测路径存在。
- v0.4.0 的发布不改变 v0.3.0 的已发布能力或 Azgaar v1.124 基线。
