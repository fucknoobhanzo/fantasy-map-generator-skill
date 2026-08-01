#!/usr/bin/env node
import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import {mkdtemp, readFile, writeFile} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {promisify} from "node:util";

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixture = path.join(root, "tests", "fixtures");
const temp = await mkdtemp(path.join(os.tmpdir(), "fantasy-map-skill-"));
const labeled = path.join(temp, "labeled.svg");
await run(process.execPath, [path.join(root, "scripts", "add-svg-labels.mjs"), "--svg", path.join(fixture, "sample.svg"), "--locations", path.join(fixture, "locations.json"), "--output", labeled]);
const svg = await readFile(labeled, "utf8");
assert.match(svg, /id="customLabels"/);
assert.match(svg, /华山派/);
assert.match(svg, /custom-label-label/);
assert.match(svg, /custom-label-label-2/);
assert.match(svg, /id="stateLabel1"/);
assert.match(svg, /<g id="labels">[\s\S]*<g id="customLabels" data-coordinate-system="user">[\s\S]*<\/g><\/g>/);

const map = path.join(temp, "sample.map");
const png = path.join(temp, "sample.png");
const brief = path.join(temp, "brief.json");
const record = path.join(temp, "record.json");
await writeFile(map, Buffer.alloc(128, 2));
await writeFile(png, Buffer.alloc(128, 1));
await writeFile(brief, JSON.stringify({title: "Test", mode: "original"}));
await writeFile(record, JSON.stringify({azgaar_release: "v1.124", application_version: "1.125.0", commands: []}));
const validation = await run(process.execPath, [path.join(root, "scripts", "validate-output.mjs"), "--map", map, "--svg", labeled, "--png", png, "--brief", brief, "--record", record, "--label", "华山派"]);
assert.match(validation.stdout, /"status": "pass"/);

const emptyValidation = await run(process.execPath, [path.join(root, "scripts", "validate-output.mjs")]).catch(error => error);
assert.equal(emptyValidation.code, 1);
assert.match(emptyValidation.stdout, /at least one output file argument is required/);

console.log(`script tests passed: ${temp}`);
