# Map-state snapshot contract

Capture snapshots in the same Azgaar page context used for editing. The scripts compare JSON evidence; they do not parse the full `.map` format and do not invent missing runtime facts.

## Minimum structure

```json
{
  "schema_version": "0.3",
  "phase": "before",
  "release": {
    "tag": "v1.124",
    "commit": "15853d2ab92aa1f3caf7ee65bfd6d9f90bdce18e",
    "application_version": "1.125.0"
  },
  "identity": {"seed": 123, "map_id": 1001},
  "map": {
    "width": 1000,
    "height": 500,
    "viewbox": [0, 0, 1000, 500],
    "land_count": 2919,
    "coastline_signature": "sha256:...",
    "macro_outline_hash": "sha256:...",
    "major_island_layout_hash": "sha256:..."
  },
  "cells": [
    {"id": 3566, "x": 200.5, "y": 140.2, "height": 30, "land": true, "biome_id": 6}
  ],
  "targets": {
    "terrain-001": {
      "matched_ids": [3566],
      "height_hash": "sha256:...",
      "cells": [{"id": 3566, "height": 35, "land": true}]
    }
  },
  "invariants": {
    "outside_edit_mask_height_hash": "sha256:...",
    "outside_biome_hash": "sha256:...",
    "biome_hash": "sha256:..."
  },
  "places": {
    "active_burgs": [{"id": 42, "cell": 120}],
    "cell_burg_refs": {"120": 42}
  },
  "svg": {
    "groups": ["labels", "states", "burgLabels"],
    "required_groups": ["labels"],
    "locale_geometry_hashes": {"en-US": "sha256:...", "zh-CN": "sha256:..."},
    "relief_icons": {"water_count": 0, "river_count": 0, "families": {"deciduous": 20}}
  }
}
```

The selector resolver accepts `cells` with either `id`/`x`/`y` or Azgaar-like `i`/`p` fields. Entity collections are `burgs`, `native_labels`, `added_labels`, and `custom_labels`, each as an array or ID-keyed object.

## Target evidence

Create one `targets[operation_id]` entry for every operation in both snapshots. Add `changed_cells` to the after snapshot. Record:

- resolved stable IDs;
- target height or biome summaries and hashes;
- changed cell count after editing;
- land/water state for Keep and biome targets;
- the edited name, text, coordinates, or style for place and label operations.

`changed_cells: 0` is a no-op and becomes `unresolved`, not `pass`.

## Operation-specific evidence

- Keep: record `land_count`, `coastline_signature`, and `outside_edit_mask_height_hash` before and after.
- Erase: add `regeneration_reports[operation_id]` and a passing `reference_integrity` report. The after snapshot must also include `execution_evidence[operation_id]` with the page filter, the boolean `allow_erosion`, `allow_erosion_captured_before_finalize: true`, passing `finalize`, `reload`, and four-artifact `exports` checks, plus `rollback.data_status`. `rollback.visual_status: partial|unavailable` is `unresolved`; a missing or failed execution field is structural `failed`. Erase may rebuild the SVG display groups, so comparison only requires the declared `required_groups`, not every before-snapshot group.
- Risk: add `places.active_burgs`, `places.cell_burg_refs`, and `entity_mappings[operation_id]`. Duplicate cells or broken reverse references are structural failures.
- `paint_biome`: record target cell `land` and `biome_id`, plus `outside_biome_hash`.
- `regenerate_relief_icons`: preserve `biome_hash`; summarize icon families and record water/river counts rather than exact random coordinates.
- Place and labels: record stable target IDs and the resulting semantic or visual value.

## Unavailable values

Use the literal `"unavailable"` only when the page channel cannot obtain a field, and add a sibling reason such as `seed_unavailable_reason`. Do not use empty strings or silently omit required safety evidence. Missing Keep coastline evidence, Erase integrity evidence, or Risk burg-reference evidence prevents a passing result.

## Comparison

Run:

```powershell
node scripts/compare-map-snapshots.mjs --before before-snapshot.json --after after-snapshot.json --plan edit-plan.yaml --output comparison.json
```

The output status is `pass`, `failed`, or `unresolved`. `failed` wins over `unresolved`. A Risk plan always retains the locked-Release execution blocker even if an experimental snapshot has internally consistent references.
