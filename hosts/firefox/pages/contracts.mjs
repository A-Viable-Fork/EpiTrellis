// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// The Contracts page. It reads the packaged slots file and function list (data/contracts.mjs, built by
// scripts/package-contracts.mjs), reads binding events from the journal through the background, and
// writes only by appending a binding event. No network call, no storage call of its own.

import contracts from "../data/contracts.mjs";
import { declarationOf, egressLines, foldBindings, replaceEvent, rollbackEvent } from "./contracts-model.mjs";

const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "text") n.textContent = v; else if (k === "class") n.className = v; else n.setAttribute(k, v);
  }
  for (const k of kids) if (k) n.append(k);
  return n;
};
const byName = new Map(contracts.functions.map((f) => [f.name, f]));
let events = [];
let journalReachable = false;

async function ask(message) {
  const reply = await browser.runtime.sendMessage(message);
  if (!reply || reply.ok !== true) throw new Error((reply && reply.error) || "no answer from the background");
  return reply;
}

async function loadJournal() {
  try {
    events = (await ask({ type: "journal/read" })).events;
    journalReachable = true;
    $("journal").textContent = `${events.filter((e) => e.event === "binding").length} binding choices in the journal.`;
  } catch (err) {
    journalReachable = false;
    events = [];
    $("journal").textContent = `The journal is not reachable (${err.message}), so these are the slots as the repository fills them and the buttons are off.`;
  }
}

async function append(event, slot) {
  try {
    await ask({ type: "journal/append", event });
    await loadJournal();
    render();
    const target = document.querySelector(`[data-slot="${CSS.escape(slot)}"] h2`);
    if (target) target.focus();
  } catch (err) {
    $("journal").textContent = `Nothing was written: ${err.message}`;
  }
}

function functionLine(ref) {
  const fn = byName.get(ref.function);
  const li = el("li", { class: "fn" });
  li.append(el("span", { class: "name", text: ref.function }));
  li.append(el("code", { class: "hash", text: ref.hash || "not in this package" }));
  if (fn && ref.hash && fn.hash !== ref.hash) li.append(el("span", { class: "note", text: "This hash is not the packaged function's: the choice was made for another version." }));
  li.append(el("span", { class: "decl", text: declarationOf(fn) }));
  if (fn && fn.header) {
    const f = fn.header.fields;
    const dl = el("dl", { class: "header" });
    for (const k of ["slot", "egress", "model", "runtimes"]) {
      const v = f[k];
      dl.append(el("dt", { text: k }), el("dd", { text: v === undefined ? "not declared" : Array.isArray(v) ? (v.length ? v.join(", ") : "none") : v }));
    }
    li.append(dl);
    for (const p of fn.header.problems) li.append(el("span", { class: "note", text: `Header problem: ${p}` }));
  }
  const egress = el("ul", { class: "plain egress" });
  for (const line of egressLines(fn && fn.header)) egress.append(el("li", { text: line.runtime ? `${line.runtime}: ${line.text}` : line.text }));
  li.append(egress);
  return li;
}

function replaceControls(row, from) {
  const wrap = el("div", { class: "replace" });
  const id = `pick-${row.slot.id}-${from ? from.function : "new"}`;
  const select = el("select", { id });
  for (const fn of contracts.functions) select.append(el("option", { value: fn.name, text: `${fn.name} (${fn.hash.slice(0, 12)})` }));
  const label = el("label", { for: id, text: from ? `Replace ${from.function} with` : "Add" });
  const go = el("button", { type: "button", text: from ? "Replace" : "Add" });
  go.disabled = !journalReachable;
  go.addEventListener("click", () => {
    const fn = byName.get(select.value);
    append(replaceEvent({ slot: row.slot.id, from: from ? { function: from.function, hash: from.hash } : null, to: { function: fn.name, hash: fn.hash }, id: crypto.randomUUID(), at: new Date().toISOString() }), row.slot.id);
  });
  wrap.append(label, select, go);
  return wrap;
}

function render() {
  const rows = foldBindings(contracts.slots, contracts.functions, events);
  const host = $("slots");
  host.replaceChildren();
  for (const row of rows.values()) {
    const s = row.slot;
    const section = el("section", { class: "slot", "data-slot": s.id, "aria-labelledby": `h-${s.id}` });
    section.append(el("h2", { id: `h-${s.id}`, tabindex: "-1", text: `${s.label} (${s.id})` }));
    section.append(el("p", { class: "muted", text: `${s.status === "exercised" ? "Exercised" : "Proposed, unfilled"}. Takes ${s.fill === "one" ? "one function" : "any number of functions"}. Consumes ${s.consumes.join(", ") || "nothing"}; emits ${s.emits.join(", ") || "nothing"}.${s.proposes ? " Its output is a proposal: it moves no standing until you accept it." : ""}` }));
    if (s.status !== "exercised") {
      section.append(el("p", { class: "empty", text: "Empty socket: this slot binds nothing until a function in the repository fills it." }));
    } else {
      const list = el("ul", { class: "plain" });
      for (const f of row.fillers) {
        const li = functionLine(f);
        li.append(replaceControls(row, f));
        list.append(li);
      }
      section.append(list);
      if (s.fill === "many" || !row.fillers.length) section.append(replaceControls(row, null));
      const last = row.replaces[row.replaces.length - 1];
      if (last) {
        const back = el("button", { type: "button", text: `Roll back: ${last.from ? last.from.function : "nothing"} instead of ${last.to.function}` });
        back.disabled = !journalReachable;
        back.addEventListener("click", () => append(rollbackEvent({ slot: s.id, undoes: last.binding_id, id: crypto.randomUUID(), at: new Date().toISOString() }), s.id));
        section.append(back);
      }
      for (const ig of row.ignored) section.append(el("p", { class: "note", text: `A journal choice here was left out: ${ig.why}.` }));
    }
    host.append(section);
  }
  const slotted = new Set([...rows.values()].flatMap((r) => r.fillers.map((f) => f.function)));
  const un = $("unslotted");
  un.replaceChildren();
  for (const fn of contracts.functions) if (!slotted.has(fn.name)) un.append(functionLine({ function: fn.name, hash: fn.hash }));
  $("built").textContent = contracts.slots_sha256 ? `Slots file SHA-256 ${contracts.slots_sha256}.` : "No slots file in this package, so there are no sockets.";
}

await loadJournal();
render();
