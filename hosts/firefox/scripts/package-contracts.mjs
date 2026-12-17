// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// What the Contracts page and the eggs case page read, turned into JavaScript modules for the package: an
// extension page cannot read a file outside the extension, and a module import needs no fetch.
//
//   readSlots(root?) -> [slot]          vocabularies/slots/slots-v0.json, refused if it is not a list of
//                                       entries with unique ids (scripts/verify-slots.py holds the rest)
//   discoverFunctions(root?) -> [fn]    every folder under functions/ with an executable `run`, as
//                                       kernel/loader.py's discover finds them: name, SHA-256 of `run`, the
//                                       first line of its LICENSE, and its contract header if it has one
//   contractEntries(root?) -> [{ name, data, sha256 }]   data/contracts.mjs and data/epistack-eggs.mjs
//   node hosts/firefox/scripts/package-contracts.mjs [--check]
//       writes them into hosts/firefox/data/ (ignored by git), so the folder loads unpacked as a temporary
//       add-on; with --check, builds them in memory and writes nothing
//
// The eggs case is copied only if vendor/lock.json still vouches for it (scripts/vendor-lock.mjs). The
// slots file is optional, as every vocabulary is: without it the page shows the functions and no sockets.

import { accessSync, constants, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readHeader } from "./contract-header.mjs";
import { checkLock, sha256 } from "./vendor-lock.mjs";

export const HOST = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const ROOT = resolve(HOST, "..", "..");
export const SLOTS = "vocabularies/slots/slots-v0.json";
export const CASE_FILE = "epistack-eggs.ndjson";

export function readSlots(root = ROOT) {
  const path = join(root, SLOTS);
  if (!existsSync(path)) return { slots: [], sha256: null };
  const bytes = readFileSync(path);
  const slots = JSON.parse(bytes.toString("utf8"));
  if (!Array.isArray(slots)) throw new Error(`${SLOTS}: not a list of slot entries`);
  const seen = new Set();
  for (const s of slots) {
    if (!s || typeof s.id !== "string" || !s.id) throw new Error(`${SLOTS}: an entry has no id`);
    if (seen.has(s.id)) throw new Error(`${SLOTS}: slot ${JSON.stringify(s.id)} appears twice`);
    seen.add(s.id);
  }
  return { slots, sha256: sha256(bytes) };
}

function firstLicenseLine(dir) {
  for (const cand of ["LICENSE", "LICENSE.txt", "LICENSE.md"]) {
    const p = join(dir, cand);
    if (existsSync(p)) return readFileSync(p, "utf8").split(/\r\n|\r|\n/)[0].trim().slice(0, 60);
  }
  return null;
}

export function discoverFunctions(root = ROOT) {
  const base = join(root, "functions");
  if (!existsSync(base)) return [];
  const out = [];
  for (const name of readdirSync(base).sort()) {
    const run = join(base, name, "run");
    if (!existsSync(run) || !statSync(run).isFile()) continue;
    try { accessSync(run, constants.X_OK); } catch { continue; }
    const bytes = readFileSync(run);
    const { fields, problems } = readHeader(bytes.toString("utf8"));
    out.push({
      name,
      hash: sha256(bytes),
      license: firstLicenseLine(join(base, name)),
      header: Object.keys(fields).length || problems.length ? { fields, problems } : null,
    });
  }
  return out;
}

const moduleText = (comment, value) => `${comment.map((l) => `// ${l}`).join("\n")}\nexport default ${JSON.stringify(value)};\n`;

export function contractEntries(root = ROOT, host = HOST) {
  const { slots, sha256: slotsSha } = readSlots(root);
  const functions = discoverFunctions(root);
  const contracts = moduleText([
    "Built by hosts/firefox/scripts/package-contracts.mjs from the working tree.",
    `Slots: ${SLOTS} (CC0-1.0), SHA-256 ${slotsSha ?? "none: no slots file"}.`,
    "Functions: functions/*/run, each hash the SHA-256 of its run file as kernel/loader.py computes it.",
  ], { slots, slots_sha256: slotsSha, functions });

  const lock = checkLock(host);
  if (!lock.ok) throw new Error(`vendor/lock.json does not vouch for vendor/: ${lock.problems.join("; ")}`);
  const entry = lock.entries.find((e) => e.file === CASE_FILE);
  if (!entry) throw new Error(`vendor/lock.json names no ${CASE_FILE}`);
  const text = readFileSync(join(host, "vendor", CASE_FILE), "utf8");
  const eggs = moduleText([
    `Copied by hosts/firefox/scripts/package-contracts.mjs from vendor/${CASE_FILE}.`,
    `Source: ${entry.repository} at ${entry.commit}, \`${entry.command.join(" ")}\`. SHA-256 ${entry.sha256}.`,
    `License of the data: ${entry.license}`,
  ], { source: { repository: entry.repository, commit: entry.commit, command: entry.command, sha256: entry.sha256, format: entry.format, license: entry.license }, text });

  return [
    { name: "data/contracts.mjs", data: Buffer.from(contracts, "utf8") },
    { name: "data/epistack-eggs.mjs", data: Buffer.from(eggs, "utf8") },
  ].map((e) => ({ ...e, sha256: sha256(e.data) }));
}

// Writes the modules into hosts/firefox/data/, where the pages import them from. The package build and
// the manifest check call this first (scripts/package-files.mjs), so neither sees a stale data module.
export function writeContracts(host = HOST, root = ROOT) {
  const written = contractEntries(root, host);
  for (const entry of written) {
    const target = join(host, entry.name);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, entry.data);
  }
  return written;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes("--check");
  for (const entry of check ? contractEntries() : writeContracts()) {
    console.log(`${check ? "built" : "wrote"} ${entry.name}  ${entry.data.length} bytes  sha256 ${entry.sha256}`);
  }
}
