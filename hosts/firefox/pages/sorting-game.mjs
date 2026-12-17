// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// The sorting game's rules, kept apart from the page so Node can test them (scripts/test-sorting.mjs).
//
// The game shows the sentences of fixtures/synthetic/sorting-sentences.json one at a time and the person
// sorts each into a kind from a pack. Two packs ship: epistack's shared kinds, the default, and the
// overview's five types, a second pack (the owner's ruling of 2026-12-16 that epistack's kinds are the
// default and more than one default pack may ship). A choice that differs from the file's label is the
// person's own reading and is kept as an ontology choice. Nothing here grades: there is no right or wrong,
// only "same as the file" and "your own reading".
//
// Saved in storage.local under "ontology/<pack>", one record per pack:
//   { kind: "ontology-choices", version: 1, pack, source, choices: { <sentence id>: { chose, file_label, at } } }
// Only departures are kept. Sorting a sentence back to the file's label takes it out of choices, since it
// is no longer a departure. This is a preference record, not the journal, so it can change.

export const SOURCE = "fixtures/synthetic/sorting-sentences.json";
export const keyFor = (pack) => `ontology/${pack}`;

export function readPacks(fixture) {
  const packs = fixture && fixture._packs;
  if (!packs || typeof packs !== "object") throw new TypeError("sorting: the fixture names no packs");
  const out = Object.entries(packs).map(([id, p]) => ({ id, role: p.role, labels: [...p.labels] }));
  out.sort((a, b) => (a.role === "primary" ? -1 : b.role === "primary" ? 1 : 0));
  return out;
}

export function defaultPack(fixture) {
  const packs = readPacks(fixture);
  const primary = packs.find((p) => p.role === "primary");
  return (primary || packs[0]).id;
}

export function sentences(fixture) {
  return (fixture.cases || []).map((c) => ({
    id: c.id,
    sentence: c.sentence,
    labels: c.labels,
    awkward: c.awkward === true,
    awkward_why: c.awkward_why || null,
  }));
}

export function emptyRecord(pack) {
  return { kind: "ontology-choices", version: 1, pack, source: SOURCE, choices: {} };
}

// A stored record is used only if it has the shape above for this pack; anything else starts afresh.
export function loadRecord(stored, pack) {
  if (stored && stored.kind === "ontology-choices" && stored.version === 1 && stored.pack === pack &&
      stored.choices && typeof stored.choices === "object" && !Array.isArray(stored.choices)) {
    return { ...emptyRecord(pack), choices: { ...stored.choices } };
  }
  return emptyRecord(pack);
}

// Record one sort. Returns { record, outcome } with outcome "same" or "own"; the record passed in is left
// unchanged and a new one is returned.
export function sortOne(record, fixture, sentenceId, chose, at) {
  const pack = record.pack;
  const packInfo = readPacks(fixture).find((p) => p.id === pack);
  if (!packInfo) throw new RangeError(`sorting: no pack ${pack}`);
  if (!packInfo.labels.includes(chose)) throw new RangeError(`sorting: ${chose} is not a label in ${pack}`);
  const item = (fixture.cases || []).find((c) => c.id === sentenceId);
  if (!item) throw new RangeError(`sorting: no sentence ${sentenceId}`);
  const fileLabel = item.labels && item.labels[pack] && item.labels[pack].label;
  const choices = { ...record.choices };
  let outcome;
  if (chose === fileLabel) {
    delete choices[sentenceId];
    outcome = "same";
  } else {
    choices[sentenceId] = { chose, file_label: fileLabel, at };
    outcome = "own";
  }
  return { record: { ...record, choices }, outcome };
}

// The count the page shows: how many were sorted this session, how many of those matched the file's
// label, and how many sentences carry the person's own reading (every saved departure, from any session).
export function tally(record, sortedThisSession) {
  const own = Object.keys(record.choices).length;
  const sorted = sortedThisSession.size;
  const same = [...sortedThisSession].filter((id) => !(id in record.choices)).length;
  return { sorted, same, own };
}

export function tallyText({ sorted, same, own }) {
  const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
  return `${n(sorted, "sentence", "sentences")} sorted here; ${n(same, "matches", "match")} the file's label. ` +
    `${n(own, "sentence carries", "sentences carry")} your own reading, kept as your choice.`;
}

// What a key press does on the page, decided here so Node can test it: a number from 1 to the pack's
// count sorts into that kind, the left and right arrow keys move, and anything with Alt, Ctrl or Meta held,
// or typed into a radio button (where the arrows change the pack), does nothing.
//   keyAction({ key, altKey, ctrlKey, metaKey, targetType }, labelCount)
//     -> { type: "sort", index } | { type: "move", step } | null
export function keyAction(e, labelCount) {
  if (!e || e.altKey || e.ctrlKey || e.metaKey) return null;
  if (e.targetType === "radio") return null;
  if (/^[1-9]$/.test(e.key)) {
    const n = Number(e.key);
    return n <= labelCount ? { type: "sort", index: n - 1 } : null;
  }
  if (e.key === "ArrowLeft") return { type: "move", step: -1 };
  if (e.key === "ArrowRight") return { type: "move", step: 1 };
  return null;
}
