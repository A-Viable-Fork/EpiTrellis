// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// Serves the Worker check page (worker-check.html) and the six files it needs, plus the counted
// destinations its cases fetch: /declared, /undeclared, /redirect (to /undeclared) and /hits, which
// reports how often each was requested. Serves nothing else, and nothing that is not in this repository.
//
//   node hosts/firefox/scripts/serve-worker-check.mjs [--host 127.0.0.1] [--port 8765]
//     prints the page's address; --host 0.0.0.0 lets a phone on the same network open it
//   startServer({ host, port }) -> Promise<{ url, hits, close }>   (used by test-worker-firefox.mjs)
import http from "node:http";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..", "..", "..");
const FILES = {
  "/": [join(HERE, "worker-check.html"), "text/html; charset=utf-8"],
  "/worker-check.html": [join(HERE, "worker-check.html"), "text/html; charset=utf-8"],
  "/worker-check.mjs": [join(HERE, "worker-check.mjs"), "text/javascript"],
  "/worker-globals-reviewed.json": [join(HERE, "worker-globals-reviewed.json"), "application/json"],
  "/background/worker-host.mjs": [join(ROOT, "hosts", "firefox", "background", "worker-host.mjs"), "text/javascript"],
  "/background/worker-runner.js": [join(ROOT, "hosts", "firefox", "background", "worker-runner.js"), "text/javascript"],
  "/fixtures/echo-js/run": [join(ROOT, "hosts", "conformance", "fixtures", "functions", "echo-js", "run"), "text/plain; charset=utf-8"],
};

export function startServer({ host = "127.0.0.1", port = 0 } = {}) {
  const hits = { declared: 0, undeclared: 0, redirect: 0 };
  const server = http.createServer((req, res) => {
    const path = new URL(req.url, "http://x").pathname;
    const send = (code, type, body) => { res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store" }); res.end(body); };
    if (path === "/declared" && req.url === "/declared") { hits.declared++; return send(200, "application/json", '{"echoed":"/declared"}'); }
    if (path === "/declared") return send(404, "text/plain", "not this one");
    if (path === "/redirect") { hits.redirect++; res.writeHead(302, { Location: "/undeclared" }); return res.end(); }
    if (path === "/undeclared") { hits.undeclared++; return send(200, "text/plain", "reached"); }
    if (path === "/hits") return send(200, "application/json", JSON.stringify(hits));
    const f = FILES[path];
    if (!f) return send(404, "text/plain", "not served");
    send(200, f[1], readFileSync(f[0]));
  });
  return new Promise((done) => server.listen(port, host, () => {
    const a = server.address();
    done({ url: `http://${host === "0.0.0.0" ? "localhost" : host}:${a.port}/worker-check.html`, hits, close: () => server.close() });
  }));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const opt = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
  const s = await startServer({ host: opt("--host", "127.0.0.1"), port: Number(opt("--port", "8765")) });
  console.log(`Worker check page: ${s.url} (Ctrl-C to stop)`);
}
