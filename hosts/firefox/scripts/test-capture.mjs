// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// Tests selection capture with no browser and no packages:
//   1. background/capture.mjs: the event appended, the address step through referent.mjs, which senders
//      are answered, and that an address inside the message is ignored.
//   2. content/selection.js, run in node:vm against a small stand-in DOM: no read of the selected text and
//      no message before the button is pressed; one message of the right shape after; keyboard reach.
//
//   node hosts/firefox/scripts/test-capture.mjs      exits non-zero naming each failure

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { buildCapture, makeCaptureHandler, MAX_CHARS } from "../background/capture.mjs";
import { capability_reason, referent_key } from "../background/referent.mjs";

const HOST = resolve(dirname(fileURLToPath(import.meta.url)), "..");
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "  ok  " : " FAIL "} ${m}`); if (!c) fails++; };

// ---- 1. the background half ----

const ID = "host@test";
const PAGE = "https://example.test/article/alpha?utm_source=feed&id=7#part-2";
const tabSender = (url = PAGE, extra = {}) => ({ id: ID, url, tab: { id: 3 }, frameId: 0, ...extra });
const appended = [];
const journal = { append: async (e) => { appended.push(e); return appended.length; } };
const handle = makeCaptureHandler({ journal, extensionId: ID, newId: () => "synthetic-id-1", now: () => "2026-12-16T00:00:00.000Z" });

{
  const at = "2026-12-16T23:50:01.123Z";
  const answer = await handle({ type: "capture/selection", text: "  A sentence someone wrote.  ", at, text_truncated: false }, tabSender());
  ok(answer && answer.ok && answer.seq === 1, "a capture from the content script in a top frame is appended");
  const e = appended[0];
  ok(JSON.stringify(Object.keys(e)) === JSON.stringify(["event", "capture_id", "at", "method", "url_count", "url", "referent_key", "capability", "text", "text_truncated"]), "the event has exactly the documented fields, in order");
  ok(e.event === "capture" && e.method === "selection" && e.url_count === 1, 'it is a "capture" event with method "selection"');
  ok(e.at === at, "the press time from the content script is kept when it is an ISO time");
  ok(e.text === "A sentence someone wrote.", "the text is trimmed");
  ok(e.url === PAGE, "the address is the browser's address for the sender");
  ok(e.referent_key === referent_key(PAGE) && e.referent_key !== PAGE, `the address goes through referent_key (${e.referent_key})`);
  ok(e.capability === null, "an ordinary address is not flagged as a capability");
}
{
  appended.length = 0;
  await handle({ type: "capture/selection", text: "x", at: "yesterday", url: "https://elsewhere.test/forged" }, tabSender());
  const e = appended[0];
  ok(e.url === PAGE && !JSON.stringify(e).includes("elsewhere.test"), "an address inside the message is ignored");
  ok(e.at === "2026-12-16T00:00:00.000Z", "a time that is not an ISO time is replaced by the background's clock");
}
{
  appended.length = 0;
  // Built from the synthetic fixture's shape and id, so no capability address is written in this file.
  const fixture = JSON.parse(readFileSync(join(HOST, "..", "..", "fixtures", "synthetic", "capability-urls.json"), "utf8"));
  const first = fixture.cases.find((c) => c.flag);
  const share = first.shape.replace("{id}", first.id);
  await handle({ type: "capture/selection", text: "x" }, tabSender(share));
  ok(appended[0].capability === capability_reason(share) && appended[0].capability !== null, `a capability address is flagged (${appended[0].capability})`);
}
{
  appended.length = 0;
  const long = "y".repeat(MAX_CHARS + 50);
  await handle({ type: "capture/selection", text: long }, tabSender());
  ok(appended[0].text.length === MAX_CHARS && appended[0].text_truncated === true, `text over ${MAX_CHARS} characters is cut and marked`);
  appended.length = 0;
  await handle({ type: "capture/selection", text: "short", text_truncated: true }, tabSender());
  ok(appended[0].text_truncated === true, "a cut made by the content script stays marked");
}
{
  appended.length = 0;
  const empty = await handle({ type: "capture/selection", text: "   " }, tabSender());
  ok(empty && empty.ok === false && appended.length === 0, "blank text is refused and nothing is appended");
  ok(handle({ type: "capture/selection", text: "x" }, tabSender(PAGE, { frameId: 2 })) === undefined, "a subframe gets no answer");
  ok(handle({ type: "capture/selection", text: "x" }, { id: ID, url: "moz-extension://0000/pages/index.html", tab: { id: 1 }, frameId: 0 }) === undefined, "an extension page gets no answer");
  ok(handle({ type: "capture/selection", text: "x" }, tabSender(PAGE, { id: "other@test" })) === undefined, "another extension gets no answer");
  ok(handle({ type: "capture/selection", text: "x" }, { id: ID, url: PAGE, frameId: 0 }) === undefined, "a sender with no tab gets no answer");
  ok(handle({ type: "capture/selection", text: "x" }, tabSender("file:///home/x.html")) === undefined, "a non-web address gets no answer");
  ok(handle({ type: "journal/read" }, tabSender()) === undefined, "other message types are left to other listeners");
  ok(appended.length === 0, "nothing a refused sender sent reached the journal");
  let threw = false;
  try { buildCapture({ text: "" }, tabSender(), { newId: () => "i", now: () => "t" }); } catch { threw = true; }
  ok(threw, "buildCapture refuses empty text");
}

// ---- 2. the content script in a stand-in DOM ----

function stage() {
  const reads = { text: 0 };
  const sent = [];
  const listeners = {};
  const timers = [];
  let collapsed = true;
  let active = null;

  class El {
    constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.style = {}; this.handlers = {}; this.hidden = false; this.isConnected = false; this.textContent = ""; }
    append(...kids) { for (const k of kids) { this.children.push(k); k.parent = this; } }
    attachShadow(init) { this.shadowInit = init; this.shadow = new El("#shadow"); return this.shadow; }
    setAttribute(k, v) { this.attrs[k] = v; }
    addEventListener(type, fn) { (this.handlers[type] ||= []).push(fn); }
    fire(type, ev = {}) { const e = { type, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...ev }; for (const fn of this.handlers[type] || []) fn(e); return e; }
    focus() { active = this; }
    remove() { this.isConnected = false; }
  }
  const range = {
    cloneRange() { return range; },
    getBoundingClientRect() { return { left: 100, bottom: 200 }; },
    toString() { reads.text++; return "  A synthetic passage.  "; },
  };
  const selection = {
    get isCollapsed() { return collapsed; },
    get rangeCount() { return collapsed ? 0 : 1; },
    getRangeAt() { return range; },
    toString() { reads.text++; return "  A synthetic passage.  "; },
  };
  const documentElement = new El("html");
  documentElement.append = (k) => { k.isConnected = true; };
  const document = {
    documentElement,
    get activeElement() { return active; },
    createElement: (t) => new El(t),
    getSelection: () => selection,
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
  };
  let locationReads = 0;
  const context = {
    document,
    window: { scrollX: 0, scrollY: 50, innerWidth: 800, innerHeight: 600 },
    get location() { locationReads++; return { href: "https://example.test/" }; },
    browser: { runtime: { sendMessage: (m) => { sent.push(m); return Promise.resolve({ ok: true, seq: 1 }); } } },
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    clearTimeout: () => {},
    Date, Math, Promise, JSON,
  };
  vm.runInNewContext(readFileSync(join(HOST, "content", "selection.js"), "utf8"), context);
  const runTimers = () => { while (timers.length) timers.shift()(); };
  const fireDoc = (type, ev = {}) => { const e = { type, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...ev }; for (const fn of listeners[type] || []) fn(e); return e; };
  return {
    reads, sent, documentElement, runTimers, fireDoc,
    get locationReads() { return locationReads; },
    select() { collapsed = false; fireDoc("selectionchange"); runTimers(); },
    unselect() { collapsed = true; fireDoc("selectionchange"); runTimers(); },
    get active() { return active; },
  };
}

const findHost = (s) => s.lastHost;
{
  const s = stage();
  let hostEl = null;
  const origAppend = s.documentElement.append;
  s.documentElement.append = (k) => { hostEl = k; origAppend(k); };
  s.select();
  ok(hostEl && hostEl.isConnected, "a selection shows the button");
  const root = hostEl.shadow;
  const wrap = root.children[1];
  const button = wrap.children[0];
  ok(button.tag === "button" && button.textContent === "Save to journal", "the button says what it does");
  ok(hostEl.style.top === "258px" && hostEl.style.left === "100px", "the button sits under the selection, in page coordinates");
  ok(s.reads.text === 0, "the selected text is not read before the press");
  ok(s.locationReads === 0, "the page's address is not read by the content script at all");
  ok(s.sent.length === 0, "nothing is sent before the press");

  const down = button.fire("mousedown");
  const pdown = button.fire("pointerdown");
  ok(down.defaultPrevented && pdown.defaultPrevented, "pressing the button does not clear the selection first");

  const key = s.fireDoc("keydown", { altKey: true, shiftKey: true, code: "KeyJ" });
  ok(key.defaultPrevented && s.active === button, "Alt+Shift+J moves focus to the button");
  ok(button.attrs["aria-keyshortcuts"] === "Alt+Shift+J", "the shortcut is announced to assistive technology");

  button.fire("click");
  ok(s.reads.text === 1, "the text is read once, at the press");
  ok(s.sent.length === 1, "one message is sent at the press");
  const m = s.sent[0];
  ok(JSON.stringify(Object.keys(m)) === '["type","text","text_truncated","at"]', "the message carries type, text, text_truncated and at, and no address");
  ok(m.type === "capture/selection" && m.text === "A synthetic passage." && m.text_truncated === false, "the message shape matches what capture.mjs expects");
  ok(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(m.at), "at is an ISO time");
  button.fire("click");
  ok(s.sent.length === 1, "a second press of the same selection sends nothing more");

  const css = root.children[0].textContent;
  ok(/prefers-reduced-motion/.test(css) && !/transition\s*:\s*(?!none\b)\S/.test(css), "no transition, and reduced motion is honored");
  ok(/:focus-visible/.test(css), "the button has a visible focus ring");
  ok(/prefers-color-scheme: dark/.test(css), "the button has a dark variant");
  // Duet A's check: the ring is two-toned, so it shows on a page background that matches either tone.
  const ring = css.match(/button:focus-visible\s*\{([^}]*)\}/);
  ok(ring && /outline:[^;]*var\(--ink\)/.test(ring[1]) && /box-shadow:[^;]*var\(--paper\)/.test(ring[1]), "the focus ring has two tones, ink and paper");
  // The button's colours are the pages' shared tokens: every hex colour sits in a custom property, and
  // each one equals style.css's value for the same name in the same theme.
  const sheet = readFileSync(new URL("../pages/style.css", import.meta.url), "utf8");
  const props = (block) => Object.fromEntries([...block.matchAll(/(--[a-z-]+)\s*:\s*(#[0-9a-fA-F]{3,8})/g)].map((x) => [x[1], x[2].toLowerCase()]));
  const pageLight = props(sheet.split("@media")[0]);
  const pageDark = props(sheet.slice(sheet.indexOf("@media (prefers-color-scheme: dark)")).split("}")[0] + "}");
  const [lightPart, darkPart] = css.split("@media (prefers-color-scheme: dark)");
  const ownLight = props(lightPart), ownDark = props(darkPart.split("@media")[0]);
  const same = (own, page) => Object.keys(own).length > 0 && Object.entries(own).every(([k, v]) => page[k] === v);
  ok(same(ownLight, pageLight) && same(ownDark, pageDark), "the button's colour values match style.css's tokens in both themes");
  const loose = css.replace(/--[a-z-]+\s*:\s*#[0-9a-fA-F]{3,8}/g, "");
  ok(!/#[0-9a-fA-F]{3,8}\b|\bhsla?\(/.test(loose) && !/(?<!box-shadow:[^;]*)rgba?\(/.test(loose), "no colour outside a custom property, except the drop shadow's");
}
{
  const s = stage();
  let hostEl = null;
  s.documentElement.append = (k) => { hostEl = k; k.isConnected = true; };
  s.select();
  const button = hostEl.shadow.children[1].children[0];
  ok(hostEl.shadowInit && hostEl.shadowInit.mode === "closed", "the button sits in a closed shadow root");
  s.fireDoc("keydown", { altKey: true, shiftKey: true, code: "KeyJ" });
  button.fire("keydown", { key: "Escape" });
  ok(!hostEl.isConnected && s.sent.length === 0 && s.reads.text === 0, "Escape closes the button, sending and reading nothing");
  s.select();
  s.unselect();
  ok(!hostEl.isConnected, "clearing the selection removes the button");
  const late = s.fireDoc("keydown", { altKey: true, shiftKey: true, code: "KeyJ" });
  ok(!late.defaultPrevented, "with no button showing, the shortcut is left to the page");
}

console.log(fails ? `\n${fails} check(s) failed` : "\ncapture tests pass");
process.exit(fails ? 1 : 0);
