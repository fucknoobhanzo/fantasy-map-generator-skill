#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";

function usage() {
  console.error("Usage: node localize-svg-labels.mjs --svg input.svg --labels label-map.json --output localized.svg");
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

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function replaceAttribute(openingTag, name, value) {
  const escapedName = escapeRegExp(name);
  const attribute = `${name}="${escapeXml(value)}"`;
  const pattern = new RegExp(`\\s${escapedName}\\s*=\\s*(?:"[^"]*"|'[^']*')`, "i");
  return pattern.test(openingTag)
    ? openingTag.replace(pattern, ` ${attribute}`)
    : openingTag.replace(/>$/, ` ${attribute}>`);
}

function setRootMetadata(svg, locale) {
  return svg.replace(/<svg\b([^>]*)>/i, (match, attributes) => {
    return replaceAttribute(`<svg${attributes}>`, "data-label-locale", locale);
  });
}

function splitLines(value) {
  return String(value).replace(/\r\n?/g, "\n").split("\n");
}

function renderNativeLabelContent(inner, value) {
  const lines = splitLines(value);
  const tspan = /(<tspan\b[^>]*>)([\s\S]*?)(<\/tspan>)/gi;
  const matches = [...inner.matchAll(tspan)];
  if (matches.length) {
    if (lines.length > matches.length) {
      throw new Error(`localized label has ${lines.length} lines, but the native label has only ${matches.length} tspan elements`);
    }
    let index = 0;
    return inner.replace(tspan, (match, opening, content, closing) => `${opening}${escapeXml(lines[index++] ?? "")}${closing}`);
  }

  const textPath = /(<textPath\b[^>]*>)([\s\S]*?)(<\/textPath>)/i;
  if (textPath.test(inner)) {
    return inner.replace(textPath, (match, opening, content, closing) => `${opening}${escapeXml(value)}${closing}`);
  }
  return escapeXml(value);
}

function replaceNativeLabel(svg, id, value, fontFamily, locale) {
  const idPattern = escapeRegExp(id);
  const pattern = new RegExp(`(<text\\b[^>]*\\bid=["']${idPattern}["'][^>]*>)([\\s\\S]*?)(</text>)`, "i");
  let replaced = false;
  const output = svg.replace(pattern, (match, opening, inner, closing) => {
    replaced = true;
    const withFont = replaceAttribute(opening, "font-family", fontFamily);
    const withLocale = replaceAttribute(withFont, "data-label-locale", locale);
    return `${withLocale}${renderNativeLabelContent(inner, value)}${closing}`;
  });
  if (!replaced) throw new Error(`native label id not found: ${id}`);
  return output;
}

function removeNativeTextShadow(svg, enabled) {
  if (!enabled) return svg;
  const labelsOpen = svg.match(/<g\b[^>]*\bid=["']labels["'][^>]*>/i);
  if (!labelsOpen) return svg;
  const start = labelsOpen.index;
  const token = /<\/?g\b[^>]*>/gi;
  token.lastIndex = start;
  let depth = 0;
  let close = -1;
  let match;
  while ((match = token.exec(svg))) {
    if (match[0].startsWith("</")) {
      depth--;
      if (depth === 0) {
        close = match.index;
        break;
      }
    } else if (!match[0].endsWith("/>") && match.index >= start) {
      depth++;
    }
  }
  if (close < 0) return svg;
  const section = svg.slice(start, close);
  const cleaned = section.replace(/text-shadow\s*:[^;"']*;?/gi, "text-shadow:none;");
  return svg.slice(0, start) + cleaned + svg.slice(close);
}

function validateMap(map) {
  if (!map || typeof map !== "object" || Array.isArray(map)) throw new Error("label map must be an object");
  if (typeof map.locale !== "string" || !map.locale.trim()) throw new Error("label map locale must be a non-empty string");
  if (typeof map.font_family !== "string" || !map.font_family.trim()) throw new Error("label map font_family must be a non-empty string");
  for (const key of ["state_labels", "burg_labels"]) {
    if (!map[key] || typeof map[key] !== "object" || Array.isArray(map[key])) throw new Error(`label map ${key} must be an object`);
    for (const [id, value] of Object.entries(map[key])) {
      if (!id.trim() || typeof value !== "string" || !value.trim()) throw new Error(`label map ${key}.${id} must be a non-empty string`);
    }
  }
  return map;
}

export function localizeSvg(svg, map) {
  if (typeof svg !== "string") throw new TypeError("SVG source must be a string");
  validateMap(map);
  let output = setRootMetadata(svg, map.locale);
  output = removeNativeTextShadow(output, map.native_text_shadow === "none");
  for (const [id, value] of Object.entries(map.state_labels)) {
    output = replaceNativeLabel(output, id, value, map.font_family, map.locale);
  }
  for (const [id, value] of Object.entries(map.burg_labels)) {
    output = replaceNativeLabel(output, id, value, map.font_family, map.locale);
  }
  return output;
}

async function readJson(filePath, description) {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8"));
  } catch (error) {
    throw new Error(`${description} must be valid JSON: ${error.message}`);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const args = argsFrom(process.argv.slice(2));
  if (!args.svg || !args.labels || !args.output) usage();
  else {
    try {
      const svg = await fs.readFile(args.svg, "utf8");
      const map = await readJson(args.labels, "label map");
      const output = localizeSvg(svg, map);
      await fs.writeFile(args.output, output, "utf8");
      console.log(JSON.stringify({output: args.output, locale: map.locale, stateLabels: Object.keys(map.state_labels).length, burgLabels: Object.keys(map.burg_labels).length}));
    } catch (error) {
      console.error(`localize-svg-labels: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
