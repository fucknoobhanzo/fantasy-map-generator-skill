#!/usr/bin/env node
import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import {mkdtemp, readFile, writeFile} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {promisify} from "node:util";
import {localizeSvg} from "../scripts/localize-svg-labels.mjs";
import {summarizeSvgGeometry} from "../scripts/extract-heightmap-snapshot.mjs";

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixtureSvg = `<svg width="100" height="80"><g id="labels"><g id="states" style="text-shadow:rgb(255, 255, 255) 0px 0px 4px;font:22px &quot;Almendra SC&quot;;"><text id="stateLabel1"><textPath xlink:href="#statePath"><tspan x="0">Old State</tspan></textPath></text></g><g id="burgLabels"><g style="text-shadow:rgb(255, 255, 255) 0px 0px 4px;font:6px &quot;Almendra SC&quot;;"><text id="burgLabel1">Old Town</text></g></g></g></svg>`;
const map = {
  locale: "zh-CN",
  font_family: "Noto Sans SC, Microsoft YaHei, sans-serif",
  native_text_shadow: "none",
  state_labels: {stateLabel1: "旧州"},
  burg_labels: {burgLabel1: "旧城"}
};

const localized = localizeSvg(fixtureSvg, map);
assert.match(localized, /data-label-locale="zh-CN"/);
assert.match(localized, /font-family="Noto Sans SC, Microsoft YaHei, sans-serif"/);
assert.match(localized, /<tspan x="0">旧州<\/tspan>/);
assert.match(localized, /id="burgLabel1"[^>]*font-family="Noto Sans SC, Microsoft YaHei, sans-serif"[^>]*>旧城<\/text>/);
assert.doesNotMatch(localized, /Old State|Old Town/);
assert.match(localized, /text-shadow:none;/);
assert.throws(() => localizeSvg(fixtureSvg, {...map, state_labels: {stateLabel2: "不存在"}}), /native label id not found/);

const multilineSvg = `<svg width="100" height="80"><g id="labels"><text id="stateLabel1"><tspan x="12" dy="0">Old</tspan><tspan x="12" dy="1em">State</tspan></text></g></svg>`;
const multilineLocalized = localizeSvg(multilineSvg, {...map, state_labels: {stateLabel1: "新州"}, burg_labels: {}});
assert.match(multilineLocalized, /<tspan x="12" dy="0">新州<\/tspan><tspan x="12" dy="1em"><\/tspan>/);
assert.equal(
  summarizeSvgGeometry(multilineSvg, "multiline source").geometry_hash,
  summarizeSvgGeometry(multilineLocalized, "multiline localized").geometry_hash
);
assert.throws(
  () => localizeSvg(multilineSvg, {...map, state_labels: {stateLabel1: "新\n州\n府"}, burg_labels: {}}),
  /only 2 tspan elements/
);

const temp = await mkdtemp(path.join(os.tmpdir(), "fantasy-map-localization-"));
const input = path.join(temp, "input.svg");
const mapPath = path.join(temp, "map.json");
const output = path.join(temp, "localized.svg");
await writeFile(input, fixtureSvg, "utf8");
await writeFile(mapPath, JSON.stringify(map), "utf8");
await run(process.execPath, [path.join(root, "scripts", "localize-svg-labels.mjs"), "--svg", input, "--labels", mapPath, "--output", output]);
assert.match(await readFile(output, "utf8"), /data-label-locale="zh-CN"/);

console.log(`localization tests passed: ${temp}`);
