#!/usr/bin/env node
import fs from "node:fs/promises";

function usage() {
  console.error("Usage: node add-svg-labels.mjs --svg input.svg --locations locations.json --output labeled.svg");
  process.exitCode = 2;
}

function argsFrom(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    out[key] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
  }
  return out;
}

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function parseAttributes(text) {
  const attrs = {};
  for (const match of text.matchAll(/([:\w-]+)\s*=\s*(["'])(.*?)\2/g)) attrs[match[1]] = match[3];
  return attrs;
}

function number(value, field) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(`${field} must be a number`);
  return parsed;
}

function readDimensions(svg) {
  const root = svg.match(/<svg\b([^>]*)>/i);
  if (!root) throw new Error("Input is not an SVG document");
  const attrs = parseAttributes(root[1]);
  const viewBox = attrs.viewBox?.trim().split(/[\s,]+/).map(Number);
  if (viewBox && (viewBox.length !== 4 || viewBox.some(value => !Number.isFinite(value)))) {
    throw new Error("SVG viewBox is invalid");
  }
  const width = number(String(attrs.width || "").replace(/[a-z%]+$/i, ""), "SVG width");
  const height = number(String(attrs.height || "").replace(/[a-z%]+$/i, ""), "SVG height");
  return {width, height, viewBox};
}

async function readLocations(file) {
  const raw = await fs.readFile(file, "utf8");
  try {
    const parsed = JSON.parse(raw);
    const locations = Array.isArray(parsed) ? parsed : parsed.locations;
    if (!Array.isArray(locations)) throw new Error("JSON must be an array or an object with a locations array");
    return locations;
  } catch (error) {
    throw new Error(`Locations must be JSON in v0.1.0: ${error.message}`);
  }
}

function coordinate(location, axis, dimensions) {
  const direct = location[axis];
  const percent = location[`${axis}_percent`];
  const value = direct ?? percent;
  if (value === undefined) throw new Error(`Location ${location.name || "<unnamed>"} lacks ${axis} or ${axis}_percent`);
  const parsed = number(value, `${location.name || "<unnamed>"}.${axis}`);
  if (percent !== undefined) {
    if (parsed < 0 || parsed > 100) throw new Error(`${location.name || "<unnamed>"}.${axis}_percent must be between 0 and 100`);
    const [minX, minY, viewWidth, viewHeight] = dimensions.viewBox || [0, 0, dimensions.width, dimensions.height];
    return axis === "x" ? minX + (viewWidth * parsed) / 100 : minY + (viewHeight * parsed) / 100;
  }
  return parsed;
}

function slug(value) {
  return String(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "label";
}

function styleAttributes(style = {}) {
  const allowed = new Map([
    ["font-family", "font-family"],
    ["font-size", "font-size"],
    ["fill", "fill"],
    ["font-weight", "font-weight"],
    ["text-anchor", "text-anchor"],
    ["stroke", "stroke"],
    ["stroke-width", "stroke-width"],
    ["opacity", "opacity"]
  ]);
  return Object.entries(style)
    .filter(([key, value]) => allowed.has(key) && value !== undefined)
    .map(([key, value]) => `${allowed.get(key)}="${escapeXml(value)}"`)
    .join(" ");
}

function matchingGroupClose(svg, openingIndex) {
  const token = /<\/?g\b[^>]*>/gi;
  token.lastIndex = openingIndex;
  let depth = 0;
  let match;
  while ((match = token.exec(svg))) {
    if (match[0].startsWith("</")) {
      depth--;
      if (depth === 0) return match.index;
    } else if (!match[0].endsWith("/>") && match.index >= openingIndex) {
      depth++;
    }
  }
  return -1;
}

function insertCustomGroup(svg, group) {
  const existing = svg.match(/<g\b[^>]*\bid=["']customLabels["'][^>]*>/i);
  if (existing) {
    const close = matchingGroupClose(svg, existing.index);
    if (close < 0) throw new Error("customLabels group is not well formed");
    return svg.slice(0, close) + group.slice(group.indexOf(">") + 1, group.lastIndexOf("</g>")) + svg.slice(close);
  }
  const labels = svg.search(/<g\b[^>]*\bid=["']labels["'][^>]*>/i);
  if (labels >= 0) {
    const labelsClose = matchingGroupClose(svg, labels);
    if (labelsClose < 0) throw new Error("labels group is not well formed");
    return svg.slice(0, labelsClose) + group + svg.slice(labelsClose);
  }
  const viewbox = svg.match(/<g\b[^>]*\bid=["']viewbox["'][^>]*>/i);
  if (viewbox) {
    const viewboxClose = matchingGroupClose(svg, viewbox.index);
    if (viewboxClose < 0) throw new Error("viewbox group is not well formed");
    return svg.slice(0, viewboxClose) + group + svg.slice(viewboxClose);
  }
  const rootClose = svg.lastIndexOf("</svg>");
  if (rootClose < 0) throw new Error("SVG root closing tag is missing");
  return svg.slice(0, rootClose) + group + svg.slice(rootClose);
}

const args = argsFrom(process.argv.slice(2));
if (!args.svg || !args.locations || !args.output) usage();
else {
  try {
    const svg = await fs.readFile(args.svg, "utf8");
    const dimensions = readDimensions(svg);
    const locations = await readLocations(args.locations);
    const seen = new Map();
    const labels = locations.map((location, index) => {
      if (!location || !location.name) throw new Error(`Location ${index + 1} has no name`);
      const base = `custom-label-${slug(location.name)}`;
      const count = seen.get(base) || 0;
      seen.set(base, count + 1);
      const id = count ? `${base}-${count + 1}` : base;
      const x = coordinate(location, "x", dimensions);
      const y = coordinate(location, "y", dimensions);
      const style = styleAttributes(location.style);
      return `<text id="${id}" x="${x}" y="${y}"${style ? ` ${style}` : ""}>${escapeXml(location.name)}</text>`;
    });
    const group = `<g id="customLabels" data-coordinate-system="user">${labels.join("")}</g>`;
    await fs.writeFile(args.output, insertCustomGroup(svg, group), "utf8");
    console.log(JSON.stringify({output: args.output, labels: labels.length, width: dimensions.width, height: dimensions.height}));
  } catch (error) {
    console.error(`add-svg-labels: ${error.message}`);
    process.exitCode = 1;
  }
}
