---
name: fantasy-map-generator-skill
description: Create and safely revise reusable fantasy maps with Azgaar's Fantasy Map Generator from natural-language requirements, including guarded country-reference maps and reviewable edit plans for existing .map files. Use when an agent must structure a map brief or edit plan, prepare reference geometry, operate a verified Azgaar Release page through a same-page JavaScript or UI-assisted channel, export .map/SVG/PNG outputs, add or localize SVG labels, resolve stable edit targets, compare map snapshots, or validate and record a map package.
---

# Fantasy Map Generator Skill

Use this skill to plan and execute an original fantasy-map workflow without binding the task to Playwright, Chrome DevTools Protocol, Selenium, or another browser automation product. The skill supplies page commands and validation rules; the host agent supplies the browser or console channel.

## Release and execution contract

- Target baseline: Azgaar Release `v1.124`, application version `1.125.0`. Read [release-baseline.md](references/release-baseline.md) before issuing commands.
- Execute commands in the Azgaar page's own JavaScript context. A DOM-only or isolated evaluation realm cannot prove that page globals exist.
- Check the current page before changing state. In the real page context, `window.pack`, `window.grid`, `window.mapId`, `exportToJson`, `exportToSvg`, `exportToPng`, and `saveMap` are available after generation.
- `regenerateMap(...)` is a top-level lexical function, not a `window` property. If the host channel cannot access lexical bindings, use the visible UI regeneration action or ask the user to paste the command into the page console.
- Never assume the browser's Downloads directory. Record the expected filename, ask the user for the actual saved path when necessary, and pass explicit paths to validation scripts.

## Workflow

### 1. Convert the request to a map brief

Create a minimal structured brief before operating the page. Preserve user choices and ask only questions that materially change the map: landmass shape, climate bands, terrain, major water flow, and label language. Use `mode: original` for original settings. Use `mode: country-reference` only when the host agent supplies the named country's public sources, uncertainty notes, risk notice, and a simplified GeoJSON outline. In this mode, `reference_geometry` is required and must use `preservation: macro-outline`; the result must preserve the reference country's major outline and island layout rather than becoming a random archipelago. Read [country-reference-policy.md](references/country-reference-policy.md) and [reference-geometry-guide.md](references/reference-geometry-guide.md) before using this mode.

Use [map-brief-schema.md](references/map-brief-schema.md) and keep the brief beside the outputs. The JSON/YAML `map-brief` contract introduced in v0.2.0 remains active in v0.3.0 through `scripts/map-brief-parser.mjs`; use a `.json`, `.yaml`, or `.yml` file and keep the parsed structure identical. For `country-reference`, the parser requires a GeoJSON geometry path, `preservation: macro-outline`, sources, separated facts/inferences, a displayed risk notice, user acknowledgement, and a non-GIS disclaimer. For v0.1.0 automated validation, JSON remains a compatible choice. Read [yaml-input-guide.md](references/yaml-input-guide.md) when YAML syntax or parse errors need explanation. If a path contains spaces or special characters, wrap it in double quotes on every platform.

### 2. Prepare a country-reference geometry when needed

For `mode: country-reference`, convert the supplied GeoJSON outline before generating the map:

```powershell
node scripts/reference-geometry.mjs --input reference-geometry.geojson --output reference-mask.svg --report reference-geometry-report.json --jitter 0.015 --seed japan-reference-001
```

Import `reference-mask.svg` through Azgaar's Heightmap Image Converter, assign dark pixels to water and light pixels to land, complete the conversion, and let Azgaar regenerate secondary data. Do not choose a random `archipelago` template after importing the reference mask. Read [reference-geometry-guide.md](references/reference-geometry-guide.md) for the complete host-agent workflow.

### 3. Verify the page and generate

1. Confirm the page title/version and that a map has finished rendering.
2. Check `typeof window.pack`, `typeof window.grid`, and `typeof mapId`/`typeof window.mapId` in the same page context.
3. Prefer the verified generation entry `regenerateMap("skill-generation")`. Capture the pre/post seed or `mapId`, and listen for `map:generated` when the host supports events.
4. If lexical execution is unavailable, use the page's visible regeneration control and record the workflow as UI-assisted.
5. Do not invent calls for internal modules such as `generate`; only use commands recorded in [js-command-catalog.md](references/js-command-catalog.md).

### 4. Export the deliverables

Use the verified page functions:

- `exportToSvg()` for the editable vector map.
- `exportToPng()` for a shareable raster image.
- `saveMap("machine")` for the editable Azgaar project file.
- `exportToJson("Minimal")` only when structured data is needed for debugging or analysis.

These calls trigger normal browser downloads. Record the generated filename and mark `manual_export: true` if the user must choose a save location or provide the actual path afterwards.

### 5. Add custom labels after SVG export

Run `scripts/add-svg-labels.mjs` outside the browser. v0.1.0 accepts direct SVG user coordinates or percentage coordinates converted from the exported root `width`/`height`. The v1.124 export has no `viewBox`; read [svg-structure-baseline.md](references/svg-structure-baseline.md) before changing the coordinate logic.

Insert labels into a separate `customLabels` group. Preserve native `labels`, `states`, and `burgLabels` groups. A v0.1.0 invocation omits `--collision`; collision handling was introduced in v0.2.0 and remains available in v0.3.0.

For v0.2.0+ label layout work, including v0.3.0 outputs, measure text before collision decisions with `scripts/font-measurer.mjs`. Read [font-measurement-guide.md](references/font-measurement-guide.md) for font measurement and supported label style fields (`font_family`, `font_size`, `font_weight`, `font_style`, `fill`, `stroke`, `shadow_color`, `shadow_offset`, `max_lines`, and `line_height`). Provide a real `.ttf` or `.otf` path when exact layout matters and treat `measurement: "estimated"` as a fallback signal, not as exact geometry.

Enable the v0.2.0+ collision handling explicitly so existing v0.1.0 commands remain compatible. The resolver checks only custom labels, tries eight directions in a fixed order, and writes a collision report. The default maximum adjustment radius is 48 SVG units; override it when the map scale requires a different conservative limit. If the override is smaller than the default step, the step is reduced to the override.

```powershell
node scripts/add-svg-labels.mjs --svg input.svg --locations locations.json --output labeled.svg --collision --font "C:/Windows/Fonts/NotoSansSC-VF.ttf" --max-adjustment 48 --collision-report labeled.collision.json
```

If the report status is `unresolved`, keep the label and review the listed conflicts instead of moving it indefinitely. A missing font is allowed to fall back to `measurement: "estimated"`, but exact collision decisions should use a supplied font file.

```powershell
node scripts/add-svg-labels.mjs --svg input.svg --locations locations.json --output labeled.svg
```

For example:

```powershell
node scripts/add-svg-labels.mjs --svg "D:/maps/my map.svg" --locations "D:/maps/locations.json" --output "D:/maps/labeled.svg"
```

### 5.1 Produce same-map language variants

When one map needs Chinese and English versions, keep the same `.map` and `source.svg`. Read [label-localization-guide.md](references/label-localization-guide.md), prepare explicit `stateLabelN` and `burgLabelN` mappings, and run `scripts/localize-svg-labels.mjs` before adding locale-specific custom labels. The script does not fetch or machine-translate names; missing native IDs are errors.

```powershell
node scripts/localize-svg-labels.mjs --svg source.svg --labels label-map.zh-CN.json --output native.zh-CN.svg
node scripts/add-svg-labels.mjs --svg native.zh-CN.svg --locations locations.zh-CN.json --output labeled.zh-CN.svg --collision --font "C:/Windows/Fonts/NotoSansSC-VF.ttf" --collision-report collision-report.zh-CN.json
```

For the default bilingual output, run the same steps for English using the same `source.svg` (and therefore the same `.map`, seed, geometry, and coordinates):

```powershell
node scripts/localize-svg-labels.mjs --svg source.svg --labels label-map.en-US.json --output native.en-US.svg
node scripts/add-svg-labels.mjs --svg native.en-US.svg --locations locations.en-US.json --output labeled.en-US.svg --collision --font "<host-supplied-font>" --collision-report collision-report.en-US.json
```

Keep the English and Chinese output records separate, but record that they share the same source map, `seed`, `mapId`, geometry, and coordinates.

### 5.2 Plan guarded edits to an existing map

For an edit request, keep the user's entry point in natural language and generate an internal v0.3.0 edit-plan. Read [edit-plan-schema.md](references/edit-plan-schema.md), [map-state-snapshot.md](references/map-state-snapshot.md), [heightmap-editing-guide.md](references/heightmap-editing-guide.md), and [editing-safety-and-recovery.md](references/editing-safety-and-recovery.md) before changing page state. Use [editing-command-catalog.md](references/editing-command-catalog.md) only for operations that have page evidence on the locked Release.

1. Start with a pending plan and final read-only source files. Run `node scripts/edit-plan-parser.mjs --plan edit-plan.yaml --prepare` to compute the review fingerprint.
2. Extract a before snapshot in the real page context. For locked-Release Heightmap plans with explicit grid `cell_ids`, use `scripts/extract-heightmap-snapshot.mjs` as described in [heightmap-snapshot-guide.md](references/heightmap-snapshot-guide.md) to add deterministic file evidence. Run `scripts/selector-resolver.mjs --prepare` and show the operation, resolved scope, preserve rules, risks, output directories, and computed hash.
3. After explicit approval, bind that hash and rerun both the parser and selector resolver without `--prepare`. Continue only when the plan is approved and every target remains `resolved`.
4. For terrain operations, generate the browser-independent workflow with `scripts/heightmap-workflow.mjs`. It maps `flatten` to Azgaar's `Align` brush, enforces the Keep land filter, records Erase's `allowErosion` setting, and blocks Risk on the locked Release.
5. Export all edited artifacts to staging, extract the after snapshot, and run `scripts/compare-map-snapshots.mjs`.
6. Use `scripts/write-edit-record.mjs` to record `pass`, `failed`, `unresolved`, or `cancelled`. Route passing output to `final`, structurally safe manual-review output to `review`, and failed output to `failed`.

These scripts implement the pure-data M2 contract; they do not automate the browser or patch Azgaar. Risk remains represented in the schema but is blocked from stable execution on v1.124 pending an official upstream fix and real-page revalidation. Never downgrade a burg reference conflict or missing required invariant to `unresolved`.

### 6. Validate the output package

Run `scripts/validate-output.mjs` with explicit paths. It checks existence and non-empty files, SVG XML structure, required custom labels, and optional generation-record fields. File size is a warning signal, never the sole validity test.

```powershell
node scripts/validate-output.mjs --map output.map --svg labeled.svg --png output.png --brief map-brief.json --record generation-record.json --collision-report labeled.collision.json --label 华山派
```

Exit code `0` means the required checks passed. Exit code `1` means a required file or structural check failed.

## Output record

Keep a `generation-record.json` beside each example with the Release tag, commit, application version, seed, executed commands, output paths, validation results, locale mappings, and `manual_export` state. Do not include browser credentials, profile data, system font paths, or assumed Downloads paths.

## Scope and examples

v0.1.0 covers original settings, the `wuxia-world` example, a contrasting island/desert example, basic SVG label insertion, and output validation. v0.2.0 adds the JSON/YAML brief contract, country-reference geometry safeguards, the font-measurement foundation, complete custom-label styling, opt-in collision handling, and explicit same-map language variants. These generation capabilities remain active in v0.3.0. v0.3.0 adds guarded editing of existing maps through `edit-plan`, including Keep/Erase heightmap workflows, land biome and native Relief Icons editing, and place/label editing; its public examples are `examples/japan-edit/` and `examples/wuxia-edit/`. The Japan reference case is valid only after its imported outline preserves the reference macro shape; see `examples/japan-reference/` for the complete generation record. Risk remains a v0.4.0 stable-execution boundary. The listed examples and evidence are public release artifacts; other local runtime artifacts remain excluded.

Read [zh-CN-guide.md](references/zh-CN-guide.md) for the user-facing Chinese explanation and the other references only when the task needs their details.
