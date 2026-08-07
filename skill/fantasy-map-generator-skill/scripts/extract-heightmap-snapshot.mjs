#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";

const RELEASE = {
  tag: "v1.124",
  commit: "15853d2ab92aa1f3caf7ee65bfd6d9f90bdce18e",
  application_version: "1.125.0"
};
const GEOMETRY_TAGS = new Set(["svg", "g", "path", "polygon", "polyline", "rect", "circle", "ellipse", "line", "use", "text", "tspan", "textPath"]);
const GEOMETRY_ATTRIBUTES = new Set([
  "id", "width", "height", "viewBox", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry",
  "d", "points", "transform", "dx", "dy", "startOffset", "href", "xlink:href", "textLength", "lengthAdjust"
]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hashValue(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(value), "utf8").digest("hex")}`;
}

function parseIntegerList(value, field) {
  const values = String(value ?? "")
    .split(",")
    .filter(Boolean)
    .map(item => Number(item));
  if (!values.length || values.some(item => !Number.isInteger(item) || item < 0)) {
    throw new Error(`${field} must be a comma-separated list of non-negative integers`);
  }
  if (new Set(values).size !== values.length) throw new Error(`${field} must not contain duplicates`);
  return values;
}

function parseJson(value, field, sourceName) {
  try {
    return JSON.parse(value);
  } catch (error) {
    throw new Error(`${sourceName}: invalid ${field}: ${error.message}`);
  }
}

export function parseAzgaarMapText(source, sourceName = "map") {
  if (typeof source !== "string") throw new TypeError("map source must be a string");
  let normalized = source.replace(/^\uFEFF/, "");
  const svgMatch = normalized.match(/<svg[^>]*id=["']map["'][\s\S]*?<\/svg>/i);
  if (!svgMatch) throw new Error(`${sourceName}: embedded map SVG is missing`);
  if (svgMatch[0].includes("\r\n")) normalized = normalized.replace(svgMatch[0], svgMatch[0].replace(/\r\n/g, "\n"));
  const data = normalized.split("\r\n");
  if (data.length < 18) throw new Error(`${sourceName}: unsupported Azgaar map structure`);

  const header = data[0].split("|");
  const [applicationVersion, , , seed, widthText, heightText, mapIdText] = header;
  if (applicationVersion !== RELEASE.application_version) {
    throw new Error(`${sourceName}: expected application version ${RELEASE.application_version}, got ${applicationVersion || "missing"}`);
  }
  const width = Number(widthText);
  const height = Number(heightText);
  const mapId = Number(mapIdText);
  if (![width, height, mapId].every(Number.isFinite) || width <= 0 || height <= 0) {
    throw new Error(`${sourceName}: invalid map header dimensions or mapId`);
  }

  const grid = parseJson(data[6], "grid data", sourceName);
  if (!isRecord(grid) || !Array.isArray(grid.points)) throw new Error(`${sourceName}: grid.points must be an array`);
  const heights = data[7].split(",").map(Number);
  if (heights.length !== grid.points.length || heights.some(value => !Number.isInteger(value) || value < 0 || value > 100)) {
    throw new Error(`${sourceName}: grid height data does not match grid.points`);
  }
  const burgs = parseJson(data[15], "burg data", sourceName);
  const burgRefs = data[17].split(",").map(Number);
  if (!Array.isArray(burgs) || burgRefs.some(value => !Number.isInteger(value) || value < 0)) {
    throw new Error(`${sourceName}: invalid burg data`);
  }

  return {
    header: {applicationVersion, seed, width, height, mapId},
    grid,
    heights,
    burgs,
    burgRefs,
    embeddedSvg: data[5]
  };
}

function parseAttributes(raw) {
  const attributes = {};
  for (const match of raw.matchAll(/([:\w-]+)\s*=\s*(["'])(.*?)\2/g)) attributes[match[1]] = match[3];
  return attributes;
}

export function summarizeSvgGeometry(svg, sourceName = "svg") {
  if (typeof svg !== "string" || !/<svg\b/i.test(svg)) throw new Error(`${sourceName}: SVG root is missing`);
  const geometry = [];
  const groups = [];
  for (const match of svg.matchAll(/<([A-Za-z][\w:.-]*)\b([^>]*)>/g)) {
    const tag = match[1];
    if (!GEOMETRY_TAGS.has(tag)) continue;
    const attributes = parseAttributes(match[2]);
    if (tag === "g" && attributes.id) groups.push(attributes.id);
    const selected = Object.fromEntries(
      Object.entries(attributes)
        .filter(([name]) => GEOMETRY_ATTRIBUTES.has(name) && !(name === "id" && ["text", "tspan", "textPath"].includes(tag)))
        .sort(([left], [right]) => left.localeCompare(right))
    );
    geometry.push([tag, selected]);
  }
  if (!geometry.length) throw new Error(`${sourceName}: no SVG geometry was found`);
  return {groups: [...new Set(groups)], geometry_hash: hashValue(geometry)};
}

function summarizePlaces(parsed) {
  const activeBurgs = parsed.burgs
    .filter(burg => isRecord(burg) && Number.isInteger(burg.i) && burg.i > 0 && burg.removed !== true)
    .map(burg => ({id: burg.i, cell: burg.cell}));
  const refs = Object.fromEntries(parsed.burgRefs.flatMap((burgId, cell) => burgId ? [[cell, burgId]] : []));
  const failures = [];
  const occupied = new Map();
  const activeIds = new Set();
  for (const burg of activeBurgs) {
    if (!Number.isInteger(burg.cell) || burg.cell < 0) {
      failures.push(`burg ${burg.id} has an invalid cell`);
      continue;
    }
    if (activeIds.has(burg.id)) failures.push(`active burg ID ${burg.id} is duplicated`);
    activeIds.add(burg.id);
    if (occupied.has(burg.cell)) failures.push(`burgs ${occupied.get(burg.cell)} and ${burg.id} share cell ${burg.cell}`);
    occupied.set(burg.cell, burg.id);
    if (refs[burg.cell] !== burg.id) failures.push(`burg ${burg.id} cell ${burg.cell} reverses to ${String(refs[burg.cell])}`);
  }
  for (const [cell, burgId] of Object.entries(refs)) {
    if (!activeIds.has(burgId)) failures.push(`cell ${cell} references inactive burg ${burgId}`);
    else if (occupied.get(Number(cell)) !== burgId) failures.push(`cell ${cell} references burg ${burgId} whose active cell differs`);
  }
  return {
    places: {active_burgs: activeBurgs, cell_burg_refs: refs},
    reference_integrity: {status: failures.length ? "failed" : "pass", failures}
  };
}

export function buildHeightmapSnapshot({
  mapText,
  operationId,
  targetIds,
  phase,
  svgEn,
  svgZh,
  baselineMapText,
  sourceName = "map"
}) {
  if (!operationId || typeof operationId !== "string") throw new Error("operationId is required");
  if (!new Set(["before", "after"]).has(phase)) throw new Error("phase must be before or after");
  if (!Array.isArray(targetIds) || !targetIds.length) throw new Error("targetIds must be a non-empty array");
  const parsed = parseAzgaarMapText(mapText, sourceName);
  if (targetIds.some(id => !Number.isInteger(id) || id < 0 || id >= parsed.heights.length)) {
    throw new Error("targetIds contains a cell outside the grid");
  }
  const selected = new Set(targetIds);
  const cells = targetIds.map(id => {
    const point = parsed.grid.points[id];
    if (!Array.isArray(point) || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) {
      throw new Error(`${sourceName}: grid point ${id} is invalid`);
    }
    return {id, x: point[0], y: point[1], height: parsed.heights[id], land: parsed.heights[id] >= 20};
  });
  const landMask = parsed.heights.map(height => height >= 20 ? 1 : 0);
  const outsideHeights = parsed.heights.flatMap((height, id) => selected.has(id) ? [] : [[id, height]]);
  const targetHeights = cells.map(cell => [cell.id, cell.height]);
  const svgEnglish = summarizeSvgGeometry(svgEn, "svg-en");
  const svgChinese = summarizeSvgGeometry(svgZh, "svg-zh");
  const placeSummary = summarizePlaces(parsed);
  const target = {
    matched_ids: [...targetIds],
    height_hash: hashValue(targetHeights),
    cells
  };
  if (phase === "after") {
    if (typeof baselineMapText !== "string") throw new Error("baselineMapText is required for an after snapshot");
    const baseline = parseAzgaarMapText(baselineMapText, "baseline-map");
    if (baseline.heights.length !== parsed.heights.length) throw new Error("baseline and after maps use different grids");
    target.changed_cells = targetIds.filter(id => baseline.heights[id] !== parsed.heights[id]).length;
  }

  const landTopology = {width: parsed.header.width, height: parsed.header.height, points: parsed.grid.points, land_mask: landMask};
  return {
    schema_version: "0.3",
    phase,
    release: RELEASE,
    identity: {seed: parsed.header.seed || "unavailable", map_id: parsed.header.mapId},
    map: {
      width: parsed.header.width,
      height: parsed.header.height,
      viewbox: [0, 0, parsed.header.width, parsed.header.height],
      grid_cell_count: parsed.heights.length,
      land_count: landMask.reduce((sum, value) => sum + value, 0),
      coastline_signature: hashValue(landMask),
      macro_outline_hash: hashValue({kind: "macro-outline-grid-mask", ...landTopology}),
      major_island_layout_hash: hashValue({kind: "major-island-layout-grid-mask", ...landTopology})
    },
    cells,
    targets: {[operationId]: target},
    invariants: {outside_edit_mask_height_hash: hashValue(outsideHeights)},
    ...placeSummary,
    svg: {
      groups: svgEnglish.groups,
      required_groups: ["labels", "states", "burgLabels"],
      locale_geometry_hashes: {"en-US": svgEnglish.geometry_hash, "zh-CN": svgChinese.geometry_hash}
    }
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
  for (const name of ["map", "operation-id", "cell-ids", "phase", "svg-en", "svg-zh", "output"]) {
    if (typeof args[name] !== "string") throw new Error(`--${name} is required`);
  }
  const [mapText, svgEn, svgZh, baselineMapText] = await Promise.all([
    fs.readFile(args.map, "utf8"),
    fs.readFile(args["svg-en"], "utf8"),
    fs.readFile(args["svg-zh"], "utf8"),
    typeof args["baseline-map"] === "string" ? fs.readFile(args["baseline-map"], "utf8") : undefined
  ]);
  const snapshot = buildHeightmapSnapshot({
    mapText,
    operationId: args["operation-id"],
    targetIds: parseIntegerList(args["cell-ids"], "--cell-ids"),
    phase: args.phase,
    svgEn,
    svgZh,
    baselineMapText,
    sourceName: args.map
  });
  const output = path.resolve(args.output);
  await fs.mkdir(path.dirname(output), {recursive: true});
  await fs.writeFile(output, `${JSON.stringify(snapshot, null, 2)}\n`, {encoding: "utf8", flag: "wx"});
  console.log(JSON.stringify({status: "pass", output, target_cells: snapshot.cells.length}, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

export {RELEASE};
