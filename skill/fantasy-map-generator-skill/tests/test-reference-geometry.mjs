#!/usr/bin/env node
import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import {mkdtemp, readFile, writeFile} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {promisify} from "node:util";
import {createReferenceMaskSvg, extractPolygons, summarizeGeometry} from "../scripts/reference-geometry.mjs";

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixture = {
  type: "Feature",
  geometry: {
    type: "MultiPolygon",
    coordinates: [
      [[[0, 10], [4, 10], [4, 0], [0, 0], [0, 10]]],
      [[[6, 8], [8, 8], [8, 4], [6, 4], [6, 8]]]
    ]
  }
};

assert.equal(extractPolygons(fixture).length, 2);
assert.deepEqual(summarizeGeometry(fixture).bbox, [0, 0, 8, 10]);
const svgA = createReferenceMaskSvg(fixture, {width: 400, height: 240, jitter: 0.02, seed: "same"});
const svgB = createReferenceMaskSvg(fixture, {width: 400, height: 240, jitter: 0.02, seed: "same"});
const svgC = createReferenceMaskSvg(fixture, {width: 400, height: 240, jitter: 0.02, seed: "different"});
assert.equal(svgA, svgB);
assert.notEqual(svgA, svgC);
assert.match(svgA, /data-preservation="macro-outline"/);
assert.match(svgA, /fill="#101010"/);
assert.match(svgA, /fill="#777777"/);
assert.match(svgA, /fill="#b0b0b0"/);

const temp = await mkdtemp(path.join(os.tmpdir(), "fantasy-map-reference-"));
const inputPath = path.join(temp, "geometry.geojson");
const outputPath = path.join(temp, "mask.svg");
const reportPath = path.join(temp, "report.json");
await writeFile(inputPath, JSON.stringify(fixture), "utf8");
await run(process.execPath, [
  path.join(root, "scripts", "reference-geometry.mjs"),
  "--input", inputPath,
  "--output", outputPath,
  "--report", reportPath,
  "--width", "400",
  "--height", "240",
  "--jitter", "0"
]);
assert.match(await readFile(outputPath, "utf8"), /<svg/);
assert.equal(JSON.parse(await readFile(reportPath, "utf8")).polygon_count, 2);

assert.throws(() => createReferenceMaskSvg(fixture, {jitter: 0.2}), /jitter must be between/);
assert.throws(() => extractPolygons({type: "Point", coordinates: [0, 0]}), /Polygon or MultiPolygon/);

console.log(`reference geometry tests passed: ${temp}`);
