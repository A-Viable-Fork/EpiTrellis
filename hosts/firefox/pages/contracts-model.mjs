// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// The Contracts page's rules, with no browser calls. A slot (vocabularies/slots/slots-v0.json, ruled
// 2026-12-16) is a socket a host can put a function in; a function's contract header (inside its `run`
// file, ruled the same day) says what it declares. The person's choice of which function fills a slot
// lives on the device as binding events in the journal, never in the repository, so the journal records
// which contract produced each output. On this page Replace and Roll back only append such an event:
// nothing runs a function yet.
//
//   replaceEvent({ slot, from, to, id, at }) -> binding event   swap `from` ({function, hash} or null) for `to`
//   rollbackEvent({ slot, undoes, id, at }) -> binding event    take back one earlier replace in the same slot
//   foldBindings(slots, functions, events) -> Map(slot id -> { fillers, replaces, ignored })
//       starts from each exercised slot's exercised_by functions; a proposed slot binds nothing. Applies the
//       replaces in journal order, leaving out any that a later rollback in the same slot takes back. A
//       replace whose `from` is not a current filler, or that names a proposed or unknown slot, is ignored
//       and listed, never guessed at.
//   egressLines(header) -> [{ runtime, text }]   how the page states egress for each runtime
//   declarationOf(fn) -> "no declaration" | "declared" | "declared, with problems"
//
// The binding event shape is a proposal for the owner to rule on.

export const BINDING = "binding";

const isRef = (r) => r && typeof r.function === "string" && r.function && typeof r.hash === "string" && /^[0-9a-f]{64}$/.test(r.hash);
const sameRef = (a, b) => a.function === b.function && a.hash === b.hash;

export function replaceEvent({ slot, from, to, id, at }) {
  if (typeof slot !== "string" || !slot) throw new TypeError("replace: slot must be named");
  if (from !== null && !isRef(from)) throw new TypeError("replace: from must be {function, hash} or null");
  if (!isRef(to)) throw new TypeError("replace: to must be {function, hash}");
  if (typeof id !== "string" || !id) throw new TypeError("replace: id must be a string");
  return { event: BINDING, binding_id: id, slot, action: "replace", from: from && { function: from.function, hash: from.hash }, to: { function: to.function, hash: to.hash }, at };
}

export function rollbackEvent({ slot, undoes, id, at }) {
  if (typeof slot !== "string" || !slot) throw new TypeError("rollback: slot must be named");
  if (typeof undoes !== "string" || !undoes) throw new TypeError("rollback: undoes must name a binding_id");
  if (typeof id !== "string" || !id) throw new TypeError("rollback: id must be a string");
  return { event: BINDING, binding_id: id, slot, action: "rollback", undoes, at };
}

export function foldBindings(slots, functions, events) {
  const hashOf = new Map(functions.map((f) => [f.name, f.hash]));
  const out = new Map();
  for (const s of slots) {
    const fillers = s.status === "exercised" ? s.exercised_by.map((name) => ({ function: name, hash: hashOf.get(name) || null })) : [];
    out.set(s.id, { slot: s, fillers, replaces: [], ignored: [] });
  }
  const binding = (events || []).filter((e) => e && e.event === BINDING);
  const replaces = binding.filter((e) => e.action === "replace");
  const undone = new Set();
  for (const e of binding) {
    if (e.action !== "rollback") continue;
    const target = replaces.find((r) => r.binding_id === e.undoes);
    const before = binding.indexOf(target) >= 0 && binding.indexOf(target) < binding.indexOf(e);
    if (!target || target.slot !== e.slot || !before || undone.has(e.undoes)) {
      if (out.has(e.slot)) out.get(e.slot).ignored.push({ event: e, why: "rolls back nothing in this slot" });
      continue;
    }
    undone.add(e.undoes);
  }
  for (const e of replaces) {
    if (undone.has(e.binding_id)) continue;
    const row = out.get(e.slot);
    if (!row) continue;
    if (row.slot.status !== "exercised") { row.ignored.push({ event: e, why: "a proposed slot binds nothing" }); continue; }
    if (!isRef(e.to) || (e.from !== null && !isRef(e.from))) { row.ignored.push({ event: e, why: "malformed" }); continue; }
    if (e.from === null) {
      if (row.slot.fill === "one" && row.fillers.length) { row.ignored.push({ event: e, why: "this slot takes one function and already has one" }); continue; }
      row.fillers.push({ ...e.to });
    } else {
      const at = row.fillers.findIndex((f) => sameRef(f, e.from));
      if (at < 0) { row.ignored.push({ event: e, why: "replaces a function that is not in this slot" }); continue; }
      row.fillers.splice(at, 1, { ...e.to });
    }
    row.replaces.push(e);
  }
  return out;
}

export function declarationOf(fn) {
  if (!fn || !fn.header) return "no declaration";
  return fn.header.problems.length ? "declared, with problems" : "declared";
}

export function egressLines(header) {
  if (!header || !header.fields) return [{ runtime: null, text: "no declaration" }];
  const f = header.fields;
  const runtimes = Array.isArray(f.runtimes) && f.runtimes.length ? f.runtimes : null;
  const egress = Array.isArray(f.egress) ? f.egress : null;
  const what = egress === null ? "egress not declared" : egress.length ? `egress to ${egress.join(", ")}` : "no egress";
  if (!runtimes) return [{ runtime: null, text: `${what}; runtimes not declared` }];
  return runtimes.map((runtime) => {
    if (runtime === "native") return { runtime, text: `${what}: declared, unenforced` };
    if (runtime === "worker") return { runtime, text: `${what}: declared; the Worker runner enforces it, and it is not yet part of this add-on` };
    return { runtime, text: `${what}: declared for an unknown runtime` };
  });
}
