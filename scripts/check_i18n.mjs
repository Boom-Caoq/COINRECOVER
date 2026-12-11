import fs from "node:fs";
import path from "node:path";

const localesDir = path.resolve("src/i18n/locales");
const files = fs.readdirSync(localesDir).filter((f) => f.endsWith(".ts")).sort();

function extractKeys(filePath) {
  const content = fs.readFileSync(filePath, "utf8");
  const keys = new Map();
  const regex = /^\s*"([^"]+)":\s*"((?:[^"\\]|\\.)*)"/gm;
  let match;
  while ((match = regex.exec(content)) !== null) {
    keys.set(match[1], match[2]);
  }
  return keys;
}

if (files.length !== 8) {
  console.error(`Expected 8 locale files, found ${files.length}: ${files.join(", ")}`);
  process.exit(1);
}

const baseFile = "en-US.ts";
const baseKeys = extractKeys(path.join(localesDir, baseFile));
let hasError = false;

for (const file of files) {
  const current = extractKeys(path.join(localesDir, file));
  for (const [k] of baseKeys) {
    if (!current.has(k)) {
      console.error(`[MISSING] ${file} is missing key: ${k}`);
      hasError = true;
    } else if (!current.get(k).trim()) {
      console.error(`[EMPTY] ${file} has empty value for key: ${k}`);
      hasError = true;
    }
  }
  for (const [k] of current) {
    if (!baseKeys.has(k)) {
      console.error(`[EXTRA] ${file} has extra key not in ${baseFile}: ${k}`);
      hasError = true;
    }
  }
}

if (hasError) {
  process.exit(1);
}

console.log(`OK: All ${files.length} locale files match 100% (${baseKeys.size} keys each).`);
