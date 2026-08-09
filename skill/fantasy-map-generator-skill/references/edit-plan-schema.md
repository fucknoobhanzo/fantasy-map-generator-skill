# Edit-plan contract

Use an edit-plan as the reviewable internal representation between a user's natural-language request and any Azgaar page edit. Do not ask the user to author this file.

## Contents

- [Workflow](#workflow)
- [Required shape](#required-shape)
- [Selectors](#selectors)
- [Operation matrix](#operation-matrix)
- [Confirmation fingerprint](#confirmation-fingerprint)
- [Path safety](#path-safety)

## Workflow

1. Create the plan with `confirmation.status: pending`, `user_acknowledged_at: null`, `user_confirmation_text: null`, and `plan_hash: null`.
2. Ensure the source `.map` and source SVG are final read-only inputs. If the SVG is missing and `reexport_if_missing` is selected, re-export it before approval.
3. Run `node scripts/edit-plan-parser.mjs --plan edit-plan.yaml --prepare`.
4. Extract the before snapshot, then run `node scripts/selector-resolver.mjs --plan edit-plan.yaml --snapshot before-snapshot.json --prepare`.
5. Show the user the resolved target IDs, parameters, preserve rules, risks, output directories, and the returned `computed_hash`.
6. After approval, set `confirmation.status: approved`, record the time and the user's confirmation text, and copy `computed_hash` to `confirmation.plan_hash`.
7. Run both scripts again without `--prepare`. Continue only when verification is `approved`, execution readiness is `ready`, and all targets remain resolved.

The final command exits nonzero for an unapproved plan, a hash mismatch, or a Risk operation blocked on the locked Azgaar Release.

For low-risk operations that do not require user confirmation, set `confirmation.required: false`, leave `user_acknowledged_at` and `user_confirmation_text` null, and still bind the computed hash before execution. Terrain and all `risk: high` operations always require explicit approval, an acknowledgement time, and the recorded confirmation text.

For `mode: country-reference`, also set `source.generation_record` to the v0.2.0 generation-record format containing source, risk, acknowledgement, and non-GIS evidence; this evidence remains required when the contract is used in v0.3.0. Its content hash is part of the fingerprint.

## Required shape

```yaml
schema_version: "0.3"
plan_id: keep-inland-001
requested_at: "2026-08-07T12:00:00+08:00"
request:
  user_text: "Raise the approved inland cells"
  agent_inferences:
    - "Preserve the coastline"
source:
  map: source/source.map
  svg: source/source.svg
  svg_policy: reject_if_missing
mode: original
operations:
  - id: terrain-001
    family: terrain
    action: adjust_height
    target:
      selector: cell_ids
      subtype: terrain_region
      value: [3566, 3567]
      min_cells: 1
      max_cells: 10
    parameters:
      delta: 5
      heightmap_mode: keep
      allow_erosion: false
      coastline_policy: preserve
      derived_data_expectation: preserve
      expected_affected_domains: [height]
    preserve: [coastline, outside_edit_mask]
    risk: high
confirmation:
  required: true
  status: pending
  user_acknowledged_at: null
  user_confirmation_text: null
  plan_hash: null
outputs:
  staging_directory: edit-session/keep-inland-001/staging
  final_directory: edit-session/keep-inland-001/final
  review_directory: edit-session/keep-inland-001/review
  failed_directory: edit-session/keep-inland-001/failed
  map: edited.map
  png: edited.png
  svg_en: edited.en-US.svg
  svg_zh: edited.zh-CN.svg
```

## Selectors

| Selector | Subtype | Value | Cardinality rule |
| --- | --- | --- | --- |
| `cell_ids` | `terrain_region`, `biome_region` | Non-empty unique integer array | `min_cells` and `max_cells` |
| `bbox_percent` | `terrain_region`, `biome_region` | `[left, top, right, bottom]`, each 0-100 | `min_cells` and `max_cells` |
| `burg_id` | `place` | Non-negative integer | `expected_matches: 1` |
| `native_label_id` | `native_label` | Stable DOM ID | `expected_matches: 1` |
| `added_label_id` | `added_label` | Stable Azgaar added-label ID | `expected_matches: 1` |
| `custom_label_id` | `custom_label` | Stable post-processing label ID | `expected_matches: 1` |

Names may assist discovery but cannot be the final selector. A regional selector may resolve to many cells; this is normal when the count stays inside the approved range.

## Operation matrix

| Family | Actions | Required boundary |
| --- | --- | --- |
| `terrain` | `adjust_height`, `flatten`, `smooth` | Explicit `keep`, `erase`, or `risk`; every terrain plan requires approval |
| `biome` | `paint_biome`, `regenerate_relief_icons` | Land-only targets; a redraw references a plan `paint_biome` operation or uses `scope: existing_biomes` |
| `place` | `rename_place` | `burg_id` only in v0.3.0 |
| `label` | `move_label`, `update_label_text`, `update_label_style` | Keep native, added, and custom label subtypes separate |

`flatten` and `smooth` support only Keep, land filtering, `allow_erosion: false`, and `coastline_policy: preserve`. Risk remains parseable so the request and failure gate can be recorded, but `assessExecutionReadiness` blocks stable execution on Azgaar v1.124.

## Confirmation fingerprint

The SHA-256 fingerprint binds:

- source `.map`, SVG, and optional generation-record paths and content hashes;
- schema version, plan ID, and mode;
- operation order, selectors, parameters, preserve rules, and risk levels;
- normalized absolute staging, final, review, and failed directories;
- all four output filenames.

Object keys are sorted, strings use Unicode NFC, and array order is preserved. Changing any bound field or source file after approval produces `hash_mismatch` and requires a new approval. Confirmation metadata itself is not part of the fingerprint.

## Path safety

The parser resolves existing path ancestors through `realpath`, including Windows junctions and symbolic links. Output directories must not be equal, nested inside one another, or contain the source files after resolution. Directory fields must end in `staging`, `final`, `review`, and `failed`. Output artifact fields are unique filenames with the expected `.map`, `.png`, or `.svg` extension, not absolute paths or traversal paths.

Use [editing-safety-and-recovery.md](editing-safety-and-recovery.md) for session routing and [map-state-snapshot.md](map-state-snapshot.md) for selector input and before/after evidence.
