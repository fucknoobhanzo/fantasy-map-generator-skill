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

export function validateMapBrief(value, sourceName = "map-brief") {
  if (!isRecord(value)) throw new Error(`${sourceName}: map brief must be an object`);
  if (typeof value.title !== "string" || !value.title.trim()) {
    throw new Error(`${sourceName}: map brief title must be a non-empty string`);
  }
  if (typeof value.mode !== "string" || !allowedModes.has(value.mode)) {
    throw new Error(`${sourceName}: mode must be one of: ${[...allowedModes].join(", ")}`);
  }
  if (value.mode === "country-reference" && (typeof value.reference_country !== "string" || !value.reference_country.trim())) {
    throw new Error(`${sourceName}: country-reference mode requires reference_country`);
  }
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
