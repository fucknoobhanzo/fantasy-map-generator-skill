#!/usr/bin/env node
import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import {mkdtemp, readFile, writeFile} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {promisify} from "node:util";

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixture = path.join(root, "tests", "fixtures");
const temp = await mkdtemp(path.join(os.tmpdir(), "fantasy-map-skill-"));
const labeled = path.join(temp, "labeled.svg");
await run(process.execPath, [path.join(root, "scripts", "add-svg-labels.mjs"), "--svg", path.join(fixture, "sample.svg"), "--locations", path.join(fixture, "locations.json"), "--output", labeled]);
const svg = await readFile(labeled, "utf8");
assert.match(svg, /id="customLabels"/);
assert.match(svg, /华山派/);
assert.match(svg, /custom-label-label/);
assert.match(svg, /custom-label-label-2/);
assert.match(svg, /id="stateLabel1"/);
assert.match(svg, /<g id="labels">[\s\S]*<g id="customLabels" data-coordinate-system="user">[\s\S]*<\/g><\/g>/);

const styledLocations = path.join(temp, "styled-locations.json");
const styled = path.join(temp, "styled.svg");
await writeFile(styledLocations, JSON.stringify([
  {
    name: "First line\nSecond line\nHidden line",
    x: 50,
    y: 40,
    style: {
      font_family: "Noto Serif SC",
      font_size: "12px",
      font_weight: 700,
      font_style: "italic",
      fill: "#ffffff",
      text_anchor: "middle",
      stroke: "#000000",
      stroke_width: 1,
      line_height: "14px",
      max_lines: 2,
      shadow_color: "#222222",
      shadow_offset: [2, 3]
    }
  }
]), "utf8");
await run(process.execPath, [
  path.join(root, "scripts", "add-svg-labels.mjs"),
  "--svg", path.join(fixture, "sample.svg"),
  "--locations", styledLocations,
  "--output", styled
]);
const styledSvg = await readFile(styled, "utf8");
assert.match(styledSvg, /<filter id="custom-label-first-line-second-line-hidden-line-shadow"[^>]*>[\s\S]*<feDropShadow dx="2" dy="3" flood-color="#222222" \/><\/filter>/);
assert.match(styledSvg, /font-family="Noto Serif SC"/);
assert.match(styledSvg, /font-size="12px"/);
assert.match(styledSvg, /font-weight="700"/);
assert.match(styledSvg, /font-style="italic"/);
assert.match(styledSvg, /text-anchor="middle"/);
assert.match(styledSvg, /data-truncated="true"/);
assert.match(styledSvg, /<tspan x="50">First line<\/tspan><tspan x="50" dy="14">Second line\.\.\.<\/tspan>/);
assert.match(styledSvg, /filter="url\(#custom-label-first-line-second-line-hidden-line-shadow\)"/);

const map = path.join(temp, "sample.map");
const png = path.join(temp, "sample.png");
const brief = path.join(temp, "brief.json");
const record = path.join(temp, "record.json");
await writeFile(map, Buffer.alloc(128, 2));
await writeFile(png, Buffer.alloc(128, 1));
await writeFile(brief, JSON.stringify({title: "Test", mode: "original"}));
await writeFile(record, JSON.stringify({azgaar_release: "v1.124", application_version: "1.125.0", commands: []}));
const validation = await run(process.execPath, [path.join(root, "scripts", "validate-output.mjs"), "--map", map, "--svg", labeled, "--png", png, "--brief", brief, "--record", record, "--label", "华山派"]);
assert.match(validation.stdout, /"status": "pass"/);

const emptyValidation = await run(process.execPath, [path.join(root, "scripts", "validate-output.mjs")]).catch(error => error);
assert.equal(emptyValidation.code, 1);
assert.match(emptyValidation.stdout, /at least one output file argument is required/);

console.log(`script tests passed: ${temp}`);
