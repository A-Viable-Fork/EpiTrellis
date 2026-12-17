// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// Repository data the extension's pages read, turned into JavaScript modules for the package: an
// extension page cannot read a file outside the extension, and a module import needs no fetch.
//
//   COPIES                      what is copied, from where, to which package path
//   dataEntries() -> [{ name, data }]   the module files, ready for the package build
//   node hosts/firefox/scripts/package-data.mjs [--check]
//       writes them into hosts/firefox/data/ (ignored by git), so the folder loads unpacked as a temporary
//       add-on; with --check, only confirms each source parses and prints its SHA-256
//
// Each module is `export default <the source JSON>;` behind a comment naming the source file, its license
// and its SHA-256, so the package says which bytes it carries.

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const HOST = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const ROOT = resolve(HOST, "..", "..");

export const COPIES = [
  { from: "fixtures/synthetic/sorting-sentences.json", to: "data/sorting-sentences.mjs", license: "CC-BY-4.0 (fixtures/LICENSE)" },
];

export function moduleFor(copy) {
  const bytes = readFileSync(join(ROOT, copy.from));
  const parsed = JSON.parse(bytes.toString("utf8"));
  const sha = createHash("sha256").update(bytes).digest("hex");
  const text = `// Copied by hosts/firefox/scripts/package-data.mjs from ${copy.from}\n` +
    `// License of the data: ${copy.license}. SHA-256 of the source file: ${sha}\n` +
    `export default ${JSON.stringify(parsed)};\n`;
  return { name: copy.to, data: Buffer.from(text, "utf8"), sha256: sha };
}

export function dataEntries() {
  return COPIES.map(moduleFor);
}

// Writes the modules into hosts/firefox/data/, where the pages import them from. The package build calls
// this first (scripts/package-files.mjs), so a built package and an unpacked folder carry the same bytes.
export function writeData(host = HOST) {
  const written = [];
  for (const entry of dataEntries()) {
    const target = join(host, entry.name);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, entry.data);
    written.push(entry);
  }
  return written;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes("--check");
  for (const entry of check ? dataEntries() : writeData()) {
    console.log(`${check ? "parses" : "wrote"} ${entry.name}  sha256 ${entry.sha256}`);
  }
}
