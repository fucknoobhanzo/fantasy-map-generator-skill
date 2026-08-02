#!/usr/bin/env node
import fs from "node:fs/promises";
import {measureLabel} from "./font-measurer.mjs";
import {resolveLabelCollisions} from "./label-collision.mjs";

function usage() {
  console.error("Usage: node add-svg-labels.mjs --svg input.svg --locations locations.json --output labeled.svg [--collision] [--font font.ttf] [--max-adjustment pixels] [--collision-report report.json]");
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
  const raw = (await fs.readFile(file, "utf8")).replace(/^\uFEFF/, "");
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

function styleValue(style, aliases) {
  for (const alias of aliases) {
    if (style[alias] !== undefined && style[alias] !== null) return style[alias];
  }
  return undefined;
}

function cssNumber(value, field) {
  const parsed = typeof value === "string"
    ? Number.parseFloat(value.trim().replace(/px$/i, ""))
    : Number(value);
  if (!Number.isFinite(parsed)) throw new Error(`${field} must be a number`);
  return parsed;
}

function maxLinesValue(value) {
  if (value === undefined || value === null || value === "") return undefined;
  const parsed = cssNumber(value, "max_lines");
  if (!Number.isInteger(parsed) || parsed < 1) throw new Error("max_lines must be a positive integer");
  return parsed;
}

function shadowOffsetValue(value) {
  if (value === undefined || value === null || value === "") return {x: 2, y: 2};
  if (typeof value === "object" && !Array.isArray(value)) {
    return {x: cssNumber(value.x ?? 0, "shadow_offset.x"), y: cssNumber(value.y ?? 0, "shadow_offset.y")};
  }
  const values = Array.isArray(value)
    ? value
    : String(value).trim().split(/[\s,]+/).filter(Boolean);
  if (values.length === 1) {
    const parsed = cssNumber(values[0], "shadow_offset");
    return {x: parsed, y: parsed};
  }
  if (values.length === 2) return {x: cssNumber(values[0], "shadow_offset.x"), y: cssNumber(values[1], "shadow_offset.y")};
  throw new Error("shadow_offset must be a number, [x, y], or an object with x and y");
}

function normaliseLabelStyle(style = {}) {
  if (!style || typeof style !== "object" || Array.isArray(style)) throw new TypeError("label style must be an object");
  const shadowColor = styleValue(style, ["shadow_color", "shadowColor", "shadow-color"]);
  return {
    fontFamily: styleValue(style, ["font_family", "fontFamily", "font-family"]),
    fontSize: styleValue(style, ["font_size", "fontSize", "font-size"]),
    fontWeight: styleValue(style, ["font_weight", "fontWeight", "font-weight"]),
    fontStyle: styleValue(style, ["font_style", "fontStyle", "font-style"]),
    fill: styleValue(style, ["fill"]),
    textAnchor: styleValue(style, ["text_anchor", "textAnchor", "text-anchor"]),
    stroke: styleValue(style, ["stroke"]),
    strokeWidth: styleValue(style, ["stroke_width", "strokeWidth", "stroke-width"]),
    opacity: styleValue(style, ["opacity"]),
    lineHeight: styleValue(style, ["line_height", "lineHeight", "line-height"]),
    maxLines: maxLinesValue(styleValue(style, ["max_lines", "maxLines", "max-lines"])),
    shadowColor: shadowColor === undefined ? undefined : String(shadowColor),
    shadowOffset: shadowOffsetValue(styleValue(style, ["shadow_offset", "shadowOffset", "shadow-offset"])),
    fontSource: styleValue(style, ["font_source", "fontSource"]),
    fontPath: styleValue(style, ["font_path", "fontPath"])
  };
}

function styleAttributes(style = {}) {
  const attributes = [
    ["font-family", style.fontFamily],
    ["font-size", style.fontSize],
    ["font-weight", style.fontWeight],
    ["font-style", style.fontStyle],
    ["fill", style.fill],
    ["text-anchor", style.textAnchor],
    ["stroke", style.stroke],
    ["stroke-width", style.strokeWidth],
    ["opacity", style.opacity]
  ];
  return attributes
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => `${key}="${escapeXml(value)}"`)
    .join(" ");
}

function isEnabled(value) {
  return value === true || value === "true" || value === "1";
}

function measurementStyle(style = {}, location = {}) {
  return {
    fontSize: style.fontSize ?? location.fontSize ?? location.font_size ?? 16,
    lineHeight: style.lineHeight ?? location.lineHeight ?? location.line_height
  };
}

function locationFontSource(location, defaultFont) {
  const style = location.style || {};
  return location.fontSource ?? location.font_source ?? location.fontPath ?? location.font_path ??
    style.fontSource ?? style.font_source ?? style.fontPath ?? style.font_path ?? defaultFont;
}

function collisionBounds(dimensions) {
  const [minX, minY, viewWidth, viewHeight] = dimensions.viewBox || [0, 0, dimensions.width, dimensions.height];
  return {left: minX, top: minY, right: minX + viewWidth, bottom: minY + viewHeight};
}

function renderText(name, maxLines) {
  const lines = String(name).replace(/\r\n?/g, "\n").split("\n");
  if (!maxLines || lines.length <= maxLines) return {text: lines.join("\n"), truncated: false};
  const visible = lines.slice(0, maxLines);
  visible[visible.length - 1] = `${visible[visible.length - 1]}...`;
  return {text: visible.join("\n"), truncated: true};
}

function textContent(label) {
  const lines = label.renderText.split("\n");
  if (lines.length === 1) return escapeXml(lines[0]);
  return lines.map((line, index) => {
    const dy = index === 0 ? "" : ` dy="${label.lineHeight}"`;
    return `<tspan x="${label.x}"${dy}>${escapeXml(line)}</tspan>`;
  }).join("");
}

function dataAttributes(label, collisionEnabled) {
  const attrs = [
    `data-measurement="${escapeXml(label.measurement)}"`,
    `data-line-count="${label.lines}"`,
    `data-line-height="${label.lineHeight}"`
  ];
  if (label.truncated) attrs.push('data-truncated="true"');
  if (collisionEnabled) {
    attrs.push(`data-collision-status="${escapeXml(label.collisionStatus)}"`);
    attrs.push(`data-original-x="${label.originalX}"`);
    attrs.push(`data-original-y="${label.originalY}"`);
  }
  return attrs.join(" ");
}

function shadowDefs(labels) {
  return labels
    .filter(label => label.shadowColor)
    .map(label => {
      const {x, y} = label.shadowOffset;
      return `<filter id="${escapeXml(label.shadowFilterId)}" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="${x}" dy="${y}" flood-color="${escapeXml(label.shadowColor)}" /></filter>`;
    })
    .join("");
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
    const collisionEnabled = isEnabled(args.collision);
    const defaultFont = args.font && args.font !== true ? args.font : undefined;
    const measurementLabels = await Promise.all(locations.map(async (location, index) => {
      if (!location || !location.name) throw new Error(`Location ${index + 1} has no name`);
      const base = `custom-label-${slug(location.name)}`;
      const count = seen.get(base) || 0;
      seen.set(base, count + 1);
      const id = count ? `${base}-${count + 1}` : base;
      const x = coordinate(location, "x", dimensions);
      const y = coordinate(location, "y", dimensions);
      const styleObject = normaliseLabelStyle(location.style || {});
      const rendered = renderText(location.name, styleObject.maxLines);
      const measured = await measureLabel(rendered.text, measurementStyle(styleObject, location), locationFontSource(location, defaultFont));
      return {
        id,
        name: location.name,
        x,
        y,
        style: styleObject,
        textAnchor: styleObject.textAnchor,
        width: measured.width,
        height: measured.height,
        ascent: measured.ascent,
        lines: measured.lines,
        lineHeight: measured.lineHeight,
        fontSize: measured.fontSize,
        measurement: measured.measurement,
        fontSource: measured.fontSource,
        renderText: rendered.text,
        truncated: rendered.truncated,
        shadowColor: styleObject.shadowColor,
        shadowOffset: styleObject.shadowOffset,
        shadowFilterId: `${id}-shadow`,
        xmlStyle: styleAttributes(styleObject)
      };
    }));
    const collisionOptions = {};
    if (args["max-adjustment"] !== undefined && args["max-adjustment"] !== true) collisionOptions.maxAdjustmentRadius = number(args["max-adjustment"], "max-adjustment");
    const layout = collisionEnabled
      ? resolveLabelCollisions(measurementLabels, collisionBounds(dimensions), collisionOptions)
      : {labels: measurementLabels.map(label => ({...label, collisionStatus: "disabled", originalX: label.x, originalY: label.y})), report: null};
    const labels = layout.labels.map(label => `<text id="${label.id}" x="${label.x}" y="${label.y}"${label.xmlStyle ? ` ${label.xmlStyle}` : ""}${label.shadowColor ? ` filter="url(#${escapeXml(label.shadowFilterId)})"` : ""} ${dataAttributes(label, collisionEnabled)}>${textContent(label)}</text>`);
    const group = `<g id="customLabels" data-coordinate-system="user">${shadowDefs(layout.labels)}${labels.join("")}</g>`;
    await fs.writeFile(args.output, insertCustomGroup(svg, group), "utf8");
    let collisionReportPath = null;
    if (collisionEnabled) {
      collisionReportPath = args["collision-report"] && args["collision-report"] !== true ? args["collision-report"] : `${args.output}.collision.json`;
      await fs.writeFile(collisionReportPath, JSON.stringify(layout.report, null, 2), "utf8");
    }
    console.log(JSON.stringify({output: args.output, labels: labels.length, width: dimensions.width, height: dimensions.height, collision: layout.report ? {report: collisionReportPath, ...layout.report} : null}));
  } catch (error) {
    console.error(`add-svg-labels: ${error.message}`);
    process.exitCode = 1;
  }
}
