import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import opentype from "opentype.js";

const fontCache = new Map();
const combiningMark = /^\p{Mark}$/u;

function asFontPath(fontSource) {
  if (fontSource instanceof URL) {
    if (fontSource.protocol !== "file:") throw new Error("font source URL must use the file: protocol");
    return fileURLToPath(fontSource);
  }
  if (typeof fontSource !== "string" || !fontSource.trim()) throw new Error("font source must be a font file path");
  if (/^file:/i.test(fontSource)) {
    try {
      return fileURLToPath(new URL(fontSource));
    } catch {
      throw new Error(`invalid file URL: ${fontSource}`);
    }
  }
  return fontSource;
}

function parseCssNumber(value, field) {
  const parsed = typeof value === "string" ? Number.parseFloat(value.trim().replace(/px$/i, "")) : Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) throw new Error(`${field} must be a positive number`);
  return parsed;
}

function normaliseStyle(style) {
  if (style === undefined || style === null) return {fontSize: 16, lineHeight: undefined};
  if (typeof style !== "object" || Array.isArray(style)) throw new TypeError("label style must be an object");
  const fontSize = parseCssNumber(style.fontSize ?? style["font-size"] ?? 16, "fontSize");
  const rawLineHeight = style.lineHeight ?? style["line-height"];
  const lineHeight = rawLineHeight === undefined ? undefined : parseCssNumber(rawLineHeight, "lineHeight");
  return {fontSize, lineHeight};
}

function normaliseLines(text) {
  return text.replace(/\r\n?/g, "\n").split("\n");
}

function isWideCodePoint(character) {
  const codePoint = character.codePointAt(0);
  return (
    (codePoint >= 0x1100 && codePoint <= 0x115f) ||
    (codePoint >= 0x2329 && codePoint <= 0x232a) ||
    (codePoint >= 0x2e80 && codePoint <= 0xa4cf) ||
    (codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
    (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
    (codePoint >= 0xfe10 && codePoint <= 0xfe6f) ||
    (codePoint >= 0xff01 && codePoint <= 0xff60) ||
    (codePoint >= 0x1f300 && codePoint <= 0x1faff)
  );
}

function estimatedLineWidth(line, fontSize) {
  let width = 0;
  for (const character of line) {
    if (combiningMark.test(character)) continue;
    if (character === "\t") {
      width += fontSize * 1.32;
    } else if (character === " ") {
      width += fontSize * 0.33;
    } else if (isWideCodePoint(character)) {
      width += fontSize;
    } else if (/[\u0000-\u007f]/.test(character)) {
      width += fontSize * 0.6;
    } else {
      width += fontSize * 0.8;
    }
  }
  return width;
}

function metricLineHeight(font, fontSize) {
  const unitsPerEm = Number(font.unitsPerEm) || 1000;
  const ascender = Number(font.ascender) || 0;
  const descender = Number(font.descender) || 0;
  const lineGap = Number(font.tables?.hhea?.lineGap) || 0;
  const value = ((ascender - descender + lineGap) / unitsPerEm) * fontSize;
  return value > 0 ? value : fontSize * 1.2;
}

function measuredMetrics(font, lines, fontSize) {
  const lineWidths = lines.map(line => font.getAdvanceWidth(line, fontSize, {kerning: true}));
  const unitsPerEm = Number(font.unitsPerEm) || 1000;
  const rawAscender = Number(font.ascender);
  const rawDescender = Number(font.descender);
  const ascent = ((Number.isFinite(rawAscender) ? rawAscender : unitsPerEm * 0.8) / unitsPerEm) * fontSize;
  const descent = (Math.abs(Number.isFinite(rawDescender) ? rawDescender : unitsPerEm * 0.2) / unitsPerEm) * fontSize;
  return {
    width: Math.max(0, ...lineWidths),
    ascent,
    descent,
    lineWidths,
    defaultLineHeight: metricLineHeight(font, fontSize)
  };
}

export async function loadFont(fontSource) {
  const fontPath = path.resolve(asFontPath(fontSource));
  const cached = fontCache.get(fontPath);
  if (cached) return cached;

  const data = await fs.readFile(fontPath);
  const arrayBuffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  const font = opentype.parse(arrayBuffer);
  fontCache.set(fontPath, font);
  return font;
}

export function clearFontCache() {
  fontCache.clear();
}

export async function measureLabel(text, style = {}, fontSource) {
  if (typeof text !== "string") throw new TypeError("label text must be a string");
  const normalisedStyle = normaliseStyle(style);
  const source = fontSource ?? style?.fontSource ?? style?.fontPath;
  const lines = normaliseLines(text);
  let font = null;
  let measurement = "estimated";
  let resolvedSource = null;
  let fallbackReason = source === undefined || source === null ? "font source was not provided" : null;

  if (source !== undefined && source !== null) {
    try {
      resolvedSource = path.resolve(asFontPath(source));
      font = await loadFont(resolvedSource);
      measurement = "measured";
    } catch (error) {
      fallbackReason = `font could not be loaded: ${error.message}`;
      resolvedSource = null;
    }
  }

  let metrics;
  if (font) {
    try {
      metrics = measuredMetrics(font, lines, normalisedStyle.fontSize);
    } catch (error) {
      measurement = "estimated";
      fallbackReason = `font measurement failed: ${error.message}`;
    }
  }
  if (!metrics) {
    metrics = {
      width: Math.max(0, ...lines.map(line => estimatedLineWidth(line, normalisedStyle.fontSize))),
      ascent: normalisedStyle.fontSize * 0.8,
      descent: normalisedStyle.fontSize * 0.2,
      lineWidths: lines.map(line => estimatedLineWidth(line, normalisedStyle.fontSize)),
      defaultLineHeight: normalisedStyle.fontSize * 1.2
    };
  }
  const lineHeight = normalisedStyle.lineHeight ?? metrics.defaultLineHeight;

  return {
    text,
    lines: lines.length,
    lineWidths: metrics.lineWidths,
    width: metrics.width,
    height: lineHeight * lines.length,
    ascent: metrics.ascent,
    descent: metrics.descent,
    fontSize: normalisedStyle.fontSize,
    lineHeight,
    fontSource: resolvedSource,
    measurement,
    ...(measurement === "estimated" ? {fallbackReason} : {})
  };
}
