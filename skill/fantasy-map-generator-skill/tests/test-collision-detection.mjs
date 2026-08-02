#!/usr/bin/env node
import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import {mkdtemp, readFile, writeFile} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {promisify} from "node:util";
import {boxesOverlap, labelBox, resolveLabelCollisions} from "../scripts/label-collision.mjs";

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bounds = {left: 0, top: 0, right: 100, bottom: 80};
const label = (id, x, y, extra = {}) => ({
  id,
  name: id,
  x,
  y,
  width: 20,
  height: 12,
  ascent: 9,
  measurement: "estimated",
  ...extra
});

const overlapResult = resolveLabelCollisions([label("first", 50, 40), label("second", 50, 40)], bounds, {step: 8, maxAdjustmentRadius: 16});
assert.equal(overlapResult.labels[0].collisionStatus, "unchanged");
assert.equal(overlapResult.labels[1].collisionStatus, "adjusted");
assert.equal(overlapResult.labels[1].y, 24);
assert.equal(overlapResult.report.adjusted, 1);
assert.equal(overlapResult.report.unresolved.length, 0);
assert.equal(boxesOverlap(overlapResult.labels[0].box, overlapResult.labels[1].box), false);

const boundaryResult = resolveLabelCollisions([label("near-top", 50, 5)], bounds, {step: 8, maxAdjustmentRadius: 16});
assert.equal(boundaryResult.labels[0].collisionStatus, "adjusted");
assert.equal(boundaryResult.labels[0].y, 13);
assert.ok(boundaryResult.labels[0].conflicts.includes("map-boundary"));

const unresolvedResult = resolveLabelCollisions([label("too-large", 50, 40, {width: 120, height: 100, ascent: 60})], bounds, {step: 8, maxAdjustmentRadius: 16});
assert.equal(unresolvedResult.labels[0].collisionStatus, "unresolved");
assert.equal(unresolvedResult.report.status, "unresolved");
assert.deepEqual(unresolvedResult.report.unresolved, ["too-large"]);

const zeroWidthResult = resolveLabelCollisions([label("combining", 50, 40, {width: 0})], bounds, {step: 4, maxAdjustmentRadius: 4});
assert.equal(zeroWidthResult.labels[0].collisionStatus, "unchanged");
assert.ok(zeroWidthResult.labels[0].box.width > 0);

const smallRadiusResult = resolveLabelCollisions([
  label("first-small", 50, 40, {width: 4, height: 4, ascent: 3}),
  label("second-small", 50, 40, {width: 4, height: 4, ascent: 3})
], bounds, {maxAdjustmentRadius: 4});
assert.equal(smallRadiusResult.labels[1].collisionStatus, "adjusted");
assert.equal(smallRadiusResult.labels[1].y, 36);

const measuredBox = labelBox(label("middle", 50, 40, {textAnchor: "middle", width: 20}));
assert.equal(measuredBox.left, 40);
assert.equal(measuredBox.right, 60);

const temp = await mkdtemp(path.join(os.tmpdir(), "fantasy-map-collision-"));
const locationsPath = path.join(temp, "locations.json");
const outputPath = path.join(temp, "labeled.svg");
const reportPath = path.join(temp, "collision-report.json");
await writeFile(locationsPath, `\uFEFF${JSON.stringify([
  {name: "Alpha", x: 50, y: 40, style: {"font-size": "10px"}},
  {name: "Beta", x: 50, y: 40, style: {"font-size": "10px"}}
])}`, "utf8");
await run(process.execPath, [
  path.join(root, "scripts", "add-svg-labels.mjs"),
  "--svg", path.join(root, "tests", "fixtures", "sample.svg"),
  "--locations", locationsPath,
  "--output", outputPath,
  "--collision",
  "--collision-report", reportPath
]);
const svg = await readFile(outputPath, "utf8");
const report = JSON.parse(await readFile(reportPath, "utf8"));
assert.match(svg, /data-collision-status="unchanged"/);
assert.match(svg, /data-collision-status="adjusted"/);
assert.match(svg, /data-original-y="40"/);
assert.match(svg, /id="stateLabel1">Example State<\/text>/);
assert.equal(report.status, "pass");
assert.equal(report.adjusted, 1);
assert.equal(report.unresolved.length, 0);
const validation = await run(process.execPath, [
  path.join(root, "scripts", "validate-output.mjs"),
  "--svg", outputPath,
  "--collision-report", reportPath
]);
assert.match(validation.stdout, /"status": "pass"/);

const multilineLocationsPath = path.join(temp, "multiline-locations.json");
const multilineOutputPath = path.join(temp, "multiline.svg");
await writeFile(multilineLocationsPath, JSON.stringify([
  {name: "Line One\nLine Two", x: 50, y: 40, style: {"font-size": "8px", "line-height": "10px"}}
]), "utf8");
await run(process.execPath, [
  path.join(root, "scripts", "add-svg-labels.mjs"),
  "--svg", path.join(root, "tests", "fixtures", "sample.svg"),
  "--locations", multilineLocationsPath,
  "--output", multilineOutputPath,
  "--collision"
]);
const multilineSvg = await readFile(multilineOutputPath, "utf8");
assert.match(multilineSvg, /data-line-count="2"/);
assert.match(multilineSvg, /<tspan x="50">Line One<\/tspan><tspan x="50" dy="10">Line Two<\/tspan>/);

console.log(`collision detection tests passed: ${temp}`);
