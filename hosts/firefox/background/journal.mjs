// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// The Firefox host's journal store: append-only, over storage.local.
//
//   createJournal(area) -> { append(event) -> Promise<seq>, read() -> Promise<event[]> }
//
// area is browser.storage.local, or anything with the same get and set. The store has two operations and
// no third: there is no update, no delete and no clear here, and nothing in this file calls the storage
// area's remove or clear (scripts/test-journal.mjs reads this file to hold that). CLAUDE.md's one exception
// to append-only, probe.py purge, has no counterpart in this host.
//
// Layout in storage.local: one key per event, "journal/" followed by a 12-digit sequence number from 1,
// and "journal/head", the highest number written. append writes the event and the new head in one set
// call, and refuses to write a key that already holds an event, so a lost head can never cause an
// overwrite. Appends are chained one after another inside this store; two stores over the same area
// (two background instances at once) are not coordinated, and the refusal above is what catches it.
//
// Each event is a JSON object carrying "event", a non-empty string naming its type, as spec/function.md
// requires of every line a function's journal holds. The store keeps exactly what JSON keeps of the
// object (no functions, no undefined) and adds nothing; whoever builds the event stamps its time.
//
// read() returns the events in order. If a key between 1 and the head holds no event (storage lost it, or
// a write half-failed outside this store), read skips it and names it in the array's "missing" property,
// a list of the missing sequence numbers, so a reader can say the journal has a hole instead of hiding it.
// "missing" is not enumerable, so the array still compares and serialises as the plain list of events.

export const PREFIX = "journal/";
export const HEAD = "journal/head";

export const keyOf = (seq) => PREFIX + String(seq).padStart(12, "0");

export function checkEvent(event) {
  if (event === null || typeof event !== "object" || Array.isArray(event)) {
    throw new TypeError("journal: an event is a JSON object");
  }
  if (typeof event.event !== "string" || event.event.trim() === "") {
    throw new TypeError('journal: an event carries "event", a non-empty string');
  }
  const copy = JSON.parse(JSON.stringify(event));
  if (typeof copy.event !== "string") throw new TypeError('journal: "event" did not survive JSON');
  return copy;
}

export function createJournal(area) {
  let chain = Promise.resolve();

  async function headOf() {
    const got = await area.get(HEAD);
    const head = got && got[HEAD];
    return Number.isInteger(head) && head > 0 ? head : 0;
  }

  async function appendNow(copy) {
    const seq = (await headOf()) + 1;
    const key = keyOf(seq);
    const existing = await area.get(key);
    if (existing && existing[key] !== undefined) {
      throw new Error(`journal: ${key} already holds an event; refusing to overwrite it`);
    }
    await area.set({ [key]: copy, [HEAD]: seq });
    return seq;
  }

  function append(event) {
    let copy;
    try {
      copy = checkEvent(event);
    } catch (err) {
      return Promise.reject(err);
    }
    const run = chain.then(() => appendNow(copy));
    chain = run.catch(() => undefined);
    return run;
  }

  async function read() {
    await chain;
    const head = await headOf();
    const withMissing = (events, missing) => Object.defineProperty(events, "missing", { value: missing });
    if (head === 0) return withMissing([], []);
    const keys = [];
    for (let seq = 1; seq <= head; seq++) keys.push(keyOf(seq));
    const got = await area.get(keys);
    const events = [];
    const missing = [];
    keys.forEach((key, i) => {
      if (got && got[key] !== undefined) events.push(JSON.parse(JSON.stringify(got[key])));
      else missing.push(i + 1);
    });
    return withMissing(events, missing);
  }

  return Object.freeze({ append, read });
}
