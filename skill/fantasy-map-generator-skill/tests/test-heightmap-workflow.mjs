#!/usr/bin/env node
import assert from "node:assert/strict";
import {buildHeightmapWorkflow} from "../scripts/heightmap-workflow.mjs";

function operation(overrides = {}) {
  return {
    id: "terrain-001",
    family: "terrain",
    action: "adjust_height",
    target: {selector: "cell_ids", subtype: "terrain_region", value: [3566]},
    parameters: {
      delta: 5,
      heightmap_mode: "keep",
      allow_erosion: false,
      coastline_policy: "preserve",
      derived_data_expectation: "preserve",
      expected_affected_domains: ["height"]
    },
    preserve: ["coastline", "outside_edit_mask"],
    risk: "high",
    ...overrides
  };
}

{
  const workflow = buildHeightmapWorkflow(operation());
  assert.equal(workflow.status, "ready");
  assert.equal(workflow.execution, "ui-assisted");
  assert.deepEqual(workflow.page_entry, ["Tools", "Heightmap", "Keep"]);
  assert.equal(workflow.filter, "only land cells");
  assert.equal(workflow.brush.name, "Raise");
  assert.ok(workflow.steps.some(step => step.id === "force-land-filter"));
  assert.ok(workflow.postconditions.includes("coastline_signature is unchanged"));
}

{
  const workflow = buildHeightmapWorkflow(operation({
    id: "flatten-001",
    action: "flatten",
    parameters: {
      anchor_cell: 3566,
      anchor_height: 45,
      radius: 12,
      heightmap_mode: "keep",
      allow_erosion: false,
      coastline_policy: "preserve",
      derived_data_expectation: "preserve",
      expected_affected_domains: ["height"]
    }
  }));
  assert.equal(workflow.brush.name, "Align");
  assert.equal(workflow.brush.anchor_cell, 3566);
  assert.equal(workflow.brush.anchor_height, 45);
  assert.equal(workflow.brush.radius, 12);
}

{
  const workflow = buildHeightmapWorkflow(operation({
    id: "smooth-001",
    action: "smooth",
    parameters: {
      radius: 8,
      power: 0.5,
      iterations: 2,
      heightmap_mode: "keep",
      allow_erosion: false,
      coastline_policy: "preserve",
      derived_data_expectation: "preserve",
      expected_affected_domains: ["height"]
    }
  }));
  assert.equal(workflow.brush.name, "Smooth");
  assert.equal(workflow.brush.power, 0.5);
  assert.equal(workflow.brush.normalized_power, 0.5);
  assert.equal(workflow.brush.page_power, 5);
  assert.equal(workflow.brush.iterations, 2);
}

{
  const workflow = buildHeightmapWorkflow(operation({
    id: "erase-001",
    action: "adjust_height",
    parameters: {
      delta: -1,
      heightmap_mode: "erase",
      allow_erosion: true,
      coastline_policy: "preserve",
      derived_data_expectation: "regenerate",
      expected_affected_domains: ["height", "rivers", "biomes", "burgs"]
    },
    risk: "high"
  }));
  assert.equal(workflow.status, "ready");
  assert.equal(workflow.filter, "record page selection");
  assert.ok(workflow.steps.some(step => step.id === "record-erosion-setting"));
  assert.equal(workflow.execution_evidence_template.allow_erosion_captured_before_finalize, false);
  assert.deepEqual(Object.keys(workflow.execution_evidence_template.exports.artifacts), ["map", "png", "svg_en", "svg_zh"]);
  assert.ok(workflow.postconditions.some(item => item.includes("regeneration_reports")));
}

{
  const workflow = buildHeightmapWorkflow(operation({
    id: "risk-001",
    parameters: {
      delta: -1,
      heightmap_mode: "risk",
      allow_erosion: true,
      coastline_policy: "allow_bounded_change",
      derived_data_expectation: "blocked_by_upstream_restore_conflict",
      expected_affected_domains: ["height"]
    },
    risk: "high"
  }));
  assert.equal(workflow.status, "blocked");
  assert.equal(workflow.blockers[0].code, "blocked_by_upstream_restore_conflict");
  assert.deepEqual(workflow.steps, []);
  assert.equal(workflow.execution_evidence_template, null);
  assert.ok(workflow.failure_recovery.includes("write a failed record"));
}

assert.throws(() => buildHeightmapWorkflow({id: "x", family: "biome", action: "paint_biome", parameters: {}}), /only accepts terrain/);
assert.throws(() => buildHeightmapWorkflow(operation({action: "unknown"})), /unsupported heightmap action/);
assert.throws(() => buildHeightmapWorkflow(operation({parameters: {...operation().parameters, allow_erosion: true}})), /allow_erosion: false/);
assert.throws(() => buildHeightmapWorkflow(operation({
  parameters: {...operation().parameters, heightmap_mode: "erase", derived_data_expectation: "regenerate"},
  risk: "medium"
})), /risk: high/);

console.log("heightmap workflow tests passed");
