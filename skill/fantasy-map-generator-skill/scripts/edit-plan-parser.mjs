#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import * as yaml from "js-yaml";

const SCHEMA_VERSION = "0.3";
const PLAN_STATUSES = new Set(["pending", "approved", "rejected", "cancelled"]);
const FAMILIES = new Set(["terrain", "biome", "place", "label"]);
const RISKS = new Set(["low", "medium", "high"]);
const SVG_POLICIES = new Set(["reexport_if_missing", "reject_if_missing"]);
const MODES = new Set(["original", "country-reference"]);
const DERIVED_POLICIES = new Set([
  "edited",
  "preserve",
  "regenerate",
  "invalidate",
  "manual_review",
  "restore_best_effort",
  "blocked_by_upstream_restore_conflict"
]);
const ACTIONS = {
  terrain: new Set(["adjust_height", "flatten", "smooth"]),
  biome: new Set(["paint_biome", "regenerate_relief_icons"]),
  place: new Set(["rename_place"]),
  label: new Set(["move_label", "update_label_text", "update_label_style"])
};
const SELECTORS = {
  cell_ids: {subtypes: new Set(["terrain_region", "biome_region"]), regional: true},
  bbox_percent: {subtypes: new Set(["terrain_region", "biome_region"]), regional: true},
  burg_id: {subtypes: new Set(["place"]), regional: false},
  native_label_id: {subtypes: new Set(["native_label"]), regional: false},
  added_label_id: {subtypes: new Set(["added_label"]), regional: false},
  custom_label_id: {subtypes: new Set(["custom_label"]), regional: false}
};

function fail(sourceName, field, message) {
  const prefix = field ? `${sourceName}: ${field}` : sourceName;
  throw new Error(`${prefix} ${message}`);
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function positiveInteger(value) {
  return Number.isInteger(value) && value > 0;
}

function finiteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function requireRecord(value, field, sourceName) {
  if (!isRecord(value)) fail(sourceName, field, "must be an object");
  return value;
}

function requireString(value, field, sourceName) {
  if (!nonEmptyString(value)) fail(sourceName, field, "must be a non-empty string");
  return value;
}

function requireEnum(value, allowed, field, sourceName) {
  if (!allowed.has(value)) fail(sourceName, field, `must be one of: ${[...allowed].join(", ")}`);
  return value;
}

function requireBoolean(value, field, sourceName) {
  if (typeof value !== "boolean") fail(sourceName, field, "must be a boolean");
  return value;
}

function validateDateTime(value, field, sourceName) {
  requireString(value, field, sourceName);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(value) || Number.isNaN(Date.parse(value))) {
    fail(sourceName, field, "must be an ISO 8601 date-time");
  }
}

function validateStringArray(value, field, sourceName, {allowEmpty = true} = {}) {
  if (!Array.isArray(value) || (!allowEmpty && value.length === 0) || value.some(item => !nonEmptyString(item))) {
    fail(sourceName, field, `must be ${allowEmpty ? "a" : "a non-empty"} string array`);
  }
}

function validateOutputFilename(value, field, sourceName) {
  requireString(value, field, sourceName);
  if (path.isAbsolute(value) || path.win32.isAbsolute(value) || path.posix.isAbsolute(value)
    || path.win32.basename(value) !== value || path.posix.basename(value) !== value
    || value === "." || value === "..") {
    fail(sourceName, field, "must be a filename without a directory component");
  }
}

function validateTarget(target, field, sourceName) {
  requireRecord(target, field, sourceName);
  const selector = requireString(target.selector, `${field}.selector`, sourceName);
  const definition = SELECTORS[selector];
  if (!definition) fail(sourceName, `${field}.selector`, `must be one of: ${Object.keys(SELECTORS).join(", ")}`);
  requireEnum(target.subtype, definition.subtypes, `${field}.subtype`, sourceName);
  if (target.value === undefined || target.value === null) fail(sourceName, `${field}.value`, "is required");

  if (definition.regional) {
    if (!positiveInteger(target.min_cells)) fail(sourceName, `${field}.min_cells`, "must be a positive integer");
    if (!positiveInteger(target.max_cells)) fail(sourceName, `${field}.max_cells`, "must be a positive integer");
    if (target.min_cells > target.max_cells) fail(sourceName, field, "min_cells cannot exceed max_cells");

    if (selector === "cell_ids") {
      if (!Array.isArray(target.value) || target.value.length === 0 || target.value.some(id => !Number.isInteger(id) || id < 0)) {
        fail(sourceName, `${field}.value`, "must be a non-empty array of non-negative integer cell IDs");
      }
      if (new Set(target.value).size !== target.value.length) fail(sourceName, `${field}.value`, "must not contain duplicate cell IDs");
      if (target.value.length < target.min_cells || target.value.length > target.max_cells) {
        fail(sourceName, `${field}.value`, `must contain between ${target.min_cells} and ${target.max_cells} cell IDs`);
      }
    } else {
      if (!Array.isArray(target.value) || target.value.length !== 4 || target.value.some(value => !finiteNumber(value) || value < 0 || value > 100)) {
        fail(sourceName, `${field}.value`, "must be [left, top, right, bottom] percentages between 0 and 100");
      }
      const [left, top, right, bottom] = target.value;
      if (left >= right || top >= bottom) fail(sourceName, `${field}.value`, "must define a non-empty rectangle");
    }
  } else {
    if (target.expected_matches !== 1) fail(sourceName, `${field}.expected_matches`, "must be 1 for a stable entity selector");
    if (selector === "burg_id" && (!Number.isInteger(target.value) || target.value < 0)) {
      fail(sourceName, `${field}.value`, "must be a non-negative integer burg ID");
    }
    if (selector !== "burg_id") requireString(target.value, `${field}.value`, sourceName);
  }
}

function validateTerrainOperation(operation, field, sourceName) {
  if (operation.target.subtype !== "terrain_region") fail(sourceName, `${field}.target.subtype`, "must be terrain_region");
  const parameters = requireRecord(operation.parameters, `${field}.parameters`, sourceName);
  const mode = requireEnum(parameters.heightmap_mode, new Set(["keep", "erase", "risk"]), `${field}.parameters.heightmap_mode`, sourceName);
  requireBoolean(parameters.allow_erosion, `${field}.parameters.allow_erosion`, sourceName);
  requireEnum(parameters.coastline_policy, new Set(["preserve", "allow_bounded_change"]), `${field}.parameters.coastline_policy`, sourceName);
  requireEnum(parameters.derived_data_expectation, DERIVED_POLICIES, `${field}.parameters.derived_data_expectation`, sourceName);
  validateStringArray(parameters.expected_affected_domains, `${field}.parameters.expected_affected_domains`, sourceName, {allowEmpty: false});

  if (mode === "keep") {
    if (parameters.allow_erosion !== false) fail(sourceName, `${field}.parameters.allow_erosion`, "must be false in Keep mode");
    if (parameters.coastline_policy !== "preserve") fail(sourceName, `${field}.parameters.coastline_policy`, "must be preserve in Keep mode");
    if (parameters.derived_data_expectation !== "preserve") fail(sourceName, `${field}.parameters.derived_data_expectation`, "must be preserve in Keep mode");
    for (const required of ["coastline", "outside_edit_mask"]) {
      if (!operation.preserve.includes(required)) fail(sourceName, `${field}.preserve`, `must include ${required} in Keep mode`);
    }
  }
  if (mode === "erase") {
    if (operation.risk !== "high") fail(sourceName, `${field}.risk`, "must be high in Erase mode");
    if (parameters.derived_data_expectation !== "regenerate") fail(sourceName, `${field}.parameters.derived_data_expectation`, "must be regenerate in Erase mode");
  }
  if (mode === "risk") {
    if (operation.risk !== "high") fail(sourceName, `${field}.risk`, "must be high in Risk mode");
    if (parameters.coastline_policy !== "allow_bounded_change") {
      fail(sourceName, `${field}.parameters.coastline_policy`, "must be allow_bounded_change in Risk mode");
    }
    if (!["restore_best_effort", "manual_review", "blocked_by_upstream_restore_conflict"].includes(parameters.derived_data_expectation)) {
      fail(sourceName, `${field}.parameters.derived_data_expectation`, "must declare Risk restoration or the upstream block");
    }
  }

  if (operation.action === "adjust_height") {
    if (!finiteNumber(parameters.delta) || parameters.delta === 0 || Math.abs(parameters.delta) > 100) {
      fail(sourceName, `${field}.parameters.delta`, "must be a non-zero finite number between -100 and 100");
    }
  }
  if (operation.action === "flatten") {
    if (mode !== "keep") fail(sourceName, `${field}.parameters.heightmap_mode`, "must be keep for flatten");
    if (!Number.isInteger(parameters.anchor_cell) || parameters.anchor_cell < 0) fail(sourceName, `${field}.parameters.anchor_cell`, "must be a non-negative integer");
    if (!finiteNumber(parameters.anchor_height) || parameters.anchor_height < 20 || parameters.anchor_height > 100) {
      fail(sourceName, `${field}.parameters.anchor_height`, "must be a land height between 20 and 100");
    }
    if (!finiteNumber(parameters.radius) || parameters.radius <= 0 || parameters.radius > 100) fail(sourceName, `${field}.parameters.radius`, "must be greater than 0 and at most 100");
  }
  if (operation.action === "smooth") {
    if (mode !== "keep") fail(sourceName, `${field}.parameters.heightmap_mode`, "must be keep for smooth");
    if (!finiteNumber(parameters.radius) || parameters.radius <= 0 || parameters.radius > 100) fail(sourceName, `${field}.parameters.radius`, "must be greater than 0 and at most 100");
    if (!finiteNumber(parameters.power) || parameters.power <= 0 || parameters.power > 1) fail(sourceName, `${field}.parameters.power`, "must be greater than 0 and at most 1");
    if (!positiveInteger(parameters.iterations) || parameters.iterations > 20) fail(sourceName, `${field}.parameters.iterations`, "must be between 1 and 20");
  }
}

function validateBiomeOperation(operation, field, sourceName, operationsById) {
  if (operation.target.subtype !== "biome_region") fail(sourceName, `${field}.target.subtype`, "must be biome_region");
  const parameters = requireRecord(operation.parameters, `${field}.parameters`, sourceName);
  requireEnum(parameters.derived_data_expectation, DERIVED_POLICIES, `${field}.parameters.derived_data_expectation`, sourceName);
  if (operation.action === "paint_biome") {
    if (!Number.isInteger(parameters.biome_id) || parameters.biome_id < 0) fail(sourceName, `${field}.parameters.biome_id`, "must be a non-negative integer");
    requireString(parameters.biome_name, `${field}.parameters.biome_name`, sourceName);
    if (parameters.derived_data_expectation !== "edited") fail(sourceName, `${field}.parameters.derived_data_expectation`, "must be edited for paint_biome");
    if (parameters.relief_icons !== "regenerate") fail(sourceName, `${field}.parameters.relief_icons`, "must be regenerate for paint_biome");
  } else {
    if (parameters.derived_data_expectation !== "edited") fail(sourceName, `${field}.parameters.derived_data_expectation`, "must be edited for regenerate_relief_icons");
    const reference = parameters.biome_operation_id;
    const redrawExisting = parameters.scope === "existing_biomes";
    const referencedOperation = operationsById.get(reference);
    if (!redrawExisting && (!referencedOperation || referencedOperation.family !== "biome" || referencedOperation.action !== "paint_biome")) {
      fail(sourceName, `${field}.parameters`, "must reference a plan operation with biome_operation_id or use scope: existing_biomes");
    }
  }
}

function validatePlaceOperation(operation, field, sourceName) {
  if (operation.action !== "rename_place" || operation.target.selector !== "burg_id" || operation.target.subtype !== "place") {
    fail(sourceName, field, "rename_place must target a place with burg_id");
  }
  const parameters = requireRecord(operation.parameters, `${field}.parameters`, sourceName);
  requireString(parameters.name, `${field}.parameters.name`, sourceName);
}

function validateLabelOperation(operation, field, sourceName) {
  if (!new Set(["native_label", "added_label", "custom_label"]).has(operation.target.subtype)) {
    fail(sourceName, `${field}.target.subtype`, "must identify a native, added, or custom label");
  }
  const parameters = requireRecord(operation.parameters, `${field}.parameters`, sourceName);
  if (operation.action === "move_label") {
    if (!finiteNumber(parameters.x) || !finiteNumber(parameters.y)) fail(sourceName, `${field}.parameters`, "must include finite x and y coordinates");
  } else if (operation.action === "update_label_text") {
    requireString(parameters.text, `${field}.parameters.text`, sourceName);
  } else if (!isRecord(parameters.style) || Object.keys(parameters.style).length === 0) {
    fail(sourceName, `${field}.parameters.style`, "must be a non-empty object");
  }
}

function validateOperation(operation, index, sourceName, operationsById) {
  const field = `operations[${index}]`;
  requireRecord(operation, field, sourceName);
  requireString(operation.id, `${field}.id`, sourceName);
  requireEnum(operation.family, FAMILIES, `${field}.family`, sourceName);
  requireEnum(operation.action, ACTIONS[operation.family], `${field}.action`, sourceName);
  validateTarget(operation.target, `${field}.target`, sourceName);
  const parameters = requireRecord(operation.parameters, `${field}.parameters`, sourceName);
  requireEnum(parameters.derived_data_expectation, DERIVED_POLICIES, `${field}.parameters.derived_data_expectation`, sourceName);
  validateStringArray(parameters.expected_affected_domains, `${field}.parameters.expected_affected_domains`, sourceName, {allowEmpty: false});
  if (!Array.isArray(operation.preserve)) fail(sourceName, `${field}.preserve`, "must be a string array");
  validateStringArray(operation.preserve, `${field}.preserve`, sourceName);
  requireEnum(operation.risk, RISKS, `${field}.risk`, sourceName);

  if (operation.family === "terrain") validateTerrainOperation(operation, field, sourceName);
  if (operation.family === "biome") validateBiomeOperation(operation, field, sourceName, operationsById);
  if (operation.family === "place") validatePlaceOperation(operation, field, sourceName);
  if (operation.family === "label") validateLabelOperation(operation, field, sourceName);
}

export function validateEditPlan(value, sourceName = "edit-plan") {
  requireRecord(value, "edit-plan", sourceName);
  if (value.schema_version !== SCHEMA_VERSION) fail(sourceName, "schema_version", `must be ${SCHEMA_VERSION}`);
  requireString(value.plan_id, "plan_id", sourceName);
  validateDateTime(value.requested_at, "requested_at", sourceName);
  const request = requireRecord(value.request, "request", sourceName);
  requireString(request.user_text, "request.user_text", sourceName);
  if (request.agent_inferences !== undefined) validateStringArray(request.agent_inferences, "request.agent_inferences", sourceName);

  const source = requireRecord(value.source, "source", sourceName);
  requireString(source.map, "source.map", sourceName);
  if (path.extname(source.map).toLowerCase() !== ".map") fail(sourceName, "source.map", "must use the .map extension");
  if (source.svg !== undefined) requireString(source.svg, "source.svg", sourceName);
  if (source.svg !== undefined && path.extname(source.svg).toLowerCase() !== ".svg") fail(sourceName, "source.svg", "must use the .svg extension");
  if (source.generation_record !== undefined) requireString(source.generation_record, "source.generation_record", sourceName);
  if (source.generation_record !== undefined && path.extname(source.generation_record).toLowerCase() !== ".json") {
    fail(sourceName, "source.generation_record", "must use the .json extension");
  }
  requireEnum(source.svg_policy, SVG_POLICIES, "source.svg_policy", sourceName);
  requireEnum(value.mode, MODES, "mode", sourceName);
  if (value.mode === "country-reference" && !nonEmptyString(source.generation_record)) {
    fail(sourceName, "source.generation_record", "is required in country-reference mode");
  }
  if (!Array.isArray(value.operations) || value.operations.length === 0) fail(sourceName, "operations", "must be a non-empty array");

  const operationIds = new Set();
  const operationsById = new Map();
  for (const [index, operation] of value.operations.entries()) {
    if (isRecord(operation) && nonEmptyString(operation.id)) {
      if (operationIds.has(operation.id)) fail(sourceName, `operations[${index}].id`, "must be unique");
      operationIds.add(operation.id);
      operationsById.set(operation.id, operation);
    }
  }
  value.operations.forEach((operation, index) => validateOperation(operation, index, sourceName, operationsById));
  if (value.mode === "country-reference") {
    value.operations.forEach((operation, index) => {
      if (operation.family !== "terrain") return;
      for (const required of ["macro_outline", "major_island_layout"]) {
        if (!operation.preserve.includes(required)) fail(sourceName, `operations[${index}].preserve`, `must include ${required} in country-reference terrain plans`);
      }
    });
  }

  const confirmation = requireRecord(value.confirmation, "confirmation", sourceName);
  requireBoolean(confirmation.required, "confirmation.required", sourceName);
  requireEnum(confirmation.status, PLAN_STATUSES, "confirmation.status", sourceName);
  const requiresApproval = value.operations.some(operation => operation.risk === "high" || operation.family === "terrain");
  if (requiresApproval && confirmation.required !== true) fail(sourceName, "confirmation.required", "must be true for terrain or high-risk operations");
  if (confirmation.status === "approved") {
    if (confirmation.required) {
      validateDateTime(confirmation.user_acknowledged_at, "confirmation.user_acknowledged_at", sourceName);
      requireString(confirmation.user_confirmation_text, "confirmation.user_confirmation_text", sourceName);
    } else {
      if (confirmation.user_acknowledged_at !== undefined && confirmation.user_acknowledged_at !== null) {
        fail(sourceName, "confirmation.user_acknowledged_at", "must be null or omitted when confirmation is not required");
      }
      if (confirmation.user_confirmation_text !== undefined && confirmation.user_confirmation_text !== null) {
        fail(sourceName, "confirmation.user_confirmation_text", "must be null or omitted when confirmation is not required");
      }
    }
    requireString(confirmation.plan_hash, "confirmation.plan_hash", sourceName);
    if (!/^sha256:[0-9a-f]{64}$/i.test(confirmation.plan_hash)) fail(sourceName, "confirmation.plan_hash", "must use sha256:<64 hex characters>");
  } else {
    if (confirmation.user_acknowledged_at !== undefined && confirmation.user_acknowledged_at !== null) {
      fail(sourceName, "confirmation.user_acknowledged_at", "must be null or omitted until the plan is approved");
    }
    if (confirmation.user_confirmation_text !== undefined && confirmation.user_confirmation_text !== null) {
      fail(sourceName, "confirmation.user_confirmation_text", "must be null or omitted until the plan is approved");
    }
    if (confirmation.plan_hash !== undefined && confirmation.plan_hash !== null && !/^sha256:[0-9a-f]{64}$/i.test(confirmation.plan_hash)) {
      fail(sourceName, "confirmation.plan_hash", "must be null, omitted, or use sha256:<64 hex characters>");
    }
  }

  const outputs = requireRecord(value.outputs, "outputs", sourceName);
  for (const key of ["staging_directory", "final_directory", "review_directory", "failed_directory"]) {
    requireString(outputs[key], `outputs.${key}`, sourceName);
    const expectedLeaf = key.replace("_directory", "");
    if (path.win32.basename(outputs[key]).toLowerCase() !== expectedLeaf) {
      fail(sourceName, `outputs.${key}`, `must end with a ${expectedLeaf} directory`);
    }
  }
  for (const key of ["map", "png", "svg_en", "svg_zh"]) validateOutputFilename(outputs[key], `outputs.${key}`, sourceName);
  for (const [key, extension] of [["map", ".map"], ["png", ".png"], ["svg_en", ".svg"], ["svg_zh", ".svg"]]) {
    if (path.extname(outputs[key]).toLowerCase() !== extension) fail(sourceName, `outputs.${key}`, `must use the ${extension} extension`);
  }
  if (new Set([outputs.map, outputs.png, outputs.svg_en, outputs.svg_zh].map(filename => filename.toLowerCase())).size !== 4) {
    fail(sourceName, "outputs", "artifact filenames must be unique");
  }
  return value;
}

function formatLocation(error) {
  if (error?.mark) return `line ${error.mark.line + 1}, column ${error.mark.column + 1}`;
  return null;
}

function parseDocument(source, format, sourceName) {
  try {
    if (format === "json") return JSON.parse(source);
    return yaml.load(source);
  } catch (error) {
    const location = formatLocation(error);
    throw new Error(`${sourceName}: invalid ${format.toUpperCase()}${location ? ` at ${location}` : ""}: ${error.message}`);
  }
}

function formatFromPath(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  if (extension === ".json") return "json";
  if (extension === ".yaml" || extension === ".yml") return "yaml";
  return "auto";
}

export function parseEditPlanText(source, {format = "auto", sourceName = "edit-plan"} = {}) {
  if (typeof source !== "string") throw new TypeError("edit-plan source must be a string");
  if (!["auto", "json", "yaml"].includes(format)) throw new Error(`unsupported edit-plan format: ${format}`);
  source = source.replace(/^\uFEFF/, "");
  if (format !== "auto") return validateEditPlan(parseDocument(source, format, sourceName), sourceName);

  try {
    return validateEditPlan(JSON.parse(source), sourceName);
  } catch (jsonError) {
    try {
      return validateEditPlan(yaml.load(source), sourceName);
    } catch (yamlError) {
      throw new Error(`${sourceName}: could not parse as JSON or YAML; JSON: ${jsonError.message}; YAML: ${yamlError.message}`);
    }
  }
}

function normalizeScalar(value) {
  if (typeof value === "string") return value.normalize("NFC");
  if (typeof value === "number" && Object.is(value, -0)) return 0;
  return value;
}

export function canonicalize(value, ancestors = new WeakSet()) {
  if (value === null || typeof value !== "object") return normalizeScalar(value);
  if (ancestors.has(value)) throw new Error("edit-plan cannot contain cyclic YAML aliases");
  ancestors.add(value);
  if (Array.isArray(value)) {
    const result = value.map(item => canonicalize(item, ancestors));
    ancestors.delete(value);
    return result;
  }
  if (!isRecord(value)) throw new Error("edit-plan contains an unsupported object value");
  const result = Object.create(null);
  for (const key of Object.keys(value).sort()) {
    if (value[key] !== undefined) result[key.normalize("NFC")] = canonicalize(value[key], ancestors);
  }
  ancestors.delete(value);
  return result;
}

function canonicalPath(value) {
  const normalized = path.normalize(value).replaceAll("\\", "/");
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}

async function realPathAllowMissing(targetPath) {
  const absolute = path.resolve(targetPath);
  let cursor = absolute;
  const missing = [];
  while (true) {
    try {
      const real = await fs.realpath(cursor);
      return path.join(real, ...missing.reverse());
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      const parent = path.dirname(cursor);
      if (parent === cursor) throw error;
      missing.push(path.basename(cursor));
      cursor = parent;
    }
  }
}

function isSameOrInside(candidate, directory) {
  const relative = path.relative(directory, candidate);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

export async function resolvePlanPaths(plan, {baseDirectory = process.cwd()} = {}) {
  const sourceMap = await realPathAllowMissing(path.resolve(baseDirectory, plan.source.map));
  const sourceSvg = plan.source.svg ? await realPathAllowMissing(path.resolve(baseDirectory, plan.source.svg)) : null;
  const generationRecord = plan.source.generation_record
    ? await realPathAllowMissing(path.resolve(baseDirectory, plan.source.generation_record))
    : null;
  const directories = {};
  for (const key of ["staging_directory", "final_directory", "review_directory", "failed_directory"]) {
    directories[key] = await realPathAllowMissing(path.resolve(baseDirectory, plan.outputs[key]));
  }

  const directoryEntries = Object.entries(directories);
  for (let i = 0; i < directoryEntries.length; i++) {
    for (let j = i + 1; j < directoryEntries.length; j++) {
      const [leftName, leftPath] = directoryEntries[i];
      const [rightName, rightPath] = directoryEntries[j];
      if (isSameOrInside(leftPath, rightPath) || isSameOrInside(rightPath, leftPath)) {
        throw new Error(`edit-plan: outputs.${leftName} and outputs.${rightName} must be isolated directories`);
      }
    }
  }
  for (const [name, directory] of directoryEntries) {
    if (isSameOrInside(sourceMap, directory) || (sourceSvg && isSameOrInside(sourceSvg, directory)) || (generationRecord && isSameOrInside(generationRecord, directory))) {
      throw new Error(`edit-plan: source files must not be inside outputs.${name}`);
    }
  }

  let svgStatus = "missing";
  if (sourceSvg) {
    try {
      await fs.access(sourceSvg);
      svgStatus = "provided";
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  if (svgStatus === "missing" && plan.source.svg_policy === "reject_if_missing") {
    throw new Error("edit-plan: source.svg is required when source.svg_policy is reject_if_missing");
  }

  return {
    source: {map: sourceMap, svg: sourceSvg, svg_status: svgStatus, generation_record: generationRecord},
    outputs: directories,
    canonical: {
      source: {
        map: canonicalPath(sourceMap),
        svg: sourceSvg ? canonicalPath(sourceSvg) : null,
        generation_record: generationRecord ? canonicalPath(generationRecord) : null
      },
      outputs: Object.fromEntries(Object.entries(directories).map(([key, value]) => [key, canonicalPath(value)]))
    }
  };
}

export async function sha256File(filePath) {
  const data = await fs.readFile(filePath);
  return `sha256:${crypto.createHash("sha256").update(data).digest("hex")}`;
}

export async function computePlanHash(plan, {baseDirectory = process.cwd()} = {}) {
  validateEditPlan(plan);
  const paths = await resolvePlanPaths(plan, {baseDirectory});
  const mapHash = await sha256File(paths.source.map);
  const svgHash = paths.source.svg_status === "provided" ? await sha256File(paths.source.svg) : "reexport_required";
  const generationRecordHash = paths.source.generation_record ? await sha256File(paths.source.generation_record) : null;
  const fingerprint = {
    schema_version: plan.schema_version,
    plan_id: plan.plan_id,
    source: {
      ...plan.source,
      map: paths.canonical.source.map,
      map_hash: mapHash.toLowerCase(),
      svg: paths.canonical.source.svg,
      svg_hash: svgHash === "reexport_required" ? svgHash : svgHash.toLowerCase(),
      generation_record: paths.canonical.source.generation_record,
      generation_record_hash: generationRecordHash
    },
    mode: plan.mode,
    operations: plan.operations,
    outputs: {
      ...paths.canonical.outputs,
      map: plan.outputs.map,
      png: plan.outputs.png,
      svg_en: plan.outputs.svg_en,
      svg_zh: plan.outputs.svg_zh
    }
  };
  const canonicalJson = JSON.stringify(canonicalize(fingerprint));
  return {
    hash: `sha256:${crypto.createHash("sha256").update(canonicalJson, "utf8").digest("hex")}`,
    canonicalJson,
    sourceMapHash: mapHash.toLowerCase(),
    sourceSvgHash: svgHash === "reexport_required" ? svgHash : svgHash.toLowerCase(),
    generationRecordHash,
    resolvedPaths: paths
  };
}

export function assessExecutionReadiness(plan) {
  const blockers = [];
  for (const operation of plan.operations) {
    if (operation.family === "terrain" && operation.parameters.heightmap_mode === "risk") {
      blockers.push({
        operation_id: operation.id,
        code: "blocked_by_upstream_restore_conflict",
        message: "Risk is not executable on Azgaar v1.124 until an official fix passes real-page revalidation"
      });
    }
  }
  return {status: blockers.length ? "blocked" : "ready", blockers};
}

export async function verifyPlanApproval(plan, options = {}) {
  const fingerprint = await computePlanHash(plan, options);
  const approvedHash = plan.confirmation.plan_hash?.toLowerCase();
  const hashMatches = approvedHash === fingerprint.hash;
  return {
    status: plan.confirmation.status !== "approved" ? "not_approved" : hashMatches ? "approved" : "hash_mismatch",
    approved_hash: approvedHash ?? null,
    computed_hash: fingerprint.hash,
    hash_matches: hashMatches,
    source_map_hash: fingerprint.sourceMapHash,
    source_svg_hash: fingerprint.sourceSvgHash,
    generation_record_hash: fingerprint.generationRecordHash,
    readiness: assessExecutionReadiness(plan),
    canonical_plan: JSON.parse(fingerprint.canonicalJson),
    resolved_paths: fingerprint.resolvedPaths
  };
}

export async function readEditPlan(filePath, options = {}) {
  const source = await fs.readFile(filePath, "utf8");
  const plan = parseEditPlanText(source, {format: formatFromPath(filePath), sourceName: filePath});
  const baseDirectory = options.baseDirectory ?? path.dirname(path.resolve(filePath));
  return {plan, verification: await verifyPlanApproval(plan, {...options, baseDirectory})};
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
  if (!nonEmptyString(args.plan)) throw new Error("--plan is required");
  const result = await readEditPlan(args.plan);
  console.log(JSON.stringify(result, null, 2));
  if (args.prepare !== true && (result.verification.status !== "approved" || result.verification.readiness.status !== "ready")) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

export {SCHEMA_VERSION};
