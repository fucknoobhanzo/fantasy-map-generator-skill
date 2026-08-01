# SVG Structure Baseline

The v1.124 export uses a root `<svg id="fantasyMap">` with `width="1280"` and
`height="720"`; no `viewBox` was present in the observed export. Main content is
under `#viewbox`. Native labels are under `#labels`, including `#states` and
`#burgLabels`.

Custom labels belong in a separate `#customLabels` group. Preserve native groups and
use root SVG user coordinates. Percentage coordinates may be converted with the
root width and height. Collision detection is deferred to v0.2.0.
