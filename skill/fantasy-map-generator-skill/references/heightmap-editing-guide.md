# Heightmap editing workflow

This guide defines the browser-independent execution contract for v0.3.0
terrain edits. The host agent supplies the page or UI channel; the Skill does
not bind to Playwright, Chrome DevTools Protocol, or another browser product.

Generate the page workflow after the edit plan is approved:

```powershell
node scripts/heightmap-workflow.mjs --plan edit-plan.yaml --operation-id terrain-001 --output heightmap-workflow.json
```

Use `--prepare` while showing a pending plan to the user. Do not execute a
workflow until the plan is approved, its source fingerprint still matches, and
the selector resolver reports `resolved`.

## Keep

`Keep` is conservative only when the page filter is explicitly set to `only
land cells`. The workflow maps `adjust_height` to `Raise` or `Lower`, maps
`flatten` to Azgaar's `Align` brush, and maps `smooth` to the `Smooth` brush.
`allow_erosion` must be `false`, and the after snapshot must preserve land
count, coastline signature, and the height hash outside the edit mask.

The edit-plan stores Smooth `power` as a normalized value between `0` and `1`.
The locked Release page exposes an integer Power control from `1` to `10`;
the generated workflow emits both values (`normalized_power` and
`page_power`). For example, plan `power: 0.5` must be entered in the page as
Power `5`. Never type the normalized value directly into the page control.

## Erase

`Erase` is a high-risk operation. The page may regenerate rivers, climate,
biomes, cultures, states, burgs, routes, and economic data. Capture the actual
cell filter and `allowErosion.checked` immediately before finalization. Put
those facts in `after.execution_evidence[operation_id]`, for example:

```json
{
  "filter": "only land cells",
  "allow_erosion": false,
  "allow_erosion_captured_before_finalize": true,
  "finalize": {"status": "pass"},
  "reload": {"status": "pass"},
  "exports": {
    "status": "pass",
    "artifacts": {"map": "pass", "png": "pass", "svg_en": "pass", "svg_zh": "pass"}
  },
  "rollback": {"data_status": "pass", "visual_status": "pass"}
}
```

A passing result also requires a regeneration report and reference-integrity
checks. Old entity IDs, names, and counts are not preservation invariants. A
missing `allowErosion` capture, failed reload/export, or broken reference is a
structural failure. A data rollback with only partial visual rollback stays in
`review` as `unresolved` and cannot be promoted to `final`.

## Risk

`Risk` remains blocked on the locked Azgaar Release because restoration can
create duplicate burg cells and broken reverse references. The workflow emits
a negative gate only; it cannot produce a `final` result. Experimental output
must be recorded as `failed` and the source map reloaded.

## Common transaction

1. Load the read-only source `.map` in the same page context.
2. Capture a before snapshot and resolve the approved target.
3. Run the generated UI-assisted steps.
4. Export to isolated staging, capture the after snapshot, and compare it.
5. Write the edit record and promote only a passing staging session.
6. On any failed structural, export, or reload check, route staging to
   `failed` and reload the source map.
