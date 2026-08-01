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

Allowed `mode` values are `original` and the reserved `country-reference`. The latter
is not implemented in v0.1.0.
