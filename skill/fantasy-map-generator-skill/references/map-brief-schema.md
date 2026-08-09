# Map Brief Schema

Use this schema as the compact contract between a natural-language request and the
Azgaar page workflow.

```json
{
  "title": "Wuxia World",
  "mode": "original",
  "seed": "optional-string-or-number",
  "shape": {"orientation": "north-south", "aspect_ratio": "tall-and-narrow"},
  "terrain": {
    "north": "mountains-and-icefields",
    "middle": "hills-and-forests",
    "south": "open-plains",
    "elevation_gain": "steep"
  },
  "water": {"major_rivers": {"count": 2, "direction": "north-to-south"}, "lakes": true},
  "places": [{"name": "Huashan Sect", "type": "monastery", "region": "western mountains"}],
  "labels": {"language": "zh-CN"},
  "notes": "Original fantasy setting; do not copy a real political map."
}
```

Allowed `mode` values are `original` and `country-reference`. The country-reference
mode is a guarded input contract introduced in v0.2.0 and still active in v0.3.0; read
[country-reference-policy.md](country-reference-policy.md) before using it. The v0.3.0
`edit-plan` contract is separate and applies only when revising an existing `.map`.

## Country-reference extension

```yaml
title: Hinomori Reference Map
mode: country-reference
reference_country: Japan
reference_summary:
  facts:
    - north-south island arc
  inferences:
    - preserve the macro-outline and major island layout, then stylize names and terrain
reference_geometry:
  format: geojson
  path: examples/japan-reference/reference-geometry.geojson
  preservation: macro-outline
  major_islands:
    - Hokkaido
    - Honshu
    - Shikoku
    - Kyushu
  stylization:
    coastline_jitter: 0.015
    internal_boundaries: fictional
sources:
  - url: https://example.com/geography
    title: Public geography reference
    accessed_at: 2026-08-01
    facts:
      - north-south island arc
risk_notice_shown: true
user_acknowledged: true
data_disclaimer: Artistically transformed geography preserving the reference country's macro-outline; not a GIS map or an authoritative map of Japan.
```

The parser requires a non-empty `reference_country`, separate non-empty `facts` and
`inferences`, a `reference_geometry` object with `format: geojson`, a local path and
`preservation: macro-outline`, at least one HTTP(S) source, a risk notice acknowledgement,
a user acknowledgement, and a non-empty disclaimer. The source URL is recorded for
traceability; the Skill does not fetch it.
