#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {isDeepStrictEqual} from "node:util";
import {fileURLToPath} from "node:url";
import {readEditPlan, resolvePlanPaths, validateEditPlan, verifyPlanApproval} from "./edit-plan-parser.mjs";

const RECORD_STATUSES = new Set(["pass", "failed", "unresolved", "cancelled"]);
const OPERATION_STATUSES = new Set(["pass", "failed", "unresolved", "cancelled"]);
const INVARIANT_STATUSES = new Set(["pass", "failed", "unresolved"]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isSha256(value) {
  return typeof value === "string" && /^sha256:[0-9a-f]{64}$/i.test(value);
}

function operationResultId(result) {
  return result?.operation_id ?? result?.id;
}

function requiredAvailability(value, reason, field) {
  if (value === undefined || value === null || value === "unavailable") {
    if (typeof reason !== "string" || !reason.trim()) throw new Error(`${field}_unavailable_reason is required when ${field} is unavailable`);
    return {value: "unavailable", reason};
  }
  return {value, reason: undefined};
}

function recordOutputPaths(plan, directory) {
  return {
    staging_directory: plan.outputs.staging_directory,
    final_directory: plan.outputs.final_directory,
    review_directory: plan.outputs.review_directory,
    failed_directory: plan.outputs.failed_directory,
    map: directory ? path.join(directory, plan.outputs.map) : null,
    png: directory ? path.join(directory, plan.outputs.png) : null,
    svg_en: directory ? path.join(directory, plan.outputs.svg_en) : null,
    svg_zh: directory ? path.join(directory, plan.outputs.svg_zh) : null
  };
}

function isOutputRouted(filePath, directory) {
  if (typeof filePath !== "string" || typeof directory !== "string") return false;
  const relative = path.relative(path.resolve(directory), path.resolve(filePath));
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

function isPathInside(candidate, directory) {
  const relative = path.relative(directory, candidate);
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

function deriveStatus(plan, verification, comparison) {
  if (["rejected", "cancelled", "pending"].includes(plan.confirmation.status)) return "cancelled";
  if (verification.status !== "approved") return "failed";
  if (verification.readiness?.status === "blocked") return "failed";
  if (!isRecord(comparison) || !RECORD_STATUSES.has(comparison.status) || comparison.status === "cancelled") {
    throw new Error("comparison.status must be pass, failed, or unresolved");
  }
  return comparison.status;
}

export function buildEditRecord({
  plan,
  verification,
  comparison,
  resolvedTargets = [],
  beforeSnapshot,
  afterSnapshot,
  sourceState = {},
  pageEvidence = [],
  operationResults = [],
  completedAt = new Date().toISOString(),
  warnings = [],
  failures = []
}) {
  if (!isRecord(plan) || !isRecord(verification)) throw new TypeError("plan and verification are required");
  if (!Array.isArray(resolvedTargets)) throw new TypeError("resolvedTargets must be an array");
  if (!Array.isArray(pageEvidence) || !Array.isArray(operationResults)) throw new TypeError("pageEvidence and operationResults must be arrays");
  const status = deriveStatus(plan, verification, comparison);
  if (comparison?.plan_id !== undefined && comparison.plan_id !== plan.plan_id) throw new Error("comparison plan_id does not match the edit-plan");
  if (["pass", "unresolved"].includes(status)) {
    const expectedIds = [...plan.operations.map(operation => operation.id)].sort();
    const targetIds = resolvedTargets.map(target => target.operation_id).sort();
    const resultIds = operationResults.map(operationResultId).sort();
    if (!isDeepStrictEqual(targetIds, expectedIds)) throw new Error(`${status} records require one resolved target per operation`);
    if (!isDeepStrictEqual(resultIds, expectedIds)) throw new Error(`${status} records require one operation result per operation`);
  }
  const seed = requiredAvailability(sourceState.seed, sourceState.seed_unavailable_reason, "seed");
  const beforeMapId = requiredAvailability(sourceState.map_id_before, sourceState.map_id_before_unavailable_reason, "map_id_before");
  const afterMapId = requiredAvailability(sourceState.map_id_after, sourceState.map_id_after_unavailable_reason, "map_id_after");
  const destination = status === "pass"
    ? plan.outputs.final_directory
    : status === "unresolved"
      ? plan.outputs.review_directory
      : status === "failed"
        ? plan.outputs.failed_directory
        : null;
  const verificationFailures = [];
  if (verification.status !== "approved" && status !== "cancelled") {
    verificationFailures.push({code: "plan_verification_failed", status: verification.status});
  }
  if (verification.readiness?.status === "blocked") verificationFailures.push(...(verification.readiness.blockers ?? []));

  const record = {
    schema_version: "0.3",
    plan_id: plan.plan_id,
    requested_at: plan.requested_at,
    completed_at: completedAt,
    status,
    request: {
      user_text: plan.request.user_text,
      agent_inferences: plan.request.agent_inferences ?? [],
      page_evidence: pageEvidence
    },
    source: {
      map: plan.source.map,
      svg: plan.source.svg ?? "unavailable",
      svg_resolution: sourceState.svg_resolution ?? (plan.source.svg ? "provided" : "unavailable"),
      source_map_hash: verification.source_map_hash,
      source_svg_hash: verification.source_svg_hash,
      generation_record_hash: verification.generation_record_hash,
      seed: seed.value,
      map_id_before: beforeMapId.value
    },
    confirmation: {
      required: plan.confirmation.required,
      status: plan.confirmation.status,
      user_acknowledged_at: plan.confirmation.user_acknowledged_at ?? null,
      user_confirmation_text: plan.confirmation.user_confirmation_text ?? null,
      plan_hash: plan.confirmation.plan_hash ?? null,
      computed_plan_hash: verification.computed_hash,
      hash_matches: verification.hash_matches
    },
    execution_readiness: verification.readiness,
    resolved_targets: resolvedTargets,
    operations: operationResults,
    derived_data_policy: Object.fromEntries(plan.operations.map(operation => [
      operation.id,
      operation.parameters?.derived_data_expectation ?? "unavailable"
    ])),
    before_snapshot: beforeSnapshot ?? "unavailable",
    after_snapshot: afterSnapshot ?? "unavailable",
    map_id_after: afterMapId.value,
    invariants: comparison?.checks ?? [],
    outputs: recordOutputPaths(plan, destination),
    warnings: [...warnings, ...(comparison?.warnings ?? [])],
    failures: [...failures, ...verificationFailures, ...(comparison?.failures ?? [])],
    unresolved: comparison?.unresolved ?? []
  };
  if (seed.reason) record.source.seed_unavailable_reason = seed.reason;
  if (beforeMapId.reason) record.source.map_id_before_unavailable_reason = beforeMapId.reason;
  if (afterMapId.reason) record.map_id_after_unavailable_reason = afterMapId.reason;
  return validateEditRecord(record);
}

export function validateEditRecord(record) {
  if (!isRecord(record)) throw new TypeError("edit-record must be an object");
  if (record.schema_version !== "0.3") throw new Error("edit-record.schema_version must be 0.3");
  if (!RECORD_STATUSES.has(record.status)) throw new Error("edit-record.status is invalid");
  if (!isRecord(record.outputs)) throw new Error("edit-record.outputs must be an object");
  if (!Array.isArray(record.resolved_targets) || !Array.isArray(record.operations) || !Array.isArray(record.invariants) || !Array.isArray(record.failures) || !Array.isArray(record.unresolved)) {
    throw new Error("edit-record target and validation collections must be arrays");
  }
  if (!isRecord(record.request) || !Array.isArray(record.request.page_evidence)) {
    throw new Error("edit-record.request.page_evidence must be an array");
  }
  if (record.request.page_evidence.some(evidence => !isNonEmptyString(evidence))) {
    throw new Error("edit-record.request.page_evidence entries must be non-empty strings");
  }
  if (record.resolved_targets.some(target => !isRecord(target) || !isNonEmptyString(target.operation_id)
    || !Array.isArray(target.matched_ids)
    || new Set(target.matched_ids).size !== target.matched_ids.length)) {
    throw new Error("edit-record target evidence requires an operation_id and unique matched_ids");
  }
  if (record.operations.some(operation => !isRecord(operation) || !isNonEmptyString(operationResultId(operation))
    || !OPERATION_STATUSES.has(operation.status))) {
    throw new Error("edit-record operation results require an operation ID and a valid status");
  }
  if (record.invariants.some(check => !isRecord(check) || !isNonEmptyString(check.name) || !INVARIANT_STATUSES.has(check.status))) {
    throw new Error("edit-record invariants require a name and a valid status");
  }
  if (["pass", "unresolved"].includes(record.status)
    && (record.resolved_targets.length === 0 || record.resolved_targets.some(target => target.status !== "resolved" || target.matched_ids.length === 0))) {
    throw new Error(`${record.status} records require resolved targets`);
  }
  if (["pass", "unresolved"].includes(record.status)) {
    if (record.request.page_evidence.length === 0) throw new Error(`${record.status} records require page evidence`);
    if (![record.before_snapshot, record.after_snapshot].every(value => isNonEmptyString(value) && value !== "unavailable")) {
      throw new Error(`${record.status} records require before and after snapshot paths`);
    }
    if (record.confirmation?.status !== "approved" || record.confirmation?.hash_matches !== true
      || !isSha256(record.confirmation.plan_hash) || !isSha256(record.confirmation.computed_plan_hash)) {
      throw new Error(`${record.status} records require a matching approved plan hash`);
    }
    if (record.execution_readiness?.status !== "ready") throw new Error(`${record.status} records require ready execution status`);
    if (!isSha256(record.source?.source_map_hash) || !isSha256(record.source?.source_svg_hash)) {
      throw new Error(`${record.status} records require source map and SVG fingerprints`);
    }
  }
  if (["pass", "unresolved"].includes(record.status) && (record.operations.length === 0 || record.invariants.length === 0)) {
    throw new Error(`${record.status} records require operation results and invariant checks`);
  }
  if (record.status === "pass") {
    if (record.operations.some(operation => operation.status !== "pass")) throw new Error("a pass record requires passing operation results");
    if (record.invariants.some(check => check.status !== "pass")) throw new Error("a pass record cannot contain failed or unresolved invariants");
    if (record.unresolved.length || record.failures.length) throw new Error("a pass record cannot contain failures or unresolved items");
    if (!["map", "png", "svg_en", "svg_zh"].every(key => isOutputRouted(record.outputs[key], record.outputs.final_directory))) {
      throw new Error("pass outputs must be routed to final_directory");
    }
  }
  if (record.status === "unresolved") {
    if (record.operations.some(operation => ["failed", "cancelled"].includes(operation.status))) {
      throw new Error("an unresolved record cannot contain failed or cancelled operation results");
    }
    if (!record.unresolved.length) throw new Error("an unresolved record must include unresolved items");
    if (record.failures.length) throw new Error("an unresolved record cannot contain structural failures");
    if (record.invariants.some(check => check.status === "failed")) throw new Error("an unresolved record cannot contain failed invariants");
    if (!["map", "png", "svg_en", "svg_zh"].every(key => isOutputRouted(record.outputs[key], record.outputs.review_directory))) {
      throw new Error("unresolved outputs must be routed to review_directory");
    }
  }
  if (record.status === "failed" && !["map", "png", "svg_en", "svg_zh"].every(key => isOutputRouted(record.outputs[key], record.outputs.failed_directory))) {
    throw new Error("failed outputs must be routed to failed_directory");
  }
  if (record.status === "failed" && record.failures.length === 0) throw new Error("a failed record must include at least one failure");
  if (record.status === "cancelled" && [record.outputs.map, record.outputs.png, record.outputs.svg_en, record.outputs.svg_zh].some(Boolean)) {
    throw new Error("cancelled records must not claim output artifacts");
  }
  return record;
}

function validateRecordPlanBinding(plan, record) {
  if (record.plan_id !== plan.plan_id) throw new Error("edit-record plan_id does not match the edit-plan");
  if (record.requested_at !== plan.requested_at || record.request?.user_text !== plan.request.user_text) {
    throw new Error("edit-record request does not match the edit-plan");
  }
  if (record.source?.map !== plan.source.map || record.source?.svg !== (plan.source.svg ?? "unavailable")) {
    throw new Error("edit-record source paths do not match the edit-plan");
  }
  if (record.confirmation?.plan_hash !== (plan.confirmation.plan_hash ?? null)) {
    throw new Error("edit-record approval hash does not match the edit-plan");
  }
  if (["pass", "unresolved"].includes(record.status)) {
    const expectedIds = plan.operations.map(operation => operation.id).sort();
    const targetIds = record.resolved_targets.map(target => target.operation_id).sort();
    const resultIds = record.operations.map(operationResultId).sort();
    if (!isDeepStrictEqual(targetIds, expectedIds) || !isDeepStrictEqual(resultIds, expectedIds)) {
      throw new Error("edit-record operation evidence does not match the edit-plan");
    }
    for (const operation of plan.operations) {
      const resolved = record.resolved_targets.find(target => target.operation_id === operation.id);
      if (resolved.selector !== operation.target.selector || resolved.subtype !== operation.target.subtype
        || !isDeepStrictEqual(resolved.requested, operation.target.value)) {
        throw new Error(`edit-record resolved target does not match the approved selector for ${operation.id}`);
      }
      const stableExpected = operation.target.selector === "cell_ids"
        ? operation.target.value
        : ["burg_id", "native_label_id", "added_label_id", "custom_label_id"].includes(operation.target.selector)
          ? [operation.target.value]
          : null;
      if (stableExpected && (resolved.matched_ids.length !== stableExpected.length
        || stableExpected.some(value => !resolved.matched_ids.includes(value)))) {
        throw new Error(`edit-record matched IDs do not match the approved selector for ${operation.id}`);
      }
      if (operation.target.selector === "bbox_percent"
        && (resolved.matched_ids.length < operation.target.min_cells || resolved.matched_ids.length > operation.target.max_cells)) {
        throw new Error(`edit-record matched IDs are outside the approved range for ${operation.id}`);
      }
    }
    const expectedPolicy = Object.fromEntries(plan.operations.map(operation => [
      operation.id,
      operation.parameters?.derived_data_expectation ?? "unavailable"
    ]));
    if (!isDeepStrictEqual(record.derived_data_policy, expectedPolicy)) {
      throw new Error("edit-record derived-data policy does not match the edit-plan");
    }
  }
}

export async function initializeEditSession(plan, {baseDirectory = process.cwd()} = {}) {
  validateEditPlan(plan);
  const verification = await verifyPlanApproval(plan, {baseDirectory});
  if (verification.status !== "approved") throw new Error(`edit-plan confirmation is ${verification.status}`);
  if (verification.readiness.status !== "ready") throw new Error(`edit-plan execution is ${verification.readiness.status}`);
  if (verification.resolved_paths.source.svg_status !== "provided") {
    throw new Error("source.svg must be re-exported and the plan re-approved before editing starts");
  }
  const paths = await resolvePlanPaths(plan, {baseDirectory});
  await fs.access(paths.source.map);
  for (const directory of Object.values(paths.outputs)) await fs.mkdir(path.dirname(directory), {recursive: true});
  try {
    await fs.mkdir(paths.outputs.staging_directory);
  } catch (error) {
    if (error.code === "EEXIST") throw new Error(`staging directory already exists: ${paths.outputs.staging_directory}`);
    throw error;
  }
  return {...paths, verification};
}

export async function routeStagingArtifacts(plan, record, {baseDirectory = process.cwd()} = {}) {
  validateEditPlan(plan);
  validateEditRecord(record);
  validateRecordPlanBinding(plan, record);
  const status = record.status;
  if (!new Set(["pass", "failed", "unresolved"]).has(status)) throw new Error("only pass, failed, or unresolved artifacts can be routed");
  if (["pass", "unresolved"].includes(status)) {
    const currentVerification = await verifyPlanApproval(plan, {baseDirectory});
    if (currentVerification.status !== "approved" || currentVerification.readiness.status !== "ready") {
      throw new Error("edit-plan is no longer approved and ready for promotion");
    }
    if (currentVerification.resolved_paths.source.svg_status !== "provided") {
      throw new Error("source.svg is unavailable at promotion time");
    }
    if (record.confirmation?.computed_plan_hash !== currentVerification.computed_hash
      || record.source?.source_map_hash !== currentVerification.source_map_hash
      || record.source?.source_svg_hash !== currentVerification.source_svg_hash
      || record.source?.generation_record_hash !== currentVerification.generation_record_hash) {
      throw new Error("edit-record source or plan fingerprint does not match the current edit-plan");
    }
  }
  const expectedDirectory = status === "pass"
    ? plan.outputs.final_directory
    : status === "unresolved"
      ? plan.outputs.review_directory
      : plan.outputs.failed_directory;
  const expectedOutputs = recordOutputPaths(plan, expectedDirectory);
  if (!isDeepStrictEqual(record.outputs, expectedOutputs)) throw new Error("edit-record outputs do not match the edit-plan");
  const paths = await resolvePlanPaths(plan, {baseDirectory});
  const destinationKey = status === "pass" ? "final_directory" : status === "unresolved" ? "review_directory" : "failed_directory";
  const staging = paths.outputs.staging_directory;
  const destination = paths.outputs[destinationKey];
  await fs.access(staging);
  if (["pass", "unresolved"].includes(status)) {
    for (const filename of [plan.outputs.map, plan.outputs.png, plan.outputs.svg_en, plan.outputs.svg_zh]) {
      const artifact = path.join(staging, filename);
      let stat;
      try {
        const linkStat = await fs.lstat(artifact);
        if (linkStat.isSymbolicLink()) throw new Error(`required staging artifact must not be a symbolic link: ${artifact}`);
        stat = await fs.stat(artifact);
      } catch (error) {
        if (error.code === "ENOENT") throw new Error(`required staging artifact is missing or empty: ${artifact}`);
        throw error;
      }
      if (!stat.isFile() || stat.size === 0) throw new Error(`required staging artifact is missing or empty: ${artifact}`);
      const realArtifact = await fs.realpath(artifact);
      if (!isPathInside(realArtifact, staging)) throw new Error(`required staging artifact escapes the staging directory: ${artifact}`);
    }
  }
  try {
    await fs.access(destination);
    throw new Error(`destination already exists: ${destination}`);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  try {
    await fs.mkdir(path.dirname(destination), {recursive: true});
    await fs.rename(staging, destination);
  } catch (error) {
    if (error.code === "EXDEV") throw new Error("staging promotion must stay on the same filesystem volume");
    throw error;
  }
  return {status, from: staging, to: destination};
}

export async function writeEditRecord(filePath, record) {
  validateEditRecord(record);
  const absolute = path.resolve(filePath);
  await fs.mkdir(path.dirname(absolute), {recursive: true});
  const temporary = `${absolute}.${process.pid}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(temporary, `${JSON.stringify(record, null, 2)}\n`, {encoding: "utf8", flag: "wx"});
  try {
    await fs.link(temporary, absolute);
    await fs.rm(temporary);
  } catch (error) {
    await fs.rm(temporary, {force: true});
    throw error;
  }
  return absolute;
}

function parseArgs(argv) {
  const result = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith("--")) continue;
    const key = argv[i].slice(2);
    result[key] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
  }
  return result;
}

async function readJson(filePath) {
  return JSON.parse(await fs.readFile(filePath, "utf8"));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (![args.plan, args.comparison, args.output].every(value => typeof value === "string")) {
    throw new Error("--plan, --comparison, and --output are required");
  }
  const [{plan, verification}, comparison] = await Promise.all([readEditPlan(args.plan), readJson(args.comparison)]);
  const resolvedTargets = typeof args.targets === "string" ? (await readJson(args.targets)).resolutions ?? [] : [];
  const operationResultInput = typeof args.operations === "string" ? await readJson(args.operations) : [];
  const operationResults = Array.isArray(operationResultInput) ? operationResultInput : operationResultInput.operations ?? [];
  const pageEvidenceInput = typeof args["page-evidence"] === "string" ? await readJson(args["page-evidence"]) : [];
  const pageEvidence = Array.isArray(pageEvidenceInput) ? pageEvidenceInput : pageEvidenceInput.page_evidence ?? [];
  const sourceState = typeof args["source-state"] === "string" ? await readJson(args["source-state"]) : {
    seed: "unavailable",
    seed_unavailable_reason: "source state was not supplied",
    map_id_before: "unavailable",
    map_id_before_unavailable_reason: "source state was not supplied",
    map_id_after: "unavailable",
    map_id_after_unavailable_reason: "source state was not supplied"
  };
  const record = buildEditRecord({
    plan,
    verification,
    comparison,
    resolvedTargets,
    operationResults,
    pageEvidence,
    beforeSnapshot: args.before,
    afterSnapshot: args.after,
    sourceState
  });
  await writeEditRecord(args.output, record);
  console.log(JSON.stringify({status: record.status, output: path.resolve(args.output)}, null, 2));
  if (record.status === "failed") process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
