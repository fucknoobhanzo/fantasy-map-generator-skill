import fs from "node:fs/promises";
import path from "node:path";
import * as yaml from "js-yaml";

const allowedModes = new Set(["original", "country-reference"]);

function formatLocation(error) {
  if (error?.mark) return `line ${error.mark.line + 1}, column ${error.mark.column + 1}`;
  if (error?.linePos?.[0]) return `line ${error.linePos[0].line}, column ${error.linePos[0].col}`;
  return null;
}

function parseDocument(source, format, sourceName) {
  try {
    if (format === "json") return JSON.parse(source);
    return yaml.load(source);
  } catch (error) {
    const location = formatLocation(error);
    const suffix = location ? ` at ${location}` : "";
    throw new Error(`${sourceName}: invalid ${format.toUpperCase()}${suffix}: ${error.message}`);
  }
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function stringArray(value) {
  return Array.isArray(value) && value.every(item => nonEmptyString(item));
}

function validateHttpUrl(value) {
  if (!nonEmptyString(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function validateReferenceGeometry(value, sourceName = "map-brief") {
  if (!isRecord(value)) throw new Error(`${sourceName}: country-reference mode requires reference_geometry`);
  if (value.format !== "geojson") throw new Error(`${sourceName}: reference_geometry.format must be geojson`);
  if (!nonEmptyString(value.path)) throw new Error(`${sourceName}: reference_geometry.path must be a non-empty string`);
  if (value.preservation !== "macro-outline") {
    throw new Error(`${sourceName}: reference_geometry.preservation must be macro-outline`);
  }
  if (value.major_islands !== undefined && !stringArray(value.major_islands)) {
    throw new Error(`${sourceName}: reference_geometry.major_islands must be a string array when provided`);
  }
  if (value.stylization !== undefined) {
    if (!isRecord(value.stylization)) throw new Error(`${sourceName}: reference_geometry.stylization must be an object`);
    if (value.stylization.coastline_jitter !== undefined) {
      const jitter = value.stylization.coastline_jitter;
      if (typeof jitter !== "number" || !Number.isFinite(jitter) || jitter < 0 || jitter > 0.08) {
        throw new Error(`${sourceName}: reference_geometry.stylization.coastline_jitter must be between 0 and 0.08`);
      }
    }
    if (value.stylization.internal_boundaries !== undefined && !["fictional", "none"].includes(value.stylization.internal_boundaries)) {
      throw new Error(`${sourceName}: reference_geometry.stylization.internal_boundaries must be fictional or none`);
    }
  }
}

export function validateCountryReference(value, sourceName = "map-brief") {
  if (!nonEmptyString(value.reference_country)) {
    throw new Error(`${sourceName}: country-reference mode requires reference_country`);
  }
  if (!isRecord(value.reference_summary)) {
    throw new Error(`${sourceName}: country-reference mode requires reference_summary`);
  }
  if (!stringArray(value.reference_summary.facts)) {
    throw new Error(`${sourceName}: reference_summary.facts must be a non-empty string array`);
  }
  if (!stringArray(value.reference_summary.inferences)) {
    throw new Error(`${sourceName}: reference_summary.inferences must be a non-empty string array`);
  }
  if (!Array.isArray(value.sources) || value.sources.length === 0) {
    throw new Error(`${sourceName}: country-reference mode requires at least one source`);
  }
  value.sources.forEach((source, index) => {
    const prefix = `${sourceName}: sources[${index}]`;
    if (!isRecord(source)) throw new Error(`${prefix} must be an object`);
    if (!validateHttpUrl(source.url)) throw new Error(`${prefix}.url must be an http(s) URL`);
    if (!nonEmptyString(source.title)) throw new Error(`${prefix}.title must be a non-empty string`);
    if (!nonEmptyString(source.accessed_at)) throw new Error(`${prefix}.accessed_at must be a non-empty string`);
    if (source.facts !== undefined && !stringArray(source.facts)) throw new Error(`${prefix}.facts must be a string array when provided`);
    if (source.notes !== undefined && !nonEmptyString(source.notes)) throw new Error(`${prefix}.notes must be a non-empty string when provided`);
  });
  if (value.risk_notice_shown !== true) {
    throw new Error(`${sourceName}: country-reference mode requires risk_notice_shown: true`);
  }
  if (value.user_acknowledged !== true) {
    throw new Error(`${sourceName}: country-reference mode requires user_acknowledged: true`);
  }
  if (!nonEmptyString(value.data_disclaimer)) {
    throw new Error(`${sourceName}: country-reference mode requires data_disclaimer`);
  }
  validateReferenceGeometry(value.reference_geometry, sourceName);
}

export function validateMapBrief(value, sourceName = "map-brief") {
  if (!isRecord(value)) throw new Error(`${sourceName}: map brief must be an object`);
  if (typeof value.title !== "string" || !value.title.trim()) {
    throw new Error(`${sourceName}: map brief title must be a non-empty string`);
  }
  if (typeof value.mode !== "string" || !allowedModes.has(value.mode)) {
    throw new Error(`${sourceName}: mode must be one of: ${[...allowedModes].join(", ")}`);
  }
  if (value.mode === "country-reference") validateCountryReference(value, sourceName);
  if (value.places !== undefined && !Array.isArray(value.places)) {
    throw new Error(`${sourceName}: places must be an array when provided`);
  }
  if (value.labels !== undefined && !isRecord(value.labels)) {
    throw new Error(`${sourceName}: labels must be an object when provided`);
  }
  return value;
}

function formatFromPath(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  if (extension === ".json") return "json";
  if (extension === ".yaml" || extension === ".yml") return "yaml";
  return "auto";
}

export function parseMapBriefText(source, {format = "auto", sourceName = "map-brief"} = {}) {
  if (typeof source !== "string") throw new TypeError("map brief source must be a string");
  if (!["auto", "json", "yaml"].includes(format)) throw new Error(`unsupported map brief format: ${format}`);
  source = source.replace(/^\uFEFF/, "");

  if (format === "auto") {
    try {
      return validateMapBrief(JSON.parse(source), sourceName);
    } catch (jsonError) {
      try {
        return validateMapBrief(yaml.load(source), sourceName);
      } catch (yamlError) {
        throw new Error(`${sourceName}: could not parse as JSON or YAML; JSON: ${jsonError.message}; YAML: ${yamlError.message}`);
      }
    }
  }

  return validateMapBrief(parseDocument(source, format, sourceName), sourceName);
}

export async function readMapBrief(filePath) {
  const source = await fs.readFile(filePath, "utf8");
  return parseMapBriefText(source, {format: formatFromPath(filePath), sourceName: filePath});
}

export {allowedModes};
