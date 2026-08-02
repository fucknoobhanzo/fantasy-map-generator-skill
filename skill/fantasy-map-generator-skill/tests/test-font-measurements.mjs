#!/usr/bin/env node
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {clearFontCache, loadFont, measureLabel} from "../scripts/font-measurer.mjs";

const windowsFonts = process.env.WINDIR ? path.join(process.env.WINDIR, "Fonts") : "C:/Windows/Fonts";
const candidates = [
  process.env.FMG_FONT_PATH,
  path.join(windowsFonts, "NotoSansSC-VF.ttf"),
  path.join(windowsFonts, "NotoSansSC-Regular.otf"),
  path.join(windowsFonts, "arial.ttf"),
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
].filter(Boolean);
const fontPath = candidates.find(candidate => existsSync(candidate));
const expectedMeasurement = fontPath ? "measured" : "estimated";

clearFontCache();

const chinese = await measureLabel("华山派", {fontSize: 16, lineHeight: 24}, fontPath);
const english = await measureLabel("Saltwind Harbor", {fontSize: "16px"}, fontPath);
const mixed = await measureLabel("华山派 Saltwind", {fontSize: 16}, fontPath);
const multiline = await measureLabel("华山派\nSaltwind Harbor", {fontSize: 16, lineHeight: 22}, fontPath);

for (const result of [chinese, english, mixed, multiline]) {
  assert.equal(result.measurement, expectedMeasurement);
  assert.ok(result.width >= 0);
  assert.ok(result.height > 0);
  assert.ok(result.ascent > 0);
  assert.ok(result.descent > 0);
  assert.ok(result.fontSize > 0);
}
assert.equal(chinese.lines, 1);
assert.equal(multiline.lines, 2);
assert.equal(multiline.height, 44);
assert.equal(multiline.lineWidths.length, 2);
assert.ok(english.width > 0);
assert.ok(mixed.width > 0);

const missingFont = await measureLabel("缺少字体", {fontSize: 18}, path.join(os.tmpdir(), "fantasy-map-font-does-not-exist.otf"));
assert.equal(missingFont.measurement, "estimated");
assert.match(missingFont.fallbackReason, /font could not be loaded/);

const noSource = await measureLabel("无字体路径", {fontSize: 18});
assert.equal(noSource.measurement, "estimated");
assert.equal(noSource.fallbackReason, "font source was not provided");

for (const invalidSource of ["file://bad host/x.ttf", new URL("https://example.com/font.ttf"), "   "]) {
  const invalidResult = await measureLabel("无效字体路径", {fontSize: 18}, invalidSource);
  assert.equal(invalidResult.measurement, "estimated");
  assert.equal(invalidResult.fontSource, null);
  assert.match(invalidResult.fallbackReason, /font could not be loaded/);
}

if (fontPath) {
  const cachedFirst = await loadFont(fontPath);
  const cachedSecond = await loadFont(fontPath);
  assert.strictEqual(cachedFirst, cachedSecond);
  const fileUrlResult = await measureLabel("file URL", {fontSize: 18}, pathToFileURL(fontPath).href);
  assert.equal(fileUrlResult.measurement, "measured");
  assert.equal(fileUrlResult.fontSource, fontPath);
  const relativeResult = await measureLabel("relative path", {fontSize: 18}, path.relative(process.cwd(), fontPath));
  assert.equal(relativeResult.measurement, "measured");
  const styled = await measureLabel("Bold label", {fontSize: 18, fontWeight: 700, fontSource: fontPath});
  assert.equal(styled.measurement, "measured");
  assert.equal(styled.fontSource, fontPath);
}

console.log(`font measurement tests passed (${expectedMeasurement}; font=${fontPath || "fallback"})`);
