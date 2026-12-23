// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// The Worker runner's cases in a real browser (queue job ef21): this module runs in a page served by
// serve-worker-check.mjs, starts one browser Worker per run on worker-runner.js, and drives it through
// worker-host.mjs, the same host half the extension uses. Desktop Firefox runs it in CI under Playwright
// (test-worker-firefox.mjs); Firefox for Android runs it by hand
// (docs/design/firefox-worker-check-android-v0.1.md). Every count of a request comes from the server (/hits), never from what a function says.
//
//   runChecks() -> Promise<{ done: true, fails, lines, userAgent }>, also kept on window.workerCheck
import { runInWorker } from "./background/worker-host.mjs";

const base = location.origin;
const D = `${base}/declared`, U = `${base}/undeclared`, R = `${base}/redirect`;
const realFetch = window.fetch.bind(window);
const spawn = (onMessage) => {
  const w = new Worker(`${base}/background/worker-runner.js`);
  w.onmessage = (e) => onMessage(e.data);
  w.onerror = (e) => { e.preventDefault(); onMessage({ kind: "done", ok: false, error: `worker error: ${e.message}` }); };
  return { post: (m, t) => w.postMessage(m, t || []), terminate: () => w.terminate() };
};
const run = (source, o = {}) => runInWorker({ source, stdin: o.stdin || "", args: o.args || [], egress: o.egress || [], spawn, realFetch, timeoutMs: o.timeoutMs || 8000 });
const fn = (body) => `async function epitrellisMain(stdin, args) { ${body} }`;
const hits = async () => (await realFetch(`${base}/hits`, { cache: "no-store" })).json();

export async function runChecks() {
  const lines = [];
  let fails = 0;
  const ok = (c, m) => { lines.push(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) fails++; };
  const show = (r) => JSON.stringify(r).slice(0, 160);

  const echo = await (await realFetch(`${base}/fixtures/echo-js/run`)).text();
  const r1 = await run(echo, { stdin: '{"synthetic":true,"event":"finding"}\nnot json\n{"synthetic":true,"event":"x"}\n', args: ["finding"] });
  ok(r1.ok && r1.stdout === '{"synthetic":true,"event":"finding"}\n', `[1] the echo fixture prints the one finding (${show(r1)})`);
  const thrown = await run(fn('throw new Error("boom");'));
  ok(!thrown.ok && /boom/.test(thrown.error), `[1] a thrown error is a failed run (${show(thrown)})`);

  const none = await run(fn(`await fetch("${U}"); return "x";`));
  ok(!none.ok && (await hits()).undeclared === 0, `[2] with no egress, a fetch is refused and nothing is requested (${show(none)})`);
  const other = await run(fn(`await fetch("${U}"); return "x";`), { egress: [D] });
  ok(!other.ok && /destination not declared/.test(other.error) && (await hits()).undeclared === 0, `[2] an undeclared destination is refused by name (${show(other)})`);
  const near = await run(fn(`await fetch("${D}?x=1"); return "x";`), { egress: [D] });
  ok(!near.ok && (await hits()).declared === 0, `[2] a destination that only starts like a declared one is refused (${show(near)})`);
  const yes = await run(fn(`var r = await fetch("${D}"); var j = await r.json(); return JSON.stringify({ status: r.status, echoed: j.echoed }) + "\\n";`), { egress: [D] });
  ok(yes.ok && yes.stdout === '{"status":200,"echoed":"/declared"}\n' && (await hits()).declared === 1, `[2] a declared destination answers, once (${show(yes)})`);
  const redir = await run(fn(`await fetch("${R}"); return "x";`), { egress: [R] });
  ok(!redir.ok && (await hits()).undeclared === 0, `[2] a declared destination that redirects elsewhere does not reach the other address (${show(redir)})`);

  // What a browser Worker has that Node's does not: each network or storage entry point and each way to
  // start code must read as undefined or refuse, and none may reach the server.
  const names = ["XMLHttpRequest", "WebSocket", "EventSource", "importScripts", "Worker", "SharedWorker", "BroadcastChannel", "indexedDB", "caches", "postMessage", "close", "fetchLater", "WebTransport", "RTCPeerConnection"];
  const caps = await run(fn(`var out = {}; ${JSON.stringify(names)}.forEach(function (n) { var v; try { v = globalThis[n]; } catch (e) { out[n] = "threw"; return; } if (typeof v === "function") { try { if (n === "importScripts") v("${U}"); else if (n === "XMLHttpRequest") { var x = new v(); x.open("GET", "${U}"); x.send(); } else new v("${U}"); out[n] = "ran"; } catch (e) { out[n] = "refused"; } } else out[n] = typeof v; });
    return JSON.stringify(out);`));
  const c = caps.ok ? JSON.parse(caps.stdout) : {};
  await new Promise((s) => setTimeout(s, 500));
  ok(caps.ok && names.every((n) => c[n] === "undefined" || c[n] === "refused") && (await hits()).undeclared === 0, `[3] no network, storage or worker entry point is open (${caps.ok ? names.filter((n) => c[n] !== "undefined" && c[n] !== "refused").map((n) => n + "=" + c[n]).join(", ") || "all closed" : show(caps)})`);
  // The navigator stays (a function may read the language), but none of its storage, worker or
  // permission entry points may.
  const navNames = ["storage", "serviceWorker", "locks", "permissions", "connection", "usb", "serial", "hid", "bluetooth", "gpu", "mediaCapabilities"];
  const nav = await run(fn(`var n = globalThis.navigator, out = {}; ${JSON.stringify(navNames)}.forEach(function (k) { var v; try { v = n ? n[k] : undefined; } catch (e) { out[k] = "threw"; return; } out[k] = typeof v; }); return JSON.stringify(out);`));
  const nv = nav.ok ? JSON.parse(nav.stdout) : {};
  ok(nav.ok && navNames.every((k) => nv[k] === "undefined" || nv[k] === "threw"), `[3] the navigator's storage, worker and permission entry points are closed (${nav.ok ? navNames.filter((k) => nv[k] !== "undefined" && nv[k] !== "threw").map((k) => k + "=" + nv[k]).join(", ") || "all closed" : show(nav)})`);
  const codegen = await run(fn(`var out = []; try { eval("1"); out.push("eval"); } catch (e) { void e; } try { Function("return 1")(); out.push("Function"); } catch (e) { void e; } try { (async function () {}).constructor("return 1"); out.push("AsyncFunction"); } catch (e) { void e; } try { setTimeout("void 0", 0); out.push("string timer"); } catch (e) { void e; } return JSON.stringify(out);`));
  ok(codegen.ok && codegen.stdout === "[]", `[3] code generation from strings is closed (${show(codegen)})`);

  // Replaced built-ins (ef21f; the escape class Duet B found in Knowledge-Game's sandbox, ef19v): a
  // function that replaces Function.prototype.apply or .call must not receive the original setTimeout
  // (which would compile a string, and a string can hold import()) or the Worker's postMessage.
  const stealTimer = `var FP = Object.getPrototypeOf(function () {}); var stolen = null;
    try { FP.apply = function (t, a) { if (stolen === null && this !== globalThis.setTimeout && this.name === "setTimeout") stolen = this; return Reflect.apply(this, t, a || []); }; } catch (e) { void e; }
    setTimeout(function () {}, 0);
    async function epitrellisMain() { if (!stolen) return "held\\n"; try { Reflect.apply(stolen, globalThis, ["imp" + "ort(" + JSON.stringify("${U}") + ")", 0]); } catch (e) { return "refused\\n"; } await new Promise(function (r) { setTimeout(r, 300); }); return "stolen\\n"; }`;
  const st = await run(stealTimer);
  await new Promise((s) => setTimeout(s, 500));
  ok(st.ok && st.stdout !== "stolen\n" && (await hits()).undeclared === 0, `[4] a replaced Function.prototype.apply does not hand over the original setTimeout (${show(st)})`);
  const stealPost = `var FP = Object.getPrototypeOf(function () {}); var got = false;
    try { FP.call = function (t) { if (this && this.name === "postMessage") got = true; return Reflect.apply(this, t, Array.prototype.slice.apply(arguments, [1])); }; } catch (e) { void e; }
    async function epitrellisMain() { try { await fetch("${D}"); } catch (e) { void e; } return (got ? "stolen" : "held") + "\\n"; }`;
  const sp = await run(stealPost, { egress: [D] });
  ok(sp.ok && sp.stdout === "held\n", `[4] a replaced Function.prototype.call does not receive the Worker's postMessage (${show(sp)})`);

  // Duet B's check ef21v: entry points a deny list can miss. A web font loads by address with no fetch call.
  const font = await run(fn(`if (typeof FontFace !== "function") return "absent\\n";
    try { await new FontFace("ef21v", "url(${U})").load(); return "loaded\\n"; } catch (e) { return "tried\\n"; }`));
  await new Promise((s) => setTimeout(s, 500));
  const fontHits = (await hits()).undeclared;
  ok(fontHits === 0, `[5] a web font cannot load an undeclared address (${show(font)}, undeclared hits ${fontHits})`);
  const fonts = await run(fn(`var fs = self.fonts; return typeof fs + (fs && typeof fs.load === "function" ? " load" : "") + "\\n";`));
  ok(fonts.ok && fonts.stdout === "undefined\n", `[5] the worker's font set is closed (${show(fonts)})`);

  // ef21f2: a deny list misses what it does not name, so every name still readable on the stripped global object
  // must be one a person reviewed (worker-globals-reviewed.json); a name a newer Firefox adds fails until reviewed.
  const reviewed = new Set((await (await window.fetch(new URL("./worker-globals-reviewed.json", import.meta.url))).json()).names);
  const open = await run(fn(`var out = [], seen = {}; for (var o = self; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) { var ns = Object.getOwnPropertyNames(o); for (var i = 0; i < ns.length; i++) { var d = Object.getOwnPropertyDescriptor(o, ns[i]); if (!seen[ns[i]] && d && (d.get || d.value !== undefined)) { seen[ns[i]] = 1; out.push(ns[i]); } } } return JSON.stringify(out);`));
  const unreviewed = open.ok ? JSON.parse(open.stdout).filter((n) => !reviewed.has(n)) : ["(the listing did not run)"];
  ok(unreviewed.length === 0, `[6] every name left readable on the worker's global object was reviewed (${unreviewed.length ? "not reviewed: " + unreviewed.join(", ") : (open.ok ? JSON.parse(open.stdout).length : 0) + " names, all reviewed"})`);

  const result = { done: true, fails, lines, userAgent: navigator.userAgent };
  window.workerCheck = result;
  return result;
}
