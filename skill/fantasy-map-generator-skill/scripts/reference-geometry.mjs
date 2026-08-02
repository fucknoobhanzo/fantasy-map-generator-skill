#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";

const DEFAULT_WIDTH = 1280;
const DEFAULT_HEIGHT = 720;
const DEFAULT_PADDING = 24;
const DEFAULT_JITTER = 0.015;

function parseArgs(argv) {
  const result = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith("--")) continue;
    const key = argv[i].slice(2);
    result[key] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
  }
  return result;
}

function finiteNumber(value, label) {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`${label} must be a finite number`);
  return value;
}

function point(value, label) {
  if (!Array.isArray(value) || value.length < 2) throw new Error(`${label} must be a [longitude, latitude] pair`);
  return [finiteNumber(value[0], `${label}[0]`), finiteNumber(value[1], `${label}[1]`)];
}

function ring(value, label) {
  if (!Array.isArray(value) || value.length < 4) throw new Error(`${label} must contain at least four points`);
  const points = value.map((item, index) => point(item, `${label}[${index}]`));
  const first = points[0];
  const last = points.at(-1);
  if (first[0] !== last[0] || first[1] !== last[1]) points.push([...first]);
  return points;
}

function geometryToPolygons(geometry, label) {
  if (!geometry || typeof geometry !== "object") throw new Error(`${label} must contain a geometry`);
  if (geometry.type === "Polygon") return [geometry.coordinates.map((value, index) => ring(value, `${label}.coordinates[${index}]`))];
  if (geometry.type === "MultiPolygon") {
    return geometry.coordinates.map((polygon, polygonIndex) =>
      polygon.map((value, ringIndex) => ring(value, `${label}.coordinates[${polygonIndex}][${ringIndex}]`))
    );
  }
  throw new Error(`${label} geometry type must be Polygon or MultiPolygon`);
}

export function extractPolygons(value, sourceName = "GeoJSON") {
  if (!value || typeof value !== "object") throw new Error(`${sourceName} must be an object`);
  if (value.type === "FeatureCollection") {
    if (!Array.isArray(value.features) || value.features.length === 0) throw new Error(`${sourceName} FeatureCollection must contain features`);
    return value.features.flatMap((feature, index) => geometryToPolygons(feature?.geometry, `${sourceName}.features[${index}]`));
  }
  if (value.type === "Feature") return geometryToPolygons(value.geometry, `${sourceName}.geometry`);
  return geometryToPolygons(value, sourceName);
}

function hashSeed(value) {
  let hash = 2166136261;
  for (const char of String(value)) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createRandom(seed) {
  let state = hashSeed(seed);
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function getBounds(polygons) {
  const bounds = {minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity};
  for (const polygon of polygons) {
    for (const polygonRing of polygon) {
      for (const [x, y] of polygonRing) {
        bounds.minX = Math.min(bounds.minX, x);
        bounds.minY = Math.min(bounds.minY, y);
        bounds.maxX = Math.max(bounds.maxX, x);
        bounds.maxY = Math.max(bounds.maxY, y);
      }
    }
  }
  if (![bounds.minX, bounds.minY, bounds.maxX, bounds.maxY].every(Number.isFinite)) throw new Error("GeoJSON has no usable coordinates");
  if (bounds.minX === bounds.maxX || bounds.minY === bounds.maxY) throw new Error("GeoJSON extent must have non-zero width and height");
  return bounds;
}

function formatNumber(value) {
  return Number(value.toFixed(3));
}

function transformPolygons(polygons, width, height, padding, jitter, seed) {
  const bounds = getBounds(polygons);
  const usableWidth = width - padding * 2;
  const usableHeight = height - padding * 2;
  if (usableWidth <= 0 || usableHeight <= 0) throw new Error("width, height, and padding leave no drawable area");
  const scale = Math.min(usableWidth / (bounds.maxX - bounds.minX), usableHeight / (bounds.maxY - bounds.minY));
  const drawnWidth = (bounds.maxX - bounds.minX) * scale;
  const drawnHeight = (bounds.maxY - bounds.minY) * scale;
  const offsetX = (width - drawnWidth) / 2;
  const offsetY = (height - drawnHeight) / 2;
  const random = createRandom(seed);
  const jitterPixels = jitter * Math.min(width, height);
  const toPoint = ([x, y]) => [
    offsetX + (x - bounds.minX) * scale,
    offsetY + (bounds.maxY - y) * scale
  ];

  const transformed = polygons.map(polygon =>
    polygon.map(polygonRing => {
      const closed = polygonRing.length > 1 && polygonRing[0][0] === polygonRing.at(-1)[0] && polygonRing[0][1] === polygonRing.at(-1)[1];
      const source = closed ? polygonRing.slice(0, -1) : polygonRing;
      const next = source.map(coordinate => {
        const [x, y] = toPoint(coordinate);
        return [
          Math.max(padding, Math.min(width - padding, x + (random() - 0.5) * jitterPixels)),
          Math.max(padding, Math.min(height - padding, y + (random() - 0.5) * jitterPixels))
        ];
      });
      if (next.length) next.push([...next[0]]);
      return next;
    })
  );

  return {bounds, transformed, scale, offsetX, offsetY};
}

function ringToPath(polygonRing) {
  return polygonRing.map(([x, y], index) => `${index === 0 ? "M" : "L"}${formatNumber(x)},${formatNumber(y)}`).join(" ") + " Z";
}

function polygonsToPath(polygons) {
  return polygons.flatMap(polygon => polygon.map(ringToPath)).join(" ");
}

export function createReferenceMaskSvg(geojson, options = {}) {
  const width = Number(options.width ?? DEFAULT_WIDTH);
  const height = Number(options.height ?? DEFAULT_HEIGHT);
  const padding = Number(options.padding ?? DEFAULT_PADDING);
  const jitter = Number(options.jitter ?? DEFAULT_JITTER);
  const seed = options.seed ?? "reference-geometry";
  if (!Number.isInteger(width) || width < 64) throw new Error("width must be an integer >= 64");
  if (!Number.isInteger(height) || height < 64) throw new Error("height must be an integer >= 64");
  if (!Number.isFinite(padding) || padding < 0 || padding * 2 >= Math.min(width, height)) throw new Error("padding must leave drawable space");
  if (!Number.isFinite(jitter) || jitter < 0 || jitter > 0.08) throw new Error("jitter must be between 0 and 0.08");

  const polygons = extractPolygons(geojson);
  const {transformed} = transformPolygons(polygons, width, height, padding, jitter, seed);
  const landPath = polygonsToPath(transformed);
  const highlandBand = formatNumber(height * 0.42);
  const lowerBand = formatNumber(height * 0.72);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" data-reference-geometry="geojson" data-preservation="macro-outline" data-jitter="${jitter}">
  <defs>
    <clipPath id="reference-land-clip"><path d="${landPath}" fill-rule="evenodd" /></clipPath>
  </defs>
  <rect width="${width}" height="${height}" fill="#101010" />
  <path d="${landPath}" fill="#777777" fill-rule="evenodd" />
  <g clip-path="url(#reference-land-clip)">
    <rect width="${width}" height="${highlandBand}" fill="#b0b0b0" />
    <rect y="${lowerBand}" width="${width}" height="${formatNumber(height - lowerBand)}" fill="#909090" />
  </g>
</svg>
`;
}

export function summarizeGeometry(geojson) {
  const polygons = extractPolygons(geojson);
  const bounds = getBounds(polygons);
  return {
    geometry_type: geojson.type,
    polygon_count: polygons.length,
    ring_count: polygons.reduce((sum, polygon) => sum + polygon.length, 0),
    point_count: polygons.flatMap(polygon => polygon.flat()).length,
    bbox: [bounds.minX, bounds.minY, bounds.maxX, bounds.maxY]
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.input || !args.output) throw new Error("usage: reference-geometry.mjs --input geometry.geojson --output mask.svg [--width 1280 --height 720 --padding 24 --jitter 0.015 --seed value --report report.json]");
  const source = JSON.parse(await fs.readFile(args.input, "utf8"));
  const svg = createReferenceMaskSvg(source, {
    width: args.width,
    height: args.height,
    padding: args.padding,
    jitter: args.jitter,
    seed: args.seed
  });
  await fs.writeFile(args.output, svg, "utf8");
  if (args.report) await fs.writeFile(args.report, JSON.stringify({...summarizeGeometry(source), output: args.output}, null, 2) + "\n", "utf8");
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
