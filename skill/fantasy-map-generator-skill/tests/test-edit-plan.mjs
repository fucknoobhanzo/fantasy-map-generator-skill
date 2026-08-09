#!/usr/bin/env node
import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {promisify} from "node:util";
import * as yaml from "js-yaml";
import {
  computePlanHash,
  parseEditPlanText,
  resolvePlanPaths,
  verifyPlanApproval
} from "../scripts/edit-plan-parser.mjs";

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const temp = await fs.mkdtemp(path.join(os.tmpdir(), "fantasy-map-edit-plan-"));
await fs.mkdir(path.join(temp, "source"));
await fs.writeFile(path.join(temp, "source", "source.map"), "map-v1", "utf8");
await fs.writeFile(path.join(temp, "source", "source.svg"), "<svg></svg>", "utf8");

function makePlan() {
  return {
    schema_version: "0.3",
    plan_id: "keep-001",
    requested_at: "2026-08-07T12:00:00+08:00",
    request: {user_text: "Raise the approved inland cells", agent_inferences: ["Preserve the coastline"]},
    source: {map: "source/source.map", svg: "source/source.svg", svg_policy: "reject_if_missing"},
    mode: "original",
    operations: [{
      id: "terrain-001",
      family: "terrain",
      action: "adjust_height",
      target: {selector: "cell_ids", subtype: "terrain_region", value: [1, 2], min_cells: 1, max_cells: 10},
      parameters: {
        delta: 5,
        heightmap_mode: "keep",
        allow_erosion: false,
        coastline_policy: "preserve",
        derived_data_expectation: "preserve",
        expected_affected_domains: ["height"]
      },
      preserve: ["coastline", "outside_edit_mask"],
      risk: "high"
    }],
    confirmation: {
      required: true,
      status: "approved",
      user_acknowledged_at: "2026-08-07T12:01:00+08:00",
      user_confirmation_text: "Approved the displayed operation, risks, outputs, and plan hash.",
      plan_hash: `sha256:${"0".repeat(64)}`
    },
    outputs: {
      staging_directory: "session/staging",
      final_directory: "session/final",
      review_directory: "session/review",
      failed_directory: "session/failed",
      map: "edited.map",
      png: "edited.png",
      svg_en: "edited.en-US.svg",
      svg_zh: "edited.zh-CN.svg"
    }
  };
}

const plan = makePlan();
const fingerprint = await computePlanHash(plan, {baseDirectory: temp});
plan.confirmation.plan_hash = fingerprint.hash;
const verification = await verifyPlanApproval(plan, {baseDirectory: temp});
assert.equal(verification.status, "approved");
assert.equal(verification.readiness.status, "ready");
assert.equal(verification.hash_matches, true);
assert.equal(verification.resolved_paths.source.svg_status, "provided");

const parsedJson = parseEditPlanText(JSON.stringify(plan), {format: "json", sourceName: "plan.json"});
assert.equal(parsedJson.operations[0].parameters.heightmap_mode, "keep");
const parsedYaml = parseEditPlanText(yaml.dump(plan), {format: "yaml", sourceName: "plan.yaml"});
assert.equal(parsedYaml.plan_id, "keep-001");

const changedParameter = structuredClone(plan);
changedParameter.operations[0].parameters.delta = 6;
assert.equal((await verifyPlanApproval(changedParameter, {baseDirectory: temp})).status, "hash_mismatch");
const changedOutput = structuredClone(plan);
changedOutput.outputs.map = "other.map";
assert.equal((await verifyPlanApproval(changedOutput, {baseDirectory: temp})).status, "hash_mismatch");
const traversingOutput = structuredClone(plan);
traversingOutput.outputs.map = "..\\outside.map";
assert.throws(() => parseEditPlanText(JSON.stringify(traversingOutput), {format: "json", sourceName: "traversal.json"}), /must be a filename without a directory component/);
const changedPlanId = structuredClone(plan);
changedPlanId.plan_id = "keep-002";
assert.equal((await verifyPlanApproval(changedPlanId, {baseDirectory: temp})).status, "hash_mismatch");
const reorderedParameters = structuredClone(plan);
const parameters = reorderedParameters.operations[0].parameters;
reorderedParameters.operations[0].parameters = {
  expected_affected_domains: parameters.expected_affected_domains,
  derived_data_expectation: parameters.derived_data_expectation,
  coastline_policy: parameters.coastline_policy,
  allow_erosion: parameters.allow_erosion,
  heightmap_mode: parameters.heightmap_mode,
  delta: parameters.delta
};
assert.equal((await computePlanHash(reorderedParameters, {baseDirectory: temp})).hash, plan.confirmation.plan_hash);
const reorderedCells = structuredClone(plan);
reorderedCells.operations[0].target.value = [2, 1];
assert.notEqual((await computePlanHash(reorderedCells, {baseDirectory: temp})).hash, plan.confirmation.plan_hash);
await fs.writeFile(path.join(temp, "source", "source.map"), "map-v2", "utf8");
assert.equal((await verifyPlanApproval(plan, {baseDirectory: temp})).status, "hash_mismatch");
await fs.writeFile(path.join(temp, "source", "source.map"), "map-v1", "utf8");
await fs.writeFile(path.join(temp, "source", "source.svg"), "<svg data-version=\"2\"></svg>", "utf8");
assert.equal((await verifyPlanApproval(plan, {baseDirectory: temp})).status, "hash_mismatch");
await fs.writeFile(path.join(temp, "source", "source.svg"), "<svg></svg>", "utf8");

const riskPlan = makePlan();
riskPlan.operations[0].parameters.heightmap_mode = "risk";
riskPlan.operations[0].parameters.coastline_policy = "allow_bounded_change";
riskPlan.operations[0].parameters.derived_data_expectation = "blocked_by_upstream_restore_conflict";
riskPlan.confirmation.plan_hash = (await computePlanHash(riskPlan, {baseDirectory: temp})).hash;
const riskVerification = await verifyPlanApproval(riskPlan, {baseDirectory: temp});
assert.equal(riskVerification.status, "approved");
assert.equal(riskVerification.readiness.status, "blocked");
assert.equal(riskVerification.readiness.blockers[0].code, "blocked_by_upstream_restore_conflict");

const missingSvg = makePlan();
missingSvg.source.svg = "source/missing.svg";
missingSvg.source.svg_policy = "reexport_if_missing";
assert.equal((await resolvePlanPaths(missingSvg, {baseDirectory: temp})).source.svg_status, "missing");
missingSvg.source.svg_policy = "reject_if_missing";
await assert.rejects(() => resolvePlanPaths(missingSvg, {baseDirectory: temp}), /source\.svg is required/);

const collidingDirectories = makePlan();
collidingDirectories.outputs.final_directory = "session/staging/final";
await assert.rejects(() => resolvePlanPaths(collidingDirectories, {baseDirectory: temp}), /must be isolated directories/);

await fs.mkdir(path.join(temp, "real-output"));
try {
  await fs.symlink(path.join(temp, "real-output"), path.join(temp, "output-alias"), process.platform === "win32" ? "junction" : "dir");
  const aliasedDirectories = makePlan();
  aliasedDirectories.outputs.staging_directory = "real-output/staging";
  aliasedDirectories.outputs.final_directory = "output-alias/staging";
  await assert.rejects(() => resolvePlanPaths(aliasedDirectories, {baseDirectory: temp}), /must be isolated directories/);
} catch (error) {
  if (!["EPERM", "EACCES", "ENOTSUP"].includes(error.code)) throw error;
  console.warn(`realpath alias test skipped: ${error.code}`);
}

const unapproved = makePlan();
unapproved.confirmation.status = "pending";
unapproved.confirmation.user_acknowledged_at = null;
unapproved.confirmation.user_confirmation_text = null;
unapproved.confirmation.plan_hash = null;
assert.equal(parseEditPlanText(JSON.stringify(unapproved), {format: "json", sourceName: "pending.json"}).confirmation.status, "pending");
assert.equal((await verifyPlanApproval(unapproved, {baseDirectory: temp})).status, "not_approved");
const missingConfirmationText = makePlan();
delete missingConfirmationText.confirmation.user_confirmation_text;
assert.throws(
  () => parseEditPlanText(JSON.stringify(missingConfirmationText), {format: "json", sourceName: "missing-confirmation-text.json"}),
  /confirmation\.user_confirmation_text must be a non-empty string/
);
const pendingPath = path.join(temp, "pending.yaml");
await fs.writeFile(pendingPath, yaml.dump(unapproved), "utf8");
const prepared = await run(process.execPath, [path.join(root, "scripts", "edit-plan-parser.mjs"), "--plan", pendingPath, "--prepare"]);
assert.equal(JSON.parse(prepared.stdout).verification.status, "not_approved");

const approvedPath = path.join(temp, "approved.json");
await fs.writeFile(approvedPath, JSON.stringify(plan), "utf8");
assert.equal(JSON.parse((await run(process.execPath, [path.join(root, "scripts", "edit-plan-parser.mjs"), "--plan", approvedPath])).stdout).verification.status, "approved");
const mismatchedPath = path.join(temp, "mismatched.json");
await fs.writeFile(mismatchedPath, JSON.stringify(changedParameter), "utf8");
await assert.rejects(() => run(process.execPath, [path.join(root, "scripts", "edit-plan-parser.mjs"), "--plan", mismatchedPath]), error => error.code === 1);

const invalidFlatten = makePlan();
invalidFlatten.operations[0].action = "flatten";
delete invalidFlatten.operations[0].parameters.delta;
invalidFlatten.operations[0].parameters.anchor_cell = 1;
invalidFlatten.operations[0].parameters.anchor_height = 10;
invalidFlatten.operations[0].parameters.radius = 5;
assert.throws(() => parseEditPlanText(JSON.stringify(invalidFlatten), {format: "json", sourceName: "flatten.json"}), /anchor_height must be a land height/);

const countryWithoutRecord = makePlan();
countryWithoutRecord.mode = "country-reference";
countryWithoutRecord.operations[0].preserve.push("macro_outline", "major_island_layout");
assert.throws(
  () => parseEditPlanText(JSON.stringify(countryWithoutRecord), {format: "json", sourceName: "country-edit.json"}),
  /source\.generation_record is required in country-reference mode/
);
await fs.writeFile(path.join(temp, "source", "generation-record.json"), JSON.stringify({mode: "country-reference"}), "utf8");
const countryPlan = structuredClone(countryWithoutRecord);
countryPlan.source.generation_record = "source/generation-record.json";
countryPlan.confirmation.plan_hash = (await computePlanHash(countryPlan, {baseDirectory: temp})).hash;
assert.equal((await verifyPlanApproval(countryPlan, {baseDirectory: temp})).status, "approved");
await fs.writeFile(path.join(temp, "source", "generation-record.json"), JSON.stringify({mode: "country-reference", changed: true}), "utf8");
assert.equal((await verifyPlanApproval(countryPlan, {baseDirectory: temp})).status, "hash_mismatch");

const lowRiskLabel = makePlan();
lowRiskLabel.operations = [{
  id: "label-001",
  family: "label",
  action: "update_label_text",
  target: {selector: "custom_label_id", subtype: "custom_label", value: "customLabel1", expected_matches: 1},
  parameters: {text: "新标签", derived_data_expectation: "edited", expected_affected_domains: ["custom_labels"]},
  preserve: ["coastline"],
  risk: "low"
}];
lowRiskLabel.confirmation.required = false;
lowRiskLabel.confirmation.user_acknowledged_at = null;
lowRiskLabel.confirmation.user_confirmation_text = null;
lowRiskLabel.confirmation.plan_hash = (await computePlanHash(lowRiskLabel, {baseDirectory: temp})).hash;
assert.equal((await verifyPlanApproval(lowRiskLabel, {baseDirectory: temp})).status, "approved");
const decomposedUnicode = structuredClone(lowRiskLabel);
decomposedUnicode.operations[0].parameters.text = "Cafe\u0301";
const composedUnicode = structuredClone(lowRiskLabel);
composedUnicode.operations[0].parameters.text = "Caf\u00e9";
assert.equal(
  (await computePlanHash(decomposedUnicode, {baseDirectory: temp})).hash,
  (await computePlanHash(composedUnicode, {baseDirectory: temp})).hash
);

const spacedSourceDirectory = path.join(temp, "source with space 中文");
await fs.mkdir(spacedSourceDirectory);
await fs.writeFile(path.join(spacedSourceDirectory, "地图.map"), "map-space", "utf8");
await fs.writeFile(path.join(spacedSourceDirectory, "地图.svg"), "<svg></svg>", "utf8");
const spacedPlan = makePlan();
spacedPlan.source.map = "source with space 中文/地图.map";
spacedPlan.source.svg = "source with space 中文/地图.svg";
spacedPlan.outputs.staging_directory = "编辑 session/staging";
spacedPlan.outputs.final_directory = "编辑 session/final";
spacedPlan.outputs.review_directory = "编辑 session/review";
spacedPlan.outputs.failed_directory = "编辑 session/failed";
spacedPlan.confirmation.plan_hash = (await computePlanHash(spacedPlan, {baseDirectory: temp})).hash;
assert.equal((await verifyPlanApproval(spacedPlan, {baseDirectory: temp})).status, "approved");

assert.throws(
  () => parseEditPlanText("schema_version: [broken\n", {format: "yaml", sourceName: "broken.yaml"}),
  /broken\.yaml: invalid YAML at line \d+, column \d+/
);

console.log(`edit-plan tests passed: ${temp}`);
