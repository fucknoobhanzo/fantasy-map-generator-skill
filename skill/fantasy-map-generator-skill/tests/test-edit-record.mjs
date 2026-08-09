#!/usr/bin/env node
import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {promisify} from "node:util";
import {fileURLToPath} from "node:url";
import {computePlanHash, verifyPlanApproval} from "../scripts/edit-plan-parser.mjs";
import {
  buildEditRecord,
  initializeEditSession,
  routeStagingArtifacts,
  validateEditRecord,
  writeEditRecord
} from "../scripts/write-edit-record.mjs";

const execFileAsync = promisify(execFile);

const temp = await fs.mkdtemp(path.join(os.tmpdir(), "fantasy-map-edit-record-"));
await fs.mkdir(path.join(temp, "source"));
await fs.writeFile(path.join(temp, "source", "source.map"), "map", "utf8");
await fs.writeFile(path.join(temp, "source", "source.svg"), "<svg></svg>", "utf8");

function makePlan() {
  return {
    schema_version: "0.3",
    plan_id: "record-001",
    requested_at: "2026-08-07T12:00:00+08:00",
    request: {user_text: "Edit a small region", agent_inferences: []},
    source: {map: "source/source.map", svg: "source/source.svg", svg_policy: "reject_if_missing"},
    mode: "original",
    operations: [{
      id: "terrain-001",
      family: "terrain",
      action: "adjust_height",
      target: {selector: "cell_ids", subtype: "terrain_region", value: [1], min_cells: 1, max_cells: 1},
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
      plan_hash: `sha256:${"a".repeat(64)}`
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

function resolvedTarget() {
  return {
    operation_id: "terrain-001",
    status: "resolved",
    selector: "cell_ids",
    subtype: "terrain_region",
    requested: [1],
    matched_ids: [1]
  };
}

const verification = {
  status: "approved",
  computed_hash: `sha256:${"a".repeat(64)}`,
  source_map_hash: `sha256:${"b".repeat(64)}`,
  source_svg_hash: `sha256:${"c".repeat(64)}`,
  hash_matches: true,
  readiness: {status: "ready", blockers: []}
};
const sourceState = {seed: 123, map_id_before: 1001, map_id_after: 1002, svg_resolution: "provided"};
const passComparison = {status: "pass", checks: [{name: "coastline", status: "pass"}], failures: [], unresolved: [], warnings: []};

const passRecord = buildEditRecord({
  plan: makePlan(),
  verification,
  comparison: passComparison,
  resolvedTargets: [resolvedTarget()],
  beforeSnapshot: "before/snapshot.json",
  afterSnapshot: "after/snapshot.json",
  sourceState,
  pageEvidence: ["Keep land-filter edit completed"],
  operationResults: [{id: "terrain-001", status: "pass"}]
});
assert.equal(passRecord.status, "pass");
assert.match(passRecord.outputs.map, /final[\\/]edited\.map$/);

const unresolvedRecord = buildEditRecord({
  plan: makePlan(),
  verification,
  comparison: {status: "unresolved", checks: [{name: "labels", status: "unresolved"}], failures: [], unresolved: [{name: "labels"}], warnings: []},
  resolvedTargets: [resolvedTarget()],
  operationResults: [{id: "terrain-001", status: "unresolved"}],
  beforeSnapshot: "before/snapshot.json",
  afterSnapshot: "after/snapshot.json",
  pageEvidence: ["Keep edit completed; visual review remains"],
  sourceState
});
assert.equal(unresolvedRecord.status, "unresolved");
assert.match(unresolvedRecord.outputs.svg_en, /review[\\/]edited\.en-US\.svg$/);

const failedRecord = buildEditRecord({
  plan: makePlan(),
  verification,
  comparison: {status: "failed", checks: [{name: "coastline", status: "failed"}], failures: [{name: "coastline"}], unresolved: [], warnings: []},
  sourceState
});
assert.equal(failedRecord.status, "failed");
assert.match(failedRecord.outputs.map, /failed[\\/]edited\.map$/);

const cancelledPlan = makePlan();
cancelledPlan.confirmation.status = "pending";
cancelledPlan.confirmation.user_acknowledged_at = null;
cancelledPlan.confirmation.user_confirmation_text = null;
cancelledPlan.confirmation.plan_hash = null;
const cancelledRecord = buildEditRecord({
  plan: cancelledPlan,
  verification: {...verification, status: "not_approved", hash_matches: false},
  comparison: passComparison,
  sourceState
});
assert.equal(cancelledRecord.status, "cancelled");
assert.equal(cancelledRecord.outputs.map, null);

assert.throws(
  () => validateEditRecord({...passRecord, invariants: [{name: "hidden failure", status: "failed"}]}),
  /pass record cannot contain failed or unresolved invariants/
);
assert.throws(
  () => validateEditRecord({...passRecord, request: {...passRecord.request, page_evidence: []}}),
  /pass records require page evidence/
);
assert.throws(
  () => validateEditRecord({...passRecord, before_snapshot: "unavailable"}),
  /pass records require before and after snapshot paths/
);
assert.throws(
  () => validateEditRecord({...unresolvedRecord, operations: [{id: "terrain-001", status: "unknown"}]}),
  /valid status/
);
assert.throws(
  () => buildEditRecord({
    plan: makePlan(),
    verification,
    comparison: passComparison,
    resolvedTargets: [resolvedTarget()],
    sourceState
  }),
  /one operation result per operation/
);
assert.throws(
  () => buildEditRecord({
    plan: makePlan(),
    verification,
    comparison: passComparison,
    resolvedTargets: [resolvedTarget()],
    operationResults: [{id: "terrain-001", status: "pass"}],
    sourceState: {seed: "unavailable", map_id_before: 1, map_id_after: 2}
  }),
  /seed_unavailable_reason is required/
);

const sessionPlan = makePlan();
sessionPlan.confirmation.plan_hash = (await computePlanHash(sessionPlan, {baseDirectory: temp})).hash;
const sessionVerification = await verifyPlanApproval(sessionPlan, {baseDirectory: temp});
const sessionPassRecord = buildEditRecord({
  plan: sessionPlan,
  verification: sessionVerification,
  comparison: passComparison,
  resolvedTargets: [resolvedTarget()],
  operationResults: [{id: "terrain-001", status: "pass"}],
  beforeSnapshot: "before/snapshot.json",
  afterSnapshot: "after/snapshot.json",
  pageEvidence: ["Keep land-filter edit completed"],
  sourceState
});
const paths = await initializeEditSession(sessionPlan, {baseDirectory: temp});
for (const filename of [sessionPlan.outputs.map, sessionPlan.outputs.png, sessionPlan.outputs.svg_en, sessionPlan.outputs.svg_zh]) {
  await fs.writeFile(path.join(paths.outputs.staging_directory, filename), "edited", "utf8");
}
assert.equal((await fs.stat(paths.outputs.staging_directory)).isDirectory(), true);
await assert.rejects(() => fs.access(paths.outputs.final_directory));
const mismatchedRecord = structuredClone(sessionPassRecord);
mismatchedRecord.resolved_targets[0].operation_id = "different-operation";
mismatchedRecord.operations[0].id = "different-operation";
await assert.rejects(
  () => routeStagingArtifacts(sessionPlan, mismatchedRecord, {baseDirectory: temp}),
  /operation evidence does not match/
);
const wrongApprovedTarget = structuredClone(sessionPassRecord);
wrongApprovedTarget.resolved_targets[0].requested = [2];
wrongApprovedTarget.resolved_targets[0].matched_ids = [2];
await assert.rejects(
  () => routeStagingArtifacts(sessionPlan, wrongApprovedTarget, {baseDirectory: temp}),
  /resolved target does not match the approved selector/
);
const promotion = await routeStagingArtifacts(sessionPlan, sessionPassRecord, {baseDirectory: temp});
assert.equal(promotion.to, paths.outputs.final_directory);
assert.equal(await fs.readFile(path.join(paths.outputs.final_directory, "edited.map"), "utf8"), "edited");
await assert.rejects(() => fs.access(paths.outputs.staging_directory));

const missingSvgPlan = makePlan();
missingSvgPlan.source.svg = "source/missing.svg";
missingSvgPlan.source.svg_policy = "reexport_if_missing";
for (const key of ["staging_directory", "final_directory", "review_directory", "failed_directory"]) {
  missingSvgPlan.outputs[key] = missingSvgPlan.outputs[key].replace("session/", "missing-svg-session/");
}
missingSvgPlan.confirmation.plan_hash = (await computePlanHash(missingSvgPlan, {baseDirectory: temp})).hash;
await assert.rejects(
  () => initializeEditSession(missingSvgPlan, {baseDirectory: temp}),
  /source\.svg must be re-exported and the plan re-approved/
);

const incompletePlan = makePlan();
incompletePlan.plan_id = "record-incomplete";
for (const key of ["staging_directory", "final_directory", "review_directory", "failed_directory"]) {
  incompletePlan.outputs[key] = incompletePlan.outputs[key].replace("session/", "incomplete-session/");
}
incompletePlan.confirmation.plan_hash = (await computePlanHash(incompletePlan, {baseDirectory: temp})).hash;
const incompleteVerification = await verifyPlanApproval(incompletePlan, {baseDirectory: temp});
const incompleteRecord = buildEditRecord({
  plan: incompletePlan,
  verification: incompleteVerification,
  comparison: passComparison,
  resolvedTargets: [resolvedTarget()],
  operationResults: [{id: "terrain-001", status: "pass"}],
  beforeSnapshot: "before/snapshot.json",
  afterSnapshot: "after/snapshot.json",
  pageEvidence: ["Keep land-filter edit completed"],
  sourceState
});
const incompletePaths = await initializeEditSession(incompletePlan, {baseDirectory: temp});
await fs.writeFile(path.join(incompletePaths.outputs.staging_directory, incompletePlan.outputs.map), "edited", "utf8");
await fs.writeFile(path.join(temp, "source", "source.map"), "map-drift", "utf8");
await assert.rejects(
  () => routeStagingArtifacts(incompletePlan, incompleteRecord, {baseDirectory: temp}),
  /no longer approved and ready for promotion/
);
await fs.writeFile(path.join(temp, "source", "source.map"), "map", "utf8");
await assert.rejects(
  () => routeStagingArtifacts(incompletePlan, incompleteRecord, {baseDirectory: temp}),
  /required staging artifact is missing or empty/
);
assert.equal((await fs.stat(incompletePaths.outputs.staging_directory)).isDirectory(), true);

const cliPlan = makePlan();
cliPlan.plan_id = "record-cli";
for (const key of ["staging_directory", "final_directory", "review_directory", "failed_directory"]) {
  cliPlan.outputs[key] = cliPlan.outputs[key].replace("session/", "cli-session/");
}
cliPlan.confirmation.plan_hash = (await computePlanHash(cliPlan, {baseDirectory: temp})).hash;
const cliFiles = {
  plan: path.join(temp, "cli-plan.json"),
  comparison: path.join(temp, "cli-comparison.json"),
  targets: path.join(temp, "cli-targets.json"),
  operations: path.join(temp, "cli-operations.json"),
  pageEvidence: path.join(temp, "cli-page-evidence.json"),
  sourceState: path.join(temp, "cli-source-state.json"),
  output: path.join(temp, "cli-edit-record.json")
};
await Promise.all([
  fs.writeFile(cliFiles.plan, JSON.stringify(cliPlan), "utf8"),
  fs.writeFile(cliFiles.comparison, JSON.stringify(passComparison), "utf8"),
  fs.writeFile(cliFiles.targets, JSON.stringify({resolutions: [resolvedTarget()]}), "utf8"),
  fs.writeFile(cliFiles.operations, JSON.stringify([{id: "terrain-001", status: "pass"}]), "utf8"),
  fs.writeFile(cliFiles.pageEvidence, JSON.stringify(["Keep land-filter edit completed in the release page"]), "utf8"),
  fs.writeFile(cliFiles.sourceState, JSON.stringify(sourceState), "utf8")
]);
const recordScript = fileURLToPath(new URL("../scripts/write-edit-record.mjs", import.meta.url));
await execFileAsync(process.execPath, [
  recordScript,
  "--plan", cliFiles.plan,
  "--comparison", cliFiles.comparison,
  "--targets", cliFiles.targets,
  "--operations", cliFiles.operations,
  "--page-evidence", cliFiles.pageEvidence,
  "--source-state", cliFiles.sourceState,
  "--before", "before/snapshot.json",
  "--after", "after/snapshot.json",
  "--output", cliFiles.output
]);
const cliRecord = JSON.parse(await fs.readFile(cliFiles.output, "utf8"));
assert.deepEqual(cliRecord.request.page_evidence, ["Keep land-filter edit completed in the release page"]);

const recordPath = path.join(temp, "session", "edit-record.json");
await writeEditRecord(recordPath, passRecord);
assert.equal(JSON.parse(await fs.readFile(recordPath, "utf8")).status, "pass");
await assert.rejects(() => writeEditRecord(recordPath, passRecord), /EEXIST/);

console.log(`edit-record tests passed: ${temp}`);
