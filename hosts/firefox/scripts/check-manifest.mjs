// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// Checks the Firefox host's manifest and package against the rules the host was given:
//   1. manifest.json is JSON, Manifest V3, with a name, a dotted version, an action and module
//      background scripts (Firefox reads "type": "module" from version 112, per browser-compat-data).
//   2. Permissions are storage and activeTab at most; no host permissions, no optional permissions, no
//      content security policy of its own, no externally_connectable.
//   3. Every file the manifest names exists, and so does every script and stylesheet a page names.
//   4. Pages carry no inline script (Manifest V3 forbids it) and name no http or https address.
//   5. No packaged script reaches the network: no fetch, XMLHttpRequest, WebSocket, EventSource,
//      sendBeacon, importScripts, and no import from an http or https address.
//   6. No packaged file names the Worker runner, which stays unwired until the owner rules.
//
//   node hosts/firefox/scripts/check-manifest.mjs      exits non-zero naming each failure

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { generate, HOST, packageFiles } from "./package-files.mjs";

let fails = 0;
const ok = (c, m) => { console.log(`${c ? "  ok  " : " FAIL "} ${m}`); if (!c) fails++; };

export const ALLOWED_PERMISSIONS = new Set(["storage", "activeTab"]);
const FORBIDDEN_KEYS = ["host_permissions", "optional_permissions", "optional_host_permissions",
  "content_security_policy", "externally_connectable"];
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
  ok(hits.length === 0, `${rel}: no network call${hits.length ? ` (found ${hits.join(", ")})` : ""}`);
  ok(!/worker-(runner|host)/.test(src), `${rel}: does not wire in the Worker runner`);
  for (const [, ref] of src.matchAll(/\bimport\s+(?:[^"';]+?\s+from\s+)?["'](\.[^"']+)["']/g)) {
    const target = posix.join(posix.dirname(rel), ref);
    ok(files.includes(target), `${rel}: imports ${ref}, which is in the package`);
  }
}

console.log(fails ? `\n${fails} check(s) failed` : "\nmanifest and package checks pass");
process.exit(fails ? 1 : 0);
