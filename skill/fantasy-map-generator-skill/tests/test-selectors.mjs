#!/usr/bin/env node
import assert from "node:assert/strict";
import {resolvePlanSelectors, resolveSelector} from "../scripts/selector-resolver.mjs";

const snapshot = {
  map: {viewbox: [0, 0, 1000, 500]},
  cells: [
    {id: 1, x: 100, y: 100, height: 30},
    {id: 2, x: 200, y: 150, height: 35},
    {id: 3, x: 800, y: 400, height: 40}
  ],
  burgs: [{id: 42, name: "Harbor"}],
  native_labels: [{id: "stateLabel1"}],
  added_labels: [{id: "addedLabel7"}],
  custom_labels: [{id: "customLabel9"}]
};

const cells = resolveSelector({
  selector: "cell_ids",
  subtype: "terrain_region",
  value: [2, 1],
  min_cells: 1,
  max_cells: 3
}, snapshot);
assert.equal(cells.status, "resolved");
assert.deepEqual(cells.matched_ids, [2, 1]);

const bbox = resolveSelector({
  selector: "bbox_percent",
  subtype: "terrain_region",
  value: [0, 0, 25, 40],
  min_cells: 1,
  max_cells: 3
}, snapshot);
assert.equal(bbox.status, "resolved");
assert.deepEqual(bbox.matched_ids, [1, 2]);

const bboxTooMany = resolveSelector({
  selector: "bbox_percent",
  subtype: "terrain_region",
  value: [0, 0, 25, 40],
  min_cells: 1,
  max_cells: 1
}, snapshot);
assert.equal(bboxTooMany.status, "ambiguous");
assert.deepEqual(bboxTooMany.matched_ids, [1, 2]);

const bboxEmpty = resolveSelector({
  selector: "bbox_percent",
  subtype: "biome_region",
  value: [40, 0, 50, 10],
  min_cells: 1,
  max_cells: 10
}, snapshot);
assert.equal(bboxEmpty.status, "not_found");

assert.equal(resolveSelector({selector: "burg_id", subtype: "place", value: 42, expected_matches: 1}, snapshot).status, "resolved");
assert.equal(resolveSelector({selector: "native_label_id", subtype: "native_label", value: "stateLabel1", expected_matches: 1}, snapshot).status, "resolved");
assert.equal(resolveSelector({selector: "added_label_id", subtype: "added_label", value: "addedLabel7", expected_matches: 1}, snapshot).status, "resolved");
assert.equal(resolveSelector({selector: "custom_label_id", subtype: "custom_label", value: "customLabel9", expected_matches: 1}, snapshot).status, "resolved");
assert.equal(resolveSelector({selector: "burg_id", subtype: "place", value: 99, expected_matches: 1}, snapshot).status, "not_found");
assert.equal(resolveSelector(
  {selector: "native_label_id", subtype: "native_label", value: "stateLabel2", expected_matches: 1},
  {...snapshot, native_labels: {stateLabel2: {text: "Keyed label"}}}
).status, "resolved");

const ambiguous = structuredClone(snapshot);
ambiguous.burgs.push({id: 42, name: "Duplicate"});
assert.equal(resolveSelector({selector: "burg_id", subtype: "place", value: 42, expected_matches: 1}, ambiguous).status, "ambiguous");
assert.equal(resolveSelector({selector: "name", subtype: "place", value: "Harbor", expected_matches: 1}, snapshot).status, "unsupported");

const planResult = resolvePlanSelectors({
  plan_id: "selector-plan",
  operations: [
    {id: "terrain-1", target: {selector: "cell_ids", subtype: "terrain_region", value: [1], min_cells: 1, max_cells: 1}},
    {id: "label-1", target: {selector: "custom_label_id", subtype: "custom_label", value: "missing", expected_matches: 1}}
  ]
}, snapshot);
assert.equal(planResult.status, "blocked");
assert.equal(planResult.blockers[0].operation_id, "label-1");

const waterPlan = resolvePlanSelectors({
  plan_id: "water-plan",
  operations: [{
    id: "biome-water",
    family: "biome",
    parameters: {},
    target: {selector: "cell_ids", subtype: "biome_region", value: [4], min_cells: 1, max_cells: 1}
  }]
}, {...snapshot, cells: [...snapshot.cells, {id: 4, x: 300, y: 200, height: 10, land: false}]});
assert.equal(waterPlan.status, "blocked");
assert.equal(waterPlan.resolutions[0].status, "unsupported");
assert.match(waterPlan.resolutions[0].warnings[0], /land-only target/);

assert.throws(
  () => resolveSelector({selector: "cell_ids", subtype: "terrain_region", value: [1], min_cells: 1, max_cells: 1}, {...snapshot, cells: [...snapshot.cells, snapshot.cells[0]]}),
  /duplicate IDs/
);

console.log("selector tests passed");
