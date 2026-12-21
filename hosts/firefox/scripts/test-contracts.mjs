// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// Checks for the Contracts page and the preloaded eggs case:
//   the contract header reader against kernel/loader.py's read_header, on the same inputs;
//   the slots reader and the function list against kernel/loader.py's discover;
//   the binding events and how they fold into what fills each slot;
//   the vendor lock: it vouches for vendor/ as it is, and refuses a changed byte, a missing or an extra file;
//   the case reader on the vendored eggs case, every grade copied unchanged, and the eggs page run on a stand-in DOM;
//   the built modules, and that the pages make no network call and write only by appending to the journal.
// Run: node hosts/firefox/scripts/test-contracts.mjs

import { chmodSync, copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readHeader } from "./contract-header.mjs";
import { contractEntries, discoverFunctions, HOST, readSlots, ROOT } from "./package-contracts.mjs";
import { checkLock, readLock } from "./vendor-lock.mjs";
import { declarationOf, egressLines, foldBindings, replaceEvent, rollbackEvent } from "../pages/contracts-model.mjs";
import { byKind, claimMeta, linksOf, readCase } from "../pages/case-reader.mjs";
import { generate, packageFiles } from "./package-files.mjs";

let failed = 0;
let passed = 0;
function ok(cond, what) {
  if (cond) { passed += 1; console.log(`ok   ${what}`); } else { failed += 1; console.log(`FAIL ${what}`); }
}
function throws(fn, what) {
  try { fn(); ok(false, what); } catch { ok(true, what); }
}
const tmp = mkdtempSync(join(tmpdir(), "ef26-"));

function python(code, ...args) {
  const r = spawnSync("python3", ["-c", code, ...args], { encoding: "utf8", env: { ...process.env, PYTHONPATH: join(ROOT, "kernel") } });
  if (r.status !== 0) throw new Error(r.stderr);
  return JSON.parse(r.stdout);
}

// 1. The header reader agrees with the Python one.
const HEADERS = {
  full_hash: "#!/usr/bin/env python3\n# epitrellis:\n#   slot: standing\n#   consumes: claim, link\n#   emits: standing\n#   egress: none\n#   model: none\n#   runtimes: native\nimport sys\n",
  full_slash: "// epitrellis:\n//   slot: report\n//   consumes: finding\n//   emits: display\n//   egress: api.example.test, cache.example.test\n//   model: none\n//   runtimes: native, worker\n//\n// prose after a blank comment line\n",
  none_header: "#!/usr/bin/env python3\nprint(1)\n",
  problems: "# epitrellis:\n#   slot: a\n#   slot: b\n#   colour: blue\n#   no colon here\n#   two words: x\n#   it's: y\n#   back\\\\slash\n",
  empty_block: "# epitrellis:\nimport os\n",
  marker_switch: "# epitrellis:\n#   slot: a\n// slot: b\n",
  crlf: "# epitrellis:\r\n#   slot: a\r\n#   runtimes: worker\r\n",
  shebang_stop: "# epitrellis:\n#!not a field\n#   slot: a\n",
};
const pyHeaders = python(
  "import json,sys,os,loader\nd=sys.argv[1]\nout={}\nfor n in sorted(os.listdir(d)):\n  f,p=loader.read_header(os.path.join(d,n))\n  out[n]={'fields':f,'problems':p}\nprint(json.dumps(out))",
  (() => { const d = join(tmp, "headers"); mkdirSync(d); for (const [n, t] of Object.entries(HEADERS)) writeFileSync(join(d, n), t); return d; })(),
);
for (const [name, text] of Object.entries(HEADERS)) {
  ok(JSON.stringify(readHeader(text)) === JSON.stringify(pyHeaders[name]), `header case ${name}: the JavaScript reader matches kernel/loader.py`);
}

// 2. Slots and functions.
const { slots, sha256: slotsSha } = readSlots();
ok(slots.length >= 1 && /^[0-9a-f]{64}$/.test(slotsSha), `the slots file reads (${slots.length} slots)`);
const fake = join(tmp, "root");
mkdirSync(join(fake, "vocabularies", "slots"), { recursive: true });
writeFileSync(join(fake, "vocabularies", "slots", "slots-v0.json"), JSON.stringify([{ id: "a" }, { id: "a" }]));
throws(() => readSlots(fake), "a slots file with one id twice is refused");
writeFileSync(join(fake, "vocabularies", "slots", "slots-v0.json"), "{}");
throws(() => readSlots(fake), "a slots file that is not a list is refused");
ok(readSlots(join(tmp, "nowhere")).slots.length === 0, "no slots file gives no slots, not an error");

const fns = discoverFunctions();
const pyFns = python("import json,loader\nr=loader.ROOT\nprint(json.dumps({n:{'hash':f['hash'],'license':f['license']} for n,f in loader.discover().items() if f['source']==__import__('os').path.join(r,'functions')}))");
ok(JSON.stringify(fns.map((f) => f.name)) === JSON.stringify(Object.keys(pyFns).sort()), "the function list names the same folders kernel/loader.py discovers");
ok(fns.every((f) => pyFns[f.name].hash === f.hash && pyFns[f.name].license === f.license), "every function's hash and license line match kernel/loader.py");
for (const s of slots.filter((x) => x.status === "exercised")) ok(s.exercised_by.every((n) => fns.some((f) => f.name === n)), `slot ${s.id}: every function it names is packaged`);
mkdirSync(join(fake, "functions", "declared"), { recursive: true });
mkdirSync(join(fake, "functions", "lazy"), { recursive: true });
writeFileSync(join(fake, "functions", "declared", "run"), HEADERS.full_slash);
chmodSync(join(fake, "functions", "declared", "run"), 0o755);
writeFileSync(join(fake, "functions", "lazy", "run"), "not executable\n");
chmodSync(join(fake, "functions", "lazy", "run"), 0o644);
const fakeFns = discoverFunctions(fake);
ok(fakeFns.length === 1 && fakeFns[0].name === "declared", "a run file that is not executable is not a function, as in the loader");
ok(fakeFns[0].header && fakeFns[0].header.fields.slot === "report" && fakeFns[0].license === null, "a declared function carries its header, and no LICENSE reads as null");
ok(declarationOf(fakeFns[0]) === "declared" && declarationOf(fns[0]) === "no declaration", "declared and undeclared functions are told apart");

// 3. Egress as the page states it.
const eg = egressLines(fakeFns[0].header);
ok(eg.length === 2 && eg[0].runtime === "native" && eg[0].text.endsWith("declared, unenforced"), "egress on the native runtime reads declared, unenforced");
ok(eg[1].runtime === "worker" && /not yet part of this add-on/.test(eg[1].text), "egress on the Worker runtime says the runner is not in the add-on yet");
ok(egressLines(null)[0].text === "no declaration", "a function with no header reads no declaration");
ok(egressLines({ fields: { egress: [], runtimes: ["native"] }, problems: [] })[0].text === "no egress: declared, unenforced", "egress none reads no egress");

// 4. Binding events and the fold.
const H = (c) => c.repeat(64);
const S = [
  { id: "one", status: "exercised", fill: "one", exercised_by: ["a"] },
  { id: "many", status: "exercised", fill: "many", exercised_by: ["a", "b"] },
  { id: "empty", status: "proposed", fill: "one", exercised_by: [] },
];
const F = [{ name: "a", hash: H("a") }, { name: "b", hash: H("b") }, { name: "c", hash: H("c") }];
const ref = (n) => ({ function: n, hash: F.find((f) => f.name === n).hash });
const start = foldBindings(S, F, []);
ok(JSON.stringify(start.get("one").fillers) === JSON.stringify([ref("a")]), "with no choices, an exercised slot holds the functions the repository names");
ok(start.get("empty").fillers.length === 0, "a proposed slot binds nothing");
const r1 = replaceEvent({ slot: "one", from: ref("a"), to: ref("c"), id: "r1", at: "2026-12-16T00:00:00Z" });
ok(r1.event === "binding" && r1.action === "replace" && Object.keys(r1).join() === "event,binding_id,slot,action,from,to,at", "a replace is one journal event with the proposed shape");
const after = foldBindings(S, F, [r1]);
ok(JSON.stringify(after.get("one").fillers) === JSON.stringify([ref("c")]), "a replace swaps the function in the slot");
const b1 = rollbackEvent({ slot: "one", undoes: "r1", id: "b1", at: "2026-12-16T00:01:00Z" });
ok(JSON.stringify(foldBindings(S, F, [r1, b1]).get("one").fillers) === JSON.stringify([ref("a")]), "a rollback takes the replace back");
const b2 = rollbackEvent({ slot: "one", undoes: "r1", id: "b2", at: "2026-12-16T00:02:00Z" });
const twice = foldBindings(S, F, [r1, b1, b2]).get("one");
ok(twice.fillers[0].function === "a" && twice.ignored.length === 1, "a second rollback of the same replace is ignored and listed");
const early = foldBindings(S, F, [b1, r1]).get("one");
ok(early.fillers[0].function === "c" && early.ignored.length === 1, "a rollback written before its replace takes nothing back");
const cross = rollbackEvent({ slot: "many", undoes: "r1", id: "b3", at: "x" });
ok(foldBindings(S, F, [r1, cross]).get("one").fillers[0].function === "c", "a rollback in another slot does not touch this one");
const onProposed = replaceEvent({ slot: "empty", from: null, to: ref("c"), id: "r2", at: "x" });
const pf = foldBindings(S, F, [onProposed]).get("empty");
ok(pf.fillers.length === 0 && pf.ignored[0].why === "a proposed slot binds nothing", "a choice on a proposed slot is ignored and listed");
const stale = replaceEvent({ slot: "one", from: ref("b"), to: ref("c"), id: "r3", at: "x" });
ok(foldBindings(S, F, [stale]).get("one").ignored.length === 1, "a replace of a function not in the slot is ignored, not guessed at");
const add = replaceEvent({ slot: "many", from: null, to: ref("c"), id: "r4", at: "x" });
ok(foldBindings(S, F, [add]).get("many").fillers.length === 3, "a slot that takes many functions can gain one");
ok(foldBindings(S, F, [replaceEvent({ slot: "one", from: null, to: ref("c"), id: "r5", at: "x" })]).get("one").ignored.length === 1, "a slot that takes one function refuses a second");
ok(foldBindings(S, F, [{ event: "capture", text: "x" }]).get("one").fillers[0].function === "a", "other journal events are left alone");
throws(() => replaceEvent({ slot: "one", from: null, to: { function: "c", hash: "short" }, id: "x", at: "x" }), "a replace with a hash that is not SHA-256 is refused");
throws(() => rollbackEvent({ slot: "one", undoes: "", id: "x", at: "x" }), "a rollback that names no replace is refused");

// 5. The vendor lock.
ok(checkLock().ok, "vendor/lock.json vouches for vendor/ as committed");
const lock = readLock();
ok(lock.entries.length === 1 && lock.entries[0].commit.length === 40, "the eggs case is pinned to a full epistack commit");
function lockCase(mutate) {
  const host = join(tmp, `host-${Math.random().toString(36).slice(2)}`);
  cpSync(join(HOST, "vendor"), join(host, "vendor"), { recursive: true });
  mutate(host);
  return checkLock(host);
}
ok(!lockCase((h) => { const p = join(h, "vendor", "epistack-eggs.ndjson"); const b = readFileSync(p); b[10] ^= 1; writeFileSync(p, b); }).ok, "one changed byte in the case fails the lock check");
ok(!lockCase((h) => writeFileSync(join(h, "vendor", "stray.json"), "{}")).ok, "a file in vendor/ the lock does not name fails");
ok(!lockCase((h) => rmSync(join(h, "vendor", "epistack-eggs.ndjson"))).ok, "a file the lock names but vendor/ lacks fails");
ok(!lockCase((h) => { const l = readLock(h); l.entries[0].commit = "8875a21"; writeFileSync(join(h, "vendor", "lock.json"), JSON.stringify(l)); }).ok, "a short commit id fails");

// 6. The case reader on the vendored eggs case.
const raw = readFileSync(join(HOST, "vendor", "epistack-eggs.ndjson"), "utf8");
const egg = readCase(raw);
const rawClaims = raw.split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.event === "claim");
ok(egg.header.case === "eggs" && egg.header.stores.length === 3, "the header names the eggs case and its three stores");
ok(egg.claims.length === rawClaims.length && egg.claims.length > 0 && egg.skipped === 0, `every claim line is read (${egg.claims.length})`);
ok(egg.claims.every((c, i) => c.earned_grade === rawClaims[i].earned_grade && c.identity === rawClaims[i].identity), "every earned grade is the one epistack printed, unchanged");
ok(byKind(egg.claims).reduce((n, [, cs]) => n + cs.length, 0) === egg.claims.length, "grouping by kind keeps every claim once");
ok(egg.links.every((l) => egg.claims.some((c) => c.identity === l.from_identity) && egg.claims.some((c) => c.identity === l.to_identity)), "every link joins two claims in the case");
const linked = egg.links[0];
ok(linksOf(egg, linked.from_identity).outgoing.some((x) => x.link === linked), "a claim's links are found from either end");
throws(() => readCase('{"event":"export_header","format":"epistack-case-ndjson/2","stores":[]}\n'), "another format version is refused");
throws(() => readCase(raw.replace('"kind":"measurement"', '"kind":""')), "a claim with an empty kind is refused");
ok(readCase(`${raw.split("\n")[0]}\n{"event":"future_thing"}\n`).skipped === 1, "a line of an unknown event type is counted and passed over");

// 7. The built modules.
const entries = contractEntries();
ok(entries.map((e) => e.name).join() === "data/contracts.mjs,data/epistack-eggs.mjs", "the build makes the two data modules");
const outDir = join(tmp, "data");
mkdirSync(outDir);
for (const e of entries) writeFileSync(join(tmp, e.name), e.data);
const builtContracts = (await import(pathToFileURL(join(tmp, "data", "contracts.mjs")))).default;
const builtEggs = (await import(pathToFileURL(join(tmp, "data", "epistack-eggs.mjs")))).default;
ok(builtContracts.slots.length === slots.length && builtContracts.functions.length === fns.length, "the contracts module carries every slot and function");
ok(builtEggs.text === raw && builtEggs.source.sha256 === lock.entries[0].sha256, "the eggs module carries the vendored case byte for byte and names its SHA-256");

// 8. The pages make no network call and write only by appending to the journal.
const src = (n) => readFileSync(join(HOST, "pages", n), "utf8");
const pageCode = ["contracts.mjs", "contracts-model.mjs", "eggs.mjs", "case-reader.mjs"].map((n) => [n, src(n)]);
for (const [n, code] of pageCode) {
  ok(!/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|import\s*\(/.test(code), `${n} makes no network call`);
  ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(code), `${n} writes no HTML from strings`);
  ok(!/storage\.\w|\.remove\s*\(|\.clear\s*\(/.test(code), `${n} has no storage call and no remove or clear`);
}
const types = [...src("contracts.mjs").matchAll(/ask\(\{\s*type:\s*"([^"]+)"/g)].map((m) => m[1]);
ok(types.length && types.every((t) => t === "journal/read" || t === "journal/append"), "the Contracts page asks the background only to read or append to the journal");
ok(!/browser\./.test(src("eggs.mjs")), "the eggs page calls no extension API");
for (const n of ["contracts.html", "eggs.html"]) {
  const html = src(n);
  ok(!/<script(?![^>]*\bsrc=)/.test(html) && !/\son[a-z]+=/.test(html) && !/https?:\/\//.test(html), `${n} has no inline script, no inline handler and no web address`);
}

// 9. The page draws each claim's earned grade from the case, and the add-on carries both pages.
const eggCase = readCase(raw);
ok(eggCase.claims.length > 0 && eggCase.claims.every((c) => claimMeta(c) === `Earned grade: ${c.earned_grade} \u00b7 store ${c.store}`),
  "every claim's line under its statement shows its own earned grade and store");
// The eggs page itself, run on a small stand-in DOM written here (queue job ef29f, replacing a check that the page's
// source never spells the field's name): every grade line it draws, in every store view and again after them, is
// the grade epistack printed.
{
  class Node {
    constructor(tag) { Object.assign(this, { tagName: tag, children: [], attrs: {}, listeners: {}, textContent: "", className: "", checked: false }); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    addEventListener(t, f) { (this.listeners[t] ||= []).push(f); }
    append(...xs) { for (const x of xs) this.children.push(x); }
    replaceChildren() { this.children = []; }
    all() { return [this, ...this.children.flatMap((c) => (c instanceof Node ? c.all() : []))]; }
  }
  const byId = Object.fromEntries(["stores", "count", "kinds", "source"].map((id) => [id, new Node("div")]));
  globalThis.document = { getElementById: (id) => byId[id] || null, createElement: (t) => new Node(t), createTextNode: (t) => t };
  const page = src("eggs.mjs")
    .replace('"../data/epistack-eggs.mjs"', JSON.stringify(pathToFileURL(join(tmp, "data", "epistack-eggs.mjs")).href))
    .replace('"./case-reader.mjs"', JSON.stringify(pathToFileURL(join(HOST, "pages", "case-reader.mjs")).href));
  await import(`data:text/javascript;base64,${Buffer.from(page).toString("base64")}`);
  const line = (c) => `Earned grade: ${c.earned_grade} \u00b7 store ${c.store}`;
  const drawn = () => byId.kinds.all().filter((n) => n.className === "meta").map((n) => n.textContent).sort();
  const want = (store) => rawClaims.filter((c) => store === "all" || c.store === store).map(line).sort();
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const radios = byId.stores.all().filter((n) => n.tagName === "input");
  const before = drawn();
  ok(before.length === rawClaims.length && same(before, want("all")), "the eggs page, run, draws every claim's grade line as epistack printed it");
  let views = 0;
  for (const r of radios) {
    r.checked = true;
    for (const f of r.listeners.change || []) f();
    if (same(drawn(), want(r.attrs.value))) views++;
  }
  ok(radios.length === 4 && views === radios.length, "each store view draws the grades of that store's claims unchanged");
  for (const f of radios[0].listeners.change || []) f(); // back to all stores
  ok(same(drawn(), want("all")) && same(drawn(), before), "after every view, the all-stores view draws the same grades as at first");
}
generate();
const packaged = packageFiles().map((f) => f.name ?? f);
ok(["data/contracts.mjs", "data/epistack-eggs.mjs"].every((n) => packaged.includes(n)), "the add-on package lists both data modules after generate()");
const index = src("index.html");
ok(/href="contracts\.html"/.test(index) && /href="eggs\.html"/.test(index), "the index page links the Contracts page and the eggs case");

rmSync(tmp, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
