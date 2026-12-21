// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// The sorting game page. The rules are in sorting-game.mjs; this file draws them and saves the person's
// own readings to storage.local. The sentences come from data/sorting-sentences.mjs, which the package
// build writes from fixtures/synthetic/sorting-sentences.json (scripts/package-data.mjs).

import fixture from "../data/sorting-sentences.mjs";
import { defaultPack, keyAction, keyFor, loadRecord, readPacks, sentences, sortOne, tally, tallyText } from "./sorting-game.mjs";

const $ = (id) => document.getElementById(id);
const items = sentences(fixture);
const packs = readPacks(fixture);
const NAMES = { epistack: "epistack's shared kinds (the default)", overview: "The overview's five types" };

let pack = defaultPack(fixture);
let record = loadRecord(null, pack);
let index = 0;
const sortedHere = new Set();

async function loadPack(id) {
  pack = id;
  const got = await browser.storage.local.get(keyFor(id));
  record = loadRecord(got[keyFor(id)], id);
  sortedHere.clear();
  draw();
}

function labelsOf() { return packs.find((p) => p.id === pack).labels; }

function draw() {
  const item = items[index];
  $("progress").textContent = `Sentence ${index + 1} of ${items.length}`;
  $("sentence").textContent = item.sentence;
  const box = $("labels");
  box.replaceChildren();
  const own = record.choices[item.id];
  labelsOf().forEach((label, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = `${i + 1}. ${label}`;
    const chosen = own ? own.chose === label : sortedHere.has(item.id) && item.labels[pack].label === label;
    b.setAttribute("aria-pressed", chosen ? "true" : "false");
    b.addEventListener("click", () => choose(label));
    box.append(b);
  });
  $("after").textContent = sortedHere.has(item.id) || own ? afterText(item) : "";
  $("prev").disabled = index === 0;
  $("next").disabled = index === items.length - 1;
  $("tally").textContent = tallyText(tally(record, sortedHere));
}

function afterText(item) {
  const file = item.labels[pack];
  const own = record.choices[item.id];
  const base = own
    ? `Kept as your reading: ${own.chose}. The file says ${file.label} (${file.reason}).`
    : `Same as the file: ${file.label} (${file.reason}).`;
  return item.awkward && item.awkward_why ? `${base} This sentence splits the two packs: ${item.awkward_why}` : base;
}

async function choose(label) {
  const item = items[index];
  const result = sortOne(record, fixture, item.id, label, new Date().toISOString());
  record = result.record;
  sortedHere.add(item.id);
  await browser.storage.local.set({ [keyFor(pack)]: record });
  draw();
  // draw() has just rebuilt the kind buttons, so the one that had focus is gone and focus would fall to the page
  // body. Next takes it where it can; on the last sentence Next is disabled and focus() on it does nothing, so the
  // kind just chosen takes it instead.
  if (!$("next").disabled) $("next").focus();
  else ($("labels").querySelector('[aria-pressed="true"]') || $("sentence")).focus();
}

function move(step) {
  const next = index + step;
  if (next < 0 || next >= items.length) return;
  index = next;
  draw();
  $("sentence").focus();
}

function drawPacks() {
  const box = $("packs");
  for (const p of packs) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "pack";
    input.value = p.id;
    input.checked = p.id === pack;
    input.addEventListener("change", () => { if (input.checked) loadPack(p.id); });
    label.append(input, ` ${NAMES[p.id] || p.id}`);
    box.append(label);
  }
}

$("prev").addEventListener("click", () => move(-1));
$("next").addEventListener("click", () => move(1));
document.addEventListener("keydown", (e) => {
  const action = keyAction({ key: e.key, altKey: e.altKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, targetType: e.target && e.target.type }, labelsOf().length);
  if (!action) return;
  e.preventDefault();
  if (action.type === "sort") choose(labelsOf()[action.index]);
  else move(action.step);
});

drawPacks();
loadPack(pack);
