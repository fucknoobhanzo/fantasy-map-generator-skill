#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import {isDeepStrictEqual} from "node:util";
import {fileURLToPath} from "node:url";
import {readEditPlan} from "./edit-plan-parser.mjs";

const PRESERVE_PATHS = {
  macro_outline: "map.macro_outline_hash",
  major_island_layout: "map.major_island_layout_hash",
  outside_edit_mask: "invariants.outside_edit_mask_height_hash",
  coastline: "map.coastline_signature"
};
const RELEASE_BASELINE = {
  tag: "v1.124",
  commit: "15853d2ab92aa1f3caf7ee65bfd6d9f90bdce18e",
  application_version: "1.125.0"
};

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function getPath(value, dottedPath) {
  return dottedPath.split(".").reduce((current, key) => current?.[key], value);
}

function hasValue(value) {
  if (typeof value === "string") return value !== "unavailable" && value.trim().length > 0;
  return value !== undefined && value !== null;
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function sameUniqueValues(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
  const leftSet = new Set(left);
  const rightSet = new Set(right);
  return leftSet.size === left.length && rightSet.size === right.length && left.every(value => rightSet.has(value));
}

function addCheck(collection, name, status, details = {}) {
  collection.push({name, status, ...details});
}

function compareRequired(checks, before, after, name, fieldPath) {
  const beforeValue = getPath(before, fieldPath);
  const afterValue = getPath(after, fieldPath);
  if (!hasValue(beforeValue) || !hasValue(afterValue)) {
    addCheck(checks, name, "failed", {field: fieldPath, reason: "required snapshot evidence is unavailable"});
  } else if (!isDeepStrictEqual(beforeValue, afterValue)) {
    addCheck(checks, name, "failed", {field: fieldPath, before: beforeValue, after: afterValue});
  } else {
    addCheck(checks, name, "pass", {field: fieldPath});
  }
}

function comparePreserveItems(checks, before, after, operation) {
  for (const item of operation.preserve) {
    const fieldPath = PRESERVE_PATHS[item] ?? `invariants.${item}`;
    compareRequired(checks, before, after, `${operation.id}:preserve:${item}`, fieldPath);
  }
}

function compareSnapshotMetadata(checks, before, after) {
  if (before.schema_version !== "0.3" || after.schema_version !== "0.3") {
    addCheck(checks, "snapshot:schema_version", "failed", {reason: "both snapshots must use schema_version 0.3"});
  } else {
    addCheck(checks, "snapshot:schema_version", "pass");
  }
  if (before.phase !== "before" || after.phase !== "after") {
    addCheck(checks, "snapshot:phase", "failed", {before: before.phase, after: after.phase});
  } else {
    addCheck(checks, "snapshot:phase", "pass");
  }
  for (const [field, expected] of Object.entries(RELEASE_BASELINE)) {
    compareRequired(checks, before, after, `release:${field}`, `release.${field}`);
    if (getPath(before, `release.${field}`) !== expected) {
      addCheck(checks, `release:${field}:baseline`, "failed", {expected, actual: getPath(before, `release.${field}`)});
    } else {
      addCheck(checks, `release:${field}:baseline`, "pass");
    }
  }
  for (const field of ["map.width", "map.height", "map.viewbox"]) compareRequired(checks, before, after, `snapshot:${field}`, field);

  const beforeSeed = getPath(before, "identity.seed");
  const afterSeed = getPath(after, "identity.seed");
  if (beforeSeed === "unavailable" || afterSeed === "unavailable") {
    const reasons = [before.identity?.seed_unavailable_reason, after.identity?.seed_unavailable_reason];
    addCheck(checks, "identity:seed", reasons.every(reason => typeof reason === "string" && reason.trim()) ? "unresolved" : "failed", {
      reason: reasons.every(Boolean) ? "seed is unavailable with recorded reasons" : "seed unavailable reason is missing"
    });
  } else if (!hasValue(beforeSeed) || !hasValue(afterSeed) || beforeSeed !== afterSeed) {
    addCheck(checks, "identity:seed", "failed", {before: beforeSeed, after: afterSeed});
  } else {
    addCheck(checks, "identity:seed", "pass", {value: beforeSeed});
  }
  for (const [phase, snapshot] of [["before", before], ["after", after]]) {
    const mapId = snapshot.identity?.map_id;
    if (!hasValue(mapId) && !(mapId === "unavailable" && isNonEmptyString(snapshot.identity?.map_id_unavailable_reason))) {
      addCheck(checks, `identity:${phase}_map_id`, "failed", {reason: "map_id or an unavailable reason is required"});
    } else {
      addCheck(checks, `identity:${phase}_map_id`, mapId === "unavailable" ? "unresolved" : "pass", {value: mapId});
    }
  }
}

function targetEvidence(snapshot, operationId) {
  return snapshot.targets?.[operationId];
}

function compareTargetResolution(checks, before, after, operation) {
  const beforeIds = targetEvidence(before, operation.id)?.matched_ids;
  const afterIds = targetEvidence(after, operation.id)?.matched_ids;
  if (!Array.isArray(beforeIds) || beforeIds.length === 0 || !Array.isArray(afterIds) || afterIds.length === 0) {
    addCheck(checks, `${operation.id}:resolved_target`, "failed", {reason: "before and after snapshots must include non-empty matched_ids"});
  } else if (new Set(beforeIds).size !== beforeIds.length || new Set(afterIds).size !== afterIds.length) {
    addCheck(checks, `${operation.id}:resolved_target`, "failed", {reason: "matched_ids must not contain duplicates"});
  } else if (!isDeepStrictEqual([...beforeIds].sort(), [...afterIds].sort())) {
    addCheck(checks, `${operation.id}:resolved_target`, "failed", {before: beforeIds, after: afterIds});
  } else {
    addCheck(checks, `${operation.id}:resolved_target`, "pass", {matched_ids: afterIds});
  }
  const selector = operation.target?.selector;
  const expectedIds = selector === "cell_ids"
    ? operation.target.value
    : ["burg_id", "native_label_id", "added_label_id", "custom_label_id"].includes(selector)
      ? [operation.target.value]
      : null;
  if (expectedIds) {
    const matchesPlan = sameUniqueValues(beforeIds, expectedIds) && sameUniqueValues(afterIds, expectedIds);
    addCheck(checks, `${operation.id}:approved_target`, matchesPlan ? "pass" : "failed", {
      expected: expectedIds,
      before: beforeIds,
      after: afterIds,
      reason: matchesPlan ? undefined : "snapshot targets do not match the approved stable selector"
    });
  } else if (selector === "bbox_percent") {
    const withinApprovedRange = [beforeIds, afterIds].every(ids => Array.isArray(ids)
      && ids.length >= operation.target.min_cells
      && ids.length <= operation.target.max_cells);
    addCheck(checks, `${operation.id}:approved_target`, withinApprovedRange ? "pass" : "failed", {
      before: beforeIds,
      after: afterIds,
      reason: withinApprovedRange ? undefined : "bounding-box target count is outside the approved range"
    });
  } else {
    addCheck(checks, `${operation.id}:approved_target`, "failed", {reason: "the approved selector is missing or unsupported"});
  }
  if (["terrain_region", "biome_region"].includes(operation.target?.subtype)) {
    for (const [phase, snapshot, ids] of [["before", before, beforeIds], ["after", after, afterIds]]) {
      const cellIds = targetEvidence(snapshot, operation.id)?.cells?.map(cell => cell.id);
      if (!Array.isArray(ids) || !Array.isArray(cellIds) || new Set(cellIds).size !== cellIds.length || !isDeepStrictEqual([...cellIds].sort(), [...ids].sort())) {
        addCheck(checks, `${operation.id}:${phase}_target_cells`, "failed", {reason: "target cell evidence must match resolved IDs"});
      } else {
        addCheck(checks, `${operation.id}:${phase}_target_cells`, "pass");
      }
    }
  }
}

function compareTerrainEffect(checks, before, after, operation) {
  const beforeEvidence = targetEvidence(before, operation.id);
  const afterEvidence = targetEvidence(after, operation.id);
  if (!isRecord(beforeEvidence) || !isRecord(afterEvidence)) {
    addCheck(checks, `${operation.id}:target_height`, "failed", {reason: "before and after target height evidence is required"});
    return;
  }
  if (!hasValue(beforeEvidence.height_hash) || !hasValue(afterEvidence.height_hash)) {
    addCheck(checks, `${operation.id}:target_height`, "failed", {reason: "before and after height_hash values are required"});
  } else if (beforeEvidence.height_hash === afterEvidence.height_hash) {
    addCheck(checks, `${operation.id}:target_height`, "unresolved", {reason: "target height hash did not change"});
  } else {
    addCheck(checks, `${operation.id}:target_height`, "pass", {before: beforeEvidence.height_hash, after: afterEvidence.height_hash});
  }
  if (!Number.isInteger(afterEvidence.changed_cells) || afterEvidence.changed_cells < 0) {
    addCheck(checks, `${operation.id}:target_effect`, "failed", {reason: "changed_cells must be a non-negative integer"});
  } else if (afterEvidence.changed_cells === 0) {
    addCheck(checks, `${operation.id}:target_effect`, "unresolved", {reason: "the edit was a no-op"});
  } else {
    addCheck(checks, `${operation.id}:target_effect`, "pass", {changed_cells: afterEvidence.changed_cells});
  }
  if (!Array.isArray(afterEvidence.cells) || afterEvidence.cells.length === 0 || afterEvidence.cells.some(cell => !Number.isFinite(cell.height))) {
    addCheck(checks, `${operation.id}:target_height_cells`, "failed", {reason: "after target cells must include finite heights"});
  } else {
    addCheck(checks, `${operation.id}:target_height_cells`, "pass");
  }
  const beforeCells = Array.isArray(beforeEvidence.cells) ? new Map(beforeEvidence.cells.map(cell => [cell.id, cell])) : new Map();
  const afterCells = Array.isArray(afterEvidence.cells) ? new Map(afterEvidence.cells.map(cell => [cell.id, cell])) : new Map();
  const targetIds = Array.isArray(afterEvidence.matched_ids) ? afterEvidence.matched_ids : [];
  const completeHeights = targetIds.length > 0 && targetIds.every(id => Number.isFinite(beforeCells.get(id)?.height) && Number.isFinite(afterCells.get(id)?.height));
  const measuredChangedCells = completeHeights
    ? targetIds.filter(id => beforeCells.get(id).height !== afterCells.get(id).height).length
    : null;
  if (!completeHeights) {
    addCheck(checks, `${operation.id}:approved_height_result`, "failed", {reason: "before and after heights are required for every approved target cell"});
  } else if (measuredChangedCells === 0) {
    addCheck(checks, `${operation.id}:approved_height_result`, "unresolved", {reason: "the approved height operation was a no-op"});
  } else if (operation.action === "adjust_height") {
    const mismatches = targetIds.flatMap(id => {
      const actualDelta = afterCells.get(id).height - beforeCells.get(id).height;
      return actualDelta === operation.parameters.delta ? [] : [{id, expected_delta: operation.parameters.delta, actual_delta: actualDelta}];
    });
    addCheck(checks, `${operation.id}:approved_height_result`, mismatches.length ? "failed" : "pass", {mismatches});
  } else if (operation.action === "flatten") {
    const mismatches = targetIds.flatMap(id => afterCells.get(id).height === operation.parameters.anchor_height
      ? []
      : [{id, expected_height: operation.parameters.anchor_height, actual_height: afterCells.get(id).height}]);
    if (!targetIds.includes(operation.parameters.anchor_cell)) {
      mismatches.push({id: operation.parameters.anchor_cell, reason: "anchor cell is outside the resolved target"});
    }
    addCheck(checks, `${operation.id}:approved_height_result`, mismatches.length ? "failed" : "pass", {mismatches});
  }
  if (completeHeights && Number.isInteger(afterEvidence.changed_cells)) {
    addCheck(checks, `${operation.id}:changed_cell_count`, measuredChangedCells === afterEvidence.changed_cells ? "pass" : "failed", {
      reported: afterEvidence.changed_cells,
      measured: measuredChangedCells
    });
  }
  if (operation.action === "smooth") {
    if (!Number.isFinite(afterEvidence.roughness_before) || !Number.isFinite(afterEvidence.roughness_after)) {
      addCheck(checks, `${operation.id}:roughness`, "failed", {reason: "smooth requires before and after roughness"});
    } else if (afterEvidence.roughness_after >= afterEvidence.roughness_before) {
      addCheck(checks, `${operation.id}:roughness`, "unresolved", {before: afterEvidence.roughness_before, after: afterEvidence.roughness_after});
    } else {
      addCheck(checks, `${operation.id}:roughness`, "pass", {before: afterEvidence.roughness_before, after: afterEvidence.roughness_after});
    }
  }
}

function compareKeep(checks, before, after, operation) {
  compareRequired(checks, before, after, `${operation.id}:land_count`, "map.land_count");
  compareRequired(checks, before, after, `${operation.id}:coastline_signature`, "map.coastline_signature");
  compareRequired(checks, before, after, `${operation.id}:outside_edit_mask_height_hash`, "invariants.outside_edit_mask_height_hash");
  const evidence = targetEvidence(after, operation.id);
  if (!isRecord(evidence)) {
    addCheck(checks, `${operation.id}:land_filter`, "failed", {reason: "after snapshot target evidence is missing"});
    return;
  }
  if (!Array.isArray(evidence.cells) || evidence.cells.length === 0 || evidence.cells.some(cell => cell.land !== true || !Number.isFinite(cell.height) || cell.height < 20)) {
    addCheck(checks, `${operation.id}:land_filter`, "failed", {reason: "Keep targets must remain land cells"});
  } else {
    addCheck(checks, `${operation.id}:land_filter`, "pass");
  }
}

function compareErase(checks, after, operation) {
  const evidence = after.execution_evidence?.[operation.id];
  if (!isRecord(evidence)) {
    addCheck(checks, `${operation.id}:execution_evidence`, "failed", {
      reason: "Erase requires filter, allowErosion, finalize, reload, export, and rollback evidence"
    });
    return;
  }

  const filterValid = isNonEmptyString(evidence.filter)
    || (isRecord(evidence.filter) && Object.keys(evidence.filter).length > 0);
  addCheck(checks, `${operation.id}:filter_evidence`, filterValid ? "pass" : "failed", {
    reason: filterValid ? undefined : "the page filter selected for Erase must be recorded"
  });

  const erosionValid = typeof evidence.allow_erosion === "boolean"
    && evidence.allow_erosion_captured_before_finalize === true
    && evidence.allow_erosion === operation.parameters.allow_erosion;
  addCheck(checks, `${operation.id}:allow_erosion_evidence`, erosionValid ? "pass" : "failed", {
    expected: operation.parameters.allow_erosion,
    actual: evidence.allow_erosion,
    captured_before_finalize: evidence.allow_erosion_captured_before_finalize === true,
    reason: erosionValid ? undefined : "allowErosion must be captured immediately before finalization and match the plan"
  });

  const finalizeValid = isRecord(evidence.finalize) && evidence.finalize.status === "pass";
  const reloadValid = isRecord(evidence.reload) && evidence.reload.status === "pass";
  const exportsValid = isRecord(evidence.exports)
    && evidence.exports.status === "pass"
    && isRecord(evidence.exports.artifacts)
    && ["map", "png", "svg_en", "svg_zh"].every(name => evidence.exports.artifacts[name] === "pass");
  const dataRollbackValid = isRecord(evidence.rollback) && evidence.rollback.data_status === "pass";
  addCheck(checks, `${operation.id}:finalize`, finalizeValid ? "pass" : "failed", {
    reason: finalizeValid ? undefined : "Erase finalization evidence is missing or not passing"
  });
  addCheck(checks, `${operation.id}:reload`, reloadValid ? "pass" : "failed", {
    reason: reloadValid ? undefined : "Erase output must be reloaded successfully in the same Release"
  });
  addCheck(checks, `${operation.id}:exports`, exportsValid ? "pass" : "failed", {
    reason: exportsValid ? undefined : "Erase requires passing .map, PNG, English SVG, and Chinese SVG export checks"
  });
  addCheck(checks, `${operation.id}:rollback_data`, dataRollbackValid ? "pass" : "failed", {
    reason: dataRollbackValid ? undefined : "Erase requires a successful source-data rollback check"
  });
  const visualRollback = evidence.rollback?.visual_status;
  const visualStatus = visualRollback === "pass" ? "pass" : ["partial", "unavailable"].includes(visualRollback) ? "unresolved" : "failed";
  addCheck(checks, `${operation.id}:rollback_visual`, visualStatus, {
    reason: visualStatus === "pass" ? undefined : "full visual rollback is required for a passing Erase record",
    actual: visualRollback ?? "missing"
  });

  const report = after.regeneration_reports?.[operation.id];
  if (!isRecord(report) || report.status !== "pass") {
    addCheck(checks, `${operation.id}:regeneration`, "failed", {reason: "Erase requires a passing regeneration report"});
  } else {
    const changedDomains = Array.isArray(report.changed_domains) ? report.changed_domains : [];
    const expectedDomains = operation.parameters?.expected_affected_domains ?? [];
    const missingDomains = expectedDomains.filter(domain => !changedDomains.includes(domain));
    addCheck(checks, `${operation.id}:regeneration`, missingDomains.length ? "failed" : "pass", {
      changed_domains: changedDomains,
      missing_expected_domains: missingDomains,
      reason: missingDomains.length ? "Erase regeneration report omits approved affected domains" : undefined
    });
  }
  const integrity = after.reference_integrity;
  if (!isRecord(integrity) || integrity.status !== "pass") {
    addCheck(checks, `${operation.id}:reference_integrity`, "failed", {reason: "Erase requires passing reference-integrity checks"});
  } else {
    addCheck(checks, `${operation.id}:reference_integrity`, "pass");
  }
  const burgIntegrity = checkBurgIntegrity(after);
  addCheck(checks, `${operation.id}:burg_reference_integrity`, burgIntegrity.status, {failures: burgIntegrity.failures});
}

export function checkBurgIntegrity(snapshot) {
  const burgs = snapshot.places?.active_burgs;
  const refs = snapshot.places?.cell_burg_refs;
  if (!Array.isArray(burgs) || (!Array.isArray(refs) && !isRecord(refs))) {
    return {status: "failed", failures: ["places.active_burgs and places.cell_burg_refs are required"]};
  }
  const occupied = new Map();
  const seenIds = new Set();
  const failures = [];
  for (const burg of burgs) {
    if (!isRecord(burg) || !Number.isInteger(burg.id) || !Number.isInteger(burg.cell)) {
      failures.push("active burg entries must include integer id and cell");
      continue;
    }
    if (seenIds.has(burg.id)) failures.push(`active burg ID ${burg.id} is duplicated`);
    else seenIds.add(burg.id);
    if (occupied.has(burg.cell)) failures.push(`burgs ${occupied.get(burg.cell)} and ${burg.id} share cell ${burg.cell}`);
    else occupied.set(burg.cell, burg.id);
    const reverse = Array.isArray(refs) ? refs[burg.cell] : refs[String(burg.cell)];
    if (reverse !== burg.id) failures.push(`burg ${burg.id} cell ${burg.cell} reverses to ${String(reverse)}`);
  }
  const activeIds = new Set(burgs.filter(isRecord).map(burg => burg.id));
  const referenceEntries = Array.isArray(refs) ? refs.entries() : Object.entries(refs);
  for (const [cellKey, burgId] of referenceEntries) {
    if (burgId === 0 || burgId === null || burgId === undefined) continue;
    const cell = Number(cellKey);
    if (!activeIds.has(burgId)) failures.push(`cell ${cellKey} references inactive burg ${burgId}`);
    else if (occupied.get(cell) !== burgId) failures.push(`cell ${cellKey} references burg ${burgId} whose active cell differs`);
  }
  return {status: failures.length ? "failed" : "pass", failures};
}

function compareRisk(checks, after, operation) {
  const integrity = checkBurgIntegrity(after);
  addCheck(checks, `${operation.id}:burg_reference_integrity`, integrity.status, {failures: integrity.failures});
  const mapping = after.entity_mappings?.[operation.id];
  if (integrity.status === "pass" && (!isRecord(mapping) || mapping.complete !== true)) {
    addCheck(checks, `${operation.id}:entity_mapping`, "unresolved", {reason: "old-to-new entity mapping is incomplete"});
  }
  addCheck(checks, `${operation.id}:risk_execution_gate`, "failed", {
    reason: "Risk is blocked by the upstream restore conflict on the locked Azgaar Release"
  });
}

function compareBiome(checks, before, after, operation) {
  const evidence = targetEvidence(after, operation.id);
  if (operation.action === "paint_biome") {
    compareRequired(checks, before, after, `${operation.id}:outside_biome`, "invariants.outside_biome_hash");
    if (!isRecord(evidence) || !Array.isArray(evidence.cells) || evidence.cells.length === 0) {
      addCheck(checks, `${operation.id}:target_biome`, "failed", {reason: "after snapshot biome target evidence is missing"});
      return;
    }
    const invalid = evidence.cells.filter(cell => cell.land !== true || cell.biome_id !== operation.parameters.biome_id);
    addCheck(checks, `${operation.id}:target_biome`, invalid.length ? "failed" : "pass", {
      reason: invalid.length ? "target cells are water or do not use the approved biome" : undefined,
      invalid_cell_ids: invalid.map(cell => cell.id)
    });
    if (!Number.isInteger(evidence.changed_cells) || evidence.changed_cells < 0) {
      addCheck(checks, `${operation.id}:target_effect`, "failed", {reason: "changed_cells must be a non-negative integer"});
    } else if (evidence.changed_cells === 0) {
      addCheck(checks, `${operation.id}:target_effect`, "unresolved", {reason: "the biome edit was a no-op"});
    } else {
      addCheck(checks, `${operation.id}:target_effect`, "pass", {changed_cells: evidence.changed_cells});
    }
  } else {
    compareRequired(checks, before, after, `${operation.id}:biome_hash`, "invariants.biome_hash");
  }

  const icons = after.svg?.relief_icons;
  if (!isRecord(icons)) {
    addCheck(checks, `${operation.id}:relief_icons`, "failed", {reason: "Relief Icon summary is missing"});
  } else if ((icons.water_count ?? 0) !== 0 || (icons.river_count ?? 0) !== 0) {
    addCheck(checks, `${operation.id}:relief_icons`, "failed", {reason: "Relief Icons must not be placed on water or river cells"});
  } else {
    addCheck(checks, `${operation.id}:relief_icons`, "pass", {families: icons.families ?? {}});
  }
}

function comparePlaceOrLabel(checks, after, operation) {
  const evidence = targetEvidence(after, operation.id);
  if (!isRecord(evidence)) {
    addCheck(checks, `${operation.id}:target_effect`, "failed", {reason: "after snapshot target evidence is missing"});
    return;
  }
  let expectedMatches = true;
  let expected;
  let actual;
  if (operation.action === "rename_place") {
    expected = operation.parameters.name;
    actual = evidence.name;
    expectedMatches = actual === expected;
  } else if (operation.action === "update_label_text") {
    expected = operation.parameters.text;
    actual = evidence.text;
    expectedMatches = actual === expected;
  } else if (operation.action === "move_label") {
    expected = {x: operation.parameters.x, y: operation.parameters.y};
    actual = {x: evidence.x, y: evidence.y};
    expectedMatches = Number.isFinite(actual.x) && Number.isFinite(actual.y)
      && actual.x === expected.x && actual.y === expected.y;
  } else if (operation.action === "update_label_style") {
    expected = operation.parameters.style;
    actual = evidence.style;
    expectedMatches = isRecord(actual) && Object.entries(expected).every(([key, value]) => isDeepStrictEqual(actual[key], value));
  }

  if (!expectedMatches) {
    addCheck(checks, `${operation.id}:approved_result`, "failed", {expected, actual});
  } else if (evidence.changed === false || evidence.changed_cells === 0) {
    addCheck(checks, `${operation.id}:target_effect`, "unresolved", {reason: "the edit was a no-op"});
  } else {
    addCheck(checks, `${operation.id}:target_effect`, "pass");
  }
}

function compareSvgEvidence(checks, before, after, {allowGroupChanges = false} = {}) {
  const beforeGroups = before.svg?.groups;
  const afterGroups = after.svg?.groups;
  if (!Array.isArray(beforeGroups) || !Array.isArray(afterGroups) || !beforeGroups.includes("labels") || !afterGroups.includes("labels")) {
    addCheck(checks, "svg:native_groups", "failed", {reason: "before and after snapshots must retain the labels group"});
  } else {
    const missing = allowGroupChanges ? [] : beforeGroups.filter(group => group !== "customLabels" && !afterGroups.includes(group));
    addCheck(checks, "svg:native_groups", missing.length ? "failed" : "pass", {missing});
  }
  if (Array.isArray(after.svg?.required_groups)) {
    const groups = new Set(after.svg?.groups ?? []);
    const missing = after.svg.required_groups.filter(group => !groups.has(group));
    addCheck(checks, "svg:required_groups", missing.length ? "failed" : "pass", {missing});
  } else {
    addCheck(checks, "svg:required_groups", "failed", {reason: "after snapshot must declare required SVG groups"});
  }
  const locales = after.svg?.locale_geometry_hashes;
  const requiredLocales = ["en-US", "zh-CN"];
  const missingLocales = requiredLocales.filter(locale => !isNonEmptyString(locales?.[locale]));
  if (missingLocales.length) {
    addCheck(checks, "svg:bilingual_geometry", "failed", {
      reason: "both en-US and zh-CN geometry hashes are required",
      missing_locales: missingLocales
    });
  } else {
    const hashes = requiredLocales.map(locale => locales[locale]);
    addCheck(checks, "svg:bilingual_geometry", new Set(hashes).size === 1 ? "pass" : "failed", {hashes: locales});
  }
}

export function compareMapSnapshots(before, after, plan) {
  if (!isRecord(before) || !isRecord(after)) throw new TypeError("before and after snapshots must be objects");
  if (!isRecord(plan) || !Array.isArray(plan.operations)) throw new TypeError("plan must include operations");
  const checks = [];
  compareSnapshotMetadata(checks, before, after);
  for (const operation of plan.operations) {
    compareTargetResolution(checks, before, after, operation);
    comparePreserveItems(checks, before, after, operation);
    if (operation.family === "terrain") {
      compareTerrainEffect(checks, before, after, operation);
      const mode = operation.parameters.heightmap_mode;
      if (mode === "keep") compareKeep(checks, before, after, operation);
      if (mode === "erase") compareErase(checks, after, operation);
      if (mode === "risk") compareRisk(checks, after, operation);
    } else if (operation.family === "biome") {
      compareBiome(checks, before, after, operation);
    } else {
      comparePlaceOrLabel(checks, after, operation);
    }
    if (operation.parameters?.derived_data_expectation === "manual_review") {
      addCheck(checks, `${operation.id}:derived_data`, "unresolved", {reason: "the plan requires manual review"});
    }
  }
  const eraseAllowsSvgGroupChanges = plan.operations.length > 0 && plan.operations.every(operation =>
    operation.family === "terrain" && operation.parameters?.heightmap_mode === "erase"
  );
  compareSvgEvidence(checks, before, after, {allowGroupChanges: eraseAllowsSvgGroupChanges});
  const failures = checks.filter(check => check.status === "failed");
  const unresolved = checks.filter(check => check.status === "unresolved");
  return {
    schema_version: "0.3",
    plan_id: plan.plan_id,
    status: failures.length ? "failed" : unresolved.length ? "unresolved" : "pass",
    checks,
    failures,
    unresolved,
    warnings: []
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
  if (![args.before, args.after, args.plan].every(value => typeof value === "string")) {
    throw new Error("--before, --after, and --plan are required");
  }
  const [{plan, verification}, beforeText, afterText] = await Promise.all([
    readEditPlan(args.plan),
    fs.readFile(args.before, "utf8"),
    fs.readFile(args.after, "utf8")
  ]);
  if (verification.status !== "approved") throw new Error(`edit-plan confirmation is ${verification.status}`);
  const comparison = compareMapSnapshots(JSON.parse(beforeText), JSON.parse(afterText), plan);
  const output = `${JSON.stringify(comparison, null, 2)}\n`;
  if (typeof args.output === "string") await fs.writeFile(args.output, output, {encoding: "utf8", flag: "wx"});
  else process.stdout.write(output);
  if (comparison.status !== "pass") process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
