#!/usr/bin/env node
import assert from "node:assert/strict";
import {checkBurgIntegrity, compareMapSnapshots} from "../scripts/compare-map-snapshots.mjs";

function operation(overrides = {}) {
  return {
    id: "terrain-001",
    family: "terrain",
    action: "adjust_height",
    target: {selector: "cell_ids", subtype: "terrain_region", value: [1], min_cells: 1, max_cells: 1},
    preserve: ["coastline", "outside_edit_mask"],
    parameters: {delta: 5, heightmap_mode: "keep", allow_erosion: false, derived_data_expectation: "preserve", expected_affected_domains: ["height"]},
    ...overrides
  };
}

function snapshots() {
  const before = {
    schema_version: "0.3",
    phase: "before",
    release: {tag: "v1.124", commit: "15853d2ab92aa1f3caf7ee65bfd6d9f90bdce18e", application_version: "1.125.0"},
    identity: {seed: 123, map_id: 1001},
    map: {width: 1000, height: 500, viewbox: [0, 0, 1000, 500], land_count: 100, coastline_signature: "coast-a", macro_outline_hash: "outline-a"},
    invariants: {outside_edit_mask_height_hash: "outside-a", outside_biome_hash: "biome-outside-a", biome_hash: "biome-a"},
    targets: {"terrain-001": {matched_ids: [1], height_hash: "height-before", cells: [{id: 1, height: 30, land: true}]}},
    places: {active_burgs: [{id: 1, cell: 10}, {id: 2, cell: 11}], cell_burg_refs: {10: 1, 11: 2}},
    svg: {
      groups: ["labels", "states", "burgLabels"],
      required_groups: ["labels", "states", "burgLabels"],
      locale_geometry_hashes: {"en-US": "geometry-a", "zh-CN": "geometry-a"}
    }
  };
  const after = structuredClone(before);
  after.phase = "after";
  after.identity.map_id = 1002;
  return {before, after};
}

{
  const {before, after} = snapshots();
  after.targets["terrain-001"] = {matched_ids: [1], height_hash: "height-after", changed_cells: 1, cells: [{id: 1, land: true, height: 35}]};
  const comparison = compareMapSnapshots(before, after, {plan_id: "keep", operations: [operation()]});
  assert.equal(comparison.status, "pass");
}

{
  const {before, after} = snapshots();
  after.targets["terrain-001"] = {matched_ids: [1], height_hash: "height-after", changed_cells: 1, cells: [{id: 1, land: true, height: 25}]};
  const comparison = compareMapSnapshots(before, after, {plan_id: "wrong-delta", operations: [operation()]});
  assert.equal(comparison.status, "failed");
  assert.ok(comparison.failures.some(check => check.name === "terrain-001:approved_height_result"));
}

{
  const {before, after} = snapshots();
  const flatten = operation({
    action: "flatten",
    parameters: {
      anchor_cell: 1,
      anchor_height: 40,
      radius: 1,
      heightmap_mode: "keep",
      derived_data_expectation: "preserve",
      expected_affected_domains: ["height"]
    }
  });
  after.targets["terrain-001"] = {matched_ids: [1], height_hash: "height-after", changed_cells: 1, cells: [{id: 1, land: true, height: 35}]};
  const comparison = compareMapSnapshots(before, after, {plan_id: "wrong-flatten-height", operations: [flatten]});
  assert.equal(comparison.status, "failed");
  assert.ok(comparison.failures.some(check => check.name === "terrain-001:approved_height_result"));
}

{
  const {before, after} = snapshots();
  before.targets["terrain-001"].matched_ids = [2];
  before.targets["terrain-001"].cells = [{id: 2, height: 30, land: true}];
  after.targets["terrain-001"] = {matched_ids: [2], height_hash: "height-after", changed_cells: 1, cells: [{id: 2, land: true, height: 35}]};
  const comparison = compareMapSnapshots(before, after, {plan_id: "wrong-target", operations: [operation()]});
  assert.equal(comparison.status, "failed");
  assert.ok(comparison.failures.some(check => check.name === "terrain-001:approved_target"));
}

{
  const {before, after} = snapshots();
  after.targets["terrain-001"] = {matched_ids: [1], height_hash: "height-before", changed_cells: 0, cells: [{id: 1, land: true, height: 30}]};
  const comparison = compareMapSnapshots(before, after, {plan_id: "no-op", operations: [operation()]});
  assert.equal(comparison.status, "unresolved");
  assert.ok(comparison.unresolved.some(check => /no-op/.test(check.reason)));
}

{
  const {before, after} = snapshots();
  after.map.coastline_signature = "coast-b";
  after.targets["terrain-001"] = {matched_ids: [1], height_hash: "height-after", changed_cells: 1, cells: [{id: 1, land: true, height: 35}]};
  const comparison = compareMapSnapshots(before, after, {plan_id: "coast-fail", operations: [operation()]});
  assert.equal(comparison.status, "failed");
  assert.ok(comparison.failures.some(check => check.name.includes("coastline_signature")));
}

{
  const {before, after} = snapshots();
  const biome = operation({
    id: "biome-001",
    family: "biome",
    action: "paint_biome",
    target: {selector: "cell_ids", subtype: "biome_region", value: [4, 5], min_cells: 2, max_cells: 2},
    preserve: ["coastline"],
    parameters: {biome_id: 6, derived_data_expectation: "edited"}
  });
  before.targets["biome-001"] = {matched_ids: [4, 5], cells: [{id: 4, land: true, biome_id: 2}, {id: 5, land: true, biome_id: 2}]};
  after.targets["biome-001"] = {matched_ids: [4, 5], changed_cells: 2, cells: [{id: 4, land: true, biome_id: 6}, {id: 5, land: true, biome_id: 6}]};
  after.svg.relief_icons = {water_count: 0, river_count: 0, families: {deciduous: 20}};
  assert.equal(compareMapSnapshots(before, after, {plan_id: "biome", operations: [biome]}).status, "pass");
  after.targets["biome-001"].cells[0].land = false;
  assert.equal(compareMapSnapshots(before, after, {plan_id: "biome-water", operations: [biome]}).status, "failed");
}

{
  const {before, after} = snapshots();
  const erase = operation({parameters: {delta: 5, heightmap_mode: "erase", allow_erosion: false, derived_data_expectation: "regenerate", expected_affected_domains: ["height", "biome", "burgs"]}, preserve: []});
  after.regeneration_reports = {"terrain-001": {status: "pass", changed_domains: ["height", "biome", "burgs"]}};
  after.reference_integrity = {status: "pass"};
  after.svg.groups = ["labels", "states", "burgLabels"];
  after.execution_evidence = {"terrain-001": {
    filter: "only land cells",
    allow_erosion: false,
    allow_erosion_captured_before_finalize: true,
    finalize: {status: "pass"},
    reload: {status: "pass"},
    exports: {status: "pass", artifacts: {map: "pass", png: "pass", svg_en: "pass", svg_zh: "pass"}},
    rollback: {data_status: "pass", visual_status: "pass"}
  }};
  after.targets["terrain-001"] = {matched_ids: [1], height_hash: "height-after", changed_cells: 1, cells: [{id: 1, land: true, height: 35}]};
  assert.equal(compareMapSnapshots(before, after, {plan_id: "erase", operations: [erase]}).status, "pass");
  after.reference_integrity.status = "failed";
  assert.equal(compareMapSnapshots(before, after, {plan_id: "erase-fail", operations: [erase]}).status, "failed");
}

{
  const {before, after} = snapshots();
  const erase = operation({parameters: {delta: 5, heightmap_mode: "erase", allow_erosion: false, derived_data_expectation: "regenerate", expected_affected_domains: ["height"]}, preserve: []});
  after.regeneration_reports = {"terrain-001": {status: "pass", changed_domains: ["height"]}};
  after.reference_integrity = {status: "pass"};
  after.execution_evidence = {"terrain-001": {
    filter: "only land cells",
    allow_erosion: false,
    allow_erosion_captured_before_finalize: false,
    finalize: {status: "pass"},
    reload: {status: "pass"},
    exports: {status: "pass", artifacts: {map: "pass", png: "pass", svg_en: "pass", svg_zh: "pass"}},
    rollback: {data_status: "pass", visual_status: "partial"}
  }};
  after.targets["terrain-001"] = {matched_ids: [1], height_hash: "height-after", changed_cells: 1, cells: [{id: 1, land: true, height: 35}]};
  const comparison = compareMapSnapshots(before, after, {plan_id: "erase-limited", operations: [erase]});
  assert.equal(comparison.status, "failed");
  assert.ok(comparison.failures.some(check => check.name.endsWith("allow_erosion_evidence")));
  assert.ok(comparison.unresolved.some(check => check.name.endsWith("rollback_visual")));
}

{
  const {before, after} = snapshots();
  const risk = operation({parameters: {delta: 5, heightmap_mode: "risk", derived_data_expectation: "blocked_by_upstream_restore_conflict", expected_affected_domains: ["height"]}, preserve: []});
  after.targets["terrain-001"] = {matched_ids: [1], height_hash: "height-after", changed_cells: 1, cells: [{id: 1, land: true, height: 35}]};
  after.places = {active_burgs: [{id: 169, cell: 3938}, {id: 567, cell: 3938}], cell_burg_refs: {3938: 567}};
  const integrity = checkBurgIntegrity(after);
  assert.equal(integrity.status, "failed");
  assert.ok(integrity.failures.some(message => message.includes("share cell 3938")));
  const comparison = compareMapSnapshots(before, after, {plan_id: "risk", operations: [risk]});
  assert.equal(comparison.status, "failed");
  assert.ok(comparison.failures.some(check => check.name.endsWith("burg_reference_integrity")));
  assert.ok(comparison.failures.some(check => check.name.endsWith("risk_execution_gate")));
}

{
  const {before, after} = snapshots();
  after.targets["terrain-001"] = {matched_ids: [1], height_hash: "height-after", changed_cells: 1, cells: [{id: 1, land: true, height: 35}]};
  after.svg.locale_geometry_hashes = {"en-US": "geometry-a", "zh-CN": "geometry-b"};
  const comparison = compareMapSnapshots(before, after, {plan_id: "locale-fail", operations: [operation()]});
  assert.equal(comparison.status, "failed");
  assert.ok(comparison.failures.some(check => check.name === "svg:bilingual_geometry"));
}

{
  const {before, after} = snapshots();
  before.release.tag = "v1.123";
  after.release.tag = "v1.123";
  after.targets["terrain-001"] = {matched_ids: [1], height_hash: "height-after", changed_cells: 1, cells: [{id: 1, land: true, height: 35}]};
  const comparison = compareMapSnapshots(before, after, {plan_id: "release-fail", operations: [operation()]});
  assert.equal(comparison.status, "failed");
  assert.ok(comparison.failures.some(check => check.name === "release:tag:baseline"));
}

{
  const {before, after} = snapshots();
  delete before.targets["terrain-001"].matched_ids;
  const comparison = compareMapSnapshots(before, after, {plan_id: "missing-target", operations: [operation()]});
  assert.equal(comparison.status, "failed");
  assert.ok(comparison.failures.some(check => check.name === "terrain-001:resolved_target"));
}

{
  const {before, after} = snapshots();
  delete after.svg.locale_geometry_hashes;
  const comparison = compareMapSnapshots(before, after, {plan_id: "missing-locales", operations: [operation()]});
  assert.equal(comparison.status, "failed");
  assert.ok(comparison.failures.some(check => check.name === "svg:bilingual_geometry"));
}

{
  const {before, after} = snapshots();
  after.targets["terrain-001"] = {matched_ids: [1], height_hash: "height-after", changed_cells: 1, cells: [{id: 1, land: true, height: 35}]};
  delete after.svg.required_groups;
  const comparison = compareMapSnapshots(before, after, {plan_id: "missing-required-groups", operations: [operation()]});
  assert.equal(comparison.status, "failed");
  assert.ok(comparison.failures.some(check => check.name === "svg:required_groups"));
}

{
  const {before, after} = snapshots();
  const label = {
    id: "label-001",
    family: "label",
    action: "update_label_text",
    target: {selector: "custom_label_id", subtype: "custom_label", value: "custom-1", expected_matches: 1},
    preserve: [],
    parameters: {text: "Approved label", derived_data_expectation: "edited"}
  };
  before.targets["label-001"] = {matched_ids: ["custom-1"], text: "Old label"};
  after.targets["label-001"] = {matched_ids: ["custom-1"], text: "Different label", changed: true};
  const comparison = compareMapSnapshots(before, after, {plan_id: "label-mismatch", operations: [label]});
  assert.equal(comparison.status, "failed");
  assert.ok(comparison.failures.some(check => check.name === "label-001:approved_result"));
}

{
  const {after} = snapshots();
  after.places = {
    active_burgs: [{id: 1, cell: 10}, {id: 1, cell: 12}],
    cell_burg_refs: {10: 1, 12: 1}
  };
  const integrity = checkBurgIntegrity(after);
  assert.equal(integrity.status, "failed");
  assert.ok(integrity.failures.some(message => message.includes("ID 1 is duplicated")));
}

console.log("map snapshot tests passed");
