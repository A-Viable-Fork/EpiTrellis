// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// Browses the eggs case packaged in data/epistack-eggs.mjs (from vendor/, pinned in vendor/lock.json):
// claims grouped by kind, each with its earned grade as epistack computed it and its links. Reads only;
// no network call, no storage.

import packaged from "../data/epistack-eggs.mjs";
import { byKind, linksOf, readCase } from "./case-reader.mjs";

const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "text") n.textContent = v; else if (k === "class") n.className = v; else n.setAttribute(k, v);
  }
  for (const k of kids) if (k) n.append(k);
  return n;
};
const data = readCase(packaged.text);
let store = "all";

function claimItem(c) {
  const li = el("li", { class: "claim" });
  li.append(el("p", { class: "statement", text: c.statement }));
  li.append(el("p", { class: "meta", text: `Earned grade: ${c.earned_grade} · store ${c.store}` }));
  const { outgoing, incoming } = linksOf(data, c.identity);
  if (outgoing.length || incoming.length) {
    const details = el("details");
    details.append(el("summary", { text: `${outgoing.length + incoming.length} links` }));
    const ul = el("ul", { class: "plain" });
    for (const { link, other } of outgoing) ul.append(el("li", { text: `This ${link.link_kind} → ${other ? other.statement : link.to_identity}` }));
    for (const { link, other } of incoming) ul.append(el("li", { text: `${other ? other.statement : link.from_identity} → ${link.link_kind} this` }));
    details.append(ul);
    li.append(details);
  }
  return li;
}

function render() {
  const shown = data.claims.filter((c) => store === "all" || c.store === store);
  $("count").textContent = `${shown.length} of ${data.claims.length} claims, ${data.links.length} links in the case.`;
  const host = $("kinds");
  host.replaceChildren();
  for (const [kind, claims] of byKind(shown)) {
    const section = el("section", { "aria-labelledby": `k-${kind}` });
    section.append(el("h2", { id: `k-${kind}`, text: `${kind} (${claims.length})` }));
    const ul = el("ul", { class: "plain" });
    for (const c of claims) ul.append(claimItem(c));
    section.append(ul);
    host.append(section);
  }
}

const stores = $("stores");
for (const value of ["all", ...data.header.stores.map((s) => s.store)]) {
  const id = `store-${value}`;
  const input = el("input", { type: "radio", name: "store", id, value });
  if (value === store) input.checked = true;
  input.addEventListener("change", () => { store = value; render(); });
  stores.append(el("label", { for: id }, input, document.createTextNode(` ${value === "all" ? "All stores" : value}`)));
}
const s = packaged.source;
$("source").textContent = `From ${s.repository} at commit ${s.commit}, printed by ${s.command.join(" ")}; SHA-256 ${s.sha256}. ${s.license}`;
render();
