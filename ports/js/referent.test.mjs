// SPDX-License-Identifier: Apache-2.0
// License: Apache-2.0
//
// Plain Node test for ports/js/referent.mjs, with no packages. Run it with
//   node ports/js/referent.test.mjs
// It reads the same two fixtures that scripts/verify-parity.py pins the
// Python copies to, and checks every case, the ones marked "defect" included,
// because the port has to match Python 3.11 rather than be correct.
//
// Provisional path: ports/js/ may move once the owner rules on folder layout.
// This test is deliberately not wired into scripts/verify-parity.py, which is
// stdlib Python only.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { referent_key, capability_reason } from "./referent.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const load = (rel) => JSON.parse(readFileSync(join(root, rel), "utf8"));

const failures = [];
let checked = 0;

const norm = load("fixtures/synthetic/normalization.json");
for (const c of norm.cases) {
  checked++;
  const got = referent_key(c.in);
  if (got !== c.key) {
    failures.push(`referent_key(${JSON.stringify(c.in)}) gave ${JSON.stringify(got)}, fixture says ${JSON.stringify(c.key)}`);
  }
}

const caps = load("fixtures/synthetic/capability-urls.json");
for (const c of caps.cases) {
  checked++;
  // Assembled the same way verify-parity.py does, so no capability-shaped
  // literal is ever written into the tree.
  const url = c.shape.replaceAll("{id}", c.id || "");
  const got = Boolean(capability_reason(url));
  if (got !== c.flag) {
    failures.push(`capability_reason on shape ${JSON.stringify(c.shape)} flagged ${got}, fixture says ${c.flag}`);
  }
}

if (failures.length) {
  console.log("JS PORT CHECK FAILED\n");
  for (const f of failures) console.log("  " + f);
  process.exit(1);
}
const defects = norm.cases.filter((c) => c.status === "defect").length;
console.log(`js port check passed: ${checked} cases (${norm.cases.length} normalization, ${defects} of them marked defect; ${caps.cases.length} capability)`);
