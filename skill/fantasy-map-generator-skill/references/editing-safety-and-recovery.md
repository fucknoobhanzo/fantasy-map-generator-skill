# Editing safety and recovery

Treat each edit as a transaction around a read-only source `.map`. Never export directly over the source file and never promote partially validated output.

## Session layout

```text
edit-session/<plan-id>/
  source/       # read-only input references or copies
  staging/      # the only initial write target
  final/        # appears only after all required checks pass
  review/       # appears only for structurally safe unresolved output
  failed/       # receives failed staging artifacts and diagnostics
  edit-plan.yaml
  edit-record.json
```

The four destination directories are mutually isolated after realpath resolution. Do not pre-create `final`, `review`, or `failed`; promotion renames the entire staging directory on the same filesystem volume.

## State transitions

```text
pending confirmation -> cancelled
approved + matching hash -> staging
staging + all checks pass -> final / pass
staging + safe manual work remains -> review / unresolved
staging + execution or validation failure -> failed / failed
```

An `unresolved` result is allowed only when structural and safety checks pass. Label collisions or a requested visual review may qualify. Broken entity references, missing required invariants, source/hash changes, invalid selectors, and failed exports do not qualify.

## Script boundaries

- `edit-plan-parser.mjs` validates the contract, source hashes, approval binding, Risk gate, and path isolation.
- `selector-resolver.mjs` converts approved selectors to a stable `resolved-target.json`; only `resolved` may execute.
- `compare-map-snapshots.mjs` produces pass/failed/unresolved checks without touching the page.
- `write-edit-record.mjs` builds the final fact record and provides session initialization and same-volume staging promotion helpers. Promotion requires the validated record, rechecks the current plan/source fingerprint, and requires all four non-empty artifacts for `pass` or `unresolved`.

The scripts do not operate a browser and do not patch Azgaar. The host agent remains responsible for loading the source map, extracting page snapshots, executing only catalogued UI-assisted operations, exporting to staging, and reloading the source map after failure.

A `pass` or `unresolved` edit-record must contain exactly one resolved target and one operation result for every planned operation, non-empty invariant checks, page evidence, and both before/after snapshot paths. When using the record CLI, provide `--targets resolved-target.json`, `--operations operation-results.json`, and `--page-evidence page-evidence.json`; the page-evidence file may be a JSON string array or an object with a `page_evidence` array. An empty status-only record is rejected.

```json
{"operations":[{"id":"terrain-001","status":"pass","page_entry":"Heightmap / Keep","warnings":[]}]}
```

## Failure handling

1. Stop the current operation immediately.
2. Keep diagnostic artifacts in staging until the comparison and failure reason are recorded.
3. Route staging to `failed`; do not also create `final`.
4. Reload the original source `.map` in the page.
5. Verify the source identity or record why it is unavailable.
6. Write an edit-record with the operation, selector, failure, rollback evidence, and output location.

For a confirmation rejection or cancellation, do not create output artifact paths. For a hash mismatch, request approval again; do not reuse the earlier acknowledgement.

## Risk boundary

Risk remains in the v0.3.0 schema for forward-compatible parsing, but it is not an executable stable path for Azgaar v1.124 and is not a v0.3.0 release condition. The parser reports `blocked_by_upstream_restore_conflict`. The snapshot comparator still retains the negative integrity checks so an experimental result with duplicate burg cells or broken `burg.cell -> pack.cells.burg[cell]` references is recorded as `failed`; stable Risk execution is a v0.4.0 condition.

Do not modify or distribute Azgaar source to bypass this gate. Re-enable Risk only after an official fix enters a lockable Release and passes the documented real-page regression set.
