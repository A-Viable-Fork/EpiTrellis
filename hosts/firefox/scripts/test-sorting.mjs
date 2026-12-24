// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// Tests the sorting game's rules (pages/sorting-game.mjs) and its data module (scripts/package-data.mjs)
// against fixtures/synthetic/sorting-sentences.json, with no browser and no packages: which pack is the
// default, how a sort is counted, the exact shape saved to storage.local, and that nothing reads as a grade; and it drives the page itself on a small stand-in DOM to read where focus goes.
//
//   node hosts/firefox/scripts/test-sorting.mjs      exits non-zero naming each failure

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { COPIES, dataEntries, ROOT } from "./package-data.mjs";
import {
  defaultPack, emptyRecord, keyAction, keyFor, loadRecord, readPacks, sentences, sortOne, SOURCE, tally, tallyText,
} from "../pages/sorting-game.mjs";

let fails = 0;
const ok = (c, m) => { console.log(`${c ? "  ok  " : " FAIL "} ${m}`); if (!c) fails++; };
const throws = (fn) => { try { fn(); return false; } catch { return true; } };

const fixture = JSON.parse(readFileSync(join(ROOT, SOURCE), "utf8"));
const AT = "2026-12-16T23:59:00.000Z";

// Packs and sentences
{
  const packs = readPacks(fixture);
  ok(packs.length === 2 && packs[0].id === "epistack" && packs[0].role === "primary", "two packs, epistack's kinds first as the primary");
  ok(defaultPack(fixture) === "epistack", "the default pack is epistack's kinds");
  ok(packs[1].id === "overview" && packs[1].labels.length === 5, "the overview's five types are the second pack");
  const items = sentences(fixture);
  ok(items.length === 60 && new Set(items.map((i) => i.id)).size === 60, "60 sentences with unique ids");
  ok(items.every((i) => packs.every((p) => p.labels.includes(i.labels[p.id].label))), "every sentence's label is in its pack, for both packs");
  ok(fixture.synthetic === true && fixture.cases.every((c) => c.synthetic === true), "the fixture and every case are marked synthetic");
}

// One sort
{
  const start = emptyRecord("epistack");
  const s01 = fixture.cases.find((c) => c.id === "s01");
  const fileLabel = s01.labels.epistack.label;
  const other = readPacks(fixture)[0].labels.find((l) => l !== fileLabel);

  const same = sortOne(start, fixture, "s01", fileLabel, AT);
  ok(same.outcome === "same" && Object.keys(same.record.choices).length === 0, "sorting as the file does saves nothing");

  const own = sortOne(start, fixture, "s01", other, AT);
  ok(own.outcome === "own", "sorting differently is the person's own reading");
  ok(JSON.stringify(own.record) === JSON.stringify({
    kind: "ontology-choices", version: 1, pack: "epistack", source: SOURCE,
    choices: { s01: { chose: other, file_label: fileLabel, at: AT } },
  }), "the saved record has exactly the documented shape");
  ok(Object.keys(start.choices).length === 0, "the record passed in is not changed");

  const back = sortOne(own.record, fixture, "s01", fileLabel, AT);
  ok(back.outcome === "same" && !("s01" in back.record.choices), "sorting back to the file's label takes the departure out");

  ok(throws(() => sortOne(start, fixture, "s01", "proof", AT)), "a label from the other pack is refused");
  ok(throws(() => sortOne(start, fixture, "s99", fileLabel, AT)), "an unknown sentence is refused");
  ok(throws(() => sortOne(emptyRecord("nope"), fixture, "s01", fileLabel, AT)), "an unknown pack is refused");

  const ov = sortOne(emptyRecord("overview"), fixture, "s01", "conjecture", AT);
  ok(ov.record.pack === "overview" && ov.record.choices.s01.file_label === s01.labels.overview.label, "the second pack saves under its own labels");
  ok(keyFor("overview") === "ontology/overview" && keyFor("epistack") === "ontology/epistack", "each pack has its own storage key");
}

// Loading what was saved
{
  const saved = { kind: "ontology-choices", version: 1, pack: "epistack", source: SOURCE, choices: { s02: { chose: "forum", file_label: "measurement", at: AT } } };
  ok(loadRecord(saved, "epistack").choices.s02.chose === "forum", "a saved record for the pack loads");
  ok(Object.keys(loadRecord(saved, "overview").choices).length === 0, "a record for another pack is not used");
  ok(Object.keys(loadRecord({ kind: "x" }, "epistack").choices).length === 0, "a record of another shape starts afresh");
  ok(Object.keys(loadRecord({ ...saved, choices: [] }, "epistack").choices).length === 0, "choices that are not an object start afresh");
  ok(Object.keys(loadRecord(undefined, "epistack").choices).length === 0, "nothing saved starts afresh");
}

// Counting, with no grade
{
  let r = emptyRecord("epistack");
  const here = new Set();
  const labels = readPacks(fixture)[0].labels;
  for (const id of ["s01", "s02", "s03", "s04"]) {
    const c = fixture.cases.find((x) => x.id === id);
    const pick = id === "s04" ? labels.find((l) => l !== c.labels.epistack.label) : c.labels.epistack.label;
    r = sortOne(r, fixture, id, pick, AT).record;
    here.add(id);
  }
  const t = tally(r, here);
  ok(t.sorted === 4 && t.same === 3 && t.own === 1, "four sorted: three as the file, one the person's own");
  const text = tallyText(t);
  ok(!/correct|wrong|right|score|grade|mistake|error|%|points?\b/i.test(text), `the count reads as no grade ("${text}")`);
  ok(/1 sentence carries/.test(tallyText({ sorted: 1, same: 0, own: 1 })), "singular and plural read right");
}

// The data module
{
  ok(COPIES.every((c) => existsSync(join(ROOT, c.from))), "every copied source exists");
  const [entry] = dataEntries();
  const mod = await import(`data:text/javascript;base64,${entry.data.toString("base64")}`);
  ok(JSON.stringify(mod.default) === JSON.stringify(fixture), "the data module exports the fixture unchanged");
  ok(entry.data.toString("utf8").includes(entry.sha256) && entry.name === "data/sorting-sentences.mjs", "the module names its source's SHA-256");
}

// The page imports what exists
{
  const page = readFileSync(join(ROOT, "hosts", "firefox", "pages", "sorting.mjs"), "utf8");
  ok(/from "\.\.\/data\/sorting-sentences\.mjs"/.test(page) && /from "\.\/sorting-game\.mjs"/.test(page), "the page imports the data module and the rules");
  ok(!/\bfetch\s*\(|XMLHttpRequest|WebSocket/.test(page), "the page makes no network call");
  ok(!/runtime\.sendMessage|journal/.test(page.replace(/\/\/.*$/gm, "")), "the page writes to storage.local only, not the journal");
}

// Keys: what each press does
{
  const k = (key, extra = {}) => keyAction({ key, ...extra }, 6);
  ok(JSON.stringify(k("1")) === '{"type":"sort","index":0}' && JSON.stringify(k("6")) === '{"type":"sort","index":5}', "number keys 1 to the pack's count sort into that kind");
  ok(k("7") === null && k("0") === null && keyAction({ key: "6" }, 5) === null, "a number past the pack's count, or 0, does nothing");
  ok(JSON.stringify(k("ArrowLeft")) === '{"type":"move","step":-1}' && JSON.stringify(k("ArrowRight")) === '{"type":"move","step":1}', "the arrow keys move between sentences");
  ok(k("1", { ctrlKey: true }) === null && k("ArrowRight", { altKey: true }) === null && k("2", { metaKey: true }) === null, "keys with Ctrl, Alt or Meta held do nothing");
  ok(k("ArrowRight", { targetType: "radio" }) === null && k("1", { targetType: "radio" }) === null, "keys typed into the pack's radio buttons are left to them");
  ok(k("a") === null && k("Enter") === null, "other keys do nothing");
  const page = readFileSync(join(ROOT, "hosts", "firefox", "pages", "sorting.mjs"), "utf8");
  ok(/keyAction\(/.test(page) && !/Number\(e\.key\)/.test(page), "the page takes its key handling from keyAction");
}

// Focus after a sort, read by driving the page (queue job ef29f, replacing a check of the page's source text).
// A small stand-in DOM, written here, holds only what sorting.mjs touches. Focus follows the HTML standard: focus() on
// an element that is not a focusable area, such as a disabled button, changes nothing (the focusing steps return when
// no focusable area or fallback is found; a focusable area must not be actually disabled; read 2026-12-21,
// html.spec.whatwg.org, interaction.html, stored copy). Removing the focused element sends focus to the body (the
// focus fixup rule; recalled, not read here). (ef29g, replacing a model in which a disabled focus() moved focus to the
// body.)
async function drivePage() {
  const body = { id: "body" };
  const doc = { activeElement: body, listeners: {} };
  class El {
    constructor(tag, id) { Object.assign(this, { tagName: tag, id, children: [], attrs: {}, listeners: {}, disabled: false, textContent: "" }); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    addEventListener(t, f) { (this.listeners[t] ||= []).push(f); }
    async click() { if (this.disabled) return; for (const f of this.listeners.click || []) await f({ target: this }); }
    focus() { if (!this.disabled) doc.activeElement = this; }
    append(...xs) { for (const x of xs) if (typeof x === "object") this.children.push(x); }
    replaceChildren() { if (this.children.includes(doc.activeElement)) doc.activeElement = body; this.children = []; }
    querySelector(sel) {
      const m = sel.match(/^\[([\w-]+)="([^"]*)"\]$/);
      return this.children.find((c) => m && c.getAttribute && c.getAttribute(m[1]) === m[2]) || null;
    }
  }
  const byId = Object.fromEntries(["packs", "progress", "sentence", "labels", "after", "prev", "next", "tally"].map((id) => [id, new El("div", id)]));
  Object.assign(doc, {
    getElementById: (id) => byId[id] || null,
    createElement: (tag) => new El(tag),
    addEventListener: (t, f) => { (doc.listeners[t] ||= []).push(f); },
  });
  const store = {};
  globalThis.document = doc;
  globalThis.browser = { storage: { local: { get: async (k) => ({ [k]: store[k] }), set: async (o) => { Object.assign(store, o); } } } };
  const [entry] = dataEntries();
  const dataUrl = `data:text/javascript;base64,${entry.data.toString("base64")}`;
  const rulesUrl = new URL("../pages/sorting-game.mjs", import.meta.url).href;
  const src = readFileSync(join(ROOT, "hosts", "firefox", "pages", "sorting.mjs"), "utf8")
    .replace('"../data/sorting-sentences.mjs"', JSON.stringify(dataUrl)).replace('"./sorting-game.mjs"', JSON.stringify(rulesUrl));
  await import(`data:text/javascript;base64,${Buffer.from(src + `\n// ${Math.random()}`).toString("base64")}`);
  const settle = () => new Promise((r) => setTimeout(r, 0));
  await settle();
  return { doc, byId, body, settle, count: sentences(fixture).length };
}

{
  const { doc, byId, body, settle, count } = await drivePage();
  ok(count > 1, "the fixture has more than one sentence, so Next is enabled on the first");
  await byId.labels.children[0].click(); await settle();
  ok(doc.activeElement === byId.next, "after a sort on a sentence with a next one, focus moves to the Next button");
  for (let i = 1; i < count; i++) await byId.next.click();
  ok(byId.next.disabled, "on the last sentence Next is disabled");
  await byId.labels.children[1].click(); await settle();
  const pressed = byId.labels.querySelector('[aria-pressed="true"]');
  ok(pressed && doc.activeElement === pressed, "after a sort on the last sentence, focus moves to the kind just chosen, not to the disabled Next button");
  // Focus starts on the pressed kind (ef29g): a second sort on the last sentence rebuilds the kind buttons, removing
  // the focused one, so without the page's own focus call it would fall to the body.
  pressed.focus();
  ok(doc.activeElement === pressed, "the stand-in lets a kind button take focus");
  byId.next.focus();
  ok(doc.activeElement === pressed, "focus() on the disabled Next button leaves focus where it was");
  await byId.labels.children[0].click(); await settle();
  const again = byId.labels.querySelector('[aria-pressed="true"]');
  ok(again && again !== pressed && doc.activeElement === again, "a second sort on the last sentence, from focus on the pressed kind, moves focus to the new pressed kind");
  ok(doc.activeElement !== body, "focus does not fall to the body after the kind buttons are rebuilt");
}

// The package carries the data module the page imports
{
  const { generate, packageFiles } = await import("./package-files.mjs");
  generate();
  ok(packageFiles().includes("data/sorting-sentences.mjs"), "the package lists data/sorting-sentences.mjs once generated");
  const index = readFileSync(join(ROOT, "hosts", "firefox", "pages", "index.html"), "utf8");
  ok(/<a [^>]*href="sorting\.html"/.test(index), "the index page links the sorting game");
}

console.log(fails ? `\n${fails} check(s) failed` : "\nsorting tests pass");
process.exit(fails ? 1 : 0);
