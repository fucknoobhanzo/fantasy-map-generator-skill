# Release Baseline

- Upstream: `https://github.com/Azgaar/Fantasy-Map-Generator.git`
- Release tag: `v1.124`
- Commit: `15853d2ab92aa1f3caf7ee65bfd6d9f90bdce18e`
- Application version: `1.125.0`
- Validation URL: `http://127.0.0.1:5173/Fantasy-Map-Generator/`

The original development checkout is separate from the validation worktree. Re-run
the command catalog when changing the upstream Release.

## v0.2.0 real-page verification

- Verified at: `2026-08-01`
- Page globals: `window.pack` and `window.grid` both reported `object`
- Runtime: `seed=579055165`, `mapId=1785598127055`, `pack_cells=4635`, `grid_cells=9975`
- Exports: `exportToSvg()`, `exportToPng()`, and `saveMap("machine")` all downloaded successfully
- Output sizes: `.map` 3,587,279 bytes; SVG 633,176 bytes; PNG 884,738 bytes
- Custom-label integration: Chinese and English labels, explicit multiline `<tspan>`, shadow filter, and one collision adjustment
- Collision report: `status=pass`, `collisionsDetected=1`, `adjusted=1`, `unresolved=[]`
- Native-label preservation: `labels`, `stateLabel1`, and `burgLabel1` remained present in the labeled SVG
- Full output validation: `scripts/validate-output.mjs` returned `status=pass`

The generated artifacts remain in the ignored local `.runtime/e2e/` directory;
the values above are the tracked evidence summary.

## v0.2.0 country-reference acceptance: Japan geometry-driven case

- Verified at: `2026-08-02`
- Brief: `examples/japan-reference/map-brief.yaml`
- Geometry input: `examples/japan-reference/reference-geometry.geojson`
- Geometry source: Natural Earth `1:110m Admin 0 Countries`
- Geometry report: `examples/japan-reference/reference-geometry-report.json`
- Conversion: `coastline_jitter=0.015`, then imported through Azgaar Heightmap Image Converter
- Runtime: `application=1.125.0`, `seed=145120756`, `mapId=1785655349885`, `graph=1280x720`
- Initial template: `archipelago` was used only as the editable starting canvas; the final landform came from the imported reference mask
- Outputs: `.map` 1,472,114 bytes; source SVG 311,413 bytes; final English/Chinese labeled SVGs 315,167/316,623 bytes; PNG 637,356 bytes; mask SVG 2,771 bytes
- Macro-outline check: pass; Hokkaido, Honshu, Shikoku, and Kyushu remain in the expected north-to-south arrangement
- Labels: 3 custom labels, all measured with `opentype.js`; local validation used a system font without recording its private path
- Collision report: `status=pass`, `collisionsDetected=0`, `adjusted=0`, `unresolved=[]`
- Native-label preservation: original Azgaar labels remained present in the labeled SVG
- Full output validation: `scripts/validate-output.mjs` returned `status=pass`

### Same-map language variants

- Shared map: `.map` `output.map`, source SVG `source.svg`, `seed=145120756`, `mapId=1785655349885`
- English output: `labeled.svg`, 315,167 bytes, 23 English state labels and 23 English burg labels
- Chinese output: `labeled.zh-CN.svg`, 316,623 bytes, 23 fixed Chinese fantasy state labels and 23 fixed Chinese fantasy burg labels
- Mapping files: `label-map.en-US.json` and `label-map.zh-CN.json`
- Custom locations: `locations.en-US.json` and `locations.zh-CN.json`
- Font metadata: English `Almendra SC`; Chinese `Noto Sans SC` with host fallback; private font paths are not recorded
- Native-label shadow: disabled in both locale variants; custom-label black drop shadows are consistent in both variants
- Both locale outputs passed SVG structure, label, and collision-report validation

## v0.3.0 guarded-edit verification: Japan Keep case

- Verified at: `2026-08-08`
- Case: `examples/japan-edit/`
- Source: the accepted Japan country-reference `.map` and `source.svg`
- Approved operation: grid cell `5933`, height `50 -> 45`, `Keep` / `Lower`, radius `1`, power `5`, only-land-cells filter
- Persistence: the edited `.map` was saved and loaded again in the Release page; cell `5933` remained at height `45`
- Snapshot comparison: `status=pass`, 34 invariant checks, including approved-target, exact-delta, and changed-cell-count binding; no failures or unresolved items
- Preserved evidence: land count, coastline signature, macro outline, major island layout, outside-mask height hash, and burg bidirectional references
- Outputs: `.map` 1,472,123 bytes; PNG 638,798 bytes; English SVG 324,714 bytes; Chinese SVG 326,186 bytes
- Locale evidence: English and Chinese SVG geometry hashes match; both collision reports are `pass` with zero collisions
- Transaction evidence: `edit-record.json` contains the approved plan binding, resolved target, operation result, before/after snapshot paths, four page-evidence entries, and `session/final` output routing
- Scope boundary: this verifies only `Keep + land filter + one-land-cell adjust_height`; Erase and Risk are not covered by this passing result

## v0.3.0 guarded-edit verification: Original Wuxia case

- Verified at: `2026-08-09`
- Case: `examples/wuxia-edit/`
- Source: original-mode `.map` and pre-edit English SVG; seed `973138312`
- Approved operations: seven land grid cells raised by `+7`; nine land pack cells painted Taiga with native Relief Icons regenerated; Burg `14` renamed to `Huashan Sect`
- Persistence: the edited `.map` was saved and loaded again in the Release page; all three approved operations remained persisted
- Snapshot comparison: `status=pass`, 46 invariant checks, including target resolution, exact height delta, land-only biome scope, Relief Icons counts, and label update; no failures or unresolved items
- Outputs: `.map` 4,930,559 bytes; full PNG 1,483,028 bytes at `960×1280`; English SVG 1,629,947 bytes; Chinese SVG 1,629,967 bytes
- Locale evidence: English and Chinese SVG geometry hashes match
- Scope boundary: this is an original fictional setting; it does not validate country-reference preservation, Erase, or Risk, and it does not claim a separate collision report

## Previous country-reference case (Japan-inspired, superseded)

This earlier case used a random `archipelago` template and therefore tested only
the input contract, safety fields, export pipeline, and label handling. It does not
meet the revised requirement to preserve Japan's macro-outline, so it is retained
only as historical evidence and is not a v0.2.0 country-reference acceptance case.

- Brief: `examples/japan-reference/map-brief.yaml`
- Reference data: 3 facts, 3 separated inferences, 2 recorded public sources
- Safety fields: risk notice shown, user acknowledgement recorded, non-GIS disclaimer recorded
- Runtime: `template=archipelago`, `seed=125102895`, `mapId=1785648406589`, `pack_cells=4099`, `grid_cells=9975`
- `.map`/SVG/PNG: exported, labeled, and validated successfully; sizes are `.map` 2,742,577 bytes, SVG 610,997 bytes, labeled SVG 612,466 bytes, PNG 899,025 bytes
- Labels: `月岚幕府 / Moonmist Court`, `Tideglass Harbor`, `灰潮群岛`; all three used measured font metrics
- Collision: the main label layout passed with no unresolved labels; a separate same-coordinate run adjusted one label and returned `status=pass`
- Native labels: the original `labels`, `stateLabel1`, and `burgLabel1` remained present
- `.map` capture: completed on the rerun with `saveMap("machine")`; the earlier temporary HTTP 429 did not affect the final result
