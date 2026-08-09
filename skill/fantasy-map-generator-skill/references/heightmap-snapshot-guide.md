# Heightmap snapshot extraction

Use `extract-heightmap-snapshot.mjs` for the locked Azgaar v1.124 `.map` serialization when a terrain plan uses explicit grid `cell_ids`. The extractor does not operate the page or reproduce Azgaar generation. It reads the serialized header, grid points/heights, burg references, and supplied locale SVG geometry to build deterministic comparison evidence.

## Before snapshot

```powershell
node scripts/extract-heightmap-snapshot.mjs `
  --map source.map `
  --operation-id terrain-001 `
  --cell-ids 5933 `
  --phase before `
  --svg-en source.en-US.svg `
  --svg-zh source.zh-CN.svg `
  --output before-snapshot.json
```

The output records the seed, mapId, dimensions, selected grid cells, land count, exact land mask, mask-external height hash, active burg cell references, native SVG groups, and locale geometry hashes. It normalizes CRLF inside the embedded map SVG in the same way as the locked Release loader.

## After snapshot

Provide the original map as the baseline so the extractor can calculate `changed_cells`:

```powershell
node scripts/extract-heightmap-snapshot.mjs `
  --map edited.map `
  --baseline-map source.map `
  --operation-id terrain-001 `
  --cell-ids 5933 `
  --phase after `
  --svg-en edited.en-US.svg `
  --svg-zh edited.zh-CN.svg `
  --output after-snapshot.json
```

Then run `compare-map-snapshots.mjs`. For Keep, any land-mask, coastline, macro-outline, major-island-layout, or out-of-mask height change is a structural failure.

## Boundaries

- The extractor is Release-locked to application version `1.125.0` from Release `v1.124`; revalidate the field layout before changing the baseline.
- Target IDs are Heightmap grid cell IDs shown by the Keep/Erase editor, not post-generation pack cell IDs from Cell Details.
- Geometry hashing ignores localized text content and text element IDs, but retains map paths, transforms, label anchor coordinates, and group structure.
- Use the real page for target discovery, editing, export, save/reload, visual review, and page evidence.
- Biome operations use pack cells and are not input to this heightmap-specific extractor.
