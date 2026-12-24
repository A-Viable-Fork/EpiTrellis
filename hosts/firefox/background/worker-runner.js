// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// The Worker runner: runs one EpiTrellis function written in JavaScript inside a Worker, the one case
// the function contract counts as subprocess isolation (ruled 2026-12-16, the Worker runtime ruling in
// docs/design/firefox-host-proposals-v0.1.md). It is a packaged file, not a blob: URL, because Firefox
// blocks blob: workers in extensions (docs/design/firefox-constraints-notes-v0.1.md). The same file runs
// in a browser Worker and, for the conformance suite, in node:worker_threads.
//
// Messages. The host posts one {kind:"run", source, stdin, args, egress}: the function's run file as
// text, its standard input as newline-delimited JSON text, its arguments as strings, and the exact
// destinations its contract header declares under egress. The runner replies {kind:"done", ok, stdout}
// or {kind:"done", ok:false, error}. The only other messages are a routed fetch, {kind:"fetch", id, url,
// init} out and {kind:"fetch-reply", id, ...} back. Nothing else crosses.
//
// A JavaScript function defines epitrellisMain(stdin, args), returning its standard output as text, or
// a promise of it. Throwing is a failed run.
//
// Isolation, following Knowledge-Game PR #55's lesson that candidate code must share no scope with any
// real capability: the runner captures what it needs (its message port, the Function constructor,
// Response, Promise) in this closure, then strips the global object, and only then builds the function
// with the Function constructor, whose body sees the global object and nothing else. Stripped: every
// network primitive (fetch becomes the routed fetch below), web fonts and notifications, every way to start another worker, the
// module system and the process object under Node, every storage entry point and the storage manager,
// and every symbol-keyed property of the global object (Node keeps its HTTP client's dispatcher under
// one, and its request() reaches any address). Each is removed from the global object and its
// prototypes and pinned non-configurable, so deleting the pin uncovers nothing. After the function is
// compiled and before its top level runs, code generation from strings is closed (eval, every
// function constructor, string timers), and a source holding the word import is refused before it is built, since import() is syntax that
// no global can remove.
//
// The browser host must allow the one Function call in the extension's content security policy, or
// run this file from a sandboxed page; which of the two is the owner's decision (the constraints note
// records both and their review risk). Nothing here assumes either.
"use strict";
(function () {
  var g = (typeof self !== "undefined") ? self : globalThis;
  var isNode = typeof require === "function" && typeof process === "object";
  var port = isNode ? require("worker_threads").parentPort : null;
  if (isNode) {
    var nodeModule = require("node:module");
    // a second wall where this Node has it (22.15 and later); the first is the import-token refusal and
    // the closed code generation, which hold on every Node and in a browser
    if (typeof nodeModule.registerHooks === "function") {
      nodeModule.registerHooks({ resolve: function () { throw new Error("worker-runner: import is not available"); } });
    }
  }
  var DENIED = [
    "fetch", "XMLHttpRequest", "WebSocket", "EventSource", "WebTransport", "importScripts",
    "Worker", "SharedWorker", "BroadcastChannel", "process", "require", "module",
  ];
  var DENIED_STORAGE = [
    "indexedDB", "caches", "localStorage", "sessionStorage", "cookieStore", "openDatabase",
    "requestFileSystem", "webkitRequestFileSystem", "webkitRequestFileSystemSync",
    "showOpenFilePicker", "showSaveFilePicker", "showDirectoryPicker",
  ];
  // A web font loads by address with no fetch call, so the font set and the FontFace constructor are closed with the
  // network entry points (Duet B's check ef21v); a notification is a way out of the worker that no egress declares.
  var DENIED_OTHER = ["FontFace", "FontFaceSet", "FontFaceSetLoadEvent", "fonts", "Notification"];
  // Firefox 155's Worker navigator also hands out these (the Firefox check in CI, queue job ef21): the
  // service worker container, origin-wide locks, permission queries, serial ports and media queries.
  var DENIED_NAVIGATOR = [
    "storage", "storageBuckets", "serviceWorker", "locks", "permissions", "serial", "usb", "hid",
    "bluetooth", "gpu", "mediaCapabilities", "wakeLock",
  ];
  var makeFunction = g.Function;
  var ResponseCtor = g.Response;
  var PromiseCtor = g.Promise;
  // The runner's own calls never go through Function.prototype.apply or .call once a function exists:
  // it may replace them and receive the original timer or postMessage (ef21f; Knowledge-Game ef19v).
  var rApply = Reflect.apply;
  var post = port ? function (m) { port.postMessage(m); } : (function (pm) { return function (m) { rApply(pm, g, [m]); }; })(g.postMessage);
  var listen = port ? function (h) { port.on("message", h); } : (function (add) { return function (h) { rApply(add, g, ["message", function (e) { h(e.data); }]); }; })(g.addEventListener);
  var egress = null;
  var pending = {};
  var nextId = 1;
  var started = false;

  function deny(name) { return function () { throw new Error("worker-runner: " + name + " is not available"); }; }
  function pin(obj, name, value) {
    for (var o = obj; o; o = Object.getPrototypeOf(o)) {
      if (Object.prototype.hasOwnProperty.call(o, name)) {
        try { delete o[name]; } catch (e) { void e; }
        if (Object.prototype.hasOwnProperty.call(o, name)) {
          try { Object.defineProperty(o, name, { value: value, writable: false, configurable: false }); } catch (e) { void e; }
        }
      }
    }
    Object.defineProperty(obj, name, { value: value, writable: false, configurable: false, enumerable: false });
  }
  function plainHeaders(h) {
    if (!h) return undefined;
    if (typeof h.forEach === "function" && !Array.isArray(h)) { var out = {}; h.forEach(function (v, k) { out[k] = v; }); return out; }
    return h;
  }
  function routedFetch(url, init) {
    var u = String(url);
    if (!egress || egress.length === 0) { throw new Error("worker-runner: fetch is not available (no egress declared)"); }
    var listed = false; for (var ei = 0; ei < egress.length; ei++) { if (egress[ei] === u) { listed = true; break; } }
    if (!listed) { throw new Error("worker-runner: destination not declared: " + u); }
    var i = init || {};
    var req = { kind: "fetch", id: nextId++, url: u, init: { method: i.method, headers: plainHeaders(i.headers), body: typeof i.body === "string" ? i.body : undefined } };
    return new PromiseCtor(function (resolve, reject) {
      pending[req.id] = { resolve: resolve, reject: reject };
      try { post(req); } catch (e) { delete pending[req.id]; reject(e); }
    });
  }
  function answer(m) {
    var p = pending[m.id];
    if (!p) return;
    delete pending[m.id];
    if (!m.ok) { p.reject(new Error(m.error)); return; }
    var noBody = m.status === 101 || m.status === 204 || m.status === 205 || m.status === 304;
    p.resolve(new ResponseCtor(noBody ? null : m.body, { status: m.status, statusText: m.statusText, headers: m.headers }));
  }

  // strip the global object before any function byte exists in this realm
  for (var d = 0; d < DENIED.length; d++) {
    var n = DENIED[d];
    pin(g, n, n === "fetch" ? routedFetch : (n === "process" || n === "require" || n === "module") ? undefined : deny(n));
  }
  for (var st = 0; st < DENIED_STORAGE.length; st++) { pin(g, DENIED_STORAGE[st], undefined); }
  for (var ot = 0; ot < DENIED_OTHER.length; ot++) { pin(g, DENIED_OTHER[ot], undefined); }
  var nav = g.navigator;
  if (nav && (typeof nav === "object" || typeof nav === "function")) {
    for (var sn = 0; sn < DENIED_NAVIGATOR.length; sn++) { try { pin(nav, DENIED_NAVIGATOR[sn], undefined); } catch (e) { void e; } }
  }
  var syms = Object.getOwnPropertySymbols(g);
  for (var sy = 0; sy < syms.length; sy++) { if (syms[sy] !== Symbol.toStringTag) { try { pin(g, syms[sy], undefined); } catch (e) { void e; } } }
  try { pin(g, Symbol.for("undici.globalDispatcher.1"), undefined); } catch (e) { void e; }

  function closeCodegen() {
    var noCodegen = deny("code generation from strings");
    pin(g, "eval", noCodegen);
    pin(g, "Function", noCodegen);
    [function () {}, async function () {}, function* () {}, async function* () {}].forEach(function (f) {
      var proto = Object.getPrototypeOf(f);
      try { Object.defineProperty(proto, "constructor", { value: noCodegen, writable: false, configurable: false }); } catch (e) { void e; }
    });
    ["setTimeout", "setInterval"].forEach(function (name) {
      var orig = g[name];
      if (typeof orig !== "function") return;
      pin(g, name, function (fn) { if (typeof fn !== "function") { throw new Error("worker-runner: " + name + " with a string is not available"); } return rApply(orig, g, arguments); });
    });
  }
  function fail(err) { post({ kind: "done", ok: false, error: String((err && err.message) || err) }); }

  listen(function (data) {
    if (data && data.kind === "fetch-reply") { answer(data); return; }
    if (!data || data.kind !== "run" || started) return;
    started = true;
    egress = Array.isArray(data.egress) ? data.egress.map(String) : [];
    var source = String(data.source || "");
    if (/\bimport\b/.test(source)) { closeCodegen(); fail(new Error("worker-runner: a function source may not contain the word import")); return; }
    // a run file starts with a #! line for native execution; the Function constructor does not accept one
    if (source.slice(0, 2) === "#!") { var nl = source.indexOf("\n"); source = nl === -1 ? "" : "//" + source.slice(nl); }
    // compile, close code generation, and only then run the function's top level (which runs when the
    // compiled function is called), so top-level code never finds eval or a function constructor open
    var main, factory;
    try {
      factory = makeFunction('"use strict";\n' + source + '\n;return typeof epitrellisMain === "function" ? epitrellisMain : undefined;');
    } catch (err) { main = err; }
    closeCodegen();
    if (factory) { try { main = factory(); } catch (err) { main = err; } }
    try {
      if (main instanceof Error) throw main;
      if (typeof main !== "function") throw new Error("epitrellisMain is not defined");
      var out = main(String(data.stdin || ""), Array.isArray(data.args) ? data.args.map(String) : []);
      PromiseCtor.resolve(out).then(
        function (text) { post({ kind: "done", ok: true, stdout: text == null ? "" : String(text) }); },
        fail
      );
    } catch (err) { fail(err); }
  });
})();
