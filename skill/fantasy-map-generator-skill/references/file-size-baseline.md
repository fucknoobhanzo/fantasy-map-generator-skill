# File Size Baseline

Observed diagnostic values from one v1.124 map:

| Output | Bytes |
| --- | ---: |
| Minimal JSON | 2,474,672 |
| SVG | 735,411 |
| PNG | 669,702 |
| `.map` | 3,863,946 |

These are warnings-only baselines, not fixed acceptance thresholds.

The 2026-08-01 real-page v0.2.0 verification produced `.map` 3,587,279 bytes,
SVG 633,176 bytes, and PNG 884,738 bytes. These values are also diagnostic only;
they must not replace structural and semantic validation.

The 2026-08-02 geometry-driven Japan case produced `.map` 1,472,114 bytes,
source SVG 311,413 bytes, and PNG 637,356 bytes. The final same-map language
variants produced English SVG 315,167 bytes and Chinese SVG
316,623 bytes. The difference is caused by explicit label text, font metadata, and
the consistent custom-label shadow filters,
not by a different map or geometry. These remain warnings-only diagnostic values.
