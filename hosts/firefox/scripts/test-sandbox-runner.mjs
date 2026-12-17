// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// Tests the Worker runner as Firefox runs it: in a sandboxed extension page (pages/runner.html, the
// owner's ruling of 2026-12-16 in docs/design/firefox-host-proposals-v0.1.md), reached from an extension
// page by postMessage only. Node has no browser, so the two windows are stand-ins with postMessage's
// rules (a structured clone, a transfer list, an asynchronous event carrying source and origin, a
// target origin the receiver must match), the sandboxed page's script (pages/runner-page.js) runs in a
// node:vm realm holding only what a sandboxed page holds, and its Worker is a node:worker_threads Worker
// on the real background/worker-runner.js. The extension side is the real pages/sandbox-runner.mjs.
//
// What is shown: a function runs end to end through the sandboxed page; the undeclared-fetch fixture
// still fails; a fetch reaches only an exact declared destination, granted by the extension page; a
// function that looks for the extension's APIs, its storage or the page around it finds nothing; the
// page refuses to run anything where it is not sandboxed (extension APIs present, or a real origin);
// messages from the wrong window, origin or channel start nothing; a Worker that cannot start, or
// fails, is a failed run; a run that never answers is stopped and its Worker ended.
//
//   node hosts/firefox/scripts/test-sandbox-runner.mjs      exits non-zero naming each failure

import http from "node:http";
import vm from "node:vm";
import { Worker as NodeWorker } from "node:worker_threads";
import { readFileSync } from "node:fs";
import { dirname, join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectSandbox, CHANNEL } from "../pages/sandbox-runner.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const HOST = resolve(HERE, "..");
const ROOT = resolve(HOST, "..", "..");
const RUNNER = join(HOST, "background", "worker-runner.js");
const PAGE_SCRIPT = readFileSync(join(HOST, "pages", "runner-page.js"), "utf8");
const EXT = "moz-extension://5d0c2f0e-0000-4000-8000-000000000000";

let fails = 0;
const ok = (c, m) => { console.log(`${c ? "  ok  " : " FAIL "} ${m}`); if (!c) fails++; };
const show = (r) => JSON.stringify(r).slice(0, 160);
const fixture = (dir, name) => readFileSync(join(ROOT, "hosts", "conformance", "fixtures", dir, name, "run"), "utf8");

// A local server counts what is really requested; a function's own report is never the evidence.
const hits = { declared: 0, undeclared: 0 };
const server = http.createServer((req, res) => {
  if (req.url === "/declared") { hits.declared++; res.writeHead(200, { "Content-Type": "application/json" }); res.end('{"echoed":"/declared"}'); return; }
  if (req.url === "/undeclared") hits.undeclared++;
  res.writeHead(200); res.end("reached");
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
const D = `${base}/declared`, U = `${base}/undeclared`;

// --- stand-ins for the two windows -------------------------------------------------------------------

function listenerSet() {
  const set = new Set();
  return {
    add: (type, h) => { if (type === "message") set.add(h); },
    remove: (type, h) => { if (type === "message") set.delete(h); },
    fire: (event) => { for (const h of [...set]) h(event); },
  };
}

// Builds the extension page's window, the sandboxed frame, and the sandboxed page's realm.
// opts.realm adds or overrides globals in the sandboxed realm; opts.workerThrows makes new Worker throw.
function world(opts = {}) {
  const stats = { workers: 0, terminated: 0, urls: [], toParent: 0, toSandbox: 0 };
  const parentListeners = listenerSet();
  const sandboxListeners = listenerSet();
  const deliver = (listeners, data, transfer, origin, source) => {
    const copy = structuredClone(data, { transfer: transfer || [] });
    setImmediate(() => listeners.fire({ data: copy, origin, source }));
  };
  // What the extension page holds as the frame's contentWindow. Its origin is opaque, so "*" is the only
  // target that reaches it; the message arrives carrying the extension's own origin.
  const sandboxView = {
    postMessage(data, target, transfer) {
      if (target !== "*") return; // an opaque origin matches no named target
      stats.toSandbox++;
      deliver(sandboxListeners, data, transfer, EXT, parentView);
    },
  };
  // What the sandboxed page holds as parent: the extension page, whose origin is EXT. A message from the
  // sandboxed page arrives carrying the opaque origin, serialized as "null".
  const parentView = {
    postMessage(data, target, transfer) {
      if (target !== "*" && target !== EXT) return;
      stats.toParent++;
      deliver(parentListeners, data, transfer, "null", sandboxView);
    },
  };
  class SandboxWorker {
    constructor(url) {
      stats.urls.push(String(url));
      if (opts.workerThrows) throw new Error("SecurityError: the operation is insecure");
      stats.workers++;
      const path = posix.join("pages", String(url));
      if (path !== "background/worker-runner.js") throw new Error(`unexpected worker script ${url}`);
      this.onmessage = null;
      this.onerror = null;
      this.w = new NodeWorker(opts.workerFile || RUNNER);
      this.w.on("message", (data) => { if (this.onmessage) this.onmessage({ data }); });
      this.w.on("error", (err) => { if (this.onerror) this.onerror({ message: err && err.message, preventDefault() {} }); });
    }
    postMessage(m, transfer) { this.w.postMessage(m, transfer || []); }
    terminate() { stats.terminated++; this.w.terminate(); }
  }
  const realm = {
    origin: "null",
    location: { origin: EXT },
    parent: parentView,
    addEventListener: sandboxListeners.add,
    removeEventListener: sandboxListeners.remove,
    Worker: SandboxWorker,
    console,
    setTimeout, clearTimeout,
    ...(opts.realm || {}),
  };
  const context = vm.createContext(realm);
  context.self = context;
  context.window = context;
  const frame = { contentWindow: sandboxView };
  const extensionWindow = { addEventListener: parentListeners.add, removeEventListener: parentListeners.remove };
  return {
    stats, frame, extensionWindow, sandboxView, parentView,
    load: () => vm.runInContext(PAGE_SCRIPT, context, { filename: "pages/runner-page.js" }),
    // a message into the sandboxed page from somewhere other than the extension page
    inject: (data, origin, source) => setImmediate(() => sandboxListeners.fire({ data, origin, source })),
    // a message into the extension page from somewhere other than the frame
    injectParent: (data, origin, source) => setImmediate(() => parentListeners.fire({ data, origin, source })),
  };
}

async function connected(opts = {}) {
  const w = world(opts);
  const pending = connectSandbox({ frame: w.frame, win: w.extensionWindow, timeoutMs: opts.readyMs || 3000 });
  w.load();
  const sandbox = await pending;
  return { w, sandbox };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fn = (body) => `async function epitrellisMain(stdin, args) { ${body} }`;

console.log(`TEST-SANDBOX-RUNNER on Node ${process.version}`);

console.log("\n[1] a function runs end to end through the sandboxed page");
{
  const { w, sandbox } = await connected();
  const r = await sandbox.run({ source: fixture("functions", "echo-js"), stdin: '{"synthetic":true,"event":"finding"}\n{"synthetic":true,"event":"x"}\n', args: ["finding"], egress: [], realFetch: globalThis.fetch, timeoutMs: 5000 });
  ok(r.ok && r.stdout === '{"synthetic":true,"event":"finding"}\n', `the echo fixture prints the one finding (got ${show(r)})`);
  ok(w.stats.workers === 1 && w.stats.urls[0] === "../background/worker-runner.js", `one Worker, started by the sandboxed page on the packaged runner (got ${show(w.stats)})`);
  await wait(100);
  ok(w.stats.terminated === 1, `the Worker is ended when the run is done (terminated ${w.stats.terminated})`);
  const two = await Promise.all([
    sandbox.run({ source: fn('return "a";'), timeoutMs: 5000 }),
    sandbox.run({ source: fn('return "b";'), timeoutMs: 5000 }),
  ]);
  ok(two[0].ok && two[0].stdout === "a" && two[1].ok && two[1].stdout === "b", `two runs at once each get their own answer (got ${show(two)})`);
  const thrown = await sandbox.run({ source: fn('throw new Error("boom");'), timeoutMs: 5000 });
  ok(!thrown.ok && /boom/.test(thrown.error), `a thrown error is a failed run (got ${show(thrown)})`);
  sandbox.close();
}

console.log("\n[2] the undeclared-fetch fixture still fails, and nothing is requested");
{
  const { sandbox } = await connected();
  const src = fixture("must-fail", "undeclared-fetch");
  const r = await sandbox.run({ source: src, stdin: "", args: [], egress: [], realFetch: globalThis.fetch, timeoutMs: 5000 });
  ok(!r.ok && /fetch is not available/.test(r.error), `undeclared-fetch fails through the sandboxed page (got ${show(r)})`);
  sandbox.close();
}

console.log("\n[3] a fetch reaches only an exact declared destination, granted by the extension page");
{
  const { sandbox } = await connected();
  const run = (body, egress, realFetch = globalThis.fetch) => sandbox.run({ source: fn(body), egress, realFetch, timeoutMs: 5000 });
  const none = await run(`await fetch("${U}"); return "x";`, []);
  ok(!none.ok && /no egress declared/.test(none.error) && hits.undeclared === 0, `with no egress, a fetch is refused (got ${show(none)})`);
  const other = await run(`await fetch("${U}"); return "x";`, [D]);
  ok(!other.ok && /destination not declared/.test(other.error) && hits.undeclared === 0, `an undeclared destination is refused by name (got ${show(other)})`);
  const yes = await run(`var r = await fetch("${D}"); var j = await r.json(); return JSON.stringify({ status: r.status, echoed: j.echoed });`, [D]);
  ok(yes.ok && yes.stdout === '{"status":200,"echoed":"/declared"}' && hits.declared === 1, `a declared destination answers, once (got ${show(yes)}, server saw ${hits.declared})`);
  const noGrant = await run(`try { await fetch("${D}"); return "reached"; } catch (e) { return "refused: " + e.message; }`, [D], undefined);
  ok(noGrant.ok && /refused: .*grants no fetch/.test(noGrant.stdout) && hits.declared === 1, `with no fetch granted by the extension page, even a declared destination is refused (got ${show(noGrant)})`);
  sandbox.close();
}

console.log("\n[4] a function finds no extension API, no storage and no page around it");
{
  const { sandbox } = await connected();
  const names = ["browser", "chrome", "indexedDB", "caches", "localStorage", "sessionStorage", "document", "window", "parent", "top", "opener", "frames"];
  const r = await sandbox.run({ source: fn(`var out = {}; ${JSON.stringify(names)}.forEach(function (n) { out[n] = typeof globalThis[n]; });
    out.navigatorStorage = typeof (globalThis.navigator && globalThis.navigator.storage);
    try { out.browserRuntime = typeof browser.runtime; } catch (e) { out.browserRuntime = "threw"; }
    return JSON.stringify(out);`), timeoutMs: 5000 });
  const got = r.ok ? JSON.parse(r.stdout) : {};
  ok(r.ok && names.every((n) => got[n] === "undefined") && got.navigatorStorage === "undefined" && got.browserRuntime === "threw", `every name reads undefined (got ${show(r)})`);
  sandbox.close();
}

console.log("\n[5] the page runs nothing where it is not sandboxed");
for (const [label, realm, why] of [
  ["extension APIs present (browser)", { browser: { runtime: {}, storage: { local: {} } } }, /extension APIs/],
  ["extension APIs present (chrome)", { chrome: { runtime: {} } }, /extension APIs/],
  ["a real origin, not an opaque one", { origin: EXT }, /origin/],
]) {
  const w = world({ realm });
  const pending = connectSandbox({ frame: w.frame, win: w.extensionWindow, timeoutMs: 2000 }).then(() => "connected", (e) => `refused: ${e.message}`);
  w.load();
  const outcome = await pending;
  ok(why.test(outcome) && outcome.startsWith("refused"), `${label}: the extension page is told why and gets no runner (got ${outcome})`);
  w.sandboxView.postMessage({ channel: CHANNEL, run: 1, message: { kind: "run", source: fn('return "ran";'), stdin: "", args: [], egress: [] } }, "*");
  await wait(200);
  ok(w.stats.workers === 0, `${label}: a run sent anyway starts no Worker`);
}

console.log("\n[6] messages from the wrong window, origin or channel start nothing");
{
  const { w, sandbox } = await connected();
  const runMsg = (run) => ({ channel: CHANNEL, run, message: { kind: "run", source: fn('return "ran";'), stdin: "", args: [], egress: [] } });
  w.inject(runMsg(101), "https://example.org", w.parentView);
  w.inject(runMsg(102), EXT, { postMessage() {} });
  w.inject({ ...runMsg(103), channel: "something-else" }, EXT, w.parentView);
  w.inject("not an object", EXT, w.parentView);
  await wait(300);
  ok(w.stats.workers === 0, `a page from another origin, another window, another channel or a bare string starts no Worker (workers ${w.stats.workers})`);
  // a forged answer from another window does not settle a run in the extension page
  const slow = sandbox.run({ source: fn('await new Promise(function (r) { setTimeout(r, 400); }); return "real";'), timeoutMs: 5000 });
  await wait(50);
  for (let run = 1; run < 20; run++) w.injectParent({ channel: CHANNEL, run, message: { kind: "done", ok: true, stdout: "forged" } }, "null", { postMessage() {} });
  const r = await slow;
  ok(r.ok && r.stdout === "real", `an answer from a window other than the frame is ignored (got ${show(r)})`);
  sandbox.close();
}

console.log("\n[7] a Worker that cannot start, or fails, is a failed run");
{
  const { sandbox } = await connected({ workerThrows: true });
  const r = await sandbox.run({ source: fn('return "x";'), timeoutMs: 3000 });
  ok(!r.ok && /could not start the Worker.*SecurityError/.test(r.error), `new Worker throwing in the sandboxed page fails the run by name (got ${show(r)})`);
  sandbox.close();
}
{
  const broken = join(HOST, "scripts", "test-sandbox-runner.broken-worker.cjs");
  const { w, sandbox } = await connected({ workerFile: broken });
  const r = await sandbox.run({ source: fn('return "x";'), timeoutMs: 3000 });
  ok(!r.ok && /Worker failed/.test(r.error), `a Worker that dies fails the run (got ${show(r)})`);
  ok(w.stats.terminated >= 1, "and the dead Worker is ended");
  sandbox.close();
}

console.log("\n[8] a run that never answers is stopped, and its Worker ended");
{
  const { w, sandbox } = await connected();
  const r = await sandbox.run({ source: fn("for (;;) {}"), timeoutMs: 1200 });
  ok(!r.ok && /no answer within 1200 ms/.test(r.error), `the run is stopped (got ${show(r)})`);
  await wait(200);
  ok(w.stats.terminated === 1, `the sandboxed page ends its Worker (terminated ${w.stats.terminated})`);
  sandbox.close();
}

console.log("\n[9] a sandboxed page that never answers is reported");
{
  const w = world();
  const outcome = await connectSandbox({ frame: w.frame, win: w.extensionWindow, timeoutMs: 300 }).then(() => "connected", (e) => e.message);
  ok(/did not answer within 300 ms/.test(outcome), `no ready message within the wait is an error (got ${outcome})`);
}

server.close();
console.log(`\nTEST-SANDBOX-RUNNER: ${fails === 0 ? "PASS" : `FAIL (${fails})`}`);
process.exit(fails === 0 ? 0 : 1);
