// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// Runs the Worker check page (worker-check.mjs) in desktop Firefox under Playwright (queue job ef21):
// the conformance suite's Worker cases in a real browser Worker, which test-worker-runner.mjs cannot
// reach from Node. CI installs Playwright and its Firefox in this job only (verify.yml, job
// firefox-worker); nothing in the repository depends on it.
//
//   node hosts/firefox/scripts/test-worker-firefox.mjs   exits non-zero naming each failure; exits 2
//                                                        when Playwright or its Firefox is not installed
import { startServer } from "./serve-worker-check.mjs";

let firefox;
try { ({ firefox } = await import("playwright")); }
catch { console.error("test-worker-firefox: Playwright is not installed (npm install --no-save playwright; npx playwright install firefox)"); process.exit(2); }

const server = await startServer();
let browser;
try { browser = await firefox.launch(); }
catch (e) { console.error("test-worker-firefox: Firefox did not start: " + e.message.split("\n")[0]); server.close(); process.exit(2); }
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(server.url);
const r = await page.waitForFunction(() => window.workerCheck, null, { timeout: 120000 }).then((h) => h.jsonValue());
console.log(`TEST-WORKER-FIREFOX on Firefox ${browser.version()}`);
for (const l of r.lines) console.log("  " + l);
for (const e of errors) console.log("  page error: " + e);
console.log(`server saw: ${JSON.stringify(server.hits)}`);
await browser.close();
server.close();
const fails = r.fails + (server.hits.undeclared ? 1 : 0);
console.log(fails ? `FAIL: ${fails} check(s)` : `PASS: ${r.lines.length} checks`);
process.exit(fails ? 1 : 0);
