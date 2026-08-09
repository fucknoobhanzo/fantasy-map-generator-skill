#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {readEditPlan} from "./edit-plan-parser.mjs";

const MODES = new Set(["keep", "erase", "risk"]);
const ACTIONS = new Set(["adjust_height", "flatten", "smooth"]);
const PAGE_POWER_MIN = 1;
const PAGE_POWER_MAX = 10;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requireRecord(value, field) {
  if (!isRecord(value)) throw new Error(`${field} must be an object`);
  return value;
}

function requireString(value, field) {
  if (typeof value !== "string" || value.trim().length === 0) throw new Error(`${field} must be a non-empty string`);
  return value;
}

function modeLabel(mode) {
  return mode[0].toUpperCase() + mode.slice(1);
}

function pagePowerFromNormalized(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 1) {
    throw new Error("smooth power must be a finite number greater than 0 and at most 1");
  }
  return Math.min(PAGE_POWER_MAX, Math.max(PAGE_POWER_MIN, Math.round(value * PAGE_POWER_MAX)));
}

function buildBrush(operation) {
  const parameters = operation.parameters;
  if (operation.action === "adjust_height") {
    return {
      name: parameters.delta > 0 ? "Raise" : "Lower",
      delta: parameters.delta,
      radius: parameters.radius ?? null,
      power: parameters.power ?? null
    };
  }
  if (operation.action === "flatten") {
    return {
      name: "Align",
      anchor_cell: parameters.anchor_cell,
      anchor_height: parameters.anchor_height,
      radius: parameters.radius
    };
  }
  return {
    name: "Smooth",
    radius: parameters.radius,
    power: parameters.power,
    normalized_power: parameters.power,
    page_power: pagePowerFromNormalized(parameters.power),
    iterations: parameters.iterations
  };
}

function buildSteps(operation, brush) {
  const mode = operation.parameters.heightmap_mode;
  const steps = [
    {
      id: "load-source",
      kind: "ui-assisted",
      page_path: ["Tools", "Load", "machine"],
      purpose: "Load the read-only source .map in the locked Release page."
    },
    {
      id: "capture-before",
      kind: "page-evidence",
      purpose: "Capture the before snapshot in the same page context before changing state."
    },
    {
      id: "open-heightmap",
      kind: "ui-assisted",
      page_path: ["Tools", "Heightmap", modeLabel(mode)],
      purpose: "Open the approved heightmap mode."
    }
  ];

  if (mode === "keep") {
    steps.push({
      id: "force-land-filter",
      kind: "ui-assisted",
      control: "Cells to change",
      value: "only land cells",
      required: true,
      purpose: "Reject all/water filters before any brush action."
    });
  } else {
    steps.push({
      id: "record-filter",
      kind: "page-evidence",
      control: "Cells to change",
      purpose: "Record the page filter actually selected; do not infer it from the mode name."
    });
  }

  steps.push({
    id: "configure-brush",
    kind: "ui-assisted",
    control: "heightmap brush",
    value: brush,
    purpose: "Select the verified brush mapping for the approved operation."
  });

  if (mode === "erase") {
    steps.push({
      id: "record-erosion-setting",
      kind: "page-evidence",
      control: "allowErosion.checked",
      required: true,
      purpose: "Capture the erosion setting immediately before finalization."
    });
  }

  steps.push(
    {
      id: "apply-target",
      kind: "ui-assisted",
      purpose: "Apply the brush only to the resolved target cells or region."
    },
    {
      id: "capture-operation",
      kind: "page-evidence",
      purpose: "Record changed cells, target heights, warnings, and mode-specific side effects."
    },
    {
      id: "finalize",
      kind: "ui-assisted",
      purpose: "Finalize the editor and allow the selected mode to preserve or regenerate derived data."
    },
    {
      id: "export-staging",
      kind: "ui-assisted",
      purpose: "Save/export .map, PNG, and both locale SVGs into the isolated staging directory."
    },
    {
      id: "capture-after",
      kind: "page-evidence",
      purpose: "Capture the after snapshot after export and, when required, after reload."
    },
    {
      id: "compare-and-record",
      kind: "file-validation",
      purpose: "Run compare-map-snapshots.mjs, then write-edit-record.mjs before promotion."
    }
  );
  return steps;
}

function buildPostconditions(operation) {
  const mode = operation.parameters.heightmap_mode;
  if (mode === "keep") {
    return [
      "target cells remain land (height >= 20)",
      "land_count is unchanged",
      "coastline_signature is unchanged",
      "outside_edit_mask_height_hash is unchanged",
      "native SVG groups and bilingual geometry remain valid"
    ];
  }
  if (mode === "erase") {
    return [
      "regeneration_reports[operation_id].status is pass",
      "all approved affected domains are present in the regeneration report",
      "active burg and reverse cell references pass integrity checks",
      "the edited map reloads and all four staging artifacts validate"
    ];
  }
  return [
    "execution is blocked on the locked Release",
    "no Risk output may be promoted to final",
    "experimental failures must be recorded and the source map reloaded"
  ];
}

function buildFailureRecovery(mode) {
  if (mode === "risk") {
    return ["keep all diagnostics in staging", "write a failed record", "reload the read-only source map"];
  }
  return [
    "stop on the first failed structural or export check",
    "route staging artifacts to failed",
    "reload the read-only source map",
    "write an edit record with rollback evidence"
  ];
}

function buildEvidenceTemplate(mode) {
  if (mode !== "erase") return null;
  return {
    filter: null,
    allow_erosion: null,
    allow_erosion_captured_before_finalize: false,
    finalize: {status: "pending"},
    reload: {status: "pending"},
    exports: {
      status: "pending",
      artifacts: {map: "pending", png: "pending", svg_en: "pending", svg_zh: "pending"}
    },
    rollback: {data_status: "pending", visual_status: "pending"}
  };
}

function validateModeConstraints(operation, parameters) {
  const mode = parameters.heightmap_mode;
  if (mode === "keep") {
    if (parameters.allow_erosion !== false) throw new Error("Keep workflow requires allow_erosion: false");
    if (parameters.coastline_policy !== "preserve") throw new Error("Keep workflow requires coastline_policy: preserve");
    if (parameters.derived_data_expectation !== "preserve") throw new Error("Keep workflow requires derived_data_expectation: preserve");
    if (!Array.isArray(operation.preserve) || !operation.preserve.includes("coastline") || !operation.preserve.includes("outside_edit_mask")) {
      throw new Error("Keep workflow requires coastline and outside_edit_mask preserve rules");
    }
  }
  if (mode === "erase") {
    if (operation.risk !== "high") throw new Error("Erase workflow requires risk: high");
    if (parameters.derived_data_expectation !== "regenerate") throw new Error("Erase workflow requires derived_data_expectation: regenerate");
    if (typeof parameters.allow_erosion !== "boolean") throw new Error("Erase workflow requires an explicit allow_erosion boolean");
  }
  if (mode === "risk" && operation.risk !== "high") throw new Error("Risk workflow requires risk: high");
}

export function buildHeightmapWorkflow(operation) {
  requireRecord(operation, "operation");
  requireString(operation.id, "operation.id");
  if (operation.family !== "terrain") throw new Error("heightmap workflow only accepts terrain operations");
  if (!ACTIONS.has(operation.action)) throw new Error(`unsupported heightmap action: ${operation.action}`);
  const parameters = requireRecord(operation.parameters, "operation.parameters");
  if (!MODES.has(parameters.heightmap_mode)) throw new Error("operation.parameters.heightmap_mode must be keep, erase, or risk");
  validateModeConstraints(operation, parameters);

  const mode = parameters.heightmap_mode;
  const brush = buildBrush(operation);
  const blocked = mode === "risk";
  return {
    schema_version: "0.3",
    operation_id: operation.id,
    family: "terrain",
    action: operation.action,
    mode,
    status: blocked ? "blocked" : "ready",
    execution: "ui-assisted",
    page_entry: ["Tools", "Heightmap", modeLabel(mode)],
    brush,
    filter: mode === "keep" ? "only land cells" : "record page selection",
    steps: blocked ? [] : buildSteps(operation, brush),
    execution_evidence_template: buildEvidenceTemplate(mode),
    postconditions: buildPostconditions(operation),
    failure_recovery: buildFailureRecovery(mode),
    blockers: blocked ? [{code: "blocked_by_upstream_restore_conflict", message: "Risk is not executable on Azgaar v1.124 until an official fix passes real-page revalidation"}] : []
  };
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

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (typeof args.plan !== "string") throw new Error("--plan is required");
  const {plan, verification} = await readEditPlan(args.plan);
  if (args.prepare !== true && verification.status !== "approved") throw new Error(`edit-plan confirmation is ${verification.status}`);
  const operations = plan.operations.filter(operation => operation.family === "terrain");
  if (operations.length === 0) throw new Error("edit-plan does not contain a terrain operation");
  if (typeof args["operation-id"] === "string") {
    const operation = operations.find(item => item.id === args["operation-id"]);
    if (!operation) throw new Error(`terrain operation not found: ${args["operation-id"]}`);
    const workflow = buildHeightmapWorkflow(operation);
    const output = {plan_id: plan.plan_id, verification: {status: verification.status, readiness: verification.readiness}, operations: [workflow]};
    if (typeof args.output === "string") await fs.writeFile(path.resolve(args.output), `${JSON.stringify(output, null, 2)}\n`, {encoding: "utf8", flag: "wx"});
    else process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
    if (workflow.status === "blocked") process.exitCode = 1;
    return;
  }
  const workflows = operations.map(buildHeightmapWorkflow);
  const output = {plan_id: plan.plan_id, verification: {status: verification.status, readiness: verification.readiness}, operations: workflows};
  if (typeof args.output === "string") await fs.writeFile(path.resolve(args.output), `${JSON.stringify(output, null, 2)}\n`, {encoding: "utf8", flag: "wx"});
  else process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
  if (workflows.some(workflow => workflow.status === "blocked")) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
