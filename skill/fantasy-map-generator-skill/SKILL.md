---
name: fantasy-map-generator-skill
description: Create reusable fantasy maps with Azgaar's Fantasy Map Generator from natural-language world requirements. Use when an agent must turn an original setting into a structured map brief, operate a verified Azgaar Release page through any same-page JavaScript execution channel, export .map/SVG/PNG outputs, add custom SVG labels, or validate a generated map package.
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

Create a minimal structured brief before operating the page. Preserve user choices and ask only questions that materially change the map: landmass shape, climate bands, terrain, major water flow, and label language. Use `mode: original` for v0.1.0. Treat `country-reference` as a reserved v0.2.0 mode, not an implemented workflow.

Use [map-brief-schema.md](references/map-brief-schema.md) and keep the brief beside the outputs. v0.2.0 supports both JSON and YAML through `scripts/map-brief-parser.mjs`; use a `.json`, `.yaml`, or `.yml` file and keep the parsed structure identical. For v0.1.0 automated validation, JSON remains a compatible choice. Read [yaml-input-guide.md](references/yaml-input-guide.md) when YAML syntax or parse errors need explanation. If a path contains spaces or special characters, wrap it in double quotes on every platform.

### 2. Verify the page and generate

1. Confirm the page title/version and that a map has finished rendering.
2. Check `typeof window.pack`, `typeof window.grid`, and `typeof mapId`/`typeof window.mapId` in the same page context.
3. Prefer the verified generation entry `regenerateMap("skill-generation")`. Capture the pre/post seed or `mapId`, and listen for `map:generated` when the host supports events.
4. If lexical execution is unavailable, use the page's visible regeneration control and record the workflow as UI-assisted.
5. Do not invent calls for internal modules such as `generate`; only use commands recorded in [js-command-catalog.md](references/js-command-catalog.md).

### 3. Export the deliverables

Use the verified page functions:

- `exportToSvg()` for the editable vector map.
- `exportToPng()` for a shareable raster image.
- `saveMap("machine")` for the editable Azgaar project file.
- `exportToJson("Minimal")` only when structured data is needed for debugging or analysis.

These calls trigger normal browser downloads. Record the generated filename and mark `manual_export: true` if the user must choose a save location or provide the actual path afterwards.

### 4. Add custom labels after SVG export

Run `scripts/add-svg-labels.mjs` outside the browser. v0.1.0 accepts direct SVG user coordinates or percentage coordinates converted from the exported root `width`/`height`. The v1.124 export has no `viewBox`; read [svg-structure-baseline.md](references/svg-structure-baseline.md) before changing the coordinate logic.

Insert labels into a separate `customLabels` group. Preserve native `labels`, `states`, and `burgLabels` groups. Do not implement collision avoidance in v0.1.0; record it as v0.2.0 research.

```powershell
node scripts/add-svg-labels.mjs --svg input.svg --locations locations.json --output labeled.svg
```

For example:

```powershell
node scripts/add-svg-labels.mjs --svg "D:/maps/my map.svg" --locations "D:/maps/locations.json" --output "D:/maps/labeled.svg"
```

### 5. Validate the output package

Run `scripts/validate-output.mjs` with explicit paths. It checks existence and non-empty files, SVG XML structure, required custom labels, and optional generation-record fields. File size is a warning signal, never the sole validity test.

```powershell
node scripts/validate-output.mjs --map output.map --svg labeled.svg --png output.png --brief map-brief.json --record generation-record.json --label 华山派
```

Exit code `0` means the required checks passed. Exit code `1` means a required file or structural check failed.

## Output record

Keep a `generation-record.json` beside each example with the Release tag, commit, application version, seed, executed commands, output paths, validation results, and `manual_export` state. Do not include browser credentials, profile data, or assumed Downloads paths.

## Scope and examples

v0.1.0 covers original settings, the `wuxia-world` example, a contrasting island/desert example, basic SVG label insertion, and output validation. v0.2.0 may add country-reference research, source citations, label collision detection, and more complex styling.

Read [zh-CN-guide.md](references/zh-CN-guide.md) for the user-facing Chinese explanation and the other references only when the task needs their details.
