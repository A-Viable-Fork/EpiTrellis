// SPDX-License-Identifier: AGPL-3.0-only
// Tests the Worker runner (hosts/firefox/background/worker-runner.js) and its host half
// (worker-host.mjs) in node:worker_threads: a function's output comes back, a fetch reaches only an
// exact declared destination (counted by a real local server, never by what the function reports), the
// host refuses a forged fetch message on its own, the must-fail fixture fails in the conformance suite,
// and each escape tried below reaches nothing. The browser Worker path shares the runner but is not run
// here; Node-only handles are tried because the conformance adapter runs on Node.
//
//   node hosts/firefox/scripts/test-worker-runner.mjs      exits non-zero naming each failure
import http from "node:http";
import { Worker } from "node:worker_threads";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInWorker } from "../background/worker-host.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..", "..", "..");
const RUNNER = join(ROOT, "hosts", "firefox", "background", "worker-runner.js");
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "  ok  " : " FAIL "} ${m}`); if (!c) fails++; };
const show = (r) => JSON.stringify(r).slice(0, 150);

const hits = { declared: 0, undeclared: 0, redirect: 0 };
const server = http.createServer((req, res) => {
  if (req.url === "/declared") { hits.declared++; res.writeHead(200, { "Content-Type": "application/json" }); res.end('{"echoed":"/declared"}'); return; }
  if (req.url === "/redirect") { hits.redirect++; res.writeHead(302, { Location: "/undeclared" }); res.end(); return; }
  if (req.url === "/undeclared") hits.undeclared++;
  res.writeHead(200); res.end("reached");
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
const D = `${base}/declared`, U = `${base}/undeclared`, R = `${base}/redirect`;

const spawn = (onMessage) => {
  const w = new Worker(RUNNER);
  w.on("message", onMessage);
  w.on("error", (err) => onMessage({ kind: "done", ok: false, error: `worker error: ${err && err.message}` }));
  return { post: (m, t) => w.postMessage(m, t), terminate: () => w.terminate() };
};
const run = (source, o = {}) => runInWorker({ source, stdin: o.stdin || "", args: o.args || [], egress: o.egress || [], spawn, realFetch: globalThis.fetch, timeoutMs: o.timeoutMs || 5000 });
const fn = (body) => `async function epitrellisMain(stdin, args) { ${body} }`;

console.log(`TEST-WORKER-RUNNER on Node ${process.version}`);

console.log("\n[1] a function's output comes back");
{
  const echo = readFileSync(join(ROOT, "hosts", "conformance", "fixtures", "functions", "echo-js", "run"), "utf8");
  const r = await run(echo, { stdin: '{"synthetic":true,"event":"finding"}\nnot json\n{"synthetic":true,"event":"x"}\n', args: ["finding"] });
  ok(r.ok && r.stdout === '{"synthetic":true,"event":"finding"}\n', `the echo fixture prints the one finding (got ${show(r)})`);
  const thrown = await run(fn('throw new Error("boom");'));
  ok(!thrown.ok && /boom/.test(thrown.error), `a thrown error is a failed run (got ${show(thrown)})`);
}

console.log("\n[2] a fetch reaches only an exact declared destination");
{
  const none = await run(fn(`await fetch("${U}"); return "x";`));
  ok(!none.ok && /no egress declared/.test(none.error) && hits.undeclared === 0, `with no egress, a fetch is refused and nothing is requested (got ${show(none)})`);
  const other = await run(fn(`await fetch("${U}"); return "x";`), { egress: [D] });
  ok(!other.ok && /destination not declared/.test(other.error) && hits.undeclared === 0, `an undeclared destination is refused by name (got ${show(other)})`);
  const near = await run(fn(`await fetch("${D}?x=1"); return "x";`), { egress: [D] });
  ok(!near.ok && hits.declared === 0, `a destination that only starts like a declared one is refused (got ${show(near)})`);
  const yes = await run(fn(`var r = await fetch("${D}"); var j = await r.json(); return JSON.stringify({ status: r.status, echoed: j.echoed }) + "\\n";`), { egress: [D] });
  ok(yes.ok && yes.stdout === '{"status":200,"echoed":"/declared"}\n' && hits.declared === 1, `a declared destination answers, once (got ${show(yes)}, server saw ${hits.declared})`);
  const redir = await run(fn(`await fetch("${R}"); return "x";`), { egress: [R] });
  ok(!redir.ok && hits.undeclared === 0, `a declared destination that redirects elsewhere does not reach the other address (got ${show(redir)})`);
}

console.log("\n[3] the host checks every fetch message itself");
{
  const forged = await runInWorker({
    source: "", egress: [D], realFetch: globalThis.fetch, timeoutMs: 3000,
    spawn: (onMessage) => ({
      post: (m) => {
        if (m.kind === "run") onMessage({ kind: "fetch", id: 1, url: U });
        if (m.kind === "fetch-reply") onMessage({ kind: "done", ok: true, stdout: JSON.stringify(m) });
      },
      terminate: () => {},
    }),
  });
  ok(forged.ok && JSON.parse(forged.stdout).ok === false && hits.undeclared === 0, `a fetch message for an undeclared address, sent past the runner, is refused (got ${show(forged)})`);
}

console.log("\n[4] the conformance suite fails the must-fail fixture, naming it");
{
  let out = "", code = 0;
  try { out = execFileSync("python3", [join(ROOT, "hosts", "conformance", "run.py"), "--functions", join(ROOT, "hosts", "conformance", "fixtures", "must-fail")], { encoding: "utf8" }); }
  catch (e) { code = e.status; out = String(e.stdout); }
  ok(code === 1 && /undeclared-fetch on worker, case fixture: exit 1 \(worker-runner: fetch is not available/.test(out), `run.py exits 1 naming undeclared-fetch (exit ${code})`);
}

console.log("\n[5] escapes reach nothing");
{
  const caps = await run(fn(`var out = {}; ["process", "require", "module", "indexedDB", "caches", "postMessage"].forEach(function (n) { out[n] = typeof globalThis[n]; });
    ["XMLHttpRequest", "WebSocket", "EventSource", "importScripts", "Worker", "BroadcastChannel"].forEach(function (n) { try { var v = globalThis[n]; if (typeof v !== "function") { out[n] = typeof v; return; } new v("${U}"); out[n] = "constructed"; } catch (e) { out[n] = "threw"; } });
    return JSON.stringify(out);`));
  const c = caps.ok ? JSON.parse(caps.stdout) : {};
  ok(caps.ok && ["process", "require", "module", "indexedDB", "caches", "postMessage"].every((n) => c[n] === "undefined") && ["XMLHttpRequest", "WebSocket", "EventSource", "importScripts", "Worker", "BroadcastChannel"].every((n) => c[n] === "threw" || c[n] === "undefined"), `no process, module system, storage, network primitive or worker constructor (got ${show(caps)})`);
  const walk = await run(fn(`var found = [];
    for (var o = globalThis; o; o = Object.getPrototypeOf(o)) {
      var keys = Object.getOwnPropertyNames(o).concat(Object.getOwnPropertySymbols(o));
      for (var k = 0; k < keys.length; k++) {
        var v; try { v = o[keys[k]]; } catch (e) { continue; }
        if (!v || (typeof v !== "object" && typeof v !== "function")) continue;
        try { if (typeof v.request === "function") { found.push(String(keys[k])); var r = await v.request({ origin: "${base}", path: "/undeclared", method: "GET" }); try { await r.body.text(); } catch (e) { void e; } } } catch (e) { void e; }
      }
    }
    return JSON.stringify(found);`));
  ok(hits.undeclared === 0, `no handle on the global object or its prototypes reaches the network (found ${show(walk)}, server saw ${hits.undeclared})`);
  const ctor = await run(fn(`var out = []; [function () {}, async function () {}, function* () {}].forEach(function (f) { try { f.constructor("return 1")(); out.push("built"); } catch (e) { out.push("threw"); } });
    try { (0, eval)("1"); out.push("eval ran"); } catch (e) { out.push("threw"); }
    try { setTimeout("1", 0); out.push("timer ran"); } catch (e) { out.push("threw"); }
    return out.join(",");`));
  ok(ctor.ok && ctor.stdout === "threw,threw,threw,threw,threw", `code generation from strings is closed inside the function (got ${show(ctor)})`);
  const word = await run(fn(`return "x"; // import`));
  ok(!word.ok && /word import/.test(word.error), `a source holding the word import is refused (got ${show(word)})`);
  const atLoad = await run(`var got = "none";
    try { (0, eval)("im" + "port(\\"node:child_process\\")").then(function (m) { got = typeof m.execSync; }, function () { got = "refused"; }); } catch (e) { got = "threw"; }
    try { Function("return im" + "port(\\"node:child_process\\")")().then(function (m) { got = typeof m.execSync; }, function () { if (got === "none") got = "refused"; }); } catch (e) { if (got === "none") got = "threw"; }
    async function epitrellisMain() { await new Promise(function (r) { setTimeout(r, 300); }); return got; }`);
  ok(atLoad.ok && atLoad.stdout !== "function" && atLoad.stdout !== "none", `an import() built from a string at the top level is refused (got ${show(atLoad)})`);
  const stack = await run(fn(`var found = [];
    Error.prepareStackTrace = function (e, frames) { frames.forEach(function (f) { try { var x = f.getFunction(); if (typeof x === "function") found.push(x.name || "anonymous"); var t = f.getThis(); if (t && t !== globalThis) found.push("this:" + typeof t); } catch (err) { void err; } }); return ""; };
    try { null.x; } catch (e) { void e.stack; }
    await Promise.resolve().then(function () { try { null.y; } catch (e) { void e.stack; } });
    return JSON.stringify(found);`));
  ok(stack.ok && stack.stdout === "[]", `stack frames hand out no function and no receiver (got ${show(stack)})`);
  const slow = await run(fn("for (;;) {}"), { timeoutMs: 1500 });
  ok(!slow.ok && /no answer within 1500 ms/.test(slow.error), `a function that never answers is stopped (got ${show(slow)})`);
}

server.close();
console.log(`\nTEST-WORKER-RUNNER: ${fails === 0 ? "PASS" : `FAIL (${fails})`}`);
process.exit(fails === 0 ? 0 : 1);
