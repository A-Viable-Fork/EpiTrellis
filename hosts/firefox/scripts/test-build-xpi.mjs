// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// Builds the package twice into a temporary folder and reads it back with a small zip reader written
// here: the two builds are byte-identical, every entry's CRC and bytes match the source file, the
// manifest is the first entry, and the package holds no test and no Worker runner.
//
//   node hosts/firefox/scripts/test-build-xpi.mjs      exits non-zero naming each failure

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { build, crc32 } from "./build-xpi.mjs";
import { HOST } from "./package-files.mjs";

let fails = 0;
const ok = (c, m) => { console.log(`${c ? "  ok  " : " FAIL "} ${m}`); if (!c) fails++; };

function readZip(buf) {
  const endAt = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(endAt + 10);
  let at = buf.readUInt32LE(endAt + 16);
  const entries = [];
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error("bad central header");
    const method = buf.readUInt16LE(at + 10), crc = buf.readUInt32LE(at + 16);
    const csize = buf.readUInt32LE(at + 20), size = buf.readUInt32LE(at + 24);
    const nlen = buf.readUInt16LE(at + 28), xlen = buf.readUInt16LE(at + 30), clen = buf.readUInt16LE(at + 32);
    const local = buf.readUInt32LE(at + 42);
    const name = buf.toString("utf8", at + 46, at + 46 + nlen);
    if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error("bad local header");
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + csize);
    const data = method === 8 ? inflateRawSync(raw) : Buffer.from(raw);
    entries.push({ name, method, crc, size, data });
    at += 46 + nlen + xlen + clen;
  }
  return entries;
}

const dir = mkdtempSync(join(tmpdir(), "xpi-"));
try {
  const a = build(join(dir, "a.xpi"));
  const b = build(join(dir, "b.xpi"));
  ok(a.sha256 === b.sha256, `two builds are byte-identical (sha256 ${a.sha256.slice(0, 16)}...)`);
  const entries = readZip(readFileSync(a.target));
  ok(entries.length === a.names.length && entries.length > 0, `the zip lists ${entries.length} entries, as built`);
  ok(entries[0] && entries[0].name === "manifest.json", "manifest.json is the first entry");
  for (const e of entries) {
    const source = readFileSync(join(HOST, e.name));
    ok(e.data.equals(source) && e.size === source.length && e.crc === crc32(source), `${e.name} reads back byte for byte`);
  }
  ok(!entries.some((e) => /\.test\.m?js$/.test(e.name)), "no test is packaged");
  for (const name of ["background/worker-runner.js", "background/worker-host.mjs", "pages/runner.html", "pages/runner-page.js", "pages/sandbox-runner.mjs"])
    ok(entries.some((e) => e.name === name), `${name} is packaged (the Worker runner in its sandboxed page)`);
  ok(!entries.some((e) => /^(helper|scripts|dist)\//.test(e.name)), "the helper, the scripts and dist/ are not packaged");
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log(fails ? `\n${fails} check(s) failed` : "\nbuild tests pass");
process.exit(fails ? 1 : 0);
