# Fantasy Map Generator Skill

[中文说明](README.zh-CN.md) | English

Fantasy Map Generator Skill is a reusable, browser-tool-agnostic Skill for AI agents that create original fantasy maps with [Azgaar's Fantasy Map Generator](https://github.com/Azgaar/Fantasy-Map-Generator).

You describe the map in natural language. The host agent turns that request into a structured brief, operates a verified Azgaar Release page, exports the map, adds localized labels when needed, and validates the resulting files.

This README is the human-facing project overview. The agent-facing execution rules are in [`skill/fantasy-map-generator-skill/SKILL.md`](skill/fantasy-map-generator-skill/SKILL.md).

## Project status

- Latest published release: `v0.3.0`
- Compatible Azgaar Release: `v1.124`

## Compatibility

The current verified baseline is Azgaar Fantasy Map Generator Release `v1.124` (application version `1.125.0`, commit `15853d2ab92aa1f3caf7ee65bfd6d9f90bdce18e`). See [`release-baseline.md`](skill/fantasy-map-generator-skill/references/release-baseline.md) for the detailed command and re-verification record.

## Use it with an agent

Give the agent a normal natural-language request, for example:

> Use Fantasy Map Generator Skill to create an original wuxia-inspired fantasy map based on Japan's major island layout. Keep Hokkaido, Honshu, Shikoku, and Kyushu in recognizable relative positions, but fictionalize the internal regions, names, settlements, and political entities. Produce English and Chinese SVG variants from the same map, measure the custom labels with a host-provided font, run collision checks, and return the `.map`, PNG, both SVGs, and validation results.

The agent is responsible for choosing the appropriate browser execution channel and for running the helper scripts. You normally do not need to type `node scripts/...` commands yourself.

The Skill does not require multimodal model support for map generation, JavaScript execution, YAML/JSON handling, font measurement, or collision checks. Visual acceptance still benefits from a human or multimodal reviewer. If the host agent cannot access the internet, a country-reference request must provide a local GeoJSON outline or use an existing checked-in example.

## Japan reference example

The Japan case is the main country-reference example. It preserves the supplied macro-outline and major island arrangement while fictionalizing internal details. English and Chinese outputs share the same `.map`, seed, map geometry, and label coordinates:

- [English SVG](skill/fantasy-map-generator-skill/examples/japan-reference/labeled.svg)
- [中文 SVG](skill/fantasy-map-generator-skill/examples/japan-reference/labeled.zh-CN.svg)
- [Generation record](skill/fantasy-map-generator-skill/examples/japan-reference/generation-record.json)
- [Natural Earth-derived reference geometry](skill/fantasy-map-generator-skill/examples/japan-reference/reference-geometry.geojson)

The case is an artistic fantasy transformation, not a GIS map or an authoritative statement about Japan's political boundaries. The repository records the public data sources, risk acknowledgement, language mappings, font measurement state, and collision reports beside the outputs.

## Wuxia editing example

The original-mode Wuxia case demonstrates v0.3.0 guarded editing on one saved map: seven land grid cells raised by `+7`, nine land pack cells painted Taiga with native Relief Icons regenerated, and Burg `14` renamed to `Huashan Sect`. It is a fictional setting, not a real-world country-reference map.

- [Full PNG (960x1280)](skill/fantasy-map-generator-skill/examples/wuxia-edit/session/final/wuxia-edit.png)
- [English SVG](skill/fantasy-map-generator-skill/examples/wuxia-edit/session/final/wuxia-edit.en-US.svg)
- [中文 SVG](skill/fantasy-map-generator-skill/examples/wuxia-edit/session/final/wuxia-edit.zh-CN.svg)
- [Edited `.map`](skill/fantasy-map-generator-skill/examples/wuxia-edit/session/final/wuxia-edit.map)
- [Edit plan](skill/fantasy-map-generator-skill/examples/wuxia-edit/edit-plan.json)
- [Edit record](skill/fantasy-map-generator-skill/examples/wuxia-edit/edit-record.json)
- [Comparison report](skill/fantasy-map-generator-skill/examples/wuxia-edit/comparison.json)

## What the host environment needs

- A verified Azgaar Release page and a way to execute JavaScript in that same page context;
- Node.js 18 or newer for the repository helper scripts;
- A local `.ttf` or `.otf` font when exact custom-label measurement matters;
- For `country-reference`, a user-provided or legally obtained simplified GeoJSON outline and its source record.

The Skill is not tied to Playwright, Chrome DevTools Protocol, Selenium, or another specific browser automation product. It provides the agent with the knowledge and contracts; the host agent supplies the execution tools.

## Repository guide

- [`skill/fantasy-map-generator-skill/SKILL.md`](skill/fantasy-map-generator-skill/SKILL.md) — agent-facing instructions and workflow;
- [`skill/fantasy-map-generator-skill/examples/`](skill/fantasy-map-generator-skill/examples/) — reusable briefs, maps, SVG variants, and generation records;
- [`skill/fantasy-map-generator-skill/scripts/`](skill/fantasy-map-generator-skill/scripts/) — deterministic Node.js helper scripts;
- [`skill/fantasy-map-generator-skill/references/`](skill/fantasy-map-generator-skill/references/) — input schemas, country-reference policy, localization, font, and validation guidance;
- [`docs/technical-design.md`](docs/technical-design.md) — v0.1.0 historical baseline and version navigation;
- [`docs/technical-design-v0.2.0.md`](docs/technical-design-v0.2.0.md) — historical v0.2.0 implementation scope and acceptance design;
- [`docs/requirements-v0.3.0.md`](docs/requirements-v0.3.0.md) — current v0.3.0 product requirements;
- [`docs/technical-design-v0.3.0.md`](docs/technical-design-v0.3.0.md) — current v0.3.0 editing design and release boundary;
- [`docs/technical-design-v0.4.0-risk.md`](docs/technical-design-v0.4.0-risk.md) — planned Risk follow-up;
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — branch, review, and release rules;
- [`README.zh-CN.md`](README.zh-CN.md) — Chinese project overview.

Version history and release-specific notes are maintained in GitHub Releases rather than duplicated in this overview.

## Upstream relationship and licence

This is an independent Skill that targets [Azgaar's Fantasy Map Generator](https://github.com/Azgaar/Fantasy-Map-Generator). Thanks to the Azgaar project and its contributors for the upstream MIT-licensed software.

This repository is not affiliated with, sponsored by, or endorsed by Azgaar, and it does not include Azgaar source code. Azgaar's licence applies to the upstream project and its source code. The MIT License in this repository applies only to this repository's original files; see [`LICENSE`](LICENSE).
