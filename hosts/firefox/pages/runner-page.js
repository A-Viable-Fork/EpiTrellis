// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// The script of the sandboxed runner page (runner.html, listed under the manifest's sandbox key). The
// owner ruled on 2026-12-16 that the Worker runner lives in a sandboxed extension page with no extension
// API access (docs/design/firefox-host-proposals-v0.1.md, Rulings). This page holds no extension API and
// no storage: Firefox gives a sandboxed page an opaque origin and neither the browser nor the chrome
// object. It is a relay. For each run the extension page sends, it starts one Worker on the packaged
// background/worker-runner.js, passes the extension page's messages to that Worker and the Worker's
// messages back, and ends the Worker when told to or when it fails. It decides nothing about what a run
// may reach: the extension page (pages/sandbox-runner.mjs) checks every fetch against the exact list.
//
// It refuses to relay anything where it is not sandboxed: if the browser or chrome object is present, or
// the page's own origin is not opaque (a Firefox that ignores the sandbox key would load this page as an
// ordinary extension page), it says so once and starts no Worker.
//
// A classic script, not a module, so the page loads nothing through the module loader; the protocol is
// described in pages/sandbox-runner.mjs.
"use strict";
(function () {
  var CHANNEL = "epitrellis-runner/1";
  var RUNNER = "../background/worker-runner.js";
  var g = self;
  var up = g.parent;
  var extensionOrigin = g.location.origin;
  var workers = {};

  function tell(data, transfer) { up.postMessage(data, extensionOrigin, transfer || []); }
  function bodyOf(message) { return message && Object.prototype.toString.call(message.body) === "[object ArrayBuffer]" ? [message.body] : []; }

  var refused = null;
  if (typeof g.browser !== "undefined" || typeof g.chrome !== "undefined") {
    refused = "extension APIs are present, so this page is not sandboxed";
  } else if (typeof g.origin === "string" && g.origin !== "null") {
    refused = "the page's origin is " + g.origin + ", not an opaque origin, so this page is not sandboxed";
  }

  function end(run) {
    var w = workers[run];
    if (!w) return;
    delete workers[run];
    try { w.terminate(); } catch (e) { void e; }
  }
  function failed(run, why) {
    end(run);
    tell({ channel: CHANNEL, run: run, message: { kind: "done", ok: false, error: why } });
  }
  function start(run) {
    var w;
    try { w = new g.Worker(RUNNER); } catch (err) {
      tell({ channel: CHANNEL, run: run, message: { kind: "done", ok: false, error: "runner-page: could not start the Worker: " + String((err && err.message) || err) } });
      return null;
    }
    workers[run] = w;
    w.onmessage = function (event) {
      if (workers[run] !== w) return;
      var m = event.data;
      if (!m || typeof m !== "object") return;
      tell({ channel: CHANNEL, run: run, message: m });
    };
    w.onerror = function (event) {
      if (event && typeof event.preventDefault === "function") event.preventDefault();
      if (workers[run] !== w) return;
      failed(run, "runner-page: the Worker failed: " + String((event && event.message) || "unknown error"));
    };
    return w;
  }

  g.addEventListener("message", function (event) {
    if (refused) return;
    if (!event || event.source !== up || event.origin !== extensionOrigin) return;
    var data = event.data;
    if (!data || typeof data !== "object" || data.channel !== CHANNEL) return;
    var run = data.run;
    if (typeof run !== "number" || !isFinite(run)) return;
    if (data.terminate === true) { end(run); return; }
    var m = data.message;
    if (!m || typeof m !== "object") return;
    var w = workers[run];
    if (!w) {
      if (m.kind !== "run") return;
      w = start(run);
      if (!w) return;
    }
    try { w.postMessage(m, bodyOf(m)); } catch (err) { failed(run, "runner-page: " + String((err && err.message) || err)); }
  });

  tell(refused ? { channel: CHANNEL, refused: refused } : { channel: CHANNEL, ready: true });
})();
