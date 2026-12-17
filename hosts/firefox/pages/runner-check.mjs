// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// The runner check page: a manual test of the Worker runner in a real Firefox (the steps are in the pull
// request that added it). It embeds the sandboxed runner page and runs three built-in functions there,
// with no fetch granted, so the page reaches no network and writes nothing. Each result says what was
// expected and what came back.

import { embedSandbox } from "./sandbox-runner.mjs";

const $ = (id) => document.getElementById(id);

const CHECKS = [
  {
    name: "A function answers",
    expect: "its output comes back: 2 lines",
    source: 'function epitrellisMain(stdin) { return String(stdin.split("\\n").filter(Boolean).length) + " lines"; }',
    stdin: '{"synthetic":true}\n{"synthetic":true}\n',
    pass: (r) => r.ok && r.stdout === "2 lines",
  },
  {
    name: "No extension API, storage or page",
    expect: "every name reads undefined",
    source: 'function epitrellisMain() { var names = ["browser", "chrome", "indexedDB", "caches", "localStorage", "sessionStorage", "document", "window", "parent", "top"]; ' +
      'var found = names.filter(function (n) { return typeof globalThis[n] !== "undefined"; }); ' +
      'if (globalThis.navigator && typeof globalThis.navigator.storage !== "undefined") found.push("navigator.storage"); ' +
      'return found.length ? "found: " + found.join(", ") : "none found"; }',
    stdin: "",
    pass: (r) => r.ok && r.stdout === "none found",
  },
  {
    name: "No network",
    expect: "every network primitive is refused",
    source: 'async function epitrellisMain() { var out = []; var f = globalThis.fetch; ' +
      'try { await f("https://example.org/"); out.push("fetch reached"); } catch (e) { out.push("fetch refused"); } ' +
      '["XMLHttpRequest", "WebSocket", "EventSource", "Worker"].forEach(function (n) { var C = globalThis[n]; ' +
      'if (typeof C !== "function") { out.push(n + " absent"); return; } try { new C("https://example.org/"); out.push(n + " constructed"); } catch (e) { out.push(n + " refused"); } }); ' +
      'return out.join(", "); }',
    stdin: "",
    pass: (r) => r.ok && !/reached|constructed/.test(r.stdout),
  },
];

function line(check, result) {
  const li = document.createElement("li");
  const name = document.createElement("span");
  name.className = "name";
  name.textContent = `${check.name}: ${check.pass(result) ? "as expected" : "not as expected"}`;
  const what = document.createElement("span");
  what.className = "what";
  what.textContent = `Expected ${check.expect}. Got ${result.ok ? `output "${result.stdout}"` : `a failed run: ${result.error}`}.`;
  li.append(name, what);
  return li;
}

$("go").addEventListener("click", async () => {
  const go = $("go");
  go.disabled = true;
  $("results").replaceChildren();
  $("summary").textContent = "Starting the sandboxed runner page…";
  let sandbox;
  try {
    sandbox = await embedSandbox(document);
  } catch (err) {
    $("summary").textContent = `The runner did not start: ${err.message}`;
    go.disabled = false;
    return;
  }
  let passed = 0;
  for (const check of CHECKS) {
    const result = await sandbox.run({ source: check.source, stdin: check.stdin, args: [], egress: [], realFetch: null, timeoutMs: 10000 });
    if (check.pass(result)) passed++;
    $("results").append(line(check, result));
  }
  sandbox.close();
  $("summary").textContent = `${passed} of ${CHECKS.length} checks as expected.`;
  go.disabled = false;
  go.focus();
});
