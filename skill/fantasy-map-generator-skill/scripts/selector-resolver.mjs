#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {readEditPlan} from "./edit-plan-parser.mjs";

const ENTITY_COLLECTIONS = {
  burg_id: "burgs",
  native_label_id: "native_labels",
  added_label_id: "added_labels",
  custom_label_id: "custom_labels"
};

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function result(target, status, matchedIds = [], warnings = []) {
  return {
    status,
    selector: target.selector,
    subtype: target.subtype,
    requested: target.value,
    matched_ids: matchedIds,
    confidence: status === "resolved" ? "high" : "none",
    warnings
  };
}

function normalizeCells(snapshot) {
  if (!Array.isArray(snapshot.cells)) throw new Error("snapshot.cells must be an array");
  const cells = snapshot.cells.map((cell, index) => {
    if (!isRecord(cell)) throw new Error(`snapshot.cells[${index}] must be an object`);
    const id = cell.id ?? cell.i;
    const point = cell.point ?? cell.p;
    const x = cell.x ?? point?.[0];
    const y = cell.y ?? point?.[1];
    if (!Number.isInteger(id) || id < 0) throw new Error(`snapshot.cells[${index}] has an invalid id`);
    if (typeof x !== "number" || !Number.isFinite(x) || typeof y !== "number" || !Number.isFinite(y)) {
      throw new Error(`snapshot.cells[${index}] must include finite x/y coordinates`);
    }
    return {...cell, id, x, y};
  });
  const ids = cells.map(cell => cell.id);
  if (new Set(ids).size !== ids.length) throw new Error("snapshot.cells must not contain duplicate IDs");
  return cells;
}

function resolveCellIds(target, snapshot) {
  const cells = normalizeCells(snapshot);
  const available = new Set(cells.map(cell => cell.id));
  const missing = target.value.filter(id => !available.has(id));
  if (missing.length) return result(target, "not_found", [], [`cell IDs not found: ${missing.join(", ")}`]);
  if (target.value.length < target.min_cells || target.value.length > target.max_cells) {
    return result(target, "ambiguous", target.value, [`matched ${target.value.length} cells; expected ${target.min_cells}-${target.max_cells}`]);
  }
  return result(target, "resolved", [...target.value]);
}

function readViewBox(snapshot) {
  const viewBox = snapshot.map?.viewbox ?? snapshot.map?.viewBox ?? snapshot.viewbox ?? snapshot.viewBox;
  if (Array.isArray(viewBox) && viewBox.length === 4 && viewBox.every(Number.isFinite)) {
    const [x, y, width, height] = viewBox;
    if (width > 0 && height > 0) return {x, y, width, height};
  }
  if (isRecord(viewBox) && [viewBox.x, viewBox.y, viewBox.width, viewBox.height].every(Number.isFinite) && viewBox.width > 0 && viewBox.height > 0) {
    return viewBox;
  }
  const width = snapshot.map?.width ?? snapshot.width;
  const height = snapshot.map?.height ?? snapshot.height;
  if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) return {x: 0, y: 0, width, height};
  throw new Error("snapshot must include a positive map viewbox or width/height");
}

function resolveBbox(target, snapshot) {
  const cells = normalizeCells(snapshot);
  const box = readViewBox(snapshot);
  const [left, top, right, bottom] = target.value;
  const minX = box.x + box.width * left / 100;
  const minY = box.y + box.height * top / 100;
  const maxX = box.x + box.width * right / 100;
  const maxY = box.y + box.height * bottom / 100;
  const matches = cells
    .filter(cell => cell.x >= minX && cell.x <= maxX && cell.y >= minY && cell.y <= maxY)
    .map(cell => cell.id)
    .sort((a, b) => a - b);
  if (matches.length === 0) return result(target, "not_found", [], ["the bounding box contains no cells"]);
  if (matches.length < target.min_cells || matches.length > target.max_cells) {
    return result(target, "ambiguous", matches, [`matched ${matches.length} cells; expected ${target.min_cells}-${target.max_cells}`]);
  }
  return result(target, "resolved", matches);
}

function normalizeEntities(collection, name) {
  if (Array.isArray(collection)) return collection;
  if (isRecord(collection)) {
    return Object.entries(collection).map(([key, entity]) => {
      if (!isRecord(entity)) return entity;
      const inferredId = name === "burgs" && /^\d+$/.test(key) ? Number(key) : key;
      return entity.id === undefined && entity.i === undefined ? {...entity, id: inferredId} : entity;
    });
  }
  throw new Error(`snapshot.${name} must be an array or object`);
}

function resolveEntity(target, snapshot) {
  const collectionName = ENTITY_COLLECTIONS[target.selector];
  if (!collectionName) return result(target, "unsupported", [], [`unsupported selector: ${target.selector}`]);
  const entities = normalizeEntities(snapshot[collectionName], collectionName);
  const matches = entities.filter(entity => {
    if (!isRecord(entity) || entity.removed === true) return false;
    const id = entity.id ?? entity.i;
    return id === target.value;
  });
  if (matches.length === 0) return result(target, "not_found");
  const matchedIds = matches.map(entity => entity.id ?? entity.i);
  if (matches.length !== target.expected_matches) {
    return result(target, "ambiguous", matchedIds, [`matched ${matches.length} entities; expected ${target.expected_matches}`]);
  }
  return result(target, "resolved", matchedIds);
}

export function resolveSelector(target, snapshot) {
  if (!isRecord(target)) throw new TypeError("target must be an object");
  if (!isRecord(snapshot)) throw new TypeError("snapshot must be an object");
  if (target.selector === "cell_ids") return resolveCellIds(target, snapshot);
  if (target.selector === "bbox_percent") return resolveBbox(target, snapshot);
  return resolveEntity(target, snapshot);
}

export function resolvePlanSelectors(plan, snapshot) {
  const cellsById = Array.isArray(snapshot.cells)
    ? new Map(normalizeCells(snapshot).map(cell => [cell.id, cell]))
    : new Map();
  const resolutions = plan.operations.map(operation => {
    const resolution = resolveSelector(operation.target, snapshot);
    const requiresLand = operation.family === "biome"
      || (operation.family === "terrain" && operation.parameters?.heightmap_mode === "keep");
    if (resolution.status === "resolved" && requiresLand) {
      const water = resolution.matched_ids.filter(id => {
        const cell = cellsById.get(id);
        return !cell || (cell.land ?? cell.height >= 20) !== true;
      });
      if (water.length) {
        return {
          operation_id: operation.id,
          ...resolution,
          status: "unsupported",
          confidence: "none",
          warnings: [...resolution.warnings, `land-only target contains water or unknown cells: ${water.join(", ")}`]
        };
      }
    }
    return {operation_id: operation.id, ...resolution};
  });
  const blocked = resolutions.filter(resolution => resolution.status !== "resolved");
  return {
    status: blocked.length ? "blocked" : "resolved",
    plan_id: plan.plan_id,
    resolutions,
    blockers: blocked.map(({operation_id, status, warnings}) => ({operation_id, status, warnings}))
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
  if (typeof args.plan !== "string" || typeof args.snapshot !== "string") throw new Error("--plan and --snapshot are required");
  const [{plan, verification}, snapshotText] = await Promise.all([
    readEditPlan(args.plan),
    fs.readFile(args.snapshot, "utf8")
  ]);
  if (args.prepare !== true && verification.status !== "approved") throw new Error(`edit-plan confirmation is ${verification.status}`);
  if (args.prepare !== true && verification.readiness.status !== "ready") throw new Error(`edit-plan execution is ${verification.readiness.status}`);
  const resolved = resolvePlanSelectors(plan, JSON.parse(snapshotText));
  const output = `${JSON.stringify(resolved, null, 2)}\n`;
  if (typeof args.output === "string") await fs.writeFile(args.output, output, {encoding: "utf8", flag: "wx"});
  else process.stdout.write(output);
  if (resolved.status !== "resolved") process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
