// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// Which files go into the extension package, shared by build-xpi.mjs and check-manifest.mjs so the two
// never disagree. The package is manifest.json and the background/, content/, pages/ and vendor/ folders,
// less tests. The Worker runner (worker-runner.js and worker-host.mjs) is packaged: it runs in the
// sandboxed runner page (pages/runner.html), as ruled 2026-12-16 for EpiTrellis PR #23.
//
// data/ is generated, never committed: generate() writes the modules the pages import (the sorting
// sentences, from scripts/package-data.mjs; the slots and function list and the eggs case, from
// scripts/package-contracts.mjs), and the build and the manifest check call it before they list
// the package, so neither can see a stale or missing data module.

import { existsSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { writeData } from "./package-data.mjs";
import { writeContracts } from "./package-contracts.mjs";

export const HOST = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const FOLDERS = ["background", "content", "data", "pages", "vendor"];
export function generate(host = HOST) {
  writeData(host);
  writeContracts(host);
}

const isTest = (rel) => /\.test\.m?js$/.test(rel);

function walk(dir, out) {
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(path);
  }
}

export function packageFiles(host = HOST) {
  const files = ["manifest.json"];
  for (const folder of FOLDERS) {
    const dir = join(host, folder);
    if (!existsSync(dir)) continue;
    const found = [];
    walk(dir, found);
    for (const path of found) {
      const rel = relative(host, path).split(sep).join("/");
      if (isTest(rel)) continue;
      files.push(rel);
    }
  }
  return files;
}
