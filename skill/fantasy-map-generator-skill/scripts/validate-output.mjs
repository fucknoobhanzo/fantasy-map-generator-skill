#!/usr/bin/env node
import fs from "node:fs/promises";
import {readMapBrief} from "./map-brief-parser.mjs";

function parseArgs(argv) {
  const result = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith("--")) continue;
    const key = argv[i].slice(2);
    result[key] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
  }
  return result;
}

const args = parseArgs(process.argv.slice(2));
const failures = [];
const warnings = [];
const files = {};

function checkXmlBalance(text) {
  const stack = [];
  const token = /<\/?([A-Za-z_][\w:.-]*)\b[^>]*>/g;
  for (const match of text.matchAll(token)) {
    const raw = match[0];
    const name = match[1];
    if (raw.startsWith("</")) {
      if (stack.pop() !== name) return `SVG tag nesting is invalid near </${name}>`;
    } else if (!raw.endsWith("/>") && !["?xml"].includes(name)) {
      stack.push(name);
    }
  }
  return stack.length ? `SVG has unclosed tag <${stack.at(-1)}>` : null;
}

async function inspectFile(key, required = false) {
  const file = args[key];
  if (!file) {
    if (required) failures.push(`--${key} is required`);
    return null;
  }
  try {
    const data = await fs.readFile(file);
    files[key] = {path: file, bytes: data.length};
    if (!data.length) failures.push(`${key} is empty: ${file}`);
    return data;
  } catch {
    failures.push(`${key} does not exist or is unreadable: ${file}`);
    return null;
  }
}

const map = await inspectFile("map");
const svg = await inspectFile("svg");
const png = await inspectFile("png");
const brief = await inspectFile("brief");
const record = await inspectFile("record");
const collisionReport = await inspectFile("collision-report");

if (!["map", "svg", "png", "brief", "record", "collision-report"].some(key => args[key])) {
  failures.push("at least one output file argument is required");
}

if (svg) {
  const text = svg.toString("utf8");
  const root = text.match(/<svg\b([^>]*)>/i);
  if (!root) failures.push("svg has no root <svg> element");
  else {
    const xmlError = checkXmlBalance(text);
    if (xmlError) failures.push(xmlError);
    if (!/\bid=["'](?:fantasyMap|map)["']/i.test(root[1])) warnings.push("svg root has no expected map id");
    if (!/\bwidth\s*=/.test(root[1]) || !/\bheight\s*=/.test(root[1])) failures.push("svg root lacks width or height");
    if (!/<\/svg>\s*$/i.test(text.trim())) failures.push("svg has no final closing tag");
    if (!/<g\b[^>]*\bid=["']customLabels["']/i.test(text) && args.label) warnings.push("customLabels group is absent");
    if (args.label && !text.includes(String(args.label))) failures.push(`required label is absent: ${args.label}`);
  }
}

if (png && png.length < 100) warnings.push("png is unusually small; verify that it decodes as an image");
if (map && map.length < 100) warnings.push("map file is unusually small; verify that Azgaar can load it");

if (brief) {
  try {
    await readMapBrief(args.brief);
  } catch (error) {
    failures.push(`brief is invalid: ${error.message}`);
  }
}

if (record) {
  try {
    const parsed = JSON.parse(record.toString("utf8"));
    for (const key of ["azgaar_release", "application_version", "commands"]) {
      if (parsed[key] === undefined) warnings.push(`record is missing recommended field ${key}`);
    }
  } catch {
    failures.push("record must be valid JSON");
  }
}

if (collisionReport) {
  try {
    const parsed = JSON.parse(collisionReport.toString("utf8"));
    if (!['pass', 'unresolved'].includes(parsed.status)) failures.push("collision report has an invalid status");
    if (!Array.isArray(parsed.labels)) failures.push("collision report labels must be an array");
    if (!Array.isArray(parsed.unresolved)) failures.push("collision report unresolved must be an array");
    if (Array.isArray(parsed.unresolved) && parsed.unresolved.length) {
      warnings.push(`collision report contains unresolved labels: ${parsed.unresolved.length}`);
    }
  } catch {
    failures.push("collision report must be valid JSON");
  }
}

const result = {status: failures.length ? "fail" : warnings.length ? "pass-with-warnings" : "pass", files, warnings, failures};
console.log(JSON.stringify(result, null, 2));
if (failures.length) process.exitCode = 1;
