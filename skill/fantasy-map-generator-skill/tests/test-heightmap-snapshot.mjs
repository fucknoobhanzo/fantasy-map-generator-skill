#!/usr/bin/env node
import assert from "node:assert/strict";
import {buildHeightmapSnapshot, parseAzgaarMapText, summarizeSvgGeometry} from "../scripts/extract-heightmap-snapshot.mjs";

function makeMap(heights = [10, 30, 45]) {
  const fields = Array(18).fill("");
  fields[0] = "1.125.0|test|2026-8-8|12345|100|50|999";
  fields[5] = '<svg id="map" width="100" height="50"><g id="labels"/><g id="states"/><g id="burgLabels"/></svg>';
  fields[6] = JSON.stringify({points: [[5, 5], [25, 20], [75, 30]]});
  fields[7] = heights.join(",");
  fields[15] = JSON.stringify([{i: 0}, {i: 1, cell: 4}]);
  fields[17] = "0,0,0,0,1";
  return fields.join("\r\n");
}

const svgEn = '<svg width="100" height="50"><g id="labels"><path id="coast" d="M0 0L5 5"/><text id="english-label" x="20" y="30">English</text></g><g id="states"/><g id="burgLabels"/></svg>';
const svgZh = '<svg height="50" width="100"><g id="labels"><path d="M0 0L5 5" id="coast"/><text id="chinese-label" y="30" x="20">中文</text></g><g id="states"/><g id="burgLabels"/></svg>';

const parsed = parseAzgaarMapText(makeMap());
assert.deepEqual(parsed.heights, [10, 30, 45]);
assert.equal(parsed.header.mapId, 999);
assert.deepEqual(parseAzgaarMapText(makeMap().replace(
  '<svg id="map" width="100" height="50"><g id="labels"/><g id="states"/><g id="burgLabels"/></svg>',
  '<svg id="map" width="100" height="50">\r\n<g id="labels"/>\r\n<g id="states"/>\r\n<g id="burgLabels"/>\r\n</svg>'
)).heights, [10, 30, 45]);
assert.equal(summarizeSvgGeometry(svgEn).geometry_hash, summarizeSvgGeometry(svgZh).geometry_hash);
assert.notEqual(
  summarizeSvgGeometry(svgEn).geometry_hash,
  summarizeSvgGeometry(svgZh.replace('y="30"', 'y="31"')).geometry_hash
);

const before = buildHeightmapSnapshot({
  mapText: makeMap(),
  operationId: "terrain-001",
  targetIds: [1],
  phase: "before",
  svgEn,
  svgZh
});
assert.equal(before.map.land_count, 2);
assert.deepEqual(before.cells, [{id: 1, x: 25, y: 20, height: 30, land: true}]);
assert.equal(before.reference_integrity.status, "pass");
assert.equal(before.svg.locale_geometry_hashes["en-US"], before.svg.locale_geometry_hashes["zh-CN"]);

const after = buildHeightmapSnapshot({
  mapText: makeMap([10, 35, 45]),
  baselineMapText: makeMap(),
  operationId: "terrain-001",
  targetIds: [1],
  phase: "after",
  svgEn,
  svgZh
});
assert.equal(after.targets["terrain-001"].changed_cells, 1);
assert.equal(before.invariants.outside_edit_mask_height_hash, after.invariants.outside_edit_mask_height_hash);
assert.equal(before.map.coastline_signature, after.map.coastline_signature);

assert.throws(() => parseAzgaarMapText(makeMap().replace("1.125.0", "1.126.0")), /expected application version/);
assert.throws(() => buildHeightmapSnapshot({mapText: makeMap(), operationId: "x", targetIds: [9], phase: "before", svgEn, svgZh}), /outside the grid/);
assert.throws(() => buildHeightmapSnapshot({mapText: makeMap(), operationId: "x", targetIds: [1], phase: "after", svgEn, svgZh}), /baselineMapText/);

console.log("heightmap snapshot tests passed");
