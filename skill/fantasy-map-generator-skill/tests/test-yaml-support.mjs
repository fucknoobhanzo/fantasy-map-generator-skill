#!/usr/bin/env node
import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import {mkdtemp, readFile, writeFile} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {promisify} from "node:util";
import {parseMapBriefText, readMapBrief} from "../scripts/map-brief-parser.mjs";

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixture = path.join(root, "tests", "fixtures");
const temp = await mkdtemp(path.join(os.tmpdir(), "fantasy-map-yaml-"));
const yamlBrief = `# YAML map brief\ntitle: YAML Test\nmode: original\nterrain:\n  north: mountains\nplaces:\n  - name: 华山派\n    type: monastery\ndescription: |\n  First line\n  Second line\n`;

const parsedYaml = parseMapBriefText(yamlBrief, {format: "yaml", sourceName: "inline.yaml"});
assert.equal(parsedYaml.title, "YAML Test");
assert.equal(parsedYaml.places[0].name, "华山派");
assert.equal(parsedYaml.description.trim(), "First line\nSecond line");

const parsedJson = parseMapBriefText(JSON.stringify({title: "JSON Test", mode: "original"}), {format: "json", sourceName: "inline.json"});
assert.equal(parsedJson.mode, "original");
const parsedBomJson = parseMapBriefText(`\uFEFF${JSON.stringify({title: "BOM Test", mode: "original"})}`, {format: "json", sourceName: "bom.json"});
assert.equal(parsedBomJson.title, "BOM Test");

const boundaryYaml = String.raw`title: 'Quote "# and slash \ value'
mode: original
seed: null
places: []
labels: {}
notes: 'C:\maps\test # keep'
`;
const parsedBoundary = parseMapBriefText(boundaryYaml, {format: "yaml", sourceName: "boundary.yaml"});
assert.equal(parsedBoundary.title, 'Quote "# and slash \\ value');
assert.equal(parsedBoundary.seed, null);
assert.deepEqual(parsedBoundary.places, []);
assert.deepEqual(parsedBoundary.labels, {});
assert.equal(parsedBoundary.notes, "C:\\maps\\test # keep");

assert.throws(
  () => parseMapBriefText("title: [unclosed\n", {format: "yaml", sourceName: "broken.yaml"}),
  /broken\.yaml: invalid YAML at line \d+, column \d+/
);
assert.throws(
  () => parseMapBriefText("title: Test\nmode: invalid\n", {format: "yaml", sourceName: "invalid-mode.yaml"}),
  /invalid-mode\.yaml: mode must be one of/
);
assert.throws(
  () => parseMapBriefText("title: Test\nmode: country-reference\n", {format: "yaml", sourceName: "country.yaml"}),
  /country\.yaml: country-reference mode requires reference_country/
);

const countryBrief = `title: Japan-inspired Fantasy Archipelago
mode: country-reference
reference_country: Japan
reference_summary:
  facts:
    - north-south island arc
  inferences:
    - broken fantasy island chain
sources:
  - url: https://example.com/geography
    title: Public geography reference
    accessed_at: 2026-08-01
    facts:
      - north-south island arc
risk_notice_shown: true
user_acknowledged: true
data_disclaimer: Artistically inspired fantasy geography; not a GIS map.
reference_geometry:
  format: geojson
  path: examples/japan-reference/reference-geometry.geojson
  preservation: macro-outline
`;
const parsedCountry = parseMapBriefText(countryBrief, {format: "yaml", sourceName: "country-valid.yaml"});
assert.equal(parsedCountry.reference_country, "Japan");
assert.equal(parsedCountry.sources.length, 1);
assert.equal(parsedCountry.reference_geometry.preservation, "macro-outline");

assert.throws(
  () => parseMapBriefText(JSON.stringify({title: "Country", mode: "country-reference", reference_country: "Japan"}), {format: "json", sourceName: "country-no-sources.json"}),
  /country-no-sources\.json: country-reference mode requires reference_summary/
);
assert.throws(
  () => parseMapBriefText(JSON.stringify({title: "Country", mode: "country-reference", reference_country: "Japan", reference_summary: {facts: ["fact"], inferences: ["inference"]}, sources: [{url: "not-a-url", title: "Source", accessed_at: "2026-08-01"}], risk_notice_shown: true, user_acknowledged: true, data_disclaimer: "Not GIS"}), {format: "json", sourceName: "country-bad-url.json"}),
  /country-bad-url\.json: sources\[0\]\.url must be an http\(s\) URL/
);
assert.throws(
  () => parseMapBriefText(JSON.stringify({title: "Country", mode: "country-reference", reference_country: "Japan", reference_summary: {facts: ["fact"], inferences: ["inference"]}, sources: [{url: "https://example.com", title: "Source", accessed_at: "2026-08-01"}], risk_notice_shown: false, user_acknowledged: true, data_disclaimer: "Not GIS"}), {format: "json", sourceName: "country-no-risk.json"}),
  /country-no-risk\.json: country-reference mode requires risk_notice_shown: true/
);
assert.throws(
  () => parseMapBriefText(JSON.stringify({title: "Country", mode: "country-reference", reference_country: "Japan", reference_summary: {facts: ["fact"], inferences: ["inference"]}, sources: [{url: "https://example.com", title: "Source", accessed_at: "2026-08-01"}], risk_notice_shown: true, user_acknowledged: true, data_disclaimer: "Not GIS"}), {format: "json", sourceName: "country-no-geometry.json"}),
  /country-no-geometry\.json: country-reference mode requires reference_geometry/
);

const briefPath = path.join(temp, "map-brief.yaml");
await writeFile(briefPath, yamlBrief, "utf8");
const parsedFile = await readMapBrief(briefPath);
assert.equal(parsedFile.title, "YAML Test");

const mapPath = path.join(temp, "sample.map");
const svgPath = path.join(temp, "sample.svg");
const pngPath = path.join(temp, "sample.png");
const recordPath = path.join(temp, "record.json");
await writeFile(mapPath, Buffer.alloc(128, 2));
await writeFile(svgPath, await readFile(path.join(fixture, "sample.svg")));
await writeFile(pngPath, Buffer.alloc(128, 1));
await writeFile(recordPath, JSON.stringify({azgaar_release: "v1.124", application_version: "1.125.0", commands: []}));
const validation = await run(process.execPath, [
  path.join(root, "scripts", "validate-output.mjs"),
  "--map", mapPath,
  "--svg", svgPath,
  "--png", pngPath,
  "--brief", briefPath,
  "--record", recordPath
]);
assert.match(validation.stdout, /"status": "pass"/);

console.log(`yaml support tests passed: ${temp}`);
