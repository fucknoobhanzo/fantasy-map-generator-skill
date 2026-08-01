# Verified JavaScript Commands

Validated against Azgaar `v1.124` / application `1.125.0` in the real page context.

| Command | Result |
| --- | --- |
| `window.pack` | Object after generation |
| `window.grid` | Object after generation |
| `regenerateMap("skill-generation")` | Generates a new map and dispatches `map:generated`; lexical binding, not a `window` property |
| `exportToJson("Minimal")` | Creates JSON download |
| `exportToSvg()` | Creates SVG download |
| `exportToPng()` | Creates PNG download |
| `saveMap("machine")` | Creates `.map` project download |

Use a same-page execution channel. Isolated DOM evaluation cannot establish these
globals. Do not assume a fixed Downloads path.
