# SVG Structure Baseline

The v1.124 export uses a root `<svg id="fantasyMap">` with `width="1280"` and
`height="720"`; no `viewBox` was present in the observed export. Main content is
under `#viewbox`. Native labels are under `#labels`, including `#states` and
`#burgLabels`.

Custom labels belong in a separate `#customLabels` group. Preserve native groups and
use root SVG user coordinates. Percentage coordinates may be converted with the
root width and height. Collision detection was introduced in v0.2.0 and remains available in v0.3.0; this baseline describes the v1.124 SVG structure used by both versions.
