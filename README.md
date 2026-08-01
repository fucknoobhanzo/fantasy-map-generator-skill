# Fantasy Map Generator Skill

[中文说明](README.zh-CN.md) | English

This repository contains a reusable Skill for generating original fantasy maps with Azgaar's Fantasy Map Generator. The Skill turns natural-language world requirements into a structured `map-brief`, provides verified page commands, and includes SVG label insertion and output validation without requiring Playwright, CDP, Selenium, or another specific browser automation tool.

## v0.1.0 status

- Skill baseline: Azgaar Release `v1.124`
- Azgaar commit: `15853d2ab92aa1f3caf7ee65bfd6d9f90bdce18e`
- Application version: `1.125.0`
- Supported scope: original fantasy settings, including the `wuxia-world` and `contrast-map` examples
- Deferred to v0.2.0: country-reference research, collision detection, complex label styling, and YAML parsing for automated scripts

## Repository layout

- [`skill/fantasy-map-generator-skill/`](skill/fantasy-map-generator-skill/) — installable Skill package
- [`docs/technical-design.md`](docs/technical-design.md) — implementation and release design
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — branch, review, and release workflow
- [`skill/fantasy-map-generator-skill/examples/`](skill/fantasy-map-generator-skill/examples/) — reusable briefs, locations, and generation records
- [`skill/fantasy-map-generator-skill/scripts/`](skill/fantasy-map-generator-skill/scripts/) — deterministic Node.js helpers

## How the Skill works

1. Convert a natural-language request into a JSON `map-brief`.
2. Open the pinned Azgaar Release and execute commands in the same page JavaScript context.
3. Generate a map and export `.map`, SVG, and PNG files.
4. Add custom labels with `scripts/add-svg-labels.mjs` when needed.
5. Validate the package with `scripts/validate-output.mjs`.

The Skill does not assume a browser download directory. If the browser requires manual saving, record `manual_export: true` and provide the actual paths to the validator.

## Local checks

From `skill/fantasy-map-generator-skill/`:

```powershell
node tests/test-scripts.mjs
```

The helper scripts require Node.js 18 or newer. The repository's validation was run with Node.js `v24.18.1` and npm `11.8.0`.

The Skill's static validator can be run with UTF-8 mode on Windows:

```powershell
python -X utf8 <path-to-quick_validate.py> `
  <repository-root>\skill\fantasy-map-generator-skill
```

## Acknowledgements and upstream relationship

This project is an independent Skill whose runtime target is [Azgaar's Fantasy Map Generator](https://github.com/Azgaar/Fantasy-Map-Generator). We thank the Azgaar project and its contributors for the upstream MIT-licensed project.

This project is not affiliated with, sponsored by, or endorsed by Azgaar. This repository does not include Azgaar source code; it records the Release baseline and verified commands needed by the Skill. Azgaar's license applies to the upstream project and its source code. This repository's MIT License applies only to the original files in this repository.

## License

The original files in this repository are released under the MIT License. See [`LICENSE`](LICENSE). Azgaar's own license applies to the upstream project and its source code.
