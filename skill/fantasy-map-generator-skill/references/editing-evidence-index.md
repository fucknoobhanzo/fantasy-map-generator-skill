# Azgaar v1.124 编辑实验数据索引

> 状态：M1 证据归档完成；M3 首个日本 Keep 真实案例通过；Risk 在当前 Release 中为 `reported_upstream / waiting_for_maintainer`
>
> Release：`v1.124` / commit `15853d2ab92aa1f3caf7ee65bfd6d9f90bdce18e`
>
> 页面版本：`1.125.0`

本文件记录可公开复核的逻辑工件名、大小、SHA-256、结果和证据边界。M1 探索期的大型 `.map`、SVG、PNG 与浏览器存储 Blob 不提交到 Skill 仓库；经过 edit-plan、edit-record 和完整校验的版本化验收案例可以放在 `examples/`。所有记录都不得包含个人绝对路径。

## 目录

- [结果摘要](#结果摘要)
- [M3 日本 Keep 验收案例](#m3-日本-keep-验收案例)
- [Biome / Relief Icons 工件](#biome--relief-icons-工件)
- [Align / Smooth 工件](#align--smooth-工件)
- [Place / label 工件](#place--label-工件)
- [Erase 工件](#erase-工件)
- [Risk 失败工件](#risk-失败工件)
- [上游报告与当前决定](#上游报告与当前决定)
- [保留与清理规则](#保留与清理规则)

## 结果摘要

| 能力 | 结果 | 证据边界 |
| --- | --- | --- |
| Keep `adjust_height` | pass | land filter、掩膜外高度和海岸线后验检查通过；经济字段需 side-effect 记录 |
| Keep `flatten` / Align | pass | 页面、Undo/Redo、storage 重载和 SVG/PNG 通过；未捕获物理 `.map` 下载 |
| Keep local Smooth | pass | 粗糙度下降、范围受控、Undo/Redo 和 storage 重载通过；不承诺逐 cell 重放一致 |
| Erase | pass_with_limitations | 同 Release 重建、重载、导出和数据回滚通过；视觉回滚仅 partial，历史 `allowErosion` 未记录 |
| Risk | reported_upstream / waiting_for_maintainer | 6 轮案例（含跨海岸、内陆、不跨阈值和低密度聚落基线）均出现 burg 双向引用冲突；Issue #1565 已附复现，稳定编辑未通过 |
| Biome / Relief Icons | pass | 17 个陆地 cell 改为温带落叶林，水域拒绝，保存/重载和 SVG/PNG 通过 |
| Place / label boundaries | pass | Burg 语义改名、State label 派生行为、`addedLabels` 持久化和 `customLabels` 边界已验证 |

## M3 日本 Keep 验收案例

案例目录：`examples/japan-edit/`。源地图为已验收的日本宏观轮廓参考案例；页面在 Azgaar Release `v1.124` / application `1.125.0` 中使用 `Keep + Lower + radius 1 + power 5 + only land cells`，将 grid cell `5933` 从高度 `50` 降到 `45`。保存并重新加载后高度仍为 `45`。

| 版本化工件 | bytes | SHA-256 |
| --- | ---: | --- |
| `session/final/japan-kanto-keep.map` | 1472123 | `D418F1A2FB8245553CF9ADF4D605922ED1A60863FE91A1D8F6E1D9C783E6AB3C` |
| `session/final/japan-kanto-keep.png` | 638798 | `E6A652F9EBAFF9DFC816258E7BAA54D91AE2A625A1E8EE379709FC79C1880920` |
| `session/final/japan-kanto-keep.en-US.svg` | 324714 | `D2EB4E02D1BAAB42585E51D562B99E5EC9870AB133D44488D390431CEC136D05` |
| `session/final/japan-kanto-keep.zh-CN.svg` | 326186 | `E661B4B7BBA1AD0166068FE862199A1478647E2932542F02BFD1F4A19CF48A28` |

`comparison.json` 共记录 34 项通过的不变量检查，failures/unresolved 均为 0；批准 target、实际 delta、changed-cell 计数、land count、coastline signature、macro outline、major island layout、掩膜外高度和 burg 双向引用均通过。英文和中文 SVG 共享同一地图与坐标，几何 hash 一致，两个碰撞报告均为 `pass` 且 0 冲突。`edit-record.json` 携带 4 条真实页面证据，并把通过校验的 staging 目录原子提升为 `session/final`。

证据边界：该结果只覆盖 `Keep + land filter + 单陆地 cell adjust_height`。不证明 Keep 的 `all`/`water` filter 安全，也不证明 Erase、Risk 或跨陆海阈值编辑安全。

## Biome / Relief Icons 工件

| 逻辑工件名 | bytes | SHA-256 |
| --- | ---: | --- |
| `biome-after.map` | 3531586 | `A1E0DEC9E2FDDEFFFCE98692DB65B69763472F1EE9704C4848916D8113545183` |
| `biome-after.svg` | 958091 | `8977B4C07EF0A03C02EF9884BAA508AA622E5F25348B05F7FA06BBB292F01F06` |
| `biome-after.png` | 854645 | `774EBED6C6188C0D5922EF7F1717E585180C97568010FF867F5D5E3236791819` |

实测摘要：Temperate deciduous forest `678 → 695`；重载和 SVG 均包含 5006 个 Relief Icons（grass 2787、deciduous 1821、swamp 254、hill 121、dune 23）。同一时段生成的另一组 `Bustoia` SVG/PNG 来自不同页面，不属于本实验，不得用作 biome 证据。

## Align / Smooth 工件

| 逻辑工件名 | bytes | SHA-256 |
| --- | ---: | --- |
| `keep-align-smooth.svg` | 661466 | `16B0C9FB02124FB270614B07C6A5766533D3D6B2F5C43CE00F8F70DD293D7E2A` |
| `keep-align-smooth.png` | 804042 | `F97FF17034BF5AF075BEBE39ACC91FA8460CB1B5326CD4FBC6893CCBDD0FCF73` |

浏览器 storage Blob 为 3753080 bytes；保存和重新加载通过，但本轮没有得到可归档的物理 `.map` 下载路径，因此不提供文件哈希。内容等值使用 grid/pack hash、seed、实体计数和引用检查；重载后 `mapId` 会改变，不能用作内容等值条件。

## Place / label 工件

| 逻辑工件名 | bytes | SHA-256 |
| --- | ---: | --- |
| `label-boundary.map` | 5383535 | `85D6FCE5304B4B63648429F24E34FBB1FD2A12DDEAE78DD790EC0412546747BE` |
| `label-boundary.svg` | 1085260 | `17F428E18FAE86EA6A2E84521758A97B55C9C84D81C8CC84C463A0BA67FA8E42` |
| `label-boundary.png` | 1035341 | `718799C2447E1CBA06D952182CC19792045131C24A55AA189A4D6DFF2B7DFC68` |

探针：State visual label `LabelOnlyProbe`、Azgaar `addedLabels` 的 `AddedOverlayProbe`、Burg semantic name `BurgDataProbe`。重新生成 State Labels 后，State visual probe 被 `pack.states` 名称覆盖；另外两个探针保留。

## Erase 工件

| 逻辑工件名 | bytes | SHA-256 |
| --- | ---: | --- |
| `erase-before.map` | 6223025 | `F9F29D278BB6DDE9494E5EAAC5492F82CEDCAD40261869CF2FA4F6241DD0E804` |
| `erase-after.map` | 6428828 | `5DC23D3FC721803F40FB6CF4CA0300FECFC8CCB1E76D96A5E28D309E25388E1B` |
| `erase-after-reloaded.svg` | 3614465 | `E55B33E0622972E394DBE183E05F89431E599D43AF364851ED4FBF3E7E330D05` |
| `erase-after-reloaded.png` | 640767 | `A28B2DAEBAD5AF5F69B6D645D333461C0E9B0F4594D37CE4643C9B80650EB2AA` |
| `erase-verification-report.md` | 3166 | `60AE201BBD7E74209D840948739DA43DC078D104206866610F8A0D8D0DAB4B0A` |

before/after 都是页面版本 `1.125.0`、seed `135111970`。回滚结论是 data-pass / visual-partial；before 工件自身缺少已填充的 burg label SVG，不能据此宣称完整视觉回滚。

## Risk 失败工件

上游报告、历史候选路线和重新验证门槛见 [risk-restore-compatibility-assessment.md](risk-restore-compatibility-assessment.md)。当前决定是等待官方修复，不采用本地源码补丁；这不改变本节失败结论。

| 逻辑工件名 | bytes | SHA-256 |
| --- | ---: | --- |
| `risk-before.map` | 6222710 | `6079B7E93A37E1749894D227A49312EE0548431172A0C4B0DAAD666125372577` |
| `risk-after-cross-coast.map` | 6807291 | `22F47AD7D9C0C37963E059B13A6D65A08F2F87710F32A36BF64D8C3AB1A876F8` |
| `risk-after-cross-coast.svg` | 3623803 | `6C37817A2C7F5FC3BF39F67C4929E57C9FE58EB6A841B71A1FB1CD64C372C086` |
| `risk-after-cross-coast.png` | 674349 | `4C059EED99DDDF29E8EAF7206429BF090BD64997323F2EC2E58040143E5F4F29` |
| `risk-cross-coast-report.md` | 4165 | `1276773996458EF99F8FF632E6BEA28ACA01466FFF0AA09A9ED5F79428E8F73E` |
| `risk-chanland-cell-3133.map` | 6747748 | `338EB53F6708BA7C47E0EAE54DB7DB35DAF495BDCF460DE49423109387DED37F` |
| `risk-chanland-cell-3275.map` | 6529012 | `3F21E0EFF5D8689B3A50EA2F81032992CD89553D63B78362FB7B90241F2ABE33` |
| `risk-chanland-cell-4161.map` | 6810811 | `9D018F602BB15B1E6F4DF0E01460F907E6FA313DE29DA586A05E44661059BCED` |
| `risk-armantvil-before.map` | 3531586 | `A1E0DEC9E2FDDEFFFCE98692DB65B69763472F1EE9704C4848916D8113545183` |
| `risk-armantvil-inland-after.map` | 3479987 | `1BEFB38E94BB013AAAD54F0159FF5FAED0C7C9D8A64C351F16591AEF6130216E` |
| `risk-bolsbach-before.map` | 1472114 | `B99ADE3C60070C5412C938790FE549BF0986A7125E7EFB9CBBFCD4CCA52B2D5B` |
| `risk-bolsbach-inland-after.map` | 1440783 | `6773CCD80976BA20D97A21B74E832884AAB51048BC9AB6317F9152CF9749E8E5` |

第一轮跨海岸案例将一个 cell 从高度 `22` 降为 `17`，land count `3960 → 3959`。Risk 恢复后 burg `169` 和 `567` 同占 cell `3938`，反向引用只指向 `567`。结果判为 `failed`，重新加载原始工件后回滚完成。

随后使用相同的 `risk-before.map` 连续验证：

| 编辑 | 页面 mapId | after pack cells | 冲突 cell | 结果 |
| --- | --- | ---: | ---: | --- |
| grid cell `3133: 26 → 16` | `1786026684033` | 7466 | 3939 | burg `169` / `567` 冲突，failed |
| grid cell `3275: 22 → 12` | `1786028111827` | 7454 | 3927 | burg `169` / `567` 冲突，failed；本轮 finalize 还记录到河流绘制 TypeError |
| 内陆 grid cell `4161: 100 → 99` | `1786028301387` | 7463 | 3936 | burg `169` / `567` 冲突，failed |

三轮都是页面版本 `1.125.0`、seed `135111970`。源文件中 Yeung（169）和 Daknamhong（567）分别位于 pack cell 3947、3946，双向引用完整；每次 Risk `reGraph()` 后，两者都被重新映射到同一个新 pack cell，后处理只保留 burg `567` 的反向引用。

为排除单一地图和跨海岸因素，又完成两轮 `allowErosion: true` 的内陆单 cell 实验：

| 基线 | 编辑 | 聚落数 | 河流引用 | 聚落引用 | 结果 |
| --- | --- | ---: | --- | --- | --- |
| Armantvil | grid cell `4194: 51 → 49` | 570 | pass | Bollstet（16）与 Saskogsund（517）同占 cell 2282 | failed |
| Bolsbach（较低聚落密度） | grid cell `3540: 71 → 70` | 190 | pass | Wartontamer（26）与 Draxningley（76）同占 cell 1228 | failed |

两轮页面 finalize 都无控制台错误，网格只改变一个内陆 cell，河流 cell、river ID 和 points 长度检查通过，但聚落双向引用仍失败；失败后重新加载原始 `.map` 完成回滚。因此当前证据不是“页面入口待找”，而是上游 `restoreRiskedData()` 的恢复算法不能保证有效地图的聚落引用完整性。

源码原因已经定位：`restoreRiskedData()` 先执行 `reGraph()` 并重建 `pack.cells.burg`，随后仅按每个 burg 的坐标选择最近陆地 cell，再直接写入 `pack.cells.burg[b.cell] = b.i`。该循环没有检查 cell 是否已被先前 burg 占用，也没有为冲突 burg 搜索次近可用 cell，所以后写入者会覆盖反向引用。`allowErosion: false` 还有独立河流风险：旧 `pack.rivers[*].cells` 没有随新 pack cell 索引重映射，`drawRivers()` 可在 `Rivers.addMeandering()` 中读取不存在的 cell point。

当前页面证据状态固定为 `failed_case_recorded` / `blocked_by_upstream_restore_conflict`。不再通过更换 cell 或普通地图盲试，也不通过修改本地 Azgaar 源码绕过缺陷；Risk 不能进入稳定能力声明，也不能满足 v0.3.0 当前发布门槛。

## 上游报告与当前决定

- Issue：[Risk heightmap restoration can assign multiple burgs to the same cell #1565](https://github.com/Azgaar/Fantasy-Map-Generator/issues/1565)
- 复现附件评论：[Bolsbach v1.124 reproducer](https://github.com/Azgaar/Fantasy-Map-Generator/issues/1565#issuecomment-5217509231)
- 源 `.map` SHA-256：`B99ADE3C60070C5412C938790FE549BF0986A7125E7EFB9CBBFCD4CCA52B2D5B`
- ZIP SHA-256：`D6B311C42D178ABB79E1632CC062AF4F4336C85A83B4C776A2E24E9F5DF87ADB`
- 2026-08-07 状态：Issue 为 Open；上游已收到复现和完整性证据。
- 2026-08-07 `master` 复核：GitHub commit `918c65227dd409b7f7687c969b4c15adccf3e609` 的 `src/controllers/heightmap-editor.ts` 中，`findBurgCell()` 只选择最近陆地 cell，随后仍无占用检查地写入 `pack.cells.burg[b.cell] = b.i`，缺陷尚未在未发布源码中消失。
- 项目决定：`reported_upstream / waiting_for_maintainer / local_patch_not_selected`。只有官方修复进入可锁定版本并通过现有六类失败输入的真实页面复验后，才重新评估 Risk 稳定能力。

## 保留与清理规则

- 仓库引用逻辑工件名和哈希，不引用个人下载目录或实验目录绝对路径。
- 大型实验产物不进入 Git；提交前检查是否意外 staged。
- 实验目录只能在报告和哈希归档完成、项目文档不再依赖原路径、且项目所有者明确授权后删除。
- 测试、清理脚本和里程碑不得自动删除实验目录。
