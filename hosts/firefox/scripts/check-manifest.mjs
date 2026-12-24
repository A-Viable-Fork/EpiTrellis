// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// Checks the Firefox host's manifest and package against the rules the host was given:
//   1. manifest.json is JSON, Manifest V3, with a name, a dotted version, an action and module
//      background scripts (Firefox reads "type": "module" from version 112, per browser-compat-data).
//   2. Permissions are storage and activeTab at most; no host permissions, no optional permissions, no
//      externally_connectable. The one content security policy is the sandbox one: it keeps the sandbox
//      directive with allow-scripts, never allow-same-origin, and blocks every fetch from the page
//      (default-src 'none'). No policy for the extension's own pages.
//   3. Every file the manifest names exists, and so does every script and stylesheet a page names.
//   4. Pages carry no inline script (Manifest V3 forbids it) and name no http or https address.
//   5. No packaged script reaches the network: no fetch, XMLHttpRequest, WebSocket, EventSource,
//      sendBeacon, importScripts, and no import from an http or https address. Three files name those
//      primitives in order to remove or probe them, and are listed in NAMES_NETWORK with the reason; the
//      tests in test-worker-runner.mjs and test-sandbox-runner.mjs show the network refused there.
//   6. The sandbox lists exactly pages/runner.html. Only its script, pages/runner-page.js, names the
//      Worker runner, and that script uses no extension API; only pages/sandbox-runner.mjs imports the
//      runner's host half. Any other packaged file naming either is a failure.
//
//   node hosts/firefox/scripts/check-manifest.mjs      exits non-zero naming each failure

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { generate, HOST, packageFiles } from "./package-files.mjs";

let fails = 0;
const ok = (c, m) => { console.log(`${c ? "  ok  " : " FAIL "} ${m}`); if (!c) fails++; };

export const ALLOWED_PERMISSIONS = new Set(["storage", "activeTab"]);
const FORBIDDEN_KEYS = ["host_permissions", "optional_permissions", "optional_host_permissions",
  "externally_connectable"];
export const SANDBOX_PAGES = ["pages/runner.html"];
const NAMES_RUNNER = new Map([["pages/runner-page.js", "background/worker-runner.js"]]);
const IMPORTS_HOST = new Map([["pages/sandbox-runner.mjs", "background/worker-host.mjs"]]);
// Files that name network primitives without calling them, each with why.
export const NAMES_NETWORK = new Map([
  ["background/worker-runner.js", "lists the primitives it removes from the Worker's global object"],
  ["background/worker-host.mjs", "calls only the fetch its caller passes in, for a destination the function declares"],
  ["pages/runner-check.mjs", "its probe function, run inside the Worker, tries each primitive to show it refused"],
]);
const NETWORK = [
  [/\bfetch\s*\(/, "fetch("],
  [/\bXMLHttpRequest\b/, "XMLHttpRequest"],
  [/\bWebSocket\b/, "WebSocket"],
  [/\bEventSource\b/, "EventSource"],
  [/\bsendBeacon\b/, "sendBeacon"],
  [/\bimportScripts\b/, "importScripts"],
  [/\bimport\s*(?:\(\s*)?["']https?:/, "import from an http(s) address"],
  [/\bfrom\s*["']https?:/, "import from an http(s) address"],
];
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");

let manifest = null;
try {
  manifest = JSON.parse(readFileSync(join(HOST, "manifest.json"), "utf8"));
  ok(true, "manifest.json parses as JSON");
} catch (err) {
  ok(false, `manifest.json parses as JSON (${err.message})`);
}

if (manifest) {
  ok(manifest.manifest_version === 3, "Manifest V3");
  ok(typeof manifest.name === "string" && manifest.name.length > 0, "has a name");
  ok(/^\d+(\.\d+){0,3}$/.test(String(manifest.version)), `version ${manifest.version} is dotted numbers`);
  ok(manifest.action && typeof manifest.action === "object", "has an action (the toolbar button)");
  const bg = manifest.background || {};
  ok(Array.isArray(bg.scripts) && bg.scripts.length > 0 && bg.type === "module", "background is module scripts");
  ok(!("service_worker" in bg), "no background service worker (Firefox has none)");
  const perms = manifest.permissions || [];
  ok(perms.every((p) => ALLOWED_PERMISSIONS.has(p)), `permissions [${perms.join(", ")}] are storage and activeTab at most`);
  for (const key of FORBIDDEN_KEYS) ok(!(key in manifest), `no ${key}`);
  for (const script of bg.scripts || []) ok(existsSync(join(HOST, script)), `background script ${script} exists`);
  const sandbox = manifest.sandbox || {};
  const pages = sandbox.pages || [];
  ok(JSON.stringify(pages) === JSON.stringify(SANDBOX_PAGES), `the sandbox lists exactly ${SANDBOX_PAGES.join(", ")}`);
  ok(Object.keys(sandbox).every((k) => k === "pages"), "the sandbox key holds pages only");
  for (const page of pages) ok(existsSync(join(HOST, page)), `sandbox page ${page} exists`);
  const csp = manifest.content_security_policy;
  ok(csp && typeof csp === "object" && Object.keys(csp).join() === "sandbox", "the only content security policy is the sandbox one");
  const policy = csp && typeof csp.sandbox === "string" ? csp.sandbox : "";
  const directives = new Map(policy.split(";").map((d) => d.trim().split(/\s+/)).filter((d) => d[0]).map(([k, ...v]) => [k, v]));
  const sb = directives.get("sandbox") || null;
  ok(sb !== null && sb.includes("allow-scripts"), "the sandbox policy keeps the sandbox directive with allow-scripts");
  ok(sb !== null && !sb.includes("allow-same-origin"), "the sandbox policy leaves out allow-same-origin");
  ok(sb !== null && sb.every((t) => t === "allow-scripts"), `the sandbox directive allows scripts only (${(sb || []).join(" ")})`);
  ok((directives.get("default-src") || []).join(" ") === "'none'", "the sandbox policy blocks every fetch by default (default-src 'none')");
  ok(!(directives.get("script-src") || []).some((t) => /^(https?:|\*|data:|blob:)/.test(t)), "the sandbox's scripts come from the package only");
  ok(!directives.has("connect-src"), "the sandbox policy grants no connect-src");
}

generate();
const files = packageFiles();
for (const rel of files.filter((f) => f.endsWith(".html"))) {
  const html = readFileSync(join(HOST, rel), "utf8");
  const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter(([, attrs, body]) => !/\bsrc=/.test(attrs) || body.trim());
  ok(inline.length === 0, `${rel}: no inline script`);
  ok(!/\b(?:src|href)\s*=\s*["']https?:/i.test(html), `${rel}: names no http or https address`);
  for (const [, ref] of html.matchAll(/\b(?:src|href)\s*=\s*["']([^"'#?]+)["']/gi)) {
    const target = posix.join(posix.dirname(rel), ref);
    ok(existsSync(join(HOST, target)), `${rel}: ${ref} exists`);
  }
}

// style.css declares the colour tokens, and the kit's tokens check (infra.json) holds its pairs to the
// contrast floor in both themes. Every other stylesheet takes its colours from those tokens only, so a
// literal colour there would escape that check.
for (const rel of files.filter((f) => f.endsWith(".css") && f !== "pages/style.css")) {
  const css = readFileSync(join(HOST, rel), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  ok(!/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\s*\(/.test(css), `${rel}: colours come from style.css's tokens only`);
}

for (const rel of files.filter((f) => /\.(m?js|html)$/.test(f))) {
  const src = stripComments(readFileSync(join(HOST, rel), "utf8"));
  const hits = NETWORK.filter(([re]) => re.test(src)).map(([, name]) => name);
  if (NAMES_NETWORK.has(rel)) ok(true, `${rel}: names network primitives because it ${NAMES_NETWORK.get(rel)}`);
  else ok(hits.length === 0, `${rel}: no network call${hits.length ? ` (found ${hits.join(", ")})` : ""}`);
  const isRunner = rel === "background/worker-runner.js" || rel === "background/worker-host.mjs";
  if (!isRunner) ok(/worker-runner/.test(src) === NAMES_RUNNER.has(rel),
    `${rel}: ${NAMES_RUNNER.has(rel) ? "names the Worker runner, as the sandboxed page's script" : "does not name the Worker runner"}`);
  const importsHost = /["'][^"']*worker-host\.mjs["']/.test(src);
  ok(importsHost === IMPORTS_HOST.has(rel), `${rel}: ${IMPORTS_HOST.has(rel) ? "imports the runner's host half" : "does not import the runner's host half"}`);
  for (const [, ref] of src.matchAll(/\bimport\s+(?:[^"';]+?\s+from\s+)?["'](\.[^"']+)["']/g)) {
    const target = posix.join(posix.dirname(rel), ref);
    ok(files.includes(target), `${rel}: imports ${ref}, which is in the package`);
  }
}

for (const [rel, target] of [...NAMES_RUNNER, ...IMPORTS_HOST]) ok(files.includes(rel) && files.includes(target), `${rel} and ${target} are packaged`);
for (const rel of NAMES_NETWORK.keys()) ok(files.includes(rel), `${rel}, listed as naming network primitives, is packaged`);
{
  const page = stripComments(readFileSync(join(HOST, "pages/runner-page.js"), "utf8"));
  ok(!/\b(?:browser|chrome)\s*\.\s*[a-z]/.test(page), "pages/runner-page.js uses no extension API");
  ok(!/\b(?:indexedDB|localStorage|sessionStorage|caches)\b/.test(page), "pages/runner-page.js touches no storage");
  const sandboxHtml = readFileSync(join(HOST, SANDBOX_PAGES[0]), "utf8");
  const srcs = [...sandboxHtml.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)].map((m) => m[1]);
  ok(srcs.join() === "runner-page.js", `${SANDBOX_PAGES[0]} loads runner-page.js and nothing else`);
  ok(!/<link\b|<iframe\b|<img\b|<object\b|<embed\b/i.test(sandboxHtml), `${SANDBOX_PAGES[0]} loads no stylesheet, frame, image or object`);
}

console.log(fails ? `\n${fails} check(s) failed` : "\nmanifest and package checks pass");
process.exit(fails ? 1 : 0);
