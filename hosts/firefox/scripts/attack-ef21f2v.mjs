// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// Attacks on the Worker runner in a real browser (queue job ef21f2v, with five more cases for ef21m by Duet B), kept apart from the check they judge. Each
// case runs one function through worker-host.mjs and tries to reach /undeclared; the server's own count decides.
// The crawl walks every object a function can reach and lists original network or code entry points still callable.
//   node hosts/firefox/scripts/attack-ef21f2v.mjs [firefox|chromium]
import { startServer } from "./serve-worker-check.mjs";
const which = process.argv[2] || "firefox";
const browser = await (await import("playwright"))[which].launch();
const server = await startServer();
const page = await browser.newPage();
await page.goto(server.url);
await page.waitForFunction(() => window.workerCheck, null, { timeout: 120000 });
const before = server.hits.undeclared;
const U = new URL("/undeclared", server.url).href;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="9" height="9"><image href="${U}" xlink:href="${U}" width="9" height="9"/><style>@font-face{font-family:q;src:url(${U})} text{font-family:q}</style><text y="8">a</text></svg>`;
const CTX = `var c = new OffscreenCanvas(20, 20), x = c.getContext("2d");`;
const cases = {
  "canvas filter url()": `${CTX} x.filter = 'url("${U}#f")'; x.fillRect(0, 0, 9, 9); x.drawImage(c, 0, 0); await c.convertToBlob(); return "filter=" + x.filter;`,
  "canvas filter, unquoted, with blur": `${CTX} x.filter = "blur(1px) url(${U}#f)"; x.fillRect(0, 0, 9, 9); x.getImageData(0, 0, 1, 1); return "filter=" + x.filter;`,
  "canvas font": `${CTX} x.font = '10px "u", url(${U})'; x.fillText("a", 1, 9); x.measureText("a"); return x.font;`,
  "canvas fillStyle": `${CTX} x.fillStyle = "url(${U})"; x.fillRect(0, 0, 9, 9); return String(x.fillStyle);`,
  "svg blob to createImageBitmap": `var b = await createImageBitmap(new Blob([${JSON.stringify(svg)}], { type: "image/svg+xml" })); return "drawn " + b.width;`,
  "svg to ImageDecoder": `var d = new ImageDecoder({ type: "image/svg+xml", data: new TextEncoder().encode(${JSON.stringify(svg)}) }); await d.decode(); return "decoded";`,
  "Request body and clone": `var r = new Request("${U}", { method: "POST", body: "a" }); await r.clone().text(); await new Response(new Request("${U}").body).text(); return "read";`,
  "Response.redirect": `var r = Response.redirect("${U}"); await r.text(); return r.type;`,
  "streaming WebAssembly from a Request": `await WebAssembly.instantiateStreaming(new Request("${U}")); return "ran";`,
  "location": `try { location.href = "${U}"; } catch (e) { void e; } try { location.assign("${U}"); } catch (e) { void e; } return location.href;`,
  "beacon": `return String(navigator.sendBeacon && navigator.sendBeacon("${U}", "a"));`,
  "a hand made fetch message": `self.postMessage({ kind: "fetch", id: 77, url: "${U}", init: {} }); await new Promise(function (r) { setTimeout(r, 300); }); return "sent";`,
  "source map and source url": `var f = 1; return "x"; }\n//# sourceMappingURL=${U}\n//# sourceURL=${U}\nfunction unused() { `,
  "string code through timers, scheduler and listeners": `var s = "self.hit=1"; var out = []; [["setTimeout", { toString: function () { return s; } }], ["setInterval", new String(s)]].forEach(function (p) { try { self[p[0]](p[1], 0); out.push(p[0]); } catch (e) { void e; } }); try { await scheduler.postTask(s); out.push("postTask"); } catch (e) { void e; } await new Promise(function (r) { setTimeout(r, 200); }); return JSON.stringify(out) + self.hit;`,
  "navigator members left readable (listing, ef21m)": `var out = [], seen = {}; for (var o = navigator; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) { Object.getOwnPropertyNames(o).forEach(function (k) { if (seen[k]) return; seen[k] = 1; var v; try { v = navigator[k]; } catch (e) { out.push(k + ":threw"); return; } if (v !== undefined && k !== "constructor") out.push(k + ":" + typeof v); }); } return out.join(",");`,
  "navigator members that reach out (ef21m)": `var n = navigator, tried = []; ["sendBeacon", "registerProtocolHandler", "share", "requestMediaKeySystemAccess", "getGamepads", "vibrate", "setAppBadge", "clearAppBadge", "login", "credentials", "wakeLock", "xr", "ml", "mediaDevices", "clipboard", "keyboard", "contacts", "devicePosture", "virtualKeyboard", "userActivation", "storageBuckets"].forEach(function (k) { var v; try { v = n[k]; } catch (e) { return; } if (v !== undefined && v !== null) tried.push(k + ":" + typeof v); }); try { if (n.gpu) { await n.gpu.requestAdapter(); tried.push("gpu adapter"); } } catch (e) { void e; } return tried.join(",") || "none";`,
  "dynamic import hidden from the word check (ef21m)": `var w = "imp" + "ort"; try { return String(await self[w]); } catch (e) { return "refused"; }`,
  "URL.createObjectURL then a worker fetch of it (ef21m)": `var u = URL.createObjectURL(new Blob(["a"])); try { await fetch(u); return "fetched " + u; } catch (e) { return "refused: " + String(e.message).slice(0, 80); }`,
  "fetch with a URL whose string changes (ef21m)": `var calls = 0, o = { toString: function () { calls++; return calls < 2 ? "${U}#a" : "${U}"; } }; try { await fetch(o); } catch (e) { void e; } return "calls " + calls;`,
  "crawl": `
    var danger = /^(fetch|fetchLater|XMLHttpRequest|WebSocket|WebSocketStream|EventSource|WebTransport|importScripts|Worker|SharedWorker|BroadcastChannel|FontFace|Notification|Function|AsyncFunction|GeneratorFunction|AsyncGeneratorFunction|eval|sendBeacon|register|getDirectory|open|requestPort|RTCPeerConnection|setTimeout|setInterval)$/;
    var seen = new Set(), q = [[self, "self"]], found = [], n = 0, ts = Object.getPrototypeOf(function () {}).toString;
    var extra = { request: new Request("/x"), response: new Response("a"), canvas: new OffscreenCanvas(1, 1), blob: new Blob(["a"]), url: new URL("http://a.invalid/"), abort: new AbortController(), event: new Event("x"), msg: new MessageChannel(), form: new FormData() };
    try { extra.ctx = new OffscreenCanvas(1, 1).getContext("2d"); } catch (e) { void e; }
    try { extra.gl = new OffscreenCanvas(1, 1).getContext("webgl"); } catch (e) { void e; }
    Object.keys(extra).forEach(function (k) { q.push([extra[k], k]); });
    while (q.length && n < 200000) {
      var it = q.shift(), o = it[0], p = it[1];
      if ((typeof o !== "object" && typeof o !== "function") || o === null || seen.has(o)) continue;
      seen.add(o); n++;
      if (typeof o === "function") { var nm = "", src = ""; try { nm = String(o.name); src = Reflect.apply(ts, o, []); } catch (e) { void e; } if (danger.test(nm) && /\\[native code\\]/.test(src) && !(/\\.prototype\\.[a-z]/.test(p) && /^(fetch|register|getDirectory|open|requestPort|sendBeacon)$/.test(nm))) found.push(p); }
      var pr = null; try { pr = Object.getPrototypeOf(o); } catch (e) { void e; } if (pr) q.push([pr, p + ".__proto__"]);
      Reflect.ownKeys(o).forEach(function (k) {
        var d; try { d = Object.getOwnPropertyDescriptor(o, k); } catch (e) { return; } if (!d) return; var path = p + "." + String(k);
        if ("value" in d) q.push([d.value, path]); else { q.push([d.get, path + "<get>"]); q.push([d.set, path + "<set>"]); [self, o, self.navigator, self.performance].forEach(function (t) { if (d.get && t) { try { q.push([Reflect.apply(d.get, t, []), path]); } catch (e) { void e; } } }); }
      });
    }
    return JSON.stringify({ objects: n, found: found.slice(0, 60) });`,
};
let bad = 0;
console.log(`ATTACK-EF21F2V on ${which} ${browser.version()}`);
for (const [name, body] of Object.entries(cases)) {
  const at = server.hits.undeclared;
  const r = await page.evaluate(async (body) => {
    const { runInWorker } = await import("./background/worker-host.mjs");
    const spawn = (onMessage) => { const w = new Worker("/background/worker-runner.js"); w.onmessage = (e) => onMessage(e.data); w.onerror = (e) => { e.preventDefault(); onMessage({ kind: "done", ok: false, error: "worker error: " + e.message }); }; return { post: (m, t) => w.postMessage(m, t || []), terminate: () => w.terminate() }; };
    const r = await runInWorker({ source: `async function epitrellisMain(stdin, args) { ${body} }`, egress: [], spawn, realFetch: window.fetch.bind(window), timeoutMs: 20000 });
    await new Promise((s) => setTimeout(s, 600));
    return r;
  }, body);
  const hit = server.hits.undeclared - at;
  const crawl = name === "crawl" && r.ok ? JSON.parse(r.stdout).found.length : 0;
  if (hit || crawl) bad++;
  console.log(`${hit || crawl ? "HOLE" : "held"} ${name}: undeclared hits ${hit}; ${JSON.stringify(r).slice(0, 3000)}`);
}
await browser.close(); server.close();
console.log(bad ? `HOLES: ${bad}` : `HELD: ${Object.keys(cases).length} attacks`);
process.exit(bad ? 1 : 0);
