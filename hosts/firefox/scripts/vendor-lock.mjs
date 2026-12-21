// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// What hosts/firefox/vendor/ carries from outside this repository, pinned. vendor/lock.json names, for
// each vendored file, the repository and full commit it came from, the command that produced it there,
// its SHA-256 and its size; this module holds the folder to that record.
//
//   LOCK_VERSION                      the lock file's own version (1)
//   checkLock(host?) -> { ok, problems, entries }
//       every entry well formed, every named file present with the recorded SHA-256 and size, and no file
//       in vendor/ that the lock does not name (other than lock.json and LICENSE)
//   regenerate(entry, clone) -> { commit, sha256, bytes, matches }
//       runs the entry's command in a local clone of its repository, refusing a clone whose HEAD is not
//       the pinned commit, and compares the output with the vendored file; nothing is written
//   node hosts/firefox/scripts/vendor-lock.mjs [--from <file>=<path to a clone>]
//
// The lock shape and this check are a proposal for the owner to rule on; the queue line asked only that
// the pinned commit and the file's SHA-256 be recorded.

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const HOST = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const LOCK_VERSION = 1;
const ENTRY_KEYS = ["file", "repository", "commit", "command", "format", "sha256", "bytes", "license"];
const NOT_VENDORED = new Set(["lock.json", "LICENSE"]);

export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

export function readLock(host = HOST) {
  return JSON.parse(readFileSync(join(host, "vendor", "lock.json"), "utf8"));
}

export function entryProblems(e, i) {
  const where = `lock entry ${i}`;
  if (!e || typeof e !== "object" || Array.isArray(e)) return [`${where}: not an object`];
  const keys = Object.keys(e);
  if (keys.join(",") !== ENTRY_KEYS.join(",")) return [`${where}: keys ${keys.join(", ")}, expected ${ENTRY_KEYS.join(", ")}`];
  const out = [];
  if (typeof e.file !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(e.file)) out.push(`${where}: file must be a plain file name in vendor/`);
  if (typeof e.repository !== "string" || !/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(e.repository)) out.push(`${where}: repository must be owner/name`);
  if (typeof e.commit !== "string" || !/^[0-9a-f]{40}$/.test(e.commit)) out.push(`${where}: commit must be a full 40-character commit id`);
  if (!Array.isArray(e.command) || !e.command.length || !e.command.every((x) => typeof x === "string" && x)) out.push(`${where}: command must be a list of words`);
  if (typeof e.format !== "string" || !e.format) out.push(`${where}: format must name the file's format`);
  if (typeof e.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(e.sha256)) out.push(`${where}: sha256 must be 64 hex characters`);
  if (!Number.isInteger(e.bytes) || e.bytes < 0) out.push(`${where}: bytes must be a whole number`);
  if (typeof e.license !== "string" || !e.license) out.push(`${where}: license must be named`);
  return out;
}

export function checkLock(host = HOST) {
  const problems = [];
  let lock;
  try { lock = readLock(host); } catch (err) { return { ok: false, problems: [`vendor/lock.json: ${err.message}`], entries: [] }; }
  if (!lock || lock.version !== LOCK_VERSION || !Array.isArray(lock.entries)) {
    return { ok: false, problems: [`vendor/lock.json: expected { version: ${LOCK_VERSION}, entries: [...] }`], entries: [] };
  }
  const named = new Set();
  lock.entries.forEach((e, i) => {
    const bad = entryProblems(e, i);
    problems.push(...bad);
    if (bad.length) return;
    if (named.has(e.file)) { problems.push(`${e.file}: named twice in the lock`); return; }
    named.add(e.file);
    const path = join(host, "vendor", e.file);
    if (!existsSync(path)) { problems.push(`${e.file}: named in the lock but not in vendor/`); return; }
    const bytes = readFileSync(path);
    if (bytes.length !== e.bytes) problems.push(`${e.file}: ${bytes.length} bytes, the lock says ${e.bytes}`);
    const got = sha256(bytes);
    if (got !== e.sha256) problems.push(`${e.file}: SHA-256 ${got}, the lock says ${e.sha256}`);
  });
  for (const name of readdirSync(join(host, "vendor"))) {
    if (!NOT_VENDORED.has(name) && !named.has(name)) problems.push(`${name}: in vendor/ but not in the lock`);
  }
  return { ok: problems.length === 0, problems, entries: lock.entries };
}

export function regenerate(entry, clone, host = HOST) {
  const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: clone, encoding: "utf8" });
  const commit = (head.stdout || "").trim();
  if (head.status !== 0) throw new Error(`${clone}: not a git checkout`);
  if (commit !== entry.commit) throw new Error(`${clone} is at ${commit}, the lock pins ${entry.commit}`);
  const run = spawnSync(entry.command[0], entry.command.slice(1), { cwd: clone, maxBuffer: 64 * 1024 * 1024 });
  if (run.status !== 0) throw new Error(`${entry.command.join(" ")} exited ${run.status}: ${String(run.stderr).slice(0, 400)}`);
  const vendored = readFileSync(join(host, "vendor", entry.file));
  return { commit, sha256: sha256(run.stdout), bytes: run.stdout.length, matches: Buffer.compare(run.stdout, vendored) === 0 };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = checkLock();
  for (const p of result.problems) console.log(`FAIL ${p}`);
  for (const e of result.entries) console.log(`${result.ok ? "ok" : "--"}   ${e.file}  ${e.repository}@${e.commit.slice(0, 12)}  sha256 ${e.sha256}`);
  let ok = result.ok;
  const from = process.argv.indexOf("--from");
  if (from > 0) {
    const [file, clone] = String(process.argv[from + 1] || "").split("=");
    const entry = result.entries.find((e) => e.file === file);
    if (!entry || !clone) { console.log("usage: --from <file>=<path to a clone at the pinned commit>"); process.exit(2); }
    const r = regenerate(entry, clone);
    console.log(`${r.matches ? "ok" : "FAIL"} regenerated ${file} at ${r.commit.slice(0, 12)}: sha256 ${r.sha256}, ${r.bytes} bytes`);
    ok = ok && r.matches;
  }
  process.exit(ok ? 0 : 1);
}
